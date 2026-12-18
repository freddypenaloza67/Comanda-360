import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Lock, QrCode, RotateCcw, Shield } from 'lucide-react';
import { OperationalHeader } from '../components/OperationalHeader';
import { QrPrintModal } from '../components/QrPrintModal';
import { StaffManagerModal } from '../components/StaffManagerModal';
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
  const [qrModalAbierto, setQrModalAbierto] = useState(false);
  const [qrMesa, setQrMesa] = useState<number | 'todas'>('todas');
  const [staffModalAbierto, setStaffModalAbierto] = useState(false);
  const [descargandoBackup, setDescargandoBackup] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);
  const [modalReinicioAbierto, setModalReinicioAbierto] = useState(false);
  const [reiniciarIncluirCartaMesas, setReiniciarIncluirCartaMesas] = useState(false);
  const [aceptoIrreversible, setAceptoIrreversible] = useState(false);
  const [textoConfirmacion, setTextoConfirmacion] = useState('');
  const [pinConfirmacion, setPinConfirmacion] = useState('');
  const [respaldoPrevioOk, setRespaldoPrevioOk] = useState(false);
  const [reiniciandoSistema, setReiniciandoSistema] = useState(false);
  const [modalReinicioError, setModalReinicioError] = useState<string | null>(null);
  const [confirmandoDemo, setConfirmandoDemo] = useState(false);

  const abrirModalReinicio = () => {
    setReiniciarIncluirCartaMesas(false);
    setAceptoIrreversible(false);
    setTextoConfirmacion('');
    setPinConfirmacion('');
    setRespaldoPrevioOk(false);
    setModalReinicioError(null);
    setModalReinicioAbierto(true);
  };

  const cerrarModalReinicio = () => {
    if (reiniciandoSistema) return;
    setModalReinicioAbierto(false);
    setReiniciarIncluirCartaMesas(false);
    setAceptoIrreversible(false);
    setTextoConfirmacion('');
    setPinConfirmacion('');
    setRespaldoPrevioOk(false);
    setModalReinicioError(null);
  };

  const handleDescargarRespaldo = async (desdeModal = false) => {
    if (desdeModal) {
      setModalReinicioError(null);
    } else {
      setAdminFeedback(null);
    }
    setDescargandoBackup(true);
    const res = await downloadBackup();
    setDescargandoBackup(false);
    if (!res.ok) {
      if (desdeModal) {
        setModalReinicioError(res.error);
      } else {
        setAdminFeedback({ tipo: 'err', msg: res.error });
      }
    } else {
      if (desdeModal) {
        setRespaldoPrevioOk(true);
      } else {
        setAdminFeedback({ tipo: 'ok', msg: 'Copia de seguridad SQLite (.db) descargada.' });
      }
    }
  };

  const puedeEjecutarReinicio =
    aceptoIrreversible &&
    textoConfirmacion.trim().toUpperCase() === 'REINICIAR' &&
    /^\d{4,8}$/.test(pinConfirmacion.trim()) &&
    !reiniciandoSistema;

  const handleConfirmarReinicioDesdeCero = async () => {
    if (!puedeEjecutarReinicio) return;
    setModalReinicioError(null);
    setReiniciandoSistema(true);
    const res = await reiniciarSistemaDesdeCero(reiniciarIncluirCartaMesas, pinConfirmacion.trim());
    setReiniciandoSistema(false);
    if (!res.ok) {
      setModalReinicioError(res.error);
      return;
    }
    setModalReinicioAbierto(false);
    setReiniciarIncluirCartaMesas(false);
    setAceptoIrreversible(false);
    setTextoConfirmacion('');
    setPinConfirmacion('');
    setRespaldoPrevioOk(false);
    setAdminFeedback({
      tipo: 'ok',
      msg: 'Sistema reiniciado desde cero tras verificación de seguridad. Pedidos e historial borrados.',
    });
  };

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
    <div className="min-h-screen bg-[#FCF8F2] text-[#2A1A15] dark:bg-[#160F0D] dark:text-[#F8F1E6] pb-16">
      <OperationalHeader
        activePath="/resumen"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
              Resumen del Dueño
            </h1>
            <p className="text-sm text-[#6B453A] dark:text-[#D8C3B0] mt-1">
              Rendimiento de hoy, últimos 7 días, platos líderes e historial de cierres
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQrMesa('todas');
                setQrModalAbierto(true);
              }}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#CE5A11] hover:bg-[#B24B0C] dark:bg-[#CE5A11] dark:hover:bg-[#E5BE73] dark:hover:text-[#2A1A15] rounded-xl inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>Imprimir QRs</span>
            </button>
          </div>
        </div>

        {/* KPIs principales */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#8E6D61] dark:text-[#A78D80]">Ventas de hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-1">
              {formatUsd(ventasHoyLive.totalUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#6B453A] dark:text-[#E5BE73] mt-0.5">
              {formatBs(ventasHoyLive.totalBs)} · {ventasHoyLive.cantidad}{' '}
              {ventasHoyLive.cantidad === 1 ? 'pedido' : 'pedidos'}
            </p>
          </div>

          <div className="bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#8E6D61] dark:text-[#A78D80]">Acumulado últimos 7 días</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-1">
              {formatUsd(total7DiasUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#6B453A] dark:text-[#D8C3B0] mt-0.5">
              {formatBs(total7DiasBs)} · {state.cierres.length} cierres + hoy
            </p>
          </div>

          <div className="bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#8E6D61] dark:text-[#A78D80]">Ticket promedio hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-1">
              {formatUsd(ventasHoyLive.ticketPromUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#6B453A] dark:text-[#D8C3B0] mt-0.5">
              {formatBs(ventasHoyLive.ticketPromBs)} por mesa
            </p>
          </div>

          <div className="bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5">
            <span className="text-xs font-medium text-[#8E6D61] dark:text-[#A78D80]">Estado de jornada</span>
            <p className="text-xl font-bold text-[#CE5A11] dark:text-[#E5BE73] mt-1">
              {state.jornadaCerrada ? 'Día cerrado' : 'Operación activa'}
            </p>
            <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] mt-1">{state.fechaJornadaISO}</p>
          </div>
        </section>

        {/* Gráfico de ventas últimos 7 días + Métodos de pago */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                  Ventas de los Últimos 7 Días
                </h2>
                <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                  Comparativa diaria en dólares con equivalente en bolívares
                </p>
              </div>
              <span className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                Máximo del período:{' '}
                <strong className="font-mono-tabular text-[#2A1A15] dark:text-[#E5BE73]">
                  {formatUsdCompact(maxVentaGraficoUsd)}
                </strong>
              </span>
            </div>

            {/* Gráfico de barras limpio y responsivo */}
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-56 border-b border-[#E5D8C8] dark:border-[#432D26] pb-2">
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
                      <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0] text-center truncate max-w-full">
                        {d.totalUsd > 0 ? formatUsdCompact(d.totalUsd) : '—'}
                      </span>
                      <div
                        style={{ height: `${alturaPct}%` }}
                        className={`w-full max-w-[48px] rounded-t-lg transition-all duration-200 ${
                          d.esHoy
                            ? 'bg-[#CE5A11]'
                            : d.totalUsd > 0
                              ? 'bg-[#6B453A] dark:bg-[#E5BE73]'
                              : 'bg-[#E5D8C8] dark:bg-[#2E1F1B]'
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
                        d.esHoy
                          ? 'text-[#CE5A11] dark:text-[#E5BE73] font-bold'
                          : 'text-[#6B453A] dark:text-[#D8C3B0]'
                      }`}
                    >
                      {d.etiqueta}
                    </span>
                    <span className="block font-mono-tabular text-[10px] text-[#8E6D61] dark:text-[#A78D80]">
                      {d.pedidos} ped.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Desglose por métodos de pago */}
          <div className="lg:col-span-4 bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Métodos de Pago</h2>
              <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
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
                      <span className="font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                        {METODO_PAGO_LABELS[m]}
                      </span>
                      <span className="font-mono-tabular text-[#6B453A] dark:text-[#D8C3B0]">{pct}%</span>
                    </div>
                    <div className="h-2.5 bg-[#F4EDE3] dark:bg-[#2E1F1B] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          m === 'pago_movil'
                            ? 'bg-[#CE5A11]'
                            : m === 'tarjeta'
                              ? 'bg-[#6B453A] dark:bg-[#E5BE73]'
                              : m === 'biopago'
                                ? 'bg-[#E5BE73] dark:bg-[#CE5A11]/70'
                                : 'bg-emerald-600 dark:bg-emerald-500'
                        }`}
                      />
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                      {formatUsd(montoUsd)}{' '}
                      <span className="font-normal text-[#8E6D61] dark:text-[#A78D80]">· {formatBs(montoBs)}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platos más vendidos y Mesas con más rotación */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
              <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Platos Más Vendidos</h2>
              <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                Ranking por unidades despachadas e ingreso en dólares y bolívares
              </p>
            </div>

            {agregados.topPlatos.length === 0 ? (
              <p className="py-6 text-sm text-[#8E6D61] dark:text-[#A78D80] text-center">
                Aún no hay ventas registradas.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#8E6D61] dark:text-[#A78D80] border-b border-[#E5D8C8] dark:border-[#432D26]">
                      <th className="pb-2.5 font-medium">Plato</th>
                      <th className="pb-2.5 font-medium text-right">Unidades</th>
                      <th className="pb-2.5 font-medium text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5D8C8]/60 dark:divide-[#432D26]/60">
                    {agregados.topPlatos.map((pl, idx) => (
                      <tr key={pl.nombre}>
                        <td className="py-3 pr-4">
                          <span className="font-mono-tabular text-xs text-[#CE5A11] dark:text-[#E5BE73] mr-2">
                            0{idx + 1}.
                          </span>
                          <span className="font-medium text-[#2A1A15] dark:text-[#F8F1E6]">{pl.nombre}</span>
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                          {pl.cantidad}
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#E5BE73]">
                          <span className="block">{formatUsd(pl.totalUsd)}</span>
                          <span className="block text-[11px] font-normal text-[#8E6D61] dark:text-[#A78D80]">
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

          <div className="lg:col-span-5 bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
              <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Mesas con Más Rotación</h2>
              <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                Órdenes completadas por número de mesa
              </p>
            </div>

            {agregados.topMesas.length === 0 ? (
              <p className="py-6 text-sm text-[#8E6D61] dark:text-[#A78D80] text-center">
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
                        <span className="font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                          {getNombreMesa(m.numero, state.mesas)} ·{' '}
                          <span className="font-normal text-[#8E6D61] dark:text-[#A78D80]">{zona}</span>
                        </span>
                        <span className="font-mono-tabular font-bold text-[#2A1A15] dark:text-[#E5BE73]">
                          {m.ordenes} órdenes
                        </span>
                      </div>
                      <div className="h-2 bg-[#F4EDE3] dark:bg-[#2E1F1B] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full bg-[#CE5A11] dark:bg-[#E5BE73] rounded-full"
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
        <section className="bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
            <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Historial de Días Cerrados</h2>
            <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
              Jornadas archivadas desde caja con sus totales e ingresos por método
            </p>
          </div>

          {cierresOrdenados.length === 0 ? (
            <p className="py-6 text-sm text-[#8E6D61] dark:text-[#A78D80] text-center">
              Todavía no hay cierres guardados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#8E6D61] dark:text-[#A78D80] border-b border-[#E5D8C8] dark:border-[#432D26]">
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
                <tbody className="divide-y divide-[#E5D8C8]/60 dark:divide-[#432D26]/60">
                  {cierresOrdenados.map((c) => (
                    <tr key={c.id} className="hover:bg-[#FCF8F2] dark:hover:bg-[#2E1F1B]/60">
                      <td className="py-3 pr-4">
                        <span className="font-semibold text-[#2A1A15] dark:text-[#F8F1E6] capitalize">
                          {c.fechaEtiqueta}
                        </span>
                        <span className="block font-mono-tabular text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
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
                        <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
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
                        <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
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
                        <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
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
                        <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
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
                        <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
                          {formatBs(c.desgloseMetodos.efectivo ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-bold text-[#CE5A11] dark:text-[#E5BE73]">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.totalVentasUsd,
                              c.totalVentasBs,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] font-normal text-[#8E6D61] dark:text-[#A78D80]">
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

        {/* Panel de Administración: Respaldo SQLite, Usuarios/PIN, Reinicio y Demo */}
        <section className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
            <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
              Administración, Respaldo y Sistema
            </h2>
            <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
              Exclusivo Administrador · Copias SQLite, usuarios con PIN y reinicio
            </p>
          </div>

          {adminFeedback && (
            <p
              className={`text-xs font-medium rounded-xl px-3 py-2 border ${
                adminFeedback.tipo === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                  : 'bg-[#CE1408]/10 dark:bg-[#CE1408]/15 border-[#CE1408]/35 dark:border-[#CE1408]/50 text-[#CE1408] dark:text-[#FCA5A5]'
              }`}
            >
              {adminFeedback.msg}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              disabled={descargandoBackup}
              onClick={() => handleDescargarRespaldo(false)}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#6B453A] text-white hover:bg-[#53342B] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#d6ad5f] rounded-xl disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{descargandoBackup ? 'Generando .db...' : 'Descargar respaldo (.db)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStaffModalAbierto(true)}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#FCF8F2] dark:bg-[#2E1F1B] border border-[#E5D8C8] dark:border-[#432D26] text-[#2A1A15] dark:text-[#F8F1E6] rounded-xl hover:border-[#CE5A11] dark:hover:border-[#E5BE73] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Shield className="w-4 h-4 text-[#CE5A11] dark:text-[#E5BE73]" />
              <span>Usuarios y PINs</span>
            </button>

            <button
              type="button"
              onClick={abrirModalReinicio}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#CE1408] dark:text-[#FCA5A5] bg-[#CE1408]/10 dark:bg-[#CE1408]/15 border border-[#CE1408]/35 dark:border-[#CE1408]/50 rounded-xl hover:bg-[#CE1408]/15 dark:hover:bg-[#CE1408]/25 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reiniciar sistema desde cero</span>
            </button>

            {!confirmandoDemo ? (
              <button
                type="button"
                onClick={() => setConfirmandoDemo(true)}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#6B453A] bg-[#FCF8F2] border border-[#E5D8C8] rounded-xl hover:text-[#2A1A15] hover:border-[#6B453A] dark:text-[#D8C3B0] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:hover:text-[#F8F1E6] dark:hover:border-[#E5BE73] inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restablecer demo</span>
              </button>
            ) : (
              <div className="min-h-[44px] flex items-center justify-between gap-2 bg-[#FCF8F2] border border-[#E5D8C8] dark:bg-[#2E1F1B] dark:border-[#432D26] rounded-xl px-3 py-1.5">
                <span className="text-[11px] text-[#6B453A] dark:text-[#D8C3B0] truncate">
                  ¿Restaurar demo?
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      restablecerDemo();
                      setConfirmandoDemo(false);
                      setAdminFeedback({ tipo: 'ok', msg: 'Datos de demostración restaurados.' });
                    }}
                    className="text-xs font-semibold text-[#CE1408] dark:text-[#FCA5A5] px-2 py-1"
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmandoDemo(false)}
                    className="text-xs text-[#6B453A] dark:text-[#D8C3B0] px-2 py-1"
                  >
                    No
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Modal Imprimir QR */}
      {qrModalAbierto && (
        <QrPrintModal
          mesas={state.mesas}
          mesaSeleccionada={qrMesa}
          onCambiarSeleccion={setQrMesa}
          onClose={() => setQrModalAbierto(false)}
        />
      )}

      {/* Modal Usuarios, PINs y Privilegios */}
      {staffModalAbierto && (
        <StaffManagerModal onClose={() => setStaffModalAbierto(false)} />
      )}

      {/* Modal Confirmar Reinicio del Sistema desde Cero (alta seguridad) */}
      {modalReinicioAbierto && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#221714] border-2 border-[#CE1408]/40 dark:border-[#CE1408]/60 rounded-2xl max-w-lg w-full p-6 space-y-4 my-auto shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#CE1408]/10 dark:bg-[#CE1408]/20 border border-[#CE1408]/35 dark:border-[#CE1408]/50 text-[#CE1408] dark:text-[#FCA5A5] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#CE1408]/10 text-[#CE1408] dark:bg-[#CE1408]/25 dark:text-[#FCA5A5] mb-1">
                  Zona crítica · Acción irreversible
                </span>
                <h3 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                  Reiniciar sistema desde cero
                </h3>
                <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] mt-1 leading-relaxed">
                  Esta operación eliminará permanentemente los registros operativos y liberará todas las mesas para comenzar en blanco.
                </p>
              </div>
            </div>

            {/* Resumen exacto de datos que se borrarán */}
            <div className="rounded-xl border border-[#CE1408]/25 dark:border-[#CE1408]/40 bg-[#CE1408]/5 dark:bg-[#CE1408]/10 p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[#CE1408] dark:text-[#FCA5A5]">
                Se eliminarán permanentemente:
              </p>
              <ul className="space-y-1 text-[#2A1A15] dark:text-[#F8F1E6] list-disc pl-4">
                <li>
                  <strong className="font-mono-tabular">{state.pedidos.length}</strong>{' '}
                  {state.pedidos.length === 1 ? 'pedido registrado' : 'pedidos registrados'} en la jornada actual
                </li>
                <li>
                  <strong className="font-mono-tabular">{state.cierres.length}</strong>{' '}
                  {state.cierres.length === 1 ? 'cierre diario guardado' : 'cierres diarios guardados'} en el historial
                </li>
                <li>
                  {reiniciarIncluirCartaMesas
                    ? `Tu carta (${state.menu.length} platos) y tus mesas (${state.mesas.length}) se restaurarán a fábrica`
                    : `Se conservarán tu carta (${state.menu.length} platos) y mesas (${state.mesas.length}, todas liberadas)`}
                </li>
              </ul>
            </div>

            {/* Paso recomendado: respaldo previo */}
            <div className="rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#160F0D] p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                  Recomendación de seguridad
                </p>
                <p className="text-[11px] text-[#6B453A] dark:text-[#D8C3B0]">
                  Guarda una copia SQLite (.db) antes de borrar los datos.
                </p>
              </div>
              <button
                type="button"
                disabled={descargandoBackup || reiniciandoSistema}
                onClick={() => handleDescargarRespaldo(true)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  respaldoPrevioOk
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-[#6B453A] text-white hover:bg-[#53342B] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#d6ad5f]'
                }`}
              >
                {respaldoPrevioOk ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Respaldo descargado</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>{descargandoBackup ? 'Generando...' : 'Descargar respaldo'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Opciones y confirmaciones obligatorias */}
            <div className="space-y-2.5">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#2E1F1B] text-xs text-[#2A1A15] dark:text-[#F8F1E6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={reiniciarIncluirCartaMesas}
                  onChange={(e) => setReiniciarIncluirCartaMesas(e.target.checked)}
                  className="mt-0.5 rounded border-[#E5D8C8] dark:border-[#432D26] text-[#CE5A11]"
                />
                <span>
                  <strong>También restaurar carta y mesas de fábrica</strong> (desmarca esta casilla si quieres conservar tus platos y mesas actuales).
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#CE1408]/35 dark:border-[#CE1408]/50 bg-[#CE1408]/5 dark:bg-[#CE1408]/10 text-xs text-[#2A1A15] dark:text-[#F8F1E6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={aceptoIrreversible}
                  onChange={(e) => setAceptoIrreversible(e.target.checked)}
                  className="mt-0.5 rounded border-[#CE1408]/50 text-[#CE1408]"
                />
                <span>
                  <strong>Confirmo que esta acción es irreversible</strong> y entiendo que los pedidos e historial eliminados no podrán recuperarse sin respaldo.
                </span>
              </label>
            </div>

            {/* Verificación por palabra clave y PIN del Administrador */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0]">
                  1. Escribe <span className="font-mono-tabular text-[#CE1408] dark:text-[#FCA5A5]">REINICIAR</span>
                </label>
                <input
                  type="text"
                  value={textoConfirmacion}
                  onChange={(e) => {
                    setTextoConfirmacion(e.target.value);
                    setModalReinicioError(null);
                  }}
                  placeholder="REINICIAR"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-mono-tabular uppercase rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#160F0D] text-[#2A1A15] dark:text-[#F8F1E6] focus:outline-none focus:border-[#CE1408]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0]">
                  2. Confirma tu PIN de Administrador
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-[#8E6D61] dark:text-[#A78D80] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={pinConfirmacion}
                    onChange={(e) => {
                      setPinConfirmacion(e.target.value.replace(/\D/g, ''));
                      setModalReinicioError(null);
                    }}
                    placeholder="PIN (4-8 dígitos)"
                    autoComplete="off"
                    className="w-full min-h-[40px] pl-8 pr-3 py-2 text-xs font-mono-tabular rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#160F0D] text-[#2A1A15] dark:text-[#F8F1E6] focus:outline-none focus:border-[#CE1408]"
                  />
                </div>
              </div>
            </div>

            {modalReinicioError && (
              <div className="bg-[#CE1408]/10 dark:bg-[#CE1408]/15 border border-[#CE1408]/40 rounded-xl px-3 py-2.5 text-xs font-medium text-[#CE1408] dark:text-[#FCA5A5] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalReinicioError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#E5D8C8] dark:border-[#432D26]">
              <button
                type="button"
                disabled={reiniciandoSistema}
                onClick={cerrarModalReinicio}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#2A1A15] dark:hover:text-[#F8F1E6] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!puedeEjecutarReinicio}
                onClick={handleConfirmarReinicioDesdeCero}
                className="min-h-[42px] px-4 py-2 bg-[#CE1408] text-white text-xs font-semibold rounded-xl hover:bg-[#A61006] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {reiniciandoSistema ? 'Verificando y reiniciando...' : 'Ejecutar reinicio definitivo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
