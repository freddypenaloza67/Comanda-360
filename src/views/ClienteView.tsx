import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Minus,
  Plus,
  Send,
  ShoppingBag,
  Smartphone,
  Store,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { DishMedia } from '../components/DishMedia';
import { useRestaurantStore } from '../store/restaurantStore';
import { ThemeToggleButton } from '../store/themeStore';
import { CategoriaMenu, MenuItem, MetodoPago, PedidoItem } from '../types/restaurant';
import {
  AREA_DESPACHO_CORTA,
  AREA_DESPACHO_LABELS,
  calcularDesgloseIvaDual,
  CATEGORIAS_LABELS,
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

interface ClienteViewProps {
  mesaNumero: number;
  onNavigate?: (path: string) => void;
  origenDemo?: boolean;
}

const CATEGORIAS_ORDEN: ('todas' | CategoriaMenu)[] = [
  'todas',
  'entradas',
  'platos_fuertes',
  'postres',
  'bebidas',
];

export function ClienteView({ mesaNumero, onNavigate, origenDemo }: ClienteViewProps) {
  const {
    state,
    crearPedido,
    seleccionarMetodoPago,
    notificarPagoMovil,
  } = useRestaurantStore();

  const [categoriaActiva, setCategoriaActiva] = useState<'todas' | CategoriaMenu>('todas');
  const [carrito, setCarrito] = useState<Record<string, { cantidad: number; nota: string }>>({});
  const [drawerMovilAbierto, setDrawerMovilAbierto] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);
  const [referenciaPagoMovil, setReferenciaPagoMovil] = useState('');
  const [ultimoPedidoConfirmadoId, setUltimoPedidoConfirmadoId] = useState<string | null>(null);

  const mesa = useMemo(
    () => state.mesas.find((m) => m.numero === mesaNumero),
    [state.mesas, mesaNumero]
  );

  // Pedido activo en la mesa o último pedido recién pagado/rechazado para mostrar confirmación
  const pedidoEnMesa = useMemo(() => {
    if (mesa?.pedidoActivoId) {
      return state.pedidos.find((p) => p.id === mesa.pedidoActivoId) ?? null;
    }
    if (ultimoPedidoConfirmadoId) {
      return state.pedidos.find((p) => p.id === ultimoPedidoConfirmadoId) ?? null;
    }
    return null;
  }, [mesa, state.pedidos, ultimoPedidoConfirmadoId]);

  // Si la mesa tiene pedido activo abierto, limpiar seguimiento cuando pasa a nueva orden
  const tienePedidoAbierto = Boolean(
    pedidoEnMesa && pedidoEnMesa.estado !== 'pagado' && pedidoEnMesa.estado !== 'rechazado'
  );

  useEffect(() => {
    if (pedidoEnMesa && pedidoEnMesa.id !== ultimoPedidoConfirmadoId) {
      setUltimoPedidoConfirmadoId(pedidoEnMesa.id);
    }
  }, [pedidoEnMesa, ultimoPedidoConfirmadoId]);

  const menuFiltrado = useMemo(() => {
    if (categoriaActiva === 'todas') return state.menu;
    return state.menu.filter((item) => item.categoria === categoriaActiva);
  }, [state.menu, categoriaActiva]);

  const tasaBcv = state.cotizacionBcv?.tasaBsPorUsd || 1;

  const itemsCarrito: PedidoItem[] = useMemo(() => {
    const list: PedidoItem[] = [];
    for (const dish of state.menu) {
      const entry = carrito[dish.id];
      if (entry && entry.cantidad > 0 && !dish.agotado) {
        const unitUsd = dish.precioUsd;
        list.push({
          menuItemId: dish.id,
          nombre: dish.nombre,
          areaDespacho: dish.areaDespacho,
          precioUnitarioUsd: unitUsd,
          precioUnitarioBs: usdToBs(unitUsd, tasaBcv),
          cantidad: entry.cantidad,
          nota: entry.nota,
        });
      }
    }
    return list;
  }, [state.menu, carrito, tasaBcv]);

  const totalItemsCarrito = useMemo(
    () => itemsCarrito.reduce((acc, item) => acc + item.cantidad, 0),
    [itemsCarrito]
  );

  const desgloseCarrito = useMemo(() => {
    const totalUsd = itemsCarrito.reduce(
      (acc, item) => acc + (item.precioUnitarioUsd ?? 0) * item.cantidad,
      0
    );
    return calcularDesgloseIvaDual(totalUsd, tasaBcv);
  }, [itemsCarrito, tasaBcv]);

  const ajustarCantidad = (dish: MenuItem, delta: number) => {
    if (dish.agotado || tienePedidoAbierto || state.jornadaCerrada) return;
    setErrorMsg(null);
    setCarrito((prev) => {
      const actual = prev[dish.id] ?? { cantidad: 0, nota: '' };
      const nuevaCantidad = Math.max(0, actual.cantidad + delta);
      if (nuevaCantidad === 0) {
        const copy = { ...prev };
        delete copy[dish.id];
        return copy;
      }
      return {
        ...prev,
        [dish.id]: { ...actual, cantidad: nuevaCantidad },
      };
    });
  };

  const actualizarNota = (dishId: string, nota: string) => {
    setCarrito((prev) => {
      const actual = prev[dishId];
      if (!actual) return prev;
      return {
        ...prev,
        [dishId]: { ...actual, nota },
      };
    });
  };

  const handleConfirmarPedido = () => {
    setErrorMsg(null);
    const res = crearPedido(mesaNumero, itemsCarrito);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setCarrito({});
    setDrawerMovilAbierto(false);
    setUltimoPedidoConfirmadoId(res.pedido.id);
  };

  const handleCopiar = async (valor: string, campo: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiadoCampo(campo);
      setTimeout(() => setCopiadoCampo(null), 1800);
    } catch {
      setCopiadoCampo(campo);
      setTimeout(() => setCopiadoCampo(null), 1800);
    }
  };

  if (!mesa) {
    const primeraMesa = state.mesas[0]?.numero ?? 1;
    return (
      <div className="min-h-screen text-[#0F291E] flex items-center justify-center p-6 relative dark:text-[#F8F1E6]">
        <div className="absolute top-4 right-4">
          <ThemeToggleButton compact />
        </div>
        <div className="max-w-md w-full bg-white border border-[#CBEAD4] rounded-2xl p-6 text-center space-y-4 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
          <h1 className="text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">Mesa no encontrada</h1>
          <p className="text-sm text-[#3F6250] dark:text-[#D8C3B0]">
            La Mesa {mesaNumero} no está registrada. Escanea un código QR válido del salón.
          </p>
          {onNavigate && (
            <button
              onClick={() => onNavigate(`/mesa/${primeraMesa}`)}
              className="px-4 py-2.5 bg-[#0E5A40] text-white text-sm font-medium rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              Ir a {getNombreMesa(primeraMesa, state.mesas)}
            </button>
          )}
        </div>
      </div>
    );
  }

  const pasosEstado: { key: 'en_revision' | 'aprobado' | 'en_preparacion' | 'listo'; titulo: string; sub: string }[] = [
    { key: 'en_revision', titulo: 'En revisión por caja', sub: 'Validando tu orden' },
    { key: 'aprobado', titulo: 'Enviado a cocina', sub: 'En cola de preparación' },
    { key: 'en_preparacion', titulo: 'En preparación', sub: 'Nuestros cocineros están en ello' },
    { key: 'listo', titulo: 'Listo para entregar', sub: 'Ya va camino a tu mesa' },
  ];

  const indicePasoActual = pedidoEnMesa
    ? pedidoEnMesa.estado === 'pagado'
      ? 4
      : pasosEstado.findIndex((p) => p.key === pedidoEnMesa.estado)
    : -1;

  return (
    <div className="min-h-screen text-[#0F291E] pb-24 lg:pb-12 dark:text-[#F8F1E6]">
      {/* Encabezado limpio compacto */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#CBEAD4] dark:bg-[#221714] dark:border-[#432D26]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {origenDemo && onNavigate && (
              <button
                onClick={() => onNavigate('/caja')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3F6250] hover:text-[#0F291E] px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-white transition-colors whitespace-nowrap shrink-0 dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6] dark:border-[#432D26] dark:bg-[#221714]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver a Caja</span>
              </button>
            )}
            <span className="whitespace-nowrap shrink-0 inline-flex items-center gap-2.5">
              <BrandLogo variant="mark" className="w-12 h-12" />
              <span className="flex flex-col leading-none">
                <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0F291E] dark:text-[#F8F1E6]">
                  {state.nombreRestaurante}
                </span>
                <span className="text-[9px] font-semibold tracking-[0.16em] uppercase text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                  RESTAURANT ERP &amp; POS
                </span>
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-sm text-[#3F6250] whitespace-nowrap shrink-0 dark:text-[#D8C3B0]">
            <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">{getNombreMesa(mesa)}</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">{mesa.zona}</span>
            <ThemeToggleButton compact className="min-h-[34px] px-2 py-1.5" />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        {state.jornadaCerrada && !pedidoEnMesa && (
          <div className="mb-6 bg-[#FEF9E7] border border-[#FCD34D] rounded-xl p-4 flex items-start gap-3 dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40">
            <AlertCircle className="w-5 h-5 text-[#0E5A40] shrink-0 mt-0.5 dark:text-[#E5BE73]" />
            <div>
              <p className="text-sm font-semibold text-[#0F291E] dark:text-[#F8F1E6]">Servicio cerrado por hoy</p>
              <p className="text-sm text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                La caja realizó el cierre de la jornada. Puedes consultar la carta, pero los pedidos se reabrirán mañana.
              </p>
            </div>
          </div>
        )}

        {/* Seguimiento en vivo del pedido actual o recién cerrado */}
        {pedidoEnMesa && (
          <section className="mb-8 bg-white border border-[#CBEAD4] rounded-2xl p-5 sm:p-6 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#CBEAD4] dark:border-[#432D26]">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {pedidoEnMesa.codigo}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getNombreMesa(pedidoEnMesa.mesaNumero, state.mesas)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatHora(pedidoEnMesa.creadoEn)}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  {pedidoEnMesa.estado === 'rechazado'
                    ? 'Pedido rechazado por caja'
                    : pedidoEnMesa.estado === 'pagado'
                      ? 'Pago confirmado — ¡Buen provecho!'
                      : ESTADO_PEDIDO_LABELS[pedidoEnMesa.estado]}
                </h2>
              </div>

              <div className="text-right">
                <span className="block text-xs text-[#3F6250] dark:text-[#D8C3B0]">Total de la orden</span>
                <span className="font-mono-tabular text-xl font-bold text-[#0E5A40] block dark:text-[#E5BE73]">
                  {formatUsd(
                    getValorUsdSeguro(
                      pedidoEnMesa.totalUsd,
                      pedidoEnMesa.totalBs,
                      pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                    )
                  )}
                </span>
                <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                  {formatBs(pedidoEnMesa.totalBs)}
                </span>
              </div>
            </div>

            {pedidoEnMesa.estado === 'rechazado' ? (
              <div className="pt-5 space-y-4">
                <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-sm text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                  <p className="font-semibold">Motivo indicado por caja:</p>
                  <p className="mt-1">{pedidoEnMesa.motivoRechazo || 'No especificado'}</p>
                </div>
                <button
                  onClick={() => setUltimoPedidoConfirmadoId(null)}
                  className="px-5 py-3 bg-[#0E5A40] text-white text-sm font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Armar un nuevo pedido
                </button>
              </div>
            ) : (
              <div className="pt-5 space-y-6">
                {/* Barra de progreso en 4 pasos */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {pasosEstado.map((paso, idx) => {
                    const completado = indicePasoActual > idx || pedidoEnMesa.estado === 'pagado';
                    const activo = indicePasoActual === idx && pedidoEnMesa.estado !== 'pagado';
                    return (
                      <div
                        key={paso.key}
                        className={`rounded-xl p-3.5 border transition-colors ${
 activo
 ? 'bg-[#FEF9E7] border-[#7FD19C] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45'
 : completado
 ? 'bg-[#E3F6EA] border-[#CBEAD4] dark:bg-[#E5BE73]/15 dark:border-[#432D26]'
 : 'bg-[#ECF9F0] border-[#CBEAD4] dark:bg-[#2E1F1B] dark:border-[#432D26]'
 }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          {completado ? (
                            <CheckCircle2 className="w-4 h-4 text-[#0E5A40] shrink-0 dark:text-[#E5BE73]" />
                          ) : activo ? (
                            <Clock className="w-4 h-4 text-[#0E5A40] shrink-0 dark:text-[#E5BE73]" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-[#CBEAD4] inline-block shrink-0 dark:border-[#432D26]" />
                          )}
                          <span
                            className={`text-xs font-semibold ${
 activo
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : completado
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
 }`}
                          >
                            {paso.titulo}
                          </span>
                        </div>
                        <p className="text-xs text-[#3F6250] pl-6 dark:text-[#D8C3B0]">{paso.sub}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Resumen de platos y desglose fiscal */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 space-y-2.5">
                    <h3 className="text-sm font-semibold text-[#0F291E] dark:text-[#F8F1E6]">Detalle de tu pedido</h3>
                    <div className="divide-y divide-[#D7EFE0] border border-[#CBEAD4] rounded-xl bg-white dark:divide-[#432D26]/70 dark:border-[#432D26] dark:bg-[#221714]">
                      {pedidoEnMesa.items.map((it, i) => {
                        const area = resolveAreaDespacho(it, state.menu);
                        const unitUsd = getValorUsdSeguro(
                          it.precioUnitarioUsd,
                          it.precioUnitarioBs,
                          pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                        );
                        return (
                          <div key={`${it.menuItemId}-${i}`} className="px-4 py-3 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#0F291E] dark:text-[#F8F1E6]">
                                <span className="font-mono-tabular font-semibold text-[#0E5A40] dark:text-[#E5BE73]">
                                  {it.cantidad}×
                                </span>{' '}
                                {it.nombre}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                <span className="text-[11px] font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                                  {AREA_DESPACHO_LABELS[area]}
                                </span>
                                {it.nota && (
                                  <span className="text-xs text-[#0E5A40] dark:text-[#E5BE73]">· Nota: {it.nota}</span>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono-tabular text-sm font-semibold text-[#0F291E] block dark:text-[#F8F1E6]">
                                {formatUsd(unitUsd * it.cantidad)}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                {formatBs(it.precioUnitarioBs * it.cantidad)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {(() => {
                      const tasaOrden = pedidoEnMesa.tasaBcvAplicada ?? tasaBcv;
                      const baseUsd = getValorUsdSeguro(
                        pedidoEnMesa.baseImponibleUsd,
                        pedidoEnMesa.baseImponibleBs,
                        tasaOrden
                      );
                      const ivaUsd = getValorUsdSeguro(
                        pedidoEnMesa.ivaUsd,
                        pedidoEnMesa.ivaBs,
                        tasaOrden
                      );
                      const totalUsd = getValorUsdSeguro(
                        pedidoEnMesa.totalUsd,
                        pedidoEnMesa.totalBs,
                        tasaOrden
                      );
                      return (
                        <div className="px-4 py-3 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl space-y-1.5 text-xs dark:bg-[#2E1F1B] dark:border-[#432D26]">
                          <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                            <span>Base imponible</span>
                            <span className="font-mono-tabular">
                              {formatUsd(baseUsd)} · {formatBs(pedidoEnMesa.baseImponibleBs)}
                            </span>
                          </div>
                          <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                            <span>IVA (16% incluido)</span>
                            <span className="font-mono-tabular">
                              {formatUsd(ivaUsd)} · {formatBs(pedidoEnMesa.ivaBs)}
                            </span>
                          </div>
                          <div className="flex justify-between items-baseline text-sm font-bold text-[#0F291E] pt-1.5 border-t border-[#CBEAD4] dark:text-[#F8F1E6] dark:border-[#432D26]">
                            <span>Total</span>
                            <div className="text-right">
                              <span className="font-mono-tabular block text-[#0E5A40] dark:text-[#E5BE73]">
                                {formatUsd(totalUsd)}
                              </span>
                              <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                                {formatBs(pedidoEnMesa.totalBs)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Sección de Pago (habilitada cuando está listo para entregar o pagado) */}
                  <div className="lg:col-span-6 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#0F291E] dark:text-[#F8F1E6]">Pago de la cuenta</h3>
                      <span
                        className={`text-xs font-semibold ${
 pedidoEnMesa.estadoPago === 'confirmado'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#0E5A40] dark:text-[#E5BE73]'
 }`}
                      >
                        {pedidoEnMesa.estadoPago === 'confirmado'
                          ? 'Pago confirmado'
                          : 'Pago pendiente por confirmar'}
                      </span>
                    </div>

                    {pedidoEnMesa.estado !== 'listo' && pedidoEnMesa.estado !== 'pagado' ? (
                      <div className="border border-[#CBEAD4] rounded-xl p-4 bg-[#ECF9F0] text-sm text-[#3F6250] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0]">
                        Podrás elegir tu método de pago (Pago Móvil, Tarjeta, Biopago o Efectivo) apenas cocina marque tu pedido como <strong>Listo para entregar</strong>.
                      </div>
                    ) : pedidoEnMesa.estado === 'pagado' ? (
                      <div className="border border-[#CBEAD4] bg-[#E3F6EA] rounded-2xl p-5 space-y-3 dark:border-[#432D26] dark:bg-[#E5BE73]/15">
                        <div className="flex items-center gap-2 text-[#0E5A40] font-semibold text-sm dark:text-[#E5BE73]">
                          <CheckCircle2 className="w-5 h-5" />
                          <span>
                            Pago confirmado vía{' '}
                            {pedidoEnMesa.metodoPago
                              ? METODO_PAGO_LABELS[pedidoEnMesa.metodoPago]
                              : 'Caja'}
                          </span>
                        </div>
                        <p className="text-xs text-[#0E5A40] dark:text-[#E5BE73]">
                          {getNombreMesa(mesa)} ha quedado libre. ¡Gracias por preferir {state.nombreRestaurante}!
                        </p>
                        <button
                          onClick={() => setUltimoPedidoConfirmadoId(null)}
                          className="px-4 py-2.5 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                        >
                          Hacer un nuevo pedido
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                          Tu pedido está listo. Selecciona cómo deseas pagar para notificar a caja:
                        </p>

                        <div className="grid grid-cols-2 gap-2.5">
                          {(
                            [
                              { id: 'pago_movil', label: 'Pago Móvil', icon: Smartphone },
                              { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
                              { id: 'biopago', label: 'Biopago', icon: Store },
                              { id: 'efectivo', label: 'Efectivo', icon: Banknote },
                            ] as const
                          ).map((opt) => {
                            const Icon = opt.icon;
                            const activo = pedidoEnMesa.metodoPago === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => seleccionarMetodoPago(pedidoEnMesa.id, opt.id as MetodoPago)}
                                className={`min-h-[52px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
 activo
 ? 'bg-[#0E5A40] text-white border-[#7FD19C] dark:bg-[#CE5A11] dark:border-[#E5BE73]/45'
 : 'bg-white text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#221714] dark:text-[#F8F1E6] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
 }`}
                              >
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="text-xs font-semibold whitespace-nowrap">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {pedidoEnMesa.metodoPago === 'pago_movil' && (
                          <div className="border border-[#CBEAD4] bg-[#ECF9F0] rounded-xl p-4 space-y-2.5 text-sm dark:border-[#432D26] dark:bg-[#2E1F1B]">
                            <p className="text-xs font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                              Datos para Pago Móvil — {state.datosPagoMovil.titular}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="bg-white border border-[#CBEAD4] rounded-xl px-3 py-2 flex items-center justify-between gap-2 dark:bg-[#221714] dark:border-[#432D26]">
                                <div>
                                  <span className="block text-[#3F6250] dark:text-[#D8C3B0]">Banco</span>
                                  <span className="font-medium text-[#0F291E] dark:text-[#F8F1E6]">
                                    {state.datosPagoMovil.codigoBanco} · {state.datosPagoMovil.banco}
                                  </span>
                                </div>
                              </div>
                              <div className="bg-white border border-[#CBEAD4] rounded-xl px-3 py-2 flex items-center justify-between gap-2 dark:bg-[#221714] dark:border-[#432D26]">
                                <div>
                                  <span className="block text-[#3F6250] dark:text-[#D8C3B0]">Teléfono</span>
                                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                    {state.datosPagoMovil.telefono}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopiar(state.datosPagoMovil.telefono, 'tel')}
                                  className="p-1.5 text-[#3F6250] hover:text-[#0E5A40] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73]"
                                  aria-label="Copiar teléfono"
                                >
                                  {copiadoCampo === 'tel' ? (
                                    <Check className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                              <div className="bg-white border border-[#CBEAD4] rounded-xl px-3 py-2 flex items-center justify-between gap-2 dark:bg-[#221714] dark:border-[#432D26]">
                                <div>
                                  <span className="block text-[#3F6250] dark:text-[#D8C3B0]">Cédula / RIF</span>
                                  <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                    {state.datosPagoMovil.rif}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopiar(state.datosPagoMovil.rif, 'rif')}
                                  className="p-1.5 text-[#3F6250] hover:text-[#0E5A40] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73]"
                                  aria-label="Copiar RIF"
                                >
                                  {copiadoCampo === 'rif' ? (
                                    <Check className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                              <div className="bg-white border border-[#CBEAD4] rounded-xl px-3 py-2 flex items-center justify-between gap-2 dark:bg-[#221714] dark:border-[#432D26]">
                                <div>
                                  <span className="block text-[#3F6250] dark:text-[#D8C3B0]">Monto exacto</span>
                                  <span className="font-mono-tabular font-bold text-[#0E5A40] block dark:text-[#E5BE73]">
                                    {formatBs(pedidoEnMesa.totalBs)}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    Ref.{' '}
                                    {formatUsd(
                                      getValorUsdSeguro(
                                        pedidoEnMesa.totalUsd,
                                        pedidoEnMesa.totalBs,
                                        pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                                      )
                                    )}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopiar(pedidoEnMesa.totalBs.toFixed(2), 'monto')}
                                  className="p-1.5 text-[#3F6250] hover:text-[#0E5A40] dark:text-[#D8C3B0] dark:hover:text-[#E5BE73]"
                                  aria-label="Copiar monto"
                                >
                                  {copiadoCampo === 'monto' ? (
                                    <Check className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                                  ) : (
                                    <Copy className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                            {pedidoEnMesa.pagoMovilNotificado ? (
                              <div className="mt-2 bg-[#E3F6EA] border border-[#CBEAD4] rounded-xl p-3.5 space-y-1.5 text-xs text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:border-[#432D26] dark:text-[#E5BE73]">
                                <div className="flex items-center gap-2 font-bold">
                                  <CheckCircle2 className="w-4 h-4 text-[#0E5A40] shrink-0 dark:text-[#E5BE73]" />
                                  <span>
                                    ¡Pago Móvil notificado a caja!
                                    {pedidoEnMesa.pagoMovilNotificadoEn
                                      ? ` · ${formatHora(pedidoEnMesa.pagoMovilNotificadoEn)}`
                                      : ''}
                                  </span>
                                </div>
                                {pedidoEnMesa.pagoMovilReferencia && (
                                  <p className="font-mono-tabular font-semibold pl-6">
                                    Referencia informada: #{pedidoEnMesa.pagoMovilReferencia}
                                  </p>
                                )}
                                <p className="pl-6">
                                  Caja ya recibió el aviso y está verificando tu transferencia para confirmar el cobro y liberar la mesa.
                                </p>
                              </div>
                            ) : (
                              <div className="pt-2 border-t border-[#CBEAD4] space-y-2.5 dark:border-[#432D26]">
                                <div>
                                  <label
                                    htmlFor={`ref-pm-${pedidoEnMesa.id}`}
                                    className="block text-[11px] font-medium text-[#3F6250] mb-1 dark:text-[#D8C3B0]"
                                  >
                                    Últimos dígitos o Nro. de referencia (opcional)
                                  </label>
                                  <input
                                    id={`ref-pm-${pedidoEnMesa.id}`}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={20}
                                    value={referenciaPagoMovil}
                                    onChange={(e) => setReferenciaPagoMovil(e.target.value)}
                                    placeholder="Ej: 482910"
                                    className="w-full text-xs font-mono-tabular px-3 py-2.5 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] placeholder:text-[#5C7E6C] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:placeholder:text-[#A78D80] dark:focus:border-[#E5BE73]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    notificarPagoMovil(pedidoEnMesa.id, referenciaPagoMovil);
                                  }}
                                  className="w-full min-h-[46px] px-4 py-2.5 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                                >
                                  <Send className="w-4 h-4 shrink-0" />
                                  <span>Notificar pago móvil realizado</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {pedidoEnMesa.metodoPago === 'tarjeta' && (
                          <div className="border border-[#FCD34D] bg-[#FEF9E7] rounded-xl p-4 text-xs text-[#0F291E] dark:border-[#E5BE73]/40 dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                            <p className="font-semibold mb-1">
                              Punto de venta en camino
                            </p>
                            <p>
                              Ya avisamos a caja: un mesonero llevará el punto de venta inalámbrico a {getNombreMesa(mesa)} para cobrar{' '}
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedidoEnMesa.totalUsd,
                                  pedidoEnMesa.totalBs,
                                  pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                                )
                              )}{' '}
                              ({formatBs(pedidoEnMesa.totalBs)}).
                            </p>
                          </div>
                        )}

                        {pedidoEnMesa.metodoPago === 'biopago' && (
                          <div className="border border-[#FCD34D] bg-[#FEF9E7] rounded-xl p-4 text-xs text-[#0F291E] dark:border-[#E5BE73]/40 dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                            <p className="font-semibold mb-1">
                              Pago con Biopago en Caja
                            </p>
                            <p>
                              Ya notificamos a caja. Acércate al mostrador indicando tu código{' '}
                              <span className="font-mono-tabular font-semibold">{pedidoEnMesa.codigo}</span>{' '}
                              para completar tu pago biométrico por {formatBs(pedidoEnMesa.totalBs)} (
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedidoEnMesa.totalUsd,
                                  pedidoEnMesa.totalBs,
                                  pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                                )
                              )}
                              ).
                            </p>
                          </div>
                        )}

                        {pedidoEnMesa.metodoPago === 'efectivo' && (
                          <div className="border border-[#FCD34D] bg-[#FEF9E7] rounded-xl p-4 text-xs text-[#0F291E] dark:border-[#E5BE73]/40 dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                            <p className="font-semibold mb-1">
                              Pago en Efectivo notificado
                            </p>
                            <p>
                              Ya avisamos a caja que pagarás{' '}
                              {formatUsd(
                                getValorUsdSeguro(
                                  pedidoEnMesa.totalUsd,
                                  pedidoEnMesa.totalBs,
                                  pedidoEnMesa.tasaBcvAplicada ?? tasaBcv
                                )
                              )}{' '}
                              ({formatBs(pedidoEnMesa.totalBs)}) en efectivo. Un mesonero se acercará a {getNombreMesa(mesa)} o puedes cancelar en caja.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Carta + Carrito */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Columna Carta */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="text-left">
                <p className="text-xs font-semibold text-[#0E5A40] mb-0.5 dark:text-[#E5BE73]">
                  Menú digital QR
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Nuestra Carta Criolla
                </h1>
                <p className="text-sm text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
                  Precios en dólares (IVA incluido) con equivalente al cambio BCV:{' '}
                  <strong className="font-mono-tabular text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatTasaBcv(tasaBcv)} / $
                  </strong>
                </p>
              </div>
            </div>

            {/* Filtros interactivos de categorías */}
            <div className="flex items-center gap-1.5 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl overflow-x-auto dark:bg-[#2E1F1B] dark:border-[#432D26]">
              {CATEGORIAS_ORDEN.map((cat) => {
                const activo = categoriaActiva === cat;
                const label = cat === 'todas' ? 'Toda la carta' : CATEGORIAS_LABELS[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaActiva(cat)}
                    className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
 activo
 ? 'bg-[#0E5A40] text-white shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#CE5A11] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {tienePedidoAbierto && (
              <div className="bg-[#FEF9E7] border border-[#FCD34D] rounded-xl px-4 py-3 text-xs text-[#0F291E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:text-[#F8F1E6]">
                {getNombreMesa(mesa)} ya tiene un pedido activo ({pedidoEnMesa?.codigo}). Podrás realizar un nuevo pedido cuando este sea cobrado.
              </div>
            )}

            {/* Grid de platos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {menuFiltrado.map((dish) => {
                const enCarrito = carrito[dish.id];
                const cantidad = enCarrito?.cantidad ?? 0;
                const bloqueado = dish.agotado || tienePedidoAbierto || state.jornadaCerrada;

                return (
                  <article
                    key={dish.id}
                    className={`group bg-white border border-[#CBEAD4] dark:bg-[#221714] dark:border-[#432D26] rounded-xl overflow-hidden flex flex-col transition-transform duration-150 ${
 dish.agotado ? 'opacity-70' : 'hover:-translate-y-0.5'
 }`}
                  >
                    <DishMedia item={dish} className="aspect-[4/3] w-full" />

                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                          <span>
                            {CATEGORIAS_LABELS[dish.categoria]} ·{' '}
                            {dish.areaDespacho === 'nevera'
                              ? 'Nevera autoservicio'
                              : dish.areaDespacho === 'mostrador'
                                ? `Mostrador · ~${dish.tiempoPrepMin} min`
                                : `${AREA_DESPACHO_CORTA.cocina} · ~${dish.tiempoPrepMin} min`}
                          </span>
                          {dish.agotado && (
                            <span className="font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">Agotado</span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-[#0F291E] leading-snug dark:text-[#F8F1E6]">
                          {dish.nombre}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#3F6250] mt-1.5 line-clamp-2 leading-relaxed dark:text-[#D8C3B0]">
                          {dish.descripcion}
                        </p>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <span className="font-mono-tabular text-lg font-bold text-[#0F291E] block leading-tight dark:text-[#F8F1E6]">
                              {formatUsd(dish.precioUsd)}
                            </span>
                            <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                              {formatBs(usdToBs(dish.precioUsd, tasaBcv))}
                            </span>
                          </div>

                          {dish.agotado ? (
                            <span className="text-xs font-semibold text-[#B91C1C] px-3 py-2 border border-[#FECACA] bg-[#FEF2F2] rounded-xl whitespace-nowrap dark:text-[#FCA5A5] dark:border-[#CE1408]/45 dark:bg-[#CE1408]/15">
                              No disponible
                            </span>
                          ) : cantidad === 0 ? (
                            <button
                              type="button"
                              disabled={bloqueado}
                              onClick={() => ajustarCantidad(dish, 1)}
                              className="min-h-[44px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Agregar</span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1 border border-[#CBEAD4] rounded-xl p-1 bg-[#ECF9F0] dark:border-[#432D26] dark:bg-[#2E1F1B]">
                              <button
                                type="button"
                                onClick={() => ajustarCantidad(dish, -1)}
                                className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-white text-[#0F291E] transition-colors dark:hover:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                                aria-label={`Quitar uno de ${dish.nombre}`}
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="font-mono-tabular text-sm font-bold w-7 text-center">
                                {cantidad}
                              </span>
                              <button
                                type="button"
                                onClick={() => ajustarCantidad(dish, 1)}
                                className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-white text-[#0F291E] transition-colors dark:hover:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                                aria-label={`Agregar uno más de ${dish.nombre}`}
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        {cantidad > 0 && !bloqueado && (
                          <input
                            type="text"
                            value={enCarrito?.nota ?? ''}
                            onChange={(e) => actualizarNota(dish.id, e.target.value)}
                            placeholder="Nota para cocina (ej: sin cebolla, término medio)"
                            maxLength={90}
                            className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] placeholder:text-[#5C7E6C] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:placeholder:text-[#A78D80] dark:focus:border-[#E5BE73]"
                          />
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Panel lateral fijo del pedido en Escritorio */}
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20">
            <div className="bg-white border border-[#CBEAD4] rounded-2xl p-5 space-y-5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
              <div className="flex items-center justify-between pb-3 border-b border-[#CBEAD4] dark:border-[#432D26]">
                <div>
                  <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Tu Pedido · {getNombreMesa(mesa)}
                  </h2>
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    {totalItemsCarrito === 0
                      ? 'Sin platos seleccionados'
                      : `${totalItemsCarrito} ${totalItemsCarrito === 1 ? 'plato' : 'platos'} en la orden`}
                  </p>
                </div>
                <ShoppingBag className="w-5 h-5 text-[#0E5A40] dark:text-[#E5BE73]" />
              </div>

              {itemsCarrito.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#3F6250] dark:text-[#D8C3B0]">
                  Agrega platos de la carta para armar tu pedido y ver el desglose aquí.
                </div>
              ) : (
                <>
                  <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1 divide-y divide-[#D7EFE0] dark:divide-[#432D26]/70">
                    {itemsCarrito.map((item) => {
                      const unitUsd = item.precioUnitarioUsd ?? 0;
                      const unitBs = usdToBs(unitUsd, tasaBcv);
                      return (
                        <div key={item.menuItemId} className="pt-3 first:pt-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#0F291E] leading-snug dark:text-[#F8F1E6]">
                                {item.nombre}
                              </p>
                              <p className="text-xs font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                                {item.cantidad} × {formatUsd(unitUsd)} ({formatBs(unitBs)})
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <span className="font-mono-tabular text-sm font-bold text-[#0F291E] block dark:text-[#F8F1E6]">
                                  {formatUsd(unitUsd * item.cantidad)}
                                </span>
                                <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                  {formatBs(unitBs * item.cantidad)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const dish = state.menu.find((m) => m.id === item.menuItemId);
                                  if (dish) ajustarCantidad(dish, -item.cantidad);
                                }}
                                className="p-1 text-[#3F6250] hover:text-[#B91C1C] dark:text-[#D8C3B0] dark:hover:text-[#FCA5A5]"
                                aria-label={`Eliminar ${item.nombre}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          {item.nota && (
                            <p className="text-xs text-[#0E5A40] dark:text-[#E5BE73]">Nota: {item.nota}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-[#CBEAD4] space-y-1.5 text-xs dark:border-[#432D26]">
                    <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                      <span>Base imponible</span>
                      <span className="font-mono-tabular">
                        {formatUsd(desgloseCarrito.baseImponibleUsd)} · {formatBs(desgloseCarrito.baseImponibleBs)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                      <span>IVA (16% incluido)</span>
                      <span className="font-mono-tabular">
                        {formatUsd(desgloseCarrito.ivaUsd)} · {formatBs(desgloseCarrito.ivaBs)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline text-base font-bold text-[#0F291E] pt-2 border-t border-[#CBEAD4] dark:text-[#F8F1E6] dark:border-[#432D26]">
                      <span>Total a pagar</span>
                      <div className="text-right">
                        <span className="font-mono-tabular block text-[#0E5A40] dark:text-[#E5BE73]">
                          {formatUsd(desgloseCarrito.totalUsd)}
                        </span>
                        <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatBs(desgloseCarrito.totalBs)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl px-3 py-2.5 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={tienePedidoAbierto || state.jornadaCerrada}
                    onClick={handleConfirmarPedido}
                    className="w-full min-h-[48px] bg-[#0E5A40] text-white text-sm font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-40 transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                  >
                    Confirmar pedido
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Barra fija inferior en móvil (respetando <= 15% altura viewport) */}
      {!tienePedidoAbierto && totalItemsCarrito > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#CBEAD4] px-4 py-2.5 dark:bg-[#221714] dark:border-[#432D26]">
          <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
            <div>
              <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                {totalItemsCarrito} {totalItemsCarrito === 1 ? 'plato' : 'platos'} · {formatBs(desgloseCarrito.totalBs)}
              </span>
              <span className="font-mono-tabular text-base font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                {formatUsd(desgloseCarrito.totalUsd)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDrawerMovilAbierto(true)}
              className="min-h-[44px] px-5 bg-[#0E5A40] text-white text-sm font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              Ver y confirmar
            </button>
          </div>
        </div>
      )}

      {/* Drawer móvil del carrito y desglose */}
      {drawerMovilAbierto && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-end dark:bg-black/70">
          <div className="w-full bg-white rounded-xl border-t border-[#CBEAD4] max-h-[85vh] flex flex-col dark:bg-[#221714] dark:border-[#432D26]">
            <div className="px-5 pt-3 pb-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <div>
                <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">Resumen · {getNombreMesa(mesa)}</h2>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">Revisa tus notas y el desglose antes de enviar</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerMovilAbierto(false)}
                className="w-10 h-10 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
                aria-label="Cerrar resumen"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {itemsCarrito.map((item) => {
                const dish = state.menu.find((m) => m.id === item.menuItemId);
                const unitUsd = item.precioUnitarioUsd ?? 0;
                const unitBs = usdToBs(unitUsd, tasaBcv);
                return (
                  <div key={item.menuItemId} className="pb-3 border-b border-[#CBEAD4] space-y-2 dark:border-[#432D26]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F291E] dark:text-[#F8F1E6]">{item.nombre}</p>
                        <p className="text-xs font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatUsd(unitUsd)} ({formatBs(unitBs)}) c/u
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono-tabular text-sm font-bold text-[#0E5A40] block dark:text-[#E5BE73]">
                          {formatUsd(unitUsd * item.cantidad)}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatBs(unitBs * item.cantidad)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="inline-flex items-center gap-1 border border-[#CBEAD4] rounded-xl p-0.5 bg-[#ECF9F0] dark:border-[#432D26] dark:bg-[#2E1F1B]">
                        <button
                          type="button"
                          onClick={() => dish && ajustarCantidad(dish, -1)}
                          className="w-8 h-8 flex items-center justify-center text-[#0F291E] dark:text-[#F8F1E6]"
                          aria-label="Disminuir"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-tabular text-xs font-bold w-6 text-center">
                          {item.cantidad}
                        </span>
                        <button
                          type="button"
                          onClick={() => dish && ajustarCantidad(dish, 1)}
                          className="w-8 h-8 flex items-center justify-center text-[#0F291E] dark:text-[#F8F1E6]"
                          aria-label="Aumentar"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.nota}
                        onChange={(e) => actualizarNota(item.menuItemId, e.target.value)}
                        placeholder="Nota para cocina..."
                        className="flex-1 text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                      />
                    </div>
                  </div>
                );
              })}

              <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 space-y-1.5 text-xs dark:bg-[#2E1F1B] dark:border-[#432D26]">
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>Base imponible</span>
                  <span className="font-mono-tabular">
                    {formatUsd(desgloseCarrito.baseImponibleUsd)} · {formatBs(desgloseCarrito.baseImponibleBs)}
                  </span>
                </div>
                <div className="flex justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                  <span>IVA (16% incluido)</span>
                  <span className="font-mono-tabular">
                    {formatUsd(desgloseCarrito.ivaUsd)} · {formatBs(desgloseCarrito.ivaBs)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline text-base font-bold text-[#0F291E] pt-2 border-t border-[#CBEAD4] dark:text-[#F8F1E6] dark:border-[#432D26]">
                  <span>Total a pagar</span>
                  <div className="text-right">
                    <span className="font-mono-tabular block text-[#0E5A40] dark:text-[#E5BE73]">
                      {formatUsd(desgloseCarrito.totalUsd)}
                    </span>
                    <span className="font-mono-tabular text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                      {formatBs(desgloseCarrito.totalBs)}
                    </span>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl px-3 py-2.5 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                  {errorMsg}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#CBEAD4] dark:border-[#432D26]">
              <button
                type="button"
                disabled={tienePedidoAbierto || state.jornadaCerrada || itemsCarrito.length === 0}
                onClick={handleConfirmarPedido}
                className="w-full min-h-[48px] bg-[#0E5A40] text-white text-sm font-semibold rounded-xl hover:bg-[#0A422F] transition-colors whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
              >
                Confirmar pedido · {formatUsd(desgloseCarrito.totalUsd)} ({formatBs(desgloseCarrito.totalBs)})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
