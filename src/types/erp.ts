export type OrigenProductoInventario = 'produccion_propia' | 'compra_directa';

export type CategoriaInventario =
  | 'empanadas_pasteles'
  | 'arepas_salados'
  | 'tortas_postres'
  | 'panaderia_panques'
  | 'bebidas_refrescos'
  | 'chocolates_golosinas'
  | 'otros';

export type UnidadInventario = 'und' | 'porcion' | 'paq' | 'caja' | 'botella' | 'lata' | 'kg';

export type UbicacionInventario =
  | 'Vitrina / Mostrador'
  | 'Nevera Autoservicio'
  | 'Cocina / Caliente'
  | 'Depósito';

export type TipoMovimientoInventario =
  | 'entrada_compra'
  | 'entrada_produccion'
  | 'salida_venta'
  | 'ajuste_entrada'
  | 'ajuste_salida'
  | 'merma';

export type CondicionPagoCompra = 'contado' | 'credito';

export type PresentacionCompra = 'unidad' | 'caja' | 'display' | 'saco' | 'bulto';

export type MetodoPagoErp =
  | 'pago_movil'
  | 'transferencia'
  | 'efectivo_usd'
  | 'efectivo_bs'
  | 'tarjeta'
  | 'biopago';

export type EstadoCuenta = 'pendiente' | 'parcial' | 'pagada';

export interface InventarioItem {
  id: string;
  codigo: string;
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
  activo: boolean;
  actualizadoEn: number;
}

export interface InventarioMovimiento {
  id: string;
  itemId: string;
  itemNombre: string;
  unidad: UnidadInventario;
  tipo: TipoMovimientoInventario;
  cantidad: number;
  costoUnitarioUsd: number;
  referencia: string;
  creadoPor: string;
  creadoEn: number;
}

export interface Proveedor {
  id: string;
  nombre: string;
  rif: string;
  telefono: string;
  contacto: string;
  categoriaPrincipal: string;
  diasCredito?: number;
  creadoEn: number;
}

export interface CompraItem {
  itemId: string;
  nombre: string;
  unidad: UnidadInventario;
  cantidad: number; // total en unidades base que entran al inventario
  costoUnitarioUsd: number;
  subtotalUsd: number;
  presentacion?: PresentacionCompra;
  unidadesPorPresentacion?: number;
  cantidadPresentaciones?: number;
  costoPorPresentacionUsd?: number;
  precioVentaUsd?: number;
  porcentajeGanancia?: number;
  gravadoIva?: boolean;
}

export interface Compra {
  id: string;
  codigo: string;
  proveedorId: string;
  proveedorNombre: string;
  numeroFactura: string;
  numeroControl?: string;
  fechaISO: string;
  condicionPago: CondicionPagoCompra;
  fechaVencimientoISO?: string;
  metodoPagoContado?: MetodoPagoErp;
  tasaBcv: number;
  aplicaIva: boolean;
  subtotalGravadoUsd?: number;
  subtotalExentoUsd?: number;
  subtotalUsd: number;
  ivaUsd: number;
  totalUsd: number;
  totalBs: number;
  notas: string;
  items: CompraItem[];
  creadoPor: string;
  creadoEn: number;
}

export interface AbonoCuenta {
  id: string;
  cuentaId: string;
  fechaISO: string;
  montoUsd: number;
  montoBs: number;
  tasaBcv: number;
  metodo: MetodoPagoErp;
  referencia: string;
  nota: string;
  creadoPor: string;
  creadoEn: number;
}

export interface CuentaPorPagar {
  id: string;
  codigo: string;
  compraId?: string;
  proveedorId?: string;
  proveedorNombre: string;
  concepto: string;
  numeroDocumento: string;
  fechaEmisionISO: string;
  fechaVencimientoISO: string;
  tasaBcv: number;
  montoTotalUsd: number;
  montoPagadoUsd: number;
  saldoPendienteUsd: number;
  estado: EstadoCuenta;
  notas: string;
  abonos: AbonoCuenta[];
  creadoEn: number;
  pagadoEn?: number;
}

export interface CuentaPorCobrar {
  id: string;
  codigo: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteTelefono: string;
  concepto: string;
  pedidoId?: string;
  fechaEmisionISO: string;
  fechaVencimientoISO: string;
  tasaBcv: number;
  montoTotalUsd: number;
  montoCobradoUsd: number;
  saldoPendienteUsd: number;
  estado: EstadoCuenta;
  notas: string;
  abonos: AbonoCuenta[];
  creadoEn: number;
  cobradoEn?: number;
}

export interface ErpSnapshot {
  inventario: InventarioItem[];
  movimientos: InventarioMovimiento[];
  proveedores: Proveedor[];
  compras: Compra[];
  cuentasPorPagar: CuentaPorPagar[];
  cuentasPorCobrar: CuentaPorCobrar[];
}
