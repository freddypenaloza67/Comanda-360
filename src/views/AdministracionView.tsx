import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Clock,
  Eye,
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
  TipoMovimientoInventario,
  UbicacionInventario,
  UnidadInventario,
} from '../types/erp';
import { formatBs, formatTasaBcv, formatUsd, getFechaHoyISO, usdToBs } from '../utils/formatters';

interface AdministracionViewProps {
  onNavigate: (path: string) => void;
}

type ErpTab = 'inventario' | 'compras' | 'cxp' | 'cxc';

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

export function AdministracionView({ onNavigate }: AdministracionViewProps) {
  const { token, user } = useAuth();
  const { state } = useRestaurantStore();
  const tasaBcv = state.cotizacionBcv?.tasaBsPorUsd || 1;
  const hoyISO = getFechaHoyISO(0);

  const [tab, setTab] = useState<ErpTab>('inventario');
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
  const [compraDetalleId, setCompraDetalleId] = useState<string | null>(null);

  const [filtroCxp, setFiltroCxp] = useState<'abiertas' | 'pagadas' | 'todas'>('abiertas');
  const [filtroCxc, setFiltroCxc] = useState<'abiertas' | 'pagadas' | 'todas'>('abiertas');

  // Modales Inventario
  const [modalProductoAbierto, setModalProductoAbierto] = useState(false);
  const [editProductoId, setEditProductoId] = useState<string | null>(null);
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

  // Modal Nueva Compra
  const [modalCompraAbierto, setModalCompraAbierto] = useState(false);
  const [cmpProveedorId, setCmpProveedorId] = useState('');
  const [cmpFactura, setCmpFactura] = useState('');
  const [cmpFecha, setCmpFecha] = useState(hoyISO);
  const [cmpCondicion, setCmpCondicion] = useState<CondicionPagoCompra>('contado');
  const [cmpVencimiento, setCmpVencimiento] = useState(() => getFechaHoyISO(7));
  const [cmpMetodoContado, setCmpMetodoContado] = useState<MetodoPagoErp>('pago_movil');
  const [cmpAplicaIva, setCmpAplicaIva] = useState(false);
  const [cmpNotas, setCmpNotas] = useState('');
  const [cmpLines, setCmpLines] = useState<Array<{ itemId: string; cantidad: string; costoUnitarioUsd: string }>>([
    { itemId: '', cantidad: '1', costoUnitarioUsd: '' },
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
  ): Promise<{ ok: true; data?: ErpSnapshot } | { ok: false; error: string }> => {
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
      const json = (await res.json()) as { ok: boolean; data?: ErpSnapshot; error?: string };
      if (!res.ok || !json.ok) {
        return { ok: false, error: json.error || 'No se pudo completar la operación.' };
      }
      if (json.data) {
        setErp(json.data);
      } else {
        await cargarErp();
      }
      return { ok: true, data: json.data };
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
      if (q && !it.nombre.toLowerCase().includes(q) && !it.codigo.toLowerCase().includes(q)) {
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

  const comprasFiltradas = useMemo(() => {
    const q = busquedaCompras.trim().toLowerCase();
    return (erp?.compras ?? []).filter((c) => {
      if (filtroCondicion !== 'todas' && c.condicionPago !== filtroCondicion) return false;
      if (
        q &&
        !c.proveedorNombre.toLowerCase().includes(q) &&
        !c.codigo.toLowerCase().includes(q) &&
        !c.numeroFactura.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [erp, busquedaCompras, filtroCondicion]);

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

  const abrirEditarProducto = (item: InventarioItem) => {
    setEditProductoId(item.id);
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
    setModalProductoAbierto(false);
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
    const res = await postErp('/api/erp/proveedores', 'POST', {
      nombre: provNombre.trim(),
      rif: provRif.trim(),
      telefono: provTelefono.trim(),
      contacto: provContacto.trim(),
      categoriaPrincipal: provCat.trim(),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setModalProveedorAbierto(false);
    setProvNombre('');
    setProvRif('');
    setProvTelefono('');
    setProvContacto('');
    setSuccessMsg('Proveedor guardado en la base de datos.');
  };

  // Handler Compra
  const abrirNuevaCompra = () => {
    const primerProv = erp?.proveedores[0]?.id ?? '';
    const primerItem = inventarioParaCompras[0];
    setCmpProveedorId(primerProv);
    setCmpFactura('');
    setCmpFecha(hoyISO);
    setCmpCondicion('contado');
    setCmpVencimiento(getFechaHoyISO(7));
    setCmpMetodoContado('pago_movil');
    setCmpAplicaIva(false);
    setCmpNotas('');
    setCmpLines([
      {
        itemId: primerItem?.id ?? '',
        cantidad: '1',
        costoUnitarioUsd: primerItem ? String(primerItem.costoUnitarioUsd) : '',
      },
    ]);
    setModalCompraAbierto(true);
  };

  const cmpSubtotalUsd = useMemo(() => {
    return cmpLines.reduce((sum, l) => {
      const q = Number(l.cantidad) || 0;
      const c = Number(l.costoUnitarioUsd) || 0;
      return sum + (q > 0 && c > 0 ? q * c : 0);
    }, 0);
  }, [cmpLines]);
  const cmpIvaUsd = cmpAplicaIva ? cmpSubtotalUsd * 0.16 : 0;
  const cmpTotalUsd = cmpSubtotalUsd + cmpIvaUsd;

  const handleGuardarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await postErp('/api/erp/compras', 'POST', {
      proveedorId: cmpProveedorId,
      numeroFactura: cmpFactura.trim(),
      fechaISO: cmpFecha,
      condicionPago: cmpCondicion,
      fechaVencimientoISO: cmpCondicion === 'credito' ? cmpVencimiento : undefined,
      metodoPagoContado: cmpCondicion === 'contado' ? cmpMetodoContado : undefined,
      aplicaIva: cmpAplicaIva,
      notas: cmpNotas.trim(),
      items: cmpLines.map((l) => ({
        itemId: l.itemId,
        cantidad: Number(l.cantidad),
        costoUnitarioUsd: Number(l.costoUnitarioUsd),
      })),
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setModalCompraAbierto(false);
    setSuccessMsg(
      cmpCondicion === 'credito'
        ? 'Compra registrada: stock actualizado en Inventario y deuda generada en CXP.'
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

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      <OperationalHeader
        activePath="/administracion"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Encabezado del módulo */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917]">
              Compras, Inventario, CXP y CXC
            </h1>
            <p className="text-xs text-[#57534E] mt-1 flex flex-wrap items-center gap-2">
              <span>Control administrativo en SQLite</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Tasa BCV activa: {formatTasaBcv(tasaBcv)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setModalProveedorAbierto(true)}
              className="min-h-[40px] px-4 py-2 bg-white border border-[#E4E0D8] text-[#1C1917] text-xs font-semibold rounded-xl hover:border-[#B45309] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 text-[#B45309]" />
              <span>Nuevo Proveedor</span>
            </button>
            <button
              type="button"
              onClick={abrirNuevaCompra}
              className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Registrar Compra</span>
            </button>
          </div>
        </div>

        {/* Avisos de estado */}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-xs text-red-800 flex items-center justify-between gap-2">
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
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-4 py-2.5 text-xs text-[#166534] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </span>
            <button type="button" onClick={() => setSuccessMsg(null)} aria-label="Cerrar aviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPIs principales (4 columnas) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 space-y-1">
            <p className="text-xs font-medium text-[#57534E]">Valor en Inventario</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917]">
              {formatUsd(kpis.valorInvUsd)}
            </p>
            <p className="font-mono-tabular text-xs text-[#57534E]">
              {formatBs(usdToBs(kpis.valorInvUsd, tasaBcv))}
            </p>
            <p className="text-[11px] text-[#78716C] pt-1 flex flex-wrap items-center gap-1.5">
              <span>
                {kpis.totalPropios} propios · {kpis.totalDirectos} directos
              </span>
              <span aria-hidden="true">·</span>
              <span className={kpis.bajosStock > 0 ? 'text-[#B45309] font-semibold' : ''}>
                {kpis.bajosStock} stock bajo
              </span>
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 space-y-1">
            <p className="text-xs font-medium text-[#57534E]">Compras del Mes</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#1C1917]">
              {formatUsd(kpis.totalComprasMesUsd)}
            </p>
            <p className="font-mono-tabular text-xs text-[#57534E]">
              {formatBs(usdToBs(kpis.totalComprasMesUsd, tasaBcv))}
            </p>
            <p className="text-[11px] text-[#78716C] pt-1">
              {kpis.cantidadComprasMes} factura{kpis.cantidadComprasMes === 1 ? '' : 's'} ·{' '}
              {erp?.proveedores.length ?? 0} proveedores
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 space-y-1">
            <p className="text-xs font-medium text-[#57534E]">Cuentas por Pagar (CXP)</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#DC2626]">
              {formatUsd(kpis.totalCxpUsd)}
            </p>
            <p className="font-mono-tabular text-xs text-[#57534E]">
              {formatBs(usdToBs(kpis.totalCxpUsd, tasaBcv))}
            </p>
            <p className="text-[11px] text-[#78716C] pt-1">
              {kpis.cantidadCxpAbiertas} por pagar
              {kpis.cxpVencidas > 0 ? ` · ${kpis.cxpVencidas} vencida(s)` : ''}
            </p>
          </div>

          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 space-y-1">
            <p className="text-xs font-medium text-[#57534E]">Cuentas por Cobrar (CXC)</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#16A34A]">
              {formatUsd(kpis.totalCxcUsd)}
            </p>
            <p className="font-mono-tabular text-xs text-[#57534E]">
              {formatBs(usdToBs(kpis.totalCxcUsd, tasaBcv))}
            </p>
            <p className="text-[11px] text-[#78716C] pt-1">
              {kpis.cantidadCxcAbiertas} por cobrar
              {kpis.cxcVencidas > 0 ? ` · ${kpis.cxcVencidas} vencida(s)` : ''}
            </p>
          </div>
        </section>

        {/* Navegación por sub-módulos */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE6] rounded-xl">
            {(
              [
                { id: 'inventario', label: 'Inventario', count: erp?.inventario.length ?? 0 },
                { id: 'compras', label: 'Compras', count: erp?.compras.length ?? 0 },
                { id: 'cxp', label: 'Cuentas por Pagar (CXP)', count: kpis.cantidadCxpAbiertas },
                { id: 'cxc', label: 'Cuentas por Cobrar (CXC)', count: kpis.cantidadCxcAbiertas },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {item.label} ({item.count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Contenido principal */}
        {loading ? (
          <div className="bg-white border border-[#E4E0D8] rounded-2xl p-8 text-center text-xs text-[#78716C]">
            Cargando datos desde SQLite...
          </div>
        ) : (
          <>
            {/* ================= TAB 1: INVENTARIO ================= */}
            {tab === 'inventario' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={busquedaInv}
                        onChange={(e) => setBusquedaInv(e.target.value)}
                        placeholder="Buscar producto o código..."
                        className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] focus:outline-none focus:border-[#B45309]"
                      />
                    </div>

                    <select
                      value={origenFiltroInv}
                      onChange={(e) =>
                        setOrigenFiltroInv(e.target.value as 'todos' | OrigenProductoInventario)
                      }
                      className="text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    >
                      <option value="todos">Todos los orígenes</option>
                      <option value="produccion_propia">Elaboración propia</option>
                      <option value="compra_directa">Venta directa (comprados)</option>
                    </select>

                    <select
                      value={catFiltroInv}
                      onChange={(e) => setCatFiltroInv(e.target.value as 'todas' | CategoriaInventario)}
                      className="text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                          ? 'bg-amber-50 border-[#B45309] text-[#B45309]'
                          : 'bg-[#FAF9F6] border-[#E4E0D8] text-[#57534E]'
                      }`}
                    >
                      Stock bajo ({kpis.bajosStock})
                    </button>

                    <button
                      type="button"
                      onClick={() => setVerKardex((v) => !v)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                        verKardex
                          ? 'bg-[#1C1917] border-[#1C1917] text-white'
                          : 'bg-[#FAF9F6] border-[#E4E0D8] text-[#57534E]'
                      }`}
                    >
                      {verKardex ? 'Ver Existencias' : `Kardex (${erp?.movimientos.length ?? 0})`}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={abrirNuevoProducto}
                    className="min-h-[40px] px-4 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nuevo Producto</span>
                  </button>
                </div>

                {verKardex ? (
                  <div className="bg-white border border-[#E4E0D8] rounded-2xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#E4E0D8] flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[#1C1917]">
                        Historial de Movimientos de Inventario (Kardex)
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E4E0D8] bg-[#FAF9F6] text-[11px] font-semibold text-[#57534E]">
                            <th className="py-2.5 px-4">Fecha / Hora</th>
                            <th className="py-2.5 px-4">Producto</th>
                            <th className="py-2.5 px-4">Movimiento</th>
                            <th className="py-2.5 px-4 text-right">Cantidad</th>
                            <th className="py-2.5 px-4">Referencia</th>
                            <th className="py-2.5 px-4">Responsable</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE6] text-xs">
                          {(erp?.movimientos ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-[#78716C]">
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
                                <tr key={mov.id} className="hover:bg-[#FAF9F6]/70">
                                  <td className="py-2.5 px-4 font-mono-tabular text-[#57534E] whitespace-nowrap">
                                    {formatFechaHoraCorta(mov.creadoEn)}
                                  </td>
                                  <td className="py-2.5 px-4 font-semibold text-[#1C1917]">
                                    {mov.itemNombre}
                                  </td>
                                  <td className="py-2.5 px-4 text-[#57534E]">
                                    {TIPO_MOV_LABELS[mov.tipo] ?? mov.tipo}
                                  </td>
                                  <td
                                    className={`py-2.5 px-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
                                      esEntrada ? 'text-[#16A34A]' : 'text-[#DC2626]'
                                    }`}
                                  >
                                    {esEntrada ? '+' : '-'}
                                    {mov.cantidad} {mov.unidad}
                                  </td>
                                  <td className="py-2.5 px-4 text-[#57534E]">{mov.referencia}</td>
                                  <td className="py-2.5 px-4 text-[#57534E]">{mov.creadoPor}</td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-[#E4E0D8] rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E4E0D8] bg-[#FAF9F6] text-[11px] font-semibold text-[#57534E]">
                            <th className="py-2.5 px-4">Código</th>
                            <th className="py-2.5 px-4">Producto / Origen y Ubicación</th>
                            <th className="py-2.5 px-4">Categoría</th>
                            <th className="py-2.5 px-4 text-right">Existencia</th>
                            <th className="py-2.5 px-4 text-right">Costo Unit.</th>
                            <th className="py-2.5 px-4 text-right">P. Venta</th>
                            <th className="py-2.5 px-4">Estado</th>
                            <th className="py-2.5 px-4 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE6] text-xs">
                          {inventarioFiltrado.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-10 text-center text-[#78716C] space-y-2">
                                <p>No hay productos que coincidan con el filtro.</p>
                                <button
                                  type="button"
                                  onClick={abrirNuevoProducto}
                                  className="px-4 py-2 bg-[#1C1917] text-white rounded-xl font-semibold"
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
                                <tr key={item.id} className="hover:bg-[#FAF9F6]/80">
                                  <td className="py-3 px-4 font-mono-tabular text-[#57534E] whitespace-nowrap">
                                    {item.codigo}
                                  </td>
                                  <td className="py-3 px-4">
                                    <p className="font-semibold text-[#1C1917]">{item.nombre}</p>
                                    <p className="text-[11px] text-[#78716C]">
                                      <span
                                        className={
                                          item.origen === 'produccion_propia'
                                            ? 'font-medium text-[#B45309]'
                                            : 'font-medium text-[#166534]'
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
                                  <td className="py-3 px-4 text-[#57534E]">
                                    {CATEGORIA_INV_LABELS[item.categoria] ?? item.categoria}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    <span className="font-bold text-[#1C1917]">
                                      {item.stockActual} {UNIDAD_LABELS[item.unidad] ?? item.unidad}
                                    </span>
                                    <span className="block text-[11px] text-[#78716C]">
                                      Mín: {item.stockMinimo} {UNIDAD_LABELS[item.unidad] ?? item.unidad}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    <span className="font-semibold text-[#1C1917]">
                                      {formatUsd(item.costoUnitarioUsd)}
                                    </span>
                                    <span className="block text-[11px] text-[#78716C]">
                                      {formatBs(usdToBs(item.costoUnitarioUsd, tasaBcv))}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                    {item.precioVentaUsd > 0 ? (
                                      <>
                                        <span className="font-bold text-[#16A34A]">
                                          {formatUsd(item.precioVentaUsd)}
                                        </span>
                                        <span className="block text-[11px] text-[#78716C]">
                                          {formatBs(usdToBs(item.precioVentaUsd, tasaBcv))}
                                        </span>
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-[#78716C]">Sin PVP</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {bajo ? (
                                      <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold">
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                        <span>Stock bajo</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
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
                                        className="px-2.5 py-1.5 rounded-lg border border-[#E4E0D8] bg-white text-[#1C1917] font-semibold hover:border-[#B45309] inline-flex items-center gap-1"
                                      >
                                        <ArrowDownUp className="w-3 h-3" />
                                        <span>Mover</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => abrirEditarProducto(item)}
                                        className="px-2.5 py-1.5 rounded-lg border border-[#E4E0D8] bg-white text-[#57534E] hover:text-[#1C1917] font-semibold"
                                      >
                                        Editar
                                      </button>
                                      {user?.rol === 'admin' && (
                                        <button
                                          type="button"
                                          onClick={() => void handleEliminarProducto(item)}
                                          className="p-1.5 rounded-lg border border-[#E4E0D8] text-[#DC2626] hover:bg-red-50"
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

            {/* ================= TAB 2: COMPRAS ================= */}
            {tab === 'compras' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={busquedaCompras}
                        onChange={(e) => setBusquedaCompras(e.target.value)}
                        placeholder="Buscar proveedor, factura o código..."
                        className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] focus:outline-none focus:border-[#B45309]"
                      />
                    </div>
                    <select
                      value={filtroCondicion}
                      onChange={(e) =>
                        setFiltroCondicion(e.target.value as 'todas' | CondicionPagoCompra)
                      }
                      className="text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    >
                      <option value="todas">Todas las condiciones</option>
                      <option value="contado">Contado</option>
                      <option value="credito">Crédito (genera CXP)</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={abrirNuevaCompra}
                    className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Compra</span>
                  </button>
                </div>

                <div className="bg-white border border-[#E4E0D8] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E4E0D8] bg-[#FAF9F6] text-[11px] font-semibold text-[#57534E]">
                          <th className="py-2.5 px-4">Código / Fecha</th>
                          <th className="py-2.5 px-4">Proveedor</th>
                          <th className="py-2.5 px-4">Factura</th>
                          <th className="py-2.5 px-4">Condición</th>
                          <th className="py-2.5 px-4 text-right">Total USD</th>
                          <th className="py-2.5 px-4 text-right">Total Bs.</th>
                          <th className="py-2.5 px-4 text-right">Detalle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6] text-xs">
                        {comprasFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#78716C] space-y-2">
                              <p>No hay compras registradas con este filtro.</p>
                              <button
                                type="button"
                                onClick={abrirNuevaCompra}
                                className="px-4 py-2 bg-[#B45309] text-white rounded-xl font-semibold"
                              >
                                Registrar primera compra
                              </button>
                            </td>
                          </tr>
                        ) : (
                          comprasFiltradas.map((c) => {
                            const abierto = compraDetalleId === c.id;
                            return (
                              <Fragment key={c.id}>
                                <tr className="hover:bg-[#FAF9F6]/80">
                                  <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                    <span className="font-bold text-[#1C1917]">{c.codigo}</span>
                                    <span className="block text-[11px] text-[#78716C]">
                                      {c.fechaISO}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4">
                                    <p className="font-semibold text-[#1C1917]">
                                      {c.proveedorNombre}
                                    </p>
                                    <p className="text-[11px] text-[#78716C]">
                                      {c.items.length} ítem{c.items.length === 1 ? '' : 's'} · por{' '}
                                      {c.creadoPor}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4 font-mono-tabular text-[#57534E]">
                                    {c.numeroFactura}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {c.condicionPago === 'credito' ? (
                                      <span className="text-[#B45309] font-semibold">
                                        Crédito · vence {c.fechaVencimientoISO}
                                      </span>
                                    ) : (
                                      <span className="text-[#16A34A] font-semibold">
                                        Contado ·{' '}
                                        {c.metodoPagoContado
                                          ? METODO_ERP_LABELS[c.metodoPagoContado]
                                          : 'Pagada'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#1C1917] whitespace-nowrap">
                                    {formatUsd(c.totalUsd)}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-tabular text-[#57534E] whitespace-nowrap">
                                    {formatBs(c.totalBs)}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCompraDetalleId(abierto ? null : c.id)
                                      }
                                      className="px-2.5 py-1.5 rounded-lg border border-[#E4E0D8] bg-white text-[#1C1917] font-semibold hover:border-[#B45309] inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>{abierto ? 'Ocultar' : 'Ver ítems'}</span>
                                    </button>
                                  </td>
                                </tr>
                                {abierto && (
                                  <tr className="bg-[#FAF9F6]">
                                    <td colSpan={7} className="px-6 py-3">
                                      <div className="space-y-1.5 text-xs">
                                        <p className="font-semibold text-[#1C1917]">
                                          Productos ingresados al inventario (Tasa BCV aplicada:{' '}
                                          {formatTasaBcv(c.tasaBcv)}):
                                        </p>
                                        <ul className="space-y-1">
                                          {c.items.map((it, idx) => (
                                            <li
                                              key={`${c.id}-it-${idx}`}
                                              className="flex justify-between font-mono-tabular text-[#57534E]"
                                            >
                                              <span>
                                                {it.cantidad} {it.unidad} × {it.nombre} (
                                                {formatUsd(it.costoUnitarioUsd)} c/u)
                                              </span>
                                              <span className="font-semibold text-[#1C1917]">
                                                {formatUsd(it.subtotalUsd)}
                                              </span>
                                            </li>
                                          ))}
                                        </ul>
                                        {c.aplicaIva && (
                                          <p className="text-[11px] text-[#57534E] font-mono-tabular">
                                            IVA 16%: {formatUsd(c.ivaUsd)}
                                          </p>
                                        )}
                                        {c.notas && (
                                          <p className="text-[11px] text-[#78716C]">
                                            Nota: {c.notas}
                                          </p>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ================= TAB 3: CUENTAS POR PAGAR (CXP) ================= */}
            {tab === 'cxp' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl">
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
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          filtroCxp === f.id
                            ? 'bg-white text-[#1C1917] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalCxpAbierto(true)}
                    className="min-h-[40px] px-4 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Cuenta por Pagar</span>
                  </button>
                </div>

                <div className="bg-white border border-[#E4E0D8] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E4E0D8] bg-[#FAF9F6] text-[11px] font-semibold text-[#57534E]">
                          <th className="py-2.5 px-4">Código / Doc.</th>
                          <th className="py-2.5 px-4">Proveedor / Concepto</th>
                          <th className="py-2.5 px-4">Vencimiento</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Saldo Pendiente</th>
                          <th className="py-2.5 px-4">Estado</th>
                          <th className="py-2.5 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6] text-xs">
                        {cxpFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#78716C]">
                              No hay cuentas por pagar en esta vista.
                            </td>
                          </tr>
                        ) : (
                          cxpFiltradas.map((c) => {
                            const vencida = c.estado !== 'pagada' && c.fechaVencimientoISO < hoyISO;
                            return (
                              <tr key={c.id} className="hover:bg-[#FAF9F6]/80">
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#1C1917]">{c.codigo}</span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    {c.numeroDocumento}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#1C1917]">{c.proveedorNombre}</p>
                                  <p className="text-[11px] text-[#57534E]">{c.concepto}</p>
                                </td>
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className={vencida ? 'text-[#DC2626] font-bold' : 'text-[#57534E]'}>
                                    {c.fechaVencimientoISO}
                                  </span>
                                  {vencida && (
                                    <span className="block text-[11px] text-[#DC2626] font-semibold">
                                      Vencida
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="text-[#1C1917] font-semibold">
                                    {formatUsd(c.montoTotalUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    Abonado: {formatUsd(c.montoPagadoUsd)}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#DC2626]">
                                    {formatUsd(c.saldoPendienteUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    {formatBs(usdToBs(c.saldoPendienteUsd, tasaBcv))}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
                                      c.estado === 'pagada'
                                        ? 'text-[#16A34A]'
                                        : c.estado === 'parcial'
                                          ? 'text-[#B45309]'
                                          : 'text-[#DC2626]'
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
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1 ${
                                      c.estado === 'pagada'
                                        ? 'border border-[#E4E0D8] bg-white text-[#57534E]'
                                        : 'bg-[#1C1917] text-white hover:bg-[#B45309]'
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

            {/* ================= TAB 4: CUENTAS POR COBRAR (CXC) ================= */}
            {tab === 'cxc' && (
              <section className="space-y-4">
                <div className="bg-white border border-[#E4E0D8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl">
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
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          filtroCxc === f.id
                            ? 'bg-white text-[#1C1917] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalCxcAbierto(true)}
                    className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Cuenta por Cobrar</span>
                  </button>
                </div>

                <div className="bg-white border border-[#E4E0D8] rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E4E0D8] bg-[#FAF9F6] text-[11px] font-semibold text-[#57534E]">
                          <th className="py-2.5 px-4">Código</th>
                          <th className="py-2.5 px-4">Cliente / Concepto</th>
                          <th className="py-2.5 px-4">Vencimiento</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Saldo por Cobrar</th>
                          <th className="py-2.5 px-4">Estado</th>
                          <th className="py-2.5 px-4 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6] text-xs">
                        {cxcFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#78716C]">
                              No hay cuentas por cobrar en esta vista.
                            </td>
                          </tr>
                        ) : (
                          cxcFiltradas.map((c) => {
                            const vencida = c.estado !== 'pagada' && c.fechaVencimientoISO < hoyISO;
                            return (
                              <tr key={c.id} className="hover:bg-[#FAF9F6]/80">
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#1C1917]">{c.codigo}</span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    {c.clienteDocumento || 'Cliente'}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#1C1917]">{c.clienteNombre}</p>
                                  <p className="text-[11px] text-[#57534E]">
                                    {c.concepto}
                                    {c.clienteTelefono ? ` · ${c.clienteTelefono}` : ''}
                                  </p>
                                </td>
                                <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                                  <span className={vencida ? 'text-[#DC2626] font-bold' : 'text-[#57534E]'}>
                                    {c.fechaVencimientoISO}
                                  </span>
                                  {vencida && (
                                    <span className="block text-[11px] text-[#DC2626] font-semibold">
                                      Vencida
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="text-[#1C1917] font-semibold">
                                    {formatUsd(c.montoTotalUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    Cobrado: {formatUsd(c.montoCobradoUsd)}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                                  <span className="font-bold text-[#16A34A]">
                                    {formatUsd(c.saldoPendienteUsd)}
                                  </span>
                                  <span className="block text-[11px] text-[#78716C]">
                                    {formatBs(usdToBs(c.saldoPendienteUsd, tasaBcv))}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
                                      c.estado === 'pagada'
                                        ? 'text-[#16A34A]'
                                        : c.estado === 'parcial'
                                          ? 'text-[#B45309]'
                                          : 'text-[#57534E]'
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
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1 ${
                                      c.estado === 'pagada'
                                        ? 'border border-[#E4E0D8] bg-white text-[#57534E]'
                                        : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-[#B45309]" />
                <h2 className="text-base font-bold text-[#1C1917]">
                  {editProductoId ? 'Editar Producto' : 'Nuevo Producto en Inventario'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalProductoAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E] hover:bg-[#FAF9F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarProducto} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                            ? 'border-[#B45309] bg-amber-50/60'
                            : 'border-[#E4E0D8] bg-[#FAF9F6]'
                        }`}
                      >
                        <p className="text-xs font-bold text-[#1C1917]">{op.title}</p>
                        <p className="text-[10px] text-[#78716C] leading-tight mt-0.5">
                          {op.sub}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Nombre del producto terminado / artículo
                </label>
                <input
                  type="text"
                  required
                  value={prodNombre}
                  onChange={(e) => setProdNombre(e.target.value)}
                  placeholder="Ej: Empanada de Carne, Pastel de Pollo, Refresco Lata, Chocolate..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Categoría
                  </label>
                  <select
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value as CategoriaInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  >
                    {(Object.keys(CATEGORIA_INV_LABELS) as CategoriaInventario[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORIA_INV_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Unidad
                  </label>
                  <select
                    value={prodUnidad}
                    onChange={(e) => setProdUnidad(e.target.value as UnidadInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  >
                    {(Object.keys(UNIDAD_LABELS) as UnidadInventario[]).map((u) => (
                      <option key={u} value={u}>
                        {UNIDAD_LABELS[u]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Ubicación
                  </label>
                  <select
                    value={prodUbicacion}
                    onChange={(e) => setProdUbicacion(e.target.value as UbicacionInventario)}
                    className="w-full text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                    <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                      Stock Inicial
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={prodStockActual}
                      onChange={(e) => setProdStockActual(e.target.value)}
                      className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Stock Mínimo
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={prodStockMin}
                    onChange={(e) => setProdStockMin(e.target.value)}
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div className={editProductoId ? 'sm:col-span-2' : ''}>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    P. Venta ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={prodPrecioVentaUsd}
                    onChange={(e) => setProdPrecioVentaUsd(e.target.value)}
                    placeholder="0.00"
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>

              {(Number(prodCostoUsd) > 0 || Number(prodPrecioVentaUsd) > 0) && (
                <p className="text-xs font-mono-tabular text-[#57534E]">
                  Costo BCV: {formatBs(usdToBs(Number(prodCostoUsd) || 0, tasaBcv))} · PVP BCV:{' '}
                  {formatBs(usdToBs(Number(prodPrecioVentaUsd) || 0, tasaBcv))}
                </p>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                >
                  <option value="">Sin vínculo directo en la Carta</option>
                  {state.menu.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} ({formatUsd(m.precioUsd)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalProductoAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1C1917]">
                  Movimiento de Stock: {ajusteItem.nombre}
                </h2>
                <p className="text-[11px] text-[#78716C]">
                  {ORIGEN_LABELS[ajusteItem.origen]} · {ajusteItem.ubicacion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAjusteItem(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAjustarStock} className="p-6 space-y-4">
              <p className="text-xs text-[#57534E] font-mono-tabular">
                Existencia actual:{' '}
                <strong className="text-[#1C1917]">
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
                        ? 'bg-[#1C1917] text-white border-[#1C1917]'
                        : 'bg-[#FAF9F6] text-[#57534E] border-[#E4E0D8]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Cantidad ({UNIDAD_LABELS[ajusteItem.unidad] ?? ajusteItem.unidad})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={ajusteCant}
                  onChange={(e) => setAjusteCant(e.target.value)}
                  className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Motivo / Referencia
                </label>
                <input
                  type="text"
                  required
                  value={ajusteRef}
                  onChange={(e) => setAjusteRef(e.target.value)}
                  placeholder="Ej: Bandeja recién horneada, conteo de vitrina, producto vencido..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAjusteItem(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E]"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1C1917]">Registrar Proveedor</h2>
              <button
                type="button"
                onClick={() => setModalProveedorAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarProveedor} className="p-6 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Razón social o nombre
                </label>
                <input
                  type="text"
                  required
                  value={provNombre}
                  onChange={(e) => setProvNombre(e.target.value)}
                  placeholder="Ej: Inversiones El Valle C.A."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    RIF / C.I.
                  </label>
                  <input
                    type="text"
                    value={provRif}
                    onChange={(e) => setProvRif(e.target.value)}
                    placeholder="J-12345678-9"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={provTelefono}
                    onChange={(e) => setProvTelefono(e.target.value)}
                    placeholder="0414-000-0000"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Persona de contacto
                  </label>
                  <input
                    type="text"
                    value={provContacto}
                    onChange={(e) => setProvContacto(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Rubro principal
                  </label>
                  <input
                    type="text"
                    value={provCat}
                    onChange={(e) => setProvCat(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalProveedorAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309]"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1C1917]">
                  Registrar Compra a Proveedor
                </h2>
                <p className="text-xs text-[#57534E]">
                  Suma existencias al inventario y genera CXP si es a crédito
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalCompraAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGuardarCompra} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Proveedor
                  </label>
                  <select
                    required
                    value={cmpProveedorId}
                    onChange={(e) => setCmpProveedorId(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  >
                    <option value="">Selecciona proveedor...</option>
                    {(erp?.proveedores ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({p.rif || 'Sin RIF'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    N° Factura / Nota
                  </label>
                  <input
                    type="text"
                    value={cmpFactura}
                    onChange={(e) => setCmpFactura(e.target.value)}
                    placeholder="Ej: 004512"
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={cmpFecha}
                    onChange={(e) => setCmpFecha(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Condición de Pago
                  </label>
                  <select
                    value={cmpCondicion}
                    onChange={(e) => setCmpCondicion(e.target.value as CondicionPagoCompra)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  >
                    <option value="contado">Contado</option>
                    <option value="credito">Crédito (genera CXP)</option>
                  </select>
                </div>
                {cmpCondicion === 'contado' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                      Método de Pago
                    </label>
                    <select
                      value={cmpMetodoContado}
                      onChange={(e) => setCmpMetodoContado(e.target.value as MetodoPagoErp)}
                      className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                    <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                      Vence el
                    </label>
                    <input
                      type="date"
                      value={cmpVencimiento}
                      onChange={(e) => setCmpVencimiento(e.target.value)}
                      className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    />
                  </div>
                )}
              </div>

              {/* Líneas de compra */}
              <div className="space-y-2 pt-2 border-t border-[#EFECE6]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1C1917]">Productos comprados</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCmpLines((prev) => [
                        ...prev,
                        {
                          itemId: inventarioParaCompras[0]?.id ?? '',
                          cantidad: '1',
                          costoUnitarioUsd: '',
                        },
                      ])
                    }
                    className="text-xs font-semibold text-[#B45309] hover:underline inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar línea</span>
                  </button>
                </div>

                {cmpLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = erp?.inventario.find((i) => i.id === val);
                        setCmpLines((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  itemId: val,
                                  costoUnitarioUsd: found
                                    ? String(found.costoUnitarioUsd)
                                    : l.costoUnitarioUsd,
                                }
                              : l
                          )
                        );
                      }}
                      className="col-span-6 text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    >
                      <option value="">Selecciona producto...</option>
                      {inventarioParaCompras.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.nombre} ({it.unidad} · {ORIGEN_LABELS[it.origen]})
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Cant."
                      value={line.cantidad}
                      onChange={(e) =>
                        setCmpLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, cantidad: e.target.value } : l))
                        )
                      }
                      className="col-span-2 font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    />

                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Costo $"
                      value={line.costoUnitarioUsd}
                      onChange={(e) =>
                        setCmpLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, costoUnitarioUsd: e.target.value } : l
                          )
                        )
                      }
                      className="col-span-3 font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                    />

                    <button
                      type="button"
                      disabled={cmpLines.length <= 1}
                      onClick={() =>
                        setCmpLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 flex justify-center text-[#DC2626] disabled:opacity-30"
                      aria-label="Quitar línea"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE6]">
                <label className="inline-flex items-center gap-2 text-xs text-[#57534E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cmpAplicaIva}
                    onChange={(e) => setCmpAplicaIva(e.target.checked)}
                    className="rounded border-[#E4E0D8]"
                  />
                  <span>Incluir IVA 16% ({formatUsd(cmpIvaUsd)})</span>
                </label>

                <div className="text-right font-mono-tabular">
                  <p className="text-sm font-bold text-[#1C1917]">
                    Total: {formatUsd(cmpTotalUsd)}
                  </p>
                  <p className="text-xs text-[#57534E]">
                    {formatBs(usdToBs(cmpTotalUsd, tasaBcv))}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  value={cmpNotas}
                  onChange={(e) => setCmpNotas(e.target.value)}
                  placeholder="Observaciones de entrega o condiciones"
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCompraAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando || cmpTotalUsd <= 0}
                  className="px-5 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1C1917]">
                Registrar Cuenta por Pagar (CXP)
              </h2>
              <button
                type="button"
                onClick={() => setModalCxpAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarCxp} className="p-6 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                  className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Nombre del acreedor / proveedor
                </label>
                <input
                  type="text"
                  required
                  value={cxpProvNombre}
                  onChange={(e) => setCxpProvNombre(e.target.value)}
                  placeholder="Ej: Arrendadora Centro, Corpoelec, Distribuidora..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Concepto
                </label>
                <input
                  type="text"
                  required
                  value={cxpConcepto}
                  onChange={(e) => setCxpConcepto(e.target.value)}
                  placeholder="Ej: Alquiler mensual local, Servicio de gas..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    N° Documento
                  </label>
                  <input
                    type="text"
                    value={cxpDoc}
                    onChange={(e) => setCxpDoc(e.target.value)}
                    placeholder="Recibo / Fac."
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Emisión
                  </label>
                  <input
                    type="date"
                    value={cxpEmision}
                    onChange={(e) => setCxpEmision(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Vencimiento
                  </label>
                  <input
                    type="date"
                    value={cxpVenc}
                    onChange={(e) => setCxpVenc(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                  className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
                {Number(cxpMontoUsd) > 0 && (
                  <p className="text-[11px] font-mono-tabular text-[#57534E] mt-1">
                    Equivalente BCV: {formatBs(usdToBs(Number(cxpMontoUsd), tasaBcv))}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCxpAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309]"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1C1917]">
                Registrar Cuenta por Cobrar (CXC)
              </h2>
              <button
                type="button"
                onClick={() => setModalCxcAbierto(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarCxc} className="p-6 space-y-3.5">
              {pedidosParaVincularCxc.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Nombre del cliente / empresa
                </label>
                <input
                  type="text"
                  required
                  value={cxcCliente}
                  onChange={(e) => setCxcCliente(e.target.value)}
                  placeholder="Ej: Consultora Andina C.A. o Juan Rodríguez"
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    C.I. / RIF
                  </label>
                  <input
                    type="text"
                    value={cxcDoc}
                    onChange={(e) => setCxcDoc(e.target.value)}
                    placeholder="V-12345678 / J-..."
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={cxcTel}
                    onChange={(e) => setCxcTel(e.target.value)}
                    placeholder="0414-000-0000"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Concepto por cobrar
                </label>
                <input
                  type="text"
                  required
                  value={cxcConcepto}
                  onChange={(e) => setCxcConcepto(e.target.value)}
                  placeholder="Ej: Catering / Almuerzos a crédito semanal"
                  className="w-full text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                    className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Emisión
                  </label>
                  <input
                    type="date"
                    value={cxcEmision}
                    onChange={(e) => setCxcEmision(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Vencimiento
                  </label>
                  <input
                    type="date"
                    value={cxcVenc}
                    onChange={(e) => setCxcVenc(e.target.value)}
                    className="w-full font-mono-tabular text-xs px-2 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                  />
                </div>
              </div>

              {Number(cxcMontoUsd) > 0 && (
                <p className="text-[11px] font-mono-tabular text-[#57534E]">
                  Equivalente BCV: {formatBs(usdToBs(Number(cxcMontoUsd), tasaBcv))}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCxcAbierto(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[#E4E0D8]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-5 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E]"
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
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1C1917]">
                  {abonoTarget.kind === 'cxp'
                    ? `Pago / Abono ${abonoTarget.cuenta.codigo}`
                    : `Cobro / Abono ${abonoTarget.cuenta.codigo}`}
                </h2>
                <p className="text-xs text-[#57534E]">
                  {abonoTarget.kind === 'cxp'
                    ? abonoTarget.cuenta.proveedorNombre
                    : abonoTarget.cuenta.clienteNombre}{' '}
                  · {abonoTarget.cuenta.concepto}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAbonoTarget(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-3 gap-3 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl p-3 font-mono-tabular">
                <div>
                  <p className="text-[11px] text-[#57534E]">Total</p>
                  <p className="text-sm font-bold text-[#1C1917]">
                    {formatUsd(abonoTarget.cuenta.montoTotalUsd)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#57534E]">
                    {abonoTarget.kind === 'cxp' ? 'Pagado' : 'Cobrado'}
                  </p>
                  <p className="text-sm font-bold text-[#16A34A]">
                    {formatUsd(
                      abonoTarget.kind === 'cxp'
                        ? abonoTarget.cuenta.montoPagadoUsd
                        : abonoTarget.cuenta.montoCobradoUsd
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#57534E]">Saldo</p>
                  <p className="text-sm font-bold text-[#B45309]">
                    {formatUsd(abonoTarget.cuenta.saldoPendienteUsd)}
                  </p>
                </div>
              </div>

              {abonoTarget.cuenta.estado !== 'pagada' && (
                <form onSubmit={handleGuardarAbono} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                        className="w-full font-mono-tabular text-sm px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                        Método
                      </label>
                      <select
                        value={abonoMetodo}
                        onChange={(e) => setAbonoMetodo(e.target.value as MetodoPagoErp)}
                        className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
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
                    <p className="text-xs font-mono-tabular text-[#57534E]">
                      Equivalente BCV: {formatBs(usdToBs(Number(abonoMonto), tasaBcv))}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                        Referencia (opcional)
                      </label>
                      <input
                        type="text"
                        value={abonoRef}
                        onChange={(e) => setAbonoRef(e.target.value)}
                        placeholder="Ej: 492018"
                        className="w-full font-mono-tabular text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                        Nota (opcional)
                      </label>
                      <input
                        type="text"
                        value={abonoNota}
                        onChange={(e) => setAbonoNota(e.target.value)}
                        placeholder="Observación"
                        className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={enviando}
                    className="w-full min-h-[42px] bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] disabled:opacity-50"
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
              <div className="space-y-2 pt-2 border-t border-[#EFECE6]">
                <h3 className="text-xs font-bold text-[#57534E]">
                  Historial ({abonoTarget.cuenta.abonos.length})
                </h3>
                {abonoTarget.cuenta.abonos.length === 0 ? (
                  <p className="text-xs text-[#78716C]">Sin abonos registrados todavía.</p>
                ) : (
                  <div className="space-y-2">
                    {abonoTarget.cuenta.abonos.map((ab) => (
                      <div
                        key={ab.id}
                        className="flex items-center justify-between gap-3 text-xs py-2 border-b border-[#F3F1EC] last:border-0"
                      >
                        <div>
                          <p className="font-semibold text-[#1C1917]">
                            {METODO_ERP_LABELS[ab.metodo]}
                            {ab.referencia ? ` · Ref. ${ab.referencia}` : ''}
                          </p>
                          <p className="text-[11px] text-[#78716C]">
                            {ab.fechaISO} · {ab.creadoPor}
                            {ab.nota ? ` · ${ab.nota}` : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <p className="font-bold text-[#16A34A]">{formatUsd(ab.montoUsd)}</p>
                          <p className="text-[11px] text-[#78716C]">{formatBs(ab.montoBs)}</p>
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
    </div>
  );
}
