import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Bell,
  CheckCircle2,
  ChefHat,
  CreditCard,
  ExternalLink,
  Lock,
  Minus,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Smartphone,
  Store,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { MenuEditorModal } from '../components/MenuEditorModal';
import { MesasEditorModal } from '../components/MesasEditorModal';
import { OperationalHeader } from '../components/OperationalHeader';
import { QrPrintModal } from '../components/QrPrintModal';
import { useAuth } from '../store/authStore';
import { useRestaurantStore } from '../store/restaurantStore';
import { AreaDespacho, MetodoPago, Pedido } from '../types/restaurant';
import {
  AREA_DESPACHO_CORTA,
  AREA_DESPACHO_LABELS,
  ESTADO_PEDIDO_LABELS,
  formatBs,
  formatHora,
  formatTasaBcv,
  formatUsd,
  getNombreMesa,
  getValorUsdSeguro,
  METODO_PAGO_LABELS,
  resolveAreaDespacho,
  usdToBs,
} from '../utils/formatters';

interface CajaViewProps {
  onNavigate: (path: string, opts?: { fromCajaDemo?: boolean }) => void;
}

const MOTIVOS_RAPIDOS = [
  'Ingrediente agotado en cocina',
  'Mesa ya fue cerrada o liberada',
  'Confirmar detalles con el mesonero',
];

