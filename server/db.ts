import fs from 'fs';
import os from 'os';
import path from 'path';
import { backup, DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import type {
  CierreDia,
  CotizacionBcv,
  DatosPagoMovil,
  MenuItem,
  Mesa,
  NotificacionLive,
  Pedido,
  PedidoItem,
  RestaurantState,
  RolStaff,
  StaffUserPublic,
} from '../src/types/restaurant.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');

export interface PersistedSnapshot {
  version: number;
  state: RestaurantState;
}

function resolveDatabasePath(): string {
  const defaultPath = path.join(WORKSPACE_ROOT, 'data', 'comanda360.db');
  const rawEnv = process.env.COMANDA360_DB_PATH?.trim();
  if (!rawEnv || rawEnv.includes('\0')) {
    return defaultPath;
  }
  const resolved = path.isAbsolute(rawEnv)
    ? path.normalize(rawEnv)
    : path.resolve(WORKSPACE_ROOT, rawEnv);
  return resolved;
}

const DB_PATH = resolveDatabasePath();

let dbInstance: DatabaseSync | null = null;

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      orden INTEGER NOT NULL,
      nombre TEXT NOT NULL,
      categoria TEXT NOT NULL,
      area_despacho TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      precio_usd REAL NOT NULL,
      precio_bs REAL NOT NULL,
      imagen_url TEXT,
      ilustracion_key TEXT,
      tiempo_prep_min INTEGER NOT NULL,
      agotado INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS mesas (
      numero INTEGER PRIMARY KEY,
      nombre TEXT,
      capacidad INTEGER NOT NULL,
      zona TEXT NOT NULL,
      estado TEXT NOT NULL,
      pedido_activo_id TEXT
    );

    CREATE TABLE IF NOT EXISTS pedidos (
      id TEXT PRIMARY KEY,
      codigo TEXT NOT NULL,
      mesa_numero INTEGER NOT NULL,
      total_usd REAL,
      base_imponible_usd REAL,
      iva_usd REAL,
      total_bs REAL NOT NULL,
      base_imponible_bs REAL NOT NULL,
      iva_bs REAL NOT NULL,
      tasa_bcv_aplicada REAL,
      estado TEXT NOT NULL,
      motivo_rechazo TEXT,
      metodo_pago TEXT,
      pago_movil_notificado INTEGER NOT NULL DEFAULT 0,
      pago_movil_referencia TEXT,
      pago_movil_notificado_en INTEGER,
      estado_pago TEXT NOT NULL,
      creado_en INTEGER NOT NULL,
      aprobado_en INTEGER,
      en_preparacion_en INTEGER,
      listo_en INTEGER,
      pagado_en INTEGER,
      rechazado_en INTEGER
    );

    CREATE TABLE IF NOT EXISTS pedido_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id TEXT NOT NULL,
      orden INTEGER NOT NULL,
      menu_item_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      area_despacho TEXT,
      precio_unitario_usd REAL,
      precio_unitario_bs REAL NOT NULL,
      cantidad INTEGER NOT NULL,
      nota TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pedido_items_pedido_id ON pedido_items(pedido_id);

    CREATE TABLE IF NOT EXISTS cierres_dia (
      id TEXT PRIMARY KEY,
      orden INTEGER NOT NULL,
      fecha_iso TEXT NOT NULL,
      fecha_etiqueta TEXT NOT NULL,
      total_ventas_usd REAL,
      total_ventas_bs REAL NOT NULL,
      cantidad_pedidos INTEGER NOT NULL,
      ticket_promedio_usd REAL,
      ticket_promedio_bs REAL NOT NULL,
      tasa_bcv_cierre REAL,
      desglose_metodos_json TEXT NOT NULL,
      desglose_metodos_usd_json TEXT,
      platos_vendidos_json TEXT NOT NULL,
      mesas_atendidas_json TEXT NOT NULL,
      cerrado_en INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      rol TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      activo INTEGER NOT NULL DEFAULT 1,
      creado_en INTEGER NOT NULL,
      ultimo_acceso_en INTEGER
    );

    CREATE TABLE IF NOT EXISTS inventario_items (
      id TEXT PRIMARY KEY,
      codigo TEXT NOT NULL,
      codigo_barras TEXT NOT NULL DEFAULT '',
      nombre TEXT NOT NULL,
      origen TEXT NOT NULL DEFAULT 'produccion_propia',
      categoria TEXT NOT NULL,
      unidad TEXT NOT NULL,
      ubicacion TEXT NOT NULL,
      stock_actual REAL NOT NULL DEFAULT 0,
      stock_minimo REAL NOT NULL DEFAULT 0,
      costo_unitario_usd REAL NOT NULL DEFAULT 0,
      precio_venta_usd REAL NOT NULL DEFAULT 0,
      menu_item_id TEXT,
      activo INTEGER NOT NULL DEFAULT 1,
      actualizado_en INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventario_movimientos (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_nombre TEXT NOT NULL,
      unidad TEXT NOT NULL,
      tipo TEXT NOT NULL,
      cantidad REAL NOT NULL,
      costo_unitario_usd REAL NOT NULL DEFAULT 0,
      referencia TEXT NOT NULL DEFAULT '',
      creado_por TEXT NOT NULL,
      creado_en INTEGER NOT NULL,
      FOREIGN KEY (item_id) REFERENCES inventario_items(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_inv_mov_item_id ON inventario_movimientos(item_id);

    CREATE TABLE IF NOT EXISTS proveedores (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      rif TEXT NOT NULL DEFAULT '',
      telefono TEXT NOT NULL DEFAULT '',
      contacto TEXT NOT NULL DEFAULT '',
      categoria_principal TEXT NOT NULL DEFAULT 'General',
      dias_credito INTEGER NOT NULL DEFAULT 0,
      creado_en INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS compras (
      id TEXT PRIMARY KEY,
      codigo TEXT NOT NULL,
      proveedor_id TEXT NOT NULL,
      proveedor_nombre TEXT NOT NULL,
      numero_factura TEXT NOT NULL DEFAULT '',
      numero_control TEXT NOT NULL DEFAULT '',
      fecha_iso TEXT NOT NULL,
      condicion_pago TEXT NOT NULL,
      fecha_vencimiento_iso TEXT,
      metodo_pago_contado TEXT,
      tasa_bcv REAL NOT NULL,
      aplica_iva INTEGER NOT NULL DEFAULT 0,
      subtotal_gravado_usd REAL NOT NULL DEFAULT 0,
      subtotal_exento_usd REAL NOT NULL DEFAULT 0,
      subtotal_usd REAL NOT NULL,
      iva_usd REAL NOT NULL,
      total_usd REAL NOT NULL,
      total_bs REAL NOT NULL,
      notas TEXT NOT NULL DEFAULT '',
      creado_por TEXT NOT NULL,
      creado_en INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS compra_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      compra_id TEXT NOT NULL,
      orden INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      unidad TEXT NOT NULL,
      cantidad REAL NOT NULL,
      costo_unitario_usd REAL NOT NULL,
      subtotal_usd REAL NOT NULL,
      presentacion TEXT NOT NULL DEFAULT 'unidad',
      unidades_por_presentacion REAL NOT NULL DEFAULT 1,
      cantidad_presentaciones REAL NOT NULL DEFAULT 0,
      costo_presentacion_usd REAL NOT NULL DEFAULT 0,
      precio_venta_usd REAL NOT NULL DEFAULT 0,
      porcentaje_ganancia REAL NOT NULL DEFAULT 0,
      gravado_iva INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (compra_id) REFERENCES compras(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_compra_items_compra_id ON compra_items(compra_id);

    CREATE TABLE IF NOT EXISTS cuentas_por_pagar (
      id TEXT PRIMARY KEY,
      codigo TEXT NOT NULL,
      compra_id TEXT,
      proveedor_id TEXT,
      proveedor_nombre TEXT NOT NULL,
      concepto TEXT NOT NULL,
      numero_documento TEXT NOT NULL DEFAULT '',
      fecha_emision_iso TEXT NOT NULL,
      fecha_vencimiento_iso TEXT NOT NULL,
      tasa_bcv REAL NOT NULL,
      monto_total_usd REAL NOT NULL,
      monto_pagado_usd REAL NOT NULL DEFAULT 0,
      saldo_pendiente_usd REAL NOT NULL,
      estado TEXT NOT NULL,
      notas TEXT NOT NULL DEFAULT '',
      creado_en INTEGER NOT NULL,
      pagado_en INTEGER
    );

    CREATE TABLE IF NOT EXISTS cxp_abonos (
      id TEXT PRIMARY KEY,
      cuenta_id TEXT NOT NULL,
      fecha_iso TEXT NOT NULL,
      monto_usd REAL NOT NULL,
      monto_bs REAL NOT NULL,
      tasa_bcv REAL NOT NULL,
      metodo TEXT NOT NULL,
      referencia TEXT NOT NULL DEFAULT '',
      nota TEXT NOT NULL DEFAULT '',
      creado_por TEXT NOT NULL,
      creado_en INTEGER NOT NULL,
      FOREIGN KEY (cuenta_id) REFERENCES cuentas_por_pagar(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_cxp_abonos_cuenta_id ON cxp_abonos(cuenta_id);

    CREATE TABLE IF NOT EXISTS cuentas_por_cobrar (
      id TEXT PRIMARY KEY,
      codigo TEXT NOT NULL,
      cliente_nombre TEXT NOT NULL,
      cliente_documento TEXT NOT NULL DEFAULT '',
      cliente_telefono TEXT NOT NULL DEFAULT '',
      concepto TEXT NOT NULL,
      pedido_id TEXT,
      fecha_emision_iso TEXT NOT NULL,
      fecha_vencimiento_iso TEXT NOT NULL,
      tasa_bcv REAL NOT NULL,
      monto_total_usd REAL NOT NULL,
      monto_cobrado_usd REAL NOT NULL DEFAULT 0,
      saldo_pendiente_usd REAL NOT NULL,
      estado TEXT NOT NULL,
      notas TEXT NOT NULL DEFAULT '',
      creado_en INTEGER NOT NULL,
      cobrado_en INTEGER
    );

    CREATE TABLE IF NOT EXISTS cxc_abonos (
      id TEXT PRIMARY KEY,
      cuenta_id TEXT NOT NULL,
      fecha_iso TEXT NOT NULL,
      monto_usd REAL NOT NULL,
      monto_bs REAL NOT NULL,
      tasa_bcv REAL NOT NULL,
      metodo TEXT NOT NULL,
      referencia TEXT NOT NULL DEFAULT '',
      nota TEXT NOT NULL DEFAULT '',
      creado_por TEXT NOT NULL,
      creado_en INTEGER NOT NULL,
      FOREIGN KEY (cuenta_id) REFERENCES cuentas_por_cobrar(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_cxc_abonos_cuenta_id ON cxc_abonos(cuenta_id);
  `);

  const invCols = db.prepare(`PRAGMA table_info(inventario_items);`).all() as Array<{ name: string }>;
  const colNames = new Set(invCols.map((c) => c.name));
  if (!colNames.has('origen')) {
    db.exec(`ALTER TABLE inventario_items ADD COLUMN origen TEXT NOT NULL DEFAULT 'produccion_propia';`);
  }
  if (!colNames.has('precio_venta_usd')) {
    db.exec(`ALTER TABLE inventario_items ADD COLUMN precio_venta_usd REAL NOT NULL DEFAULT 0;`);
  }
  if (!colNames.has('codigo_barras')) {
    db.exec(`ALTER TABLE inventario_items ADD COLUMN codigo_barras TEXT NOT NULL DEFAULT '';`);
  }

  const provCols = db.prepare(`PRAGMA table_info(proveedores);`).all() as Array<{ name: string }>;
  const provColNames = new Set(provCols.map((c) => c.name));
  if (!provColNames.has('dias_credito')) {
    db.exec(`ALTER TABLE proveedores ADD COLUMN dias_credito INTEGER NOT NULL DEFAULT 0;`);
  }

  const cmpCols = db.prepare(`PRAGMA table_info(compras);`).all() as Array<{ name: string }>;
  const cmpColNames = new Set(cmpCols.map((c) => c.name));
  if (!cmpColNames.has('numero_control')) {
    db.exec(`ALTER TABLE compras ADD COLUMN numero_control TEXT NOT NULL DEFAULT '';`);
  }
  if (!cmpColNames.has('subtotal_gravado_usd')) {
    db.exec(`ALTER TABLE compras ADD COLUMN subtotal_gravado_usd REAL NOT NULL DEFAULT 0;`);
  }
  if (!cmpColNames.has('subtotal_exento_usd')) {
    db.exec(`ALTER TABLE compras ADD COLUMN subtotal_exento_usd REAL NOT NULL DEFAULT 0;`);
  }

  const ciCols = db.prepare(`PRAGMA table_info(compra_items);`).all() as Array<{ name: string }>;
  const ciColNames = new Set(ciCols.map((c) => c.name));
  if (!ciColNames.has('presentacion')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN presentacion TEXT NOT NULL DEFAULT 'unidad';`);
  }
  if (!ciColNames.has('unidades_por_presentacion')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN unidades_por_presentacion REAL NOT NULL DEFAULT 1;`);
  }
  if (!ciColNames.has('cantidad_presentaciones')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN cantidad_presentaciones REAL NOT NULL DEFAULT 0;`);
  }
  if (!ciColNames.has('costo_presentacion_usd')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN costo_presentacion_usd REAL NOT NULL DEFAULT 0;`);
  }
  if (!ciColNames.has('precio_venta_usd')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN precio_venta_usd REAL NOT NULL DEFAULT 0;`);
  }
  if (!ciColNames.has('porcentaje_ganancia')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN porcentaje_ganancia REAL NOT NULL DEFAULT 0;`);
  }
  if (!ciColNames.has('gravado_iva')) {
    db.exec(`ALTER TABLE compra_items ADD COLUMN gravado_iva INTEGER NOT NULL DEFAULT 1;`);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  initSchema(db);
  dbInstance = db;
  return db;
}

export function getDbFilePath(): string {
  return DB_PATH;
}

export function getDbJournalMode(): string {
  const db = getDb();
  const row = db.prepare('PRAGMA journal_mode;').get() as { journal_mode?: string } | undefined;
  return String(row?.journal_mode ?? '').toLowerCase();
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint error during shutdown
    }
    try {
      dbInstance.close();
    } catch {
      // Ignore close error
    }
    dbInstance = null;
  }
}

export interface StaffUserRecord extends StaffUserPublic {
  pinHash: string;
}

function mapStaffRow(row: {
  id: string;
  nombre: string;
  rol: string;
  pin_hash: string;
  activo: number;
  creado_en: number;
  ultimo_acceso_en: number | null;
}): StaffUserRecord {
  const rolVal: RolStaff =
    row.rol === 'admin' || row.rol === 'cajero' || row.rol === 'cocina' ? row.rol : 'cocina';
  return {
    id: row.id,
    nombre: row.nombre,
    rol: rolVal,
    pinHash: row.pin_hash,
    activo: Boolean(row.activo),
    creadoEn: row.creado_en,
    ultimoAccesoEn: row.ultimo_acceso_en ?? undefined,
  };
}

export function listStaffUsersInternal(): StaffUserRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, nombre, rol, pin_hash, activo, creado_en, ultimo_acceso_en
       FROM staff_users ORDER BY creado_en ASC`
    )
    .all() as Array<{
    id: string;
    nombre: string;
    rol: string;
    pin_hash: string;
    activo: number;
    creado_en: number;
    ultimo_acceso_en: number | null;
  }>;
  return rows.map(mapStaffRow);
}

export function listStaffUsersPublic(): StaffUserPublic[] {
  return listStaffUsersInternal().map(({ pinHash: _omit, ...pub }) => pub);
}

export function findStaffUserById(id: string): StaffUserRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, nombre, rol, pin_hash, activo, creado_en, ultimo_acceso_en
       FROM staff_users WHERE id = ?`
    )
    .get(id) as
    | {
        id: string;
        nombre: string;
        rol: string;
        pin_hash: string;
        activo: number;
        creado_en: number;
        ultimo_acceso_en: number | null;
      }
    | undefined;
  return row ? mapStaffRow(row) : null;
}

export function countAdminsInDb(): number {
  const db = getDb();
  const row = db
    .prepare(`SELECT COUNT(*) AS total FROM staff_users WHERE rol = 'admin' AND activo = 1`)
    .get() as { total: number } | undefined;
  return Number(row?.total ?? 0);
}

export function insertStaffUser(user: StaffUserRecord): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO staff_users (id, nombre, rol, pin_hash, activo, creado_en, ultimo_acceso_en)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    user.id,
    user.nombre,
    user.rol,
    user.pinHash,
    user.activo ? 1 : 0,
    user.creadoEn,
    user.ultimoAccesoEn ?? null
  );
}

export function updateStaffUser(
  id: string,
  patch: { nombre?: string; rol?: RolStaff; activo?: boolean; pinHash?: string }
): void {
  const current = findStaffUserById(id);
  if (!current) return;
  const db = getDb();
  db.prepare(
    `UPDATE staff_users
     SET nombre = ?, rol = ?, activo = ?, pin_hash = ?
     WHERE id = ?`
  ).run(
    patch.nombre ?? current.nombre,
    patch.rol ?? current.rol,
    (patch.activo ?? current.activo) ? 1 : 0,
    patch.pinHash ?? current.pinHash,
    id
  );
}

export function touchStaffUserLogin(id: string): void {
  const db = getDb();
  db.prepare(`UPDATE staff_users SET ultimo_acceso_en = ? WHERE id = ?`).run(Date.now(), id);
}

export function deleteStaffUser(id: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM staff_users WHERE id = ?`).run(id);
}

export async function createSqliteBackupCopy(): Promise<string> {
  const db = getDb();
  const tmpBase = path.resolve(os.tmpdir());
  const fileName = `comanda360-backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`;
  const destPath = path.resolve(tmpBase, fileName);
  if (!destPath.startsWith(tmpBase + path.sep)) {
    throw new Error('Ruta temporal inválida para respaldo.');
  }
  await backup(db, destPath);
  return destPath;
}

export function saveSnapshotToDb(snapshot: PersistedSnapshot): void {
  const db = getDb();
  const { version, state } = snapshot;

  const upsertMeta = db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const insertMenu = db.prepare(`
    INSERT INTO menu_items (
      id, orden, nombre, categoria, area_despacho, descripcion,
      precio_usd, precio_bs, imagen_url, ilustracion_key, tiempo_prep_min, agotado
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMesa = db.prepare(`
    INSERT INTO mesas (numero, nombre, capacidad, zona, estado, pedido_activo_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertPedido = db.prepare(`
    INSERT INTO pedidos (
      id, codigo, mesa_numero, total_usd, base_imponible_usd, iva_usd,
      total_bs, base_imponible_bs, iva_bs, tasa_bcv_aplicada, estado,
      motivo_rechazo, metodo_pago, pago_movil_notificado, pago_movil_referencia,
      pago_movil_notificado_en, estado_pago, creado_en, aprobado_en,
      en_preparacion_en, listo_en, pagado_en, rechazado_en
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPedidoItem = db.prepare(`
    INSERT INTO pedido_items (
      pedido_id, orden, menu_item_id, nombre, area_despacho,
      precio_unitario_usd, precio_unitario_bs, cantidad, nota
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertCierre = db.prepare(`
    INSERT INTO cierres_dia (
      id, orden, fecha_iso, fecha_etiqueta, total_ventas_usd, total_ventas_bs,
      cantidad_pedidos, ticket_promedio_usd, ticket_promedio_bs, tasa_bcv_cierre,
      desglose_metodos_json, desglose_metodos_usd_json, platos_vendidos_json,
      mesas_atendidas_json, cerrado_en
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN IMMEDIATE;');
  try {
    upsertMeta.run('version', String(version));
    upsertMeta.run('nombre_restaurante', state.nombreRestaurante);
    upsertMeta.run('fecha_jornada_iso', state.fechaJornadaISO);
    upsertMeta.run('jornada_cerrada', state.jornadaCerrada ? '1' : '0');
    upsertMeta.run('cotizacion_bcv_json', JSON.stringify(state.cotizacionBcv));
    upsertMeta.run('datos_pago_movil_json', JSON.stringify(state.datosPagoMovil));
    upsertMeta.run(
      'ultima_notificacion_json',
      state.ultimaNotificacion ? JSON.stringify(state.ultimaNotificacion) : ''
    );

    db.exec('DELETE FROM pedido_items;');
    db.exec('DELETE FROM pedidos;');
    db.exec('DELETE FROM mesas;');
    db.exec('DELETE FROM menu_items;');
    db.exec('DELETE FROM cierres_dia;');

    state.menu.forEach((item, idx) => {
      insertMenu.run(
        item.id,
        idx,
        item.nombre,
        item.categoria,
        item.areaDespacho,
        item.descripcion,
        item.precioUsd,
        item.precioBs,
        item.imagenUrl ?? null,
        item.ilustracionKey ?? null,
        item.tiempoPrepMin,
        item.agotado ? 1 : 0
      );
    });

    state.mesas.forEach((mesa) => {
      insertMesa.run(
        mesa.numero,
        mesa.nombre ?? null,
        mesa.capacidad,
        mesa.zona,
        mesa.estado,
        mesa.pedidoActivoId ?? null
      );
    });

    state.pedidos.forEach((p) => {
      insertPedido.run(
        p.id,
        p.codigo,
        p.mesaNumero,
        p.totalUsd ?? null,
        p.baseImponibleUsd ?? null,
        p.ivaUsd ?? null,
        p.totalBs,
        p.baseImponibleBs,
        p.ivaBs,
        p.tasaBcvAplicada ?? null,
        p.estado,
        p.motivoRechazo ?? null,
        p.metodoPago ?? null,
        p.pagoMovilNotificado ? 1 : 0,
        p.pagoMovilReferencia ?? null,
        p.pagoMovilNotificadoEn ?? null,
        p.estadoPago,
        p.creadoEn,
        p.aprobadoEn ?? null,
        p.enPreparacionEn ?? null,
        p.listoEn ?? null,
        p.pagadoEn ?? null,
        p.rechazadoEn ?? null
      );

      p.items.forEach((it, idx) => {
        insertPedidoItem.run(
          p.id,
          idx,
          it.menuItemId,
          it.nombre,
          it.areaDespacho ?? null,
          it.precioUnitarioUsd ?? null,
          it.precioUnitarioBs,
          it.cantidad,
          it.nota ?? ''
        );
      });
    });

    state.cierres.forEach((c, idx) => {
      insertCierre.run(
        c.id,
        idx,
        c.fechaISO,
        c.fechaEtiqueta,
        c.totalVentasUsd ?? null,
        c.totalVentasBs,
        c.cantidadPedidos,
        c.ticketPromedioUsd ?? null,
        c.ticketPromedioBs,
        c.tasaBcvCierre ?? null,
        JSON.stringify(c.desgloseMetodos),
        c.desgloseMetodosUsd ? JSON.stringify(c.desgloseMetodosUsd) : null,
        JSON.stringify(c.platosVendidos),
        JSON.stringify(c.mesasAtendidas),
        c.cerradoEn
      );
    });

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback failure
    }
    throw err;
  }
}

export function loadSnapshotFromDb(
  normalizeState: (raw: RestaurantState) => RestaurantState,
  createInitialState: () => RestaurantState,
  legacyJsonPath?: string
): PersistedSnapshot {
  const db = getDb();

  const metaRows = db.prepare('SELECT key, value FROM app_meta').all() as Array<{
    key: string;
    value: string;
  }>;

  if (metaRows.length === 0) {
    // Primera inicialización: migrar snapshot JSON previo si existe, o crear semilla inicial
    if (legacyJsonPath && fs.existsSync(legacyJsonPath)) {
      try {
        const raw = fs.readFileSync(legacyJsonPath, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedSnapshot;
        if (parsed?.state && Array.isArray(parsed.state.mesas) && Array.isArray(parsed.state.menu)) {
          const migrated: PersistedSnapshot = {
            version: typeof parsed.version === 'number' ? parsed.version : 1,
            state: normalizeState(parsed.state),
          };
          saveSnapshotToDb(migrated);
          return migrated;
        }
      } catch {
        // Fallback a semilla inicial
      }
    }

    const initial: PersistedSnapshot = {
      version: 1,
      state: normalizeState(createInitialState()),
    };
    saveSnapshotToDb(initial);
    return initial;
  }

  const meta = new Map(metaRows.map((r) => [r.key, r.value]));
  const version = Number(meta.get('version') || '1') || 1;
  const cotizacionBcv = JSON.parse(meta.get('cotizacion_bcv_json') || '{}') as CotizacionBcv;
  const datosPagoMovil = JSON.parse(meta.get('datos_pago_movil_json') || '{}') as DatosPagoMovil;
  const notifRaw = meta.get('ultima_notificacion_json') || '';
  const ultimaNotificacion = notifRaw ? (JSON.parse(notifRaw) as NotificacionLive) : null;

  const menuRows = db
    .prepare(
      `SELECT id, nombre, categoria, area_despacho, descripcion, precio_usd, precio_bs,
              imagen_url, ilustracion_key, tiempo_prep_min, agotado
       FROM menu_items ORDER BY orden ASC`
    )
    .all() as Array<{
    id: string;
    nombre: string;
    categoria: MenuItem['categoria'];
    area_despacho: MenuItem['areaDespacho'];
    descripcion: string;
    precio_usd: number;
    precio_bs: number;
    imagen_url: string | null;
    ilustracion_key: MenuItem['ilustracionKey'] | null;
    tiempo_prep_min: number;
    agotado: number;
  }>;

  const menu: MenuItem[] = menuRows.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    categoria: r.categoria,
    areaDespacho: r.area_despacho,
    descripcion: r.descripcion,
    precioUsd: r.precio_usd,
    precioBs: r.precio_bs,
    imagenUrl: r.imagen_url ?? undefined,
    ilustracionKey: r.ilustracion_key ?? undefined,
    tiempoPrepMin: r.tiempo_prep_min,
    agotado: Boolean(r.agotado),
  }));

  const mesaRows = db
    .prepare(
      `SELECT numero, nombre, capacidad, zona, estado, pedido_activo_id
       FROM mesas ORDER BY numero ASC`
    )
    .all() as Array<{
    numero: number;
    nombre: string | null;
    capacidad: number;
    zona: string;
    estado: Mesa['estado'];
    pedido_activo_id: string | null;
  }>;

  const mesas: Mesa[] = mesaRows.map((r) => ({
    numero: r.numero,
    nombre: r.nombre ?? undefined,
    capacidad: r.capacidad,
    zona: r.zona,
    estado: r.estado,
    pedidoActivoId: r.pedido_activo_id,
  }));

  const itemRows = db
    .prepare(
      `SELECT pedido_id, menu_item_id, nombre, area_despacho,
              precio_unitario_usd, precio_unitario_bs, cantidad, nota
       FROM pedido_items ORDER BY pedido_id ASC, orden ASC`
    )
    .all() as Array<{
    pedido_id: string;
    menu_item_id: string;
    nombre: string;
    area_despacho: PedidoItem['areaDespacho'] | null;
    precio_unitario_usd: number | null;
    precio_unitario_bs: number;
    cantidad: number;
    nota: string;
  }>;

  const itemsPorPedido = new Map<string, PedidoItem[]>();
  for (const r of itemRows) {
    const arr = itemsPorPedido.get(r.pedido_id) ?? [];
    arr.push({
      menuItemId: r.menu_item_id,
      nombre: r.nombre,
      areaDespacho: r.area_despacho ?? undefined,
      precioUnitarioUsd: r.precio_unitario_usd ?? undefined,
      precioUnitarioBs: r.precio_unitario_bs,
      cantidad: r.cantidad,
      nota: r.nota,
    });
    itemsPorPedido.set(r.pedido_id, arr);
  }

  const pedidoRows = db
    .prepare(
      `SELECT id, codigo, mesa_numero, total_usd, base_imponible_usd, iva_usd,
              total_bs, base_imponible_bs, iva_bs, tasa_bcv_aplicada, estado,
              motivo_rechazo, metodo_pago, pago_movil_notificado, pago_movil_referencia,
              pago_movil_notificado_en, estado_pago, creado_en, aprobado_en,
              en_preparacion_en, listo_en, pagado_en, rechazado_en
       FROM pedidos ORDER BY creado_en ASC`
    )
    .all() as Array<{
    id: string;
    codigo: string;
    mesa_numero: number;
    total_usd: number | null;
    base_imponible_usd: number | null;
    iva_usd: number | null;
    total_bs: number;
    base_imponible_bs: number;
    iva_bs: number;
    tasa_bcv_aplicada: number | null;
    estado: Pedido['estado'];
    motivo_rechazo: string | null;
    metodo_pago: Pedido['metodoPago'] | null;
    pago_movil_notificado: number;
    pago_movil_referencia: string | null;
    pago_movil_notificado_en: number | null;
    estado_pago: Pedido['estadoPago'];
    creado_en: number;
    aprobado_en: number | null;
    en_preparacion_en: number | null;
    listo_en: number | null;
    pagado_en: number | null;
    rechazado_en: number | null;
  }>;

  const pedidos: Pedido[] = pedidoRows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    mesaNumero: r.mesa_numero,
    items: itemsPorPedido.get(r.id) ?? [],
    totalUsd: r.total_usd ?? undefined,
    baseImponibleUsd: r.base_imponible_usd ?? undefined,
    ivaUsd: r.iva_usd ?? undefined,
    totalBs: r.total_bs,
    baseImponibleBs: r.base_imponible_bs,
    ivaBs: r.iva_bs,
    tasaBcvAplicada: r.tasa_bcv_aplicada ?? undefined,
    estado: r.estado,
    motivoRechazo: r.motivo_rechazo ?? undefined,
    metodoPago: r.metodo_pago ?? undefined,
    pagoMovilNotificado: r.pago_movil_notificado ? true : undefined,
    pagoMovilReferencia: r.pago_movil_referencia ?? undefined,
    pagoMovilNotificadoEn: r.pago_movil_notificado_en ?? undefined,
    estadoPago: r.estado_pago,
    creadoEn: r.creado_en,
    aprobadoEn: r.aprobado_en ?? undefined,
    enPreparacionEn: r.en_preparacion_en ?? undefined,
    listoEn: r.listo_en ?? undefined,
    pagadoEn: r.pagado_en ?? undefined,
    rechazadoEn: r.rechazado_en ?? undefined,
  }));

  const cierreRows = db
    .prepare(
      `SELECT id, fecha_iso, fecha_etiqueta, total_ventas_usd, total_ventas_bs,
              cantidad_pedidos, ticket_promedio_usd, ticket_promedio_bs, tasa_bcv_cierre,
              desglose_metodos_json, desglose_metodos_usd_json, platos_vendidos_json,
              mesas_atendidas_json, cerrado_en
       FROM cierres_dia ORDER BY orden ASC`
    )
    .all() as Array<{
    id: string;
    fecha_iso: string;
    fecha_etiqueta: string;
    total_ventas_usd: number | null;
    total_ventas_bs: number;
    cantidad_pedidos: number;
    ticket_promedio_usd: number | null;
    ticket_promedio_bs: number;
    tasa_bcv_cierre: number | null;
    desglose_metodos_json: string;
    desglose_metodos_usd_json: string | null;
    platos_vendidos_json: string;
    mesas_atendidas_json: string;
    cerrado_en: number;
  }>;

  const cierres: CierreDia[] = cierreRows.map((r) => ({
    id: r.id,
    fechaISO: r.fecha_iso,
    fechaEtiqueta: r.fecha_etiqueta,
    totalVentasUsd: r.total_ventas_usd ?? undefined,
    totalVentasBs: r.total_ventas_bs,
    cantidadPedidos: r.cantidad_pedidos,
    ticketPromedioUsd: r.ticket_promedio_usd ?? undefined,
    ticketPromedioBs: r.ticket_promedio_bs,
    tasaBcvCierre: r.tasa_bcv_cierre ?? undefined,
    desgloseMetodos: JSON.parse(r.desglose_metodos_json),
    desgloseMetodosUsd: r.desglose_metodos_usd_json
      ? JSON.parse(r.desglose_metodos_usd_json)
      : undefined,
    platosVendidos: JSON.parse(r.platos_vendidos_json),
    mesasAtendidas: JSON.parse(r.mesas_atendidas_json),
    cerradoEn: r.cerrado_en,
  }));

  const reconstructed: RestaurantState = {
    nombreRestaurante: meta.get('nombre_restaurante') || 'Comanda 360',
    fechaJornadaISO: meta.get('fecha_jornada_iso') || new Date().toISOString().slice(0, 10),
    jornadaCerrada: meta.get('jornada_cerrada') === '1',
    cotizacionBcv,
    datosPagoMovil,
    menu,
    mesas,
    pedidos,
    cierres,
    ultimaNotificacion,
  };

  return {
    version,
    state: normalizeState(reconstructed),
  };
}
