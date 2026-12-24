import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import { getDb } from './db.ts';
import type {
  LicensePlan,
  LicenseSigningMode,
  LicenseStatusResponse,
} from '../src/types/license.ts';
import { LICENSE_PLAN_LABELS } from '../src/types/license.ts';

const TOKEN_PREFIX = 'C360L1';
const META_MACHINE_ID = 'license_machine_id';
const META_LICENSE_TOKEN = 'license_token';
const META_LAST_SEEN_TS = 'license_last_seen_ts';
const META_LAST_ACTIVATED_IAT = 'license_last_activated_iat';

const CLOCK_TOLERANCE_MS = 15 * 60 * 1000; // 15 min de tolerancia NTP
const DATE_ONLY_TOLERANCE_MS = 24 * 60 * 60 * 1000; // 24 h de tolerancia para fechas YYYY-MM-DD
const EXPIRING_SOON_DAYS = 7;
const BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para lectura fácil

const VALID_PLANS = new Set<LicensePlan>([
  'demo',
  'mensual',
  'semestral',
  'anual',
  'vitalicia',
]);

interface LicensePayload {
  v: 1;
  mid: string;
  plan: LicensePlan;
  iat: number;
  exp: number | null;
  holder?: string;
}

function getMetaValue(key: string): string | null {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key) as
    | { value?: string }
    | undefined;
  return typeof row?.value === 'string' ? row.value : null;
}

