import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createInitialState, DEFAULT_TASA_BCV, MENU_INICIAL } from './src/data/seedData.ts';
import { applyRestaurantAction } from './src/store/stateEngine.ts';
import type { RestaurantAction } from './src/store/stateEngine.ts';
import type { RestaurantState, RolStaff } from './src/types/restaurant.ts';
import { usdToBs } from './src/utils/formatters.ts';
import {
  closeDb,
  countAdminsInDb,
  createSqliteBackupCopy,
  deleteStaffUser,
  findStaffUserById,
  getDbFilePath,
  getDbJournalMode,
  insertStaffUser,
  listStaffUsersPublic,
  loadSnapshotFromDb,
  saveSnapshotToDb,
  updateStaffUser,
} from './server/db.ts';
import type { PersistedSnapshot } from './server/db.ts';
import type {
  CategoriaInventario,
  CondicionPagoCompra,
  MetodoPagoErp,
  OrigenProductoInventario,
  UbicacionInventario,
  UnidadInventario,
} from './src/types/erp.ts';
import {
  abonarCuentaPorCobrar,
  abonarCuentaPorPagar,
  ajustarStockInventario,
  createInventarioItem,
  createProveedor,
  deleteInventarioItem,
  descontarInventarioPorPedido,
  getErpSnapshot,
  registrarCompra,
  registrarCuentaPorCobrar,
  registrarCuentaPorPagar,
  seedInitialErpIfNeeded,
  updateInventarioItem,
} from './server/erpDb.ts';
import {
  authenticateByPin,
  authorizeActionForUser,
  checkPinRateLimit,
  getEnvAdminPin,
  hashPin,
  isPinAlreadyInUse,
  isValidPinFormat,
  issueSessionToken,
  needsInitialAdminSetup,
  recordPinAttempt,
  verifyPinHash,
  verifyPinForUser,
  verifySessionFromHeader,
} from './server/auth.ts';
import {
  activateLicenseKey,
  checkLicenseRateLimit,
  clearStoredLicense,
  getLicenseStatus,
  isLicenseEnforcedAndBlocked,
  recordLicenseAttempt,
} from './server/license.ts';
import { getBusinessConfig, saveBusinessConfig } from './server/businessConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const LEGACY_STATE_FILE = path.join('/tmp', 'comanda360_server_state_v1.json');

function getCaracasHoyISO(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Caracas',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function normalizeServerState(rawState: RestaurantState): RestaurantState {
  const cotizacion = rawState.cotizacionBcv?.tasaBsPorUsd
    ? rawState.cotizacionBcv
    : {
        tasaBsPorUsd: DEFAULT_TASA_BCV,
        fechaISO: '',
        actualizadoEn: Date.now(),
        origen: 'bcv_auto' as const,
        fuenteDetalle: 'BCV Oficial (referencia)',
      };

  return {
    ...rawState,
    cotizacionBcv: cotizacion,
    menu: rawState.menu.map((item) => {
      const seed = MENU_INICIAL.find((s) => s.id === item.id);
      const precioUsd =
        typeof item.precioUsd === 'number' && Number.isFinite(item.precioUsd)
          ? item.precioUsd
          : seed?.precioUsd ?? Math.round((item.precioBs / cotizacion.tasaBsPorUsd) * 100) / 100;
      return {
        ...item,
        areaDespacho: item.areaDespacho ?? seed?.areaDespacho ?? 'cocina',
        precioUsd,
        precioBs: usdToBs(precioUsd, cotizacion.tasaBsPorUsd),
      };
    }),
  };
}

function loadServerSnapshot(): PersistedSnapshot {
  return loadSnapshotFromDb(normalizeServerState, createInitialState, LEGACY_STATE_FILE);
}

function saveServerSnapshot(snapshot: PersistedSnapshot): void {
  saveSnapshotToDb(snapshot);
}

