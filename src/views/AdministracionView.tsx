import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CalendarRange,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  addDaysLocal,
  calcularRangoPeriodoB,
  calcularVariacionPct,
  ComprasComparativaPanel,
  formatRangoCorto,
  getCompraFechaLocalISO,
  getRangoMesActual,
  getRangoPeriodoAnterior,
  getRangoUltimos30Dias,
  isCompraAnulada,
  isFechaEnRango,
  normalizeRango,
  parseLocalISODate,
  PresetPeriodoB,
  ProveedorSelect,
  RangoFechas,
} from '../components/ComprasComparativa';
import { OperationalHeader } from '../components/OperationalHeader';
import { useAuth } from '../store/authStore';
import { useRestaurantStore } from '../store/restaurantStore';
import type {
  CategoriaInventario,
  CondicionPagoCompra,
  CuentaPorCobrar,
  CuentaPorPagar,
  ErpSnapshot,
  EstadoCuenta,
  InventarioItem,
  MetodoPagoErp,
  OrigenProductoInventario,
  PresentacionCompra,
  Proveedor,
  TipoMovimientoInventario,
  UbicacionInventario,
  UnidadInventario,
} from '../types/erp';
import { formatBs, formatTasaBcv, formatUsd, getFechaHoyISO, usdToBs } from '../utils/formatters';

export type AdminSection = 'compras' | 'inventario' | 'cuentas';

interface AdministracionViewProps {
  onNavigate: (path: string) => void;
  section?: AdminSection;
  initialCuentasTab?: 'cxp' | 'cxc';
}

type CuentasTab = 'cxc' | 'cxp';

const ORIGEN_LABELS: Record<OrigenProductoInventario, string> = {
  produccion_propia: 'Elaboración propia',
  compra_directa: 'Venta directa',
};

const CATEGORIA_INV_LABELS: Record<CategoriaInventario, string> = {
  empanadas_pasteles: 'Empanadas y Pasteles',
  arepas_salados: 'Arepas y Salados',
  tortas_postres: 'Tortas y Postres',
  panaderia_panques: 'Panadería y Panqués',
  bebidas_refrescos: 'Refrescos y Bebidas',
  chocolates_golosinas: 'Chocolates y Galletas',
  otros: 'Otros Productos',
};

const PRESENTACION_OPTIONS: Array<{ value: PresentacionCompra; label: string; plural: string }> = [
  { value: 'unidad', label: 'Unidad', plural: 'unidades' },
  { value: 'caja', label: 'Caja', plural: 'cajas' },
  { value: 'display', label: 'Display', plural: 'displays' },
  { value: 'saco', label: 'Saco', plural: 'sacos' },
  { value: 'bulto', label: 'Bulto', plural: 'bultos' },
];

const PRESENTACION_LABEL_MAP: Record<PresentacionCompra, string> = {
  unidad: 'unidad',
  caja: 'caja',
  display: 'display',
  saco: 'saco',
  bulto: 'bulto',
};

interface CompraFormLine {
  itemId: string;
  codigoBusqueda: string;
  presentacion: PresentacionCompra;
  cantidadPresentaciones: string;
  unidadesPorPresentacion: string;
  costoPorPresentacionUsd: string;
  costoUnitarioUsd: string;
  precioVentaUsd: string;
  porcentajeGanancia: string;
  marginSource: 'pvp' | 'pct';
  gravadoIva: boolean;
}

function formatNumInput(val: number, decimals = 2): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  const fixed = val.toFixed(decimals);
  return fixed.replace(/\.?0+$/, '');
}

