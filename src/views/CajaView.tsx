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
  Printer,
  QrCode,
  RefreshCw,
  Smartphone,
  Store,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { FacturaVentaModal } from '../components/FacturaVentaModal';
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
  const [pedidoFacturaModal, setPedidoFacturaModal] = useState<Pedido | null>(null);
  const [facturaPostCobro, setFacturaPostCobro] = useState(false);
  const [ultimoCobroId, setUltimoCobroId] = useState<string | null>(null);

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
    const pagadosOrdenados = [...pagados].sort(
      (a, b) => (b.pagadoEn ?? b.creadoEn) - (a.pagadoEn ?? a.creadoEn)
    );
    return {
      totalVentasBs,
      totalVentasUsd,
      cantidad,
      promedioBs,
      promedioUsd,
      porMetodoBs,
      porMetodoUsd,
      pagadosOrdenados,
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
    const pedidoPagadoSnapshot: Pedido = {
      ...pedidoCobrando,
      estado: 'pagado',
      metodoPago: metodoCobro,
      pagadoEn: Date.now(),
    };
    confirmarPago(pedidoCobrando.id, metodoCobro);
    setUltimoCobroId(pedidoCobrando.id);
    setPedidoCobrando(null);
    setFacturaPostCobro(true);
    setPedidoFacturaModal(pedidoPagadoSnapshot);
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
    <div className="min-h-screen text-[#0F291E] pb-16 transition-colors dark:text-[#F8F1E6]">
      <OperationalHeader
        activePath="/caja"
        onNavigate={(path) => onNavigate(path)}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Título y estado operativo */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-left">
            <p className="text-xs font-semibold text-[#0E5A40] mb-0.5 dark:text-[#E5BE73]">
              Operación de salón
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Caja y Control de Sala
            </h1>
            <p className="text-sm text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
              {state.fechaJornadaISO} ·{' '}
              {state.jornadaCerrada ? 'Jornada cerrada' : 'Jornada abierta'} ·{' '}
              {pedidosEnRevision.length} por revisar · {pedidosListos.length} listos por cobrar
            </p>
          </div>
        </div>

        {/* Aviso rápido tras cobrar un pedido */}
        {ultimoCobroId && (() => {
          const pedidoCobrado = state.pedidos.find((p) => p.id === ultimoCobroId);
          if (!pedidoCobrado) return null;
          return (
            <div className="bg-[#DCFCE7] border border-[#86EFAC] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_2px_8px_-2px_rgba(15,41,30,0.08)] dark:bg-emerald-950/40 dark:border-emerald-700/60 dark:shadow-none">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#047857] dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Cobro registrado:{' '}
                  <strong className="font-mono-tabular">{pedidoCobrado.codigo}</strong> (
                  {getNombreMesa(pedidoCobrado.mesaNumero, state.mesas)} ·{' '}
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrado.totalUsd,
                      pedidoCobrado.totalBs,
                      pedidoCobrado.tasaBcvAplicada ?? tasaBcv
                    )
                  )}
                  )
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFacturaPostCobro(false);
                    setPedidoFacturaModal(pedidoCobrado);
                  }}
                  className="px-3 py-1.5 rounded-[10px] bg-[#0E5A40] hover:bg-[#0A422F] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-emerald-500 dark:text-[#052E16] dark:hover:bg-emerald-400"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir / Enviar factura</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUltimoCobroId(null)}
                  className="p-1.5 rounded-[10px] text-[#047857] hover:bg-[#86EFAC]/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                  aria-label="Ocultar aviso de cobro"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })()}

        {/* Control de Cotización BCV del Día + Ajuste manual */}
        <section className="bg-white border border-[#CBEAD4] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                Tasa BCV del día
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-xl ${
 state.cotizacionBcv?.origen === 'manual'
 ? 'bg-[#FEF9E7] text-[#0F291E] dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]'
 : 'bg-[#E3F6EA] text-[#0E5A40] border border-[#CBEAD4] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#432D26]'
 }`}
              >
                {state.cotizacionBcv?.origen === 'manual' ? 'Ajuste manual' : 'BCV automático'}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono-tabular text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                1 USD = {formatTasaBcv(tasaBcv)}
              </span>
              <span className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {state.cotizacionBcv?.fechaISO || state.fechaJornadaISO} ·{' '}
                {state.cotizacionBcv?.fuenteDetalle || 'BCV Oficial'}
              </span>
            </div>
            {bcvFeedback && (
              <p
                className={`text-xs font-medium ${
 bcvFeedback.tipo === 'ok'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#B91C1C] dark:text-[#FCA5A5]'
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
                  className="w-32 min-h-[40px] px-3 py-1.5 text-xs font-mono-tabular rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
                <button
                  type="button"
                  onClick={handleAplicarTasaManual}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#0E5A40] text-white hover:bg-[#0A422F] rounded-xl transition-colors whitespace-nowrap dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                >
                  Ajustar manual
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={sincronizandoBcv}
              onClick={handleSincronizarBcv}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#ECF9F0] border border-[#CBEAD4] text-[#0F291E] rounded-xl hover:border-[#0E5A40]/60 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoBcv ? 'animate-spin' : ''}`} />
              <span>{sincronizandoBcv ? 'Consultando BCV...' : 'Sincronizar BCV'}</span>
            </button>
          </div>
        </section>

        {/* Aviso bien visible cuando un cliente elige Tarjeta, Biopago o Efectivo */}
        {avisosPagoPresencial.length > 0 && (
          <div className="bg-[#FEF9E7] border border-[#7FD19C] rounded-xl p-4 space-y-3 shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45 dark:shadow-none">
            <div className="flex items-center gap-2.5 text-[#0F291E] dark:text-[#F8F1E6]">
              <AlertCircle className="w-5 h-5 text-[#0E5A40] shrink-0 dark:text-[#E5BE73]" />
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
                    className="bg-white border border-[#FCD34D] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 dark:bg-[#221714] dark:border-[#E5BE73]/40"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-[#FEF9E7] text-[#0F291E] flex items-center justify-center shrink-0 dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#0F291E] dark:text-[#F8F1E6]">
                            {nombreMesa}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-xl bg-[#FEF9E7] text-[#0F291E] dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                            {metodoTag}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                            {formatUsd(
                              getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                            )}{' '}
                            · {formatBs(p.totalBs)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                          {accionTexto}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={state.jornadaCerrada}
                      onClick={() => abrirModalCobro(p)}
                      className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-40 transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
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
          <div className="bg-[#E3F6EA] border border-[#7FD19C] rounded-xl p-4 space-y-3 shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45 dark:shadow-none">
            <div className="flex items-center gap-2.5 text-[#0E5A40] dark:text-[#E5BE73]">
              <Smartphone className="w-5 h-5 text-[#0E5A40] shrink-0 dark:text-[#E5BE73]" />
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
                    className="bg-white border border-[#7FD19C] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 dark:bg-[#221714] dark:border-[#E5BE73]/45"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-[#0F291E] dark:text-[#F8F1E6]">
                          {nombreMesa}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-xl bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]">
                          PAGO MÓVIL REALIZADO
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                          {formatUsd(
                            getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                          )}{' '}
                          · {formatBs(p.totalBs)}
                        </span>
                      </div>
                      <p className="text-xs text-[#0E5A40] mt-0.5 dark:text-[#E5BE73]">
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
                      className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-40 transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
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
          <div className="bg-[#E3F6EA] border border-[#CBEAD4] rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 dark:bg-[#E5BE73]/15 dark:border-[#432D26]">
            <div className="flex items-center gap-3 text-sm text-[#0E5A40] dark:text-[#E5BE73]">
              <Bell className="w-5 h-5 shrink-0 text-[#0E5A40] dark:text-[#E5BE73]" />
              <div>
                <span className="font-semibold">
                  {pedidosListos.length === 1
                    ? `Pedido listo en cocina: ${getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}`
                    : `${pedidosListos.length} pedidos listos para entregar y cobrar`}
                </span>
                <span className="text-xs text-[#0E5A40] block sm:inline sm:ml-2 dark:text-[#E5BE73]">
                  {pedidosListos
                    .map((p) => `${getNombreMesa(p.mesaNumero, state.mesas)} (${p.codigo})`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => abrirModalCobro(pedidosListos[0])}
              className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              Cobrar {getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}
            </button>
          </div>
        )}

        {state.jornadaCerrada && (
          <div className="bg-[#FEF9E7] border border-[#FCD34D] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#3F6250] shrink-0 mt-0.5 dark:text-[#D8C3B0]" />
              <div>
                <p className="text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">Día cerrado y bloqueado</p>
                <p className="text-xs text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                  No se aceptan nuevos pedidos ni cobros hasta iniciar una nueva jornada.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={iniciarNuevaJornada}
              className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-2 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              <Unlock className="w-4 h-4" />
              <span>Iniciar nueva jornada</span>
            </button>
          </div>
        )}

        {/* Selector de subsecciones en móvil/tablet */}
        <div className="flex lg:hidden items-center gap-1 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl overflow-x-auto dark:bg-[#2E1F1B] dark:border-[#432D26]">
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
              className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
 tabMovil === t.id
 ? 'bg-white text-[#0F291E] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#221714] dark:text-[#F8F1E6] dark:shadow-none'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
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
            <section className="bg-white border border-[#CBEAD4] rounded-2xl p-5 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
              <div className="flex items-center justify-between border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
                <div>
                  <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Bandeja de Entrantes
                  </h2>
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    Requieren aprobación de caja para pasar a cocina
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                  {pedidosEnRevision.length}
                </span>
              </div>

              {pedidosEnRevision.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#3F6250] dark:text-[#D8C3B0]">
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
                        className="border border-[#CBEAD4] rounded-xl p-4 bg-[#ECF9F0] space-y-3 dark:border-[#432D26] dark:bg-[#2E1F1B]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-display font-bold text-[#0F291E] text-base dark:text-[#F8F1E6]">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#3F6250] dark:text-[#D8C3B0]">·</span>
                            <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#3F6250] dark:text-[#D8C3B0]">·</span>
                            <span className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                              {formatHora(pedido.creadoEn)}
                            </span>
                            {!requiereCocina && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-xl bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]">
                                Sin cocina · Mostrador / Nevera
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#0F291E] block dark:text-[#F8F1E6]">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <ul className="space-y-1.5 text-sm border-y border-[#CBEAD4] py-2.5 dark:border-[#432D26]">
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
                                  <span className="text-[#0F291E] dark:text-[#F8F1E6]">{item.nombre}</span>
                                  <span
                                    className={`ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-xl ${
 area === 'cocina'
 ? 'bg-[#FEF9E7] text-[#0F291E] dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]'
 : area === 'mostrador'
 ? 'bg-[#ECF9F0] text-[#3F6250] dark:bg-[#2E1F1B] dark:text-[#D8C3B0]'
 : 'bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
 }`}
                                  >
                                    {AREA_DESPACHO_CORTA[area]}
                                  </span>
                                  {item.nota && (
                                    <span className="block text-xs text-[#0E5A40] pl-5 dark:text-[#E5BE73]">
                                      Nota: {item.nota}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-mono-tabular text-xs font-semibold text-[#0F291E] block dark:text-[#F8F1E6]">
                                    {formatUsd(unitUsd * item.cantidad)}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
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
                            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-white border border-[#FECACA] rounded-xl hover:bg-[#FEE2E2] disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:text-[#FCA5A5] dark:bg-[#221714] dark:border-[#CE1408]/45 dark:hover:bg-[#CE1408]/25"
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
 ? 'bg-[#0E5A40] hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]'
 : 'bg-[#0E5A40] hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]'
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
            <section className="bg-white border border-[#CBEAD4] rounded-2xl p-5 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
              <div className="flex items-center justify-between border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
                <div>
                  <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Pedidos Aprobados y Cobro
                  </h2>
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    Seguimiento en cocina y confirmación de pago
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  {pedidosActivosAprobados.length}
                </span>
              </div>

              {pedidosActivosAprobados.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#3F6250] dark:text-[#D8C3B0]">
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
 ? 'bg-[#E3F6EA] border-[#CBEAD4] dark:bg-[#E5BE73]/15 dark:border-[#432D26]'
 : 'bg-[#ECF9F0] border-[#CBEAD4] dark:bg-[#2E1F1B] dark:border-[#432D26]'
 }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-display font-bold text-base text-[#0F291E] dark:text-[#F8F1E6]">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#3F6250] dark:text-[#D8C3B0]">·</span>
                            <span className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#3F6250] dark:text-[#D8C3B0]">·</span>
                            <span
                              className={`text-xs font-semibold ${
 estaListo
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#0E5A40] dark:text-[#E5BE73]'
 }`}
                            >
                              {estaListo
                                ? 'Listo · Por cobrar'
                                : ESTADO_PEDIDO_LABELS[pedido.estado]}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#0F291E] block dark:text-[#F8F1E6]">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs text-[#3F6250] flex flex-wrap gap-x-3 gap-y-1 dark:text-[#D8C3B0]">
                          {pedido.items.map((it, i) => {
                            const area = resolveAreaDespacho(it, state.menu);
                            return (
                              <span key={`${it.menuItemId}-${i}`} className="inline-flex items-center gap-1">
                                <strong className="font-mono-tabular text-[#0F291E] dark:text-[#F8F1E6]">{it.cantidad}×</strong> {it.nombre}
                                <span className="text-[10px] text-[#3F6250] dark:text-[#D8C3B0]">
                                  ({AREA_DESPACHO_CORTA[area]})
                                </span>
                              </span>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                          <div className="text-xs">
                            {pedido.metodoPago === 'tarjeta' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F291E] bg-[#FEF9E7] border border-[#FCD34D] px-2.5 py-1 rounded-xl dark:text-[#F8F1E6] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Tarjeta — Llevar Punto de Venta</span>
                              </span>
                            ) : pedido.metodoPago === 'biopago' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F291E] bg-[#FEF9E7] border border-[#FCD34D] px-2.5 py-1 rounded-xl dark:text-[#F8F1E6] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
                                <Store className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Biopago en caja</span>
                              </span>
                            ) : pedido.metodoPago === 'efectivo' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F291E] bg-[#FEF9E7] border border-[#FCD34D] px-2.5 py-1 rounded-xl dark:text-[#F8F1E6] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
                                <Banknote className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Pago en Efectivo</span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' && pedido.pagoMovilNotificado ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0E5A40] bg-[#E3F6EA] border border-[#7FD19C] px-2.5 py-1 rounded-xl dark:text-[#E5BE73] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45">
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Pago Móvil notificado
                                  {pedido.pagoMovilReferencia ? ` · Ref. #${pedido.pagoMovilReferencia}` : ''}
                                </span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' ? (
                              <span className="text-[#3F6250] dark:text-[#D8C3B0]">
                                Cliente eligió <strong className="text-[#0F291E] dark:text-[#F8F1E6]">{METODO_PAGO_LABELS[pedido.metodoPago]}</strong> (esperando aviso de pago)
                              </span>
                            ) : (
                              <span className="text-[#3F6250] dark:text-[#D8C3B0]">Método de pago aún no seleccionado por cliente</span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFacturaPostCobro(false);
                                setPedidoFacturaModal(pedido);
                              }}
                              className="min-h-[42px] px-3 py-2 text-xs font-semibold rounded-[10px] border border-[#CBEAD4] bg-white text-[#0F291E] hover:bg-[#E3F6EA] hover:border-[#0E5A40]/60 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B] dark:hover:border-[#E5BE73]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Factura</span>
                            </button>
                            <button
                              type="button"
                              disabled={state.jornadaCerrada}
                              onClick={() => abrirModalCobro(pedido)}
                              className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px] transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                                estaListo
                                  ? 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]'
                                  : 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Cobrar y liberar mesa</span>
                            </button>
                          </div>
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
              className={`bg-white border border-[#CBEAD4] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] rounded-2xl p-5 space-y-4 ${
 tabMovil === 'mesas' ? 'block' : 'hidden lg:block'
 }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
                <div>
                  <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Salón ({state.mesas.length} {state.mesas.length === 1 ? 'Mesa' : 'Mesas'}) y QR
                  </h2>
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    Suma, resta o renombra mesas · Se liberan al cobrar
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {isAdmin && (
                    <>
                      <div className="inline-flex items-center border border-[#CBEAD4] rounded-xl bg-[#ECF9F0] p-0.5 dark:border-[#432D26] dark:bg-[#2E1F1B]">
                        <button
                          type="button"
                          onClick={handleRestarMesaRapido}
                          disabled={state.mesas.length <= 1}
                          className="w-8 h-8 flex items-center justify-center rounded-xl text-[#0F291E] hover:bg-white disabled:opacity-35 transition-colors dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B]"
                          title="Restar última mesa"
                          aria-label="Restar una mesa"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-tabular text-xs font-bold px-2 text-[#0F291E] dark:text-[#F8F1E6]">
                          {state.mesas.length}
                        </span>
                        <button
                          type="button"
                          onClick={handleSumarMesaRapido}
                          className="w-8 h-8 flex items-center justify-center rounded-xl text-[#0F291E] hover:bg-white transition-colors dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B]"
                          title="Sumar una mesa nueva"
                          aria-label="Sumar una mesa"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => abrirEditorMesas(null)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#0F291E] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl hover:border-[#0E5A40]/60 inline-flex items-center gap-1.5 whitespace-nowrap dark:text-[#F8F1E6] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:hover:border-[#E5BE73]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => abrirQrDeMesa('todas')}
                    className="text-xs font-semibold text-[#0E5A40] hover:underline px-1.5 whitespace-nowrap dark:text-[#E5BE73]"
                  >
                    QRs
                  </button>
                </div>
              </div>

              {errorMesas && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 text-xs text-[#B91C1C] flex items-start gap-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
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
                          ? 'bg-[#FEF9E7] border-[#FCD34D] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40'
                          : 'bg-[#DCFCE7] border-[#86EFAC] dark:bg-[#2E1F1B] dark:border-[#432D26]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#0F291E] truncate dark:text-[#F8F1E6]">
                          {nombreMesa}
                        </span>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            ocupada
                              ? 'text-[#92400E] dark:text-[#E5BE73]'
                              : 'text-[#047857] dark:text-[#E5BE73]'
                          }`}
                        >
                          {ocupada ? 'Ocupada' : 'Libre'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#3F6250] mt-0.5 truncate dark:text-[#D8C3B0]">
                        {mesa.zona} · {mesa.capacidad} pers.
                      </p>

                      <div className="flex items-center gap-1 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/mesa/${mesa.numero}`, { fromCajaDemo: true })}
                          className="flex-1 min-h-[34px] px-2 py-1 text-[11px] font-medium bg-white border border-[#CBEAD4] rounded-xl text-[#0F291E] hover:border-[#0E5A40]/60 transition-colors whitespace-nowrap truncate dark:bg-[#221714] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73]"
                          title={`Abrir vista cliente de ${nombreMesa}`}
                        >
                          Vista cliente
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => abrirEditorMesas(mesa.numero)}
                            className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#CBEAD4] rounded-xl text-[#3F6250] hover:text-[#0E5A40] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73]"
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
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#CBEAD4] rounded-xl text-[#3F6250] hover:text-[#0F291E] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]"
                          title={`Abrir ${nombreMesa} en otra pestaña`}
                          aria-label={`Abrir ${nombreMesa} en otra pestaña`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => abrirQrDeMesa(mesa.numero)}
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#CBEAD4] rounded-xl text-[#3F6250] hover:text-[#0E5A40] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73]"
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
              className={`bg-white border border-[#CBEAD4] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] rounded-2xl p-5 space-y-3 ${
 tabMovil === 'carta' ? 'block' : 'hidden lg:block'
 }`}
            >
              <div className="border-b border-[#CBEAD4] pb-3 space-y-2.5 dark:border-[#432D26]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      Carta: Productos, Áreas y Agotados
                    </h2>
                    <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                      Agrega, edita o elimina platos y define su área de despacho
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => abrirEditorMenu(null)}
                      className="min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#0E5A40] text-white rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nuevo producto</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl overflow-x-auto dark:bg-[#2E1F1B] dark:border-[#432D26]">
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
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
 filtroAreaCarta === f.id
 ? 'bg-white text-[#0F291E] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] border border-[#CBEAD4] dark:bg-[#221714] dark:text-[#F8F1E6] dark:shadow-none dark:border-[#432D26]'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#D7EFE0] max-h-[380px] overflow-y-auto pr-1 dark:divide-[#432D26]/70">
                {menuFiltradoPorArea.map((item) => (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
 item.agotado
 ? 'text-[#3F6250] line-through dark:text-[#D8C3B0]'
 : 'text-[#0F291E] dark:text-[#F8F1E6]'
 }`}
                        >
                          {item.nombre}
                        </p>
                        <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                          <strong className="text-[#0F291E] dark:text-[#F8F1E6]">{formatUsd(item.precioUsd)}</strong> ·{' '}
                          {formatBs(usdToBs(item.precioUsd, tasaBcv))} · {AREA_DESPACHO_LABELS[item.areaDespacho]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => abrirEditorMenu(item.id)}
                              className="w-8 h-8 flex items-center justify-center bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl text-[#3F6250] hover:text-[#0E5A40] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73] dark:hover:border-[#E5BE73]"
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
                              className={`h-8 px-2 flex items-center justify-center rounded-xl border text-[11px] font-semibold transition-colors disabled:opacity-35 ${
 confirmEliminarProdId === item.id
 ? 'bg-[#DC2626] text-white border-[#FECACA] dark:bg-[#CE1408] dark:border-[#CE1408]/45'
 : 'bg-[#ECF9F0] border-[#CBEAD4] text-[#B91C1C] hover:bg-[#FEE2E2] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#FCA5A5] dark:hover:bg-[#CE1408]/25'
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
                          className={`min-h-[32px] px-2.5 py-1 text-[11px] font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
 item.agotado
 ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]'
 : 'bg-[#ECF9F0] border-[#CBEAD4] text-[#0E5A40] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#E5BE73] dark:hover:border-[#E5BE73]'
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
                            className={`py-1.5 px-2 text-[11px] font-semibold rounded-xl border transition-colors whitespace-nowrap ${
 seleccionado
 ? area === 'cocina'
 ? 'bg-[#0E5A40] text-white border-[#7FD19C] dark:bg-[#CE5A11] dark:border-[#E5BE73]/45'
 : area === 'mostrador'
 ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#0E5A40] text-white border-[#7FD19C] dark:bg-[#CE5A11] dark:border-[#E5BE73]/45'
 : 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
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
              className={`bg-white border border-[#CBEAD4] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] rounded-2xl p-5 space-y-4 ${
 tabMovil === 'cierre' ? 'block' : 'hidden lg:block'
 }`}
            >
              <div className="border-b border-[#CBEAD4] pb-3 dark:border-[#432D26]">
                <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">Cierre del Día</h2>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  Resumen de ventas cobradas en la jornada actual
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Ventas hoy</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#0F291E] mt-0.5 block dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.totalVentasUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#3F6250] block dark:text-[#D8C3B0]">
                    {formatBs(resumenHoy.totalVentasBs)}
                  </span>
                </div>
                <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Pedidos</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#0F291E] mt-0.5 block dark:text-[#F8F1E6]">
                    {resumenHoy.cantidad}
                  </span>
                </div>
                <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Ticket prom.</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#0F291E] mt-0.5 block dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.promedioUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#3F6250] block dark:text-[#D8C3B0]">
                    {formatBs(resumenHoy.promedioBs)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3.5 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>Pago Móvil</span>
                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.pago_movil)} · {formatBs(resumenHoy.porMetodoBs.pago_movil)}
                  </span>
                </div>
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>Tarjeta (Punto de Venta)</span>
                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.tarjeta)} · {formatBs(resumenHoy.porMetodoBs.tarjeta)}
                  </span>
                </div>
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>Biopago</span>
                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.biopago)} · {formatBs(resumenHoy.porMetodoBs.biopago)}
                  </span>
                </div>
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>Efectivo</span>
                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatUsd(resumenHoy.porMetodoUsd.efectivo)} · {formatBs(resumenHoy.porMetodoBs.efectivo)}
                  </span>
                </div>
              </div>

              {errorCierre && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3 text-xs text-[#B91C1C] flex items-start gap-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorCierre}</span>
                </div>
              )}

              {cierreExitoMsg && (
                <div className="bg-[#E3F6EA] border border-[#CBEAD4] rounded-xl p-3 text-xs text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:border-[#432D26] dark:text-[#E5BE73]">
                  {cierreExitoMsg}
                </div>
              )}

              {!state.jornadaCerrada ? (
                <button
                  type="button"
                  onClick={handleCerrarDia}
                  className="w-full min-h-[46px] bg-[#0E5A40] text-white hover:bg-[#0A422F] text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar día y guardar resumen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={iniciarNuevaJornada}
                  className="w-full min-h-[46px] bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Abrir nueva jornada</span>
                </button>
              )}
              {resumenHoy.pagadosOrdenados.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      Facturas cobradas hoy ({resumenHoy.pagadosOrdenados.length})
                    </span>
                    <span className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                      55–80 mm / WhatsApp / Correo
                    </span>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-[#D7EFE0] border border-[#CBEAD4] rounded-xl bg-white dark:divide-[#432D26]/70 dark:border-[#432D26] dark:bg-[#2E1F1B]">
                    {resumenHoy.pagadosOrdenados.slice(0, 12).map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-tabular font-bold text-[#0F291E] truncate dark:text-[#F8F1E6]">
                            {p.codigo}{' '}
                            <span className="font-sans font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                              · {getNombreMesa(p.mesaNumero, state.mesas)}
                            </span>
                          </p>
                          <p className="text-[11px] font-mono-tabular text-[#3F6250] dark:text-[#A78D80]">
                            {formatHora(p.pagadoEn ?? p.creadoEn)} ·{' '}
                            {formatUsd(
                              getValorUsdSeguro(
                                p.totalUsd,
                                p.totalBs,
                                p.tasaBcvAplicada ?? tasaBcv
                              )
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFacturaPostCobro(false);
                            setPedidoFacturaModal(p);
                          }}
                          className="shrink-0 px-2.5 py-1.5 rounded-[10px] border border-[#CBEAD4] bg-[#ECF9F0] text-[#0E5A40] hover:bg-[#D4F0DE] text-[11px] font-semibold inline-flex items-center gap-1 dark:border-[#432D26] dark:bg-[#221714] dark:text-[#E5BE73] dark:hover:border-[#E5BE73]"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Factura</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

          </div>
        </div>
      </main>

      {/* Modal Rechazar Pedido */}
      {pedidoRechazando && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div>
              <h3 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                Rechazar Pedido {pedidoRechazando.codigo}
              </h3>
              <p className="text-xs text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
                {getNombreMesa(pedidoRechazando.mesaNumero, state.mesas)} · Se notificará al cliente y se liberará la mesa.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((mot) => (
                <button
                  key={mot}
                  type="button"
                  onClick={() => setMotivoRechazo(mot)}
                  className="text-xs px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#3F6250] hover:border-[#0E5A40]/60 dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:hover:border-[#E5BE73]"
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
              className="w-full text-sm px-3 py-2.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPedidoRechazando(null)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!motivoRechazo.trim()}
                onClick={confirmarRechazo}
                className="min-h-[42px] px-4 py-2 bg-[#DC2626] text-white text-xs font-semibold rounded-xl hover:bg-[#B91C1C] disabled:opacity-40 transition-colors dark:bg-[#CE1408] dark:hover:bg-[#A61006]"
              >
                Confirmar rechazo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobro */}
      {pedidoCobrando && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Registrar Cobro · {getNombreMesa(pedidoCobrando.mesaNumero, state.mesas)}
                </h3>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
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
                <span className="font-mono-tabular text-lg font-bold text-[#0F291E] block dark:text-[#F8F1E6]">
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrando.totalUsd,
                      pedidoCobrando.totalBs,
                      pedidoCobrando.tasaBcvAplicada ?? tasaBcv
                    )
                  )}
                </span>
                <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                  {formatBs(pedidoCobrando.totalBs)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#3F6250] dark:text-[#D8C3B0]">Método de pago recibido:</p>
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
 ? 'bg-[#0E5A40] text-white border-[#7FD19C] dark:bg-[#CE5A11] dark:border-[#E5BE73]/45'
 : 'bg-[#ECF9F0] text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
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

            <p className="text-[11px] text-[#3F6250] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl px-3 py-2 dark:text-[#D8C3B0] dark:bg-[#2E1F1B] dark:border-[#432D26]">
              Al confirmar el cobro, se abrirá la factura para imprimir (55–80 mm) o enviarla como imagen PNG por WhatsApp o correo.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const p = pedidoCobrando;
                  setPedidoCobrando(null);
                  setFacturaPostCobro(false);
                  setPedidoFacturaModal(p);
                }}
                className="min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] bg-white text-[#0E5A40] hover:bg-[#E3F6EA] inline-flex items-center gap-1.5 whitespace-nowrap dark:border-[#432D26] dark:bg-[#221714] dark:text-[#E5BE73] dark:hover:bg-[#2E1F1B]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Ver factura</span>
              </button>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setPedidoCobrando(null)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={ejecutarCobro}
                  className="min-h-[42px] px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Marcar pagado y liberar mesa
                </button>
              </div>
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

      {/* Modal Imprimir / Enviar Factura de Venta (55-80mm, imagen PNG, WhatsApp, Correo) */}
      {pedidoFacturaModal && (
        <FacturaVentaModal
          pedido={pedidoFacturaModal}
          nombreRestaurante={state.nombreRestaurante}
          mesas={state.mesas}
          tasaBcvFallback={tasaBcv}
          datosNegocio={state.datosPagoMovil}
          justoDespuesDeCobro={facturaPostCobro}
          onClose={() => {
            setPedidoFacturaModal(null);
            setFacturaPostCobro(false);
          }}
        />
      )}

    </div>
  );
}
