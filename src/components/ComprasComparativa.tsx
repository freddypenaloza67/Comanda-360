import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  Minus,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type { Compra, Proveedor } from '../types/erp';
import { formatBs, formatUsd, formatUsdCompact, usdToBs } from '../utils/formatters';

export type PresetPeriodoB = 'anterior' | 'mes_anterior' | 'anio_anterior' | 'personalizado';

export interface RangoFechas {
  inicio: string;
  fin: string;
}

export interface VariacionInfo {
  tipo: 'pct' | 'nuevo' | 'na';
  pct?: number;
  label: string;
}

/** Convierte YYYY-MM-DD a Date en zona horaria local sin desfase UTC. */
export function parseLocalISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1);
}

/** Formatea una Date en YYYY-MM-DD usando exclusivamente hora local. */
export function formatLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysLocal(iso: string, days: number): string {
  const d = parseLocalISODate(iso);
  d.setDate(d.getDate() + days);
  return formatLocalISODate(d);
}

export function diffDaysInclusive(inicio: string, fin: string): number {
  const a = parseLocalISODate(inicio);
  const b = parseLocalISODate(fin);
  const msPerDay = 24 * 60 * 60 * 1000;
  // Normalizar a UTC a partir de componentes locales para evitar saltos DST
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(1, Math.round((utcB - utcA) / msPerDay) + 1);
}

export function normalizeRango(inicio: string, fin: string): RangoFechas {
  if (!inicio || !fin) return { inicio, fin };
  return inicio <= fin ? { inicio, fin } : { inicio: fin, fin: inicio };
}

export function getRangoMesActual(hoyISO: string): RangoFechas {
  const hoy = parseLocalISODate(hoyISO);
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  return {
    inicio: formatLocalISODate(inicio),
    fin: formatLocalISODate(hoy),
  };
}

export function getRangoUltimos30Dias(hoyISO: string): RangoFechas {
  return {
    inicio: addDaysLocal(hoyISO, -29),
    fin: hoyISO,
  };
}

export function getRangoPeriodoAnterior(rangoA: RangoFechas): RangoFechas {
  const clean = normalizeRango(rangoA.inicio, rangoA.fin);
  if (!clean.inicio || !clean.fin) return clean;
  const dias = diffDaysInclusive(clean.inicio, clean.fin);
  return {
    inicio: addDaysLocal(clean.inicio, -dias),
    fin: addDaysLocal(clean.inicio, -1),
  };
}

export function getRangoMesAnterior(rangoA: RangoFechas): RangoFechas {
  const clean = normalizeRango(rangoA.inicio, rangoA.fin);
  const base = parseLocalISODate(clean.inicio || formatLocalISODate(new Date()));
  const inicioMesAnt = new Date(base.getFullYear(), base.getMonth() - 1, 1);
  const finMesAnt = new Date(base.getFullYear(), base.getMonth(), 0);
  return {
    inicio: formatLocalISODate(inicioMesAnt),
    fin: formatLocalISODate(finMesAnt),
  };
}

export function getRangoMismoPeriodoAnioAnterior(rangoA: RangoFechas): RangoFechas {
  const clean = normalizeRango(rangoA.inicio, rangoA.fin);
  if (!clean.inicio || !clean.fin) return clean;
  const dA = parseLocalISODate(clean.inicio);
  const dB = parseLocalISODate(clean.fin);

  const shiftYear = (src: Date): Date => {
    const targetYear = src.getFullYear() - 1;
    const targetMonth = src.getMonth();
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return new Date(targetYear, targetMonth, Math.min(src.getDate(), maxDay));
  };

  return {
    inicio: formatLocalISODate(shiftYear(dA)),
    fin: formatLocalISODate(shiftYear(dB)),
  };
}

export function calcularRangoPeriodoB(rangoA: RangoFechas, preset: PresetPeriodoB): RangoFechas {
  switch (preset) {
    case 'mes_anterior':
      return getRangoMesAnterior(rangoA);
    case 'anio_anterior':
      return getRangoMismoPeriodoAnioAnterior(rangoA);
    case 'anterior':
    default:
      return getRangoPeriodoAnterior(rangoA);
  }
}

