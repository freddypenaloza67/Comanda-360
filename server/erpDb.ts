import type {
  AbonoCuenta,
  CategoriaInventario,
  Compra,
  CompraItem,
  CondicionPagoCompra,
  CuentaPorCobrar,
  CuentaPorPagar,
  ErpSnapshot,
  EstadoCuenta,
  InventarioItem,
  InventarioMovimiento,
  MetodoPagoErp,
  OrigenProductoInventario,
  PresentacionCompra,
  Proveedor,
  TipoMovimientoInventario,
  UbicacionInventario,
  UnidadInventario,
} from '../src/types/erp.ts';
import type { Pedido } from '../src/types/restaurant.ts';
import { getDb } from './db.ts';

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function getCaracasDateOffsetISO(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86400000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Caracas',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(target);
  } catch {
    return target.toISOString().slice(0, 10);
  }
}

function addDaysToIsoDate(iso: string, days: number): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getCaracasDateOffsetISO(days);
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.floor(days)));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const VALID_PRESENTACIONES = new Set<PresentacionCompra>([
  'unidad',
  'caja',
  'display',
  'saco',
  'bulto',
]);

function normalizePresentacion(val: unknown): PresentacionCompra {
  if (typeof val === 'string' && VALID_PRESENTACIONES.has(val as PresentacionCompra)) {
    return val as PresentacionCompra;
  }
  return 'unidad';
}

const LEGACY_RAW_SEED_IDS = new Set([
  'inv-queso-blanco',
  'inv-carne-mechar',
  'inv-muchacho',
  'inv-harina-maiz',
  'inv-papelon',
  'inv-aguacate',
  'inv-envases',
  'inv-leche-cond',
]);

