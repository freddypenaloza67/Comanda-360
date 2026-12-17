export type CategoriaMenu = 'entradas' | 'platos_fuertes' | 'postres' | 'bebidas';

export type AreaDespacho = 'cocina' | 'mostrador' | 'nevera';

export type EstadoMesa = 'libre' | 'ocupada';

export type EstadoPedido =
  | 'en_revision'
  | 'aprobado'
  | 'en_preparacion'
  | 'listo'
  | 'pagado'
  | 'rechazado';

export type MetodoPago = 'pago_movil' | 'tarjeta' | 'biopago' | 'efectivo';

export type EstadoPago = 'pendiente' | 'confirmado';

export type VistaActiva = 'cliente' | 'caja' | 'cocina' | 'resumen';

export interface CotizacionBcv {
  tasaBsPorUsd: number;
  fechaISO: string;
  actualizadoEn: number;
  origen: 'bcv_auto' | 'manual';
  fuenteDetalle?: string;
}

export interface MenuItem {
  id: string;
  nombre: string;
  categoria: CategoriaMenu;
  areaDespacho: AreaDespacho;
  descripcion: string;
  precioUsd: number;
  precioBs: number;
  imagenUrl?: string;
  ilustracionKey?: 'empanadas' | 'tostones' | 'tres_leches' | 'golfeado' | 'cocada' | 'chicha';
  tiempoPrepMin: number;
  agotado: boolean;
}

export interface Mesa {
  numero: number;
  nombre?: string;
  capacidad: number;
  zona: string;
  estado: EstadoMesa;
  pedidoActivoId: string | null;
}

export interface PedidoItem {
  menuItemId: string;
  nombre: string;
  areaDespacho?: AreaDespacho;
  precioUnitarioUsd?: number;
  precioUnitarioBs: number;
  cantidad: number;
  nota: string;
}

export interface Pedido {
  id: string;
  codigo: string;
  mesaNumero: number;
  items: PedidoItem[];
  totalUsd?: number;
  baseImponibleUsd?: number;
  ivaUsd?: number;
  totalBs: number;
  baseImponibleBs: number;
  ivaBs: number;
  tasaBcvAplicada?: number;
  estado: EstadoPedido;
  motivoRechazo?: string;
  metodoPago?: MetodoPago;
  pagoMovilNotificado?: boolean;
  pagoMovilReferencia?: string;
  pagoMovilNotificadoEn?: number;
  estadoPago: EstadoPago;
  creadoEn: number;
  aprobadoEn?: number;
  enPreparacionEn?: number;
  listoEn?: number;
  pagadoEn?: number;
  rechazadoEn?: number;
}

export interface DatosPagoMovil {
  banco: string;
  codigoBanco: string;
  telefono: string;
  rif: string;
  titular: string;
}

export interface CierreDia {
  id: string;
  fechaISO: string;
  fechaEtiqueta: string;
  totalVentasUsd?: number;
  totalVentasBs: number;
  cantidadPedidos: number;
  ticketPromedioUsd?: number;
  ticketPromedioBs: number;
  tasaBcvCierre?: number;
  desgloseMetodos: Record<MetodoPago, number>;
  desgloseMetodosUsd?: Record<MetodoPago, number>;
  platosVendidos: {
    menuItemId: string;
    nombre: string;
    cantidad: number;
    totalUsd?: number;
    totalBs: number;
  }[];
  mesasAtendidas: Record<number, number>;
  cerradoEn: number;
}

export interface NotificacionLive {
  id: string;
  tipo: 'nuevo_pedido' | 'pedido_aprobado' | 'pedido_listo' | 'pago_registrado' | 'pedido_rechazado' | 'dia_cerrado';
  mensaje: string;
  mesaNumero?: number;
  creadoEn: number;
}

export interface RestaurantState {
  nombreRestaurante: string;
  fechaJornadaISO: string;
  jornadaCerrada: boolean;
  cotizacionBcv: CotizacionBcv;
  datosPagoMovil: DatosPagoMovil;
  menu: MenuItem[];
  mesas: Mesa[];
  pedidos: Pedido[];
  cierres: CierreDia[];
  ultimaNotificacion: NotificacionLive | null;
}

export interface SyncMessage {
  type: 'STATE_UPDATED';
  updatedAt: number;
  state: RestaurantState;
}

export type RolStaff = 'admin' | 'cajero' | 'cocina';

export interface StaffUserPublic {
  id: string;
  nombre: string;
  rol: RolStaff;
  activo: boolean;
  creadoEn: number;
  ultimoAccesoEn?: number;
}

