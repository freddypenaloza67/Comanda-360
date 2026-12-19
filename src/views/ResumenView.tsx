import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Printer,
  QrCode,
  RotateCcw,
  Shield,
} from 'lucide-react';
import { FacturaVentaModal } from '../components/FacturaVentaModal';
import { OperationalHeader } from '../components/OperationalHeader';
import { QrPrintModal } from '../components/QrPrintModal';
import { StaffManagerModal } from '../components/StaffManagerModal';
import { useAuth } from '../store/authStore';
import { useRestaurantStore } from '../store/restaurantStore';
import { MetodoPago, Pedido } from '../types/restaurant';
import {
  formatBs,
  formatFechaCorta,
  formatHora,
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
  const [pedidoFacturaModal, setPedidoFacturaModal] = useState<Pedido | null>(null);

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

  const facturasHoy = useMemo(
    () =>
      state.pedidos
        .filter((p) => p.estado === 'pagado')
        .sort((a, b) => (b.pagadoEn ?? b.creadoEn) - (a.pagadoEn ?? a.creadoEn)),
    [state.pedidos]
  );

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
    <div className="min-h-screen text-[#0F291E] pb-16 dark:text-[#F8F1E6]">
      <OperationalHeader
        activePath="/resumen"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-left">
            <p className="text-xs font-semibold text-[#0E5A40] mb-0.5 dark:text-[#E5BE73]">
              Panel ejecutivo
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Resumen del Dueño
            </h1>
            <p className="text-sm text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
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
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0E5A40] hover:bg-[#0A422F] rounded-xl inline-flex items-center gap-2 whitespace-nowrap transition-colors dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              <QrCode className="w-4 h-4" />
              <span>Imprimir QRs</span>
            </button>
          </div>
        </div>

        {/* KPIs principales */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl p-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Ventas de hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] mt-1 dark:text-[#F8F1E6]">
              {formatUsd(ventasHoyLive.totalUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
              {formatBs(ventasHoyLive.totalBs)} · {ventasHoyLive.cantidad}{' '}
              {ventasHoyLive.cantidad === 1 ? 'pedido' : 'pedidos'}
            </p>
          </div>

          <div className="bg-white border border-[#CBEAD4] rounded-2xl p-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Acumulado últimos 7 días</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] mt-1 dark:text-[#F8F1E6]">
              {formatUsd(total7DiasUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
              {formatBs(total7DiasBs)} · {state.cierres.length} cierres + hoy
            </p>
          </div>

          <div className="bg-white border border-[#CBEAD4] rounded-2xl p-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Ticket promedio hoy</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] mt-1 dark:text-[#F8F1E6]">
              {formatUsd(ventasHoyLive.ticketPromUsd)}
            </p>
            <p className="font-mono-tabular text-xs font-medium text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
              {formatBs(ventasHoyLive.ticketPromBs)} por mesa
            </p>
          </div>

          <div className="bg-white border border-[#CBEAD4] rounded-2xl p-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <span className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Estado de jornada</span>
            <p className="text-xl font-bold text-[#0E5A40] mt-1 dark:text-[#E5BE73]">
              {state.jornadaCerrada ? 'Día cerrado' : 'Operación activa'}
            </p>
            <p className="text-xs text-[#3F6250] mt-1 dark:text-[#D8C3B0]">{state.fechaJornadaISO}</p>
          </div>
        </section>

        {/* Gráfico de ventas últimos 7 días + Métodos de pago */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Ventas de los Últimos 7 Días
                </h2>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  Comparativa diaria en dólares con equivalente en bolívares
                </p>
              </div>
              <span className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                Máximo del período:{' '}
                <strong className="font-mono-tabular text-[#0F291E] dark:text-[#F8F1E6]">
                  {formatUsdCompact(maxVentaGraficoUsd)}
                </strong>
              </span>
            </div>

            {/* Gráfico de barras limpio y responsivo */}
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-56 border-b border-[#CBEAD4] pb-2 dark:border-[#432D26]">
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
                      <span className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-[#3F6250] text-center truncate max-w-full dark:text-[#D8C3B0]">
                        {d.totalUsd > 0 ? formatUsdCompact(d.totalUsd) : '—'}
                      </span>
                      <div
                        style={{ height: `${alturaPct}%` }}
                        className={`w-full max-w-[48px] rounded-xl transition-all duration-200 ${
                          d.esHoy
                            ? 'bg-[#E8542A] dark:bg-[#CE5A11]'
                            : d.totalUsd > 0
                              ? 'bg-[#0E5A40] dark:bg-[#A78D80]'
                              : 'bg-[#D7EFE0] dark:bg-[#E5BE73]'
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
                          ? 'text-[#E8542A] font-bold dark:text-[#E5BE73]'
                          : 'text-[#3F6250] dark:text-[#D8C3B0]'
                      }`}
                    >
                      {d.etiqueta}
                    </span>
                    <span className="block font-mono-tabular text-[10px] text-[#3F6250] dark:text-[#D8C3B0]">
                      {d.pedidos} ped.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Desglose por métodos de pago */}
          <div className="lg:col-span-4 bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div>
              <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">Métodos de Pago</h2>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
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
                      <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {METODO_PAGO_LABELS[m]}
                      </span>
                      <span className="font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">{pct}%</span>
                    </div>
                    <div className="h-2.5 bg-[#D7EFE0] rounded-full overflow-hidden dark:bg-[#2E1F1B]">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          m === 'pago_movil'
                            ? 'bg-[#0E5A40] dark:bg-[#CE5A11]'
                            : m === 'tarjeta'
                              ? 'bg-[#0F291E] dark:bg-[#E5BE73]'
                              : m === 'biopago'
                                ? 'bg-[#10B981] dark:bg-[#6B453A]'
                                : 'bg-[#E8542A] dark:bg-[#E5BE73]'
                        }`}
                      />
                    </div>
                    <p className="font-mono-tabular text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {formatUsd(montoUsd)}{' '}
                      <span className="font-normal text-[#3F6250] dark:text-[#D8C3B0]">· {formatBs(montoBs)}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platos más vendidos y Mesas con más rotación */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div className="border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
              <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">Platos Más Vendidos</h2>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                Ranking por unidades despachadas e ingreso en dólares y bolívares
              </p>
            </div>

            {agregados.topPlatos.length === 0 ? (
              <p className="py-6 text-sm text-[#3F6250] text-center dark:text-[#D8C3B0]">
                Aún no hay ventas registradas.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs bg-[#0E5A40] text-white uppercase tracking-wider border-b border-[#CBEAD4] dark:bg-[#160F0D] dark:text-[#D8C3B0] dark:border-[#432D26]">
                      <th className="py-2.5 px-3 font-bold">Plato</th>
                      <th className="py-2.5 px-3 font-bold text-right">Unidades</th>
                      <th className="py-2.5 px-3 font-bold text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D7EFE0] dark:divide-[#432D26]/70">
                    {agregados.topPlatos.map((pl, idx) => (
                      <tr key={pl.nombre}>
                        <td className="py-3 pr-4">
                          <span className="font-mono-tabular text-xs text-[#0E5A40] mr-2 dark:text-[#E5BE73]">
                            0{idx + 1}.
                          </span>
                          <span className="font-medium text-[#0F291E] dark:text-[#F8F1E6]">{pl.nombre}</span>
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          {pl.cantidad}
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          <span className="block">{formatUsd(pl.totalUsd)}</span>
                          <span className="block text-[11px] font-normal text-[#3F6250] dark:text-[#D8C3B0]">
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

          <div className="lg:col-span-5 bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div className="border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
              <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">Mesas con Más Rotación</h2>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                Órdenes completadas por número de mesa
              </p>
            </div>

            {agregados.topMesas.length === 0 ? (
              <p className="py-6 text-sm text-[#3F6250] text-center dark:text-[#D8C3B0]">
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
                        <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          {getNombreMesa(m.numero, state.mesas)} ·{' '}
                          <span className="font-normal text-[#3F6250] dark:text-[#D8C3B0]">{zona}</span>
                        </span>
                        <span className="font-mono-tabular font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                          {m.ordenes} órdenes
                        </span>
                      </div>
                      <div className="h-2 bg-[#D7EFE0] rounded-full overflow-hidden dark:bg-[#2E1F1B]">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full bg-gradient-to-r from-[#0E5A40] to-[#10B981] rounded-full dark:from-[#CE5A11] dark:to-[#E5BE73]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Facturas y Ventas de la Jornada (Térmica 55–80 mm, WhatsApp, Correo) */}
        <section className="bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
            <div>
              <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                Facturas y Ventas de la Jornada
              </h2>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                Imprime en impresora térmica (55–80 mm) o envía por WhatsApp y correo electrónico
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#0E5A40] dark:text-[#E5BE73]">
              {facturasHoy.length} factura{facturasHoy.length === 1 ? '' : 's'}
            </span>
          </div>

          {facturasHoy.length === 0 ? (
            <p className="py-6 text-sm text-[#3F6250] text-center dark:text-[#D8C3B0]">
              Todavía no hay ventas cobradas en la jornada actual.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs bg-[#0E5A40] text-white uppercase tracking-wider border-b border-[#CBEAD4] dark:bg-[#160F0D] dark:text-[#D8C3B0] dark:border-[#432D26]">
                    <th className="py-2.5 px-3 font-bold">Factura</th>
                    <th className="py-2.5 px-3 font-bold">Mesa</th>
                    <th className="py-2.5 px-3 font-bold">Método</th>
                    <th className="py-2.5 px-3 font-bold text-right">Total</th>
                    <th className="py-2.5 px-3 font-bold text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D7EFE0] dark:divide-[#432D26]/70">
                  {facturasHoy.map((p) => (
                    <tr key={p.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                      <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">
                        <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                          {p.codigo}
                        </span>
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatHora(p.pagadoEn ?? p.creadoEn)}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-[#0F291E] dark:text-[#F8F1E6]">
                        {getNombreMesa(p.mesaNumero, state.mesas)}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                        {p.metodoPago ? METODO_PAGO_LABELS[p.metodoPago] : '—'}
                        {p.pagoMovilReferencia ? ` · #${p.pagoMovilReferencia}` : ''}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                        <span className="block font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                          {formatUsd(
                            getValorUsdSeguro(
                              p.totalUsd,
                              p.totalBs,
                              p.tasaBcvAplicada ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatBs(p.totalBs)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPedidoFacturaModal(p)}
                          className="px-3 py-1.5 rounded-[10px] border border-[#CBEAD4] bg-white text-[#0F291E] hover:bg-[#E3F6EA] hover:border-[#0E5A40]/60 hover:text-[#0E5A40] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B] dark:hover:border-[#E5BE73] dark:hover:text-[#E5BE73]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimir / Enviar</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Historial de días cerrados */}
        <section className="bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
          <div className="border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
            <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">Historial de Días Cerrados</h2>
            <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
              Jornadas archivadas desde caja con sus totales e ingresos por método
            </p>
          </div>

          {cierresOrdenados.length === 0 ? (
            <p className="py-6 text-sm text-[#3F6250] text-center dark:text-[#D8C3B0]">
              Todavía no hay cierres guardados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs bg-[#0E5A40] text-white uppercase tracking-wider border-b border-[#CBEAD4] dark:bg-[#160F0D] dark:text-[#D8C3B0] dark:border-[#432D26]">
                    <th className="py-2.5 px-3 font-bold">Fecha</th>
                    <th className="py-2.5 px-3 font-bold text-right">Pedidos</th>
                    <th className="py-2.5 px-3 font-bold text-right">Ticket Prom.</th>
                    <th className="py-2.5 px-3 font-bold text-right">Pago Móvil</th>
                    <th className="py-2.5 px-3 font-bold text-right">Tarjeta</th>
                    <th className="py-2.5 px-3 font-bold text-right">Biopago</th>
                    <th className="py-2.5 px-3 font-bold text-right">Efectivo</th>
                    <th className="py-2.5 px-3 font-bold text-right">Total Ventas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D7EFE0] dark:divide-[#432D26]/70">
                  {cierresOrdenados.map((c) => (
                    <tr key={c.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                      <td className="py-3 pr-4">
                        <span className="font-semibold text-[#0F291E] capitalize dark:text-[#F8F1E6]">
                          {c.fechaEtiqueta}
                        </span>
                        <span className="block font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatBs(c.desgloseMetodos.efectivo ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                        <span className="block">
                          {formatUsd(
                            getValorUsdSeguro(
                              c.totalVentasUsd,
                              c.totalVentasBs,
                              c.tasaBcvCierre ?? tasaBcv
                            )
                          )}
                        </span>
                        <span className="block text-[11px] font-normal text-[#3F6250] dark:text-[#D8C3B0]">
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
        <section className="bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
          <div className="border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
            <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Administración, Respaldo y Sistema
            </h2>
            <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
              Exclusivo Administrador · Copias SQLite, usuarios con PIN y reinicio
            </p>
          </div>

          {adminFeedback && (
            <p
              className={`text-xs font-medium rounded-xl px-3 py-2 border ${
 adminFeedback.tipo === 'ok'
 ? 'bg-[#E3F6EA] border-[#CBEAD4] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:border-[#432D26] dark:text-[#E5BE73]'
 : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]'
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
              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#0E5A40] text-white hover:bg-[#0A422F] rounded-xl disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
            >
              <Download className="w-4 h-4" />
              <span>{descargandoBackup ? 'Generando .db...' : 'Descargar respaldo (.db)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStaffModalAbierto(true)}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#ECF9F0] border border-[#CBEAD4] text-[#0F291E] rounded-xl hover:border-[#0E5A40]/60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73]"
            >
              <Shield className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
              <span>Usuarios y PINs</span>
            </button>

            <button
              type="button"
              onClick={abrirModalReinicio}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl hover:bg-[#FEE2E2] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:text-[#FCA5A5] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:hover:bg-[#CE1408]/25"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reiniciar sistema desde cero</span>
            </button>

            {!confirmandoDemo ? (
              <button
                type="button"
                onClick={() => setConfirmandoDemo(true)}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#3F6250] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl hover:text-[#0E5A40] hover:border-[#0E5A40]/60 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors dark:text-[#D8C3B0] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:hover:text-[#E5BE73] dark:hover:border-[#E5BE73]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restablecer demo</span>
              </button>
            ) : (
              <div className="min-h-[44px] flex items-center justify-between gap-2 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl px-3 py-1.5 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                <span className="text-[11px] text-[#3F6250] truncate dark:text-[#D8C3B0]">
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
                    className="text-xs font-semibold text-[#B91C1C] px-2 py-1 dark:text-[#FCA5A5]"
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmandoDemo(false)}
                    className="text-xs text-[#3F6250] px-2 py-1 dark:text-[#D8C3B0]"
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
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#FECACA] rounded-2xl max-w-lg w-full p-6 space-y-4 my-auto shadow-[0_24px_56px_-16px_rgba(24,24,27,0.22),0_4px_12px_-2px_rgba(15,41,30,0.10)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#CE1408]/45 dark:shadow-none">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] flex items-center justify-center shrink-0 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-xl bg-[#FEF2F2] text-[#B91C1C] mb-1 dark:bg-[#CE1408]/15 dark:text-[#FCA5A5]">
                  Zona crítica · Acción irreversible
                </span>
                <h3 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Reiniciar sistema desde cero
                </h3>
                <p className="text-xs text-[#3F6250] mt-1 leading-relaxed dark:text-[#D8C3B0]">
                  Esta operación eliminará permanentemente los registros operativos y liberará todas las mesas para comenzar en blanco.
                </p>
              </div>
            </div>

            {/* Resumen exacto de datos que se borrarán */}
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 space-y-1.5 text-xs dark:border-[#CE1408]/45 dark:bg-[#CE1408]/15">
              <p className="font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                Se eliminarán permanentemente:
              </p>
              <ul className="space-y-1 text-[#0F291E] list-disc pl-4 dark:text-[#F8F1E6]">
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
            <div className="rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] p-3 flex flex-wrap items-center justify-between gap-2.5 dark:border-[#432D26] dark:bg-[#2E1F1B]">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                  Recomendación de seguridad
                </p>
                <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                  Guarda una copia SQLite (.db) antes de borrar los datos.
                </p>
              </div>
              <button
                type="button"
                disabled={descargandoBackup || reiniciandoSistema}
                onClick={() => handleDescargarRespaldo(true)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
 respaldoPrevioOk
 ? 'bg-[#E3F6EA] text-[#0E5A40] border border-[#CBEAD4] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#432D26]'
 : 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]'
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
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-xs text-[#0F291E] cursor-pointer dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]">
                <input
                  type="checkbox"
                  checked={reiniciarIncluirCartaMesas}
                  onChange={(e) => setReiniciarIncluirCartaMesas(e.target.checked)}
                  className="mt-0.5 rounded-xl border-[#CBEAD4] text-[#0E5A40] dark:border-[#432D26] dark:text-[#E5BE73]"
                />
                <span>
                  <strong>También restaurar carta y mesas de fábrica</strong> (desmarca esta casilla si quieres conservar tus platos y mesas actuales).
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#0F291E] cursor-pointer dark:border-[#CE1408]/45 dark:bg-[#CE1408]/15 dark:text-[#F8F1E6]">
                <input
                  type="checkbox"
                  checked={aceptoIrreversible}
                  onChange={(e) => setAceptoIrreversible(e.target.checked)}
                  className="mt-0.5 rounded-xl border-[#FECACA] text-[#B91C1C] dark:border-[#CE1408]/45 dark:text-[#FCA5A5]"
                />
                <span>
                  <strong>Confirmo que esta acción es irreversible</strong> y entiendo que los pedidos e historial eliminados no podrán recuperarse sin respaldo.
                </span>
              </label>
            </div>

            {/* Verificación por palabra clave y PIN del Administrador */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#3F6250] dark:text-[#D8C3B0]">
                  1. Escribe <span className="font-mono-tabular text-[#B91C1C] dark:text-[#FCA5A5]">REINICIAR</span>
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
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-mono-tabular uppercase rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#EF4444] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#3F6250] dark:text-[#D8C3B0]">
                  2. Confirma tu PIN de Administrador
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-[#3F6250] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#D8C3B0]" />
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
                    className="w-full min-h-[40px] pl-8 pr-3 py-2 text-xs font-mono-tabular rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#EF4444] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>
            </div>

            {modalReinicioError && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2.5 text-xs font-medium text-[#B91C1C] flex items-start gap-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalReinicioError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#CBEAD4] dark:border-[#432D26]">
              <button
                type="button"
                disabled={reiniciandoSistema}
                onClick={cerrarModalReinicio}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#3F6250] hover:text-[#0F291E] disabled:opacity-50 dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!puedeEjecutarReinicio}
                onClick={handleConfirmarReinicioDesdeCero}
                className="min-h-[42px] px-4 py-2 bg-[#DC2626] text-white text-xs font-semibold rounded-xl hover:bg-[#B91C1C] disabled:opacity-40 disabled:cursor-not-allowed transition-colors dark:bg-[#CE1408] dark:hover:bg-[#A61006]"
              >
                {reiniciandoSistema ? 'Verificando y reiniciando...' : 'Ejecutar reinicio definitivo'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Imprimir / Enviar Factura de Venta */}
      {pedidoFacturaModal && (
        <FacturaVentaModal
          pedido={pedidoFacturaModal}
          nombreRestaurante={state.nombreRestaurante}
          mesas={state.mesas}
          tasaBcvFallback={tasaBcv}
          datosNegocio={state.datosPagoMovil}
          onClose={() => setPedidoFacturaModal(null)}
        />
      )}
    </div>
  );
}