export function formatRangoCorto(rango: RangoFechas): string {
  if (!rango.inicio || !rango.fin) return 'Todo el historial';
  const clean = normalizeRango(rango.inicio, rango.fin);
  const fmt = new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const a = parseLocalISODate(clean.inicio);
  const b = parseLocalISODate(clean.fin);
  if (clean.inicio === clean.fin) return fmt.format(a);
  return `${fmt.format(a)} – ${fmt.format(b)}`;
}

export function formatDiaCortoLocal(iso: string): string {
  const d = parseLocalISODate(iso);
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
  }).format(d);
}

/** Obtiene la fecha YYYY-MM-DD de emisión/registro de la compra en zona horaria local. */
export function getCompraFechaLocalISO(compra: Compra): string {
  const raw = (compra.fechaISO || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalISODate(parsed);
    }
  }
  if (Number.isFinite(compra.creadoEn)) {
    return formatLocalISODate(new Date(compra.creadoEn));
  }
  return '';
}

/** Detecta de forma segura compras anuladas/canceladas sin alterar la estructura de datos base. */
export function isCompraAnulada(compra: Compra): boolean {
  const ext = compra as Compra & { estado?: string; anulada?: boolean };
  if (ext.anulada === true) return true;
  if (typeof ext.estado === 'string') {
    const st = ext.estado.trim().toLowerCase();
    return st === 'anulada' || st === 'cancelada' || st === 'anulado' || st === 'cancelado' || st === 'void';
  }
  return false;
}

export function isFechaEnRango(fechaISO: string, rango: RangoFechas): boolean {
  if (!fechaISO) return false;
  const clean = normalizeRango(rango.inicio, rango.fin);
  if (clean.inicio && fechaISO < clean.inicio) return false;
  if (clean.fin && fechaISO > clean.fin) return false;
  return true;
}

export function calcularVariacionPct(actual: number, anterior: number): VariacionInfo {
  if (!Number.isFinite(actual) || !Number.isFinite(anterior)) {
    return { tipo: 'na', label: 'N/A' };
  }
  if (anterior <= 0 && actual <= 0) {
    return { tipo: 'na', label: 'N/A' };
  }
  if (anterior <= 0 && actual > 0) {
    return { tipo: 'nuevo', label: 'Nuevo' };
  }
  const pct = ((actual - anterior) / anterior) * 100;
  if (!Number.isFinite(pct)) {
    return { tipo: 'na', label: 'N/A' };
  }
  const sign = pct > 0 ? '+' : '';
  return {
    tipo: 'pct',
    pct,
    label: `${sign}${pct.toFixed(1)}%`,
  };
}

interface ProveedorSelectProps {
  proveedores: Proveedor[];
  value: string; // 'todos' o proveedorId
  onChange: (value: string) => void;
}

