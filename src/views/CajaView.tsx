import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Bell,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Download,
  ExternalLink,
  Lock,
  Minus,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Shield,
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
import { StaffManagerModal } from '../components/StaffManagerModal';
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
    reiniciarSistemaDesdeCero,
  } = useRestaurantStore();
  const { user, downloadBackup } = useAuth();
  const isAdmin = user?.rol === 'admin';

  const [tabMovil, setTabMovil] = useState<'pedidos' | 'mesas' | 'carta' | 'cierre'>('pedidos');
  const [filtroAreaCarta, setFiltroAreaCarta] = useState<'todas' | AreaDespacho>('todas');
  const [editorMenuAbierto, setEditorMenuAbierto] = useState(false);
  const [productoFocusEditor, setProductoFocusEditor] = useState<string | null>(null);
  const [confirmEliminarProdId, setConfirmEliminarProdId] = useState<string | null>(null);
  const [staffModalAbierto, setStaffModalAbierto] = useState(false);
  const [descargandoBackup, setDescargandoBackup] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);
  const [modalReinicioAbierto, setModalReinicioAbierto] = useState(false);
  const [reiniciarIncluirCartaMesas, setReiniciarIncluirCartaMesas] = useState(false);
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

  const handleDescargarRespaldo = async () => {
    setAdminFeedback(null);
    setDescargandoBackup(true);
    const res = await downloadBackup();
    setDescargandoBackup(false);
    if (!res.ok) {
      setAdminFeedback({ tipo: 'err', msg: res.error });
    } else {
      setAdminFeedback({ tipo: 'ok', msg: 'Copia de seguridad SQLite (.db) descargada.' });
    }
  };

  const handleConfirmarReinicioDesdeCero = () => {
    reiniciarSistemaDesdeCero(reiniciarIncluirCartaMesas);
    setModalReinicioAbierto(false);
    setReiniciarIncluirCartaMesas(false);
    setAdminFeedback({
      tipo: 'ok',
      msg: 'Sistema reiniciado desde cero. Pedidos e historial borrados.',
    });
  };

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

  const primeraMesa = state.mesas[0];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917] pb-16">
      <OperationalHeader
        activePath="/caja"
        onNavigate={(path) => onNavigate(path)}
        primaryActionLabel="Imprimir QRs"
        onPrimaryAction={() => abrirQrDeMesa('todas')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Título y estado operativo */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1C1917]">
              Caja y Control de Sala
            </h1>
            <p className="text-sm text-[#57534E] mt-1">
              {state.fechaJornadaISO} ·{' '}
              {state.jornadaCerrada ? 'Jornada cerrada' : 'Jornada abierta'} ·{' '}
              {pedidosEnRevision.length} por revisar · {pedidosListos.length} listos por cobrar
            </p>
          </div>

          <div className="flex items-center gap-2">
            {primeraMesa && (
              <button
                type="button"
                onClick={() => onNavigate(`/mesa/${primeraMesa.numero}`, { fromCajaDemo: true })}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white border border-[#E4E0D8] rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                title="Probar la vista del cliente desde este dispositivo"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir vista cliente ({getNombreMesa(primeraMesa)})</span>
              </button>
            )}
          </div>
        </div>

        {/* Control de Cotización BCV del Día + Ajuste manual */}
        <section className="bg-white border border-[#E4E0D8] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#78716C]">
                Tasa BCV del día
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  state.cotizacionBcv?.origen === 'manual'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]'
                }`}
              >
                {state.cotizacionBcv?.origen === 'manual' ? 'Ajuste manual' : 'BCV automático'}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono-tabular text-xl font-bold text-[#1C1917]">
                1 USD = {formatTasaBcv(tasaBcv)}
              </span>
              <span className="text-xs text-[#78716C]">
                {state.cotizacionBcv?.fechaISO || state.fechaJornadaISO} ·{' '}
                {state.cotizacionBcv?.fuenteDetalle || 'BCV Oficial'}
              </span>
            </div>
            {bcvFeedback && (
              <p
                className={`text-xs font-medium ${
                  bcvFeedback.tipo === 'ok' ? 'text-[#15803D]' : 'text-[#DC2626]'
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
                  className="w-32 min-h-[40px] px-3 py-1.5 text-xs font-mono-tabular rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
                <button
                  type="button"
                  onClick={handleAplicarTasaManual}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#1C1917] text-white rounded-xl hover:bg-[#44403C] transition-colors whitespace-nowrap"
                >
                  Ajustar manual
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={sincronizandoBcv}
              onClick={handleSincronizarBcv}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#FAF9F6] border border-[#E4E0D8] text-[#1C1917] rounded-xl hover:border-[#B45309] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoBcv ? 'animate-spin' : ''}`} />
              <span>{sincronizandoBcv ? 'Consultando BCV...' : 'Sincronizar BCV'}</span>
            </button>
          </div>
        </section>

        {/* Aviso bien visible cuando un cliente elige Tarjeta, Biopago o Efectivo */}
        {avisosPagoPresencial.length > 0 && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2.5 text-amber-950">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0" />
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
                    className="bg-white border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#1C1917]">
                            {nombreMesa}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-200 text-amber-950">
                            {metodoTag}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#1C1917]">
                            {formatUsd(
                              getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                            )}{' '}
                            · {formatBs(p.totalBs)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-amber-900 mt-0.5">
                          {accionTexto}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={state.jornadaCerrada}
                      onClick={() => abrirModalCobro(p)}
                      className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] disabled:opacity-40 transition-colors whitespace-nowrap"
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
          <div className="bg-sky-50 border-2 border-sky-400 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2.5 text-sky-950">
              <Smartphone className="w-5 h-5 text-sky-700 shrink-0" />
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
                    className="bg-white border border-sky-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-[#1C1917]">
                          {nombreMesa}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-900">
                          PAGO MÓVIL REALIZADO
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#1C1917]">
                          {formatUsd(
                            getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaBcv)
                          )}{' '}
                          · {formatBs(p.totalBs)}
                        </span>
                      </div>
                      <p className="text-xs text-sky-900 mt-0.5">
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
                      className="min-h-[40px] px-4 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-xl hover:bg-[#166534] disabled:opacity-40 transition-colors whitespace-nowrap"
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
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-[#166534]">
              <Bell className="w-5 h-5 shrink-0" />
              <div>
                <span className="font-semibold">
                  {pedidosListos.length === 1
                    ? `Pedido listo en cocina: ${getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}`
                    : `${pedidosListos.length} pedidos listos para entregar y cobrar`}
                </span>
                <span className="text-xs text-[#15803D] block sm:inline sm:ml-2">
                  {pedidosListos
                    .map((p) => `${getNombreMesa(p.mesaNumero, state.mesas)} (${p.codigo})`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => abrirModalCobro(pedidosListos[0])}
              className="min-h-[40px] px-4 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-xl hover:bg-[#166534] transition-colors whitespace-nowrap"
            >
              Cobrar {getNombreMesa(pedidosListos[0].mesaNumero, state.mesas)}
            </button>
          </div>
        )}

        {state.jornadaCerrada && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-950">Día cerrado y bloqueado</p>
                <p className="text-xs text-amber-800 mt-0.5">
                  No se aceptan nuevos pedidos ni cobros hasta iniciar una nueva jornada.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={iniciarNuevaJornada}
              className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Unlock className="w-4 h-4" />
              <span>Iniciar nueva jornada</span>
            </button>
          </div>
        )}

        {/* Selector de subsecciones en móvil/tablet */}
        <div className="flex lg:hidden items-center gap-1 p-1 bg-[#EFECE6] rounded-xl overflow-x-auto">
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
                tabMovil === t.id ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57534E]'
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
            <section className="bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1C1917]">
                    Bandeja de Entrantes
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Requieren aprobación de caja para pasar a cocina
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#B45309]">
                  {pedidosEnRevision.length}
                </span>
              </div>

              {pedidosEnRevision.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#78716C]">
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
                        className="border border-[#E4E0D8] rounded-xl p-4 bg-[#FAF9F6] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-display font-bold text-[#1C1917] text-base">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                            <span className="font-mono-tabular text-xs font-medium text-[#57534E]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                            <span className="text-xs text-[#78716C]">
                              {formatHora(pedido.creadoEn)}
                            </span>
                            {!requiereCocina && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-sky-100 text-sky-900">
                                Sin cocina · Mostrador / Nevera
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#1C1917] block">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#57534E]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <ul className="space-y-1.5 text-sm border-y border-[#E4E0D8] py-2.5">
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
                                  <span className="text-[#1C1917]">{item.nombre}</span>
                                  <span
                                    className={`ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                      area === 'cocina'
                                        ? 'bg-amber-100 text-amber-900'
                                        : area === 'mostrador'
                                          ? 'bg-stone-200 text-stone-800'
                                          : 'bg-sky-100 text-sky-900'
                                    }`}
                                  >
                                    {AREA_DESPACHO_CORTA[area]}
                                  </span>
                                  {item.nota && (
                                    <span className="block text-xs text-[#B45309] pl-5">
                                      Nota: {item.nota}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-mono-tabular text-xs font-semibold text-[#1C1917] block">
                                    {formatUsd(unitUsd * item.cantidad)}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-[#78716C]">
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
                            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#DC2626] bg-white border border-red-200 rounded-xl hover:bg-red-50 disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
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
                                ? 'bg-[#B45309] hover:bg-[#92400E]'
                                : 'bg-[#15803D] hover:bg-[#166534]'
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
            <section className="bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1C1917]">
                    Pedidos Aprobados y Cobro
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Seguimiento en cocina y confirmación de pago
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#1C1917]">
                  {pedidosActivosAprobados.length}
                </span>
              </div>

              {pedidosActivosAprobados.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#78716C]">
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
                            ? 'bg-[#F0FDF4] border-[#86EFAC]'
                            : 'bg-[#FAF9F6] border-[#E4E0D8]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-display font-bold text-base text-[#1C1917]">
                              {getNombreMesa(pedido.mesaNumero, state.mesas)}
                            </span>
                            <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                            <span className="font-mono-tabular text-xs text-[#57534E]">
                              {pedido.codigo}
                            </span>
                            <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                            <span
                              className={`text-xs font-semibold ${
                                estaListo ? 'text-[#15803D]' : 'text-[#B45309]'
                              }`}
                            >
                              {estaListo
                                ? 'Listo · Por cobrar'
                                : ESTADO_PEDIDO_LABELS[pedido.estado]}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono-tabular text-base font-bold text-[#1C1917] block">
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedido.totalUsd,
                                  pedido.totalBs,
                                  pedido.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                            </span>
                            <span className="font-mono-tabular text-xs text-[#57534E]">
                              {formatBs(pedido.totalBs)}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs text-[#57534E] flex flex-wrap gap-x-3 gap-y-1">
                          {pedido.items.map((it, i) => {
                            const area = resolveAreaDespacho(it, state.menu);
                            return (
                              <span key={`${it.menuItemId}-${i}`} className="inline-flex items-center gap-1">
                                <strong className="font-mono-tabular">{it.cantidad}×</strong> {it.nombre}
                                <span className="text-[10px] text-[#78716C]">
                                  ({AREA_DESPACHO_CORTA[area]})
                                </span>
                              </span>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/5">
                          <div className="text-xs">
                            {pedido.metodoPago === 'tarjeta' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg">
                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Tarjeta — Llevar Punto de Venta</span>
                              </span>
                            ) : pedido.metodoPago === 'biopago' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg">
                                <Store className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Biopago en caja</span>
                              </span>
                            ) : pedido.metodoPago === 'efectivo' ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg">
                                <Banknote className="w-3.5 h-3.5 shrink-0" />
                                <span>AVISO: Pago en Efectivo</span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' && pedido.pagoMovilNotificado ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-sky-950 bg-sky-100 border border-sky-300 px-2.5 py-1 rounded-lg">
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Pago Móvil notificado
                                  {pedido.pagoMovilReferencia ? ` · Ref. #${pedido.pagoMovilReferencia}` : ''}
                                </span>
                              </span>
                            ) : pedido.metodoPago === 'pago_movil' ? (
                              <span className="text-[#57534E]">
                                Cliente eligió <strong className="text-[#1C1917]">{METODO_PAGO_LABELS[pedido.metodoPago]}</strong> (esperando aviso de pago)
                              </span>
                            ) : (
                              <span className="text-[#57534E]">Método de pago aún no seleccionado por cliente</span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={state.jornadaCerrada}
                            onClick={() => abrirModalCobro(pedido)}
                            className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                              estaListo
                                ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                                : 'bg-[#1C1917] text-white hover:bg-[#44403C]'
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
              className={`bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-4 ${
                tabMovil === 'mesas' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#1C1917]">
                    Salón ({state.mesas.length} {state.mesas.length === 1 ? 'Mesa' : 'Mesas'}) y QR
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Suma, resta o renombra mesas · Se liberan al cobrar
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {isAdmin && (
                    <>
                      <div className="inline-flex items-center border border-[#E4E0D8] rounded-xl bg-[#FAF9F6] p-0.5">
                        <button
                          type="button"
                          onClick={handleRestarMesaRapido}
                          disabled={state.mesas.length <= 1}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#1C1917] hover:bg-white disabled:opacity-35 transition-colors"
                          title="Restar última mesa"
                          aria-label="Restar una mesa"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-tabular text-xs font-bold px-2 text-[#1C1917]">
                          {state.mesas.length}
                        </span>
                        <button
                          type="button"
                          onClick={handleSumarMesaRapido}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#1C1917] hover:bg-white transition-colors"
                          title="Sumar una mesa nueva"
                          aria-label="Sumar una mesa"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => abrirEditorMesas(null)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl hover:border-[#B45309] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => abrirQrDeMesa('todas')}
                    className="text-xs font-semibold text-[#B45309] hover:underline px-1.5 whitespace-nowrap"
                  >
                    QRs
                  </button>
                </div>
              </div>

              {errorMesas && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-800 flex items-start gap-2">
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
                          ? 'bg-[#FFFBEB] border-[#FCD34D]'
                          : 'bg-[#FAF9F6] border-[#E4E0D8]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#1C1917] truncate">
                          {nombreMesa}
                        </span>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            ocupada ? 'text-[#B45309]' : 'text-[#15803D]'
                          }`}
                        >
                          {ocupada ? 'Ocupada' : 'Libre'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#78716C] mt-0.5 truncate">
                        {mesa.zona} · {mesa.capacidad} pers.
                      </p>

                      <div className="flex items-center gap-1 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/mesa/${mesa.numero}`, { fromCajaDemo: true })}
                          className="flex-1 min-h-[34px] px-2 py-1 text-[11px] font-medium bg-white border border-[#E4E0D8] rounded-lg text-[#1C1917] hover:border-[#B45309] transition-colors whitespace-nowrap truncate"
                          title={`Abrir vista cliente de ${nombreMesa}`}
                        >
                          Vista cliente
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => abrirEditorMesas(mesa.numero)}
                            className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#B45309]"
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
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#1C1917]"
                          title={`Abrir ${nombreMesa} en otra pestaña`}
                          aria-label={`Abrir ${nombreMesa} en otra pestaña`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => abrirQrDeMesa(mesa.numero)}
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#B45309]"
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
              className={`bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-3 ${
                tabMovil === 'carta' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="border-b border-[#EFECE6] pb-3 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#1C1917]">
                      Carta: Productos, Áreas y Agotados
                    </h2>
                    <p className="text-xs text-[#78716C]">
                      Agrega, edita o elimina platos y define su área de despacho
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => abrirEditorMenu(null)}
                      className="min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#B45309] text-white rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nuevo producto</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl overflow-x-auto">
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
                          ? 'bg-white text-[#1C1917] shadow-xs border border-[#E4E0D8]'
                          : 'text-[#57534E] hover:text-[#1C1917]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#F3F1EC] max-h-[380px] overflow-y-auto pr-1">
                {menuFiltradoPorArea.map((item) => (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
                            item.agotado ? 'text-[#78716C] line-through' : 'text-[#1C1917]'
                          }`}
                        >
                          {item.nombre}
                        </p>
                        <span className="font-mono-tabular text-[11px] text-[#57534E]">
                          <strong className="text-[#1C1917]">{formatUsd(item.precioUsd)}</strong> ·{' '}
                          {formatBs(usdToBs(item.precioUsd, tasaBcv))} · {AREA_DESPACHO_LABELS[item.areaDespacho]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => abrirEditorMenu(item.id)}
                              className="w-8 h-8 flex items-center justify-center bg-[#FAF9F6] border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#B45309] hover:border-[#B45309]"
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
                                  ? 'bg-[#DC2626] text-white border-[#DC2626]'
                                  : 'bg-[#FAF9F6] border-[#E4E0D8] text-[#DC2626] hover:bg-red-50'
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
                              ? 'bg-red-50 border-red-200 text-[#DC2626]'
                              : 'bg-[#FAF9F6] border-[#E4E0D8] text-[#15803D] hover:border-[#B45309]'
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
                                  ? 'bg-[#B45309] text-white border-[#B45309]'
                                  : area === 'mostrador'
                                    ? 'bg-[#1C1917] text-white border-[#1C1917]'
                                    : 'bg-sky-700 text-white border-sky-700'
                                : 'bg-[#FAF9F6] text-[#57534E] border-[#E4E0D8] hover:border-[#A8A29E]'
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
              className={`bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-4 ${
                tabMovil === 'cierre' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="border-b border-[#EFECE6] pb-3">
                <h2 className="text-base font-bold text-[#1C1917]">Cierre del Día</h2>
                <p className="text-xs text-[#78716C]">
                  Resumen de ventas cobradas en la jornada actual
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3">
                  <span className="block text-[11px] text-[#78716C]">Ventas hoy</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#1C1917] mt-0.5 block">
                    {formatUsd(resumenHoy.totalVentasUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#78716C] block">
                    {formatBs(resumenHoy.totalVentasBs)}
                  </span>
                </div>
                <div className="bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3">
                  <span className="block text-[11px] text-[#78716C]">Pedidos</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#1C1917] mt-0.5 block">
                    {resumenHoy.cantidad}
                  </span>
                </div>
                <div className="bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3">
                  <span className="block text-[11px] text-[#78716C]">Ticket prom.</span>
                  <span className="font-mono-tabular text-sm font-bold text-[#1C1917] mt-0.5 block">
                    {formatUsd(resumenHoy.promedioUsd)}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#78716C] block">
                    {formatBs(resumenHoy.promedioBs)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3.5">
                <div className="flex justify-between text-[#57534E]">
                  <span>Pago Móvil</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatUsd(resumenHoy.porMetodoUsd.pago_movil)} · {formatBs(resumenHoy.porMetodoBs.pago_movil)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Tarjeta (Punto de Venta)</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatUsd(resumenHoy.porMetodoUsd.tarjeta)} · {formatBs(resumenHoy.porMetodoBs.tarjeta)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Biopago</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatUsd(resumenHoy.porMetodoUsd.biopago)} · {formatBs(resumenHoy.porMetodoBs.biopago)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Efectivo</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatUsd(resumenHoy.porMetodoUsd.efectivo)} · {formatBs(resumenHoy.porMetodoBs.efectivo)}
                  </span>
                </div>
              </div>

              {errorCierre && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorCierre}</span>
                </div>
              )}

              {cierreExitoMsg && (
                <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3 text-xs text-[#166534]">
                  {cierreExitoMsg}
                </div>
              )}

              {!state.jornadaCerrada ? (
                <button
                  type="button"
                  onClick={handleCerrarDia}
                  className="w-full min-h-[46px] bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar día y guardar resumen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={iniciarNuevaJornada}
                  className="w-full min-h-[46px] bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Abrir nueva jornada</span>
                </button>
              )}
            </section>

            {/* Panel de Administración: Respaldo SQLite, Usuarios/PIN y Reinicio (solo Admin) */}
            {isAdmin && (
              <section className="bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-3.5">
                <div className="border-b border-[#EFECE6] pb-3">
                  <h2 className="text-base font-bold text-[#1C1917]">
                    Administración, Respaldo y Sistema
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Exclusivo Administrador · Copias SQLite, usuarios con PIN y reinicio
                  </p>
                </div>

                {adminFeedback && (
                  <p
                    className={`text-xs font-medium rounded-xl px-3 py-2 border ${
                      adminFeedback.tipo === 'ok'
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                        : 'bg-red-50 border-red-200 text-[#DC2626]'
                    }`}
                  >
                    {adminFeedback.msg}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={descargandoBackup}
                    onClick={handleDescargarRespaldo}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-semibold bg-[#1C1917] text-white rounded-xl hover:bg-[#44403C] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>{descargandoBackup ? 'Generando .db...' : 'Descargar respaldo (.db)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStaffModalAbierto(true)}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-semibold bg-[#FAF9F6] border border-[#E4E0D8] text-[#1C1917] rounded-xl hover:border-[#B45309] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Shield className="w-4 h-4 text-[#B45309]" />
                    <span>Usuarios y PINs</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setModalReinicioAbierto(true)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-red-50/70 border border-red-200 rounded-xl hover:bg-red-100 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reiniciar sistema desde cero</span>
                </button>
              </section>
            )}
          </div>
        </div>
      </main>

      {/* Modal Rechazar Pedido */}
      {pedidoRechazando && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-[#1C1917]">
                Rechazar Pedido {pedidoRechazando.codigo}
              </h3>
              <p className="text-xs text-[#57534E] mt-1">
                {getNombreMesa(pedidoRechazando.mesaNumero, state.mesas)} · Se notificará al cliente y se liberará la mesa.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((mot) => (
                <button
                  key={mot}
                  type="button"
                  onClick={() => setMotivoRechazo(mot)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] text-[#44403C] hover:border-[#B45309]"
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
              className="w-full text-sm px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] focus:outline-none focus:border-[#B45309]"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPedidoRechazando(null)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!motivoRechazo.trim()}
                onClick={confirmarRechazo}
                className="min-h-[42px] px-4 py-2 bg-[#DC2626] text-white text-xs font-semibold rounded-xl hover:bg-[#B91C1C] disabled:opacity-40 transition-colors"
              >
                Confirmar rechazo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobro */}
      {pedidoCobrando && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#1C1917]">
                  Registrar Cobro · {getNombreMesa(pedidoCobrando.mesaNumero, state.mesas)}
                </h3>
                <p className="text-xs text-[#57534E]">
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
                <span className="font-mono-tabular text-lg font-bold text-[#1C1917] block">
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoCobrando.totalUsd,
                      pedidoCobrando.totalBs,
                      pedidoCobrando.tasaBcvAplicada ?? tasaBcv
                    )
                  )}
                </span>
                <span className="font-mono-tabular text-xs font-medium text-[#57534E]">
                  {formatBs(pedidoCobrando.totalBs)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#44403C]">Método de pago recibido:</p>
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
                          ? 'bg-[#B45309] text-white border-[#B45309]'
                          : 'bg-[#FAF9F6] text-[#1C1917] border-[#E4E0D8] hover:border-[#B45309]'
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
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#57534E]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarCobro}
                className="min-h-[42px] px-5 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-xl hover:bg-[#166534] transition-colors whitespace-nowrap"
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

      {/* Modal Usuarios, PINs y Privilegios */}
      {staffModalAbierto && (
        <StaffManagerModal onClose={() => setStaffModalAbierto(false)} />
      )}

      {/* Modal Confirmar Reinicio del Sistema desde Cero */}
      {modalReinicioAbierto && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#1C1917]">
                  Reiniciar sistema desde cero
                </h3>
                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                  Se borrarán todos los pedidos actuales, el historial de cierres diarios y se liberarán todas las mesas para comenzar en blanco.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-xs text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={reiniciarIncluirCartaMesas}
                onChange={(e) => setReiniciarIncluirCartaMesas(e.target.checked)}
                className="mt-0.5 rounded border-[#E4E0D8] text-[#B45309]"
              />
              <span>
                <strong>También restaurar carta y mesas de fábrica</strong> (desmarca esta casilla si quieres conservar tus platos y mesas actuales).
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setModalReinicioAbierto(false);
                  setReiniciarIncluirCartaMesas(false);
                }}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarReinicioDesdeCero}
                className="min-h-[42px] px-4 py-2 bg-[#DC2626] text-white text-xs font-semibold rounded-xl hover:bg-[#B91C1C] transition-colors"
              >
                Sí, reiniciar desde cero
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
