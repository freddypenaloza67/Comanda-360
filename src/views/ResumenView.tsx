import { useMemo, useState } from 'react';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import { OperationalHeader } from '../components/OperationalHeader';
import { useAuth } from '../store/authStore';
import { useRestaurantStore } from '../store/restaurantStore';
import { MetodoPago } from '../types/restaurant';
import {
  formatBs,
  formatFechaCorta,
  formatUsd,
  formatUsdCompact,
  getFechaHoyISO,
  getNombreMesa,
  getValorUsdSeguro,
  METODO_PAGO_LABELS,
} from '../utils/formatters';

interface ResumenViewProps {
  onNavigate: (path: string) => void;
}

export function ResumenView({ onNavigate }: ResumenViewProps) {
  const { state, restablecerDemo, reiniciarSistemaDesdeCero } = useRestaurantStore();
  const { downloadBackup } = useAuth();
  const [confirmandoReset, setConfirmandoReset] = useState<'cero' | 'demo' | null>(null);
  const [descargandoBackup, setDescargandoBackup] = useState(false);

  const hoyCerradoEnHistorial = useMemo(
    () => state.cierres.some((c) => c.fechaISO === state.fechaJornadaISO),
    [state.cierres, state.fechaJornadaISO]
  );

  const tasaBcv = state.cotizacionBcv?.tasaBsPorUsd || 1;

  // Datos vivos de hoy (si aún no se han cerrado en el historial)
  const ventasHoyLive = useMemo(() => {
    const pagados = state.pedidos.filter((p) => p.estado === 'pagado');
    const totalBs = pagados.reduce((s, p) => s + p.totalBs, 0);
    const totalUsd = pagados.reduce(
      (s, p) => s + getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv),
      0
    );
    const cantidad = pagados.length;
    const ticketPromBs = cantidad > 0 ? totalBs / cantidad : 0;
    const ticketPromUsd = cantidad > 0 ? totalUsd / cantidad : 0;

    const desgloseBs: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };
    const desgloseUsd: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };
    const platos = new Map<
      string,
      { nombre: string; cantidad: number; totalUsd: number; totalBs: number }
    >();
    const mesas: Record<number, number> = {};

    for (const p of pagados) {
      const m = p.metodoPago ?? 'pago_movil';
      const tasaP = p.tasaBcvAplicada ?? tasaBcv;
      const pUsd = getValorUsdSeguro(p.totalUsd, p.totalBs, tasaP);
      desgloseBs[m] = (desgloseBs[m] ?? 0) + p.totalBs;
      desgloseUsd[m] = (desgloseUsd[m] ?? 0) + pUsd;
      mesas[p.mesaNumero] = (mesas[p.mesaNumero] ?? 0) + 1;
      for (const it of p.items) {
        const cur = platos.get(it.menuItemId);
        const subBs = it.precioUnitarioBs * it.cantidad;
        const subUsd =
          getValorUsdSeguro(it.precioUnitarioUsd, it.precioUnitarioBs, tasaP) * it.cantidad;
        if (cur) {
          cur.cantidad += it.cantidad;
          cur.totalBs += subBs;
          cur.totalUsd += subUsd;
        } else {
          platos.set(it.menuItemId, {
            nombre: it.nombre,
            cantidad: it.cantidad,
            totalUsd: subUsd,
            totalBs: subBs,
          });
        }
      }
    }

    return {
      totalBs,
      totalUsd,
      cantidad,
      ticketPromBs,
      ticketPromUsd,
      desgloseBs,
      desgloseUsd,
      platos,
      mesas,
    };
  }, [state.pedidos, tasaBcv]);

  // Serie de los últimos 7 días para el gráfico
  const serie7Dias = useMemo(() => {
    const dias: {
      fechaISO: string;
      etiqueta: string;
      totalUsd: number;
      totalBs: number;
      pedidos: number;
      esHoy: boolean;
    }[] = [];

    for (let offset = -6; offset <= 0; offset++) {
      const iso = getFechaHoyISO(offset);
      const cierre = state.cierres.find((c) => c.fechaISO === iso);
      const esHoy = offset === 0;

      if (cierre) {
        dias.push({
          fechaISO: iso,
          etiqueta: formatFechaCorta(iso),
          totalUsd: getValorUsdSeguro(
            cierre.totalVentasUsd,
            cierre.totalVentasBs,
            cierre.tasaBcvCierre ?? tasaBcv
          ),
          totalBs: cierre.totalVentasBs,
          pedidos: cierre.cantidadPedidos,
          esHoy,
        });
      } else if (esHoy) {
        dias.push({
          fechaISO: iso,
          etiqueta: 'Hoy (vivo)',
          totalUsd: ventasHoyLive.totalUsd,
          totalBs: ventasHoyLive.totalBs,
          pedidos: ventasHoyLive.cantidad,
          esHoy: true,
        });
      } else {
        dias.push({
          fechaISO: iso,
          etiqueta: formatFechaCorta(iso),
          totalUsd: 0,
          totalBs: 0,
          pedidos: 0,
          esHoy: false,
        });
      }
    }

    return dias;
  }, [state.cierres, ventasHoyLive, tasaBcv]);

  const total7DiasUsd = useMemo(
    () => serie7Dias.reduce((s, d) => s + d.totalUsd, 0),
    [serie7Dias]
  );

  const total7DiasBs = useMemo(
    () => serie7Dias.reduce((s, d) => s + d.totalBs, 0),
    [serie7Dias]
  );

  const maxVentaGraficoUsd = useMemo(
    () => Math.max(...serie7Dias.map((d) => d.totalUsd), 50),
    [serie7Dias]
  );

  // Agregados: platos más vendidos, mesas con más rotación y métodos de pago
  const agregados = useMemo(() => {
    const platosMap = new Map<
      string,
      { nombre: string; cantidad: number; totalUsd: number; totalBs: number }
    >();
    const mesasMap: Record<number, number> = {};
    const metodosMapUsd: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };
    const metodosMapBs: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };

    for (const cierre of state.cierres) {
      const tasaC = cierre.tasaBcvCierre ?? tasaBcv;
      for (const m of ['pago_movil', 'tarjeta', 'biopago', 'efectivo'] as MetodoPago[]) {
        const bsVal = cierre.desgloseMetodos[m] ?? 0;
        const usdVal = getValorUsdSeguro(cierre.desgloseMetodosUsd?.[m], bsVal, tasaC);
        metodosMapBs[m] += bsVal;
        metodosMapUsd[m] += usdVal;
      }

      for (const [mesaStr, count] of Object.entries(cierre.mesasAtendidas)) {
        const num = Number(mesaStr);
        mesasMap[num] = (mesasMap[num] ?? 0) + count;
      }

      for (const pl of cierre.platosVendidos) {
        const cur = platosMap.get(pl.menuItemId);
        const plUsd = getValorUsdSeguro(pl.totalUsd, pl.totalBs, tasaC);
        if (cur) {
          cur.cantidad += pl.cantidad;
          cur.totalBs += pl.totalBs;
          cur.totalUsd += plUsd;
        } else {
          platosMap.set(pl.menuItemId, {
            nombre: pl.nombre,
            cantidad: pl.cantidad,
            totalUsd: plUsd,
            totalBs: pl.totalBs,
          });
        }
      }
    }

    // Sumar ventas vivas de hoy si hoy aún no está en cierres
    if (!hoyCerradoEnHistorial) {
      for (const m of ['pago_movil', 'tarjeta', 'biopago', 'efectivo'] as MetodoPago[]) {
        metodosMapBs[m] += ventasHoyLive.desgloseBs[m];
        metodosMapUsd[m] += ventasHoyLive.desgloseUsd[m];
      }

      for (const [mesaStr, count] of Object.entries(ventasHoyLive.mesas)) {
        const num = Number(mesaStr);
        mesasMap[num] = (mesasMap[num] ?? 0) + count;
      }

      for (const [id, pl] of ventasHoyLive.platos.entries()) {
        const cur = platosMap.get(id);
        if (cur) {
          cur.cantidad += pl.cantidad;
          cur.totalBs += pl.totalBs;
          cur.totalUsd += pl.totalUsd;
        } else {
          platosMap.set(id, { ...pl });
        }
      }
    }

    const topPlatos = Array.from(platosMap.values())
      .sort((a, b) => b.cantidad - a.cantidad)
      .slice(0, 6);

    const topMesas = Object.entries(mesasMap)
      .map(([numero, ordenes]) => ({ numero: Number(numero), ordenes }))
      .sort((a, b) => b.ordenes - a.ordenes)
      .slice(0, 5);

    const totalMetodosUsd =
      metodosMapUsd.pago_movil +
        metodosMapUsd.tarjeta +
        metodosMapUsd.biopago +
        metodosMapUsd.efectivo || 1;

    return {
      topPlatos,
      topMesas,
      metodosMapUsd,
      metodosMapBs,
      totalMetodosUsd,
    };
  }, [state.cierres, hoyCerradoEnHistorial, ventasHoyLive, tasaBcv]);

  const cierresOrdenados = useMemo(
    () => [...state.cierres].sort((a, b) => b.cerradoEn - a.cerradoEn),
    [state.cierres]
  );

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917] pb-16">
      <OperationalHeader
        activePath="/resumen"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1C1917]">
              Resumen del Dueño
            </h1>
            <p className="text-sm text-[#57534E] mt-1">
              Rendimiento de hoy, últimos 7 días, platos líderes e historial de cierres
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={descargandoBackup}
              onClick={async () => {
                setDescargandoBackup(true);
                await downloadBackup();
                setDescargandoBackup(false);
              }}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#1C1917] rounded-xl hover:bg-[#44403C] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{descargandoBackup ? 'Generando .db...' : 'Respaldo (.db)'}</span>
            </button>

            {confirmandoReset === null ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmandoReset('cero')}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Reiniciar desde cero</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoReset('demo')}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#57534E] bg-white border border-[#E4E0D8] rounded-xl hover:text-[#1C1917] inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer demo</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2 bg-white border border-[#E4E0D8] rounded-xl px-3 py-1.5">
                <span className="text-xs text-[#57534E]">
                  {confirmandoReset === 'cero'
                    ? '¿Borrar pedidos e historial desde cero?'
                    : '¿Restaurar ejemplo inicial?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmandoReset === 'cero') {
                      reiniciarSistemaDesdeCero(false);
                    } else {
                      restablecerDemo();
                    }
                    setConfirmandoReset(null);
                  }}
                  className="text-xs font-semibold text-[#DC2626] px-2 py-1"
                >
                  Sí, confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoReset(null)}
                  className="text-xs text-[#57534E] px-2 py-1"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* KPIs principales */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Ventas de hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917] mt-1">
              {formatUsd(ventasHoyLive.totalUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#57534E] mt-0.5">
              {formatBs(ventasHoyLive.totalBs)} · {ventasHoyLive.cantidad}{' '}
              {ventasHoyLive.cantidad === 1 ? 'pedido' : 'pedidos'}
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Acumulado últimos 7 días</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917] mt-1">
              {formatUsd(total7DiasUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#57534E] mt-0.5">
              {formatBs(total7DiasBs)} · {state.cierres.length} cierres + hoy
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Ticket promedio hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917] mt-1">
              {formatUsd(ventasHoyLive.ticketPromUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#57534E] mt-0.5">
              {formatBs(ventasHoyLive.ticketPromBs)} por mesa
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Estado de jornada</span>
            <p className="text-xl font-bold text-[#1C1917] mt-1">
              {state.jornadaCerrada ? 'Día cerrado' : 'Operación activa'}
            </p>
            <p className="text-xs text-[#57534E] mt-1">{state.fechaJornadaISO}</p>
          </div>
        </section>

        {/* Gráfico de ventas últimos 7 días + Métodos de pago */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[#E4E0D8] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#1C1917]">
                  Ventas de los Últimos 7 Días
                </h2>
                <p className="text-xs text-[#78716C]">
                  Comparativa diaria en dólares con equivalente en bolívares
                </p>
              </div>
              <span className="text-xs text-[#78716C]">
                Máximo del período:{' '}
                <strong className="font-mono-tabular text-[#1C1917]">
                  {formatUsdCompact(maxVentaGraficoUsd)}
                </strong>
              </span>
            </div>

            {/* Gráfico de barras SVG limpio y responsivo */}
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-56 border-b border-[#E4E0D8] pb-2">
                {serie7Dias.map((d) => {
                  const alturaPct = Math.max(
                    d.totalUsd > 0 ? 8 : 2,
                    Math.round((d.totalUsd / maxVentaGraficoUsd) * 100)
                  );
                  return (
                    <div
                      key={d.fechaISO}
                      className="h-full flex flex-col items-center justify-end gap-1.5 group"
                    >
                      <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-[#44403C] text-center truncate max-w-full">
                        {d.totalUsd > 0 ? formatUsdCompact(d.totalUsd) : '—'}
                      </span>
                      <div
                        style={{ height: `${alturaPct}%` }}
                        className={`w-full max-w-[48px] rounded-t-lg transition-all duration-200 ${
                          d.esHoy
                            ? 'bg-[#B45309]'
                            : d.totalUsd > 0
                              ? 'bg-[#1C1917]'
                              : 'bg-[#E7E5E4]'
                        }`}
                        title={`${d.etiqueta}: ${formatUsd(d.totalUsd)} (${formatBs(d.totalBs)} · ${d.pedidos} pedidos)`}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-7 gap-2 sm:gap-4 pt-2.5">
                {serie7Dias.map((d) => (
                  <div key={`${d.fechaISO}-lbl`} className="text-center">
                    <span
                      className={`block text-[11px] font-medium truncate ${
                        d.esHoy ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
                      }`}
                    >
                      {d.etiqueta}
                    </span>
                    <span className="block font-mono-tabular text-[10px] text-[#78716C]">
                      {d.pedidos} ped.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Desglose por métodos de pago */}
          <div className="lg:col-span-4 bg-white border border-[#E4E0D8] rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#1C1917]">Métodos de Pago</h2>
              <p className="text-xs text-[#78716C]">
                Distribución acumulada del período
              </p>
            </div>

            <div className="space-y-4">
              {(['pago_movil', 'tarjeta', 'biopago', 'efectivo'] as MetodoPago[]).map((m) => {
                const montoUsd = agregados.metodosMapUsd[m];
                const montoBs = agregados.metodosMapBs[m];
                const pct = Math.round((montoUsd / agregados.totalMetodosUsd) * 100);
                return (
                  <div key={m} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1C1917]">
                        {METODO_PAGO_LABELS[m]}
                      </span>
                      <span className="font-mono-tabular text-[#57534E]">{pct}%</span>
                    </div>
                    <div className="h-2.5 bg-[#F3F1EC] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          m === 'pago_movil'
                            ? 'bg-[#B45309]'
                            : m === 'tarjeta'
                              ? 'bg-[#1C1917]'
                              : m === 'biopago'
                                ? 'bg-[#78716C]'
                                : 'bg-[#15803D]'
                        }`}
                      />
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[#1C1917]">
                      {formatUsd(montoUsd)}{' '}
                      <span className="font-normal text-[#78716C]">· {formatBs(montoBs)}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platos más vendidos y Mesas con más rotación */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#E4E0D8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#EFECE6] pb-3">
              <h2 className="text-lg font-bold text-[#1C1917]">Platos Más Vendidos</h2>
              <p className="text-xs text-[#78716C]">
                Ranking por unidades despachadas e ingreso en dólares y bolívares
              </p>
            </div>

            {agregados.topPlatos.length === 0 ? (
              <p className="py-6 text-sm text-[#78716C] text-center">
                Aún no hay ventas registradas.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#78716C] border-b border-[#EFECE6]">
                      <th className="pb-2.5 font-medium">Plato</th>
                      <th className="pb-2.5 font-medium text-right">Unidades</th>
                      <th className="pb-2.5 font-medium text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F1EC]">
                    {agregados.topPlatos.map((pl, idx) => (
                      <tr key={pl.nombre}>
                        <td className="py-3 pr-4">
                          <span className="font-mono-tabular text-xs text-[#78716C] mr-2">
                            0{idx + 1}.
                          </span>
                          <span className="font-medium text-[#1C1917]">{pl.nombre}</span>
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#1C1917]">
                          {pl.cantidad}
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#1C1917]">
                          <span className="block">{formatUsd(pl.totalUsd)}</span>
                          <span className="block text-[11px] font-normal text-[#78716C]">
                            {formatBs(pl.totalBs)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E4E0D8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#EFECE6] pb-3">
              <h2 className="text-lg font-bold text-[#1C1917]">Mesas con Más Rotación</h2>
              <p className="text-xs text-[#78716C]">
                Órdenes completadas por número de mesa
              </p>
            </div>

            {agregados.topMesas.length === 0 ? (
              <p className="py-6 text-sm text-[#78716C] text-center">
                Aún no hay rotación registrada.
              </p>
            ) : (
              <div className="space-y-3">
                {agregados.topMesas.map((m) => {
                  const maxOrd = agregados.topMesas[0]?.ordenes || 1;
                  const pct = Math.round((m.ordenes / maxOrd) * 100);
                  const zona =
                    state.mesas.find((tb) => tb.numero === m.numero)?.zona ?? 'Salón';
                  return (
                    <div key={m.numero} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1C1917]">
                          {getNombreMesa(m.numero, state.mesas)} ·{' '}
                          <span className="font-normal text-[#78716C]">{zona}</span>
                        </span>
                        <span className="font-mono-tabular font-bold text-[#1C1917]">
                          {m.ordenes} órdenes
                        </span>
                      </div>
                      <div className="h-2 bg-[#F3F1EC] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full bg-[#B45309] rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Historial de días cerrados */}
        <section className="bg-white border border-[#E4E0D8] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-[#EFECE6] pb-3">
            <h2 className="text-lg font-bold text-[#1C1917]">Historial de Días Cerrados</h2>
            <p className="text-xs text-[#78716C]">
              Jornadas archivadas desde caja con sus totales e ingresos por método
            </p>
          </div>

          {cierresOrdenados.length === 0 ? (
            <p className="py-6 text-sm text-[#78716C] text-center">
              Todavía no hay cierres guardados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#78716C] border-b border-[#EFECE6]">
                    <th className="pb-2.5 font-medium">Fecha</th>
                    <th className="pb-2.5 font-medium text-right">Pedidos</th>
                    <th className="pb-2.5 font-medium text-right">Ticket Prom.</th>
                    <th className="pb-2.5 font-medium text-right">Pago Móvil</th>
                    <th className="pb-2.5 font-medium text-right">Tarjeta</th>
                    <th className="pb-2.5 font-medium text-right">Biopago</th>
                    <th className="pb-2.5 font-medium text-right">Efectivo</th>
                    <th className="pb-2.5 font-medium text-right">Total Ventas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F1EC]">
                  {cierresOrdenados.map((c) => (
                    <tr key={c.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4">
                        <span className="font-semibold text-[#1C1917] capitalize">
                          {c.fechaEtiqueta}
                        </span>
                        <span className="block font-mono-tabular text-[11px] text-[#78716C]">
                          {c.fechaISO}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular">{c.cantidadPedidos}</td>
                      <td className="py-3 text-right font-mono-tabular">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.ticketPromedioUsd,
                              c.ticketPromedioBs,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#78716C]">
                          {formatBs(c.ticketPromedioBs)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.desgloseMetodosUsd?.pago_movil,
                              c.desgloseMetodos.pago_movil ?? 0,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#78716C]">
                          {formatBs(c.desgloseMetodos.pago_movil ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.desgloseMetodosUsd?.tarjeta,
                              c.desgloseMetodos.tarjeta ?? 0,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#78716C]">
                          {formatBs(c.desgloseMetodos.tarjeta ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.desgloseMetodosUsd?.biopago,
                              c.desgloseMetodos.biopago ?? 0,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#78716C]">
                          {formatBs(c.desgloseMetodos.biopago ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.desgloseMetodosUsd?.efectivo,
                              c.desgloseMetodos.efectivo ?? 0,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#78716C]">
                          {formatBs(c.desgloseMetodos.efectivo ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-bold text-[#1C1917]">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.totalVentasUsd,
                              c.totalVentasBs,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] font-normal text-[#78716C]">
                          {formatBs(c.totalVentasBs)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
