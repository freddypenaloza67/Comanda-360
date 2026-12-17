import express from 'express';
import fs from 'fs';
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
  verifySessionFromHeader,
} from './server/auth.ts';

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

  // --- Autenticación por PIN y gestión de privilegios ---
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      needsAdminSetup: needsInitialAdminSetup(),
      envAdminConfigured: Boolean(getEnvAdminPin()),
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

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  const server = app.listen(PORT, '0.0.0.0', () => {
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