function diffCalendarDaysLocal(targetISO: string, todayISO: string): number {
  const a = parseLocalISODate(todayISO);
  const b = parseLocalISODate(targetISO);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

const UNIDAD_LABELS: Record<UnidadInventario, string> = {
  und: 'und',
  porcion: 'porción',
  paq: 'paq',
  caja: 'caja',
  botella: 'botella',
  lata: 'lata',
  kg: 'kg',
};

const UBICACIONES: UbicacionInventario[] = [
  'Vitrina / Mostrador',
  'Nevera Autoservicio',
  'Cocina / Caliente',
  'Depósito',
];

const METODO_ERP_LABELS: Record<MetodoPagoErp, string> = {
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  efectivo_usd: 'Efectivo ($)',
  efectivo_bs: 'Efectivo (Bs.)',
  tarjeta: 'Tarjeta',
  biopago: 'Biopago',
};

const TIPO_MOV_LABELS: Record<TipoMovimientoInventario, string> = {
  entrada_compra: 'Compra a proveedor',
  entrada_produccion: 'Lote / Producción',
  salida_venta: 'Venta en POS',
  ajuste_entrada: 'Ajuste (Entrada)',
  ajuste_salida: 'Salida manual',
  merma: 'Merma / Pérdida',
};

const ESTADO_CUENTA_LABELS: Record<EstadoCuenta, string> = {
  pendiente: 'Pendiente',
  parcial: 'Abono parcial',
  pagada: 'Saldada',
};

function formatFechaHoraCorta(ts: number): string {
  try {
    return new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function AdministracionView({
  onNavigate,
  section = 'compras',
  initialCuentasTab,
}: AdministracionViewProps) {
  const { token, user } = useAuth();
  const { state } = useRestaurantStore();
  const tasaBcv = state.cotizacionBcv?.tasaBsPorUsd || 1;
  const hoyISO = getFechaHoyISO(0);

  const [cuentasTab, setCuentasTab] = useState<CuentasTab>(initialCuentasTab ?? 'cxc');
  const [erp, setErp] = useState<ErpSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filtros
  const [busquedaInv, setBusquedaInv] = useState('');
  const [origenFiltroInv, setOrigenFiltroInv] = useState<'todos' | OrigenProductoInventario>('todos');
  const [catFiltroInv, setCatFiltroInv] = useState<'todas' | CategoriaInventario>('todas');
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [verKardex, setVerKardex] = useState(false);

  const [busquedaCompras, setBusquedaCompras] = useState('');
  const [filtroCondicion, setFiltroCondicion] = useState<'todas' | CondicionPagoCompra>('todas');
  const [filtroProveedorId, setFiltroProveedorId] = useState<string>('todos');
  const [rangoA, setRangoA] = useState<RangoFechas>(() => getRangoMesActual(getFechaHoyISO(0)));
  const [compararActivo, setCompararActivo] = useState(false);
  const [presetPeriodoB, setPresetPeriodoB] = useState<PresetPeriodoB>('anterior');
  const [rangoBPersonalizado, setRangoBPersonalizado] = useState<RangoFechas>(() =>
    getRangoPeriodoAnterior(getRangoMesActual(getFechaHoyISO(0)))
  );
  const [compraDetalleId, setCompraDetalleId] = useState<string | null>(null);

  const compraFacturaModal = useMemo(
    () => (compraDetalleId ? erp?.compras.find((x) => x.id === compraDetalleId) ?? null : null),
    [compraDetalleId, erp]
  );

  const proveedorFacturaModal = useMemo(
    () =>
      compraFacturaModal
        ? erp?.proveedores.find(
            (p) =>
              p.id === compraFacturaModal.proveedorId ||
              p.nombre.toLowerCase() === compraFacturaModal.proveedorNombre.toLowerCase()
          ) ?? null
        : null,
    [compraFacturaModal, erp]
  );

  useEffect(() => {
    if (!compraDetalleId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompraDetalleId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compraDetalleId]);

  const [filtroCxp, setFiltroCxp] = useState<'abiertas' | 'pagadas' | 'todas'>('abiertas');
  const [filtroCxc, setFiltroCxc] = useState<'abiertas' | 'pagadas' | 'todas'>('abiertas');

  // Modales Inventario
  const [modalProductoAbierto, setModalProductoAbierto] = useState(false);
  const [editProductoId, setEditProductoId] = useState<string | null>(null);
  const [productoDestinoLineIdx, setProductoDestinoLineIdx] = useState<number | null>(null);
  const [prodSkuActual, setProdSkuActual] = useState('');
  const [prodCodigoBarras, setProdCodigoBarras] = useState('');
  const [prodNombre, setProdNombre] = useState('');
  const [prodOrigen, setProdOrigen] = useState<OrigenProductoInventario>('produccion_propia');
  const [prodCat, setProdCat] = useState<CategoriaInventario>('empanadas_pasteles');
  const [prodUnidad, setProdUnidad] = useState<UnidadInventario>('und');
  const [prodUbicacion, setProdUbicacion] = useState<UbicacionInventario>('Vitrina / Mostrador');
  const [prodStockActual, setProdStockActual] = useState('0');
  const [prodStockMin, setProdStockMin] = useState('6');
  const [prodCostoUsd, setProdCostoUsd] = useState('');
  const [prodPrecioVentaUsd, setProdPrecioVentaUsd] = useState('');
  const [prodMenuId, setProdMenuId] = useState('');

  const [ajusteItem, setAjusteItem] = useState<InventarioItem | null>(null);
  const [ajusteTipo, setAjusteTipo] = useState<
    'entrada_produccion' | 'ajuste_entrada' | 'ajuste_salida' | 'merma'
  >('entrada_produccion');
  const [ajusteCant, setAjusteCant] = useState('');
  const [ajusteRef, setAjusteRef] = useState('');

  // Modal Proveedor
  const [modalProveedorAbierto, setModalProveedorAbierto] = useState(false);
  const [provNombre, setProvNombre] = useState('');
  const [provRif, setProvRif] = useState('');
  const [provTelefono, setProvTelefono] = useState('');
  const [provContacto, setProvContacto] = useState('');
  const [provCat, setProvCat] = useState('Bebidas, Chocolates y Galletas');
  const [provDiasCredito, setProvDiasCredito] = useState('0');

  // Modal Nueva Compra
  const [modalCompraAbierto, setModalCompraAbierto] = useState(false);
  const [cmpProveedorId, setCmpProveedorId] = useState('');
  const [cmpFactura, setCmpFactura] = useState('');
  const [cmpNumeroControl, setCmpNumeroControl] = useState('');
  const [cmpFecha, setCmpFecha] = useState(hoyISO);
  const [cmpCondicion, setCmpCondicion] = useState<CondicionPagoCompra>('contado');
  const [cmpVencimiento, setCmpVencimiento] = useState(() => getFechaHoyISO(7));
  const [cmpMetodoContado, setCmpMetodoContado] = useState<MetodoPagoErp>('pago_movil');
  const [cmpNotas, setCmpNotas] = useState('');
  const [cmpLines, setCmpLines] = useState<CompraFormLine[]>([
    {
      itemId: '',
      codigoBusqueda: '',
      presentacion: 'unidad',
      cantidadPresentaciones: '1',
      unidadesPorPresentacion: '1',
      costoPorPresentacionUsd: '',
      costoUnitarioUsd: '',
      precioVentaUsd: '',
      porcentajeGanancia: '',
      marginSource: 'pvp',
      gravadoIva: true,
    },
  ]);

  // Modal Nueva CXP Manual
  const [modalCxpAbierto, setModalCxpAbierto] = useState(false);
  const [cxpProvId, setCxpProvId] = useState('');
  const [cxpProvNombre, setCxpProvNombre] = useState('');
  const [cxpConcepto, setCxpConcepto] = useState('');
  const [cxpDoc, setCxpDoc] = useState('');
  const [cxpEmision, setCxpEmision] = useState(hoyISO);
  const [cxpVenc, setCxpVenc] = useState(() => getFechaHoyISO(7));
  const [cxpMontoUsd, setCxpMontoUsd] = useState('');
  const [cxpNotas, setCxpNotas] = useState('');

  // Modal Nueva CXC
  const [modalCxcAbierto, setModalCxcAbierto] = useState(false);
  const [cxcCliente, setCxcCliente] = useState('');
  const [cxcDoc, setCxcDoc] = useState('');
  const [cxcTel, setCxcTel] = useState('');
  const [cxcConcepto, setCxcConcepto] = useState('');
  const [cxcPedidoId, setCxcPedidoId] = useState('');
  const [cxcEmision, setCxcEmision] = useState(hoyISO);
  const [cxcVenc, setCxcVenc] = useState(() => getFechaHoyISO(7));
  const [cxcMontoUsd, setCxcMontoUsd] = useState('');
  const [cxcNotas, setCxcNotas] = useState('');

  // Modal Abono / Historial (CXP o CXC)
  const [abonoTarget, setAbonoTarget] = useState<
    | { kind: 'cxp'; cuenta: CuentaPorPagar }
    | { kind: 'cxc'; cuenta: CuentaPorCobrar }
    | null
  >(null);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoMetodo, setAbonoMetodo] = useState<MetodoPagoErp>('pago_movil');
  const [abonoRef, setAbonoRef] = useState('');
  const [abonoNota, setAbonoNota] = useState('');

  const [enviando, setEnviando] = useState(false);

  const cargarErp = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/erp/snapshot', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = (await res.json()) as { ok: boolean; data?: ErpSnapshot; error?: string };
      if (!res.ok || !json.ok || !json.data) {
        setErrorMsg(json.error || 'No se pudo cargar el módulo administrativo.');
      } else {
        setErp(json.data);
      }
    } catch {
      setErrorMsg('Sin conexión con el servidor SQLite.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargarErp();
  }, [cargarErp]);

  const postErp = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
  ): Promise<
    | { ok: true; data?: ErpSnapshot; proveedor?: Proveedor; item?: InventarioItem }
    | { ok: false; error: string }
  > => {
    if (!token) return { ok: false, error: 'Sesión expirada.' };
    setErrorMsg(null);
    setSuccessMsg(null);
    setEnviando(true);
    try {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: ErpSnapshot;
        proveedor?: Proveedor;
        item?: InventarioItem;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        return { ok: false, error: json.error || 'No se pudo completar la operación.' };
      }
      if (json.data) {
        setErp(json.data);
      } else {
        await cargarErp();
      }
      return { ok: true, data: json.data, proveedor: json.proveedor, item: json.item };
    } catch {
      return { ok: false, error: 'Error de red comunicándose con el servidor.' };
    } finally {
      setEnviando(false);
    }
  };

  // KPIs
  const kpis = useMemo(() => {
    const inv = erp?.inventario ?? [];
    const compras = erp?.compras ?? [];
    const cxp = erp?.cuentasPorPagar ?? [];
    const cxc = erp?.cuentasPorCobrar ?? [];

    const valorInvUsd = inv.reduce((s, it) => s + it.stockActual * it.costoUnitarioUsd, 0);
    const bajosStock = inv.filter((it) => it.stockActual <= it.stockMinimo).length;
    const totalPropios = inv.filter((it) => it.origen === 'produccion_propia').length;
    const totalDirectos = inv.filter((it) => it.origen === 'compra_directa').length;

    const mesActual = hoyISO.slice(0, 7);
    const comprasMes = compras.filter((c) => c.fechaISO.startsWith(mesActual));
    const totalComprasMesUsd = comprasMes.reduce((s, c) => s + c.totalUsd, 0);

    const cxpAbiertas = cxp.filter((c) => c.estado !== 'pagada');
    const totalCxpUsd = cxpAbiertas.reduce((s, c) => s + c.saldoPendienteUsd, 0);
    const cxpVencidas = cxpAbiertas.filter((c) => c.fechaVencimientoISO < hoyISO).length;

    const cxcAbiertas = cxc.filter((c) => c.estado !== 'pagada');
    const totalCxcUsd = cxcAbiertas.reduce((s, c) => s + c.saldoPendienteUsd, 0);
    const cxcVencidas = cxcAbiertas.filter((c) => c.fechaVencimientoISO < hoyISO).length;

    return {
      valorInvUsd,
      bajosStock,
      totalProductos: inv.length,
      totalPropios,
      totalDirectos,
      totalComprasMesUsd,
      cantidadComprasMes: comprasMes.length,
      totalCxpUsd,
      cantidadCxpAbiertas: cxpAbiertas.length,
      cxpVencidas,
      totalCxcUsd,
      cantidadCxcAbiertas: cxcAbiertas.length,
      cxcVencidas,
    };
  }, [erp, hoyISO]);

  // Filtros calculados
  const inventarioFiltrado = useMemo(() => {
    const q = busquedaInv.trim().toLowerCase();
    return (erp?.inventario ?? []).filter((it) => {
      if (origenFiltroInv !== 'todos' && it.origen !== origenFiltroInv) return false;
      if (catFiltroInv !== 'todas' && it.categoria !== catFiltroInv) return false;
      if (soloStockBajo && it.stockActual > it.stockMinimo) return false;
      if (
        q &&
        !it.nombre.toLowerCase().includes(q) &&
        !it.codigo.toLowerCase().includes(q) &&
        !(it.codigoBarras ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [erp, busquedaInv, origenFiltroInv, catFiltroInv, soloStockBajo]);

  const inventarioParaCompras = useMemo(() => {
    const list = [...(erp?.inventario ?? [])];
    return list.sort((a, b) => {
      if (a.origen !== b.origen) return a.origen === 'compra_directa' ? -1 : 1;
      return a.nombre.localeCompare(b.nombre);
    });
  }, [erp]);

  const rangoANormalizado = useMemo(
    () => normalizeRango(rangoA.inicio, rangoA.fin),
    [rangoA]
  );

  const rangoB = useMemo(() => {
    if (presetPeriodoB === 'personalizado') {
      return normalizeRango(rangoBPersonalizado.inicio, rangoBPersonalizado.fin);
    }
    return calcularRangoPeriodoB(rangoANormalizado, presetPeriodoB);
  }, [presetPeriodoB, rangoBPersonalizado, rangoANormalizado]);

  const proveedorSeleccionadoObj = useMemo(
    () => (erp?.proveedores ?? []).find((p) => p.id === filtroProveedorId),
    [erp, filtroProveedorId]
  );

  const comprasBaseFiltradas = useMemo(() => {
    const all = erp?.compras ?? [];
    return all.filter((c) => {
      if (filtroProveedorId !== 'todos' && c.proveedorId !== filtroProveedorId) return false;
      if (filtroCondicion !== 'todas' && c.condicionPago !== filtroCondicion) return false;
      return true;
    });
  }, [erp, filtroProveedorId, filtroCondicion]);

  const comprasPeriodoA = useMemo(() => {
    return comprasBaseFiltradas.filter((c) => {
      if (!rangoANormalizado.inicio && !rangoANormalizado.fin) return true;
      return isFechaEnRango(getCompraFechaLocalISO(c), rangoANormalizado);
    });
  }, [comprasBaseFiltradas, rangoANormalizado]);

  const comprasPeriodoB = useMemo(() => {
    if (!compararActivo || (!rangoB.inicio && !rangoB.fin)) return [];
    return comprasBaseFiltradas.filter((c) =>
      isFechaEnRango(getCompraFechaLocalISO(c), rangoB)
    );
  }, [compararActivo, comprasBaseFiltradas, rangoB]);

  const comprasFiltradas = useMemo(() => {
    const q = busquedaCompras.trim().toLowerCase();
    if (!q) return comprasPeriodoA;
    return comprasPeriodoA.filter(
      (c) =>
        c.proveedorNombre.toLowerCase().includes(q) ||
        c.codigo.toLowerCase().includes(q) ||
        c.numeroFactura.toLowerCase().includes(q) ||
        (c.numeroControl ?? '').toLowerCase().includes(q)
    );
  }, [comprasPeriodoA, busquedaCompras]);

  const alertasVencimientoCxp = useMemo(() => {
    const pendientes = (erp?.cuentasPorPagar ?? []).filter(
      (c) => c.estado !== 'pagada' && c.saldoPendienteUsd > 0 && c.fechaVencimientoISO
    );
    const items = pendientes
      .map((c) => {
        const diasRestantes = diffCalendarDaysLocal(c.fechaVencimientoISO, hoyISO);
        return { cuenta: c, diasRestantes };
      })
      .filter((x) => x.diasRestantes <= 3)
      .sort((a, b) => a.diasRestantes - b.diasRestantes);
    const totalUsd = items.reduce((s, x) => s + x.cuenta.saldoPendienteUsd, 0);
    const vencidas = items.filter((x) => x.diasRestantes < 0).length;
    const hoy = items.filter((x) => x.diasRestantes === 0).length;
    const proximas = items.filter((x) => x.diasRestantes > 0).length;
    return { items, totalUsd, vencidas, hoy, proximas };
  }, [erp, hoyISO]);

  const statsComprasA = useMemo(() => {
    const validas = comprasPeriodoA.filter((c) => !isCompraAnulada(c));
    const anuladas = comprasPeriodoA.length - validas.length;
    const totalUsd = validas.reduce((s, c) => s + c.totalUsd, 0);
    return {
      totalUsd,
      cantidadValidas: validas.length,
      anuladas,
    };
  }, [comprasPeriodoA]);

  const statsComprasB = useMemo(() => {
    const validas = comprasPeriodoB.filter((c) => !isCompraAnulada(c));
    const anuladas = comprasPeriodoB.length - validas.length;
    const totalUsd = validas.reduce((s, c) => s + c.totalUsd, 0);
    return {
      totalUsd,
      cantidadValidas: validas.length,
      anuladas,
    };
  }, [comprasPeriodoB]);

  const variacionPeriodoKpi = useMemo(
    () => calcularVariacionPct(statsComprasA.totalUsd, statsComprasB.totalUsd),
    [statsComprasA.totalUsd, statsComprasB.totalUsd]
  );

  const handleToggleComparar = () => {
    setCompararActivo((prev) => {
      const next = !prev;
      if (next && (!rangoA.inicio || !rangoA.fin)) {
        const mesActual = getRangoMesActual(hoyISO);
        setRangoA(mesActual);
        setRangoBPersonalizado(getRangoPeriodoAnterior(mesActual));
      } else if (next && presetPeriodoB === 'personalizado' && (!rangoBPersonalizado.inicio || !rangoBPersonalizado.fin)) {
        setRangoBPersonalizado(getRangoPeriodoAnterior(rangoANormalizado));
      }
      return next;
    });
  };

  const handleSelectPresetB = (preset: PresetPeriodoB) => {
    setPresetPeriodoB(preset);
    if (preset !== 'personalizado') {
      setRangoBPersonalizado(calcularRangoPeriodoB(rangoANormalizado, preset));
    }
  };

  const cxpFiltradas = useMemo(() => {
    return (erp?.cuentasPorPagar ?? []).filter((c) => {
      if (filtroCxp === 'abiertas') return c.estado !== 'pagada';
      if (filtroCxp === 'pagadas') return c.estado === 'pagada';
      return true;
    });
  }, [erp, filtroCxp]);

  const cxcFiltradas = useMemo(() => {
    return (erp?.cuentasPorCobrar ?? []).filter((c) => {
      if (filtroCxc === 'abiertas') return c.estado !== 'pagada';
      if (filtroCxc === 'pagadas') return c.estado === 'pagada';
      return true;
    });
  }, [erp, filtroCxc]);

  // Handlers Inventario
  const abrirNuevoProducto = () => {
    setEditProductoId(null);
    setProductoDestinoLineIdx(null);
    setProdSkuActual('');
    setProdCodigoBarras('');
    setProdNombre('');
    setProdOrigen('produccion_propia');
    setProdCat('empanadas_pasteles');
    setProdUnidad('und');
    setProdUbicacion('Vitrina / Mostrador');
    setProdStockActual('0');
    setProdStockMin('6');
    setProdCostoUsd('');
    setProdPrecioVentaUsd('');
    setProdMenuId('');
    setModalProductoAbierto(true);
  };

  const abrirNuevoProductoDesdeCompra = (lineIdx: number) => {
    const line = cmpLines[lineIdx];
    const codigoIngresado = line?.codigoBusqueda.trim() || '';
    const matchExistente = codigoIngresado ? findProductoPorCodigo(codigoIngresado) : undefined;
    setEditProductoId(null);
    setProductoDestinoLineIdx(lineIdx);
    setProdSkuActual('');
    setProdCodigoBarras(!matchExistente ? codigoIngresado : '');
    setProdNombre('');
    setProdOrigen('compra_directa');
    setProdCat('bebidas_refrescos');
    setProdUnidad('und');
    setProdUbicacion('Nevera Autoservicio');
    setProdStockActual('0');
    setProdStockMin('6');
    setProdCostoUsd(line?.costoUnitarioUsd || '');
    setProdPrecioVentaUsd(line?.precioVentaUsd || '');
    setProdMenuId('');
    setModalProductoAbierto(true);
  };

  const abrirEditarProducto = (item: InventarioItem) => {
    setEditProductoId(item.id);
    setProductoDestinoLineIdx(null);
    setProdSkuActual(item.codigo);
    setProdCodigoBarras(item.codigoBarras || '');
    setProdNombre(item.nombre);
    setProdOrigen(item.origen);
    setProdCat(item.categoria);
    setProdUnidad(item.unidad);
    setProdUbicacion(item.ubicacion);
    setProdStockActual(String(item.stockActual));
    setProdStockMin(String(item.stockMinimo));
    setProdCostoUsd(String(item.costoUnitarioUsd));
    setProdPrecioVentaUsd(String(item.precioVentaUsd ?? 0));
    setProdMenuId(item.menuItemId || '');
    setModalProductoAbierto(true);
  };

  const handleGuardarProducto = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      codigoBarras: prodCodigoBarras.trim() || undefined,
      nombre: prodNombre.trim(),
      origen: prodOrigen,
      categoria: prodCat,
      unidad: prodUnidad,
      ubicacion: prodUbicacion,
      stockActual: Number(prodStockActual) || 0,
      stockMinimo: Number(prodStockMin) || 0,
      costoUnitarioUsd: Number(prodCostoUsd) || 0,
      precioVentaUsd: Number(prodPrecioVentaUsd) || 0,
      menuItemId: prodMenuId || undefined,
    };
    const res = editProductoId
      ? await postErp(`/api/erp/inventario/${encodeURIComponent(editProductoId)}`, 'PATCH', payload)
      : await postErp('/api/erp/inventario', 'POST', payload);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    const createdItem = res.item;
    const targetIdx = productoDestinoLineIdx;
    setModalProductoAbierto(false);
    setProductoDestinoLineIdx(null);

    if (!editProductoId && createdItem && targetIdx !== null) {
      updateCmpLine(targetIdx, (l) => {
        const unid =
          l.presentacion === 'unidad'
            ? 1
            : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
        const costoUnit =
          createdItem.costoUnitarioUsd > 0
            ? createdItem.costoUnitarioUsd
            : Number(l.costoUnitarioUsd) || 0;
        const pvp =
          createdItem.precioVentaUsd > 0
            ? createdItem.precioVentaUsd
            : Number(l.precioVentaUsd) || 0;
        const pct = costoUnit > 0 && pvp > 0 ? ((pvp - costoUnit) / costoUnit) * 100 : 0;
        return {
          ...l,
          itemId: createdItem.id,
          codigoBusqueda: createdItem.codigoBarras || createdItem.codigo,
          costoUnitarioUsd: costoUnit > 0 ? formatNumInput(costoUnit, 4) : l.costoUnitarioUsd,
          costoPorPresentacionUsd:
            costoUnit > 0 ? formatNumInput(costoUnit * unid, 4) : l.costoPorPresentacionUsd,
          precioVentaUsd: pvp > 0 ? formatNumInput(pvp, 2) : l.precioVentaUsd,
          porcentajeGanancia:
            costoUnit > 0 && pvp > 0 ? formatNumInput(pct, 2) : l.porcentajeGanancia,
          marginSource: 'pvp',
        };
      });
      setSuccessMsg(`Producto "${createdItem.nombre}" (${createdItem.codigo}) agregado y seleccionado en la compra.`);
      return;
    }

    setSuccessMsg(
      editProductoId ? 'Producto actualizado en inventario.' : 'Producto agregado al inventario.'
    );
  };

  const handleEliminarProducto = async (item: InventarioItem) => {
    const res = await postErp(`/api/erp/inventario/${encodeURIComponent(item.id)}`, 'DELETE');
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setSuccessMsg(`"${item.nombre}" eliminado del inventario.`);
  };

  const handleAjustarStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ajusteItem) return;
    const res = await postErp(`/api/erp/inventario/${encodeURIComponent(ajusteItem.id)}/ajuste`, 'POST', {
      tipo: ajusteTipo,
      cantidad: Number(ajusteCant),
      referencia: ajusteRef.trim(),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setAjusteItem(null);
    setAjusteCant('');
    setAjusteRef('');
    setSuccessMsg('Movimiento de inventario registrado.');
  };

  // Handler Proveedor
  const handleGuardarProveedor = async (e: React.FormEvent) => {
    e.preventDefault();
    const dias = Math.max(0, Math.min(365, Math.floor(Number(provDiasCredito) || 0)));
    const res = await postErp('/api/erp/proveedores', 'POST', {
      nombre: provNombre.trim(),
      rif: provRif.trim(),
      telefono: provTelefono.trim(),
      contacto: provContacto.trim(),
      categoriaPrincipal: provCat.trim(),
      diasCredito: dias,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    const createdProv = res.proveedor;
    setModalProveedorAbierto(false);
    setProvNombre('');
    setProvRif('');
    setProvTelefono('');
    setProvContacto('');
    setProvDiasCredito('0');
    if (createdProv && modalCompraAbierto) {
      setCmpProveedorId(createdProv.id);
      const diasProv = Math.max(0, createdProv.diasCredito ?? 0);
      if (diasProv > 0) {
        setCmpCondicion('credito');
        setCmpVencimiento(addDaysLocal(cmpFecha || hoyISO, diasProv));
      } else {
        setCmpCondicion('contado');
      }
      setSuccessMsg(
        diasProv > 0
          ? `Proveedor "${createdProv.nombre}" creado y seleccionado (${diasProv} día(s) de crédito).`
          : `Proveedor "${createdProv.nombre}" creado y seleccionado en la compra.`
      );
      return;
    }
    setSuccessMsg(
      dias > 0
        ? `Proveedor guardado con ${dias} día${dias === 1 ? '' : 's'} de crédito.`
        : 'Proveedor guardado en la base de datos.'
    );
  };

  const buildLineaInicial = (item?: InventarioItem): CompraFormLine => {
    const costo = item?.costoUnitarioUsd ?? 0;
    const pvp = item?.precioVentaUsd ?? 0;
    const pct = costo > 0 && pvp > 0 ? ((pvp - costo) / costo) * 100 : 0;
    return {
      itemId: item?.id ?? '',
      codigoBusqueda: item ? item.codigoBarras || item.codigo : '',
      presentacion: 'unidad',
      cantidadPresentaciones: '1',
      unidadesPorPresentacion: '1',
      costoPorPresentacionUsd: costo > 0 ? formatNumInput(costo, 4) : '',
      costoUnitarioUsd: costo > 0 ? formatNumInput(costo, 4) : '',
      precioVentaUsd: pvp > 0 ? formatNumInput(pvp, 2) : '',
      porcentajeGanancia: costo > 0 && pvp > 0 ? formatNumInput(pct, 2) : '',
      marginSource: 'pvp',
      gravadoIva: true,
    };
  };

  const findProductoPorCodigo = (rawCode: string): InventarioItem | undefined => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return undefined;
    return (erp?.inventario ?? []).find(
      (it) =>
        it.codigo.toLowerCase() === q ||
        (it.codigoBarras ? it.codigoBarras.toLowerCase() === q : false)
    );
  };

  // Handler Compra
  const abrirNuevaCompra = () => {
    const primerProvObj = erp?.proveedores[0];
    const primerProvId = primerProvObj?.id ?? '';
    const dias = Math.max(0, primerProvObj?.diasCredito ?? 0);
    setCmpProveedorId(primerProvId);
    setCmpFactura('');
    setCmpNumeroControl('');
    setCmpFecha(hoyISO);
    setCmpCondicion(dias > 0 ? 'credito' : 'contado');
    setCmpVencimiento(addDaysLocal(hoyISO, dias > 0 ? dias : 7));
    setCmpMetodoContado('pago_movil');
    setCmpNotas('');
    setCmpLines([buildLineaInicial()]);
    setModalCompraAbierto(true);
  };

  const cmpProveedorActual = useMemo(
    () => (erp?.proveedores ?? []).find((p) => p.id === cmpProveedorId),
    [erp, cmpProveedorId]
  );

  const handleSeleccionarProveedorCompra = (nextId: string) => {
    setCmpProveedorId(nextId);
    const prov = (erp?.proveedores ?? []).find((p) => p.id === nextId);
    const dias = Math.max(0, prov?.diasCredito ?? 0);
    if (dias > 0) {
      setCmpCondicion('credito');
      setCmpVencimiento(addDaysLocal(cmpFecha || hoyISO, dias));
    } else {
      setCmpCondicion('contado');
    }
  };

  const handleCambiarFechaCompra = (nextFecha: string) => {
    setCmpFecha(nextFecha);
    const dias = Math.max(0, cmpProveedorActual?.diasCredito ?? 0);
    if (nextFecha && dias > 0 && cmpCondicion === 'credito') {
      setCmpVencimiento(addDaysLocal(nextFecha, dias));
    }
  };

  const updateCmpLine = (idx: number, updater: (line: CompraFormLine) => CompraFormLine) => {
    setCmpLines((prev) => prev.map((l, i) => (i === idx ? updater(l) : l)));
  };

  const cmpTotales = useMemo(() => {
    let gravado = 0;
    let exento = 0;
    for (const l of cmpLines) {
      const cantPres = Number(l.cantidadPresentaciones) || 0;
      const costoPres = Number(l.costoPorPresentacionUsd) || 0;
      const sub = cantPres > 0 && costoPres > 0 ? cantPres * costoPres : 0;
      if (l.gravadoIva) {
        gravado += sub;
      } else {
        exento += sub;
      }
    }
    const subtotal = gravado + exento;
    const iva = gravado * 0.16;
    const total = subtotal + iva;
    return { gravado, exento, subtotal, iva, total };
  }, [cmpLines]);

  const cmpTotalUsd = cmpTotales.total;

  const handleGuardarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await postErp('/api/erp/compras', 'POST', {
      proveedorId: cmpProveedorId,
      numeroFactura: cmpFactura.trim(),
      numeroControl: cmpNumeroControl.trim(),
      fechaISO: cmpFecha,
      condicionPago: cmpCondicion,
      fechaVencimientoISO: cmpCondicion === 'credito' ? cmpVencimiento : undefined,
      metodoPagoContado: cmpCondicion === 'contado' ? cmpMetodoContado : undefined,
      aplicaIva: cmpTotales.gravado > 0,
      notas: cmpNotas.trim(),
      items: cmpLines.map((l) => {
        const unidPorPres =
          l.presentacion === 'unidad'
            ? 1
            : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
        const cantPres = Number(l.cantidadPresentaciones) || 0;
        const costoPres = Number(l.costoPorPresentacionUsd) || 0;
        const costoUnit =
          Number(l.costoUnitarioUsd) || (unidPorPres > 0 ? costoPres / unidPorPres : 0);
        return {
          itemId: l.itemId,
          presentacion: l.presentacion,
          unidadesPorPresentacion: unidPorPres,
          cantidadPresentaciones: cantPres,
          cantidad: cantPres * unidPorPres,
          costoPorPresentacionUsd: costoPres,
          costoUnitarioUsd: costoUnit,
          precioVentaUsd: Number(l.precioVentaUsd) || 0,
          porcentajeGanancia: Number(l.porcentajeGanancia) || 0,
          gravadoIva: l.gravadoIva,
        };
      }),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setModalCompraAbierto(false);
    setSuccessMsg(
      cmpCondicion === 'credito'
        ? `Compra registrada: stock actualizado y aviso de vencimiento creado (${cmpVencimiento}).`
        : 'Compra de contado registrada y stock sumado al Inventario.'
    );
  };

  // Handler Nueva CXP manual
  const handleGuardarCxp = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await postErp('/api/erp/cxp', 'POST', {
      proveedorId: cxpProvId || undefined,
      proveedorNombre: cxpProvNombre.trim(),
      concepto: cxpConcepto.trim(),
      numeroDocumento: cxpDoc.trim(),
      fechaEmisionISO: cxpEmision,
      fechaVencimientoISO: cxpVenc,
      montoTotalUsd: Number(cxpMontoUsd),
      notas: cxpNotas.trim(),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setModalCxpAbierto(false);
    setCxpProvId('');
    setCxpProvNombre('');
    setCxpConcepto('');
    setCxpDoc('');
    setCxpMontoUsd('');
    setCxpNotas('');
    setSuccessMsg('Cuenta por pagar registrada.');
  };

  // Handler Nueva CXC
  const handleGuardarCxc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await postErp('/api/erp/cxc', 'POST', {
      clienteNombre: cxcCliente.trim(),
      clienteDocumento: cxcDoc.trim(),
      clienteTelefono: cxcTel.trim(),
      concepto: cxcConcepto.trim(),
      pedidoId: cxcPedidoId || undefined,
      fechaEmisionISO: cxcEmision,
      fechaVencimientoISO: cxcVenc,
      montoTotalUsd: Number(cxcMontoUsd),
      notas: cxcNotas.trim(),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setModalCxcAbierto(false);
    setCxcCliente('');
    setCxcDoc('');
    setCxcTel('');
    setCxcConcepto('');
    setCxcPedidoId('');
    setCxcMontoUsd('');
    setCxcNotas('');
    setSuccessMsg('Cuenta por cobrar registrada.');
  };

  // Handler Abono CXP / CXC
  const abrirModalAbono = (target: { kind: 'cxp'; cuenta: CuentaPorPagar } | { kind: 'cxc'; cuenta: CuentaPorCobrar }) => {
    setAbonoTarget(target);
    setAbonoMonto(
      target.cuenta.saldoPendienteUsd > 0 ? String(target.cuenta.saldoPendienteUsd.toFixed(2)) : ''
    );
    setAbonoMetodo('pago_movil');
    setAbonoRef('');
    setAbonoNota('');
  };

  const handleGuardarAbono = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!abonoTarget) return;
    const url =
      abonoTarget.kind === 'cxp'
        ? `/api/erp/cxp/${encodeURIComponent(abonoTarget.cuenta.id)}/abono`
        : `/api/erp/cxc/${encodeURIComponent(abonoTarget.cuenta.id)}/abono`;
    const res = await postErp(url, 'POST', {
      montoUsd: Number(abonoMonto),
      metodo: abonoMetodo,
      referencia: abonoRef.trim(),
      nota: abonoNota.trim(),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setAbonoTarget(null);
    setSuccessMsg(
      abonoTarget.kind === 'cxp'
        ? 'Pago / abono registrado en Cuentas por Pagar.'
        : 'Cobro / abono registrado en Cuentas por Cobrar.'
    );
  };

  const pedidosParaVincularCxc = useMemo(
    () => state.pedidos.filter((p) => p.estado !== 'rechazado').slice(0, 12),
    [state.pedidos]
  );

  const activeHeaderPath =
    section === 'compras'
      ? ('/compras' as const)
      : section === 'inventario'
        ? ('/inventario' as const)
        : ('/cuentas' as const);

  const sectionTitle =
    section === 'compras'
      ? 'Compras'
      : section === 'inventario'
        ? 'Inventario'
        : 'Cuentas';

  const sectionSubtitle =
    section === 'compras'
      ? 'Registro de compras a proveedores y facturas'
      : section === 'inventario'
        ? 'Productos terminados, venta directa y kardex'
        : 'Control de Cuentas por Cobrar (CXC) y Cuentas por Pagar (CXP)';

  const balanceCuentasUsd = kpis.totalCxcUsd - kpis.totalCxpUsd;

  return (
    <div className="min-h-screen text-[#0F291E] transition-colors dark:text-[#F8F1E6]">
      <OperationalHeader
        activePath={activeHeaderPath}
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Encabezado del módulo */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="text-left">
            <p className="text-xs font-semibold text-[#0E5A40] mb-0.5 dark:text-[#E5BE73]">
              Gestión ERP
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F291E] dark:text-[#F8F1E6]">
              {sectionTitle}
            </h1>
            <p className="text-xs text-[#3F6250] mt-1 flex flex-wrap items-center gap-2 dark:text-[#D8C3B0]">
              <span>{sectionSubtitle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Tasa BCV activa: {formatTasaBcv(tasaBcv)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {section === 'compras' && (
              <button
                type="button"
                onClick={abrirNuevaCompra}
                className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Registrar Compra</span>
              </button>
            )}

            {section === 'inventario' && (
              <button
                type="button"
                onClick={abrirNuevoProducto}
                className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo Producto</span>
              </button>
            )}

            {section === 'cuentas' && (
              <>
                <button
                  type="button"
                  onClick={() => setModalCxpAbierto(true)}
                  className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white hover:bg-[#0A422F] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Cuenta por Pagar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalCxcAbierto(true)}
                  className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Cuenta por Cobrar</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Avisos de estado */}
        {errorMsg && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-2.5 text-xs text-[#B91C1C] flex items-center justify-between gap-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </span>
            <button type="button" onClick={() => setErrorMsg(null)} aria-label="Cerrar error">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="bg-[#E3F6EA] border border-[#CBEAD4] rounded-xl px-4 py-2.5 text-xs text-[#0E5A40] flex items-center justify-between gap-2 dark:bg-[#E5BE73]/15 dark:border-[#432D26] dark:text-[#E5BE73]">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </span>
            <button type="button" onClick={() => setSuccessMsg(null)} aria-label="Cerrar aviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPIs específicos del módulo */}
        {section === 'compras' && (
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                  {rangoANormalizado.inicio || rangoANormalizado.fin
                    ? 'Total Periodo A'
                    : 'Total Filtrado'}
                </p>
                {compararActivo && (
                  <span
                    className={`text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-xl ${
 variacionPeriodoKpi.tipo === 'na'
 ? 'bg-[#ECF9F0] text-[#3F6250] dark:bg-[#2E1F1B] dark:text-[#D8C3B0]'
 : variacionPeriodoKpi.tipo === 'nuevo'
 ? 'bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
 : (variacionPeriodoKpi.pct ?? 0) > 0
 ? 'bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:text-[#FCA5A5]'
 : 'bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
 }`}
                  >
                    {variacionPeriodoKpi.label} vs B
                  </span>
                )}
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                {formatUsd(statsComprasA.totalUsd)}
              </p>
              <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {formatBs(usdToBs(statsComprasA.totalUsd, tasaBcv))}
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                {statsComprasA.cantidadValidas} factura{statsComprasA.cantidadValidas === 1 ? '' : 's'}
                {filtroProveedorId !== 'todos' && proveedorSeleccionadoObj
                  ? ` · ${proveedorSeleccionadoObj.nombre}`
                  : ' · Todos los proveedores'}
                {statsComprasA.anuladas > 0 ? ` · ${statsComprasA.anuladas} anulada(s) excl.` : ''}
              </p>
            </div>

            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                {compararActivo ? 'Total Periodo B' : 'Historial Total'}
              </p>
              <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                {compararActivo ? formatUsd(statsComprasB.totalUsd) : erp?.compras.length ?? 0}
              </p>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {compararActivo
                  ? formatBs(usdToBs(statsComprasB.totalUsd, tasaBcv))
                  : 'Compras registradas'}
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                {compararActivo
                  ? `${statsComprasB.cantidadValidas} factura${statsComprasB.cantidadValidas === 1 ? '' : 's'} · ${formatRangoCorto(rangoB)}`
                  : `${erp?.proveedores.length ?? 0} proveedores activos`}
              </p>
            </div>

            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Catálogo de Compra Directa</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                {inventarioParaCompras.length}
              </p>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                Productos disponibles para reponer
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                Cada compra actualiza existencias automáticamente
              </p>
            </div>
          </section>
        )}

        {section === 'inventario' && (
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Valor en Inventario</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                {formatUsd(kpis.valorInvUsd)}
              </p>
              <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {formatBs(usdToBs(kpis.valorInvUsd, tasaBcv))}
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                Costo total de existencias actuales
              </p>
            </div>

            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Productos Terminados</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                {kpis.totalProductos}
              </p>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {kpis.totalPropios} elaboración propia · {kpis.totalDirectos} venta directa
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                {erp?.movimientos.length ?? 0} movimientos en kardex
              </p>
            </div>

            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Alertas de Stock Bajo</p>
              <p
                className={`font-mono-tabular text-2xl font-bold ${
 kpis.bajosStock > 0
 ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
 : 'text-[#0E5A40] dark:text-[#E5BE73]'
 }`}
              >
                {kpis.bajosStock}
              </p>
              <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                {kpis.bajosStock > 0 ? 'Productos en mínimo o agotados' : 'Todo con stock saludable'}
              </p>
              <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                Descuento automático al aprobar en Caja
              </p>
            </div>
          </section>
        )}

        {section === 'cuentas' && (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Cuentas por Cobrar (CXC)</p>
                <p className="font-mono-tabular text-2xl font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                  {formatUsd(kpis.totalCxcUsd)}
                </p>
                <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  {formatBs(usdToBs(kpis.totalCxcUsd, tasaBcv))}
                </p>
                <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                  {kpis.cantidadCxcAbiertas} por cobrar
                  {kpis.cxcVencidas > 0 ? ` · ${kpis.cxcVencidas} vencida(s)` : ''}
                </p>
              </div>

              <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Cuentas por Pagar (CXP)</p>
                <p className="font-mono-tabular text-2xl font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                  {formatUsd(kpis.totalCxpUsd)}
                </p>
                <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  {formatBs(usdToBs(kpis.totalCxpUsd, tasaBcv))}
                </p>
                <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                  {kpis.cantidadCxpAbiertas} por pagar
                  {kpis.cxpVencidas > 0 ? ` · ${kpis.cxpVencidas} vencida(s)` : ''}
                </p>
              </div>

              <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-1 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                <p className="text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">Balance Neto (CXC − CXP)</p>
                <p
                  className={`font-mono-tabular text-2xl font-bold ${
 balanceCuentasUsd >= 0
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#B91C1C] dark:text-[#FCA5A5]'
 }`}
                >
                  {balanceCuentasUsd >= 0 ? '+' : ''}
                  {formatUsd(balanceCuentasUsd)}
                </p>
                <p className="font-mono-tabular text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  {formatBs(usdToBs(balanceCuentasUsd, tasaBcv))}
                </p>
                <p className="text-[11px] text-[#3F6250] pt-1 dark:text-[#D8C3B0]">
                  {balanceCuentasUsd >= 0 ? 'Saldo neto a favor' : 'Saldo neto por cubrir'}
                </p>
              </div>
            </section>

            {/* Sub-pestañas exclusivas de Cuentas: CXC y CXP */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl dark:bg-[#2E1F1B] dark:border-[#432D26]">
                {(
                  [
                    { id: 'cxc', label: 'Cuentas por Cobrar (CXC)', count: kpis.cantidadCxcAbiertas },
                    { id: 'cxp', label: 'Cuentas por Pagar (CXP)', count: kpis.cantidadCxpAbiertas },
                  ] as const
                ).map((item) => {
                  const active = cuentasTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCuentasTab(item.id)}
                      className={`px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
 active
 ? 'bg-white text-[#0F291E] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#221714] dark:text-[#F8F1E6] dark:shadow-none'
 : 'text-[#3F6250] hover:text-[#0F291E] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]'
 }`}
                    >
                      {item.label} ({item.count})
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Contenido principal */}
        {loading ? (
          <div className="bg-white border border-[#CBEAD4] rounded-2xl p-8 text-center text-xs text-[#3F6250] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:text-[#D8C3B0]">
            Cargando datos desde SQLite...
          </div>
        ) : (
          <>
            {/* ================= SECCIÓN: INVENTARIO ================= */}
            {section === 'inventario' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <Search className="w-4 h-4 text-[#3F6250] absolute left-3 top-1/2 -translate-y-1/2 dark:text-[#D8C3B0]" />
                      <input
                        type="text"
                        value={busquedaInv}
                        onChange={(e) => setBusquedaInv(e.target.value)}
                        placeholder="Buscar producto, SKU o cód. barras..."
                        className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>

                    <select
                      value={origenFiltroInv}
                      onChange={(e) =>
                        setOrigenFiltroInv(e.target.value as 'todos' | OrigenProductoInventario)
                      }
                      className="text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    >
                      <option value="todos">Todos los orígenes</option>
                      <option value="produccion_propia">Elaboración propia</option>
                      <option value="compra_directa">Venta directa (comprados)</option>
                    </select>

                    <select
                      value={catFiltroInv}
                      onChange={(e) => setCatFiltroInv(e.target.value as 'todas' | CategoriaInventario)}
                      className="text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    >
                      <option value="todas">Todas las categorías</option>
                      {(Object.keys(CATEGORIA_INV_LABELS) as CategoriaInventario[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORIA_INV_LABELS[cat]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setSoloStockBajo((v) => !v)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
 soloStockBajo
 ? 'bg-[#FEF9E7] border-[#7FD19C] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45 dark:text-[#E5BE73]'
 : 'bg-[#ECF9F0] border-[#CBEAD4] text-[#3F6250] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0]'
 }`}
                    >
                      Stock bajo ({kpis.bajosStock})
                    </button>

                    <button
                      type="button"
                      onClick={() => setVerKardex((v) => !v)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
 verKardex
 ? 'bg-[#0E5A40] border-[#0E5A40] text-white dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#ECF9F0] border-[#CBEAD4] text-[#3F6250] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0]'
 }`}
                    >
                      {verKardex ? 'Ver Existencias' : `Kardex (${erp?.movimientos.length ?? 0})`}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={abrirNuevoProducto}
                    className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white hover:bg-[#0A422F] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nuevo Producto</span>
                  </button>
                </div>

                {verKardex ? (
                  <div className="bg-white border border-[#CBEAD4] rounded-xl overflow-hidden dark:bg-[#221714] dark:border-[#432D26]">
                    <div className="px-5 py-3.5 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
                      <h2 className="text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Historial de Movimientos de Inventario (Kardex)
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#CBEAD4] bg-[#0E5A40] text-white uppercase tracking-wider text-[11px] font-bold dark:border-[#432D26] dark:bg-[#160F0D] dark:text-[#D8C3B0]">
                            <th className="py-2.5 px-4">Fecha / Hora</th>
                            <th className="py-2.5 px-4">Producto</th>
                            <th className="py-2.5 px-4">Movimiento</th>
                            <th className="py-2.5 px-4 text-right">Cantidad</th>
                            <th className="py-2.5 px-4">Referencia</th>
                            <th className="py-2.5 px-4">Responsable</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                          {(erp?.movimientos ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-[#3F6250] dark:text-[#D8C3B0]">
                                Sin movimientos registrados todavía.
                              </td>
                            </tr>
                          ) : (
                            (erp?.movimientos ?? []).map((mov) => {
                              const esEntrada =
                                mov.tipo === 'entrada_compra' ||
                                mov.tipo === 'entrada_produccion' ||
                                mov.tipo === 'ajuste_entrada';
                              return (
                                <tr key={mov.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                                  <td className="py-2.5 px-4 font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                    {formatFechaHoraCorta(mov.creadoEn)}
                                  </td>
                                  <td className="py-2.5 px-4 font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                    {mov.itemNombre}
                                  </td>
                                  <td className="py-2.5 px-4 text-[#3F6250] dark:text-[#D8C3B0]">
                                    {TIPO_MOV_LABELS[mov.tipo] ?? mov.tipo}
                                  </td>
                                  <td
                                    className={`py-2.5 px-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
 esEntrada
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#B91C1C] dark:text-[#FCA5A5]'
 }`}
                                  >
                                    {esEntrada ? '+' : '-'}
                                    {mov.cantidad} {mov.unidad}
                                  </td>
                                  <td className="py-2.5 px-4 text-[#3F6250] dark:text-[#D8C3B0]">{mov.referencia}</td>
                                  <td className="py-2.5 px-4 text-[#3F6250] dark:text-[#D8C3B0]">{mov.creadoPor}</td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-[#CBEAD4] rounded-xl overflow-hidden dark:bg-[#221714] dark:border-[#432D26]">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#CBEAD4] bg-[#0E5A40] text-white uppercase tracking-wider text-[11px] font-bold dark:border-[#432D26] dark:bg-[#160F0D] dark:text-[#D8C3B0]">
                            <th className="py-2.5 px-4">SKU / Barras</th>
                            <th className="py-2.5 px-4">Producto / Origen y Ubicación</th>
                            <th className="py-2.5 px-4">Categoría</th>
                            <th className="py-2.5 px-4 text-right">Existencia</th>
                            <th className="py-2.5 px-4 text-right">Costo Unit.</th>
                            <th className="py-2.5 px-4 text-right">P. Venta</th>
                            <th className="py-2.5 px-4">Estado</th>
                            <th className="py-2.5 px-4 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                          {inventarioFiltrado.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-10 text-center text-[#3F6250] space-y-2 dark:text-[#D8C3B0]">
                                <p>No hay productos que coincidan con el filtro.</p>
                                <button
                                  type="button"
                                  onClick={abrirNuevoProducto}
                                  className="px-4 py-2 bg-[#0E5A40] text-white rounded-xl font-semibold hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                                >
                                  Registrar primer producto
                                </button>
                              </td>
                            </tr>
                          ) : (
                            inventarioFiltrado.map((item) => {
                              const bajo = item.stockActual <= item.stockMinimo;
                              const vinculadoCarta = item.menuItemId
                                ? state.menu.find((m) => m.id === item.menuItemId)
                                : undefined;
                              return (
                                <tr key={item.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                                  <td className="py-3 px-4 font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                    <span className="block font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                      {item.codigo}
                                    </span>
                                    {item.codigoBarras && (
                                      <span className="block text-[10px] text-[#3F6250] dark:text-[#D8C3B0]">
                                        {item.codigoBarras}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4">
                                    <p className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">{item.nombre}</p>
                                    <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                      <span
                                        className={
                                          item.origen === 'produccion_propia'
                                            ? 'font-medium text-[#0E5A40] dark:text-[#E5BE73]'
                                            : 'font-medium text-[#0E5A40] dark:text-[#E5BE73]'
                                        }
                                      >
                                        {ORIGEN_LABELS[item.origen]}
                                      </span>
                                      <span> · {item.ubicacion}</span>
                                      {vinculadoCarta && (
                                        <span> · Carta: {vinculadoCarta.nombre}</span>
                                      )}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4 text-[#3F6250] dark:text-[#D8C3B0]">
                                    {CATEGORIA_INV_LABELS[item.categoria] ?? item.categoria}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                                      {item.stockActual} {UNIDAD_LABELS[item.unidad] ?? item.unidad}
                                    </span>
                                    <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                      Mín: {item.stockMinimo} {UNIDAD_LABELS[item.unidad] ?? item.unidad}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                      {formatUsd(item.costoUnitarioUsd)}
                                    </span>
                                    <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                      {formatBs(usdToBs(item.costoUnitarioUsd, tasaBcv))}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    {item.precioVentaUsd > 0 ? (
                                      <>
                                        <span className="font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                                          {formatUsd(item.precioVentaUsd)}
                                        </span>
                                        <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                          {formatBs(usdToBs(item.precioVentaUsd, tasaBcv))}
                                        </span>
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Sin PVP</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {bajo ? (
                                      <span className="inline-flex items-center gap-1 text-[#0E5A40] font-semibold dark:text-[#E5BE73]">
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                        <span>Stock bajo</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[#0E5A40] font-medium dark:text-[#E5BE73]">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Disponible</span>
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAjusteItem(item);
                                          setAjusteTipo(
                                            item.origen === 'produccion_propia'
                                              ? 'entrada_produccion'
                                              : 'ajuste_entrada'
                                          );
                                          setAjusteCant('');
                                          setAjusteRef('');
                                        }}
                                        className="px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] font-semibold hover:border-[#0E5A40]/60 inline-flex items-center gap-1 dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73]"
                                      >
                                        <ArrowDownUp className="w-3 h-3" />
                                        <span>Mover</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => abrirEditarProducto(item)}
                                        className="px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-white text-[#3F6250] hover:text-[#0F291E] font-semibold dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0] dark:hover:text-[#F8F1E6]"
                                      >
                                        Editar
                                      </button>
                                      {user?.rol === 'admin' && (
                                        <button
                                          type="button"
                                          onClick={() => void handleEliminarProducto(item)}
                                          className="p-1.5 rounded-xl border border-[#CBEAD4] text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#432D26] dark:text-[#FCA5A5] dark:hover:bg-[#CE1408]/25"
                                          aria-label={`Eliminar ${item.nombre}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ================= SECCIÓN: COMPRAS ================= */}
            {section === 'compras' && (
              <section className="space-y-4">
                {alertasVencimientoCxp.items.length > 0 && (
                  <div
                    role="alert"
                    className={`rounded-xl border p-4 flex flex-wrap items-start justify-between gap-3 ${
 alertasVencimientoCxp.vencidas > 0 || alertasVencimientoCxp.hoy > 0
 ? 'bg-[#EF4444]/10 border-[#FECACA] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45'
 : 'bg-[#FEF9E7] border-[#CBEAD4] dark:bg-[#E5BE73]/15 dark:border-[#432D26]'
 }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <AlertTriangle
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
 alertasVencimientoCxp.vencidas > 0 || alertasVencimientoCxp.hoy > 0
 ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
 : 'text-[#0F291E] dark:text-[#F8F1E6]'
 }`}
                      />
                      <div className="space-y-1 min-w-0">
                        <p
                          className={`text-xs font-bold ${
 alertasVencimientoCxp.vencidas > 0 || alertasVencimientoCxp.hoy > 0
 ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
 : 'text-[#0F291E] dark:text-[#F8F1E6]'
 }`}
                        >
                          Aviso de vencimiento de crédito con proveedores:{' '}
                          {alertasVencimientoCxp.vencidas > 0
                            ? `${alertasVencimientoCxp.vencidas} vencida(s)`
                            : ''}
                          {alertasVencimientoCxp.vencidas > 0 &&
                          (alertasVencimientoCxp.hoy > 0 || alertasVencimientoCxp.proximas > 0)
                            ? ' · '
                            : ''}
                          {alertasVencimientoCxp.hoy > 0
                            ? `${alertasVencimientoCxp.hoy} vence(n) hoy`
                            : ''}
                          {alertasVencimientoCxp.hoy > 0 && alertasVencimientoCxp.proximas > 0
                            ? ' · '
                            : ''}
                          {alertasVencimientoCxp.proximas > 0
                            ? `${alertasVencimientoCxp.proximas} próxima(s) a vencer (≤ 3 días)`
                            : ''}{' '}
                          — Saldo: {formatUsd(alertasVencimientoCxp.totalUsd)}
                        </p>
                        <ul className="text-[11px] text-[#3F6250] space-y-0.5 dark:text-[#D8C3B0]">
                          {alertasVencimientoCxp.items.slice(0, 3).map(({ cuenta, diasRestantes }) => (
                            <li key={cuenta.id} className="font-mono-tabular truncate">
                              <strong className="font-sans text-[#0F291E] dark:text-[#F8F1E6]">
                                {cuenta.proveedorNombre}
                              </strong>{' '}
                              ({cuenta.numeroDocumento || cuenta.codigo}) —{' '}
                              {formatUsd(cuenta.saldoPendienteUsd)} ·{' '}
                              {diasRestantes < 0
                                ? `Vencida hace ${Math.abs(diasRestantes)} día${Math.abs(diasRestantes) === 1 ? '' : 's'}`
                                : diasRestantes === 0
                                  ? 'Vence hoy'
                                  : `Vence en ${diasRestantes} día${diasRestantes === 1 ? '' : 's'} (${cuenta.fechaVencimientoISO})`}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/cuentas')}
                      className="px-3 py-1.5 rounded-xl bg-[#0E5A40] text-white text-xs font-semibold hover:bg-[#0A422F] whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                    >
                      Ver Cuentas por Pagar
                    </button>
                  </div>
                )}

                <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-3.5 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                  {/* Fila 1: Búsqueda, Proveedor, Condición y Toggle de Comparativa */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 min-w-[190px] max-w-xs">
                      <Search className="w-4 h-4 text-[#3F6250] absolute left-3 top-1/2 -translate-y-1/2 dark:text-[#D8C3B0]" />
                      <input
                        type="text"
                        value={busquedaCompras}
                        onChange={(e) => setBusquedaCompras(e.target.value)}
                        placeholder="Buscar factura, código o proveedor..."
                        className="w-full min-h-[36px] text-xs pl-9 pr-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>

                    <ProveedorSelect
                      proveedores={erp?.proveedores ?? []}
                      value={filtroProveedorId}
                      onChange={setFiltroProveedorId}
                    />

                    <select
                      value={filtroCondicion}
                      onChange={(e) =>
                        setFiltroCondicion(e.target.value as 'todas' | CondicionPagoCompra)
                      }
                      className="min-h-[36px] text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    >
                      <option value="todas">Todas las condiciones</option>
                      <option value="contado">Contado</option>
                      <option value="credito">Crédito (genera CXP)</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleToggleComparar}
                      role="switch"
                      aria-checked={compararActivo}
                      className={`ml-auto min-h-[36px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
 compararActivo
 ? 'bg-[#0E5A40] text-white border-[#7FD19C] hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:border-[#E5BE73]/45 dark:hover:bg-[#B24B0C]'
 : 'bg-[#ECF9F0] text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
 }`}
                    >
                      <CalendarRange className="w-3.5 h-3.5" />
                      <span>Comparar periodos</span>
                      <span
                        className={`w-2 h-2 rounded-full ${
 compararActivo ? 'bg-white' : 'bg-[#7DA38E]/60 dark:bg-[#A78D80]/40'
 }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Fila 2: Rango de fechas del Periodo A (zona horaria local) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#CBEAD4] dark:border-[#432D26]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#0E5A40] dark:text-[#E5BE73]">
                        <span className="w-2 h-2 rounded-xl bg-[#0E5A40] dark:bg-[#CE5A11]" />
                        Periodo A
                      </span>
                      <input
                        type="date"
                        value={rangoA.inicio}
                        onChange={(e) => setRangoA((prev) => ({ ...prev, inicio: e.target.value }))}
                        aria-label="Fecha de inicio Periodo A"
                        className="min-h-[34px] text-xs font-mono-tabular px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                      <span className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">a</span>
                      <input
                        type="date"
                        value={rangoA.fin}
                        onChange={(e) => setRangoA((prev) => ({ ...prev, fin: e.target.value }))}
                        aria-label="Fecha de fin Periodo A"
                        className="min-h-[34px] text-xs font-mono-tabular px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRangoA(getRangoMesActual(hoyISO))}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#3F6250] hover:border-[#0E5A40]/60 hover:text-[#0F291E] cursor-pointer dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:hover:border-[#E5BE73] dark:hover:text-[#F8F1E6]"
                      >
                        Mes actual
                      </button>
                      <button
                        type="button"
                        onClick={() => setRangoA(getRangoUltimos30Dias(hoyISO))}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#3F6250] hover:border-[#0E5A40]/60 hover:text-[#0F291E] cursor-pointer dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:hover:border-[#E5BE73] dark:hover:text-[#F8F1E6]"
                      >
                        Últimos 30 días
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRangoA({ inicio: '', fin: '' });
                          setCompararActivo(false);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#3F6250] hover:border-[#0E5A40]/60 hover:text-[#0F291E] cursor-pointer dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:hover:border-[#E5BE73] dark:hover:text-[#F8F1E6]"
                      >
                        Todo
                      </button>
                    </div>
                  </div>

                  {/* Fila 3 (opcional): Controles de Periodo B cuando la comparativa está activa */}
                  {compararActivo && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-dashed border-[#CBEAD4] dark:border-[#432D26]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                          <span className="w-2 h-2 rounded-xl bg-[#3F6250] dark:bg-[#A78D80]" />
                          Periodo B
                        </span>
                        <input
                          type="date"
                          value={rangoB.inicio}
                          onChange={(e) => {
                            setPresetPeriodoB('personalizado');
                            setRangoBPersonalizado({
                              inicio: e.target.value,
                              fin: rangoB.fin,
                            });
                          }}
                          aria-label="Fecha de inicio Periodo B"
                          className="min-h-[34px] text-xs font-mono-tabular px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                        />
                        <span className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">a</span>
                        <input
                          type="date"
                          value={rangoB.fin}
                          onChange={(e) => {
                            setPresetPeriodoB('personalizado');
                            setRangoBPersonalizado({
                              inicio: rangoB.inicio,
                              fin: e.target.value,
                            });
                          }}
                          aria-label="Fecha de fin Periodo B"
                          className="min-h-[34px] text-xs font-mono-tabular px-2.5 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'anterior', label: 'Periodo anterior' },
                            { id: 'mes_anterior', label: 'Mes anterior' },
                            { id: 'anio_anterior', label: 'Mismo periodo año pasado' },
                            { id: 'personalizado', label: 'Personalizado' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSelectPresetB(opt.id)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
 presetPeriodoB === opt.id
 ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
 }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Panel comparativo separado (NO mezcla registros de Periodo B en la lista de facturas) */}
                {compararActivo && (
                  <ComprasComparativaPanel
                    comprasPeriodoA={comprasPeriodoA}
                    comprasPeriodoB={comprasPeriodoB}
                    rangoA={rangoANormalizado}
                    rangoB={rangoB}
                    proveedorSeleccionado={filtroProveedorId}
                    proveedorNombreLabel={proveedorSeleccionadoObj?.nombre ?? 'Proveedor'}
                    tasaBcv={tasaBcv}
                  />
                )}

                {/* Listado exclusivo de facturas del Periodo A */}
                <div className="bg-white border border-[#CBEAD4] rounded-xl overflow-hidden dark:bg-[#221714] dark:border-[#432D26]">
                  <div className="px-4 py-3 border-b border-[#CBEAD4] flex flex-wrap items-center justify-between gap-2 dark:border-[#432D26]">
                    <div>
                      <h2 className="text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Facturas del Periodo A
                      </h2>
                      <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                        {formatRangoCorto(rangoANormalizado)}
                        {filtroProveedorId !== 'todos' && proveedorSeleccionadoObj
                          ? ` · ${proveedorSeleccionadoObj.nombre}`
                          : ''}
                        {statsComprasA.anuladas > 0
                          ? ` · ${statsComprasA.anuladas} anulada(s) excluida(s) de los totales`
                          : ''}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-[#3F6250] dark:text-[#D8C3B0]">
                      {comprasFiltradas.length} registro{comprasFiltradas.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#CBEAD4] bg-[#0E5A40] text-white uppercase tracking-wider text-[11px] font-bold dark:border-[#432D26] dark:bg-[#160F0D] dark:text-[#D8C3B0]">
                          <th className="py-2.5 px-4">Código / Fecha</th>
                          <th className="py-2.5 px-4">Proveedor</th>
                          <th className="py-2.5 px-4">Factura</th>
                          <th className="py-2.5 px-4">Condición</th>
                          <th className="py-2.5 px-4 text-right">Total USD</th>
                          <th className="py-2.5 px-4 text-right">Total Bs.</th>
                          <th className="py-2.5 px-4 text-right">Detalle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                        {comprasFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#3F6250] space-y-2 dark:text-[#D8C3B0]">
                              <p>No hay compras registradas en este periodo con el filtro actual.</p>
                              <button
                                type="button"
                                onClick={abrirNuevaCompra}
                                className="px-4 py-2 bg-[#0E5A40] text-white rounded-xl font-semibold hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                              >
                                Registrar primera compra
                              </button>
                            </td>
                          </tr>
                        ) : (
                          comprasFiltradas.map((c) => {
                            const anulada = isCompraAnulada(c);
                            const fechaLocal = getCompraFechaLocalISO(c);
                            return (
                              <tr
                                key={c.id}
                                className={`hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B] ${
                                  anulada ? 'opacity-60' : ''
                                }`}
                              >
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                                    {c.codigo}
                                  </span>
                                  {anulada && (
                                    <span className="ml-2 inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-xl bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:text-[#FCA5A5]">
                                      Anulada
                                    </span>
                                  )}
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {fechaLocal}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                                    {c.proveedorNombre}
                                  </p>
                                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {c.items.length} ítem{c.items.length === 1 ? '' : 's'} · por{' '}
                                    {c.creadoPor}
                                  </p>
                                </td>
                                <td className="py-3 px-4 font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                                  <span className="block">{c.numeroFactura}</span>
                                  {c.numeroControl && (
                                    <span className="block text-[10px] text-[#3F6250] dark:text-[#D8C3B0]">
                                      Ctrl. {c.numeroControl}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  {anulada ? (
                                    <span className="text-[#B91C1C] font-semibold dark:text-[#FCA5A5]">
                                      Excluida del total
                                    </span>
                                  ) : c.condicionPago === 'credito' ? (
                                    <span className="text-[#0E5A40] font-semibold dark:text-[#E5BE73]">
                                      Crédito · vence {c.fechaVencimientoISO}
                                    </span>
                                  ) : (
                                    <span className="text-[#0E5A40] font-semibold dark:text-[#E5BE73]">
                                      Contado ·{' '}
                                      {c.metodoPagoContado
                                        ? METODO_ERP_LABELS[c.metodoPagoContado]
                                        : 'Pagada'}
                                    </span>
                                  )}
                                </td>
                                <td
                                  className={`py-3 px-4 text-right font-mono-tabular font-bold text-[#0F291E] dark:text-[#F8F1E6] whitespace-nowrap ${
                                    anulada ? 'line-through' : ''
                                  }`}
                                >
                                  {formatUsd(c.totalUsd)}
                                </td>
                                <td
                                  className={`py-3 px-4 text-right font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0] whitespace-nowrap ${
                                    anulada ? 'line-through' : ''
                                  }`}
                                >
                                  {formatBs(c.totalBs)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setCompraDetalleId(c.id)}
                                    className="px-2.5 py-1.5 rounded-[10px] border border-[#CBEAD4] bg-white text-[#0F291E] font-semibold hover:bg-[#E3F6EA] hover:border-[#0E5A40]/60 hover:text-[#0E5A40] transition-colors inline-flex items-center gap-1.5 dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B] dark:hover:border-[#E5BE73] dark:hover:text-[#E5BE73]"
                                  >
                                    <ReceiptText className="w-3.5 h-3.5" />
                                    <span>Ver factura</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ================= SECCIÓN CUENTAS: CXP ================= */}
            {section === 'cuentas' && cuentasTab === 'cxp' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl dark:bg-[#2E1F1B] dark:border-[#432D26]">
                    {(
                      [
                        { id: 'abiertas', label: 'Pendientes / Parciales' },
                        { id: 'pagadas', label: 'Saldadas' },
                        { id: 'todas', label: 'Todas' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroCxp(f.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors ${
 filtroCxp === f.id
 ? 'bg-white text-[#0F291E] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#221714] dark:text-[#F8F1E6] dark:shadow-none'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
 }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalCxpAbierto(true)}
                    className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white hover:bg-[#0A422F] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Cuenta por Pagar</span>
                  </button>
                </div>

                <div className="bg-white border border-[#CBEAD4] rounded-xl overflow-hidden dark:bg-[#221714] dark:border-[#432D26]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#CBEAD4] bg-[#0E5A40] text-white uppercase tracking-wider text-[11px] font-bold dark:border-[#432D26] dark:bg-[#160F0D] dark:text-[#D8C3B0]">
                          <th className="py-2.5 px-4">Código / Doc.</th>
                          <th className="py-2.5 px-4">Proveedor / Concepto</th>
                          <th className="py-2.5 px-4">Vencimiento</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Saldo Pendiente</th>
                          <th className="py-2.5 px-4">Estado</th>
                          <th className="py-2.5 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                        {cxpFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#3F6250] dark:text-[#D8C3B0]">
                              No hay cuentas por pagar en esta vista.
                            </td>
                          </tr>
                        ) : (
                          cxpFiltradas.map((c) => {
                            const vencida = c.estado !== 'pagada' && c.fechaVencimientoISO < hoyISO;
                            return (
                              <tr key={c.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">{c.codigo}</span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {c.numeroDocumento}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">{c.proveedorNombre}</p>
                                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">{c.concepto}</p>
                                </td>
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className={vencida ? 'text-[#B91C1C] font-bold dark:text-[#FCA5A5]' : 'text-[#3F6250] dark:text-[#D8C3B0]'}>
                                    {c.fechaVencimientoISO}
                                  </span>
                                  {vencida && (
                                    <span className="block text-[11px] text-[#B91C1C] font-semibold dark:text-[#FCA5A5]">
                                      Vencida
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="text-[#0F291E] font-semibold dark:text-[#F8F1E6]">
                                    {formatUsd(c.montoTotalUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    Abonado: {formatUsd(c.montoPagadoUsd)}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                                    {formatUsd(c.saldoPendienteUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {formatBs(usdToBs(c.saldoPendienteUsd, tasaBcv))}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
 c.estado === 'pagada'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : c.estado === 'parcial'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#B91C1C] dark:text-[#FCA5A5]'
 }`}
                                  >
                                    {c.estado === 'pagada' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Clock className="w-3.5 h-3.5" />
                                    )}
                                    <span>{ESTADO_CUENTA_LABELS[c.estado]}</span>
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => abrirModalAbono({ kind: 'cxp', cuenta: c })}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1 ${
 c.estado === 'pagada'
 ? 'border border-[#CBEAD4] bg-white text-[#3F6250] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0]'
 : 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]'
 }`}
                                  >
                                    <Wallet className="w-3.5 h-3.5" />
                                    <span>
                                      {c.estado === 'pagada' ? 'Ver abonos' : 'Abonar / Pagar'}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ================= SECCIÓN CUENTAS: CXC ================= */}
            {section === 'cuentas' && cuentasTab === 'cxc' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl dark:bg-[#2E1F1B] dark:border-[#432D26]">
                    {(
                      [
                        { id: 'abiertas', label: 'Pendientes / Parciales' },
                        { id: 'pagadas', label: 'Cobradas' },
                        { id: 'todas', label: 'Todas' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroCxc(f.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors ${
 filtroCxc === f.id
 ? 'bg-white text-[#0F291E] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.07)] dark:bg-[#221714] dark:text-[#F8F1E6] dark:shadow-none'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
 }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalCxcAbierto(true)}
                    className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Cuenta por Cobrar</span>
                  </button>
                </div>

                <div className="bg-white border border-[#CBEAD4] rounded-xl overflow-hidden dark:bg-[#221714] dark:border-[#432D26]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#CBEAD4] bg-[#0E5A40] text-white uppercase tracking-wider text-[11px] font-bold dark:border-[#432D26] dark:bg-[#160F0D] dark:text-[#D8C3B0]">
                          <th className="py-2.5 px-4">Código</th>
                          <th className="py-2.5 px-4">Cliente / Concepto</th>
                          <th className="py-2.5 px-4">Vencimiento</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Saldo por Cobrar</th>
                          <th className="py-2.5 px-4">Estado</th>
                          <th className="py-2.5 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D7EFE0] text-xs dark:divide-[#432D26]/70">
                        {cxcFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#3F6250] dark:text-[#D8C3B0]">
                              No hay cuentas por cobrar en esta vista.
                            </td>
                          </tr>
                        ) : (
                          cxcFiltradas.map((c) => {
                            const vencida = c.estado !== 'pagada' && c.fechaVencimientoISO < hoyISO;
                            return (
                              <tr key={c.id} className="hover:bg-[#ECF9F0] dark:hover:bg-[#2E1F1B]">
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">{c.codigo}</span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {c.clienteDocumento || 'Cliente'}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">{c.clienteNombre}</p>
                                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {c.concepto}
                                    {c.clienteTelefono ? ` · ${c.clienteTelefono}` : ''}
                                  </p>
                                </td>
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className={vencida ? 'text-[#B91C1C] font-bold dark:text-[#FCA5A5]' : 'text-[#3F6250] dark:text-[#D8C3B0]'}>
                                    {c.fechaVencimientoISO}
                                  </span>
                                  {vencida && (
                                    <span className="block text-[11px] text-[#B91C1C] font-semibold dark:text-[#FCA5A5]">
                                      Vencida
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="text-[#0F291E] font-semibold dark:text-[#F8F1E6]">
                                    {formatUsd(c.montoTotalUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    Cobrado: {formatUsd(c.montoCobradoUsd)}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                                    {formatUsd(c.saldoPendienteUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                                    {formatBs(usdToBs(c.saldoPendienteUsd, tasaBcv))}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
 c.estado === 'pagada'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : c.estado === 'parcial'
 ? 'text-[#0E5A40] dark:text-[#E5BE73]'
 : 'text-[#3F6250] dark:text-[#D8C3B0]'
 }`}
                                  >
                                    {c.estado === 'pagada' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Clock className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {c.estado === 'pagada'
                                        ? 'Cobrada'
                                        : ESTADO_CUENTA_LABELS[c.estado]}
                                    </span>
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => abrirModalAbono({ kind: 'cxc', cuenta: c })}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1 ${
 c.estado === 'pagada'
 ? 'border border-[#CBEAD4] bg-white text-[#3F6250] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0]'
 : 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]'
 }`}
                                  >
                                    <ReceiptText className="w-3.5 h-3.5" />
                                    <span>
                                      {c.estado === 'pagada' ? 'Ver cobros' : 'Registrar Cobro'}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* ================= MODAL: NUEVO / EDITAR PRODUCTO ================= */}
      {modalProductoAbierto && (
        <div className="fixed inset-0 z-[60] bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-[#0E5A40] dark:text-[#E5BE73]" />
                <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  {editProductoId ? 'Editar Producto' : 'Nuevo Producto en Inventario'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalProductoAbierto(false);
                  setProductoDestinoLineIdx(null);
                }}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarProducto} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Origen del producto
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'produccion_propia',
                        title: 'Elaboración propia',
                        sub: 'Empanadas, pasteles, arepas, tortas, panqués',
                      },
                      {
                        id: 'compra_directa',
                        title: 'Venta directa',
                        sub: 'Refrescos, chocolates, galletas, panqués',
                      },
                    ] as const
                  ).map((op) => {
                    const active = prodOrigen === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => {
                          setProdOrigen(op.id);
                          if (!editProductoId) {
                            if (op.id === 'compra_directa') {
                              setProdCat('bebidas_refrescos');
                              setProdUbicacion('Nevera Autoservicio');
                            } else {
                              setProdCat('empanadas_pasteles');
                              setProdUbicacion('Vitrina / Mostrador');
                            }
                          }
                        }}
                        className={`text-left p-2.5 rounded-xl border transition-colors ${
 active
 ? 'border-[#7FD19C] bg-[#FEF9E7] dark:border-[#E5BE73]/45 dark:bg-[#E5BE73]/15'
 : 'border-[#CBEAD4] bg-[#ECF9F0] dark:border-[#432D26] dark:bg-[#2E1F1B]'
 }`}
                      >
                        <p className="text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">{op.title}</p>
                        <p className="text-[10px] text-[#3F6250] leading-tight mt-0.5 dark:text-[#D8C3B0]">
                          {op.sub}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    SKU (automático)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editProductoId ? prodSkuActual : 'Automático al guardar'}
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#3F6250] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Código de barras (opcional)
                  </label>
                  <input
                    type="text"
                    value={prodCodigoBarras}
                    onChange={(e) => setProdCodigoBarras(e.target.value)}
                    placeholder="Ej: 7591234567890"
                    maxLength={64}
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Nombre del producto terminado / artículo
                </label>
                <input
                  type="text"
                  required
                  value={prodNombre}
                  onChange={(e) => setProdNombre(e.target.value)}
                  placeholder="Ej: Empanada de Carne, Pastel de Pollo, Refresco Lata, Chocolate..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Categoría
                  </label>
                  <select
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value as CategoriaInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  >
                    {(Object.keys(CATEGORIA_INV_LABELS) as CategoriaInventario[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORIA_INV_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Unidad
                  </label>
                  <select
                    value={prodUnidad}
                    onChange={(e) => setProdUnidad(e.target.value as UnidadInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  >
                    {(Object.keys(UNIDAD_LABELS) as UnidadInventario[]).map((u) => (
                      <option key={u} value={u}>
                        {UNIDAD_LABELS[u]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Ubicación
                  </label>
                  <select
                    value={prodUbicacion}
                    onChange={(e) => setProdUbicacion(e.target.value as UbicacionInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  >
                    {UBICACIONES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {!editProductoId && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                      Stock Inicial
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={prodStockActual}
                      onChange={(e) => setProdStockActual(e.target.value)}
                      className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Stock Mínimo
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={prodStockMin}
                    onChange={(e) => setProdStockMin(e.target.value)}
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Costo Unit. ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={prodCostoUsd}
                    onChange={(e) => setProdCostoUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div className={editProductoId ? 'sm:col-span-2' : ''}>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    P. Venta ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={prodPrecioVentaUsd}
                    onChange={(e) => setProdPrecioVentaUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>

              {(Number(prodCostoUsd) > 0 || Number(prodPrecioVentaUsd) > 0) && (
                <p className="text-xs font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                  Costo BCV: {formatBs(usdToBs(Number(prodCostoUsd) || 0, tasaBcv))} · PVP BCV:{' '}
                  {formatBs(usdToBs(Number(prodPrecioVentaUsd) || 0, tasaBcv))}
                </p>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Vincular a producto de la Carta (descuenta stock al aprobar pedido en Caja)
                </label>
                <select
                  value={prodMenuId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setProdMenuId(id);
                    const plato = state.menu.find((m) => m.id === id);
                    if (plato && (!prodPrecioVentaUsd || Number(prodPrecioVentaUsd) === 0)) {
                      setProdPrecioVentaUsd(String(plato.precioUsd));
                    }
                  }}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                >
                  <option value="">Sin vínculo directo en la Carta</option>
                  {state.menu.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} ({formatUsd(m.precioUsd)})
                    </option>
                  ))}
                </select>
              </div>

              {productoDestinoLineIdx !== null && !editProductoId && (
                <p className="text-[11px] text-[#3F6250] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl px-3 py-2 dark:text-[#D8C3B0] dark:bg-[#2E1F1B] dark:border-[#432D26]">
                  Deja <strong>Stock Inicial en 0</strong> si las unidades entrarán con la compra que estás registrando, así evitas duplicar la existencia.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalProductoAbierto(false);
                    setProductoDestinoLineIdx(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] cursor-pointer dark:border-[#432D26] dark:text-[#D8C3B0]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-50 cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  {enviando ? 'Guardando...' : 'Guardar Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: MOVIMIENTO / LOTE DE PRODUCCIÓN ================= */}
      {ajusteItem && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-md w-full overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <div>
                <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Movimiento de Stock: {ajusteItem.nombre}
                </h2>
                <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                  {ORIGEN_LABELS[ajusteItem.origen]} · {ajusteItem.ubicacion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAjusteItem(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAjustarStock} className="p-6 space-y-4">
              <p className="text-xs text-[#3F6250] font-mono-tabular dark:text-[#D8C3B0]">
                Existencia actual:{' '}
                <strong className="text-[#0F291E] dark:text-[#F8F1E6]">
                  {ajusteItem.stockActual} {UNIDAD_LABELS[ajusteItem.unidad] ?? ajusteItem.unidad}
                </strong>
              </p>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'entrada_produccion', label: 'Lote / Producción (+)' },
                    { id: 'ajuste_entrada', label: 'Entrada manual (+)' },
                    { id: 'ajuste_salida', label: 'Salida manual (-)' },
                    { id: 'merma', label: 'Merma / Daño (-)' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAjusteTipo(t.id)}
                    className={`py-2 px-2.5 text-xs font-semibold rounded-xl border ${
 ajusteTipo === t.id
 ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26]'
 }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Cantidad ({UNIDAD_LABELS[ajusteItem.unidad] ?? ajusteItem.unidad})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={ajusteCant}
                  onChange={(e) => setAjusteCant(e.target.value)}
                  className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Motivo / Referencia
                </label>
                <input
                  type="text"
                  required
                  value={ajusteRef}
                  onChange={(e) => setAjusteRef(e.target.value)}
                  placeholder="Ej: Bandeja recién horneada, conteo de vitrina, producto vencido..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAjusteItem(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] dark:border-[#432D26] dark:text-[#D8C3B0]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Aplicar Movimiento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NUEVO PROVEEDOR ================= */}
      {modalProveedorAbierto && (
        <div className="fixed inset-0 z-[60] bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-md w-full overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">Registrar Proveedor</h2>
              <button
                type="button"
                onClick={() => setModalProveedorAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarProveedor} className="p-6 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Razón social o nombre
                </label>
                <input
                  type="text"
                  required
                  value={provNombre}
                  onChange={(e) => setProvNombre(e.target.value)}
                  placeholder="Ej: Inversiones El Valle C.A."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    RIF / C.I.
                  </label>
                  <input
                    type="text"
                    value={provRif}
                    onChange={(e) => setProvRif(e.target.value)}
                    placeholder="J-12345678-9"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={provTelefono}
                    onChange={(e) => setProvTelefono(e.target.value)}
                    placeholder="0414-000-0000"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Persona de contacto
                  </label>
                  <input
                    type="text"
                    value={provContacto}
                    onChange={(e) => setProvContacto(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Rubro principal
                  </label>
                  <input
                    type="text"
                    value={provCat}
                    onChange={(e) => setProvCat(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Días de crédito
                </label>
                <input
                  type="number"
                  min="0"
                  max="365"
                  step="1"
                  value={provDiasCredito}
                  onChange={(e) => setProvDiasCredito(e.target.value)}
                  placeholder="0"
                  className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                />
                <p className="text-[11px] text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
                  {Number(provDiasCredito) > 0
                    ? `Las compras a este proveedor sugerirán crédito a ${Math.floor(Number(provDiasCredito))} día(s) y emitirán aviso de vencimiento.`
                    : 'Usa 0 para proveedores de contado. Si es mayor a 0, el sistema emitirá avisos de vencimiento.'}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalProveedorAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] dark:border-[#432D26] dark:text-[#D8C3B0]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Guardar Proveedor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: REGISTRAR COMPRA ================= */}
      {modalCompraAbierto && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <div>
                <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Registrar Compra a Proveedor
                </h2>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  Suma existencias al inventario según presentación, actualiza costos/PVP y genera CXP si es a crédito
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalCompraAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGuardarCompra} className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-semibold text-[#3F6250] dark:text-[#D8C3B0]">
                      Proveedor
                    </label>
                    <button
                      type="button"
                      onClick={() => setModalProveedorAbierto(true)}
                      className="text-[11px] font-semibold text-[#0E5A40] hover:underline inline-flex items-center gap-1 cursor-pointer dark:text-[#E5BE73]"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Nuevo proveedor</span>
                    </button>
                  </div>
                  <select
                    required
                    value={cmpProveedorId}
                    onChange={(e) => handleSeleccionarProveedorCompra(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  >
                    <option value="">Selecciona proveedor...</option>
                    {(erp?.proveedores ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({p.rif || 'Sin RIF'})
                        {p.diasCredito && p.diasCredito > 0 ? ` · ${p.diasCredito}d crédito` : ' · Contado'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    N° Factura / Nota
                  </label>
                  <input
                    type="text"
                    value={cmpFactura}
                    onChange={(e) => setCmpFactura(e.target.value)}
                    placeholder="Ej: 004512"
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Número de Control
                  </label>
                  <input
                    type="text"
                    value={cmpNumeroControl}
                    onChange={(e) => setCmpNumeroControl(e.target.value)}
                    placeholder="Ej: 00-00123456"
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={cmpFecha}
                    onChange={(e) => handleCambiarFechaCompra(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Condición de Pago
                  </label>
                  <select
                    value={cmpCondicion}
                    onChange={(e) => {
                      const next = e.target.value as CondicionPagoCompra;
                      setCmpCondicion(next);
                      if (next === 'credito') {
                        const dias = Math.max(0, cmpProveedorActual?.diasCredito ?? 0);
                        setCmpVencimiento(addDaysLocal(cmpFecha || hoyISO, dias > 0 ? dias : 7));
                      }
                    }}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  >
                    <option value="contado">Contado</option>
                    <option value="credito">Crédito (genera CXP)</option>
                  </select>
                </div>
                {cmpCondicion === 'contado' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                      Método de Pago
                    </label>
                    <select
                      value={cmpMetodoContado}
                      onChange={(e) => setCmpMetodoContado(e.target.value as MetodoPagoErp)}
                      className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    >
                      {(Object.keys(METODO_ERP_LABELS) as MetodoPagoErp[]).map((m) => (
                        <option key={m} value={m}>
                          {METODO_ERP_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                      Vence el
                    </label>
                    <input
                      type="date"
                      value={cmpVencimiento}
                      onChange={(e) => setCmpVencimiento(e.target.value)}
                      className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                    />
                  </div>
                )}
              </div>

              {(cmpProveedorActual?.diasCredito ?? 0) > 0 && (
                <div className="rounded-xl border border-[#CBEAD4] bg-[#FEF9E7] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#0F291E] dark:border-[#432D26] dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6]">
                  <Clock className="w-4 h-4 shrink-0 text-[#0F291E] dark:text-[#F8F1E6]" />
                  <span>
                    Aviso de crédito: <strong>{cmpProveedorActual?.nombre}</strong> otorga{' '}
                    <strong>{cmpProveedorActual?.diasCredito} día(s)</strong> de crédito.
                    {cmpCondicion === 'credito'
                      ? ` Esta factura vencerá el ${cmpVencimiento} y se emitirá alerta automática antes del vencimiento.`
                      : ' Puedes cambiar la condición a Crédito para registrar la fecha de vencimiento.'}
                  </span>
                </div>
              )}

              {/* Líneas de compra */}
              <div className="space-y-3 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Productos comprados
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCmpLines((prev) => [...prev, buildLineaInicial()])
                    }
                    className="text-xs font-semibold text-[#0E5A40] hover:underline inline-flex items-center gap-1 cursor-pointer dark:text-[#E5BE73]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar línea</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {cmpLines.map((line, idx) => {
                    const presLabel = PRESENTACION_LABEL_MAP[line.presentacion];
                    const unidPorPres =
                      line.presentacion === 'unidad'
                        ? 1
                        : Math.max(1, Number(line.unidadesPorPresentacion) || 1);
                    const cantPres = Number(line.cantidadPresentaciones) || 0;
                    const costoPres = Number(line.costoPorPresentacionUsd) || 0;
                    const totalUnidades = cantPres * unidPorPres;
                    const subtotalLinea = cantPres > 0 && costoPres > 0 ? cantPres * costoPres : 0;

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#CBEAD4] bg-white p-3 space-y-2.5 dark:border-[#432D26] dark:bg-[#221714]"
                      >
                        {/* Encabezado de línea: SKU / Cód. Barras + Descripción compacta + Eliminar */}
                        <div className="flex flex-wrap items-end gap-2">
                          <div className="w-full sm:w-44">
                            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                              SKU / Cód. Barras ({idx + 1})
                            </label>
                            <input
                              type="text"
                              value={line.codigoBusqueda}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const match = findProductoPorCodigo(line.codigoBusqueda);
                                  if (match) {
                                    updateCmpLine(idx, (l) => {
                                      const unid =
                                        l.presentacion === 'unidad'
                                          ? 1
                                          : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                      const costoUnit = match.costoUnitarioUsd ?? 0;
                                      const pvp = match.precioVentaUsd ?? 0;
                                      const pct =
                                        costoUnit > 0 && pvp > 0
                                          ? ((pvp - costoUnit) / costoUnit) * 100
                                          : 0;
                                      return {
                                        ...l,
                                        itemId: match.id,
                                        costoUnitarioUsd: costoUnit > 0 ? formatNumInput(costoUnit, 4) : '',
                                        costoPorPresentacionUsd:
                                          costoUnit > 0 ? formatNumInput(costoUnit * unid, 4) : '',
                                        precioVentaUsd: pvp > 0 ? formatNumInput(pvp, 2) : '',
                                        porcentajeGanancia:
                                          costoUnit > 0 && pvp > 0 ? formatNumInput(pct, 2) : '',
                                        marginSource: 'pvp',
                                      };
                                    });
                                  }
                                }
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const match = findProductoPorCodigo(raw);
                                updateCmpLine(idx, (l) => {
                                  if (!match) {
                                    return {
                                      ...l,
                                      codigoBusqueda: raw,
                                      itemId: '',
                                    };
                                  }
                                  const unid =
                                    l.presentacion === 'unidad'
                                      ? 1
                                      : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                  const costoUnit = match.costoUnitarioUsd ?? 0;
                                  const pvp = match.precioVentaUsd ?? 0;
                                  const pct =
                                    costoUnit > 0 && pvp > 0
                                      ? ((pvp - costoUnit) / costoUnit) * 100
                                      : 0;
                                  return {
                                    ...l,
                                    codigoBusqueda: raw,
                                    itemId: match.id,
                                    costoUnitarioUsd: costoUnit > 0 ? formatNumInput(costoUnit, 4) : '',
                                    costoPorPresentacionUsd:
                                      costoUnit > 0 ? formatNumInput(costoUnit * unid, 4) : '',
                                    precioVentaUsd: pvp > 0 ? formatNumInput(pvp, 2) : '',
                                    porcentajeGanancia:
                                      costoUnit > 0 && pvp > 0 ? formatNumInput(pct, 2) : '',
                                    marginSource: 'pvp',
                                  };
                                });
                              }}
                              placeholder="Ej: PRD-007 / EAN"
                              className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                            />
                          </div>

                          <div className="w-full sm:w-auto sm:flex-1 sm:max-w-sm">
                            <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                              Producto / Descripción
                            </label>
                            <select
                              required
                              value={line.itemId}
                              onChange={(e) => {
                                const val = e.target.value;
                                const found = erp?.inventario.find((i) => i.id === val);
                                updateCmpLine(idx, (l) => {
                                  const unid =
                                    l.presentacion === 'unidad'
                                      ? 1
                                      : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                  const costoUnit = found?.costoUnitarioUsd ?? 0;
                                  const pvp = found?.precioVentaUsd ?? 0;
                                  const pct =
                                    costoUnit > 0 && pvp > 0
                                      ? ((pvp - costoUnit) / costoUnit) * 100
                                      : 0;
                                  return {
                                    ...l,
                                    itemId: val,
                                    codigoBusqueda: found ? found.codigoBarras || found.codigo : '',
                                    costoUnitarioUsd: costoUnit > 0 ? formatNumInput(costoUnit, 4) : '',
                                    costoPorPresentacionUsd:
                                      costoUnit > 0 ? formatNumInput(costoUnit * unid, 4) : '',
                                    precioVentaUsd: pvp > 0 ? formatNumInput(pvp, 2) : '',
                                    porcentajeGanancia:
                                      costoUnit > 0 && pvp > 0 ? formatNumInput(pct, 2) : '',
                                    marginSource: 'pvp',
                                  };
                                });
                              }}
                              className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                            >
                              <option value="">Selecciona o digita código...</option>
                              {inventarioParaCompras.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.nombre} ({it.codigo})
                                </option>
                              ))}
                            </select>
                          </div>

                          {(() => {
                            const matchedItem = findProductoPorCodigo(line.codigoBusqueda);
                            const selectedItem = line.itemId
                              ? erp?.inventario.find((i) => i.id === line.itemId)
                              : undefined;
                            if (line.codigoBusqueda.trim() && matchedItem) {
                              return (
                                <span className="h-[34px] inline-flex items-center gap-1 px-2.5 rounded-xl bg-[#E3F6EA] text-[#0E5A40] border border-[#CBEAD4] text-[11px] font-semibold whitespace-nowrap dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#432D26]">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>{matchedItem.codigo} · {UNIDAD_LABELS[matchedItem.unidad]}</span>
                                </span>
                              );
                            }
                            if (line.codigoBusqueda.trim() && !matchedItem) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => abrirNuevoProductoDesdeCompra(idx)}
                                  className="h-[34px] inline-flex items-center gap-1 px-2.5 rounded-xl bg-[#FEF9E7] text-[#0F291E] border border-[#CBEAD4] hover:bg-[#FEF3C7] text-[11px] font-semibold whitespace-nowrap cursor-pointer dark:bg-[#E5BE73]/15 dark:text-[#F8F1E6] dark:border-[#432D26] dark:hover:bg-[#E5BE73]/25"
                                >
                                  <Plus className="w-3.5 h-3.5 shrink-0" />
                                  <span>Crear producto</span>
                                </button>
                              );
                            }
                            if (selectedItem) {
                              return (
                                <span className="h-[34px] inline-flex items-center px-2 text-[11px] font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                  {selectedItem.codigo} · {UNIDAD_LABELS[selectedItem.unidad]}
                                </span>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => abrirNuevoProductoDesdeCompra(idx)}
                                className="h-[34px] inline-flex items-center gap-1 px-2.5 rounded-xl border border-[#CBEAD4] bg-white text-[#0E5A40] hover:border-[#0E5A40]/60 text-[11px] font-semibold whitespace-nowrap cursor-pointer dark:border-[#432D26] dark:bg-[#221714] dark:text-[#E5BE73] dark:hover:border-[#E5BE73]"
                              >
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>Nuevo producto</span>
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            disabled={cmpLines.length <= 1}
                            onClick={() =>
                              setCmpLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="ml-auto h-[34px] w-[34px] shrink-0 flex items-center justify-center rounded-xl border border-[#CBEAD4] text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-30 cursor-pointer dark:border-[#432D26] dark:text-[#FCA5A5] dark:hover:bg-[#CE1408]/25"
                            aria-label="Quitar línea"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Campos en el orden exacto: Presentación -> Cant & Unidades por {pres} -> Costo x {pres} -> Costo x unidad -> PVP / % -> IVA -> Subtotal */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2 items-start">
                          {/* Presentación */}
                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                              Presentación
                            </label>
                            <select
                              value={line.presentacion}
                              onChange={(e) => {
                                const nextPres = e.target.value as PresentacionCompra;
                                updateCmpLine(idx, (l) => {
                                  const nextUnidNum =
                                    nextPres === 'unidad'
                                      ? 1
                                      : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                  const costoUnit = Number(l.costoUnitarioUsd) || 0;
                                  const costoPres = costoUnit > 0 ? costoUnit * nextUnidNum : Number(l.costoPorPresentacionUsd) || 0;
                                  return {
                                    ...l,
                                    presentacion: nextPres,
                                    unidadesPorPresentacion: nextPres === 'unidad' ? '1' : String(nextUnidNum),
                                    costoPorPresentacionUsd: costoPres > 0 ? formatNumInput(costoPres, 4) : l.costoPorPresentacionUsd,
                                  };
                                });
                              }}
                              className="w-full text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                            >
                              {PRESENTACION_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Cantidad + Unidades por {presentación} */}
                          <div className="lg:col-span-1">
                            <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                              Cant.
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              required
                              value={line.cantidadPresentaciones}
                              onChange={(e) =>
                                updateCmpLine(idx, (l) => ({
                                  ...l,
                                  cantidadPresentaciones: e.target.value,
                                }))
                              }
                              placeholder="1"
                              className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 truncate dark:text-[#D8C3B0]">
                              Unidades por {presLabel}
                            </label>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              required
                              disabled={line.presentacion === 'unidad'}
                              value={line.presentacion === 'unidad' ? '1' : line.unidadesPorPresentacion}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateCmpLine(idx, (l) => {
                                  const nextUnid = Math.max(1, Number(raw) || 1);
                                  const costoPres = Number(l.costoPorPresentacionUsd) || 0;
                                  const nextCostoUnit = costoPres > 0 ? costoPres / nextUnid : 0;
                                  const nextLine: CompraFormLine = {
                                    ...l,
                                    unidadesPorPresentacion: raw,
                                    costoUnitarioUsd:
                                      costoPres > 0 ? formatNumInput(nextCostoUnit, 4) : l.costoUnitarioUsd,
                                  };
                                  if (nextCostoUnit > 0) {
                                    if (l.marginSource === 'pct' && l.porcentajeGanancia !== '') {
                                      const pct = Number(l.porcentajeGanancia) || 0;
                                      nextLine.precioVentaUsd = formatNumInput(
                                        nextCostoUnit * (1 + pct / 100),
                                        2
                                      );
                                    } else if (l.precioVentaUsd !== '') {
                                      const pvp = Number(l.precioVentaUsd) || 0;
                                      nextLine.porcentajeGanancia = formatNumInput(
                                        ((pvp - nextCostoUnit) / nextCostoUnit) * 100,
                                        2
                                      );
                                    }
                                  }
                                  return nextLine;
                                });
                              }}
                              className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] disabled:opacity-60 dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                            />
                          </div>

                          {/* Costo por presentación */}
                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 truncate dark:text-[#D8C3B0]">
                              Costo por {presLabel} ($)
                            </label>
                            <input
                              type="number"
                              step="0.0001"
                              min="0.0001"
                              required
                              placeholder="0.00"
                              value={line.costoPorPresentacionUsd}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateCmpLine(idx, (l) => {
                                  const unid =
                                    l.presentacion === 'unidad'
                                      ? 1
                                      : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                  const costoPresNum = Number(raw) || 0;
                                  const nextCostoUnit = costoPresNum > 0 ? costoPresNum / unid : 0;
                                  const nextLine: CompraFormLine = {
                                    ...l,
                                    costoPorPresentacionUsd: raw,
                                    costoUnitarioUsd:
                                      costoPresNum > 0 ? formatNumInput(nextCostoUnit, 4) : '',
                                  };
                                  if (nextCostoUnit > 0) {
                                    if (l.marginSource === 'pct' && l.porcentajeGanancia !== '') {
                                      const pct = Number(l.porcentajeGanancia) || 0;
                                      nextLine.precioVentaUsd = formatNumInput(
                                        nextCostoUnit * (1 + pct / 100),
                                        2
                                      );
                                    } else if (l.precioVentaUsd !== '') {
                                      const pvp = Number(l.precioVentaUsd) || 0;
                                      nextLine.porcentajeGanancia = formatNumInput(
                                        ((pvp - nextCostoUnit) / nextCostoUnit) * 100,
                                        2
                                      );
                                    }
                                  }
                                  return nextLine;
                                });
                              }}
                              className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                            />
                          </div>

                          {/* Costo por unidad */}
                          <div className="lg:col-span-1">
                            <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 truncate dark:text-[#D8C3B0]">
                              Costo und. ($)
                            </label>
                            <input
                              type="number"
                              step="0.0001"
                              min="0.0001"
                              placeholder="0.00"
                              value={line.costoUnitarioUsd}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateCmpLine(idx, (l) => {
                                  const unid =
                                    l.presentacion === 'unidad'
                                      ? 1
                                      : Math.max(1, Number(l.unidadesPorPresentacion) || 1);
                                  const costoUnitNum = Number(raw) || 0;
                                  const nextLine: CompraFormLine = {
                                    ...l,
                                    costoUnitarioUsd: raw,
                                    costoPorPresentacionUsd:
                                      costoUnitNum > 0 ? formatNumInput(costoUnitNum * unid, 4) : '',
                                  };
                                  if (costoUnitNum > 0) {
                                    if (l.marginSource === 'pct' && l.porcentajeGanancia !== '') {
                                      const pct = Number(l.porcentajeGanancia) || 0;
                                      nextLine.precioVentaUsd = formatNumInput(
                                        costoUnitNum * (1 + pct / 100),
                                        2
                                      );
                                    } else if (l.precioVentaUsd !== '') {
                                      const pvp = Number(l.precioVentaUsd) || 0;
                                      nextLine.porcentajeGanancia = formatNumInput(
                                        ((pvp - costoUnitNum) / costoUnitNum) * 100,
                                        2
                                      );
                                    }
                                  }
                                  return nextLine;
                                });
                              }}
                              className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                            />
                          </div>

                          {/* Precio de venta y debajo % ganancia (bidireccional) */}
                          <div className="lg:col-span-2 space-y-1.5">
                            <div>
                              <label className="block text-[10px] font-semibold text-[#3F6250] mb-1 truncate dark:text-[#D8C3B0]">
                                Precio de venta ($)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="0.00"
                                value={line.precioVentaUsd}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateCmpLine(idx, (l) => {
                                    const pvpNum = Number(raw);
                                    const costoUnit = Number(l.costoUnitarioUsd) || 0;
                                    const nextPct =
                                      raw !== '' && Number.isFinite(pvpNum) && costoUnit > 0
                                        ? formatNumInput(((pvpNum - costoUnit) / costoUnit) * 100, 2)
                                        : '';
                                    return {
                                      ...l,
                                      precioVentaUsd: raw,
                                      porcentajeGanancia: nextPct,
                                      marginSource: 'pvp',
                                    };
                                  });
                                }}
                                className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                % Aplicado
                              </span>
                              <input
                                type="number"
                                step="0.1"
                                placeholder="0"
                                value={line.porcentajeGanancia}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateCmpLine(idx, (l) => {
                                    const pctNum = Number(raw);
                                    const costoUnit = Number(l.costoUnitarioUsd) || 0;
                                    const nextPvp =
                                      raw !== '' && Number.isFinite(pctNum) && costoUnit > 0
                                        ? formatNumInput(costoUnit * (1 + pctNum / 100), 2)
                                        : l.precioVentaUsd;
                                    return {
                                      ...l,
                                      porcentajeGanancia: raw,
                                      precioVentaUsd: nextPvp,
                                      marginSource: 'pct',
                                    };
                                  });
                                }}
                                className="w-full font-mono-tabular text-[11px] px-2 py-1 rounded-xl border border-[#CBEAD4] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                              />
                            </div>
                          </div>

                          {/* Casilla Gravado con IVA / Exento (gravado por defecto) */}
                          <div className="lg:col-span-1 flex flex-col items-start lg:items-center pt-1">
                            <span className="block text-[10px] font-semibold text-[#3F6250] mb-1.5 dark:text-[#D8C3B0]">
                              IVA 16%
                            </span>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-[#0F291E] dark:text-[#F8F1E6]">
                              <input
                                type="checkbox"
                                checked={line.gravadoIva}
                                onChange={(e) =>
                                  updateCmpLine(idx, (l) => ({
                                    ...l,
                                    gravadoIva: e.target.checked,
                                  }))
                                }
                                className="w-4 h-4 rounded border-[#CBEAD4] accent-[#0E5A40] dark:border-[#432D26]"
                              />
                              <span className="lg:hidden">
                                {line.gravadoIva ? 'Gravado' : 'Exento'}
                              </span>
                            </label>
                            <span className="hidden lg:block text-[10px] mt-1 font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                              {line.gravadoIva ? 'Gravado' : 'Exento'}
                            </span>
                          </div>

                          {/* Subtotal al final */}
                          <div className="lg:col-span-1 text-left lg:text-right pt-0.5">
                            <span className="block text-[10px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                              Subtotal
                            </span>
                            <p className="font-mono-tabular text-xs font-bold text-[#0F291E] py-1.5 dark:text-[#F8F1E6]">
                              {formatUsd(subtotalLinea)}
                            </p>
                            {totalUnidades > 0 && (
                              <span className="block text-[10px] font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                                +{totalUnidades} und.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Resumen de totales por gravado / exento / IVA */}
              <div className="flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-[#CBEAD4] dark:border-[#432D26]">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
                  <div>
                    <span className="block font-sans text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                      Base Gravada
                    </span>
                    <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {formatUsd(cmpTotales.gravado)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-sans text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                      Exento
                    </span>
                    <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {formatUsd(cmpTotales.exento)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-sans text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                      Subtotal
                    </span>
                    <span className="font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {formatUsd(cmpTotales.subtotal)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-sans text-[10px] font-semibold uppercase tracking-wide text-[#3F6250] dark:text-[#D8C3B0]">
                      IVA 16%
                    </span>
                    <span className="font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                      {formatUsd(cmpTotales.iva)}
                    </span>
                  </div>
                </div>

                <div className="text-right font-mono-tabular">
                  <p className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Total: {formatUsd(cmpTotalUsd)}
                  </p>
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    {formatBs(usdToBs(cmpTotalUsd, tasaBcv))}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  value={cmpNotas}
                  onChange={(e) => setCmpNotas(e.target.value)}
                  placeholder="Observaciones de entrega o condiciones"
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCompraAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando || cmpTotalUsd <= 0}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-50 cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  {enviando ? 'Registrando...' : 'Guardar Compra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NUEVA CXP MANUAL ================= */}
      {modalCxpAbierto && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-lg w-full overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                Registrar Cuenta por Pagar (CXP)
              </h2>
              <button
                type="button"
                onClick={() => setModalCxpAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarCxp} className="p-6 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Proveedor guardado (opcional)
                </label>
                <select
                  value={cxpProvId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCxpProvId(id);
                    const p = erp?.proveedores.find((pr) => pr.id === id);
                    if (p) setCxpProvNombre(p.nombre);
                  }}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                >
                  <option value="">Acreedor / Servicio directo (ej. Alquiler, Luz, Gas)</option>
                  {(erp?.proveedores ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Nombre del acreedor / proveedor
                </label>
                <input
                  type="text"
                  required
                  value={cxpProvNombre}
                  onChange={(e) => setCxpProvNombre(e.target.value)}
                  placeholder="Ej: Arrendadora Centro, Corpoelec, Distribuidora..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Concepto
                </label>
                <input
                  type="text"
                  required
                  value={cxpConcepto}
                  onChange={(e) => setCxpConcepto(e.target.value)}
                  placeholder="Ej: Alquiler mensual local, Servicio de gas..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    N° Documento
                  </label>
                  <input
                    type="text"
                    value={cxpDoc}
                    onChange={(e) => setCxpDoc(e.target.value)}
                    placeholder="Recibo / Fac."
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Emisión
                  </label>
                  <input
                    type="date"
                    value={cxpEmision}
                    onChange={(e) => setCxpEmision(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Vencimiento
                  </label>
                  <input
                    type="date"
                    value={cxpVenc}
                    onChange={(e) => setCxpVenc(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Monto Total (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={cxpMontoUsd}
                  onChange={(e) => setCxpMontoUsd(e.target.value)}
                  placeholder="0.00"
                  className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
                {Number(cxpMontoUsd) > 0 && (
                  <p className="text-[11px] font-mono-tabular text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
                    Equivalente BCV: {formatBs(usdToBs(Number(cxpMontoUsd), tasaBcv))}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCxpAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] cursor-pointer dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                >
                  Guardar CXP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NUEVA CXC ================= */}
      {modalCxcAbierto && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-lg w-full overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                Registrar Cuenta por Cobrar (CXC)
              </h2>
              <button
                type="button"
                onClick={() => setModalCxcAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarCxc} className="p-6 space-y-3.5">
              {pedidosParaVincularCxc.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Vincular pedido de Caja (opcional)
                  </label>
                  <select
                    value={cxcPedidoId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCxcPedidoId(id);
                      const ped = pedidosParaVincularCxc.find((p) => p.id === id);
                      if (ped) {
                        setCxcConcepto(`Consumo pedido ${ped.codigo} (Mesa ${ped.mesaNumero})`);
                        const usd = ped.totalUsd ?? ped.totalBs / tasaBcv;
                        setCxcMontoUsd(usd.toFixed(2));
                      }
                    }}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  >
                    <option value="">Cuenta corporativa / crédito directo</option>
                    {pedidosParaVincularCxc.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.codigo} · Mesa {p.mesaNumero} · {formatUsd(p.totalUsd ?? p.totalBs / tasaBcv)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Nombre del cliente / empresa
                </label>
                <input
                  type="text"
                  required
                  value={cxcCliente}
                  onChange={(e) => setCxcCliente(e.target.value)}
                  placeholder="Ej: Consultora Andina C.A. o Juan Rodríguez"
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    C.I. / RIF
                  </label>
                  <input
                    type="text"
                    value={cxcDoc}
                    onChange={(e) => setCxcDoc(e.target.value)}
                    placeholder="V-12345678 / J-..."
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={cxcTel}
                    onChange={(e) => setCxcTel(e.target.value)}
                    placeholder="0414-000-0000"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Concepto por cobrar
                </label>
                <input
                  type="text"
                  required
                  value={cxcConcepto}
                  onChange={(e) => setCxcConcepto(e.target.value)}
                  placeholder="Ej: Catering / Almuerzos a crédito semanal"
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Monto (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={cxcMontoUsd}
                    onChange={(e) => setCxcMontoUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Emisión
                  </label>
                  <input
                    type="date"
                    value={cxcEmision}
                    onChange={(e) => setCxcEmision(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Vencimiento
                  </label>
                  <input
                    type="date"
                    value={cxcVenc}
                    onChange={(e) => setCxcVenc(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                  />
                </div>
              </div>

              {Number(cxcMontoUsd) > 0 && (
                <p className="text-[11px] font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                  Equivalente BCV: {formatBs(usdToBs(Number(cxcMontoUsd), tasaBcv))}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCxcAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#CBEAD4] text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-50 cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Guardar CXC
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: ABONO / HISTORIAL CXP O CXC ================= */}
      {abonoTarget && (
        <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
          <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26]">
            <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
              <div>
                <h2 className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  {abonoTarget.kind === 'cxp'
                    ? `Pago / Abono ${abonoTarget.cuenta.codigo}`
                    : `Cobro / Abono ${abonoTarget.cuenta.codigo}`}
                </h2>
                <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                  {abonoTarget.kind === 'cxp'
                    ? abonoTarget.cuenta.proveedorNombre
                    : abonoTarget.cuenta.clienteNombre}{' '}
                  · {abonoTarget.cuenta.concepto}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAbonoTarget(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-3 gap-3 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3 font-mono-tabular dark:bg-[#2E1F1B] dark:border-[#432D26]">
                <div>
                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Total</p>
                  <p className="text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    {formatUsd(abonoTarget.cuenta.montoTotalUsd)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                    {abonoTarget.kind === 'cxp' ? 'Pagado' : 'Cobrado'}
                  </p>
                  <p className="text-sm font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                    {formatUsd(
                      abonoTarget.kind === 'cxp'
                        ? abonoTarget.cuenta.montoPagadoUsd
                        : abonoTarget.cuenta.montoCobradoUsd
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">Saldo</p>
                  <p className="text-sm font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                    {formatUsd(abonoTarget.cuenta.saldoPendienteUsd)}
                  </p>
                </div>
              </div>

              {abonoTarget.cuenta.estado !== 'pagada' && (
                <form onSubmit={handleGuardarAbono} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                        Monto (USD)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={abonoTarget.cuenta.saldoPendienteUsd}
                        required
                        value={abonoMonto}
                        onChange={(e) => setAbonoMonto(e.target.value)}
                        className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                        Método
                      </label>
                      <select
                        value={abonoMetodo}
                        onChange={(e) => setAbonoMetodo(e.target.value as MetodoPagoErp)}
                        className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      >
                        {(Object.keys(METODO_ERP_LABELS) as MetodoPagoErp[]).map((m) => (
                          <option key={m} value={m}>
                            {METODO_ERP_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {Number(abonoMonto) > 0 && (
                    <p className="text-xs font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                      Equivalente BCV: {formatBs(usdToBs(Number(abonoMonto), tasaBcv))}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                        Referencia (opcional)
                      </label>
                      <input
                        type="text"
                        value={abonoRef}
                        onChange={(e) => setAbonoRef(e.target.value)}
                        placeholder="Ej: 492018"
                        className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                        Nota (opcional)
                      </label>
                      <input
                        type="text"
                        value={abonoNota}
                        onChange={(e) => setAbonoNota(e.target.value)}
                        placeholder="Observación"
                        className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={enviando}
                    className="w-full min-h-[42px] bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] disabled:opacity-50 cursor-pointer dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
                  >
                    {enviando
                      ? 'Registrando...'
                      : abonoTarget.kind === 'cxp'
                        ? 'Registrar Pago / Abono'
                        : 'Registrar Cobro / Abono'}
                  </button>
                </form>
              )}

              {/* Historial de abonos */}
              <div className="space-y-2 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                <h3 className="text-xs font-bold text-[#3F6250] dark:text-[#D8C3B0]">
                  Historial ({abonoTarget.cuenta.abonos.length})
                </h3>
                {abonoTarget.cuenta.abonos.length === 0 ? (
                  <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
                    Sin abonos registrados todavía.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {abonoTarget.cuenta.abonos.map((ab) => (
                      <div
                        key={ab.id}
                        className="flex items-center justify-between gap-3 text-xs py-2 border-b border-[#CBEAD4] last:border-0 dark:border-[#432D26]"
                      >
                        <div>
                          <p className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                            {METODO_ERP_LABELS[ab.metodo]}
                            {ab.referencia ? ` · Ref. ${ab.referencia}` : ''}
                          </p>
                          <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                            {ab.fechaISO} · {ab.creadoPor}
                            {ab.nota ? ` · ${ab.nota}` : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <p className="font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                            {formatUsd(ab.montoUsd)}
                          </p>
                          <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
                            {formatBs(ab.montoBs)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL FACTURA DE COMPRA ================= */}
      {compraFacturaModal && (() => {
        const c = compraFacturaModal;
        const anulada = isCompraAnulada(c);
        const fechaLocal = getCompraFechaLocalISO(c);
        const tasa = c.tasaBcv || 1;
        const baseGravadaUsd = c.subtotalGravadoUsd ?? (c.aplicaIva ? c.subtotalUsd : 0);
        const subtotalExentoUsd = c.subtotalExentoUsd ?? (c.aplicaIva ? 0 : c.subtotalUsd);
        return (
          <div
            className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto dark:bg-black/70"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-modal-factura-compra"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCompraDetalleId(null);
            }}
          >
            <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-4xl w-full my-auto overflow-hidden shadow-[0_20px_44px_-14px_rgba(15,41,30,0.22),0_4px_12px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-2xl">
              {/* Cabecera */}
              <div className="px-5 sm:px-6 py-4 border-b border-[#CBEAD4] bg-[#ECF9F0] flex flex-wrap items-center justify-between gap-3 dark:border-[#432D26] dark:bg-[#160F0D]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#0E5A40] text-white flex items-center justify-center shrink-0 dark:bg-[#CE5A11]">
                    <ReceiptText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="titulo-modal-factura-compra"
                        className="font-display text-lg sm:text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]"
                      >
                        Factura de Compra
                      </h2>
                      <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded-lg bg-white border border-[#CBEAD4] text-[#0E5A40] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#E5BE73]">
                        {c.codigo}
                      </span>
                      {anulada ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                          Anulada
                        </span>
                      ) : c.condicionPago === 'credito' ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#FEF9E7] border border-[#FCD34D] text-[#92400E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:text-[#E5BE73]">
                          Crédito
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#DCFCE7] border border-[#86EFAC] text-[#047857] dark:bg-emerald-950/40 dark:border-emerald-700/60 dark:text-emerald-400">
                          Contado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#3F6250] font-mono-tabular mt-0.5 dark:text-[#D8C3B0]">
                      Factura N.° {c.numeroFactura}
                      {c.numeroControl ? ` · Control N.° ${c.numeroControl}` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCompraDetalleId(null)}
                  className="w-9 h-9 flex items-center justify-center rounded-[10px] border border-[#CBEAD4] bg-white text-[#3F6250] hover:bg-[#E3F6EA] hover:text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B] dark:hover:text-[#F8F1E6]"
                  aria-label="Cerrar factura"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Cuerpo */}
              <div className="p-5 sm:p-6 space-y-5 max-h-[78vh] overflow-y-auto">
                {/* Datos de proveedor y comprobante */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 space-y-1.5 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
                      Proveedor
                    </p>
                    <p className="text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {c.proveedorNombre}
                    </p>
                    <div className="text-xs text-[#3F6250] space-y-0.5 dark:text-[#D8C3B0]">
                      {proveedorFacturaModal?.rif && (
                        <p className="font-mono-tabular">RIF: {proveedorFacturaModal.rif}</p>
                      )}
                      {proveedorFacturaModal?.telefono && (
                        <p className="font-mono-tabular">Tel.: {proveedorFacturaModal.telefono}</p>
                      )}
                      {proveedorFacturaModal?.contacto && (
                        <p>Contacto: {proveedorFacturaModal.contacto}</p>
                      )}
                      {!proveedorFacturaModal?.rif &&
                        !proveedorFacturaModal?.telefono &&
                        !proveedorFacturaModal?.contacto && (
                          <p>Proveedor registrado en el sistema</p>
                        )}
                    </div>
                  </div>

                  <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs dark:bg-[#2E1F1B] dark:border-[#432D26]">
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
                        Fecha emisión
                      </span>
                      <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {fechaLocal}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
                        N.° de Control
                      </span>
                      <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {c.numeroControl || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
                        Condición
                      </span>
                      <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {c.condicionPago === 'credito'
                          ? `Crédito${c.fechaVencimientoISO ? ` · vence ${c.fechaVencimientoISO}` : ''}`
                          : `Contado${c.metodoPagoContado ? ` · ${METODO_ERP_LABELS[c.metodoPagoContado]}` : ''}`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
                        Tasa BCV
                      </span>
                      <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {formatTasaBcv(tasa)}
                      </span>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-[#CBEAD4] flex items-center justify-between dark:border-[#432D26]">
                      <span className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                        Registrado por
                      </span>
                      <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                        {c.creadoPor}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tabla de productos */}
                <div className="border border-[#CBEAD4] rounded-xl overflow-hidden dark:border-[#432D26]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[680px]">
                      <thead>
                        <tr className="bg-[#0E5A40] text-white text-[10px] font-bold uppercase tracking-wider dark:bg-[#160F0D] dark:text-[#D8C3B0] dark:border-b dark:border-[#432D26]">
                          <th className="py-2.5 px-3 text-left">Producto / Descripción</th>
                          <th className="py-2.5 px-3 text-left">Presentación</th>
                          <th className="py-2.5 px-3 text-right">Cant. Base</th>
                          <th className="py-2.5 px-3 text-right">Costo Pres.</th>
                          <th className="py-2.5 px-3 text-right">Costo Und.</th>
                          <th className="py-2.5 px-3 text-right">PVP / %</th>
                          <th className="py-2.5 px-3 text-center">IVA</th>
                          <th className="py-2.5 px-3 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D7EFE0] bg-white dark:divide-[#432D26]/70 dark:bg-[#221714]">
                        {c.items.map((it, idx) => {
                          const pres = it.presentacion ?? 'unidad';
                          const presLabel = PRESENTACION_LABEL_MAP[pres] ?? pres;
                          const cantPres = it.cantidadPresentaciones ?? it.cantidad;
                          const unidPorPres = it.unidadesPorPresentacion ?? 1;
                          const costoPres = it.costoPorPresentacionUsd ?? it.costoUnitarioUsd;
                          return (
                            <tr key={`${c.id}-modal-it-${idx}`}>
                              <td className="py-2.5 px-3 font-medium text-[#0F291E] dark:text-[#F8F1E6]">
                                {it.nombre}
                              </td>
                              <td className="py-2.5 px-3 font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                {cantPres} {presLabel}
                                {pres !== 'unidad' ? ` (×${unidPorPres})` : ''}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                {it.cantidad} {it.unidad}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                {formatUsd(costoPres)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                {formatUsd(it.costoUnitarioUsd)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-tabular text-[#3F6250] whitespace-nowrap dark:text-[#D8C3B0]">
                                {it.precioVentaUsd && it.precioVentaUsd > 0 ? (
                                  <>
                                    <span className="text-[#0F291E] font-semibold dark:text-[#F8F1E6]">
                                      {formatUsd(it.precioVentaUsd)}
                                    </span>
                                    <span className="block text-[10px]">
                                      +{(it.porcentajeGanancia ?? 0).toFixed(1)}%
                                    </span>
                                  </>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-lg ${
                                    it.gravadoIva === false
                                      ? 'bg-[#D7EFE0] text-[#3F6250] dark:bg-[#2E1F1B] dark:text-[#D8C3B0]'
                                      : 'bg-[#FEF9E7] text-[#92400E] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]'
                                  }`}
                                >
                                  {it.gravadoIva === false ? 'Exento' : '16%'}
                                </span>
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono-tabular font-bold text-[#0F291E] whitespace-nowrap dark:text-[#F8F1E6] ${
                                  anulada ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {formatUsd(it.subtotalUsd)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Notas y resumen de totales */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6">
                    {c.notas ? (
                      <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3.5 text-xs text-[#3F6250] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0]">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F291E] mb-1 dark:text-[#F8F1E6]">
                          Notas / Observaciones
                        </p>
                        <p className="whitespace-pre-wrap">{c.notas}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-[#3F6250] dark:text-[#A78D80]">
                        Sin observaciones registradas en esta factura.
                      </p>
                    )}
                    {anulada && (
                      <p className="mt-2.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                        Esta factura se encuentra anulada y está excluida de los totales de compras.
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-6 bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 space-y-2 text-xs font-mono-tabular dark:bg-[#2E1F1B] dark:border-[#432D26]">
                    <div className="flex items-center justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                      <span className="font-sans">Base Gravada (16%)</span>
                      <span>
                        {formatUsd(baseGravadaUsd)} · {formatBs(usdToBs(baseGravadaUsd, tasa))}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                      <span className="font-sans">Subtotal Exento</span>
                      <span>
                        {formatUsd(subtotalExentoUsd)} · {formatBs(usdToBs(subtotalExentoUsd, tasa))}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#3F6250] dark:text-[#D8C3B0]">
                      <span className="font-sans">IVA (16%)</span>
                      <span>
                        {formatUsd(c.ivaUsd)} · {formatBs(usdToBs(c.ivaUsd, tasa))}
                      </span>
                    </div>
                    <div className="pt-2.5 mt-1 border-t border-[#CBEAD4] flex items-end justify-between gap-3 dark:border-[#432D26]">
                      <span className="font-sans text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Total Factura
                      </span>
                      <div className={`text-right ${anulada ? 'line-through opacity-60' : ''}`}>
                        <p className="text-lg font-extrabold text-[#0E5A40] leading-tight dark:text-[#E5BE73]">
                          {formatUsd(c.totalUsd)}
                        </p>
                        <p className="text-xs font-semibold text-[#3F6250] dark:text-[#D8C3B0]">
                          {formatBs(c.totalBs)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pie de acciones */}
              <div className="px-5 sm:px-6 py-3.5 border-t border-[#CBEAD4] bg-white flex items-center justify-between gap-3 dark:border-[#432D26] dark:bg-[#221714]">
                <span className="text-[11px] text-[#3F6250] font-mono-tabular dark:text-[#A78D80]">
                  {c.items.length} línea{c.items.length === 1 ? '' : 's'} · {c.codigo}
                </span>
                <button
                  type="button"
                  onClick={() => setCompraDetalleId(null)}
                  className="v60-btn-primary px-4 py-2 text-xs font-semibold"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