export function ProveedorSelect({ proveedores, value, onChange }: ProveedorSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const seleccionados = useMemo(
    () => proveedores.find((p) => p.id === value),
    [proveedores, value]
  );

  const filtrados = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...proveedores].sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.nombre.toLowerCase().includes(q) ||
        p.rif.toLowerCase().includes(q)
    );
  }, [proveedores, query]);

  return (
    <div ref={containerRef} className="relative min-w-[200px] max-w-xs flex-1">
      <button
        type="button"
        onClick={() => {
          setQuery('');
          setOpen((v) => !v);
        }}
        className="v60-input w-full min-h-[38px] text-xs px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer font-medium"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
          {value === 'todos' ? 'Todos los proveedores' : seleccionados?.nombre || 'Proveedor'}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#3F6250] dark:text-[#D8C3B0] shrink-0 transition-transform ${
 open ? 'rotate-180' : ''
 }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 z-40 w-full min-w-[240px] bg-white border border-[#CBEAD4] rounded-2xl shadow-[0_18px_40px_-12px_rgba(15,41,30,0.18),0_4px_12px_-2px_rgba(15,41,30,0.08)] p-2 space-y-1.5 dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none"
        >
          {proveedores.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#3F6250] absolute left-2.5 top-1/2 -translate-y-1/2 dark:text-[#A78D80]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre o RIF..."
                className="v60-input w-full text-xs pl-8 pr-7 py-1.5"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#3F6250] hover:text-[#0F291E] dark:text-[#A78D80] dark:hover:text-[#F8F1E6]"
                  aria-label="Limpiar búsqueda de proveedor"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          <div className="max-h-56 overflow-y-auto space-y-0.5">
            <button
              type="button"
              role="option"
              aria-selected={value === 'todos'}
              onClick={() => {
                onChange('todos');
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
 value === 'todos'
 ? 'bg-[#E3F6EA] text-[#0E5A40] font-semibold dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
 : 'text-[#0F291E] hover:bg-[#E3F6EA] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B]'
 }`}
            >
              <span>Todos los proveedores</span>
              {value === 'todos' && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>

            {filtrados.length === 0 ? (
              <p className="px-2.5 py-3 text-[11px] text-[#3F6250] text-center dark:text-[#D8C3B0]">
                Sin coincidencias
              </p>
            ) : (
              filtrados.map((p) => {
                const active = value === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(p.id);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
 active
 ? 'bg-[#E3F6EA] text-[#0E5A40] font-semibold dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
 : 'text-[#0F291E] hover:bg-[#E3F6EA] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B]'
 }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{p.nombre}</span>
                      {p.rif && (
                        <span className="block text-[10px] font-mono-tabular text-[#3F6250] truncate dark:text-[#D8C3B0]">
                          {p.rif}
                        </span>
                      )}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function VariacionBadge({ info }: { info: VariacionInfo }) {
  if (info.tipo === 'na') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#CBEAD4] text-[11px] font-semibold bg-[#ECF9F0] text-[#3F6250] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0]">
        <Minus className="w-3 h-3" />
        <span>N/A</span>
      </span>
    );
  }
  if (info.tipo === 'nuevo') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#BAE6FD] text-[11px] font-semibold bg-[#F0F9FF] text-[#0369A1] dark:border-sky-700/60 dark:bg-sky-900/40 dark:text-sky-200">
        <span>Nuevo</span>
      </span>
    );
  }
  const pct = info.pct ?? 0;
  const subio = pct > 0;
  const igual = Math.abs(pct) < 0.05;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full border text-[11px] font-mono-tabular font-semibold ${
 igual
 ? 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26]'
 : subio
 ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#CE1408]/15 dark:text-[#FCA5A5] dark:border-[#CE1408]/45'
 : 'bg-[#DCFCE7] text-[#047857] border-[#86EFAC] dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-700/60'
 }`}
    >
      {igual ? (
        <Minus className="w-3 h-3" />
      ) : subio ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      <span>{info.label}</span>
    </span>
  );
}

interface ComprasComparativaPanelProps {
  comprasPeriodoA: Compra[];
  comprasPeriodoB: Compra[];
  rangoA: RangoFechas;
  rangoB: RangoFechas;
  proveedorSeleccionado: string; // 'todos' | id
  proveedorNombreLabel: string;
  tasaBcv: number;
}

interface ComparativaRow {
  key: string;
  label: string;
  subLabel?: string;
  totalA: number;
  totalB: number;
  countA: number;
  countB: number;
  diff: number;
  variacion: VariacionInfo;
}

export function ComprasComparativaPanel({
  comprasPeriodoA,
  comprasPeriodoB,
  rangoA,
  rangoB,
  proveedorSeleccionado,
  proveedorNombreLabel,
  tasaBcv,
}: ComprasComparativaPanelProps) {
  const esTodos = proveedorSeleccionado === 'todos';
  const [modoAgrupacion, setModoAgrupacion] = useState<'proveedor' | 'tiempo'>(
    esTodos ? 'proveedor' : 'tiempo'
  );
  const [vistaVisual, setVistaVisual] = useState<'ambas' | 'grafico' | 'tabla'>('ambas');

  // Si se elige un proveedor puntual, mostrar agrupación por tiempo automáticamente
  const agrupacionEfectiva = esTodos ? modoAgrupacion : 'tiempo';

  const statsA = useMemo(() => {
    const validas = comprasPeriodoA.filter((c) => !isCompraAnulada(c));
    const anuladas = comprasPeriodoA.length - validas.length;
    const totalUsd = validas.reduce((s, c) => s + c.totalUsd, 0);
    const cantidad = validas.length;
    const promedioUsd = cantidad > 0 ? totalUsd / cantidad : 0;
    return { validas, anuladas, totalUsd, cantidad, promedioUsd };
  }, [comprasPeriodoA]);

  const statsB = useMemo(() => {
    const validas = comprasPeriodoB.filter((c) => !isCompraAnulada(c));
    const anuladas = comprasPeriodoB.length - validas.length;
    const totalUsd = validas.reduce((s, c) => s + c.totalUsd, 0);
    const cantidad = validas.length;
    const promedioUsd = cantidad > 0 ? totalUsd / cantidad : 0;
    return { validas, anuladas, totalUsd, cantidad, promedioUsd };
  }, [comprasPeriodoB]);

  const varTotal = useMemo(
    () => calcularVariacionPct(statsA.totalUsd, statsB.totalUsd),
    [statsA.totalUsd, statsB.totalUsd]
  );
  const varCantidad = useMemo(
    () => calcularVariacionPct(statsA.cantidad, statsB.cantidad),
    [statsA.cantidad, statsB.cantidad]
  );
  const varPromedio = useMemo(
    () => calcularVariacionPct(statsA.promedioUsd, statsB.promedioUsd),
    [statsA.promedioUsd, statsB.promedioUsd]
  );

  const rows: ComparativaRow[] = useMemo(() => {
    if (agrupacionEfectiva === 'proveedor') {
      const map = new Map<
        string,
        { nombre: string; totalA: number; totalB: number; countA: number; countB: number }
      >();
      for (const c of statsA.validas) {
        const key = c.proveedorId || c.proveedorNombre;
        const cur = map.get(key) ?? {
          nombre: c.proveedorNombre,
          totalA: 0,
          totalB: 0,
          countA: 0,
          countB: 0,
        };
        cur.totalA += c.totalUsd;
        cur.countA += 1;
        map.set(key, cur);
      }
      for (const c of statsB.validas) {
        const key = c.proveedorId || c.proveedorNombre;
        const cur = map.get(key) ?? {
          nombre: c.proveedorNombre,
          totalA: 0,
          totalB: 0,
          countA: 0,
          countB: 0,
        };
        cur.totalB += c.totalUsd;
        cur.countB += 1;
        map.set(key, cur);
      }
      return Array.from(map.entries())
        .map(([key, v]) => ({
          key,
          label: v.nombre,
          totalA: v.totalA,
          totalB: v.totalB,
          countA: v.countA,
          countB: v.countB,
          diff: v.totalA - v.totalB,
          variacion: calcularVariacionPct(v.totalA, v.totalB),
        }))
        .sort((a, b) => Math.max(b.totalA, b.totalB) - Math.max(a.totalA, a.totalB));
    }

    // Agrupación temporal alineada por posición (Día 1 vs Día 1, o Semana 1 vs Semana 1)
    const cleanA = normalizeRango(rangoA.inicio, rangoA.fin);
    const cleanB = normalizeRango(rangoB.inicio, rangoB.fin);
    const diasA = cleanA.inicio && cleanA.fin ? diffDaysInclusive(cleanA.inicio, cleanA.fin) : 0;
    const diasB = cleanB.inicio && cleanB.fin ? diffDaysInclusive(cleanB.inicio, cleanB.fin) : 0;
    const maxDias = Math.max(diasA, diasB);
    const usarSemanas = maxDias > 14 || maxDias === 0;

    if (maxDias === 0) {
      return [];
    }

    const bucketSize = usarSemanas ? 7 : 1;
    const numBuckets = Math.min(20, Math.ceil(maxDias / bucketSize));

    const buckets: ComparativaRow[] = [];
    for (let i = 0; i < numBuckets; i++) {
      const startOffset = i * bucketSize;
      const endOffset = Math.min(startOffset + bucketSize - 1, maxDias - 1);

      const startA = cleanA.inicio ? addDaysLocal(cleanA.inicio, startOffset) : '';
      const endA = cleanA.inicio ? addDaysLocal(cleanA.inicio, Math.min(endOffset, Math.max(0, diasA - 1))) : '';
      const startB = cleanB.inicio ? addDaysLocal(cleanB.inicio, startOffset) : '';
      const endB = cleanB.inicio ? addDaysLocal(cleanB.inicio, Math.min(endOffset, Math.max(0, diasB - 1))) : '';

      const itemsA =
        startOffset < diasA
          ? statsA.validas.filter((c) => {
              const f = getCompraFechaLocalISO(c);
              return f >= startA && f <= endA;
            })
          : [];
      const itemsB =
        startOffset < diasB
          ? statsB.validas.filter((c) => {
              const f = getCompraFechaLocalISO(c);
              return f >= startB && f <= endB;
            })
          : [];

      const totalA = itemsA.reduce((s, c) => s + c.totalUsd, 0);
      const totalB = itemsB.reduce((s, c) => s + c.totalUsd, 0);

      const label = usarSemanas
        ? `Sem. ${i + 1}`
        : startOffset < diasA
          ? formatDiaCortoLocal(startA)
          : formatDiaCortoLocal(startB);
      const subLabel = usarSemanas
        ? `${startOffset < diasA ? `${formatDiaCortoLocal(startA)}–${formatDiaCortoLocal(endA)}` : '—'} vs ${
            startOffset < diasB ? `${formatDiaCortoLocal(startB)}–${formatDiaCortoLocal(endB)}` : '—'
          }`
        : `${startOffset < diasA ? formatDiaCortoLocal(startA) : '—'} vs ${
            startOffset < diasB ? formatDiaCortoLocal(startB) : '—'
          }`;

      buckets.push({
        key: `b-${i}`,
        label,
        subLabel,
        totalA,
        totalB,
        countA: itemsA.length,
        countB: itemsB.length,
        diff: totalA - totalB,
        variacion: calcularVariacionPct(totalA, totalB),
      });
    }

    return buckets;
  }, [agrupacionEfectiva, statsA.validas, statsB.validas, rangoA, rangoB]);

  const maxBarValue = useMemo(() => {
    const vals = rows.flatMap((r) => [r.totalA, r.totalB]);
    return Math.max(...vals, 1);
  }, [rows]);

  const diffTotalUsd = statsA.totalUsd - statsB.totalUsd;
  const hayAnuladas = statsA.anuladas > 0 || statsB.anuladas > 0;

  return (
    <div className="v60-glass p-5 sm:p-6 space-y-5">
      {/* Cabecera de comparativa */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#CBEAD4] pb-4 dark:border-[#432D26]">
        <div className="text-left">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
            Comparativa de Periodos · {esTodos ? 'Todos los proveedores' : proveedorNombreLabel}
          </h2>
          <p className="text-xs text-[#3F6250] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 dark:text-[#D8C3B0]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0E5A40] shrink-0 dark:bg-[#CE5A11]" />
              <span>
                <strong className="text-[#0F291E] dark:text-[#F8F1E6]">A:</strong> {formatRangoCorto(rangoA)}
              </span>
            </span>
            <span className="opacity-50">vs</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E8542A] shrink-0 dark:bg-[#E5BE73]" />
              <span>
                <strong className="text-[#0F291E] dark:text-[#F8F1E6]">B:</strong> {formatRangoCorto(rangoB)}
              </span>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {esTodos && (
            <div className="inline-flex items-center p-1 rounded-xl bg-[#ECF9F0] border border-[#CBEAD4] dark:bg-[#2E1F1B] dark:border-[#432D26]">
              <button
                type="button"
                onClick={() => setModoAgrupacion('proveedor')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
 agrupacionEfectiva === 'proveedor'
 ? 'bg-white text-[#0E5A40] shadow-[0_1px_3px_rgba(15,41,30,0.12)] dark:bg-[#221714] dark:text-[#E5BE73] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
              >
                Por proveedor
              </button>
              <button
                type="button"
                onClick={() => setModoAgrupacion('tiempo')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
 agrupacionEfectiva === 'tiempo'
 ? 'bg-white text-[#0E5A40] shadow-[0_1px_3px_rgba(15,41,30,0.12)] dark:bg-[#221714] dark:text-[#E5BE73] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
              >
                Por día / sem.
              </button>
            </div>
          )}

          <div className="inline-flex items-center p-1 rounded-xl bg-[#ECF9F0] border border-[#CBEAD4] dark:bg-[#2E1F1B] dark:border-[#432D26]">
            <button
              type="button"
              onClick={() => setVistaVisual('ambas')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
 vistaVisual === 'ambas'
 ? 'bg-white text-[#0E5A40] shadow-[0_1px_3px_rgba(15,41,30,0.12)] dark:bg-[#221714] dark:text-[#E5BE73] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
              title="Mostrar gráfico y tabla"
            >
              Ambos
            </button>
            <button
              type="button"
              onClick={() => setVistaVisual('grafico')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all inline-flex items-center gap-1 cursor-pointer ${
 vistaVisual === 'grafico'
 ? 'bg-white text-[#0E5A40] shadow-[0_1px_3px_rgba(15,41,30,0.12)] dark:bg-[#221714] dark:text-[#E5BE73] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
              title="Solo gráfico"
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setVistaVisual('tabla')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all inline-flex items-center gap-1 cursor-pointer ${
 vistaVisual === 'tabla'
 ? 'bg-white text-[#0E5A40] shadow-[0_1px_3px_rgba(15,41,30,0.12)] dark:bg-[#221714] dark:text-[#E5BE73] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
              title="Solo tabla"
            >
              <Table2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Resumen comparativo A vs B */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-[#CBEAD4] rounded-2xl p-4 space-y-1.5 shadow-[0_2px_8px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
              Total Compras (A vs B)
            </span>
            <VariacionBadge info={varTotal} />
          </div>
          <p className="font-mono-tabular text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
            {formatUsd(statsA.totalUsd)}
          </p>
          <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
            B: {formatUsd(statsB.totalUsd)} · Dif:{' '}
            <strong
              className={
                diffTotalUsd > 0
                  ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                  : diffTotalUsd < 0
                    ? 'text-[#047857] dark:text-emerald-400'
                    : 'text-[#0F291E] dark:text-[#F8F1E6]'
              }
            >
              {diffTotalUsd > 0 ? '+' : ''}
              {formatUsd(diffTotalUsd)}
            </strong>
          </p>
          <p className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#A78D80]">
            {formatBs(usdToBs(statsA.totalUsd, tasaBcv))} (Periodo A)
          </p>
        </div>

        <div className="bg-white border border-[#CBEAD4] rounded-2xl p-4 space-y-1.5 shadow-[0_2px_8px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
              Facturas Registradas
            </span>
            <VariacionBadge info={varCantidad} />
          </div>
          <p className="font-mono-tabular text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
            {statsA.cantidad}
          </p>
          <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
            Periodo B: {statsB.cantidad} factura{statsB.cantidad === 1 ? '' : 's'}
          </p>
          <p className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
            {statsB.cantidad === 0
              ? 'Sin compras en Periodo B (variación no aplicable)'
              : `Diferencia: ${statsA.cantidad - statsB.cantidad > 0 ? '+' : ''}${statsA.cantidad - statsB.cantidad}`}
          </p>
        </div>

        <div className="bg-white border border-[#CBEAD4] rounded-2xl p-4 space-y-1.5 shadow-[0_2px_8px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
              Compra Promedio
            </span>
            <VariacionBadge info={varPromedio} />
          </div>
          <p className="font-mono-tabular text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
            {formatUsd(statsA.promedioUsd)}
          </p>
          <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
            Periodo B: {formatUsd(statsB.promedioUsd)}
          </p>
          <p className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
            Los registros de Periodo B no se mezclan con la lista de Periodo A
          </p>
        </div>
      </div>

      {hayAnuladas && (
        <p className="text-xs font-medium text-[#92400E] bg-[#FEF9E7] border border-[#FCD34D] rounded-2xl px-3.5 py-2.5 dark:text-[#E5BE73] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
          Nota: Se excluyeron{' '}
          <strong className="font-mono-tabular">{statsA.anuladas}</strong> compra(s) anulada(s) en Periodo A y{' '}
          <strong className="font-mono-tabular">{statsB.anuladas}</strong> en Periodo B de los totales comparativos.
        </p>
      )}

      {rows.length === 0 || (statsA.cantidad === 0 && statsB.cantidad === 0) ? (
        <p className="py-6 text-center text-xs text-[#3F6250] dark:text-[#D8C3B0]">
          No hay compras válidas en Periodo A ni en Periodo B para el filtro seleccionado.
        </p>
      ) : (
        <div className="space-y-5">
          {/* Gráfico de barras comparativo */}
          {(vistaVisual === 'ambas' || vistaVisual === 'grafico') && (
            <div className="overflow-x-auto pb-1">
              <div
                className="flex items-end gap-3 sm:gap-4 h-44 border-b border-[#CBEAD4] pb-2 min-w-full dark:border-[#432D26]"
                style={{ minWidth: rows.length > 8 ? `${rows.length * 64}px` : undefined }}
              >
                {rows.map((r) => {
                  const pctA = r.totalA > 0 ? Math.max(6, Math.round((r.totalA / maxBarValue) * 100)) : 2;
                  const pctB = r.totalB > 0 ? Math.max(6, Math.round((r.totalB / maxBarValue) * 100)) : 2;
                  return (
                    <div
                      key={r.key}
                      className="flex-1 min-w-[44px] h-full flex flex-col justify-end items-center gap-1"
                    >
                      <div className="w-full h-full flex items-end justify-center gap-1.5">
                        <div
                          style={{ height: `${pctA}%` }}
                          className={`w-3.5 sm:w-5 rounded-t-lg transition-all ${
 r.totalA > 0
 ? 'bg-gradient-to-t from-[#0A422F] to-[#16825C] dark:from-[#B24B0C] dark:to-[#CE5A11]'
 : 'bg-[#D7EFE0] dark:bg-[#2E1F1B]'
 }`}
                          title={`${r.label} — Periodo A: ${formatUsd(r.totalA)} (${r.countA} fact.)`}
                        />
                        <div
                          style={{ height: `${pctB}%` }}
                          className={`w-3.5 sm:w-5 rounded-t-lg transition-all ${
                            r.totalB > 0
                              ? 'bg-[#E8542A] dark:bg-[#E5BE73]'
                              : 'bg-[#D7EFE0] dark:bg-[#2E1F1B]'
                          }`}
                          title={`${r.label} — Periodo B: ${formatUsd(r.totalB)} (${r.countB} fact.)`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                className="flex gap-3 sm:gap-4 pt-2 min-w-full"
                style={{ minWidth: rows.length > 8 ? `${rows.length * 64}px` : undefined }}
              >
                {rows.map((r) => (
                  <div key={`${r.key}-lbl`} className="flex-1 min-w-[44px] text-center">
                    <span className="block text-[11px] font-semibold text-[#0F291E] truncate dark:text-[#F8F1E6]">
                      {r.label}
                    </span>
                    <span className="block font-mono-tabular text-[10px] text-[#3F6250] truncate dark:text-[#D8C3B0]">
                      {formatUsdCompact(r.totalA)} / {formatUsdCompact(r.totalB)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tabla comparativa (alta opacidad para lectura instantánea) */}
          {(vistaVisual === 'ambas' || vistaVisual === 'tabla') && (
            <div className="overflow-x-auto border border-[#CBEAD4] rounded-2xl bg-white dark:border-[#432D26] dark:bg-[#221714]">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-[#ECF9F0] text-[#0F291E] text-xs font-semibold border-b border-[#CBEAD4] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:border-[#432D26]">
                    <th className="py-3 px-4">
                      {agrupacionEfectiva === 'proveedor' ? 'Proveedor' : 'Intervalo'}
                    </th>
                    <th className="py-3 px-4 text-right">Periodo A</th>
                    <th className="py-3 px-4 text-right">Periodo B</th>
                    <th className="py-3 px-4 text-right">Diferencia</th>
                    <th className="py-3 px-4 text-right">Variación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                  {rows.map((r) => (
                    <tr key={`row-${r.key}`} className="bg-white hover:bg-[#ECF9F0] transition-colors dark:bg-[#221714] dark:hover:bg-[#2E1F1B]">
                      <td className="py-3 px-4">
                        <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          {r.label}
                        </span>
                        {r.subLabel && (
                          <span className="block font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                            {r.subLabel}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                        <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          {formatUsd(r.totalA)}
                        </span>
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                          {r.countA} fact.
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                        <span className="text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatUsd(r.totalB)}
                        </span>
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                          {r.countB} fact.
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-tabular font-semibold whitespace-nowrap ${
 r.diff > 0
 ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
 : r.diff < 0
 ? 'text-[#047857] dark:text-emerald-400'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
 }`}
                      >
                        {r.diff > 0 ? '+' : ''}
                        {formatUsd(r.diff)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <VariacionBadge info={r.variacion} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