async function fetchBcvOfficialRate(): Promise<{
  tasa: number;
  fechaActualizacion?: string;
  fuente: string;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      promedio?: number;
      fechaActualizacion?: string;
    };
    const tasa = typeof data?.promedio === 'number' ? Math.round(data.promedio * 10000) / 10000 : 0;
    if (!Number.isFinite(tasa) || tasa <= 0) return null;
    return {
      tasa,
      fechaActualizacion: data.fechaActualizacion,
      fuente: 'BCV Oficial (dolarapi)',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  let currentSnapshot = loadServerSnapshot();
  const sseClients = new Set<express.Response>();
  let bcvSyncInFlight: Promise<boolean> | null = null;
  let lastAutoBcvAttemptMs = 0;

  const sanitizeSnapshotForPublic = (snapshot: PersistedSnapshot): PersistedSnapshot => ({
    version: snapshot.version,
    state: {
      ...snapshot.state,
      cierres: [],
    },
  });

  const broadcastToClients = (snapshot: PersistedSnapshot) => {
    const publicPayload = `data: ${JSON.stringify(sanitizeSnapshotForPublic(snapshot))}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(publicPayload);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const syncBcvFromOfficial = async (force: boolean): Promise<boolean> => {
    const hoyISO = getCaracasHoyISO();
    const cot = currentSnapshot.state.cotizacionBcv;
    const esMismoDia = cot?.fechaISO === hoyISO;

    if (!force) {
      if (esMismoDia) return false;
      if (Date.now() - lastAutoBcvAttemptMs < 10 * 60 * 1000) return false;
    }

    if (bcvSyncInFlight) return bcvSyncInFlight;

    bcvSyncInFlight = (async () => {
      lastAutoBcvAttemptMs = Date.now();
      const fetched = await fetchBcvOfficialRate();
      if (!fetched) return false;

      const result = applyRestaurantAction(currentSnapshot.state, {
        type: 'ACTUALIZAR_TASA_BCV',
        tasaBsPorUsd: fetched.tasa,
        origen: 'bcv_auto',
        fechaISO: hoyISO,
        fuenteDetalle: fetched.fuente,
      });

      if (!result.ok) return false;

      const nextSnapshot: PersistedSnapshot = {
        version: currentSnapshot.version + 1,
        state: result.state,
      };
      saveServerSnapshot(nextSnapshot);
      currentSnapshot = nextSnapshot;
      broadcastToClients(currentSnapshot);
      return true;
    })();

    try {
      return await bcvSyncInFlight;
    } finally {
      bcvSyncInFlight = null;
    }
  };

  // Actualizar automáticamente al BCV al iniciar el sistema cada día
  await syncBcvFromOfficial(true);
  seedInitialErpIfNeeded(currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV);

  // --- Autenticación por PIN y gestión de privilegios ---
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      needsAdminSetup: needsInitialAdminSetup(),
      envAdminConfigured: Boolean(getEnvAdminPin()),
    });
  });

  // --- Licenciamiento por ID Machine (Demo, Un mes, Semestral, Anual, Vitalicia) ---
  app.get('/api/license/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getLicenseStatus());
  });

  app.post('/api/license/activate', (req, res) => {
    const ipKey = req.ip || 'local';
    const limit = checkLicenseRateLimit(ipKey);
    if (!limit.allowed) {
      res.status(429).json({
        ok: false,
        error: `Demasiados intentos de activación. Espera ${limit.retryAfterSec} segundos.`,
      });
      return;
    }

    const licenseKey = typeof req.body?.licenseKey === 'string' ? req.body.licenseKey : '';
    const result = activateLicenseKey(licenseKey);
    if (!result.ok) {
      if (result.statusCode !== 503) {
        recordLicenseAttempt(ipKey, false);
      }
      res.status(result.statusCode).json({
        ok: false,
        error: result.error,
      });
      return;
    }

    recordLicenseAttempt(ipKey, true);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, license: result.status });
  });

  app.post('/api/license/clear', (req, res) => {
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede retirar la licencia activa.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, license: clearStoredLicense() });
  });

  const requireValidLicense = (req: express.Request, res: express.Response): boolean => {
    if (isLicenseEnforcedAndBlocked()) {
      const status = getLicenseStatus();
      res.status(402).json({
        ok: false,
        code: 'LICENSE_REQUIRED',
        error: status.message,
      });
      return false;
    }
    return true;
  };

  // --- Configuración del negocio (identidad, razón social, RIF, logo y contacto) ---
  app.get('/api/config/business', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, config: getBusinessConfig(currentSnapshot.state) });
  });

  app.put('/api/config/business', (req, res) => {
    if (!requireValidLicense(req, res)) return;
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede modificar la configuración del negocio.',
      });
      return;
    }

    const result = saveBusinessConfig(req.body);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }

    const { config } = result;
    const nextState: RestaurantState = {
      ...currentSnapshot.state,
      nombreRestaurante: config.nombreComercial,
      datosPagoMovil: {
        ...currentSnapshot.state.datosPagoMovil,
        rif: config.rif || currentSnapshot.state.datosPagoMovil.rif,
        titular: config.razonSocial || currentSnapshot.state.datosPagoMovil.titular,
      },
    };
    const nextSnapshot: PersistedSnapshot = {
      version: currentSnapshot.version + 1,
      state: nextState,
    };
    try {
      saveServerSnapshot(nextSnapshot);
      currentSnapshot = nextSnapshot;
      broadcastToClients(currentSnapshot);
    } catch {
      // la configuración principal ya quedó guardada en app_meta
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, config });
  });

  app.get('/api/network-info', (_req, res) => {
    const interfaces = os.networkInterfaces();
    const isWsl =
      Boolean(process.env.WSL_DISTRO_NAME) ||
      os.release().toLowerCase().includes('microsoft');

    const candidates: {
      address: string;
      iface: string;
      isVirtual: boolean;
      isWifi: boolean;
      score: number;
    }[] = [];

    for (const [ifaceName, addrs] of Object.entries(interfaces)) {
      if (!addrs) continue;
      const lowerName = ifaceName.toLowerCase();
      const isVirtualAdapter =
        isWsl ||
        lowerName.includes('virtual') ||
        lowerName.includes('vmware') ||
        lowerName.includes('vbox') ||
        lowerName.includes('hyper-v') ||
        lowerName.includes('vethernet') ||
        lowerName.includes('default switch') ||
        lowerName.includes('docker') ||
        lowerName.includes('wsl') ||
        lowerName.includes('loopback') ||
        lowerName.includes('tailscale') ||
        lowerName.includes('zerotier') ||
        lowerName.includes('hamachi') ||
        lowerName.includes('wireguard') ||
        lowerName.includes('vpn') ||
        lowerName.includes('tap') ||
        lowerName.includes('tun') ||
        lowerName.includes('bluetooth') ||
        lowerName.includes('npcap') ||
        lowerName.includes('bridge') ||
        lowerName.startsWith('br-');

      const isWifi =
        !isVirtualAdapter &&
        (lowerName.includes('wi-fi') ||
          lowerName.includes('wifi') ||
          lowerName.includes('wlan') ||
          lowerName.includes('inalámbrica') ||
          lowerName.includes('inalambrica'));

      for (const info of addrs) {
        if (info.family !== 'IPv4' || info.internal) continue;
        if (info.address.startsWith('169.254.')) continue;

        const isRfc1918VirtualSubnet = /^172\.(1[6-9]|2[0-9]|3[01])\.\d+\.1$/.test(info.address);
        const isVirtual = isVirtualAdapter || isRfc1918VirtualSubnet;

        let score = 0;
        if (!isVirtual) score += 100;
        if (isWifi) {
          score += 40;
        } else if (
          !isVirtual &&
          (lowerName.includes('ethernet') || lowerName.includes('eth') || lowerName.includes('en'))
        ) {
          score += 20;
        }
        if (info.address.startsWith('192.168.')) score += 25;
        else if (info.address.startsWith('10.')) score += 15;

        candidates.push({ address: info.address, iface: ifaceName, isVirtual, isWifi, score });
      }
    }

    candidates.sort((a, b) => b.score - a.score);

    const physicalCandidates = candidates.filter((c) => !c.isVirtual);
    const localIps = Array.from(new Set(physicalCandidates.map((c) => c.address)));
    const allIps = Array.from(new Set(candidates.map((c) => c.address)));
    const primaryIp = localIps[0] ?? null;

    const hostname = os.hostname();
    const mdnsHost = hostname ? `${hostname.replace(/\.local$/i, '')}.local` : null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      port: PORT,
      isWsl,
      hostname,
      mdnsHost,
      localIps,
      allIps,
      candidates: candidates.map(({ address, iface, isVirtual, isWifi }) => ({
        address,
        iface,
        isVirtual,
        isWifi,
      })),
      suggestedOrigin: primaryIp ? `http://${primaryIp}:${PORT}` : null,
      mdnsOrigin: !isWsl && mdnsHost ? `http://${mdnsHost}:${PORT}` : null,
    });
  });

  app.post('/api/auth/bootstrap-admin', (req, res) => {
    if (!needsInitialAdminSetup()) {
      res.status(409).json({
        ok: false,
        error: 'El acceso de Administrador ya está configurado.',
      });
      return;
    }

    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : 'Administrador';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (!nombre || nombre.length > 40) {
      res.status(400).json({ ok: false, error: 'Ingresa un nombre válido (máx. 40 caracteres).' });
      return;
    }
    if (!isValidPinFormat(pin)) {
      res.status(400).json({ ok: false, error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' });
      return;
    }

    const adminUser = {
      id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nombre,
      rol: 'admin' as const,
      pinHash: hashPin(pin),
      activo: true,
      creadoEn: Date.now(),
      ultimoAccesoEn: Date.now(),
    };
    insertStaffUser(adminUser);

    const publicUser = {
      id: adminUser.id,
      nombre: adminUser.nombre,
      rol: adminUser.rol,
      activo: adminUser.activo,
      creadoEn: adminUser.creadoEn,
      ultimoAccesoEn: adminUser.ultimoAccesoEn,
    };
    const token = issueSessionToken(publicUser);
    res.json({ ok: true, token, user: publicUser });
  });

  app.post('/api/auth/login', (req, res) => {
    const ipKey = req.ip || 'local';
    const limit = checkPinRateLimit(ipKey);
    if (!limit.allowed) {
      res.status(429).json({
        ok: false,
        error: `Demasiados intentos fallidos. Espera ${limit.retryAfterSec} segundos.`,
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!isValidPinFormat(pin)) {
      recordPinAttempt(ipKey, false);
      res.status(400).json({ ok: false, error: 'Ingresa un PIN numérico de 4 a 8 dígitos.' });
      return;
    }

    const user = authenticateByPin(pin);
    if (!user) {
      recordPinAttempt(ipKey, false);
      res.status(401).json({ ok: false, error: 'PIN incorrecto o usuario desactivado.' });
      return;
    }

    recordPinAttempt(ipKey, true);
    const token = issueSessionToken(user);
    res.json({ ok: true, token, user });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = verifySessionFromHeader(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Sesión no válida o expirada.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, user });
  });

  app.post('/api/auth/change-pin', (req, res) => {
    const user = verifySessionFromHeader(req.headers.authorization);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Debes iniciar sesión primero.' });
      return;
    }
    if (user.id === 'env-admin') {
      res.status(400).json({
        ok: false,
        error: 'El PIN maestro configurado por variable de entorno se cambia desde la configuración del entorno.',
      });
      return;
    }

    const currentPin = typeof req.body?.currentPin === 'string' ? req.body.currentPin.trim() : '';
    const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
    const record = findStaffUserById(user.id);
    if (!record || !verifyPinHash(currentPin, record.pinHash)) {
      res.status(401).json({ ok: false, error: 'El PIN actual es incorrecto.' });
      return;
    }
    if (!isValidPinFormat(newPin)) {
      res.status(400).json({ ok: false, error: 'El nuevo PIN debe tener entre 4 y 8 dígitos.' });
      return;
    }
    if (isPinAlreadyInUse(newPin, user.id)) {
      res.status(409).json({ ok: false, error: 'Ese PIN ya está asignado a otro usuario.' });
      return;
    }

    updateStaffUser(user.id, { pinHash: hashPin(newPin) });
    res.json({ ok: true });
  });

  // --- Gestión de usuarios de personal (solo Administrador) ---
  app.get('/api/admin/users', (req, res) => {
    const user = verifySessionFromHeader(req.headers.authorization);
    if (!user || user.rol !== 'admin') {
      res.status(user ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede ver los usuarios del sistema.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, users: listStaffUsersPublic() });
  });

  app.post('/api/admin/users', (req, res) => {
    const user = verifySessionFromHeader(req.headers.authorization);
    if (!user || user.rol !== 'admin') {
      res.status(user ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede crear usuarios.',
      });
      return;
    }

    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const rolRaw = req.body?.rol;
    const rol: RolStaff | null =
      rolRaw === 'admin' || rolRaw === 'cajero' || rolRaw === 'cocina' ? rolRaw : null;
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (!nombre || nombre.length > 40) {
      res.status(400).json({ ok: false, error: 'Ingresa un nombre válido (máx. 40 caracteres).' });
      return;
    }
    if (!rol) {
      res.status(400).json({ ok: false, error: 'Rol inválido. Usa Administrador, Cajero o Cocina.' });
      return;
    }
    if (!isValidPinFormat(pin)) {
      res.status(400).json({ ok: false, error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' });
      return;
    }
    if (isPinAlreadyInUse(pin)) {
      res.status(409).json({ ok: false, error: 'Ese PIN ya pertenece a otro usuario activo o inactivo.' });
      return;
    }

    const nuevo = {
      id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nombre,
      rol,
      pinHash: hashPin(pin),
      activo: true,
      creadoEn: Date.now(),
    };
    insertStaffUser(nuevo);
    const { pinHash: _omit, ...pub } = nuevo;
    res.json({ ok: true, user: pub, users: listStaffUsersPublic() });
  });

  app.patch('/api/admin/users/:id', (req, res) => {
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede editar usuarios.',
      });
      return;
    }

    const targetId = String(req.params.id || '');
    const target = findStaffUserById(targetId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Usuario no encontrado.' });
      return;
    }

    const nextNombre =
      typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : target.nombre;
    if (!nextNombre || nextNombre.length > 40) {
      res.status(400).json({ ok: false, error: 'El nombre debe tener entre 1 y 40 caracteres.' });
      return;
    }

    const nextRol: RolStaff =
      req.body?.rol === 'admin' || req.body?.rol === 'cajero' || req.body?.rol === 'cocina'
        ? req.body.rol
        : target.rol;

    const nextActivo =
      typeof req.body?.activo === 'boolean' ? req.body.activo : target.activo;

    const eraAdminActivo = target.rol === 'admin' && target.activo;
    const sigueSiendoAdminActivo = nextRol === 'admin' && nextActivo;
    if (eraAdminActivo && !sigueSiendoAdminActivo && !getEnvAdminPin() && countAdminsInDb() <= 1) {
      res.status(400).json({
        ok: false,
        error: 'Debe permanecer al menos un Administrador activo en el sistema.',
      });
      return;
    }

    let nextPinHash: string | undefined;
    if (typeof req.body?.pin === 'string' && req.body.pin.trim() !== '') {
      const pin = req.body.pin.trim();
      if (!isValidPinFormat(pin)) {
        res.status(400).json({ ok: false, error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' });
        return;
      }
      if (isPinAlreadyInUse(pin, targetId)) {
        res.status(409).json({ ok: false, error: 'Ese PIN ya está en uso por otro usuario.' });
        return;
      }
      nextPinHash = hashPin(pin);
    }

    updateStaffUser(targetId, {
      nombre: nextNombre,
      rol: nextRol,
      activo: nextActivo,
      pinHash: nextPinHash,
    });
    res.json({ ok: true, users: listStaffUsersPublic() });
  });

  app.delete('/api/admin/users/:id', (req, res) => {
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede eliminar usuarios.',
      });
      return;
    }

    const targetId = String(req.params.id || '');
    if (targetId === actor.id) {
      res.status(400).json({ ok: false, error: 'No puedes eliminar tu propio usuario en sesión.' });
      return;
    }
    const target = findStaffUserById(targetId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Usuario no encontrado.' });
      return;
    }
    if (target.rol === 'admin' && target.activo && !getEnvAdminPin() && countAdminsInDb() <= 1) {
      res.status(400).json({
        ok: false,
        error: 'Debe permanecer al menos un Administrador activo.',
      });
      return;
    }

    deleteStaffUser(targetId);
    res.json({ ok: true, users: listStaffUsersPublic() });
  });

  // --- Respaldo SQLite descargable (solo Administrador) ---
  app.get('/api/backup', async (req, res) => {
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede descargar el respaldo de la base de datos.',
      });
      return;
    }

    let tmpBackupPath: string | null = null;
    try {
      tmpBackupPath = await createSqliteBackupCopy();
      const hoy = getCaracasHoyISO();
      const downloadName = `comanda360-respaldo-${hoy}.db`;
      res.setHeader('Cache-Control', 'no-store');
      res.download(tmpBackupPath, downloadName, (err) => {
        if (tmpBackupPath) {
          fs.unlink(tmpBackupPath, () => {});
        }
        if (err && !res.headersSent) {
          res.status(500).json({ ok: false, error: 'Error al enviar el respaldo SQLite.' });
        }
      });
    } catch {
      if (tmpBackupPath) {
        fs.unlink(tmpBackupPath, () => {});
      }
      res.status(500).json({ ok: false, error: 'No se pudo generar el respaldo SQLite.' });
    }
  });

  // --- Módulo Compras, CXP, CXC e Inventario (Cajero o Administrador) ---
  const VALID_INV_ORIGENES = new Set<OrigenProductoInventario>([
    'produccion_propia',
    'compra_directa',
  ]);
  const VALID_INV_CATEGORIAS = new Set<CategoriaInventario>([
    'empanadas_pasteles',
    'arepas_salados',
    'tortas_postres',
    'panaderia_panques',
    'bebidas_refrescos',
    'chocolates_golosinas',
    'otros',
  ]);
  const VALID_INV_UNIDADES = new Set<UnidadInventario>([
    'und',
    'porcion',
    'paq',
    'caja',
    'botella',
    'lata',
    'kg',
  ]);
  const VALID_INV_UBICACIONES = new Set<UbicacionInventario>([
    'Vitrina / Mostrador',
    'Nevera Autoservicio',
    'Cocina / Caliente',
    'Depósito',
  ]);
  const VALID_METODOS_ERP = new Set<MetodoPagoErp>([
    'pago_movil',
    'transferencia',
    'efectivo_usd',
    'efectivo_bs',
    'tarjeta',
    'biopago',
  ]);

  const requireErpOperator = (req: express.Request, res: express.Response) => {
    if (!requireValidLicense(req, res)) return null;
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || (actor.rol !== 'admin' && actor.rol !== 'cajero')) {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Se requiere acceso de Administrador o Cajero para gestionar Compras, Inventario, CXP y CXC.',
      });
      return null;
    }
    return actor;
  };

  app.get('/api/erp/snapshot', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      data: getErpSnapshot(),
      tasaBcv: currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV,
    });
  });

  app.post('/api/erp/inventario', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const origen = (req.body?.origen ?? 'produccion_propia') as OrigenProductoInventario;
    const categoria = req.body?.categoria as CategoriaInventario;
    const unidad = req.body?.unidad as UnidadInventario;
    const ubicacion = req.body?.ubicacion as UbicacionInventario;
    const stockActual = Number(req.body?.stockActual ?? 0);
    const stockMinimo = Number(req.body?.stockMinimo ?? 0);
    const costoUnitarioUsd = Number(req.body?.costoUnitarioUsd ?? 0);
    const precioVentaUsd = Number(req.body?.precioVentaUsd ?? 0);
    const codigoBarras =
      typeof req.body?.codigoBarras === 'string' ? req.body.codigoBarras.trim() : undefined;
    const menuItemId =
      typeof req.body?.menuItemId === 'string' ? req.body.menuItemId.trim() : undefined;

    if (codigoBarras && codigoBarras.length > 64) {
      res.status(400).json({ ok: false, error: 'El código de barras no puede exceder 64 caracteres.' });
      return;
    }
    if (!nombre || nombre.length > 80) {
      res.status(400).json({ ok: false, error: 'El nombre del producto es obligatorio (máx. 80 caracteres).' });
      return;
    }
    if (!VALID_INV_ORIGENES.has(origen)) {
      res.status(400).json({ ok: false, error: 'Origen del producto inválido.' });
      return;
    }
    if (!VALID_INV_CATEGORIAS.has(categoria)) {
      res.status(400).json({ ok: false, error: 'Categoría de inventario inválida.' });
      return;
    }
    if (!VALID_INV_UNIDADES.has(unidad)) {
      res.status(400).json({ ok: false, error: 'Unidad de medida inválida.' });
      return;
    }
    if (!VALID_INV_UBICACIONES.has(ubicacion)) {
      res.status(400).json({ ok: false, error: 'Ubicación inválida.' });
      return;
    }
    if (!Number.isFinite(stockActual) || stockActual < 0 || !Number.isFinite(stockMinimo) || stockMinimo < 0) {
      res.status(400).json({ ok: false, error: 'El stock inicial y mínimo deben ser mayores o iguales a 0.' });
      return;
    }
    if (
      !Number.isFinite(costoUnitarioUsd) ||
      costoUnitarioUsd < 0 ||
      !Number.isFinite(precioVentaUsd) ||
      precioVentaUsd < 0
    ) {
      res.status(400).json({ ok: false, error: 'El costo unitario y el precio de venta en USD no pueden ser negativos.' });
      return;
    }

    const item = createInventarioItem(
      {
        codigoBarras,
        nombre,
        origen,
        categoria,
        unidad,
        ubicacion,
        stockActual,
        stockMinimo,
        costoUnitarioUsd,
        precioVentaUsd,
        menuItemId,
      },
      actor.nombre
    );
    res.json({ ok: true, item, data: getErpSnapshot() });
  });

  app.patch('/api/erp/inventario/:id', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const id = String(req.params.id || '');
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const origen = (req.body?.origen ?? 'produccion_propia') as OrigenProductoInventario;
    const categoria = req.body?.categoria as CategoriaInventario;
    const unidad = req.body?.unidad as UnidadInventario;
    const ubicacion = req.body?.ubicacion as UbicacionInventario;
    const stockMinimo = Number(req.body?.stockMinimo ?? 0);
    const costoUnitarioUsd = Number(req.body?.costoUnitarioUsd ?? 0);
    const precioVentaUsd = Number(req.body?.precioVentaUsd ?? 0);
    const codigoBarras =
      typeof req.body?.codigoBarras === 'string' ? req.body.codigoBarras.trim() : undefined;
    const menuItemId =
      typeof req.body?.menuItemId === 'string' ? req.body.menuItemId.trim() : undefined;
    const activo = typeof req.body?.activo === 'boolean' ? req.body.activo : true;

    if (codigoBarras && codigoBarras.length > 64) {
      res.status(400).json({ ok: false, error: 'El código de barras no puede exceder 64 caracteres.' });
      return;
    }
    if (!nombre || nombre.length > 80) {
      res.status(400).json({ ok: false, error: 'El nombre del producto es obligatorio.' });
      return;
    }
    if (
      !VALID_INV_ORIGENES.has(origen) ||
      !VALID_INV_CATEGORIAS.has(categoria) ||
      !VALID_INV_UNIDADES.has(unidad) ||
      !VALID_INV_UBICACIONES.has(ubicacion)
    ) {
      res.status(400).json({ ok: false, error: 'Origen, categoría, unidad o ubicación inválida.' });
      return;
    }
    if (
      !Number.isFinite(stockMinimo) ||
      stockMinimo < 0 ||
      !Number.isFinite(costoUnitarioUsd) ||
      costoUnitarioUsd < 0 ||
      !Number.isFinite(precioVentaUsd) ||
      precioVentaUsd < 0
    ) {
      res.status(400).json({ ok: false, error: 'Stock mínimo, costo y precio de venta deben ser mayores o iguales a 0.' });
      return;
    }

    const result = updateInventarioItem(id, {
      codigoBarras,
      nombre,
      origen,
      categoria,
      unidad,
      ubicacion,
      stockMinimo,
      costoUnitarioUsd,
      precioVentaUsd,
      menuItemId,
      activo,
    });
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, data: getErpSnapshot() });
  });

  app.delete('/api/erp/inventario/:id', (req, res) => {
    if (!requireValidLicense(req, res)) return;
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || actor.rol !== 'admin') {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Solo un Administrador puede eliminar productos del inventario.',
      });
      return;
    }
    const result = deleteInventarioItem(String(req.params.id || ''));
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, data: getErpSnapshot() });
  });

  app.post('/api/erp/inventario/:id/ajuste', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const itemId = String(req.params.id || '');
    const tipo = req.body?.tipo;
    const cantidad = Number(req.body?.cantidad ?? 0);
    const referencia = typeof req.body?.referencia === 'string' ? req.body.referencia.trim() : '';

    if (
      tipo !== 'entrada_produccion' &&
      tipo !== 'ajuste_entrada' &&
      tipo !== 'ajuste_salida' &&
      tipo !== 'merma'
    ) {
      res.status(400).json({ ok: false, error: 'Tipo de movimiento inválido.' });
      return;
    }
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      res.status(400).json({ ok: false, error: 'La cantidad del movimiento debe ser mayor a 0.' });
      return;
    }

    const result = ajustarStockInventario({ itemId, tipo, cantidad, referencia }, actor.nombre);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, data: getErpSnapshot() });
  });

  app.post('/api/erp/proveedores', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const rif = typeof req.body?.rif === 'string' ? req.body.rif.trim() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
    const contacto = typeof req.body?.contacto === 'string' ? req.body.contacto.trim() : '';
    const categoriaPrincipal =
      typeof req.body?.categoriaPrincipal === 'string' ? req.body.categoriaPrincipal.trim() : 'General';
    const rawDias = Number(req.body?.diasCredito ?? 0);
    const diasCredito = Number.isFinite(rawDias) ? Math.max(0, Math.min(365, Math.floor(rawDias))) : 0;

    if (!nombre || nombre.length > 80) {
      res.status(400).json({ ok: false, error: 'El nombre o razón social del proveedor es obligatorio.' });
      return;
    }

    const proveedor = createProveedor({
      nombre,
      rif,
      telefono,
      contacto,
      categoriaPrincipal,
      diasCredito,
    });
    res.json({ ok: true, proveedor, data: getErpSnapshot() });
  });

  app.post('/api/erp/compras', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const proveedorId = typeof req.body?.proveedorId === 'string' ? req.body.proveedorId.trim() : '';
    const numeroFactura = typeof req.body?.numeroFactura === 'string' ? req.body.numeroFactura.trim() : '';
    const numeroControl = typeof req.body?.numeroControl === 'string' ? req.body.numeroControl.trim() : '';
    const fechaISO = typeof req.body?.fechaISO === 'string' ? req.body.fechaISO.trim() : getCaracasHoyISO();
    const condicionPago = req.body?.condicionPago as CondicionPagoCompra;
    const fechaVencimientoISO =
      typeof req.body?.fechaVencimientoISO === 'string' ? req.body.fechaVencimientoISO.trim() : undefined;
    const metodoPagoContado = req.body?.metodoPagoContado as MetodoPagoErp | undefined;
    const aplicaIva = req.body?.aplicaIva !== undefined ? Boolean(req.body.aplicaIva) : undefined;
    const notas = typeof req.body?.notas === 'string' ? req.body.notas.trim() : '';
    const items = Array.isArray(req.body?.items)
      ? req.body.items.map(
          (it: {
            itemId?: unknown;
            cantidad?: unknown;
            costoUnitarioUsd?: unknown;
            presentacion?: unknown;
            unidadesPorPresentacion?: unknown;
            cantidadPresentaciones?: unknown;
            costoPorPresentacionUsd?: unknown;
            precioVentaUsd?: unknown;
            porcentajeGanancia?: unknown;
            gravadoIva?: unknown;
          }) => ({
            itemId: typeof it?.itemId === 'string' ? it.itemId : '',
            cantidad: Number(it?.cantidad ?? 0),
            costoUnitarioUsd: Number(it?.costoUnitarioUsd ?? 0),
            presentacion:
              it?.presentacion === 'unidad' ||
              it?.presentacion === 'caja' ||
              it?.presentacion === 'display' ||
              it?.presentacion === 'saco' ||
              it?.presentacion === 'bulto'
                ? it.presentacion
                : 'unidad',
            unidadesPorPresentacion: Number(it?.unidadesPorPresentacion ?? 1),
            cantidadPresentaciones: Number(it?.cantidadPresentaciones ?? it?.cantidad ?? 0),
            costoPorPresentacionUsd: Number(it?.costoPorPresentacionUsd ?? it?.costoUnitarioUsd ?? 0),
            precioVentaUsd: Number(it?.precioVentaUsd ?? 0),
            porcentajeGanancia: Number(it?.porcentajeGanancia ?? 0),
            gravadoIva: it?.gravadoIva !== undefined ? Boolean(it.gravadoIva) : true,
          })
        )
      : [];

    if (!proveedorId) {
      res.status(400).json({ ok: false, error: 'Selecciona un proveedor.' });
      return;
    }
    if (condicionPago !== 'contado' && condicionPago !== 'credito') {
      res.status(400).json({ ok: false, error: 'Condición de pago inválida (contado o crédito).' });
      return;
    }
    if (condicionPago === 'contado' && metodoPagoContado && !VALID_METODOS_ERP.has(metodoPagoContado)) {
      res.status(400).json({ ok: false, error: 'Método de pago inválido.' });
      return;
    }

    const tasaBcv = currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV;
    const result = registrarCompra(
      {
        proveedorId,
        numeroFactura,
        numeroControl,
        fechaISO,
        condicionPago,
        fechaVencimientoISO,
        metodoPagoContado,
        tasaBcv,
        aplicaIva,
        notas,
        items,
      },
      actor.nombre
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, compra: result.compra, data: getErpSnapshot() });
  });

  app.post('/api/erp/cxp', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const proveedorId = typeof req.body?.proveedorId === 'string' ? req.body.proveedorId.trim() : undefined;
    const proveedorNombre =
      typeof req.body?.proveedorNombre === 'string' ? req.body.proveedorNombre.trim() : '';
    const concepto = typeof req.body?.concepto === 'string' ? req.body.concepto.trim() : '';
    const numeroDocumento =
      typeof req.body?.numeroDocumento === 'string' ? req.body.numeroDocumento.trim() : '';
    const fechaEmisionISO =
      typeof req.body?.fechaEmisionISO === 'string' ? req.body.fechaEmisionISO.trim() : getCaracasHoyISO();
    const fechaVencimientoISO =
      typeof req.body?.fechaVencimientoISO === 'string' ? req.body.fechaVencimientoISO.trim() : getCaracasHoyISO();
    const montoTotalUsd = Number(req.body?.montoTotalUsd ?? 0);
    const notas = typeof req.body?.notas === 'string' ? req.body.notas.trim() : '';

    if (!proveedorNombre || !concepto) {
      res.status(400).json({ ok: false, error: 'Indica el proveedor/acreedor y el concepto de la deuda.' });
      return;
    }
    if (!Number.isFinite(montoTotalUsd) || montoTotalUsd <= 0) {
      res.status(400).json({ ok: false, error: 'El monto total en USD debe ser mayor a 0.' });
      return;
    }

    const tasaBcv = currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV;
    const cxp = registrarCuentaPorPagar({
      proveedorId,
      proveedorNombre,
      concepto,
      numeroDocumento,
      fechaEmisionISO,
      fechaVencimientoISO,
      tasaBcv,
      montoTotalUsd,
      notas,
    });
    res.json({ ok: true, cuenta: cxp, data: getErpSnapshot() });
  });

  app.post('/api/erp/cxp/:id/abono', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const cuentaId = String(req.params.id || '');
    const montoUsd = Number(req.body?.montoUsd ?? 0);
    const metodo = req.body?.metodo as MetodoPagoErp;
    const referencia = typeof req.body?.referencia === 'string' ? req.body.referencia.trim() : '';
    const nota = typeof req.body?.nota === 'string' ? req.body.nota.trim() : '';

    if (!VALID_METODOS_ERP.has(metodo)) {
      res.status(400).json({ ok: false, error: 'Método de pago inválido.' });
      return;
    }
    const tasaBcv = currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV;
    const result = abonarCuentaPorPagar(
      { cuentaId, montoUsd, tasaBcv, metodo, referencia, nota },
      actor.nombre
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, data: getErpSnapshot() });
  });

  app.post('/api/erp/cxc', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const clienteNombre =
      typeof req.body?.clienteNombre === 'string' ? req.body.clienteNombre.trim() : '';
    const clienteDocumento =
      typeof req.body?.clienteDocumento === 'string' ? req.body.clienteDocumento.trim() : '';
    const clienteTelefono =
      typeof req.body?.clienteTelefono === 'string' ? req.body.clienteTelefono.trim() : '';
    const concepto = typeof req.body?.concepto === 'string' ? req.body.concepto.trim() : '';
    const pedidoId = typeof req.body?.pedidoId === 'string' ? req.body.pedidoId.trim() : undefined;
    const fechaEmisionISO =
      typeof req.body?.fechaEmisionISO === 'string' ? req.body.fechaEmisionISO.trim() : getCaracasHoyISO();
    const fechaVencimientoISO =
      typeof req.body?.fechaVencimientoISO === 'string' ? req.body.fechaVencimientoISO.trim() : getCaracasHoyISO();
    const montoTotalUsd = Number(req.body?.montoTotalUsd ?? 0);
    const notas = typeof req.body?.notas === 'string' ? req.body.notas.trim() : '';

    if (!clienteNombre || !concepto) {
      res.status(400).json({ ok: false, error: 'Indica el nombre del cliente y el concepto por cobrar.' });
      return;
    }
    if (!Number.isFinite(montoTotalUsd) || montoTotalUsd <= 0) {
      res.status(400).json({ ok: false, error: 'El monto total en USD debe ser mayor a 0.' });
      return;
    }

    const tasaBcv = currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV;
    const cxc = registrarCuentaPorCobrar({
      clienteNombre,
      clienteDocumento,
      clienteTelefono,
      concepto,
      pedidoId,
      fechaEmisionISO,
      fechaVencimientoISO,
      tasaBcv,
      montoTotalUsd,
      notas,
    });
    res.json({ ok: true, cuenta: cxc, data: getErpSnapshot() });
  });

  app.post('/api/erp/cxc/:id/abono', (req, res) => {
    const actor = requireErpOperator(req, res);
    if (!actor) return;

    const cuentaId = String(req.params.id || '');
    const montoUsd = Number(req.body?.montoUsd ?? 0);
    const metodo = req.body?.metodo as MetodoPagoErp;
    const referencia = typeof req.body?.referencia === 'string' ? req.body.referencia.trim() : '';
    const nota = typeof req.body?.nota === 'string' ? req.body.nota.trim() : '';

    if (!VALID_METODOS_ERP.has(metodo)) {
      res.status(400).json({ ok: false, error: 'Método de cobro inválido.' });
      return;
    }
    const tasaBcv = currentSnapshot.state.cotizacionBcv?.tasaBsPorUsd || DEFAULT_TASA_BCV;
    const result = abonarCuentaPorCobrar(
      { cuentaId, montoUsd, tasaBcv, metodo, referencia, nota },
      actor.nombre
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, data: getErpSnapshot() });
  });

  app.get('/api/state', async (req, res) => {
    const hoyISO = getCaracasHoyISO();
    if (currentSnapshot.state.cotizacionBcv?.fechaISO !== hoyISO) {
      await syncBcvFromOfficial(false);
    }
    const actor = verifySessionFromHeader(req.headers.authorization);
    const puedeVerCierres = actor && (actor.rol === 'admin' || actor.rol === 'cajero');
    res.setHeader('Cache-Control', 'no-store');
    res.json(puedeVerCierres ? currentSnapshot : sanitizeSnapshotForPublic(currentSnapshot));
  });

  app.post('/api/bcv/sync', async (req, res) => {
    if (!requireValidLicense(req, res)) return;
    const actor = verifySessionFromHeader(req.headers.authorization);
    if (!actor || (actor.rol !== 'admin' && actor.rol !== 'cajero')) {
      res.status(actor ? 403 : 401).json({
        ok: false,
        error: 'Se requiere acceso de Cajero o Administrador para sincronizar la tasa BCV.',
      });
      return;
    }
    const updated = await syncBcvFromOfficial(true);
    if (!updated) {
      res.status(502).json({
        ok: false,
        error: 'No se pudo obtener la tasa oficial del BCV en este momento.',
        version: currentSnapshot.version,
        state: currentSnapshot.state,
      });
      return;
    }
    res.json({
      ok: true,
      version: currentSnapshot.version,
      state: currentSnapshot.state,
    });
  });

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(sanitizeSnapshotForPublic(currentSnapshot))}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.post('/api/action', (req, res) => {
    if (!requireValidLicense(req, res)) return;
    const action = req.body?.action as RestaurantAction | undefined;
    if (!action || typeof action.type !== 'string') {
      res.status(400).json({ ok: false, error: 'Acción inválida.' });
      return;
    }

    const actor = verifySessionFromHeader(req.headers.authorization);
    const authCheck = authorizeActionForUser(action.type, actor);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({
        ok: false,
        error: authCheck.error,
      });
      return;
    }

    if (action.type === 'REINICIAR_CERO') {
      const ipKey = req.ip || 'local';
      const limit = checkPinRateLimit(ipKey);
      if (!limit.allowed) {
        res.status(429).json({
          ok: false,
          error: `Demasiados intentos fallidos. Espera ${limit.retryAfterSec} segundos.`,
        });
        return;
      }

      const adminPin = typeof req.body?.adminPin === 'string' ? req.body.adminPin.trim() : '';
      if (!actor || !verifyPinForUser(actor, adminPin)) {
        recordPinAttempt(ipKey, false);
        res.status(403).json({
          ok: false,
          error: 'PIN de Administrador incorrecto. No se reinició el sistema.',
        });
        return;
      }
      recordPinAttempt(ipKey, true);
    }

    const normalizedAction: RestaurantAction =
      action.type === 'ACTUALIZAR_TASA_BCV' && action.origen === 'manual'
        ? { ...action, fechaISO: getCaracasHoyISO() }
        : action;

    const result = applyRestaurantAction(currentSnapshot.state, normalizedAction);
    if (!result.ok) {
      res.json({
        ok: false,
        error: result.error,
        version: currentSnapshot.version,
        state: actor && (actor.rol === 'admin' || actor.rol === 'cajero')
          ? currentSnapshot.state
          : sanitizeSnapshotForPublic(currentSnapshot).state,
      });
      return;
    }

    const nextSnapshot: PersistedSnapshot = {
      version: currentSnapshot.version + 1,
      state: result.state,
    };
    try {
      saveServerSnapshot(nextSnapshot);
    } catch {
      res.status(500).json({
        ok: false,
        error: 'No se pudo guardar el cambio en la base de datos SQLite.',
        version: currentSnapshot.version,
        state: currentSnapshot.state,
      });
      return;
    }

    if (normalizedAction.type === 'APROBAR_PEDIDO') {
      const approvedPedido = result.state.pedidos.find((p) => p.id === normalizedAction.pedidoId);
      if (approvedPedido) {
        descontarInventarioPorPedido(approvedPedido, actor?.nombre ?? 'Caja');
      }
    }

    currentSnapshot = nextSnapshot;
    broadcastToClients(currentSnapshot);

    const responseSnapshot =
      actor && (actor.rol === 'admin' || actor.rol === 'cajero')
        ? currentSnapshot
        : sanitizeSnapshotForPublic(currentSnapshot);

    res.json({
      ok: true,
      version: responseSnapshot.version,
      state: responseSnapshot.state,
      pedido: result.pedido,
      cierre: result.cierre,
      mesa: result.mesa,
      menuItem: result.menuItem,
    });
  });

  const server = http.createServer(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const mode = getDbJournalMode();
    console.log(
      `Comanda 360 server listening on http://0.0.0.0:${PORT} (SQLite: ${getDbFilePath()}, mode: ${mode})`
    );
  });

  const handleShutdown = () => {
    closeDb();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

startServer();
