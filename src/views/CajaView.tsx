import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChefHat,
  CreditCard,
  ExternalLink,
  Lock,
  QrCode,
  RefreshCw,
  Smartphone,
  Store,
  Unlock,
  XCircle,
} from 'lucide-react';
import { OperationalHeader } from '../components/OperationalHeader';
import { QrPrintModal } from '../components/QrPrintModal';
import { useRestaurantStore } from '../store/restaurantStore';
import { MetodoPago, Pedido } from '../types/restaurant';
import {
  ESTADO_PEDIDO_LABELS,
  formatBs,
  formatHora,
  METODO_PAGO_LABELS,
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
    cerrarDia,
    iniciarNuevaJornada,
  } = useRestaurantStore();

  const [tabMovil, setTabMovil] = useState<'pedidos' | 'mesas' | 'carta' | 'cierre'>('pedidos');
  const [pedidoRechazando, setPedidoRechazando] = useState<Pedido | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [pedidoCobrando, setPedidoCobrando] = useState<Pedido | null>(null);
  const [metodoCobro, setMetodoCobro] = useState<MetodoPago>('pago_movil');
  const [qrModalAbierto, setQrModalAbierto] = useState(false);
  const [qrMesa, setQrMesa] = useState<number | 'todas'>('todas');
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [cierreExitoMsg, setCierreExitoMsg] = useState<string | null>(null);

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

  const resumenHoy = useMemo(() => {
    const pagados = state.pedidos.filter((p) => p.estado === 'pagado');
    const totalVentas = pagados.reduce((acc, p) => acc + p.totalBs, 0);
    const cantidad = pagados.length;
    const promedio = cantidad > 0 ? totalVentas / cantidad : 0;
    const porMetodo: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
    };
    for (const p of pagados) {
      const m = p.metodoPago ?? 'pago_movil';
      porMetodo[m] += p.totalBs;
    }
    return { totalVentas, cantidad, promedio, porMetodo };
  }, [state.pedidos]);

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
      `Jornada cerrada (${res.cierre.fechaEtiqueta}) con ${formatBs(res.cierre.totalVentasBs)} en ${res.cierre.cantidadPedidos} pedidos.`
    );
  };

  const abrirQrDeMesa = (numero: number | 'todas') => {
    setQrMesa(numero);
    setQrModalAbierto(true);
  };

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
            <button
              type="button"
              onClick={() => onNavigate('/mesa/1', { fromCajaDemo: true })}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white border border-[#E4E0D8] rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              title="Probar la vista del cliente desde este dispositivo"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir vista cliente (Mesa 1)</span>
            </button>
          </div>
        </div>

        {/* Aviso en vivo cuando Cocina marca pedidos listos o hay cierre */}
        {pedidosListos.length > 0 && (
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-[#166534]">
              <Bell className="w-5 h-5 shrink-0" />
              <div>
                <span className="font-semibold">
                  {pedidosListos.length === 1
                    ? `Pedido listo en cocina: Mesa ${pedidosListos[0].mesaNumero}`
                    : `${pedidosListos.length} pedidos listos para entregar y cobrar`}
                </span>
                <span className="text-xs text-[#15803D] block sm:inline sm:ml-2">
                  {pedidosListos.map((p) => `Mesa ${p.mesaNumero} (${p.codigo})`).join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => abrirModalCobro(pedidosListos[0])}
              className="min-h-[40px] px-4 py-2 bg-[#15803D] text-white text-xs font-semibold rounded-xl hover:bg-[#166534] transition-colors whitespace-nowrap"
            >
              Cobrar Mesa {pedidosListos[0].mesaNumero}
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
              { id: 'carta', label: 'Agotados' },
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
                  {pedidosEnRevision.map((pedido) => (
                    <div
                      key={pedido.id}
                      className="border border-[#E4E0D8] rounded-xl p-4 bg-[#FAF9F6] space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-display font-bold text-[#1C1917] text-base">
                            Mesa {pedido.mesaNumero}
                          </span>
                          <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                          <span className="font-mono-tabular text-xs font-medium text-[#57534E]">
                            {pedido.codigo}
                          </span>
                          <span aria-hidden="true" className="text-[#A8A29E]">·</span>
                          <span className="text-xs text-[#78716C]">
                            {formatHora(pedido.creadoEn)}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-base font-bold text-[#1C1917]">
                          {formatBs(pedido.totalBs)}
                        </span>
                      </div>

                      <ul className="space-y-1.5 text-sm border-y border-[#E4E0D8] py-2.5">
                        {pedido.items.map((item, idx) => (
                          <li key={`${item.menuItemId}-${idx}`} className="flex justify-between gap-3">
                            <div>
                              <span className="font-mono-tabular font-semibold">{item.cantidad}×</span>{' '}
                              <span className="text-[#1C1917]">{item.nombre}</span>
                              {item.nota && (
                                <span className="block text-xs text-[#B45309] pl-5">
                                  Nota: {item.nota}
                                </span>
                              )}
                            </div>
                            <span className="font-mono-tabular text-xs text-[#57534E] shrink-0">
                              {formatBs(item.precioUnitarioBs * item.cantidad)}
                            </span>
                          </li>
                        ))}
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
                          className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#B45309] rounded-xl hover:bg-[#92400E] disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ChefHat className="w-4 h-4" />
                          <span>Aprobar y enviar a cocina</span>
                        </button>
                      </div>
                    </div>
                  ))}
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
                              Mesa {pedido.mesaNumero}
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
                          <span className="font-mono-tabular text-base font-bold text-[#1C1917]">
                            {formatBs(pedido.totalBs)}
                          </span>
                        </div>

                        <div className="text-xs text-[#57534E] flex flex-wrap gap-x-3 gap-y-1">
                          {pedido.items.map((it, i) => (
                            <span key={`${it.menuItemId}-${i}`}>
                              <strong className="font-mono-tabular">{it.cantidad}×</strong> {it.nombre}
                            </span>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/5">
                          <div className="text-xs text-[#57534E]">
                            {pedido.metodoPago ? (
                              <span>
                                Método elegido por cliente:{' '}
                                <strong className="text-[#1C1917]">
                                  {METODO_PAGO_LABELS[pedido.metodoPago]}
                                </strong>
                              </span>
                            ) : (
                              <span>Método de pago aún no seleccionado por cliente</span>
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
            {/* Control de 10 mesas y QR */}
            <section
              className={`bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-4 ${
                tabMovil === 'mesas' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#1C1917]">
                    Salón (10 Mesas) y QR
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Solo pasan a libre cuando el pedido está pagado
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => abrirQrDeMesa('todas')}
                  className="text-xs font-semibold text-[#B45309] hover:underline whitespace-nowrap"
                >
                  Ver los 10 QRs
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {state.mesas.map((mesa) => {
                  const ocupada = mesa.estado === 'ocupada';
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
                        <span className="font-display text-sm font-bold text-[#1C1917]">
                          Mesa {mesa.numero}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            ocupada ? 'text-[#B45309]' : 'text-[#15803D]'
                          }`}
                        >
                          {ocupada ? 'Ocupada' : 'Libre'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#78716C] mt-0.5 truncate">{mesa.zona}</p>

                      <div className="flex items-center gap-1.5 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/mesa/${mesa.numero}`, { fromCajaDemo: true })}
                          className="flex-1 min-h-[34px] px-2 py-1 text-[11px] font-medium bg-white border border-[#E4E0D8] rounded-lg text-[#1C1917] hover:border-[#B45309] transition-colors whitespace-nowrap truncate"
                          title={`Abrir vista cliente de Mesa ${mesa.numero}`}
                        >
                          Vista cliente
                        </button>
                        <a
                          href={`/mesa/${mesa.numero}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#1C1917]"
                          title={`Abrir Mesa ${mesa.numero} en otra pestaña`}
                          aria-label={`Abrir Mesa ${mesa.numero} en otra pestaña`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => abrirQrDeMesa(mesa.numero)}
                          className="w-8 h-[34px] flex items-center justify-center bg-white border border-[#E4E0D8] rounded-lg text-[#57534E] hover:text-[#B45309]"
                          title={`Generar e imprimir QR Mesa ${mesa.numero}`}
                          aria-label={`QR Mesa ${mesa.numero}`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Control de disponibilidad (Agotados) */}
            <section
              className={`bg-white border border-[#E4E0D8] rounded-2xl p-5 space-y-3 ${
                tabMovil === 'carta' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="border-b border-[#EFECE6] pb-3">
                <h2 className="text-base font-bold text-[#1C1917]">
                  Disponibilidad de Carta
                </h2>
                <p className="text-xs text-[#78716C]">
                  Marca un plato como agotado para bloquearlo en vivo en todas las mesas
                </p>
              </div>

              <div className="divide-y divide-[#F3F1EC] max-h-[260px] overflow-y-auto pr-1">
                {state.menu.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium truncate ${
                          item.agotado ? 'text-[#78716C] line-through' : 'text-[#1C1917]'
                        }`}
                      >
                        {item.nombre}
                      </p>
                      <span className="font-mono-tabular text-[11px] text-[#78716C]">
                        {formatBs(item.precioBs)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleAgotado(item.id)}
                      className={`min-h-[34px] px-3 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        item.agotado
                          ? 'bg-red-50 border-red-200 text-[#DC2626]'
                          : 'bg-[#FAF9F6] border-[#E4E0D8] text-[#15803D] hover:border-[#B45309]'
                      }`}
                    >
                      {item.agotado ? 'Agotado' : 'Disponible'}
                    </button>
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
                    {formatBs(resumenHoy.totalVentas)}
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
                    {formatBs(resumenHoy.promedio)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3.5">
                <div className="flex justify-between text-[#57534E]">
                  <span>Pago Móvil</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatBs(resumenHoy.porMetodo.pago_movil)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Tarjeta (Punto de Venta)</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatBs(resumenHoy.porMetodo.tarjeta)}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Biopago</span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatBs(resumenHoy.porMetodo.biopago)}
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
                Mesa {pedidoRechazando.mesaNumero} · Se notificará al cliente y se liberará la mesa.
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
                  Registrar Cobro · Mesa {pedidoCobrando.mesaNumero}
                </h3>
                <p className="text-xs text-[#57534E]">
                  Orden {pedidoCobrando.codigo} · Base {formatBs(pedidoCobrando.baseImponibleBs)} + IVA {formatBs(pedidoCobrando.ivaBs)}
                </p>
              </div>
              <span className="font-mono-tabular text-lg font-bold text-[#1C1917]">
                {formatBs(pedidoCobrando.totalBs)}
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#44403C]">Método de pago recibido:</p>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    { id: 'pago_movil', label: 'Pago Móvil', icon: Smartphone },
                    { id: 'tarjeta', label: 'Tarjeta (Punto de Venta)', icon: CreditCard },
                    { id: 'biopago', label: 'Biopago', icon: Store },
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
    </div>
  );
}