export function seedInitialErpIfNeeded(tasaBcv: number): void {
  const db = getDb();
  const v2Row = db
    .prepare(`SELECT value FROM app_meta WHERE key = 'erp_v2_productos'`)
    .get() as { value: string } | undefined;
  if (v2Row?.value === '1') return;

  const existingInv = db
    .prepare(`SELECT id FROM inventario_items`)
    .all() as Array<{ id: string }>;

  const hasOnlyLegacySeed =
    existingInv.length > 0 && existingInv.every((row) => LEGACY_RAW_SEED_IDS.has(row.id));

  // Si ya hay productos creados por el usuario, conservar todo intacto y marcar migración lista
  if (existingInv.length > 0 && !hasOnlyLegacySeed) {
    db.prepare(
      `INSERT INTO app_meta (key, value) VALUES ('erp_v2_productos', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`
    ).run();
    return;
  }

  const now = Date.now();
  const hoy = getCaracasDateOffsetISO(0);
  const ayer = getCaracasDateOffsetISO(-1);
  const en5Dias = getCaracasDateOffsetISO(5);
  const hace2Dias = getCaracasDateOffsetISO(-2);
  const hace5Dias = getCaracasDateOffsetISO(-5);
  const tasa = tasaBcv > 0 ? tasaBcv : 939.7554;

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (hasOnlyLegacySeed) {
      // Limpiar la semilla anterior de insumos crudos antes de cargar productos terminados/venta directa
      db.exec('DELETE FROM inventario_movimientos;');
      db.exec('DELETE FROM compra_items;');
      db.exec('DELETE FROM compras;');
      db.exec('DELETE FROM cxp_abonos;');
      db.exec('DELETE FROM cuentas_por_pagar;');
      db.exec('DELETE FROM cxc_abonos;');
      db.exec('DELETE FROM cuentas_por_cobrar;');
      db.exec('DELETE FROM proveedores;');
      db.exec('DELETE FROM inventario_items;');
    }

    const insProv = db.prepare(`
      INSERT INTO proveedores (id, nombre, rif, telefono, contacto, categoria_principal, creado_en)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insProv.run(
      'prov-bebidas',
      'Distribuidora Bebidas del Centro C.A.',
      'J-40291844-1',
      '0414-555-1820',
      'Luis Mendoza',
      'Refrescos y Bebidas',
      now - 86400000 * 10
    );
    insProv.run(
      'prov-confiteria',
      'Confitería y Chocolates Mayorista S.R.L.',
      'J-30819204-7',
      '0412-555-9940',
      'Carmen Ortiz',
      'Chocolates, Galletas y Panqués',
      now - 86400000 * 8
    );
    insProv.run(
      'prov-pasteleria',
      'Horno & Repostería Caracas C.A.',
      'J-50119482-3',
      '0424-555-7712',
      'José Pérez',
      'Panqués y Tortas',
      now - 86400000 * 6
    );

    const insInv = db.prepare(`
      INSERT INTO inventario_items (
        id, codigo, nombre, origen, categoria, unidad, ubicacion,
        stock_actual, stock_minimo, costo_unitario_usd, precio_venta_usd, menu_item_id, activo, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const productosSeed: Array<[
      string,
      string,
      string,
      OrigenProductoInventario,
      CategoriaInventario,
      UnidadInventario,
      UbicacionInventario,
      number,
      number,
      number,
      number,
      string | null
    ]> = [
      // Productos terminados (elaboración propia)
      ['prod-empanada-criolla', 'PRD-001', 'Empanada Criolla (Queso / Carne / Cazón)', 'produccion_propia', 'empanadas_pasteles', 'und', 'Vitrina / Mostrador', 32, 12, 0.95, 2.5, 'entrada-empanadas'],
      ['prod-pastel-queso', 'PRD-002', 'Pastelito Andino de Queso Blanco', 'produccion_propia', 'empanadas_pasteles', 'und', 'Vitrina / Mostrador', 24, 10, 0.9, 2.3, null],
      ['prod-arepa-reina', 'PRD-003', 'Arepa Reina Pepiada', 'produccion_propia', 'arepas_salados', 'und', 'Cocina / Caliente', 18, 6, 3.2, 9.0, 'fuerte-reina'],
      ['prod-torta-tres-leches', 'PRD-004', 'Torta Tres Leches (Porción)', 'produccion_propia', 'tortas_postres', 'porcion', 'Nevera Autoservicio', 10, 4, 1.85, 5.2, 'postre-tres-leches'],
      ['prod-quesillo', 'PRD-005', 'Quesillo Artesanal de la Casa', 'produccion_propia', 'tortas_postres', 'porcion', 'Nevera Autoservicio', 8, 4, 1.65, 4.8, 'postre-quesillo'],
      ['prod-panque-marmol', 'PRD-006', 'Panqué Casero Marmoleado', 'produccion_propia', 'panaderia_panques', 'und', 'Vitrina / Mostrador', 14, 5, 1.1, 2.8, null],
      // Productos adquiridos para venta directa
      ['prod-refresco-lata', 'PRD-007', 'Refresco en Lata 355 ml (Surtido)', 'compra_directa', 'bebidas_refrescos', 'lata', 'Nevera Autoservicio', 42, 15, 0.78, 1.8, null],
      ['prod-refresco-15l', 'PRD-008', 'Refresco Familiar 1.5 L', 'compra_directa', 'bebidas_refrescos', 'botella', 'Nevera Autoservicio', 12, 6, 1.45, 3.0, null],
      ['prod-chocolate-barra', 'PRD-009', 'Chocolate con Leche (Barra 45g)', 'compra_directa', 'chocolates_golosinas', 'und', 'Vitrina / Mostrador', 20, 10, 0.85, 2.0, null],
      ['prod-galletas-paq', 'PRD-010', 'Galletas Rellenas (Paquete)', 'compra_directa', 'chocolates_golosinas', 'paq', 'Vitrina / Mostrador', 7, 10, 0.65, 1.5, null],
      ['prod-panque-empacado', 'PRD-011', 'Panqué Individual Empacado', 'compra_directa', 'panaderia_panques', 'und', 'Vitrina / Mostrador', 16, 8, 0.7, 1.6, null],
    ];

    for (const row of productosSeed) {
      insInv.run(
        row[0],
        row[1],
        row[2],
        row[3],
        row[4],
        row[5],
        row[6],
        row[7],
        row[8],
        row[9],
        row[10],
        row[11],
        now
      );
    }

    const insMov = db.prepare(`
      INSERT INTO inventario_movimientos (
        id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insMov.run(
      'mov-seed-1',
      'prod-refresco-lata',
      'Refresco en Lata 355 ml (Surtido)',
      'lata',
      'entrada_compra',
      42,
      0.78,
      'Compra CMP-101 (Fac. 00418)',
      'Administrador',
      now - 86400000 * 2
    );
    insMov.run(
      'mov-seed-2',
      'prod-chocolate-barra',
      'Chocolate con Leche (Barra 45g)',
      'und',
      'entrada_compra',
      20,
      0.85,
      'Compra CMP-102 (Fac. 00891)',
      'Administrador',
      now - 86400000
    );
    insMov.run(
      'mov-seed-3',
      'prod-empanada-criolla',
      'Empanada Criolla (Queso / Carne / Cazón)',
      'und',
      'entrada_produccion',
      32,
      0.95,
      'Lote horneado/frito de la mañana',
      'Administrador',
      now - 3600000 * 4
    );

    const insCompra = db.prepare(`
      INSERT INTO compras (
        id, codigo, proveedor_id, proveedor_nombre, numero_factura, fecha_iso,
        condicion_pago, fecha_vencimiento_iso, metodo_pago_contado, tasa_bcv, aplica_iva,
        subtotal_usd, iva_usd, total_usd, total_bs, notas, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insCompraItem = db.prepare(`
      INSERT INTO compra_items (
        compra_id, orden, item_id, nombre, unidad, cantidad, costo_unitario_usd, subtotal_usd
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const c1TotalUsd = round2(42 * 0.78 + 12 * 1.45);
    insCompra.run(
      'cmp-seed-1',
      'CMP-101',
      'prov-bebidas',
      'Distribuidora Bebidas del Centro C.A.',
      '00418',
      hace2Dias,
      'contado',
      null,
      'pago_movil',
      tasa,
      0,
      c1TotalUsd,
      0,
      c1TotalUsd,
      round2(c1TotalUsd * tasa),
      'Reposición semanal de refrescos para nevera de autoservicio',
      'Administrador',
      now - 86400000 * 2
    );
    insCompraItem.run('cmp-seed-1', 0, 'prod-refresco-lata', 'Refresco en Lata 355 ml (Surtido)', 'lata', 42, 0.78, round2(42 * 0.78));
    insCompraItem.run('cmp-seed-1', 1, 'prod-refresco-15l', 'Refresco Familiar 1.5 L', 'botella', 12, 1.45, round2(12 * 1.45));

    const c2TotalUsd = round2(20 * 0.85 + 16 * 0.7);
    insCompra.run(
      'cmp-seed-2',
      'CMP-102',
      'prov-confiteria',
      'Confitería y Chocolates Mayorista S.R.L.',
      '00891',
      ayer,
      'credito',
      en5Dias,
      null,
      tasa,
      0,
      c2TotalUsd,
      0,
      c2TotalUsd,
      round2(c2TotalUsd * tasa),
      'Crédito a 7 días para vitrina de venta directa',
      'Administrador',
      now - 86400000
    );
    insCompraItem.run('cmp-seed-2', 0, 'prod-chocolate-barra', 'Chocolate con Leche (Barra 45g)', 'und', 20, 0.85, round2(20 * 0.85));
    insCompraItem.run('cmp-seed-2', 1, 'prod-panque-empacado', 'Panqué Individual Empacado', 'und', 16, 0.7, round2(16 * 0.7));

    const insCxp = db.prepare(`
      INSERT INTO cuentas_por_pagar (
        id, codigo, compra_id, proveedor_id, proveedor_nombre, concepto,
        numero_documento, fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv,
        monto_total_usd, monto_pagado_usd, saldo_pendiente_usd, estado, notas, creado_en, pagado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insCxp.run(
      'cxp-seed-1',
      'CXP-101',
      'cmp-seed-2',
      'prov-confiteria',
      'Confitería y Chocolates Mayorista S.R.L.',
      'Compra CMP-102 (Chocolates y Panqués)',
      'Fac. 00891',
      ayer,
      en5Dias,
      tasa,
      c2TotalUsd,
      10,
      round2(c2TotalUsd - 10),
      'parcial',
      'Abono inicial al recibir mercancía',
      now - 86400000,
      null
    );
    insCxp.run(
      'cxp-seed-2',
      'CXP-102',
      null,
      'prov-pasteleria',
      'Horno & Repostería Caracas C.A.',
      'Pedido especial de panqués y tortas',
      'Nota 1104',
      hace5Dias,
      hoy,
      tasa,
      48.0,
      0,
      48.0,
      'pendiente',
      'Vence hoy al cierre',
      now - 86400000 * 5,
      null
    );

    db.prepare(`
      INSERT INTO cxp_abonos (
        id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'cxpa-seed-1',
      'cxp-seed-1',
      ayer,
      10,
      round2(10 * tasa),
      tasa,
      'transferencia',
      '849102',
      'Primer abono acordado',
      'Administrador',
      now - 86400000 + 3600000
    );

    db.prepare(`
      INSERT INTO cuentas_por_cobrar (
        id, codigo, cliente_nombre, cliente_documento, cliente_telefono, concepto,
        pedido_id, fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv,
        monto_total_usd, monto_cobrado_usd, saldo_pendiente_usd, estado, notas, creado_en, cobrado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'cxc-seed-1',
      'CXC-101',
      'Consultora Andina C.A.',
      'J-40918273-0',
      '0414-555-3300',
      'Bandeja de empanadas, pasteles y refrescos para reunión',
      null,
      ayer,
      en5Dias,
      tasa,
      85,
      40,
      45,
      'parcial',
      'Anticipo por Pago Móvil; saldo contra entrega',
      now - 86400000,
      null
    );

    db.prepare(`
      INSERT INTO cxc_abonos (
        id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'cxca-seed-1',
      'cxc-seed-1',
      ayer,
      40,
      round2(40 * tasa),
      tasa,
      'pago_movil',
      '551290',
      'Anticipo inicial',
      'Administrador',
      now - 86400000 + 1800000
    );

    db.prepare(
      `INSERT INTO app_meta (key, value) VALUES ('erp_seeded', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`
    ).run();
    db.prepare(
      `INSERT INTO app_meta (key, value) VALUES ('erp_v2_productos', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`
    ).run();

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback error
    }
    throw err;
  }
}

export function getErpSnapshot(): ErpSnapshot {
  const db = getDb();

  const invRows = db
    .prepare(
      `SELECT id, codigo, codigo_barras, nombre, origen, categoria, unidad, ubicacion,
              stock_actual, stock_minimo, costo_unitario_usd, precio_venta_usd,
              menu_item_id, activo, actualizado_en
       FROM inventario_items
       ORDER BY nombre ASC`
    )
    .all() as Array<{
    id: string;
    codigo: string;
    codigo_barras: string | null;
    nombre: string;
    origen: OrigenProductoInventario;
    categoria: CategoriaInventario;
    unidad: UnidadInventario;
    ubicacion: UbicacionInventario;
    stock_actual: number;
    stock_minimo: number;
    costo_unitario_usd: number;
    precio_venta_usd: number;
    menu_item_id: string | null;
    activo: number;
    actualizado_en: number;
  }>;

  const inventario: InventarioItem[] = invRows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    codigoBarras: r.codigo_barras?.trim() || undefined,
    nombre: r.nombre,
    origen: r.origen === 'compra_directa' ? 'compra_directa' : 'produccion_propia',
    categoria: r.categoria,
    unidad: r.unidad,
    ubicacion: r.ubicacion,
    stockActual: r.stock_actual,
    stockMinimo: r.stock_minimo,
    costoUnitarioUsd: r.costo_unitario_usd,
    precioVentaUsd: r.precio_venta_usd ?? 0,
    menuItemId: r.menu_item_id ?? undefined,
    activo: Boolean(r.activo),
    actualizadoEn: r.actualizado_en,
  }));

  const movRows = db
    .prepare(
      `SELECT id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
       FROM inventario_movimientos
       ORDER BY creado_en DESC
       LIMIT 150`
    )
    .all() as Array<{
    id: string;
    item_id: string;
    item_nombre: string;
    unidad: UnidadInventario;
    tipo: TipoMovimientoInventario;
    cantidad: number;
    costo_unitario_usd: number;
    referencia: string;
    creado_por: string;
    creado_en: number;
  }>;

  const movimientos: InventarioMovimiento[] = movRows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    itemNombre: r.item_nombre,
    unidad: r.unidad,
    tipo: r.tipo,
    cantidad: r.cantidad,
    costoUnitarioUsd: r.costo_unitario_usd,
    referencia: r.referencia,
    creadoPor: r.creado_por,
    creadoEn: r.creado_en,
  }));

  const provRows = db
    .prepare(
      `SELECT id, nombre, rif, telefono, contacto, categoria_principal, dias_credito, creado_en
       FROM proveedores ORDER BY nombre ASC`
    )
    .all() as Array<{
    id: string;
    nombre: string;
    rif: string;
    telefono: string;
    contacto: string;
    categoria_principal: string;
    dias_credito: number | null;
    creado_en: number;
  }>;

  const proveedores: Proveedor[] = provRows.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    rif: r.rif,
    telefono: r.telefono,
    contacto: r.contacto,
    categoriaPrincipal: r.categoria_principal,
    diasCredito: Math.max(0, Math.floor(Number(r.dias_credito ?? 0))),
    creadoEn: r.creado_en,
  }));

  const compraItemRows = db
    .prepare(
      `SELECT compra_id, item_id, nombre, unidad, cantidad, costo_unitario_usd, subtotal_usd,
              presentacion, unidades_por_presentacion, cantidad_presentaciones,
              costo_presentacion_usd, precio_venta_usd, porcentaje_ganancia, gravado_iva
       FROM compra_items ORDER BY compra_id ASC, orden ASC`
    )
    .all() as Array<{
    compra_id: string;
    item_id: string;
    nombre: string;
    unidad: UnidadInventario;
    cantidad: number;
    costo_unitario_usd: number;
    subtotal_usd: number;
    presentacion: string | null;
    unidades_por_presentacion: number | null;
    cantidad_presentaciones: number | null;
    costo_presentacion_usd: number | null;
    precio_venta_usd: number | null;
    porcentaje_ganancia: number | null;
    gravado_iva: number | null;
  }>;

  const itemsByCompra = new Map<string, CompraItem[]>();
  for (const r of compraItemRows) {
    const arr = itemsByCompra.get(r.compra_id) ?? [];
    const pres = normalizePresentacion(r.presentacion);
    const unidPorPres = Math.max(1, Number(r.unidades_por_presentacion ?? 1) || 1);
    const cantPres =
      r.cantidad_presentaciones && r.cantidad_presentaciones > 0
        ? r.cantidad_presentaciones
        : r.cantidad;
    const costoPres =
      r.costo_presentacion_usd && r.costo_presentacion_usd > 0
        ? r.costo_presentacion_usd
        : r.costo_unitario_usd;
    arr.push({
      itemId: r.item_id,
      nombre: r.nombre,
      unidad: r.unidad,
      cantidad: r.cantidad,
      costoUnitarioUsd: r.costo_unitario_usd,
      subtotalUsd: r.subtotal_usd,
      presentacion: pres,
      unidadesPorPresentacion: unidPorPres,
      cantidadPresentaciones: cantPres,
      costoPorPresentacionUsd: costoPres,
      precioVentaUsd: Number(r.precio_venta_usd ?? 0),
      porcentajeGanancia: Number(r.porcentaje_ganancia ?? 0),
      gravadoIva: r.gravado_iva === null || r.gravado_iva === undefined ? true : Boolean(r.gravado_iva),
    });
    itemsByCompra.set(r.compra_id, arr);
  }

  const compraRows = db
    .prepare(
      `SELECT id, codigo, proveedor_id, proveedor_nombre, numero_factura, numero_control, fecha_iso,
              condicion_pago, fecha_vencimiento_iso, metodo_pago_contado, tasa_bcv, aplica_iva,
              subtotal_usd, subtotal_gravado_usd, subtotal_exento_usd, iva_usd, total_usd, total_bs,
              notas, creado_por, creado_en
       FROM compras ORDER BY creado_en DESC`
    )
    .all() as Array<{
    id: string;
    codigo: string;
    proveedor_id: string;
    proveedor_nombre: string;
    numero_factura: string;
    numero_control: string | null;
    fecha_iso: string;
    condicion_pago: CondicionPagoCompra;
    fecha_vencimiento_iso: string | null;
    metodo_pago_contado: MetodoPagoErp | null;
    tasa_bcv: number;
    aplica_iva: number;
    subtotal_usd: number;
    subtotal_gravado_usd: number | null;
    subtotal_exento_usd: number | null;
    iva_usd: number;
    total_usd: number;
    total_bs: number;
    notas: string;
    creado_por: string;
    creado_en: number;
  }>;

  const compras: Compra[] = compraRows.map((r) => {
    const subGravado = Number(r.subtotal_gravado_usd ?? 0);
    const subExento = Number(r.subtotal_exento_usd ?? 0);
    const fallbackGravado = subGravado === 0 && subExento === 0 && r.aplica_iva ? r.subtotal_usd : subGravado;
    const fallbackExento = subGravado === 0 && subExento === 0 && !r.aplica_iva ? r.subtotal_usd : subExento;
    return {
      id: r.id,
      codigo: r.codigo,
      proveedorId: r.proveedor_id,
      proveedorNombre: r.proveedor_nombre,
      numeroFactura: r.numero_factura,
      numeroControl: r.numero_control ?? '',
      fechaISO: r.fecha_iso,
      condicionPago: r.condicion_pago,
      fechaVencimientoISO: r.fecha_vencimiento_iso ?? undefined,
      metodoPagoContado: r.metodo_pago_contado ?? undefined,
      tasaBcv: r.tasa_bcv,
      aplicaIva: Boolean(r.aplica_iva),
      subtotalUsd: r.subtotal_usd,
      subtotalGravadoUsd: fallbackGravado,
      subtotalExentoUsd: fallbackExento,
      ivaUsd: r.iva_usd,
      totalUsd: r.total_usd,
      totalBs: r.total_bs,
      notas: r.notas,
      items: itemsByCompra.get(r.id) ?? [],
      creadoPor: r.creado_por,
      creadoEn: r.creado_en,
    };
  });

  const cxpAbonoRows = db
    .prepare(
      `SELECT id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
       FROM cxp_abonos ORDER BY creado_en DESC`
    )
    .all() as Array<{
    id: string;
    cuenta_id: string;
    fecha_iso: string;
    monto_usd: number;
    monto_bs: number;
    tasa_bcv: number;
    metodo: MetodoPagoErp;
    referencia: string;
    nota: string;
    creado_por: string;
    creado_en: number;
  }>;

  const cxpAbonosByCuenta = new Map<string, AbonoCuenta[]>();
  for (const r of cxpAbonoRows) {
    const arr = cxpAbonosByCuenta.get(r.cuenta_id) ?? [];
    arr.push({
      id: r.id,
      cuentaId: r.cuenta_id,
      fechaISO: r.fecha_iso,
      montoUsd: r.monto_usd,
      montoBs: r.monto_bs,
      tasaBcv: r.tasa_bcv,
      metodo: r.metodo,
      referencia: r.referencia,
      nota: r.nota,
      creadoPor: r.creado_por,
      creadoEn: r.creado_en,
    });
    cxpAbonosByCuenta.set(r.cuenta_id, arr);
  }

  const cxpRows = db
    .prepare(
      `SELECT id, codigo, compra_id, proveedor_id, proveedor_nombre, concepto, numero_documento,
              fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv, monto_total_usd, monto_pagado_usd,
              saldo_pendiente_usd, estado, notas, creado_en, pagado_en
       FROM cuentas_por_pagar ORDER BY creado_en DESC`
    )
    .all() as Array<{
    id: string;
    codigo: string;
    compra_id: string | null;
    proveedor_id: string | null;
    proveedor_nombre: string;
    concepto: string;
    numero_documento: string;
    fecha_emision_iso: string;
    fecha_vencimiento_iso: string;
    tasa_bcv: number;
    monto_total_usd: number;
    monto_pagado_usd: number;
    saldo_pendiente_usd: number;
    estado: EstadoCuenta;
    notas: string;
    creado_en: number;
    pagado_en: number | null;
  }>;

  const cuentasPorPagar: CuentaPorPagar[] = cxpRows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    compraId: r.compra_id ?? undefined,
    proveedorId: r.proveedor_id ?? undefined,
    proveedorNombre: r.proveedor_nombre,
    concepto: r.concepto,
    numeroDocumento: r.numero_documento,
    fechaEmisionISO: r.fecha_emision_iso,
    fechaVencimientoISO: r.fecha_vencimiento_iso,
    tasaBcv: r.tasa_bcv,
    montoTotalUsd: r.monto_total_usd,
    montoPagadoUsd: r.monto_pagado_usd,
    saldoPendienteUsd: r.saldo_pendiente_usd,
    estado: r.estado,
    notas: r.notas,
    abonos: cxpAbonosByCuenta.get(r.id) ?? [],
    creadoEn: r.creado_en,
    pagadoEn: r.pagado_en ?? undefined,
  }));

  const cxcAbonoRows = db
    .prepare(
      `SELECT id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
       FROM cxc_abonos ORDER BY creado_en DESC`
    )
    .all() as Array<{
    id: string;
    cuenta_id: string;
    fecha_iso: string;
    monto_usd: number;
    monto_bs: number;
    tasa_bcv: number;
    metodo: MetodoPagoErp;
    referencia: string;
    nota: string;
    creado_por: string;
    creado_en: number;
  }>;

  const cxcAbonosByCuenta = new Map<string, AbonoCuenta[]>();
  for (const r of cxcAbonoRows) {
    const arr = cxcAbonosByCuenta.get(r.cuenta_id) ?? [];
    arr.push({
      id: r.id,
      cuentaId: r.cuenta_id,
      fechaISO: r.fecha_iso,
      montoUsd: r.monto_usd,
      montoBs: r.monto_bs,
      tasaBcv: r.tasa_bcv,
      metodo: r.metodo,
      referencia: r.referencia,
      nota: r.nota,
      creadoPor: r.creado_por,
      creadoEn: r.creado_en,
    });
    cxcAbonosByCuenta.set(r.cuenta_id, arr);
  }

  const cxcRows = db
    .prepare(
      `SELECT id, codigo, cliente_nombre, cliente_documento, cliente_telefono, concepto, pedido_id,
              fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv, monto_total_usd, monto_cobrado_usd,
              saldo_pendiente_usd, estado, notas, creado_en, cobrado_en
       FROM cuentas_por_cobrar ORDER BY creado_en DESC`
    )
    .all() as Array<{
    id: string;
    codigo: string;
    cliente_nombre: string;
    cliente_documento: string;
    cliente_telefono: string;
    concepto: string;
    pedido_id: string | null;
    fecha_emision_iso: string;
    fecha_vencimiento_iso: string;
    tasa_bcv: number;
    monto_total_usd: number;
    monto_cobrado_usd: number;
    saldo_pendiente_usd: number;
    estado: EstadoCuenta;
    notas: string;
    creado_en: number;
    cobrado_en: number | null;
  }>;

  const cuentasPorCobrar: CuentaPorCobrar[] = cxcRows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    clienteNombre: r.cliente_nombre,
    clienteDocumento: r.cliente_documento,
    clienteTelefono: r.cliente_telefono,
    concepto: r.concepto,
    pedidoId: r.pedido_id ?? undefined,
    fechaEmisionISO: r.fecha_emision_iso,
    fechaVencimientoISO: r.fecha_vencimiento_iso,
    tasaBcv: r.tasa_bcv,
    montoTotalUsd: r.monto_total_usd,
    montoCobradoUsd: r.monto_cobrado_usd,
    saldoPendienteUsd: r.saldo_pendiente_usd,
    estado: r.estado,
    notas: r.notas,
    abonos: cxcAbonosByCuenta.get(r.id) ?? [],
    creadoEn: r.creado_en,
    cobradoEn: r.cobrado_en ?? undefined,
  }));

  return {
    inventario,
    movimientos,
    proveedores,
    compras,
    cuentasPorPagar,
    cuentasPorCobrar,
  };
}

export function createInventarioItem(
  input: {
    codigoBarras?: string;
    nombre: string;
    origen: OrigenProductoInventario;
    categoria: CategoriaInventario;
    unidad: UnidadInventario;
    ubicacion: UbicacionInventario;
    stockActual: number;
    stockMinimo: number;
    costoUnitarioUsd: number;
    precioVentaUsd: number;
    menuItemId?: string;
  },
  actorNombre: string
): InventarioItem {
  const db = getDb();
  const now = Date.now();
  const existingCodes = db
    .prepare(`SELECT codigo FROM inventario_items`)
    .all() as Array<{ codigo: string }>;
  let maxSeq = 0;
  for (const row of existingCodes) {
    const m = /^PRD-(\d+)$/i.exec(String(row.codigo ?? '').trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const seq = maxSeq + 1;
  const codigoBarrasClean = input.codigoBarras?.trim() || '';
  const item: InventarioItem = {
    id: `prod-${now}-${Math.random().toString(36).slice(2, 6)}`,
    codigo: `PRD-${String(seq).padStart(3, '0')}`,
    codigoBarras: codigoBarrasClean || undefined,
    nombre: input.nombre.trim(),
    origen: input.origen,
    categoria: input.categoria,
    unidad: input.unidad,
    ubicacion: input.ubicacion,
    stockActual: round3(Math.max(0, input.stockActual)),
    stockMinimo: round3(Math.max(0, input.stockMinimo)),
    costoUnitarioUsd: round2(Math.max(0, input.costoUnitarioUsd)),
    precioVentaUsd: round2(Math.max(0, input.precioVentaUsd)),
    menuItemId: input.menuItemId?.trim() || undefined,
    activo: true,
    actualizadoEn: now,
  };

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO inventario_items (
        id, codigo, codigo_barras, nombre, origen, categoria, unidad, ubicacion,
        stock_actual, stock_minimo, costo_unitario_usd, precio_venta_usd, menu_item_id, activo, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      item.id,
      item.codigo,
      codigoBarrasClean,
      item.nombre,
      item.origen,
      item.categoria,
      item.unidad,
      item.ubicacion,
      item.stockActual,
      item.stockMinimo,
      item.costoUnitarioUsd,
      item.precioVentaUsd,
      item.menuItemId ?? null,
      item.actualizadoEn
    );

    if (item.stockActual > 0) {
      const tipoIni: TipoMovimientoInventario =
        item.origen === 'produccion_propia' ? 'entrada_produccion' : 'ajuste_entrada';
      db.prepare(`
        INSERT INTO inventario_movimientos (
          id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `mov-${now}-${Math.random().toString(36).slice(2, 6)}`,
        item.id,
        item.nombre,
        item.unidad,
        tipoIni,
        item.stockActual,
        item.costoUnitarioUsd,
        'Existencia inicial al registrar producto',
        actorNombre,
        now
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback error
    }
    throw err;
  }

  return item;
}

export function updateInventarioItem(
  id: string,
  patch: {
    codigoBarras?: string;
    nombre: string;
    origen: OrigenProductoInventario;
    categoria: CategoriaInventario;
    unidad: UnidadInventario;
    ubicacion: UbicacionInventario;
    stockMinimo: number;
    costoUnitarioUsd: number;
    precioVentaUsd: number;
    menuItemId?: string;
    activo?: boolean;
  }
): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM inventario_items WHERE id = ?`)
    .get(id) as { id: string } | undefined;
  if (!existing) {
    return { ok: false, error: 'Producto no encontrado en inventario.' };
  }

  db.prepare(`
    UPDATE inventario_items
    SET codigo_barras = ?, nombre = ?, origen = ?, categoria = ?, unidad = ?, ubicacion = ?,
        stock_minimo = ?, costo_unitario_usd = ?, precio_venta_usd = ?, menu_item_id = ?, activo = ?, actualizado_en = ?
    WHERE id = ?
  `).run(
    patch.codigoBarras?.trim() || '',
    patch.nombre.trim(),
    patch.origen,
    patch.categoria,
    patch.unidad,
    patch.ubicacion,
    round3(Math.max(0, patch.stockMinimo)),
    round2(Math.max(0, patch.costoUnitarioUsd)),
    round2(Math.max(0, patch.precioVentaUsd)),
    patch.menuItemId?.trim() || null,
    patch.activo === false ? 0 : 1,
    Date.now(),
    id
  );
  return { ok: true };
}

export function deleteInventarioItem(id: string): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM inventario_items WHERE id = ?`)
    .get(id) as { id: string } | undefined;
  if (!existing) {
    return { ok: false, error: 'Producto no encontrado.' };
  }
  db.prepare(`DELETE FROM inventario_items WHERE id = ?`).run(id);
  return { ok: true };
}

export function ajustarStockInventario(
  input: {
    itemId: string;
    tipo: 'entrada_produccion' | 'ajuste_entrada' | 'ajuste_salida' | 'merma';
    cantidad: number;
    referencia: string;
  },
  actorNombre: string
): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, nombre, unidad, stock_actual, costo_unitario_usd
       FROM inventario_items WHERE id = ?`
    )
    .get(input.itemId) as
    | {
        id: string;
        nombre: string;
        unidad: UnidadInventario;
        stock_actual: number;
        costo_unitario_usd: number;
      }
    | undefined;

  if (!row) {
    return { ok: false, error: 'Producto no encontrado.' };
  }

  const esEntrada = input.tipo === 'entrada_produccion' || input.tipo === 'ajuste_entrada';
  const delta = esEntrada ? input.cantidad : -input.cantidad;
  const nextStock = round3(row.stock_actual + delta);
  if (nextStock < 0) {
    return {
      ok: false,
      error: `Stock insuficiente (${row.stock_actual} ${row.unidad} disponible) para descontar ${input.cantidad} ${row.unidad}.`,
    };
  }

  const now = Date.now();
  const refDefault =
    input.tipo === 'entrada_produccion' ? 'Lote de producción terminado' : 'Ajuste manual en Inventario';
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`UPDATE inventario_items SET stock_actual = ?, actualizado_en = ? WHERE id = ?`).run(
      nextStock,
      now,
      row.id
    );
    db.prepare(`
      INSERT INTO inventario_movimientos (
        id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `mov-${now}-${Math.random().toString(36).slice(2, 6)}`,
      row.id,
      row.nombre,
      row.unidad,
      input.tipo,
      round3(input.cantidad),
      row.costo_unitario_usd,
      input.referencia.trim() || refDefault,
      actorNombre,
      now
    );
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback
    }
    throw err;
  }

  return { ok: true };
}

export function descontarInventarioPorPedido(pedido: Pedido, actorNombre: string): void {
  const db = getDb();
  const refMarker = `Venta ${pedido.codigo}`;
  const already = db
    .prepare(`SELECT id FROM inventario_movimientos WHERE tipo = 'salida_venta' AND referencia = ? LIMIT 1`)
    .get(refMarker) as { id: string } | undefined;
  if (already) return;

  const findLinked = db.prepare(
    `SELECT id, nombre, unidad, stock_actual, costo_unitario_usd
     FROM inventario_items
     WHERE menu_item_id = ? AND activo = 1
     LIMIT 1`
  );
  const updStock = db.prepare(
    `UPDATE inventario_items SET stock_actual = ?, actualizado_en = ? WHERE id = ?`
  );
  const insMov = db.prepare(`
    INSERT INTO inventario_movimientos (
      id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
    ) VALUES (?, ?, ?, ?, 'salida_venta', ?, ?, ?, ?, ?)
  `);

  const now = Date.now();
  db.exec('BEGIN IMMEDIATE;');
  try {
    pedido.items.forEach((line, idx) => {
      const linked = findLinked.get(line.menuItemId) as
        | {
            id: string;
            nombre: string;
            unidad: UnidadInventario;
            stock_actual: number;
            costo_unitario_usd: number;
          }
        | undefined;
      if (!linked || line.cantidad <= 0) return;

      const nextStock = Math.max(0, round3(linked.stock_actual - line.cantidad));
      updStock.run(nextStock, now, linked.id);
      insMov.run(
        `mov-vta-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        linked.id,
        linked.nombre,
        linked.unidad,
        round3(line.cantidad),
        linked.costo_unitario_usd,
        refMarker,
        actorNombre,
        now
      );
    });
    db.exec('COMMIT;');
  } catch {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback
    }
  }
}

export function createProveedor(input: {
  nombre: string;
  rif: string;
  telefono: string;
  contacto: string;
  categoriaPrincipal: string;
  diasCredito?: number;
}): Proveedor {
  const db = getDb();
  const now = Date.now();
  const diasCredito = Math.max(0, Math.floor(Number(input.diasCredito ?? 0) || 0));
  const prov: Proveedor = {
    id: `prov-${now}-${Math.random().toString(36).slice(2, 6)}`,
    nombre: input.nombre.trim(),
    rif: input.rif.trim(),
    telefono: input.telefono.trim(),
    contacto: input.contacto.trim(),
    categoriaPrincipal: input.categoriaPrincipal.trim() || 'General',
    diasCredito,
    creadoEn: now,
  };
  db.prepare(`
    INSERT INTO proveedores (id, nombre, rif, telefono, contacto, categoria_principal, dias_credito, creado_en)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    prov.id,
    prov.nombre,
    prov.rif,
    prov.telefono,
    prov.contacto,
    prov.categoriaPrincipal,
    prov.diasCredito ?? 0,
    prov.creadoEn
  );
  return prov;
}

export function registrarCompra(
  input: {
    proveedorId: string;
    numeroFactura: string;
    numeroControl?: string;
    fechaISO: string;
    condicionPago: CondicionPagoCompra;
    fechaVencimientoISO?: string;
    metodoPagoContado?: MetodoPagoErp;
    tasaBcv: number;
    aplicaIva?: boolean;
    notas: string;
    items: Array<{
      itemId: string;
      cantidad: number;
      costoUnitarioUsd: number;
      presentacion?: PresentacionCompra;
      unidadesPorPresentacion?: number;
      cantidadPresentaciones?: number;
      costoPorPresentacionUsd?: number;
      precioVentaUsd?: number;
      porcentajeGanancia?: number;
      gravadoIva?: boolean;
    }>;
  },
  actorNombre: string
): { ok: true; compra: Compra } | { ok: false; error: string } {
  const db = getDb();
  const prov = db
    .prepare(`SELECT id, nombre, dias_credito FROM proveedores WHERE id = ?`)
    .get(input.proveedorId) as { id: string; nombre: string; dias_credito: number | null } | undefined;
  if (!prov) {
    return { ok: false, error: 'Selecciona un proveedor válido.' };
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: 'Agrega al menos un producto a la compra.' };
  }

  const now = Date.now();
  const resolvedItems: CompraItem[] = [];
  let subtotalGravadoUsd = 0;
  let subtotalExentoUsd = 0;

  for (const line of input.items) {
    const inv = db
      .prepare(`SELECT id, nombre, unidad, stock_actual, costo_unitario_usd FROM inventario_items WHERE id = ?`)
      .get(line.itemId) as
      | {
          id: string;
          nombre: string;
          unidad: UnidadInventario;
          stock_actual: number;
          costo_unitario_usd: number;
        }
      | undefined;
    if (!inv) {
      return { ok: false, error: 'Uno de los productos seleccionados no existe en inventario.' };
    }

    const presentacion = normalizePresentacion(line.presentacion);
    const unidadesPorPresentacion =
      presentacion === 'unidad'
        ? 1
        : Math.max(1, round3(Number(line.unidadesPorPresentacion ?? 1) || 1));

    const cantidadPresentaciones = round3(
      line.cantidadPresentaciones !== undefined && line.cantidadPresentaciones > 0
        ? line.cantidadPresentaciones
        : line.cantidad
    );

    const costoPresInput =
      line.costoPorPresentacionUsd !== undefined && line.costoPorPresentacionUsd > 0
        ? line.costoPorPresentacionUsd
        : line.costoUnitarioUsd * unidadesPorPresentacion;
    const costoPorPresentacionUsd = Math.round(costoPresInput * 10000) / 10000;

    if (
      !Number.isFinite(cantidadPresentaciones) ||
      cantidadPresentaciones <= 0 ||
      !Number.isFinite(unidadesPorPresentacion) ||
      unidadesPorPresentacion < 1 ||
      !Number.isFinite(costoPorPresentacionUsd) ||
      costoPorPresentacionUsd <= 0
    ) {
      return {
        ok: false,
        error: `Presentación, unidades y costo deben ser válidos para "${inv.nombre}".`,
      };
    }

    const cantidadBase = round3(cantidadPresentaciones * unidadesPorPresentacion);
    const costoUnitarioUsd = Math.round((costoPorPresentacionUsd / unidadesPorPresentacion) * 10000) / 10000;
    const subtotalLinea = round2(cantidadPresentaciones * costoPorPresentacionUsd);
    const gravadoIva =
      line.gravadoIva !== undefined ? Boolean(line.gravadoIva) : input.aplicaIva !== false;

    const precioVentaUsd =
      line.precioVentaUsd !== undefined && Number.isFinite(line.precioVentaUsd) && line.precioVentaUsd > 0
        ? round2(line.precioVentaUsd)
        : 0;
    const porcentajeGanancia =
      precioVentaUsd > 0 && costoUnitarioUsd > 0
        ? round2(((precioVentaUsd - costoUnitarioUsd) / costoUnitarioUsd) * 100)
        : Number.isFinite(line.porcentajeGanancia ?? 0)
          ? round2(Number(line.porcentajeGanancia ?? 0))
          : 0;

    if (gravadoIva) {
      subtotalGravadoUsd += subtotalLinea;
    } else {
      subtotalExentoUsd += subtotalLinea;
    }

    resolvedItems.push({
      itemId: inv.id,
      nombre: inv.nombre,
      unidad: inv.unidad,
      cantidad: cantidadBase,
      costoUnitarioUsd,
      subtotalUsd: subtotalLinea,
      presentacion,
      unidadesPorPresentacion,
      cantidadPresentaciones,
      costoPorPresentacionUsd,
      precioVentaUsd,
      porcentajeGanancia,
      gravadoIva,
    });
  }

  subtotalGravadoUsd = round2(subtotalGravadoUsd);
  subtotalExentoUsd = round2(subtotalExentoUsd);
  const subtotalUsd = round2(subtotalGravadoUsd + subtotalExentoUsd);
  const ivaUsd = round2(subtotalGravadoUsd * 0.16);
  const aplicaIva = subtotalGravadoUsd > 0;
  const totalUsd = round2(subtotalUsd + ivaUsd);
  const tasa = input.tasaBcv > 0 ? input.tasaBcv : 1;
  const totalBs = round2(totalUsd * tasa);

  const countCompras = db
    .prepare(`SELECT COUNT(*) AS total FROM compras`)
    .get() as { total: number } | undefined;
  const codigo = `CMP-${101 + Number(countCompras?.total ?? 0)}`;
  const compraId = `cmp-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const fechaISO = input.fechaISO.trim() || getCaracasDateOffsetISO(0);
  const diasProv = Math.max(0, Math.floor(Number(prov.dias_credito ?? 0)));
  const vencISO =
    input.condicionPago === 'credito'
      ? input.fechaVencimientoISO?.trim() || addDaysToIsoDate(fechaISO, diasProv > 0 ? diasProv : 7)
      : undefined;

  const compra: Compra = {
    id: compraId,
    codigo,
    proveedorId: prov.id,
    proveedorNombre: prov.nombre,
    numeroFactura: input.numeroFactura.trim() || 'S/N',
    numeroControl: input.numeroControl?.trim() || '',
    fechaISO,
    condicionPago: input.condicionPago,
    fechaVencimientoISO: vencISO,
    metodoPagoContado: input.condicionPago === 'contado' ? input.metodoPagoContado ?? 'pago_movil' : undefined,
    tasaBcv: tasa,
    aplicaIva,
    subtotalUsd,
    subtotalGravadoUsd,
    subtotalExentoUsd,
    ivaUsd,
    totalUsd,
    totalBs,
    notas: input.notas.trim(),
    items: resolvedItems,
    creadoPor: actorNombre,
    creadoEn: now,
  };

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO compras (
        id, codigo, proveedor_id, proveedor_nombre, numero_factura, numero_control, fecha_iso,
        condicion_pago, fecha_vencimiento_iso, metodo_pago_contado, tasa_bcv, aplica_iva,
        subtotal_usd, subtotal_gravado_usd, subtotal_exento_usd, iva_usd, total_usd, total_bs,
        notas, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      compra.id,
      compra.codigo,
      compra.proveedorId,
      compra.proveedorNombre,
      compra.numeroFactura,
      compra.numeroControl ?? '',
      compra.fechaISO,
      compra.condicionPago,
      compra.fechaVencimientoISO ?? null,
      compra.metodoPagoContado ?? null,
      compra.tasaBcv,
      compra.aplicaIva ? 1 : 0,
      compra.subtotalUsd,
      compra.subtotalGravadoUsd ?? 0,
      compra.subtotalExentoUsd ?? 0,
      compra.ivaUsd,
      compra.totalUsd,
      compra.totalBs,
      compra.notas,
      compra.creadoPor,
      compra.creadoEn
    );

    const insLine = db.prepare(`
      INSERT INTO compra_items (
        compra_id, orden, item_id, nombre, unidad, cantidad, costo_unitario_usd, subtotal_usd,
        presentacion, unidades_por_presentacion, cantidad_presentaciones,
        costo_presentacion_usd, precio_venta_usd, porcentaje_ganancia, gravado_iva
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const getInvStock = db.prepare(`SELECT stock_actual FROM inventario_items WHERE id = ?`);
    const updInv = db.prepare(
      `UPDATE inventario_items SET stock_actual = ?, costo_unitario_usd = ?, actualizado_en = ? WHERE id = ?`
    );
    const updInvConPvp = db.prepare(
      `UPDATE inventario_items SET stock_actual = ?, costo_unitario_usd = ?, precio_venta_usd = ?, actualizado_en = ? WHERE id = ?`
    );
    const insMov = db.prepare(`
      INSERT INTO inventario_movimientos (
        id, item_id, item_nombre, unidad, tipo, cantidad, costo_unitario_usd, referencia, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, 'entrada_compra', ?, ?, ?, ?, ?)
    `);

    resolvedItems.forEach((it, idx) => {
      insLine.run(
        compra.id,
        idx,
        it.itemId,
        it.nombre,
        it.unidad,
        it.cantidad,
        it.costoUnitarioUsd,
        it.subtotalUsd,
        it.presentacion ?? 'unidad',
        it.unidadesPorPresentacion ?? 1,
        it.cantidadPresentaciones ?? it.cantidad,
        it.costoPorPresentacionUsd ?? it.costoUnitarioUsd,
        it.precioVentaUsd ?? 0,
        it.porcentajeGanancia ?? 0,
        it.gravadoIva !== false ? 1 : 0
      );

      const cur = getInvStock.get(it.itemId) as { stock_actual: number };
      const nextStock = round3((cur?.stock_actual ?? 0) + it.cantidad);
      if (it.precioVentaUsd && it.precioVentaUsd > 0) {
        updInvConPvp.run(nextStock, round2(it.costoUnitarioUsd), round2(it.precioVentaUsd), now, it.itemId);
      } else {
        updInv.run(nextStock, round2(it.costoUnitarioUsd), now, it.itemId);
      }

      const presDesc =
        it.presentacion && it.presentacion !== 'unidad'
          ? ` (${it.cantidadPresentaciones} ${it.presentacion} × ${it.unidadesPorPresentacion})`
          : '';
      const ctrlDesc = compra.numeroControl ? ` · Ctrl. ${compra.numeroControl}` : '';
      insMov.run(
        `mov-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        it.itemId,
        it.nombre,
        it.unidad,
        it.cantidad,
        round2(it.costoUnitarioUsd),
        `Compra ${compra.codigo} (Doc. ${compra.numeroFactura}${ctrlDesc})${presDesc}`,
        actorNombre,
        now
      );
    });

    if (compra.condicionPago === 'credito') {
      const cxpCount = db
        .prepare(`SELECT COUNT(*) AS total FROM cuentas_por_pagar`)
        .get() as { total: number } | undefined;
      const cxpCodigo = `CXP-${101 + Number(cxpCount?.total ?? 0)}`;
      const cxpId = `cxp-${now}-${Math.random().toString(36).slice(2, 6)}`;
      db.prepare(`
        INSERT INTO cuentas_por_pagar (
          id, codigo, compra_id, proveedor_id, proveedor_nombre, concepto, numero_documento,
          fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv, monto_total_usd, monto_pagado_usd,
          saldo_pendiente_usd, estado, notas, creado_en, pagado_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pendiente', ?, ?, NULL)
      `).run(
        cxpId,
        cxpCodigo,
        compra.id,
        compra.proveedorId,
        compra.proveedorNombre,
        `Compra ${compra.codigo} (${resolvedItems.length} producto${resolvedItems.length === 1 ? '' : 's'})`,
        compra.numeroFactura,
        compra.fechaISO,
        compra.fechaVencimientoISO || addDaysToIsoDate(compra.fechaISO, diasProv > 0 ? diasProv : 7),
        compra.tasaBcv,
        compra.totalUsd,
        compra.totalUsd,
        compra.notas
          ? `Generada automáticamente desde compra ${compra.codigo}. ${compra.notas}`
          : `Generada automáticamente desde compra ${compra.codigo}.`,
        now
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback
    }
    throw err;
  }

  return { ok: true, compra };
}

export function registrarCuentaPorPagar(input: {
  proveedorId?: string;
  proveedorNombre: string;
  concepto: string;
  numeroDocumento: string;
  fechaEmisionISO: string;
  fechaVencimientoISO: string;
  tasaBcv: number;
  montoTotalUsd: number;
  notas: string;
}): CuentaPorPagar {
  const db = getDb();
  const now = Date.now();
  const count = db
    .prepare(`SELECT COUNT(*) AS total FROM cuentas_por_pagar`)
    .get() as { total: number } | undefined;
  const total = round2(input.montoTotalUsd);
  const cxp: CuentaPorPagar = {
    id: `cxp-${now}-${Math.random().toString(36).slice(2, 6)}`,
    codigo: `CXP-${101 + Number(count?.total ?? 0)}`,
    proveedorId: input.proveedorId?.trim() || undefined,
    proveedorNombre: input.proveedorNombre.trim(),
    concepto: input.concepto.trim(),
    numeroDocumento: input.numeroDocumento.trim() || 'S/N',
    fechaEmisionISO: input.fechaEmisionISO.trim() || getCaracasDateOffsetISO(0),
    fechaVencimientoISO: input.fechaVencimientoISO.trim() || getCaracasDateOffsetISO(7),
    tasaBcv: input.tasaBcv > 0 ? input.tasaBcv : 1,
    montoTotalUsd: total,
    montoPagadoUsd: 0,
    saldoPendienteUsd: total,
    estado: 'pendiente',
    notas: input.notas.trim(),
    abonos: [],
    creadoEn: now,
  };

  db.prepare(`
    INSERT INTO cuentas_por_pagar (
      id, codigo, compra_id, proveedor_id, proveedor_nombre, concepto, numero_documento,
      fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv, monto_total_usd, monto_pagado_usd,
      saldo_pendiente_usd, estado, notas, creado_en, pagado_en
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pendiente', ?, ?, NULL)
  `).run(
    cxp.id,
    cxp.codigo,
    cxp.proveedorId ?? null,
    cxp.proveedorNombre,
    cxp.concepto,
    cxp.numeroDocumento,
    cxp.fechaEmisionISO,
    cxp.fechaVencimientoISO,
    cxp.tasaBcv,
    cxp.montoTotalUsd,
    cxp.saldoPendienteUsd,
    cxp.notas,
    cxp.creadoEn
  );

  return cxp;
}

export function abonarCuentaPorPagar(
  input: {
    cuentaId: string;
    montoUsd: number;
    tasaBcv: number;
    metodo: MetodoPagoErp;
    referencia: string;
    nota: string;
  },
  actorNombre: string
): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, monto_total_usd, monto_pagado_usd, saldo_pendiente_usd, estado
       FROM cuentas_por_pagar WHERE id = ?`
    )
    .get(input.cuentaId) as
    | {
        id: string;
        monto_total_usd: number;
        monto_pagado_usd: number;
        saldo_pendiente_usd: number;
        estado: EstadoCuenta;
      }
    | undefined;

  if (!row) {
    return { ok: false, error: 'Cuenta por pagar no encontrada.' };
  }
  if (row.estado === 'pagada' || row.saldo_pendiente_usd <= 0) {
    return { ok: false, error: 'Esta cuenta por pagar ya está saldada.' };
  }

  const monto = round2(input.montoUsd);
  if (!Number.isFinite(monto) || monto <= 0) {
    return { ok: false, error: 'El monto del abono debe ser mayor que 0.' };
  }
  if (monto > row.saldo_pendiente_usd + 0.01) {
    return {
      ok: false,
      error: `El abono ($${monto.toFixed(2)}) supera el saldo pendiente ($${row.saldo_pendiente_usd.toFixed(2)}).`,
    };
  }

  const now = Date.now();
  const fechaISO = getCaracasDateOffsetISO(0);
  const tasa = input.tasaBcv > 0 ? input.tasaBcv : 1;
  const montoAplicado = Math.min(monto, row.saldo_pendiente_usd);
  const nextPagado = round2(row.monto_pagado_usd + montoAplicado);
  const nextSaldo = Math.max(0, round2(row.monto_total_usd - nextPagado));
  const nextEstado: EstadoCuenta = nextSaldo <= 0.009 ? 'pagada' : 'parcial';

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO cxp_abonos (
        id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `cxpa-${now}-${Math.random().toString(36).slice(2, 6)}`,
      row.id,
      fechaISO,
      montoAplicado,
      round2(montoAplicado * tasa),
      tasa,
      input.metodo,
      input.referencia.trim(),
      input.nota.trim(),
      actorNombre,
      now
    );

    db.prepare(`
      UPDATE cuentas_por_pagar
      SET monto_pagado_usd = ?, saldo_pendiente_usd = ?, estado = ?, pagado_en = ?
      WHERE id = ?
    `).run(
      nextPagado,
      nextSaldo <= 0.009 ? 0 : nextSaldo,
      nextEstado,
      nextEstado === 'pagada' ? now : null,
      row.id
    );

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback
    }
    throw err;
  }

  return { ok: true };
}

export function registrarCuentaPorCobrar(input: {
  clienteNombre: string;
  clienteDocumento: string;
  clienteTelefono: string;
  concepto: string;
  pedidoId?: string;
  fechaEmisionISO: string;
  fechaVencimientoISO: string;
  tasaBcv: number;
  montoTotalUsd: number;
  notas: string;
}): CuentaPorCobrar {
  const db = getDb();
  const now = Date.now();
  const count = db
    .prepare(`SELECT COUNT(*) AS total FROM cuentas_por_cobrar`)
    .get() as { total: number } | undefined;
  const total = round2(input.montoTotalUsd);
  const cxc: CuentaPorCobrar = {
    id: `cxc-${now}-${Math.random().toString(36).slice(2, 6)}`,
    codigo: `CXC-${101 + Number(count?.total ?? 0)}`,
    clienteNombre: input.clienteNombre.trim(),
    clienteDocumento: input.clienteDocumento.trim(),
    clienteTelefono: input.clienteTelefono.trim(),
    concepto: input.concepto.trim(),
    pedidoId: input.pedidoId?.trim() || undefined,
    fechaEmisionISO: input.fechaEmisionISO.trim() || getCaracasDateOffsetISO(0),
    fechaVencimientoISO: input.fechaVencimientoISO.trim() || getCaracasDateOffsetISO(7),
    tasaBcv: input.tasaBcv > 0 ? input.tasaBcv : 1,
    montoTotalUsd: total,
    montoCobradoUsd: 0,
    saldoPendienteUsd: total,
    estado: 'pendiente',
    notas: input.notas.trim(),
    abonos: [],
    creadoEn: now,
  };

  db.prepare(`
    INSERT INTO cuentas_por_cobrar (
      id, codigo, cliente_nombre, cliente_documento, cliente_telefono, concepto, pedido_id,
      fecha_emision_iso, fecha_vencimiento_iso, tasa_bcv, monto_total_usd, monto_cobrado_usd,
      saldo_pendiente_usd, estado, notas, creado_en, cobrado_en
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pendiente', ?, ?, NULL)
  `).run(
    cxc.id,
    cxc.codigo,
    cxc.clienteNombre,
    cxc.clienteDocumento,
    cxc.clienteTelefono,
    cxc.concepto,
    cxc.pedidoId ?? null,
    cxc.fechaEmisionISO,
    cxc.fechaVencimientoISO,
    cxc.tasaBcv,
    cxc.montoTotalUsd,
    cxc.saldoPendienteUsd,
    cxc.notas,
    cxc.creadoEn
  );

  return cxc;
}

export function abonarCuentaPorCobrar(
  input: {
    cuentaId: string;
    montoUsd: number;
    tasaBcv: number;
    metodo: MetodoPagoErp;
    referencia: string;
    nota: string;
  },
  actorNombre: string
): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, monto_total_usd, monto_cobrado_usd, saldo_pendiente_usd, estado
       FROM cuentas_por_cobrar WHERE id = ?`
    )
    .get(input.cuentaId) as
    | {
        id: string;
        monto_total_usd: number;
        monto_cobrado_usd: number;
        saldo_pendiente_usd: number;
        estado: EstadoCuenta;
      }
    | undefined;

  if (!row) {
    return { ok: false, error: 'Cuenta por cobrar no encontrada.' };
  }
  if (row.estado === 'pagada' || row.saldo_pendiente_usd <= 0) {
    return { ok: false, error: 'Esta cuenta por cobrar ya fue cobrada en su totalidad.' };
  }

  const monto = round2(input.montoUsd);
  if (!Number.isFinite(monto) || monto <= 0) {
    return { ok: false, error: 'El monto del cobro debe ser mayor que 0.' };
  }
  if (monto > row.saldo_pendiente_usd + 0.01) {
    return {
      ok: false,
      error: `El cobro ($${monto.toFixed(2)}) supera el saldo pendiente ($${row.saldo_pendiente_usd.toFixed(2)}).`,
    };
  }

  const now = Date.now();
  const fechaISO = getCaracasDateOffsetISO(0);
  const tasa = input.tasaBcv > 0 ? input.tasaBcv : 1;
  const montoAplicado = Math.min(monto, row.saldo_pendiente_usd);
  const nextCobrado = round2(row.monto_cobrado_usd + montoAplicado);
  const nextSaldo = Math.max(0, round2(row.monto_total_usd - nextCobrado));
  const nextEstado: EstadoCuenta = nextSaldo <= 0.009 ? 'pagada' : 'parcial';

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO cxc_abonos (
        id, cuenta_id, fecha_iso, monto_usd, monto_bs, tasa_bcv, metodo, referencia, nota, creado_por, creado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `cxca-${now}-${Math.random().toString(36).slice(2, 6)}`,
      row.id,
      fechaISO,
      montoAplicado,
      round2(montoAplicado * tasa),
      tasa,
      input.metodo,
      input.referencia.trim(),
      input.nota.trim(),
      actorNombre,
      now
    );

    db.prepare(`
      UPDATE cuentas_por_cobrar
      SET monto_cobrado_usd = ?, saldo_pendiente_usd = ?, estado = ?, cobrado_en = ?
      WHERE id = ?
    `).run(
      nextCobrado,
      nextSaldo <= 0.009 ? 0 : nextSaldo,
      nextEstado,
      nextEstado === 'pagada' ? now : null,
      row.id
    );

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback
    }
    throw err;
  }

  return { ok: true };
}