export function CajaView({ onNavigate }: CajaViewProps) {
  const {
    state,
    aprobarPedido,
    rechazarPedido,
    confirmarPago,
    toggleAgotado,
    cambiarAreaDespacho,
    ajustarTasaManual,
    sincronizarTasaBcv,
    cerrarDia,
    iniciarNuevaJornada,
    agregarMesa,
    actualizarMesa,
    eliminarMesa,
    restarUltimaMesa,
    agregarProducto,
    actualizarProducto,
    eliminarProducto,
  } = useRestaurantStore();
  const { user } = useAuth();
  const isAdmin = user?.rol === 'admin';

  const [tabMovil, setTabMovil] = useState<'pedidos' | 'mesas' | 'carta' | 'cierre'>('pedidos');
  const [filtroAreaCarta, setFiltroAreaCarta] = useState<'todas' | AreaDespacho>('todas');
  const [editorMenuAbierto, setEditorMenuAbierto] = useState(false);
  const [productoFocusEditor, setProductoFocusEditor] = useState<string | null>(null);
  const [confirmEliminarProdId, setConfirmEliminarProdId] = useState<string | null>(null);
  const [tasaManualInput, setTasaManualInput] = useState('');
  const [sincronizandoBcv, setSincronizandoBcv] = useState(false);
  const [bcvFeedback, setBcvFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);
  const [pedidoRechazando, setPedidoRechazando] = useState<Pedido | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [pedidoCobrando, setPedidoCobrando] = useState<Pedido | null>(null);
  const [metodoCobro, setMetodoCobro] = useState<MetodoPago>('pago_movil');
  const [qrModalAbierto, setQrModalAbierto] = useState(false);
  const [qrMesa, setQrMesa] = useState<number | 'todas'>('todas');
  const [editorMesasAbierto, setEditorMesasAbierto] = useState(false);
  const [mesaFocusEditor, setMesaFocusEditor] = useState<number | null>(null);
  const [errorMesas, setErrorMesas] = useState<string | null>(null);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [cierreExitoMsg, setCierreExitoMsg] = useState<string | null>(null);

  const abrirEditorMenu = (menuItemId: string | null = null) => {
    setProductoFocusEditor(menuItemId);
    setEditorMenuAbierto(true);
  };

  const tasaBcv = state.cotizacionBcv?.tasaBsPorUsd || 1;

  const menuFiltradoPorArea = useMemo(() => {
    if (filtroAreaCarta === 'todas') return state.menu;
    return state.menu.filter((item) => item.areaDespacho === filtroAreaCarta);
  }, [state.menu, filtroAreaCarta]);

  const pedidosEnRevision = useMemo(
    () =>
      state.pedidos
        .filter((p) => p.estado === 'en_revision')
        .sort((a, b) => a.creadoEn - b.creadoEn),
    [state.pedidos]
  );

  const pedidosActivosAprobados = useMemo(
    () =>
      state.pedidos
        .filter((p) => p.estado === 'aprobado' || p.estado === 'en_preparacion' || p.estado === 'listo')
        .sort((a, b) => {
          // Priorizar los listos para entregar / cobrar arriba
          if (a.estado === 'listo' && b.estado !== 'listo') return -1;
          if (b.estado === 'listo' && a.estado !== 'listo') return 1;
          return a.creadoEn - b.creadoEn;
        }),
    [state.pedidos]
  );

  const pedidosListos = useMemo(
    () => pedidosActivosAprobados.filter((p) => p.estado === 'listo'),
    [pedidosActivosAprobados]
  );

  const avisosPagoPresencial = useMemo(
    () =>
      pedidosActivosAprobados.filter(
        (p) =>
          p.metodoPago === 'tarjeta' ||
          p.metodoPago === 'biopago' ||
          p.metodoPago === 'efectivo'
      ),
    [pedidosActivosAprobados]
  );

  const avisosPagoMovilNotificado = useMemo(
    () =>
      pedidosActivosAprobados.filter(
        (p) => p.metodoPago === 'pago_movil' && p.pagoMovilNotificado
      ),
    [pedidosActivosAprobados]
  );

  const resumenHoy = useMemo(() => {
    const pagados = state.pedidos.filter((p) => p.estado === 'pagado');
    const totalVentasBs = pagados.reduce((acc, p) => acc + p.totalBs, 0);
    const totalVentasUsd = pagados.reduce(
      (acc, p) => acc + getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv),
      0
    );
    const cantidad = pagados.length;
    const promedioBs = cantidad > 0 ? totalVentasBs / cantidad : 0;
    const promedioUsd = cantidad > 0 ? totalVentasUsd / cantidad : 0;
    const porMetodoBs: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };
    const porMetodoUsd: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
      efectivo: 0,
    };
    for (const p of pagados) {
      const m = p.metodoPago ?? 'pago_movil';
      const pUsd = getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv);
      porMetodoBs[m] = (porMetodoBs[m] ?? 0) + p.totalBs;
      porMetodoUsd[m] = (porMetodoUsd[m] ?? 0) + pUsd;
    }
    return {
      totalVentasBs,
      totalVentasUsd,
      cantidad,
      promedioBs,
      promedioUsd,
      porMetodoBs,
      porMetodoUsd,
    };
  }, [state.pedidos, tasaBcv]);

  const handleSincronizarBcv = async () => {
    setSincronizandoBcv(true);
    setBcvFeedback(null);
    const res = await sincronizarTasaBcv();
    setSincronizandoBcv(false);
    if (!res.ok) {
      setBcvFeedback({ tipo: 'err', msg: res.error });
      return;
    }
    setTasaManualInput('');
    setBcvFeedback({
      tipo: 'ok',
      msg: `Tasa oficial BCV actualizada: ${formatTasaBcv(res.tasa)} / $`,
    });
  };

  const handleAplicarTasaManual = () => {
    setBcvFeedback(null);
    const normalizado = tasaManualInput.trim().replace(',', '.');
    const valor = Number(normalizado);
    if (!Number.isFinite(valor) || valor <= 0) {
      setBcvFeedback({ tipo: 'err', msg: 'Ingresa una tasa válida mayor a 0.' });
      return;
    }
    const res = ajustarTasaManual(valor);
    if (!res.ok) {
      setBcvFeedback({ tipo: 'err', msg: res.error });
      return;
    }
    setTasaManualInput('');
    setBcvFeedback({
      tipo: 'ok',
      msg: `Tasa ajustada manualmente a ${formatTasaBcv(valor)} / $`,
    });
  };

  const abrirModalRechazo = (pedido: Pedido) => {
    setPedidoRechazando(pedido);
    setMotivoRechazo('');
  };

  const confirmarRechazo = () => {
    if (!pedidoRechazando) return;
    rechazarPedido(pedidoRechazando.id, motivoRechazo);
    setPedidoRechazando(null);
    setMotivoRechazo('');
  };

  const abrirModalCobro = (pedido: Pedido) => {
    setPedidoCobrando(pedido);
    setMetodoCobro(pedido.metodoPago ?? 'pago_movil');
  };

  const ejecutarCobro = () => {
    if (!pedidoCobrando) return;
    confirmarPago(pedidoCobrando.id, metodoCobro);
    setPedidoCobrando(null);
  };

  const handleCerrarDia = () => {
    setErrorCierre(null);
    setCierreExitoMsg(null);
    const res = cerrarDia();
    if (!res.ok) {
      setErrorCierre(res.error);
      return;
    }
    setCierreExitoMsg(
      `Jornada cerrada (${res.cierre.fechaEtiqueta}) con ${formatUsd(
        res.cierre.totalVentasUsd ?? 0
      )} (${formatBs(res.cierre.totalVentasBs)}) en ${res.cierre.cantidadPedidos} pedidos.`
    );
  };

  const abrirQrDeMesa = (numero: number | 'todas') => {
    setQrMesa(numero);
    setQrModalAbierto(true);
  };

  const abrirEditorMesas = (numeroFocus: number | null = null) => {
    setErrorMesas(null);
    setMesaFocusEditor(numeroFocus);
    setEditorMesasAbierto(true);
  };

  const handleSumarMesaRapido = () => {
    setErrorMesas(null);
    agregarMesa();
  };

  const handleRestarMesaRapido = () => {
    setErrorMesas(null);
    const res = restarUltimaMesa();
    if (!res.ok) {
      setErrorMesas(res.error);
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF8F2] text-[#2A1A15] dark:bg-[#160F0D] dark:text-[#F8F1E6] pb-16 transition-colors">
      <OperationalHeader
        activePath="/caja"
        onNavigate={(path) => onNavigate(path)}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Título y estado operativo */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
              Caja y Control de Sala
            </h1>
            <p className="text-sm text-[#6B453A] dark:text-[#D8C3B0] mt-1">
              {state.fechaJornadaISO} ·{' '}
              {state.jornadaCerrada ? 'Jornada cerrada' : 'Jornada abierta'} ·{' '}
              {pedidosEnRevision.length} por revisar · {pedidosListos.length} listos por cobrar
            </p>
          </div>
        </div>

        {/* Control de Cotización BCV del Día + Ajuste manual */}
        <section className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#8E6D61] dark:text-[#A78D80]">
                Tasa BCV del día
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  state.cotizacionBcv?.origen === 'manual'
                    ? 'bg-[#E5BE73]/30 text-[#2A1A15] dark:bg-[#E5BE73]/20 dark:text-[#E5BE73]'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                }`}
              >
                {state.cotizacionBcv?.origen === 'manual' ? 'Ajuste manual' : 'BCV automático'}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono-tabular text-xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                1 USD = {formatTasaBcv(tasaBcv)}
              </span>
              <span className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                {state.cotizacionBcv?.fechaISO || state.fechaJornadaISO} ·{' '}
                {state.cotizacionBcv?.fuenteDetalle || 'BCV Oficial'}
              </span>
            </div>
            {bcvFeedback && (
              <p
                className={`text-xs font-medium ${
                  bcvFeedback.tipo === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[#CE1408] dark:text-[#FCA5A5]'
                }`}
              >
                {bcvFeedback.msg}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="decimal"
                  value={tasaManualInput}
                  onChange={(e) => setTasaManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAplicarTasaManual();
                  }}
                  placeholder={tasaBcv.toFixed(2)}
                  aria-label="Nueva tasa BCV manual en bolívares"
                  className="w-32 min-h-[40px] px-3 py-1.5 text-xs font-mono-tabular rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#2E1F1B] text-[#2A1A15] dark:text-[#F8F1E6] focus:outline-none focus:border-[#CE5A11] dark:focus:border-[#E5BE73]"
                />
                <button
                  type="button"
                  onClick={handleAplicarTasaManual}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#6B453A] text-white hover:bg-[#53342B] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#d6ad5f] rounded-xl transition-colors whitespace-nowrap"
                >
                  Ajustar manual
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={sincronizandoBcv}
              onClick={handleSincronizarBcv}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#FCF8F2] dark:bg-[#2E1F1B] border border-[#E5D8C8] dark:border-[#432D26] text-[#2A1A15] dark:text-[#F8F1E6] rounded-xl hover:border-[#CE5A11] dark:hover:border-[#E5BE73] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoBcv ? 'animate-spin' : ''}`} />
              <span>{sincronizandoBcv ? 'Consultando BCV...' : 'Sincronizar BCV'}</span>
            </button>
          </div>
        </section>

        {/* Aviso bien visible cuando un cliente elige Tarjeta, Biopago o Efectivo */}
        {avisosPagoPresencial.length > 0 && (
          <div className="bg-[#E5BE73]/20 dark:bg-[#E5BE73]/12 border-2 border-[#CE5A11] dark:border-[#E5BE73]/60 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2.5 text-[#2A1A15] dark:text-[#E5BE73]">
              <AlertCircle className="w-5 h-5 text-[#CE5A11] dark:text-[#E5BE73] shrink-0" />
              <span className="text-sm font-bold uppercase tracking-wide">
                Aviso de cobro en sala ({avisosPagoPresencial.length})
              </span>
            </div>
            <div className="space-y-2">
              {avisosPagoPresencial.map((p) => {
                const nombreMesa = getNombreMesa(p.mesaNumero, state.mesas);
                const Icon =
                  p.metodoPago === 'tarjeta'
                    ? CreditCard
                    : p.metodoPago === 'biopago'
                      ? Store
                      : Banknote;
                const accionTexto =
                  p.metodoPago === 'tarjeta'
                    ? 'Llevar Punto de Venta a la mesa'
                    : p.metodoPago === 'biopago'
                      ? `Cliente pasará por Biopago en caja (${p.codigo})`
                      : 'Atender cobro en Efectivo';
                const metodoTag =
                  p.metodoPago === 'tarjeta'
                    ? 'TARJETA'
                    : p.metodoPago === 'biopago'
                      ? 'BIOPAGO'
                      : 'EFECTIVO';

                return (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-[#221714] border border-[#E5BE73] dark:border-[#E5BE73]/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-[#E5BE73]/30 dark:bg-[#E5BE73]/20 text-[#2A1A15] dark:text-[#E5BE73] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#2A1A15] dark:text-[#F8F1E6]">
                            {nombreMesa}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#E5BE73]/40 dark:bg-[#E5BE73]/25 text-[#2A1A15] dark:text-[#E5BE73]">
                            {metodoTag}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                            {formatUsd(
                              getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                            )}{' '}
                            · {formatBs(p.totalBs)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#6B453A] dark:text-[#D8C3B0] mt-0.5">
                          {accionTexto}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={state.jornadaCerrada}
                      onClick={() => abrirModalCobro(p)}
                      className="min-h-[40px] px-4 py-2 bg-[#CE5A11] text-white text-xs font-semibold rounded-xl hover:bg-[#B24B0C] disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      Cobrar {nombreMesa}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Aviso bien visible cuando un cliente notifica un Pago Móvil realizado */}
        {avisosPagoMovilNotificado.length > 0 && (
          <div className="bg-sky-50 dark:bg-sky-950/35 border-2 border-sky-400 dark:border-sky-700/70 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2.5 text-sky-950 dark:text-sky-200">
              <Smartphone className="w-5 h-5 text-sky-700 dark:text-sky-300 shrink-0" />
              <span className="text-sm font-bold uppercase tracking-wide">
                Pago Móvil notificado por cliente ({avisosPagoMovilNotificado.length})
              </span>
            </div>
            <div className="space-y-2">
              {avisosPagoMovilNotificado.map((p) => {
                const nombreMesa = getNombreMesa(p.mesaNumero, state.mesas);
                return (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-[#221714] border border-sky-300 dark:border-sky-800/70 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-[#2A1A15] dark:text-[#F8F1E6]">
                          {nombreMesa}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-200">
                          PAGO MÓVIL REALIZADO
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                          {formatUsd(
                            getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                          )}{' '}
                          · {formatBs(p.totalBs)}
                        </span>
                      </div>
                      <p className="text-xs text-sky-900 dark:text-sky-300 mt-0.5">
                        {p.pagoMovilReferencia ? (
                          <>
                            Referencia informada:{' '}
                            <strong className="font-mono-tabular">#{p.pagoMovilReferencia}</strong>
                          </>
                        ) : (
                          'El cliente indicó que ya realizó la transferencia (sin referencia).'
                        )}
                        {p.pagoMovilNotificadoEn ? ` · ${formatHora(p.pagoMovilNotificadoEn)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={state.jornadaCerrada}
                      onClick={() => abrirModalCobro(p)}
                      className="min-h-[40px] px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      Verificar y confirmar pago
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Aviso en vivo cuando Cocina marca pedidos listos o hay cierre */}
        {pedidosListos.length > 0 && (
          <div className="bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-emerald-900 dark:text-emerald-200">
              <Bell className="w-5 h-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div>
                <span className="font-semibold">
                  {pedidosListos.length === 1
                    ? `Pedido listo en cocina: ${getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}`
                    : `${pedidosListos.length} pedidos listos para entregar y cobrar`}
                </span>
                <span className="text-xs text-emerald-700 dark:text-emerald-300 block sm:inline sm:ml-2">
                  {pedidosListos
                    .map((p) => `${getNombreMesa(p.mesaNumero, state.mesas)} (${p.codigo})`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => abrirModalCobro(pedidosListos[0])}
              className="min-h-[40px] px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors whitespace-nowrap"
            >
              Cobrar {getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}
            </button>
          </div>
        )}

        {state.jornadaCerrada && (
          <div className="bg-[#E5BE73]/25 dark:bg-[#E5BE73]/15 border border-[#E5BE73] dark:border-[#E5BE73]/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#6B453A] dark:text-[#E5BE73] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Día cerrado y bloqueado</p>
                <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] mt-0.5">
                  No se aceptan nuevos pedidos ni cobros hasta iniciar una nueva jornada.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={iniciarNuevaJornada}
              className="min-h-[40px] px-4 py-2 bg-[#CE5A11] text-white text-xs font-semibold rounded-xl hover:bg-[#B24B0C] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Unlock className="w-4 h-4" />
              <span>Iniciar nueva jornada</span>
            </button>
          </div>
        )}

        {/* Selector de subsecciones en móvil/tablet */}
        <div className="flex lg:hidden items-center gap-1 p-1 bg-[#F4EDE3] dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl overflow-x-auto">
          {(
            [
              { id: 'pedidos', label: `Pedidos (${pedidosEnRevision.length + pedidosActivosAprobados.length})` },
              { id: 'mesas', label: 'Mesas y QR' },
              { id: 'carta', label: 'Carta y Áreas' },
              { id: 'cierre', label: 'Cierre' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTabMovil(t.id)}
              className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                tabMovil === t.id
                  ? 'bg-white dark:bg-[#2E1F1B] text-[#2A1A15] dark:text-[#F8F1E6] shadow-xs'
                  : 'text-[#6B453A] dark:text-[#D8C3B0]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Layout principal en 2 columnas en escritorio */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna izquierda: Bandeja de entrantes + Pedidos activos */}
          <div
            className={`lg:col-span-7 space-y-6 ${
              tabMovil === 'pedidos' ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* 1. Bandeja de pedidos entrantes */}
            <section className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                    Bandeja de Entrantes
                  </h2>
                  <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                    Requieren aprobación de caja para pasar a cocina
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#CE5A11] dark:text-[#E5BE73]">
                  {pedidosEnRevision.length}
                </span>
              </div>

              {pedidosEnRevision.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#8E6D61] dark:text-[#A78D80]">
                  No hay pedidos nuevos esperando revisión en este momento.
                </p>
              ) : (
                <div className="space-y-4">
                  {pedidosEnRevision.map((pedido) => {
                    const requiereCocina = pedido.items.some(
                      (it) => resolveAreaDespacho(it, state.menu) === 'cocina'
                    );
                    return (
                      <div
                        key={pedido.id}
                        className="border border-[#E5D8C8] dark:border-[#432D26] rounded-xl p-4 bg-[#FCF8F2] dark:bg-[#160F0D] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-display font-bold text-[#2A1A15] dark:text-[#F8F1E6] text-base">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#8E6D61] dark:text-[#A78D80]">·</span>
                            <span className="font-mono-tabular text-xs font-medium text-[#6B453A] dark:text-[#D8C3B0]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#8E6D61] dark:text-[#A78D80]">·</span>
                            <span className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                              {formatHora(pedido.creadoEn)}
                            </span>
                            {!requiereCocina && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">
                                Sin cocina · Mostrador / Nevera
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#2A1A15] dark:text-[#F8F1E6] block">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#6B453A] dark:text-[#D8C3B0]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <ul className="space-y-1.5 text-sm border-y border-[#E5D8C8] dark:border-[#432D26] py-2.5">
                          {pedido.items.map((item, idx) => {
                            const area = resolveAreaDespacho(item, state.menu);
                            const unitUsd = getValorUsdSeguro(
                              item.precioUnitarioUsd,
                              item.precioUnitarioBs,
                              pedido.tasaBcvAplicada ?? tasaBcv
                            );
                            return (
                              <li key={`${item.menuItemId}-${idx}`} className="flex justify-between gap-3">
                                <div>
                                  <span className="font-mono-tabular font-semibold">{item.cantidad}×</span>{' '}
                                  <span className="text-[#2A1A15] dark:text-[#F8F1E6]">{item.nombre}</span>
                                  <span
                                    className={`ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                      area === 'cocina'
                                        ? 'bg-[#E5BE73]/35 text-[#2A1A15] dark:bg-[#E5BE73]/20 dark:text-[#E5BE73]'
                                        : area === 'mostrador'
                                          ? 'bg-[#6B453A]/15 text-[#6B453A] dark:bg-[#6B453A]/40 dark:text-[#F8F1E6]'
                                          : 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200'
                                    }`}
                                  >
                                    {AREA_DESPACHO_CORTA[area]}
                                  </span>
                                  {item.nota && (
                                    <span className="block text-xs text-[#CE5A11] dark:text-[#E5BE73] pl-5">
                                      Nota: {item.nota}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-mono-tabular text-xs font-semibold text-[#2A1A15] dark:text-[#F8F1E6] block">
                                    {formatUsd(unitUsd * item.cantidad)}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
                                    {formatBs(item.precioUnitarioBs * item.cantidad)}
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ul>

                        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                          <button
                            type="button"
                            disabled={state.jornadaCerrada}
                            onClick={() => abrirModalRechazo(pedido)}
                            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#CE1408] dark:text-[#FCA5A5] bg-white dark:bg-[#221714] border border-[#CE1408]/35 dark:border-[#CE1408]/50 rounded-xl hover:bg-[#CE1408]/10 disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Rechazar</span>
                          </button>
                          <button
                            type="button"
                            disabled={state.jornadaCerrada}
                            onClick={() => aprobarPedido(pedido.id)}
                            className={`min-h-[44px] px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                              requiereCocina
                                ? 'bg-[#CE5A11] hover:bg-[#B24B0C]'
                                : 'bg-emerald-700 hover:bg-emerald-800'
                            }`}
                          >
                            {requiereCocina ? (
                              <>
                                <ChefHat className="w-4 h-4" />
                                <span>Aprobar y enviar a cocina</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Aprobar despacho directo</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. Pedidos aprobados en curso y por cobrar */}
            <section className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                    Pedidos Aprobados y Cobro
                  </h2>
                  <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                    Seguimiento en cocina y confirmación de pago
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                  {pedidosActivosAprobados.length}
                </span>
              </div>

              {pedidosActivosAprobados.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#8E6D61] dark:text-[#A78D80]">
                  No hay pedidos en cocina ni por cobrar en este momento.
                </p>
              ) : (
                <div className="space-y-3">
                  {pedidosActivosAprobados.map((pedido) => {
                    const estaListo = pedido.estado === 'listo';
                    return (
                      <div
                        key={pedido.id}
                        className={`rounded-xl p-4 border space-y-3 ${
                          estaListo
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800/60'
                            : 'bg-[#FCF8F2] dark:bg-[#160F0D] border-[#E5D8C8] dark:border-[#432D26]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-display font-bold text-base text-[#2A1A15] dark:text-[#F8F1E6]">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#8E6D61] dark:text-[#A78D80]">·</span>
                            <span className="font-mono-tabular text-xs text-[#6B453A] dark:text-[#D8C3B0]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#8E6D61] dark:text-[#A78D80]">·</span>
                            <span
                              className={`text-xs font-semibold ${
                                estaListo
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#CE5A11] dark:text-[#E5BE73]'
                              }`}
                            >
                              {estaListo
                                ? 'Listo · Por cobrar'
                                : ESTADO_PEDIDO_LABELS[pedido.estado]}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#2A1A15] dark:text-[#F8F1E6] block">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#6B453A] dark:text-[#D8C3B0]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs text-[#6B453A] dark:text-[#D8C3B0] flex flex-wrap gap-x-3 gap-y-1">
                          {pedido.items.map((it, i) => {
                            const area = resolveAreaDespacho(it, state.menu);
                            return (
                              <span key={`${it.menuItemId}-${i}`} className="inline-flex items-center gap-1">
                                <strong className="font-mono-tabular text-[#2A1A15] dark:text-[#F8F1E6]">{it.cantidad}×</strong> {it.nombre}
                                <span className="text-[10px] text-[#8E6D61] dark:text-[#A78D80]">
                                  ({AREA_DESPACHO_CORTA[area]})
                                </span>
                              </span>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5D8C8]/60 dark:border-[#432D26]/60">
                          <div className="text-xs">
                            {pedido.metodoPago === 'tarjeta' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#2A1A15] dark:text-[#E5BE73] bg-[#E5BE73]/30 dark:bg-[#E5BE73]/15 border border-[#E5BE73] dark:border-[#E5BE73]/40 px-2.5 py-1 rounded-lg">
                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Tarjeta — Llevar Punto de Venta</span>
                              </span>
                            ) : pedido.metodoPago === 'biopago' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#2A1A15] dark:text-[#E5BE73] bg-[#E5BE73]/30 dark:bg-[#E5BE73]/15 border border-[#E5BE73] dark:border-[#E5BE73]/40 px-2.5 py-1 rounded-lg">
                                <Store className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Biopago en caja</span>
                              </span>
                            ) : pedido.metodoPago === 'efectivo' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#2A1A15] dark:text-[#E5BE73] bg-[#E5BE73]/30 dark:bg-[#E5BE73]/15 border border-[#E5BE73] dark:border-[#E5BE73]/40 px-2.5 py-1 rounded-lg">
                                <Banknote className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Pago en Efectivo</span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' && pedido.pagoMovilNotificado ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-sky-950 dark:text-sky-200 bg-sky-100 dark:bg-sky-900/40 border border-sky-300 dark:border-sky-700/60 px-2.5 py-1 rounded-lg">
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Pago Móvil notificado
                                  {pedido.pagoMovilReferencia ? ` · Ref. #${pedido.pagoMovilReferencia}` : ''}
                                </span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' ? (
                              <span className="text-[#6B453A] dark:text-[#D8C3B0]">
                                Cliente eligió <strong className="text-[#2A1A15] dark:text-[#F8F1E6]">{METODO_PAGO_LABELS[pedido.metodoPago]}</strong> (esperando aviso de pago)
                              </span>
                            ) : (
                              <span className="text-[#6B453A] dark:text-[#D8C3B0]">Método de pago aún no seleccionado por cliente</span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={state.jornadaCerrada}
                            onClick={() => abrirModalCobro(pedido)}
                            className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                              estaListo
                                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                : 'bg-[#6B453A] text-white hover:bg-[#53342B] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#d6ad5f]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Cobrar y liberar mesa</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Columna derecha: Mesas + QR, Disponibilidad del Menú y Cierre del Día */}
          <div className="lg:col-span-5 space-y-6">
            {/* Control de mesas (editar, sumar/restar, renombrar) y QR */}
            <section
              className={`bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 space-y-4 ${
                tabMovil === 'mesas' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                    Salón ({state.mesas.length} {state.mesas.length === 1 ? 'Mesa' : 'Mesas'}) y QR
                  </h2>
                  <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                    Suma, resta o renombra mesas · Se liberan al cobrar
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {isAdmin && (
                    <>
                      <div className="inline-flex items-center border border-[#E5D8C8] dark:border-[#432D26] rounded-xl bg-[#FCF8F2] dark:bg-[#2E1F1B] p-0.5">
                        <button
                          type="button"
                          onClick={handleRestarMesaRapido}
                          disabled={state.mesas.length <= 1}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#2A1A15] dark:text-[#F8F1E6] hover:bg-white dark:hover:bg-[#3A2722] disabled:opacity-35 transition-colors"
                          title="Restar última mesa"
                          aria-label="Restar una mesa"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-tabular text-xs font-bold px-2 text-[#2A1A15] dark:text-[#F8F1E6]">
                          {state.mesas.length}
                        </span>
                        <button
                          type="button"
                          onClick={handleSumarMesaRapido}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#2A1A15] dark:text-[#F8F1E6] hover:bg-white dark:hover:bg-[#3A2722] transition-colors"
                          title="Sumar una mesa nueva"
                          aria-label="Sumar una mesa"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => abrirEditorMesas(null)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#2A1A15] dark:text-[#F8F1E6] bg-[#FCF8F2] dark:bg-[#2E1F1B] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl hover:border-[#CE5A11] dark:hover:border-[#E5BE73] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => abrirQrDeMesa('todas')}
                    className="text-xs font-semibold text-[#CE5A11] dark:text-[#E5BE73] hover:underline px-1.5 whitespace-nowrap"
                  >
                    QRs
                  </button>
                </div>
              </div>

              {errorMesas && (
                <div className="bg-[#CE1408]/10 dark:bg-[#CE1408]/15 border border-[#CE1408]/35 dark:border-[#CE1408]/50 rounded-xl px-3 py-2 text-xs text-[#CE1408] dark:text-[#FCA5A5] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{errorMesas}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {state.mesas.map((mesa) => {
                  const ocupada = mesa.estado === 'ocupada';
                  const nombreMesa = getNombreMesa(mesa);
                  return (
                    <div
                      key={mesa.numero}
                      className={`rounded-xl p-3 border transition-colors ${
                        ocupada
                          ? 'bg-[#E5BE73]/25 dark:bg-[#E5BE73]/15 border-[#E5BE73] dark:border-[#E5BE73]/50'
                          : 'bg-[#FCF8F2] dark:bg-[#160F0D] border-[#E5D8C8] dark:border-[#432D26]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6] truncate">
                          {nombreMesa}
                        </span>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            ocupada
                              ? 'text-[#CE5A11] dark:text-[#E5BE73]'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {ocupada ? 'Ocupada' : 'Libre'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8E6D61] dark:text-[#A78D80] mt-0.5 truncate">
                        {mesa.zona} · {mesa.capacidad} pers.
                      </p>

                      <div className="flex items-center gap-1 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/mesa/${mesa.numero}`, { fromCajaDemo: true })}
                          className="flex-1 min-h-[34px] px-2 py-1 text-[11px] font-medium bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-lg text-[#2A1A15] dark:text-[#F8F1E6] hover:border-[#CE5A11] dark:hover:border-[#E5BE73] transition-colors whitespace-nowrap truncate"
                          title={`Abrir vista cliente de ${nombreMesa}`}
                        >
                          Vista cliente
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => abrirEditorMesas(mesa.numero)}
                            className="w-8 h-[34px] flex items-center justify-center bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-lg text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#CE5A11] dark:hover:text-[#E5BE73]"
                            title={`Editar nombre o datos de ${nombreMesa}`}
                            aria-label={`Editar ${nombreMesa}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <a
                          href={`/mesa/${mesa.numero}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-8 h-[34px] flex items-center justify-center bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-lg text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#2A1A15] dark:hover:text-[#F8F1E6]"
                          title={`Abrir ${nombreMesa} en otra pestaña`}
                          aria-label={`Abrir ${nombreMesa} en otra pestaña`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => abrirQrDeMesa(mesa.numero)}
                          className="w-8 h-[34px] flex items-center justify-center bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-lg text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#CE5A11] dark:hover:text-[#E5BE73]"
                          title={`Generar e imprimir QR de ${nombreMesa}`}
                          aria-label={`QR ${nombreMesa}`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Categorización por área (Cocina / Mostrador / Nevera) y Agotados */}
            <section
              className={`bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 space-y-3 ${
                tabMovil === 'carta' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                      Carta: Productos, Áreas y Agotados
                    </h2>
                    <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                      Agrega, edita o elimina platos y define su área de despacho
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => abrirEditorMenu(null)}
                      className="min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#CE5A11] text-white rounded-xl hover:bg-[#B24B0C] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nuevo producto</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#FCF8F2] dark:bg-[#160F0D] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl overflow-x-auto">
                  {(
                    [
                      { id: 'todas', label: `Todos (${state.menu.length})` },
                      {
                        id: 'cocina',
                        label: `Cocina (${state.menu.filter((i) => i.areaDespacho === 'cocina').length})`,
                      },
                      {
                        id: 'mostrador',
                        label: `Mostrador (${state.menu.filter((i) => i.areaDespacho === 'mostrador').length})`,
                      },
                      {
                        id: 'nevera',
                        label: `Nevera (${state.menu.filter((i) => i.areaDespacho === 'nevera').length})`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroAreaCarta(f.id)}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                        filtroAreaCarta === f.id
                          ? 'bg-white dark:bg-[#2E1F1B] text-[#2A1A15] dark:text-[#F8F1E6] shadow-xs border border-[#E5D8C8] dark:border-[#432D26]'
                          : 'text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#2A1A15] dark:hover:text-[#F8F1E6]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#E5D8C8]/70 dark:divide-[#432D26]/70 max-h-[380px] overflow-y-auto pr-1">
                {menuFiltradoPorArea.map((item) => (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
                            item.agotado
                              ? 'text-[#8E6D61] dark:text-[#A78D80] line-through'
                              : 'text-[#2A1A15] dark:text-[#F8F1E6]'
                          }`}
                        >
                          {item.nombre}
                        </p>
                        <span className="font-mono-tabular text-[11px] text-[#6B453A] dark:text-[#D8C3B0]">
                          <strong className="text-[#2A1A15] dark:text-[#F8F1E6]">{formatUsd(item.precioUsd)}</strong> ·{' '}
                          {formatBs(usdToBs(item.precioUsd, tasaBcv))} · {AREA_DESPACHO_LABELS[item.areaDespacho]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => abrirEditorMenu(item.id)}
                              className="w-8 h-8 flex items-center justify-center bg-[#FCF8F2] dark:bg-[#2E1F1B] border border-[#E5D8C8] dark:border-[#432D26] rounded-lg text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#CE5A11] dark:hover:text-[#E5BE73] hover:border-[#CE5A11] dark:hover:border-[#E5BE73]"
                              title={`Editar ${item.nombre}`}
                              aria-label={`Editar ${item.nombre}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={state.menu.length <= 1}
                              onClick={() => {
                                if (confirmEliminarProdId === item.id) {
                                  eliminarProducto(item.id);
                                  setConfirmEliminarProdId(null);
                                } else {
                                  setConfirmEliminarProdId(item.id);
                                }
                              }}
                              className={`h-8 px-2 flex items-center justify-center rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-35 ${
                                confirmEliminarProdId === item.id
                                  ? 'bg-[#CE1408] text-white border-[#CE1408]'
                                  : 'bg-[#FCF8F2] dark:bg-[#2E1F1B] border-[#E5D8C8] dark:border-[#432D26] text-[#CE1408] dark:text-[#FCA5A5] hover:bg-[#CE1408]/10'
                              }`}
                              title={
                                confirmEliminarProdId === item.id
                                  ? 'Clic de nuevo para confirmar eliminación'
                                  : `Eliminar ${item.nombre}`
                              }
                              aria-label={`Eliminar ${item.nombre}`}
                            >
                              {confirmEliminarProdId === item.id ? (
                                <span>¿Borrar?</span>
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleAgotado(item.id)}
                          className={`min-h-[32px] px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            item.agotado
                              ? 'bg-[#CE1408]/10 dark:bg-[#CE1408]/20 border-[#CE1408]/35 dark:border-[#CE1408]/50 text-[#CE1408] dark:text-[#FCA5A5]'
                              : 'bg-[#FCF8F2] dark:bg-[#2E1F1B] border-[#E5D8C8] dark:border-[#432D26] text-emerald-700 dark:text-emerald-400 hover:border-[#CE5A11] dark:hover:border-[#E5BE73]'
                          }`}
                        >
                          {item.agotado ? 'Agotado' : 'Disponible'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(['cocina', 'mostrador', 'nevera'] as AreaDespacho[]).map((area) => {
                        const seleccionado = item.areaDespacho === area;
                        return (
                          <button
                            key={area}
                            type="button"
                            onClick={() => cambiarAreaDespacho(item.id, area)}
                            className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                              seleccionado
                                ? area === 'cocina'
                                  ? 'bg-[#CE5A11] text-white border-[#CE5A11]'
                                  : area === 'mostrador'
                                    ? 'bg-[#6B453A] text-white border-[#6B453A] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
                                    : 'bg-sky-700 text-white border-sky-700'
                                : 'bg-[#FCF8F2] dark:bg-[#2E1F1B] text-[#6B453A] dark:text-[#D8C3B0] border-[#E5D8C8] dark:border-[#432D26] hover:border-[#CE5A11] dark:hover:border-[#E5BE73]'
                            }`}
                          >
                            {AREA_DESPACHO_CORTA[area]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Cierre del día */}
            <section
              className={`bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl p-5 space-y-4 ${
                tabMovil === 'cierre' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="border-b border-[#E5D8C8] dark:border-[#432D26] pb-3">
                <h2 className="text-base font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Cierre del Día</h2>
                <p className="text-xs text-[#8E6D61] dark:text-[#A78D80]">
                  Resumen de ventas cobradas en la jornada actual
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#FCF8F2] dark:bg-[#160F0D] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl p-3">
                  <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">Ventas hoy</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-0.5 block">
                    {formatUsd(resumenHoy.totalVentasUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#8E6D61] dark:text-[#A78D80] block">
                    {formatBs(resumenHoy.totalVentasBs)}
                  </span>
                </div>
                <div className="bg-[#FCF8F2] dark:bg-[#160F0D] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl p-3">
                  <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">Pedidos</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-0.5 block">
                    {resumenHoy.cantidad}
                  </span>
                </div>
                <div className="bg-[#FCF8F2] dark:bg-[#160F0D] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl p-3">
                  <span className="block text-[11px] text-[#8E6D61] dark:text-[#A78D80]">Ticket prom.</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#2A1A15] dark:text-[#F8F1E6] mt-0.5 block">
                    {formatUsd(resumenHoy.promedioUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#8E6D61] dark:text-[#A78D80] block">
                    {formatBs(resumenHoy.promedioBs)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs bg-[#FCF8F2] dark:bg-[#160F0D] border border-[#E5D8C8] dark:border-[#432D26] rounded-xl p-3.5">
                <div className="flex justify-between text-[#6B453A] dark:text-[#D8C3B0]">
                  <span>Pago Móvil</span>
                  <span className="font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.pago_movil)} · {formatBs(resumenHoy.porMetodoBs.pago_movil)}
                  </span>
                </div>
                <div className="flex justify-between text-[#6B453A] dark:text-[#D8C3B0]">
                  <span>Tarjeta (Punto de Venta)</span>
                  <span className="font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.tarjeta)} · {formatBs(resumenHoy.porMetodoBs.tarjeta)}
                  </span>
                </div>
                <div className="flex justify-between text-[#6B453A] dark:text-[#D8C3B0]">
                  <span>Biopago</span>
                  <span className="font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.biopago)} · {formatBs(resumenHoy.porMetodoBs.biopago)}
                  </span>
                </div>
                <div className="flex justify-between text-[#6B453A] dark:text-[#D8C3B0]">
                  <span>Efectivo</span>
                  <span className="font-mono-tabular font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.efectivo)} · {formatBs(resumenHoy.porMetodoBs.efectivo)}
                  </span>
                </div>
              </div>

              {errorCierre && (
                <div className="bg-[#CE1408]/10 dark:bg-[#CE1408]/15 border border-[#CE1408]/35 dark:border-[#CE1408]/50 rounded-xl p-3 text-xs text-[#CE1408] dark:text-[#FCA5A5] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorCierre}</span>
                </div>
              )}

              {cierreExitoMsg && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-3 text-xs text-emerald-800 dark:text-emerald-300">
                  {cierreExitoMsg}
                </div>
              )}

              {!state.jornadaCerrada ? (
                <button
                  type="button"
                  onClick={handleCerrarDia}
                  className="w-full min-h-[46px] bg-[#6B453A] text-white hover:bg-[#53342B] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#d6ad5f] text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar día y guardar resumen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={iniciarNuevaJornada}
                  className="w-full min-h-[46px] bg-[#CE5A11] text-white text-xs font-semibold rounded-xl hover:bg-[#B24B0C] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Abrir nueva jornada</span>
                </button>
              )}
            </section>

          </div>
        </div>
      </main>

      {/* Modal Rechazar Pedido */}
      {pedidoRechazando && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                Rechazar Pedido {pedidoRechazando.codigo}
              </h3>
              <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] mt-1">
                {getNombreMesa(pedidoRechazando.mesaNumero, state.mesas)} · Se notificará al cliente y se liberará la mesa.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((mot) => (
                <button
                  key={mot}
                  type="button"
                  onClick={() => setMotivoRechazo(mot)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#2E1F1B] text-[#6B453A] dark:text-[#D8C3B0] hover:border-[#CE5A11] dark:hover:border-[#E5BE73]"
                >
                  {mot}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={motivoRechazo}
              onChange={(e) => setMotivoRechazo(e.target.value)}
              placeholder="Escribe el motivo del rechazo para el cliente..."
              className="w-full text-sm px-3 py-2.5 rounded-xl border border-[#E5D8C8] dark:border-[#432D26] bg-[#FCF8F2] dark:bg-[#2E1F1B] text-[#2A1A15] dark:text-[#F8F1E6] focus:outline-none focus:border-[#CE5A11] dark:focus:border-[#E5BE73]"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPedidoRechazando(null)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#2A1A15] dark:hover:text-[#F8F1E6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!motivoRechazo.trim()}
                onClick={confirmarRechazo}
                className="min-h-[42px] px-4 py-2 bg-[#CE1408] text-white text-xs font-semibold rounded-xl hover:bg-[#A61006] disabled:opacity-40 transition-colors"
              >
                Confirmar rechazo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobro */}
      {pedidoCobrando && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#221714] border border-[#E5D8C8] dark:border-[#432D26] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                  Registrar Cobro · {getNombreMesa(pedidoCobrando.mesaNumero, state.mesas)}
                </h3>
                <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0]">
                  Orden {pedidoCobrando.codigo} · Base{' '}
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrando.baseImponibleUsd,
                      pedidoCobrando.baseImponibleBs,
                      pedidoCobrando.tasaBcvAplicada ?? tasaBcv
                    )
                  )}{' '}
                  + IVA{' '}
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrando.ivaUsd,
                      pedidoCobrando.ivaBs,
                      pedidoCobrando.tasaBcvAplicada ?? tasaBcv
                    )
                  )}{' '}
                  ({formatBs(pedidoCobrando.baseImponibleBs)} + {formatBs(pedidoCobrando.ivaBs)})
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="font-mono-tabular text-lg font-bold text-[#2A1A15] dark:text-[#F8F1E6] block">
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrando.totalUsd,
                      pedidoCobrando.totalBs,
                      pedidoCobrando.tasaBcvAplicada ?? tasaBcv
                    )
                  )}
                </span>
                <span className="font-mono-tabular text-xs font-medium text-[#6B453A] dark:text-[#D8C3B0]">
                  {formatBs(pedidoCobrando.totalBs)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6B453A] dark:text-[#D8C3B0]">Método de pago recibido:</p>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    { id: 'pago_movil', label: 'Pago Móvil', icon: Smartphone },
                    { id: 'tarjeta', label: 'Tarjeta (Punto de Venta)', icon: CreditCard },
                    { id: 'biopago', label: 'Biopago', icon: Store },
                    { id: 'efectivo', label: 'Efectivo', icon: Banknote },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const activo = metodoCobro === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMetodoCobro(opt.id)}
                      className={`min-h-[48px] px-4 py-2.5 rounded-xl border flex items-center justify-between text-xs font-semibold transition-colors ${
                        activo
                          ? 'bg-[#CE5A11] text-white border-[#CE5A11]'
                          : 'bg-[#FCF8F2] dark:bg-[#2E1F1B] text-[#2A1A15] dark:text-[#F8F1E6] border-[#E5D8C8] dark:border-[#432D26] hover:border-[#CE5A11] dark:hover:border-[#E5BE73]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{opt.label}</span>
                      </span>
                      {pedidoCobrando.metodoPago === opt.id && (
                        <span className="text-[11px] opacity-90">Elegido por cliente</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPedidoCobrando(null)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#6B453A] dark:text-[#D8C3B0] hover:text-[#2A1A15] dark:hover:text-[#F8F1E6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarCobro}
                className="min-h-[42px] px-5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                Marcar pagado y liberar mesa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Imprimir QR */}
      {qrModalAbierto && (
        <QrPrintModal
          mesas={state.mesas}
          mesaSeleccionada={qrMesa}
          onCambiarSeleccion={setQrMesa}
          onClose={() => setQrModalAbierto(false)}
        />
      )}

      {/* Modal Editar / Sumar / Restar Mesas */}
      {editorMesasAbierto && (
        <MesasEditorModal
          mesas={state.mesas}
          mesaInicialNumero={mesaFocusEditor}
          onAgregarMesa={agregarMesa}
          onActualizarMesa={actualizarMesa}
          onEliminarMesa={eliminarMesa}
          onClose={() => setEditorMesasAbierto(false)}
        />
      )}

      {/* Modal Agregar / Editar / Eliminar Productos de la Carta */}
      {editorMenuAbierto && (
        <MenuEditorModal
          menu={state.menu}
          tasaBcv={tasaBcv}
          productoInicialId={productoFocusEditor}
          onAgregarProducto={agregarProducto}
          onActualizarProducto={actualizarProducto}
          onEliminarProducto={eliminarProducto}
          onClose={() => setEditorMenuAbierto(false)}
        />
      )}

    </div>
  );
}
