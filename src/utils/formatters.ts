import { CategoriaMenu, EstadoPedido, MetodoPago } from '../types/restaurant';

export function formatBs(monto: number): string {
  const safe = Number.isFinite(monto) ? monto : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `Bs. ${formatted}`;
}

export function formatBsCompact(monto: number): string {
  const safe = Number.isFinite(monto) ? monto : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
  return `Bs. ${formatted}`;
}

/**
 * Los precios incluyen IVA (16%). Se extrae la base imponible y el impuesto.
 */
export function calcularDesgloseIva(totalBs: number): {
  baseImponibleBs: number;
  ivaBs: number;
  totalBs: number;
} {
  const total = Math.round(totalBs * 100) / 100;
  const baseImponibleBs = Math.round((total / 1.16) * 100) / 100;
  const ivaBs = Math.round((total - baseImponibleBs) * 100) / 100;
  return {
    baseImponibleBs,
    ivaBs,
    totalBs: total,
  };
}

export function formatHora(timestamp: number): string {
  return new Intl.DateTimeFormat('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timestamp));
}

export function formatTiempoTranscurrido(desdeMs: number, ahoraMs: number): {
  texto: string;
  minutos: number;
} {
  const diffSeg = Math.max(0, Math.floor((ahoraMs - desdeMs) / 1000));
  const mins = Math.floor(diffSeg / 60);
  const segs = diffSeg % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(segs).padStart(2, '0');
  return {
    texto: `${mm}:${ss}`,
    minutos: mins,
  };
}

export function getFechaHoyISO(offsetDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatFechaCorta(fechaISO: string): string {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat('es-VE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export const CATEGORIAS_LABELS: Record<CategoriaMenu, string> = {
  entradas: 'Entradas',
  platos_fuertes: 'Platos Fuertes',
  postres: 'Postres',
  bebidas: 'Bebidas',
};

export const METODO_PAGO_LABELS: Record<MetodoPago, string> = {
  pago_movil: 'Pago Móvil',
  tarjeta: 'Tarjeta (Punto de Venta)',
  biopago: 'Biopago (en Caja)',
};

export const ESTADO_PEDIDO_LABELS: Record<EstadoPedido, string> = {
  en_revision: 'En revisión por caja',
  aprobado: 'Enviado a cocina',
  en_preparacion: 'En preparación',
  listo: 'Listo para entregar',
  pagado: 'Pagado',
  rechazado: 'Rechazado por caja',
};
