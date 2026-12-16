import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { OperationalHeader } from '../components/OperationalHeader';
import { useRestaurantStore } from '../store/restaurantStore';
import { MetodoPago } from '../types/restaurant';
import {
  formatBs,
  formatBsCompact,
  formatFechaCorta,
  getFechaHoyISO,
  METODO_PAGO_LABELS,
} from '../utils/formatters';

interface ResumenViewProps {
  onNavigate: (path: string) => void;
}

export function ResumenView({ onNavigate }: ResumenViewProps) {
  const { state, restablecerDemo } = useRestaurantStore();
  const [confirmandoReset, setConfirmandoReset] = useState(false);

  const hoyCerradoEnHistorial = useMemo(
    () => state.cierres.some((c) => c.fechaISO === state.fechaJornadaISO),
    [state.cierres, state.fechaJornadaISO]
  );

  // Datos vivos de hoy (si aún no se han cerrado en el historial)
  const ventasHoyLive = useMemo(() => {
    const pagados = state.pedidos.filter((p) => p.estado === 'pagado');
    const totalBs = pagados.reduce((s, p) => s + p.totalBs, 0);
    const cantidad = pagados.length;
    const ticketProm = cantidad > 0 ? totalBs / cantidad : 0;

    const desglose: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
    };
    const platos = new Map<string, { nombre: string; cantidad: number; totalBs: number }>();
    const mesas: Record<number, number> = {};

    for (const p of pagados) {
      const m = p.metodoPago ?? 'pago_movil';
      desglose[m] += p.totalBs;
      mesas[p.mesaNumero] = (mesas[p.mesaNumero] ?? 0) + 1;
      for (const it of p.items) {
        const cur = platos.get(it.menuItemId);
        const sub = it.precioUnitarioBs * it.cantidad;
        if (cur) {
          cur.cantidad += it.cantidad;
          cur.totalBs += sub;
        } else {
          platos.set(it.menuItemId, { nombre: it.nombre, cantidad: it.cantidad, totalBs: sub });
        }
      }
    }

    return {
      totalBs,
      cantidad,
      ticketProm,
      desglose,
      platos,
      mesas,
    };
  }, [state.pedidos]);

  // Serie de los últimos 7 días para el gráfico
  const serie7Dias = useMemo(() => {
    const dias: {
      fechaISO: string;
      etiqueta: string;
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
          totalBs: cierre.totalVentasBs,
          pedidos: cierre.cantidadPedidos,
          esHoy,
        });
      } else if (esHoy) {
        dias.push({
          fechaISO: iso,
          etiqueta: 'Hoy (vivo)',
          totalBs: ventasHoyLive.totalBs,
          pedidos: ventasHoyLive.cantidad,
          esHoy: true,
        });
      } else {
        dias.push({
          fechaISO: iso,
          etiqueta: formatFechaCorta(iso),
          totalBs: 0,
          pedidos: 0,
          esHoy: false,
        });
      }
    }

    return dias;
  }, [state.cierres, ventasHoyLive]);

  const total7Dias = useMemo(
    () => serie7Dias.reduce((s, d) => s + d.totalBs, 0),
    [serie7Dias]
  );

  const maxVentaGrafico = useMemo(
    () => Math.max(...serie7Dias.map((d) => d.totalBs), 1000),
    [serie7Dias]
  );

  // Agregados: platos más vendidos, mesas con más rotación y métodos de pago
  const agregados = useMemo(() => {
    const platosMap = new Map<string, { nombre: string; cantidad: number; totalBs: number }>();
    const mesasMap: Record<number, number> = {};
    const metodosMap: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
    };

    for (const cierre of state.cierres) {
      metodosMap.pago_movil += cierre.desgloseMetodos.pago_movil;
      metodosMap.tarjeta += cierre.desgloseMetodos.tarjeta;
      metodosMap.biopago += cierre.desgloseMetodos.biopago;

      for (const [mesaStr, count] of Object.entries(cierre.mesasAtendidas)) {
        const num = Number(mesaStr);
        mesasMap[num] = (mesasMap[num] ?? 0) + count;
      }

      for (const pl of cierre.platosVendidos) {
        const cur = platosMap.get(pl.menuItemId);
        if (cur) {
          cur.cantidad += pl.cantidad;
          cur.totalBs += pl.totalBs;
        } else {
          platosMap.set(pl.menuItemId, {
            nombre: pl.nombre,
            cantidad: pl.cantidad,
            totalBs: pl.totalBs,
          });
        }
      }
    }

    // Sumar ventas vivas de hoy si hoy aún no está en cierres
    if (!hoyCerradoEnHistorial) {
      metodosMap.pago_movil += ventasHoyLive.desglose.pago_movil;
      metodosMap.tarjeta += ventasHoyLive.desglose.tarjeta;
      metodosMap.biopago += ventasHoyLive.desglose.biopago;

      for (const [mesaStr, count] of Object.entries(ventasHoyLive.mesas)) {
        const num = Number(mesaStr);
        mesasMap[num] = (mesasMap[num] ?? 0) + count;
      }

      for (const [id, pl] of ventasHoyLive.platos.entries()) {
        const cur = platosMap.get(id);
        if (cur) {
          cur.cantidad += pl.cantidad;
          cur.totalBs += pl.totalBs;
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

    const totalMetodos =
      metodosMap.pago_movil + metodosMap.tarjeta + metodosMap.biopago || 1;

    return {
      topPlatos,
      topMesas,
      metodosMap,
      totalMetodos,
    };
  }, [state.cierres, hoyCerradoEnHistorial, ventasHoyLive]);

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

          <div className="flex items-center gap-2">
            {!confirmandoReset ? (
              <button
                type="button"
                onClick={() => setConfirmandoReset(true)}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#57534E] bg-white border border-[#E4E0D8] rounded-xl hover:text-[#1C1917] inline-flex items-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer datos demo</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-white border border-[#E4E0D8] rounded-xl px-3 py-1.5">
                <span className="text-xs text-[#57534E]">¿Restaurar ejemplo inicial?</span>
                <button
                  type="button"
                  onClick={() => {
                    restablecerDemo();
                    setConfirmandoReset(false);
                  }}
                  className="text-xs font-semibold text-[#DC2626] px-2 py-1"
                >
                  Sí, restaurar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoReset(false)}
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
              {formatBs(ventasHoyLive.totalBs)}
            </p>
            <p className="text-xs text-[#57534E] mt-1">
              {ventasHoyLive.cantidad} {ventasHoyLive.cantidad === 1 ? 'pedido cobrado' : 'pedidos cobrados'}
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Acumulado últimos 7 días</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917] mt-1">
              {formatBs(total7Dias)}
            </p>
            <p className="text-xs text-[#57534E] mt-1">
              {state.cierres.length} jornadas cerradas + hoy
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#78716C]">Ticket promedio hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917] mt-1">
              {formatBs(ventasHoyLive.ticketProm)}
            </p>
            <p className="text-xs text-[#57534E] mt-1">Por mesa atendida</p>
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
                  Comparativa diaria en bolívares (incluye jornada actual en curso)
                </p>
              </div>
              <span className="text-xs text-[#78716C]">
                Máximo del período:{' '}
                <strong className="font-mono-tabular text-[#1C1917]">
                  {formatBsCompact(maxVentaGrafico)}
                </strong>
              </span>
            </div>

            {/* Gráfico de barras SVG limpio y responsivo */}
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-56 border-b border-[#E4E0D8] pb-2">
                {serie7Dias.map((d) => {
                  const alturaPct = Math.max(
                    d.totalBs > 0 ? 8 : 2,
                    Math.round((d.totalBs / maxVentaGrafico) * 100)
                  );
                  return (
                    <div
                      key={d.fechaISO}
                      className="h-full flex flex-col items-center justify-end gap-1.5 group"
                    >
                      <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-[#44403C] text-center truncate max-w-full">
                        {d.totalBs > 0 ? formatBsCompact(d.totalBs) : '—'}
                      </span>
                      <div
                        style={{ height: `${alturaPct}%` }}
                        className={`w-full max-w-[48px] rounded-t-lg transition-all duration-200 ${
                          d.esHoy
                            ? 'bg-[#B45309]'
                            : d.totalBs > 0
                              ? 'bg-[#1C1917]'
                              : 'bg-[#E7E5E4]'
                        }`}
                        title={`${d.etiqueta}: ${formatBs(d.totalBs)} (${d.pedidos} pedidos)`}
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
              {(['pago_movil', 'tarjeta', 'biopago'] as MetodoPago[]).map((m) => {
                const monto = agregados.metodosMap[m];
                const pct = Math.round((monto / agregados.totalMetodos) * 100);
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
                              : 'bg-[#78716C]'
                        }`}
                      />
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[#1C1917]">
                      {formatBs(monto)}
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
                Ranking por unidades despachadas e ingreso en bolívares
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
                          {formatBs(pl.totalBs)}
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
                          Mesa {m.numero} · <span className="font-normal text-[#78716C]">{zona}</span>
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
                        {formatBs(c.ticketPromedioBs)}
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        {formatBs(c.desgloseMetodos.pago_movil)}
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        {formatBs(c.desgloseMetodos.tarjeta)}
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        {formatBs(c.desgloseMetodos.biopago)}
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-bold text-[#1C1917]">
                        {formatBs(c.totalVentasBs)}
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