function setMetaValue(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

function deleteMetaValue(key: string): void {
  const db = getDb();
  db.prepare('DELETE FROM app_meta WHERE key = ?').run(key);
}

function normalizeMachineId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

function formatHashAsMachineId(digest: Buffer): string {
  let chars = '';
  for (let i = 0; i < 12; i += 1) {
    chars += BASE32_ALPHABET[digest[i] % BASE32_ALPHABET.length];
  }
  return `C360-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function collectHardwareFingerprint(): string {
  const parts: string[] = [os.platform(), os.arch(), os.hostname()];

  // Intentar leer identificador estable del sistema operativo en Linux
  for (const candidate of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      if (fs.existsSync(candidate)) {
        const val = fs.readFileSync(candidate, 'utf-8').trim();
        if (val) {
          parts.push(val);
          break;
        }
      }
    } catch {
      // continuar con siguiente señal
    }
  }

  // Añadir primera MAC física no interna si está disponible
  const nets = os.networkInterfaces();
  const macs: string[] = [];
  for (const addrs of Object.values(nets)) {
    if (!addrs) continue;
    for (const info of addrs) {
      if (!info.internal && info.mac && info.mac !== '00:00:00:00:00:00') {
        macs.push(info.mac.toLowerCase());
      }
    }
  }
  if (macs.length > 0) {
    macs.sort();
    parts.push(macs[0]);
  }

  return parts.join('|');
}

export function getOrCreateMachineId(): string {
  const existing = getMetaValue(META_MACHINE_ID);
  if (existing && /^C360-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(existing)) {
    return existing;
  }

  const fingerprint = collectHardwareFingerprint();
  const digest = crypto.createHash('sha256').update(`comanda360:mid:v1:${fingerprint}`).digest();
  const machineId = formatHashAsMachineId(digest);
  setMetaValue(META_MACHINE_ID, machineId);
  return machineId;
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function getEd25519PublicKey(): crypto.KeyObject | null {
  const raw = process.env.LICENSE_PUBLIC_KEY?.trim();
  if (!raw) return null;

  // 1) Formato PEM directo (con saltos reales o escapados "\n")
  if (raw.includes('BEGIN PUBLIC KEY')) {
    try {
      const keyObj = crypto.createPublicKey(raw.replace(/\\n/g, '\n'));
      return keyObj.asymmetricKeyType === 'ed25519' ? keyObj : null;
    } catch {
      return null;
    }
  }

  // 2) Clave pública Ed25519 cruda de 32 bytes en hex (64 caracteres hexadecimales)
  const cleanCompact = raw.replace(/\s+/g, '');
  if (/^[0-9a-fA-F]{64}$/.test(cleanCompact)) {
    try {
      const rawKey = Buffer.from(cleanCompact, 'hex');
      const spki = Buffer.concat([ED25519_SPKI_PREFIX, rawKey]);
      return crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    } catch {
      return null;
    }
  }

  // 3) Clave pública Ed25519 en Base64 (PEM codificado en base64 o 32 bytes crudos en base64/base64url)
  try {
    const decodedText = Buffer.from(cleanCompact, 'base64').toString('utf-8');
    if (decodedText.includes('BEGIN PUBLIC KEY')) {
      const keyObj = crypto.createPublicKey(decodedText);
      return keyObj.asymmetricKeyType === 'ed25519' ? keyObj : null;
    }
  } catch {
    // intentar como clave cruda de 32 bytes
  }

  try {
    const rawBuf = Buffer.from(
      cleanCompact.replace(/-/g, '+').replace(/_/g, '/'),
      'base64'
    );
    if (rawBuf.length === 32) {
      const spki = Buffer.concat([ED25519_SPKI_PREFIX, rawBuf]);
      return crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    }
  } catch {
    // ignorar formato inválido
  }

  return null;
}

function getHmacSecret(): string | null {
  const raw = process.env.LICENSE_SECRET?.trim();
  if (!raw || raw.length < 16) return null;
  return raw;
}

export function getSigningMode(): LicenseSigningMode {
  if (getEd25519PublicKey()) return 'ed25519';
  if (getHmacSecret()) return 'hmac-sha256';
  return 'none';
}

function normalizeTimestampMs(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  // Aceptar tanto segundos Unix como milisegundos Unix desde apps móviles
  if (raw < 10_000_000_000) return Math.round(raw * 1000);
  return Math.round(raw);
}

function normalizePlanAlias(raw: unknown): LicensePlan | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_PLANS.has(key as LicensePlan)) return key as LicensePlan;
  if (key === 'prueba' || key === 'trial') return 'demo';
  if (key === 'mes' || key === 'un_mes' || key === '1_mes' || key === '1m') return 'mensual';
  if (key === '6_meses' || key === '6m' || key === 'seis_meses') return 'semestral';
  if (key === 'ano' || key === 'año' || key === '12_meses' || key === '1y') return 'anual';
  if (key === 'permanente' || key === 'lifetime' || key === 'indefinida') return 'vitalicia';
  return null;
}

function parseDateOrTimestampMs(raw: unknown, endOfDay: boolean): number | null {
  const num = normalizeTimestampMs(raw);
  if (num !== null) return num;
  if (typeof raw !== 'string') return null;
  const clean = raw.trim();
  if (!clean) return null;
  // Formato ISO fecha sola: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const suffix = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    const parsed = Date.parse(`${clean}${suffix}`);
    return Number.isFinite(parsed) ? parsed : null;
  }
  const parsed = Date.parse(clean);
  return Number.isFinite(parsed) ? parsed : null;
}

function verifyEd25519Candidates(
  candidates: string[],
  sigBuf: Buffer,
  publicKey: crypto.KeyObject
): boolean {
  if (sigBuf.length !== 64) return false;
  for (const msg of candidates) {
    try {
      if (crypto.verify(null, Buffer.from(msg, 'utf-8'), publicKey, sigBuf)) {
        return true;
      }
    } catch {
      // probar siguiente representación canónica
    }
  }
  return false;
}

function parseSignatureBytes(rawSig: string): Buffer | null {
  if (/^[0-9a-fA-F]{128}$/.test(rawSig)) {
    return Buffer.from(rawSig, 'hex');
  }
  if (/^[A-Za-z0-9_-]+$/.test(rawSig)) {
    try {
      const buf = Buffer.from(rawSig, 'base64url');
      return buf.length > 0 ? buf : null;
    } catch {
      return null;
    }
  }
  return null;
}

function verifyTokenSignature(
  signingInput: string,
  signatureB64Url: string,
  mode: LicenseSigningMode
): boolean {
  if (mode === 'ed25519') {
    const publicKey = getEd25519PublicKey();
    if (!publicKey) return false;
    const sigBuf = parseSignatureBytes(signatureB64Url);
    if (!sigBuf) return false;
    return verifyEd25519Candidates([signingInput], sigBuf, publicKey);
  }

  if (mode === 'hmac-sha256') {
    const secret = getHmacSecret();
    if (!secret) return false;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(signingInput, 'utf-8')
      .digest();
    let provided: Buffer;
    try {
      provided = Buffer.from(signatureB64Url, 'base64url');
    } catch {
      return false;
    }
    if (provided.length !== expected.length) return false;
    return crypto.timingSafeEqual(provided, expected);
  }

  return false;
}

function parseAndVerifyLicenseToken(
  rawToken: string,
  expectedMachineId: string,
  mode: LicenseSigningMode
): { ok: true; payload: LicensePayload; isDateOnlyIat?: boolean } | { ok: false; error: string } {
  const cleaned = rawToken.trim().replace(/\s+/g, '');
  if (!cleaned || cleaned.length > 4096) {
    return { ok: false, error: 'El código de licencia tiene un formato o longitud inválidos.' };
  }

  // Formato 1: App móvil generadora -> ED2-<payloadBase64Url>.<signatureHex|signatureBase64Url>
  if (cleaned.startsWith('ED2-')) {
    if (mode !== 'ed25519') {
      return {
        ok: false,
        error: 'Los códigos ED2- requieren configurar LICENSE_PUBLIC_KEY (Ed25519) en el servidor.',
      };
    }
    const publicKey = getEd25519PublicKey();
    if (!publicKey) {
      return { ok: false, error: 'LICENSE_PUBLIC_KEY no es una clave pública Ed25519 válida.' };
    }

    const body = cleaned.slice(4);
    const dotIdx = body.lastIndexOf('.');
    if (dotIdx <= 0 || dotIdx === body.length - 1) {
      return {
        ok: false,
        error: 'Formato ED2 inválido. Debe tener la estructura "ED2-<datos>.<firma>".',
      };
    }

    const payloadB64 = body.slice(0, dotIdx);
    const sigRaw = body.slice(dotIdx + 1);
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(payloadB64)) {
      return { ok: false, error: 'El contenido del código ED2 contiene caracteres no válidos.' };
    }

    const sigBuf = parseSignatureBytes(sigRaw);
    if (!sigBuf) {
      return { ok: false, error: 'La firma del código ED2 no tiene un formato válido.' };
    }

    let rawJsonText: string;
    let rawObj: Record<string, unknown>;
    try {
      const normalizedB64Url = payloadB64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      rawJsonText = Buffer.from(normalizedB64Url, 'base64url').toString('utf-8');
      rawObj = JSON.parse(rawJsonText) as Record<string, unknown>;
    } catch {
      return { ok: false, error: 'No se pudo decodificar el contenido JSON del código ED2.' };
    }

    const midCandidate =
      typeof rawObj.machineId === 'string'
        ? rawObj.machineId
        : typeof rawObj.mid === 'string'
          ? rawObj.mid
          : '';
    const tokenMid = normalizeMachineId(midCandidate);
    const expectedMidNorm = normalizeMachineId(expectedMachineId);

    const exactCandidates = [`${payloadB64}::${expectedMidNorm}`, payloadB64, rawJsonText, `ED2-${payloadB64}`];
    if (midCandidate.trim()) {
      const upperRawMid = midCandidate.trim().toUpperCase();
      if (upperRawMid === expectedMidNorm) {
        exactCandidates.unshift(`${payloadB64}::${upperRawMid}`);
      }
    }

    const verified = verifyEd25519Candidates(exactCandidates, sigBuf, publicKey);
    if (!verified) {
      if (tokenMid && tokenMid !== expectedMidNorm) {
        const otherMidVerified = verifyEd25519Candidates(
          [`${payloadB64}::${midCandidate.trim().toUpperCase()}`, `${payloadB64}::${tokenMid}`],
          sigBuf,
          publicKey
        );
        if (otherMidVerified) {
          return {
            ok: false,
            error: `Esta licencia pertenece a otro ID Machine (${tokenMid}) y no a este equipo (${expectedMachineId}).`,
          };
        }
      }
      return {
        ok: false,
        error: 'La firma Ed25519 del código ED2 no coincide con LICENSE_PUBLIC_KEY.',
      };
    }

    if (!tokenMid || tokenMid !== expectedMidNorm) {
      return {
        ok: false,
        error: `Esta licencia pertenece a otro ID Machine (${tokenMid || 'vacío'}) y no a este equipo (${expectedMachineId}).`,
      };
    }

    const rawTipo = rawObj.tipo ?? rawObj.plan;
    const rawVenc =
      typeof rawObj.fechaVencimiento === 'string' ? rawObj.fechaVencimiento.trim() : rawObj.fechaVencimiento;
    const vencEsVitalicia =
      rawVenc === null ||
      (typeof rawVenc === 'string' &&
        /^(vitalicia|permanente|indefinida|lifetime)$/i.test(rawVenc));

    let plan = normalizePlanAlias(rawTipo);
    if (!plan && vencEsVitalicia) {
      plan = 'vitalicia';
    }
    if (!plan) {
      return {
        ok: false,
        error: 'Tipo de licencia inválido. Usa: demo, mensual, semestral, anual o vitalicia.',
      };
    }

    const rawEmision = rawObj.fechaEmision ?? rawObj.iat;
    const isDateOnlyIat = typeof rawEmision === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawEmision.trim());
    const iat = parseDateOrTimestampMs(rawEmision, false);
    if (!iat) {
      return { ok: false, error: 'La licencia ED2 no contiene una fecha de emisión válida.' };
    }

    let exp: number | null = null;
    if (plan === 'vitalicia' || vencEsVitalicia) {
      exp = null;
      if (vencEsVitalicia) {
        plan = 'vitalicia';
      }
    } else {
      exp = parseDateOrTimestampMs(rawObj.fechaVencimiento ?? rawObj.exp, true);
      if (!exp || exp <= iat) {
        return {
          ok: false,
          error: 'La licencia ED2 no contiene una fecha de vencimiento válida.',
        };
      }
    }

    const empresa = typeof rawObj.empresa === 'string' ? rawObj.empresa.trim() : '';
    const rif = typeof rawObj.rif === 'string' ? rawObj.rif.trim() : '';
    const holderRaw =
      typeof rawObj.holder === 'string' && rawObj.holder.trim()
        ? rawObj.holder.trim()
        : [empresa, rif ? `(${rif})` : ''].filter(Boolean).join(' ');
    const holder = holderRaw ? holderRaw.slice(0, 80) : undefined;

    return {
      ok: true,
      isDateOnlyIat,
      payload: {
        v: 1,
        mid: tokenMid,
        plan,
        iat,
        exp,
        holder,
      },
    };
  }

  // Formato 2: C360L1.<payloadBase64Url>.<signatureBase64Url>
  const parts = cleaned.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) {
    return {
      ok: false,
      error: `Formato inválido. Usa el código generado por tu app móvil ("ED2-..." o "${TOKEN_PREFIX}.").`,
    };
  }

  const [prefix, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64 || !/^[A-Za-z0-9_-]+$/.test(payloadB64) || !/^[A-Za-z0-9_-]+$/.test(sigB64)) {
    return { ok: false, error: 'El código de licencia contiene caracteres no válidos.' };
  }

  const signingInput = `${prefix}.${payloadB64}`;
  if (!verifyTokenSignature(signingInput, sigB64, mode)) {
    return { ok: false, error: 'La firma criptográfica de la licencia no es válida.' };
  }

  let rawObj: Record<string, unknown>;
  try {
    rawObj = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as Record<
      string,
      unknown
    >;
  } catch {
    return { ok: false, error: 'No se pudo leer el contenido de la licencia.' };
  }

  if (rawObj.v !== 1) {
    return { ok: false, error: 'Versión de licencia no soportada.' };
  }

  const tokenMid = typeof rawObj.mid === 'string' ? normalizeMachineId(rawObj.mid) : '';
  if (!tokenMid || tokenMid !== normalizeMachineId(expectedMachineId)) {
    return {
      ok: false,
      error: `Esta licencia pertenece a otro ID Machine (${tokenMid || 'vacío'}) y no a este equipo (${expectedMachineId}).`,
    };
  }

  const plan = normalizePlanAlias(rawObj.plan);
  if (!plan) {
    return {
      ok: false,
      error: 'Tipo de licencia inválido. Usa: demo, mensual, semestral, anual o vitalicia.',
    };
  }

  const iat = normalizeTimestampMs(rawObj.iat);
  if (!iat) {
    return { ok: false, error: 'La licencia no contiene una fecha de emisión (iat) válida.' };
  }

  let exp: number | null = null;
  if (plan === 'vitalicia') {
    exp = null;
  } else {
    exp = normalizeTimestampMs(rawObj.exp);
    if (!exp || exp <= iat) {
      return {
        ok: false,
        error: 'Las licencias con vencimiento deben incluir una fecha de expiración (exp) válida posterior a la emisión.',
      };
    }
  }

  const holder =
    typeof rawObj.holder === 'string' ? rawObj.holder.trim().slice(0, 80) : undefined;

  return {
    ok: true,
    payload: {
      v: 1,
      mid: tokenMid,
      plan,
      iat,
      exp,
      holder: holder || undefined,
    },
  };
}

function getLastSeenTimestamp(): number {
  const raw = Number(getMetaValue(META_LAST_SEEN_TS) || '0');
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function touchLastSeenTimestamp(now: number): void {
  const prev = getLastSeenTimestamp();
  if (now > prev) {
    setMetaValue(META_LAST_SEEN_TS, String(now));
  }
}

export function getLicenseStatus(): LicenseStatusResponse {
  const now = Date.now();
  const machineId = getOrCreateMachineId();
  const mode = getSigningMode();
  const signingConfigured = mode !== 'none';

  // Mientras no se haya configurado LICENSE_SECRET ni LICENSE_PUBLIC_KEY en .env,
  // la app queda accesible para vista previa y configuración del generador móvil.
  if (!signingConfigured) {
    return {
      ok: true,
      machineId,
      status: 'unconfigured',
      valid: false,
      enforced: false,
      signingConfigured: false,
      signingMode: 'none',
      plan: null,
      planLabel: null,
      holder: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      lastCheckedAt: now,
      message:
        'Configura LICENSE_SECRET o LICENSE_PUBLIC_KEY en las variables de entorno del servidor para activar la validación obligatoria.',
    };
  }

  const lastSeen = getLastSeenTimestamp();
  const storedToken = getMetaValue(META_LICENSE_TOKEN);

  if (!storedToken) {
    touchLastSeenTimestamp(now);
    return {
      ok: true,
      machineId,
      status: 'unlicensed',
      valid: false,
      enforced: true,
      signingConfigured: true,
      signingMode: mode,
      plan: null,
      planLabel: null,
      holder: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      lastCheckedAt: now,
      message: 'Este equipo requiere una licencia válida asociada a su ID Machine.',
    };
  }

  const parsed = parseAndVerifyLicenseToken(storedToken, machineId, mode);
  if (!parsed.ok) {
    return {
      ok: true,
      machineId,
      status: 'invalid',
      valid: false,
      enforced: true,
      signingConfigured: true,
      signingMode: mode,
      plan: null,
      planLabel: null,
      holder: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      lastCheckedAt: now,
      message: parsed.error,
    };
  }

  const { payload } = parsed;
  const iatToleranceMs = parsed.isDateOnlyIat ? DATE_ONLY_TOLERANCE_MS : CLOCK_TOLERANCE_MS;
  const effectiveClockRolledBack =
    (lastSeen > 0 && now + CLOCK_TOLERANCE_MS < lastSeen) ||
    now + iatToleranceMs < payload.iat;

  if (effectiveClockRolledBack) {
    return {
      ok: true,
      machineId,
      status: 'clock_tampered',
      valid: false,
      enforced: true,
      signingConfigured: true,
      signingMode: mode,
      plan: payload.plan,
      planLabel: LICENSE_PLAN_LABELS[payload.plan],
      holder: payload.holder ?? null,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
      daysRemaining: null,
      lastCheckedAt: now,
      message:
        'Se detectó un retroceso en la fecha u hora del equipo. Corrige el reloj del sistema para validar la licencia.',
    };
  }

  touchLastSeenTimestamp(now);

  if (payload.plan === 'vitalicia' || payload.exp === null) {
    return {
      ok: true,
      machineId,
      status: 'active',
      valid: true,
      enforced: true,
      signingConfigured: true,
      signingMode: mode,
      plan: 'vitalicia',
      planLabel: LICENSE_PLAN_LABELS.vitalicia,
      holder: payload.holder ?? null,
      issuedAt: payload.iat,
      expiresAt: null,
      daysRemaining: null,
      lastCheckedAt: now,
      message: 'Licencia Vitalicia activa y verificada para este equipo.',
    };
  }

  const remainingMs = payload.exp - now;
  if (remainingMs <= 0) {
    return {
      ok: true,
      machineId,
      status: 'expired',
      valid: false,
      enforced: true,
      signingConfigured: true,
      signingMode: mode,
      plan: payload.plan,
      planLabel: LICENSE_PLAN_LABELS[payload.plan],
      holder: payload.holder ?? null,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
      daysRemaining: 0,
      lastCheckedAt: now,
      message: `Tu licencia ${LICENSE_PLAN_LABELS[payload.plan]} ha vencido. Genera un nuevo código en tu app móvil para renovarla.`,
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  const isExpiring = daysRemaining <= EXPIRING_SOON_DAYS;

  return {
    ok: true,
    machineId,
    status: isExpiring ? 'expiring' : 'active',
    valid: true,
    enforced: true,
    signingConfigured: true,
    signingMode: mode,
    plan: payload.plan,
    planLabel: LICENSE_PLAN_LABELS[payload.plan],
    holder: payload.holder ?? null,
    issuedAt: payload.iat,
    expiresAt: payload.exp,
    daysRemaining,
    lastCheckedAt: now,
    message: isExpiring
      ? `Licencia ${LICENSE_PLAN_LABELS[payload.plan]} próxima a vencer (${daysRemaining} ${daysRemaining === 1 ? 'día' : 'días'}).`
      : `Licencia ${LICENSE_PLAN_LABELS[payload.plan]} activa.`,
  };
}

export function isLicenseEnforcedAndBlocked(): boolean {
  const status = getLicenseStatus();
  return status.enforced && !status.valid;
}

export function activateLicenseKey(
  rawKey: string
): { ok: true; status: LicenseStatusResponse } | { ok: false; statusCode: number; error: string } {
  const mode = getSigningMode();
  if (mode === 'none') {
    return {
      ok: false,
      statusCode: 503,
      error:
        'Falta configurar LICENSE_SECRET o LICENSE_PUBLIC_KEY en las variables de entorno del servidor (Settings → Secrets).',
    };
  }

  const machineId = getOrCreateMachineId();
  const parsed = parseAndVerifyLicenseToken(rawKey, machineId, mode);
  if (!parsed.ok) {
    return { ok: false, statusCode: 400, error: parsed.error };
  }

  const now = Date.now();
  const lastSeen = getLastSeenTimestamp();
  const { payload } = parsed;

  if (lastSeen > 0 && now + CLOCK_TOLERANCE_MS < lastSeen) {
    return {
      ok: false,
      statusCode: 400,
      error: 'La fecha/hora del sistema está atrasada respecto al último registro. Corrígela antes de activar.',
    };
  }

  const iatToleranceMs = parsed.isDateOnlyIat ? DATE_ONLY_TOLERANCE_MS : CLOCK_TOLERANCE_MS;
  if (now + iatToleranceMs < payload.iat) {
    return {
      ok: false,
      statusCode: 400,
      error: 'La fecha de emisión de esta licencia está en el futuro respecto al reloj del servidor.',
    };
  }

  if (payload.exp !== null && payload.exp <= now) {
    return {
      ok: false,
      statusCode: 400,
      error: `Esta licencia ${LICENSE_PLAN_LABELS[payload.plan]} ya está vencida.`,
    };
  }

  const lastActivatedIat = Number(getMetaValue(META_LAST_ACTIVATED_IAT) || '0');
  if (lastActivatedIat > 0 && payload.iat < lastActivatedIat && payload.plan !== 'vitalicia') {
    return {
      ok: false,
      statusCode: 409,
      error:
        'No se puede activar un código antiguo emitido antes de tu última licencia. Genera un nuevo código en tu app móvil.',
    };
  }

  const cleanedToken = rawKey.trim().replace(/\s+/g, '');
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    setMetaValue(META_LICENSE_TOKEN, cleanedToken);
    setMetaValue(META_LAST_ACTIVATED_IAT, String(Math.max(lastActivatedIat, payload.iat)));
    setMetaValue(META_LAST_SEEN_TS, String(Math.max(lastSeen, now)));
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  return { ok: true, status: getLicenseStatus() };
}

export function clearStoredLicense(): LicenseStatusResponse {
  deleteMetaValue(META_LICENSE_TOKEN);
  return getLicenseStatus();
}

// Control de intentos de activación por IP
const licenseAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkLicenseRateLimit(ipKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cur = licenseAttempts.get(ipKey);
  if (!cur || now > cur.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (cur.count >= 12) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((cur.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLicenseAttempt(ipKey: string, success: boolean): void {
  if (success) {
    licenseAttempts.delete(ipKey);
    return;
  }
  const now = Date.now();
  const cur = licenseAttempts.get(ipKey);
  if (!cur || now > cur.resetAt) {
    licenseAttempts.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    cur.count += 1;
  }
}
