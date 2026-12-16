export type CategoriaMenu = 'entradas' | 'platos_fuertes' | 'postres' | 'bebidas';

export type EstadoMesa = 'libre' | 'ocupada';

export type EstadoPedido =
  | 'en_revision'
  | 'aprobado'
  | 'en_preparacion'
  | 'listo'
  | 'pagado'
  | 'rechazado';

export type MetodoPago = 'pago_movil' | 'tarjeta' | 'biopago';

export type EstadoPago = 'pendiente' | 'confirmado';

export type VistaActiva = 'cliente' | 'caja' | 'cocina' | 'resumen';

export interface MenuItem {
  id: string;
  nombre: string;
  categoria: CategoriaMenu;
  descripcion: string;
  precioBs: number;
  imagenUrl?: string;
  ilustracionKey?: 'empanadas' | 'tostones' | 'tres_leches' | 'golfeado' | 'cocada' | 'chicha';
  tiempoPrepMin: number;
  agotado: boolean;
}

export interface Mesa {
  numero: number;
  capacidad: number;
  zona: string;
  estado: EstadoMesa;
  pedidoActivoId: string | null;
}

export interface PedidoItem {
  menuItemId: string;
  nombre: string;
  precioUnitarioBs: number;
  cantidad: number;
  nota: string;
}

export interface Pedido {
  id: string;
  codigo: string;
  mesaNumero: number;
  items: PedidoItem[];
  totalBs: number;
  baseImponibleBs: number;
  ivaBs: number;
  estado: EstadoPedido;
  motivoRechazo?: string;
  metodoPago?: MetodoPago;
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
  totalVentasBs: number;
  cantidadPedidos: number;
  ticketPromedioBs: number;
  desgloseMetodos: Record<MetodoPago, number>;
  platosVendidos: {
    menuItemId: string;
    nombre: string;
    cantidad: number;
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
