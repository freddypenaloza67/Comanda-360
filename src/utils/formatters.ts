import type {
  AreaDespacho,
  CategoriaMenu,
  EstadoPedido,
  MenuItem,
  Mesa,
  MetodoPago,
} from '../types/restaurant.ts';

export function getNombreMesa(
  mesaOrNumero: Pick<Mesa, 'numero' | 'nombre'> | number,
  mesas?: Mesa[]
): string {
  if (typeof mesaOrNumero === 'number') {
    const found = mesas?.find((m) => m.numero === mesaOrNumero);
    const custom = found?.nombre?.trim();
    return custom || `Mesa ${mesaOrNumero}`;
  }
  const custom = mesaOrNumero.nombre?.trim();
  return custom || `Mesa ${mesaOrNumero.numero}`;
}

export function formatUsd(monto: number): string {
  const safe = Number.isFinite(monto) ? monto : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `$${formatted}`;
}

export function formatUsdCompact(monto: number): string {
  const safe = Number.isFinite(monto) ? monto : 0;
  const hasCents = Math.round(safe * 100) % 100 !== 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(safe);
  return `$${formatted}`;
}

export function formatTasaBcv(tasa: number): string {
  const safe = Number.isFinite(tasa) && tasa > 0 ? tasa : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(safe);
  return `Bs. ${formatted}`;
}

export function usdToBs(montoUsd: number, tasaBsPorUsd: number): number {
  const safeUsd = Number.isFinite(montoUsd) ? montoUsd : 0;
  const safeTasa = Number.isFinite(tasaBsPorUsd) && tasaBsPorUsd > 0 ? tasaBsPorUsd : 1;
  return Math.round(safeUsd * safeTasa * 100) / 100;
}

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

export function calcularDesgloseIvaDual(
  totalUsd: number,
  tasaBsPorUsd: number
): {
  baseImponibleUsd: number;
  ivaUsd: number;
  totalUsd: number;
  baseImponibleBs: number;
  ivaBs: number;
  totalBs: number;
} {
  const cleanUsd = Math.round(totalUsd * 100) / 100;
  const baseImponibleUsd = Math.round((cleanUsd / 1.16) * 100) / 100;
  const ivaUsd = Math.round((cleanUsd - baseImponibleUsd) * 100) / 100;
  const totalBs = usdToBs(cleanUsd, tasaBsPorUsd);
  const baseImponibleBs = Math.round((totalBs / 1.16) * 100) / 100;
  const ivaBs = Math.round((totalBs - baseImponibleBs) * 100) / 100;
  return {
    baseImponibleUsd,
    ivaUsd,
    totalUsd: cleanUsd,
    baseImponibleBs,
    ivaBs,
    totalBs,
  };
}

export function getValorUsdSeguro(
  montoUsd: number | undefined,
  montoBs: number,
  tasaFallback: number
): number {
  if (typeof montoUsd === 'number' && Number.isFinite(montoUsd)) return montoUsd;
  const safeTasa = tasaFallback > 0 ? tasaFallback : 1;
  return Math.round((montoBs / safeTasa) * 100) / 100;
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
  efectivo: 'Efectivo',
};

export const AREA_DESPACHO_LABELS: Record<AreaDespacho, string> = {
  cocina: 'Cocina',
  mostrador: 'Mostrador',
  nevera: 'Nevera autoservicio',
};

export const AREA_DESPACHO_CORTA: Record<AreaDespacho, string> = {
  cocina: 'Cocina',
  mostrador: 'Mostrador',
  nevera: 'Nevera',
};

export function resolveAreaDespacho(
  item: { menuItemId?: string; id?: string; areaDespacho?: AreaDespacho },
  menu?: MenuItem[]
): AreaDespacho {
  if (item.areaDespacho) return item.areaDespacho;
  const targetId = item.menuItemId ?? item.id;
  if (targetId && menu) {
    const found = menu.find((m) => m.id === targetId);
    if (found?.areaDespacho) return found.areaDespacho;
  }
  return 'cocina';
}

export const ESTADO_PEDIDO_LABELS: Record<EstadoPedido, string> = {
  en_revision: 'En revisión por caja',
  aprobado: 'Enviado a cocina',
  en_preparacion: 'En preparación',
  listo: 'Listo para entregar',
  pagado: 'Pagado',
  rechazado: 'Rechazado por caja',
};
