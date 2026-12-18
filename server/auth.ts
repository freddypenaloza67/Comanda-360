import crypto from 'crypto';
import type { RolStaff, StaffUserPublic } from '../src/types/restaurant.ts';
import type { RestaurantAction } from '../src/store/stateEngine.ts';
import {
  countAdminsInDb,
  findStaffUserById,
  listStaffUsersInternal,
  touchStaffUserLogin,
} from './db.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

export function getEnvAdminPin(): string {
  return process.env.ADMIN_PIN?.trim() ?? '';
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin.trim());
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin.trim(), salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(pin.trim(), salt, 32);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function timingSafePinEquals(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a.trim()).digest();
  const digestB = crypto.createHash('sha256').update(b.trim()).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function isPinAlreadyInUse(pin: string, excludeUserId?: string): boolean {
  const envPin = getEnvAdminPin();
  if (envPin && timingSafePinEquals(pin, envPin)) {
    return true;
  }
  const users = listStaffUsersInternal();
  return users.some(
    (u) => u.id !== excludeUserId && verifyPinHash(pin, u.pinHash)
  );
}

export function authenticateByPin(pin: string): StaffUserPublic | null {
  const trimmed = pin.trim();
  if (!trimmed) return null;

  const envPin = getEnvAdminPin();
  if (envPin && timingSafePinEquals(trimmed, envPin)) {
    return {
      id: 'env-admin',
      nombre: 'Administrador',
      rol: 'admin',
      activo: true,
      creadoEn: Date.now(),
      ultimoAccesoEn: Date.now(),
    };
  }

  const users = listStaffUsersInternal();
  for (const user of users) {
    if (!user.activo) continue;
    if (verifyPinHash(trimmed, user.pinHash)) {
      touchStaffUserLogin(user.id);
      return {
        id: user.id,
        nombre: user.nombre,
        rol: user.rol,
        activo: user.activo,
        creadoEn: user.creadoEn,
        ultimoAccesoEn: Date.now(),
      };
    }
  }
  return null;
}

export function verifyPinForUser(user: StaffUserPublic, pin: string): boolean {
  const trimmed = pin.trim();
  if (!isValidPinFormat(trimmed)) return false;

  if (user.id === 'env-admin') {
    const envPin = getEnvAdminPin();
    return Boolean(envPin && timingSafePinEquals(trimmed, envPin));
  }

  const record = findStaffUserById(user.id);
  if (!record || !record.activo) return false;
  return verifyPinHash(trimmed, record.pinHash);
}

export function needsInitialAdminSetup(): boolean {
  if (getEnvAdminPin()) return false;
  return countAdminsInDb() === 0;
}

interface SessionPayload {
  uid: string;
  rol: RolStaff;
  nombre: string;
  iat: number;
  exp: number;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export function issueSessionToken(user: StaffUserPublic): string {
  const now = Date.now();
  const payload: SessionPayload = {
    uid: user.id,
    rol: user.rol,
    nombre: user.nombre,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionFromHeader(authHeader: string | undefined): StaffUserPublic | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
  } catch {
    return null;
  }

  if (!payload?.uid || !payload?.exp || Date.now() > payload.exp) {
    return null;
  }

  if (payload.uid === 'env-admin') {
    if (!getEnvAdminPin()) return null;
    return {
      id: 'env-admin',
      nombre: 'Administrador',
      rol: 'admin',
      activo: true,
      creadoEn: payload.iat,
    };
  }

  const dbUser = findStaffUserById(payload.uid);
  if (!dbUser || !dbUser.activo) return null;

  return {
    id: dbUser.id,
    nombre: dbUser.nombre,
    rol: dbUser.rol,
    activo: dbUser.activo,
    creadoEn: dbUser.creadoEn,
    ultimoAccesoEn: dbUser.ultimoAccesoEn,
  };
}

// Control de fuerza bruta para intentos de PIN
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkPinRateLimit(ipKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cur = loginAttempts.get(ipKey);
  if (!cur || now > cur.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (cur.count >= 10) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((cur.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordPinAttempt(ipKey: string, success: boolean): void {
  if (success) {
    loginAttempts.delete(ipKey);
    return;
  }
  const now = Date.now();
  const cur = loginAttempts.get(ipKey);
  if (!cur || now > cur.resetAt) {
    loginAttempts.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    cur.count += 1;
  }
}

const PUBLIC_CUSTOMER_ACTIONS = new Set<RestaurantAction['type']>([
  'CREAR_PEDIDO',
  'SELECCIONAR_METODO_PAGO',
  'NOTIFICAR_PAGO_MOVIL',
]);

const ACTION_ALLOWED_ROLES: Partial<Record<RestaurantAction['type'], RolStaff[]>> = {
  INICIAR_PREPARACION: ['cocina', 'cajero', 'admin'],
  MARCAR_LISTO: ['cocina', 'cajero', 'admin'],
  APROBAR_PEDIDO: ['cajero', 'admin'],
  RECHAZAR_PEDIDO: ['cajero', 'admin'],
  CONFIRMAR_PAGO: ['cajero', 'admin'],
  TOGGLE_AGOTADO: ['cajero', 'admin'],
  CAMBIAR_AREA_DESPACHO: ['cajero', 'admin'],
  CERRAR_DIA: ['cajero', 'admin'],
  INICIAR_NUEVA_JORNADA: ['cajero', 'admin'],
  ACTUALIZAR_TASA_BCV: ['admin'],
  AGREGAR_MESA: ['admin'],
  ACTUALIZAR_MESA: ['admin'],
  ELIMINAR_MESA: ['admin'],
  RESTAR_ULTIMA_MESA: ['admin'],
  AGREGAR_PRODUCTO: ['admin'],
  ACTUALIZAR_PRODUCTO: ['admin'],
  ELIMINAR_PRODUCTO: ['admin'],
  REINICIAR_CERO: ['admin'],
  RESTABLECER_DEMO: ['admin'],
};

export function authorizeActionForUser(
  actionType: RestaurantAction['type'],
  user: StaffUserPublic | null
): { ok: true } | { ok: false; status: number; error: string } {
  if (PUBLIC_CUSTOMER_ACTIONS.has(actionType)) {
    return { ok: true };
  }
  if (!user) {
    return {
      ok: false,
      status: 401,
      error: 'Debes iniciar sesión con tu PIN para realizar esta acción.',
    };
  }
  const allowedRoles = ACTION_ALLOWED_ROLES[actionType];
  if (!allowedRoles || !allowedRoles.includes(user.rol)) {
    return {
      ok: false,
      status: 403,
      error: 'Tu perfil no tiene privilegios para realizar esta operación.',
    };
  }
  return { ok: true };
}
