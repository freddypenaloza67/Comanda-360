import { createInitialState } from '../data/seedData.ts';
import type {
  AreaDespacho,
  CategoriaMenu,
  CierreDia,
  MenuItem,
  Mesa,
  MetodoPago,
  NotificacionLive,
  Pedido,
  PedidoItem,
  RestaurantState,
} from '../types/restaurant.ts';
import {
  AREA_DESPACHO_LABELS,
  calcularDesgloseIvaDual,
  formatFechaCorta,
  formatTasaBcv,
  getFechaHoyISO,
  getNombreMesa,
  getValorUsdSeguro,
  resolveAreaDespacho,
  usdToBs,
} from '../utils/formatters.ts';

export type RestaurantAction =
  | { type: 'CREAR_PEDIDO'; mesaNumero: number; items: PedidoItem[]; pedidoId?: string }
  | { type: 'APROBAR_PEDIDO'; pedidoId: string }
  | { type: 'RECHAZAR_PEDIDO'; pedidoId: string; motivo: string }
  | { type: 'INICIAR_PREPARACION'; pedidoId: string }
  | { type: 'MARCAR_LISTO'; pedidoId: string }
  | { type: 'SELECCIONAR_METODO_PAGO'; pedidoId: string; metodo: MetodoPago }
  | { type: 'NOTIFICAR_PAGO_MOVIL'; pedidoId: string; referencia?: string }
  | { type: 'CONFIRMAR_PAGO'; pedidoId: string; metodoFinal?: MetodoPago }
  | { type: 'TOGGLE_AGOTADO'; menuItemId: string }
  | { type: 'CAMBIAR_AREA_DESPACHO'; menuItemId: string; areaDespacho: AreaDespacho }
  | {
      type: 'ACTUALIZAR_TASA_BCV';
      tasaBsPorUsd: number;
      origen: 'bcv_auto' | 'manual';
      fechaISO?: string;
      fuenteDetalle?: string;
    }
  | { type: 'CERRAR_DIA' }
  | { type: 'INICIAR_NUEVA_JORNADA' }
  | { type: 'AGREGAR_MESA'; datos?: { nombre?: string; zona?: string; capacidad?: number } }
  | {
      type: 'ACTUALIZAR_MESA';
      numero: number;
      cambios: { nombre?: string; zona?: string; capacidad?: number };
    }
  | { type: 'ELIMINAR_MESA'; numero: number }
  | { type: 'RESTAR_ULTIMA_MESA' }
  | {
      type: 'AGREGAR_PRODUCTO';
      producto: {
        id?: string;
        nombre: string;
        categoria: CategoriaMenu;
        areaDespacho: AreaDespacho;
        descripcion?: string;
        precioUsd: number;
        tiempoPrepMin?: number;
        imagenUrl?: string;
        ilustracionKey?: MenuItem['ilustracionKey'];
        agotado?: boolean;
      };
    }
  | {
      type: 'ACTUALIZAR_PRODUCTO';
      menuItemId: string;
      cambios: {
        nombre?: string;
        categoria?: CategoriaMenu;
        areaDespacho?: AreaDespacho;
        descripcion?: string;
        precioUsd?: number;
        tiempoPrepMin?: number;
        imagenUrl?: string;
        ilustracionKey?: MenuItem['ilustracionKey'];
        agotado?: boolean;
      };
    }
  | { type: 'ELIMINAR_PRODUCTO'; menuItemId: string }
  | { type: 'REINICIAR_CERO'; incluirCartaYMesas?: boolean }
  | { type: 'RESTABLECER_DEMO' };

export type ActionResult =
  | {
      ok: true;
      state: RestaurantState;
      pedido?: Pedido;
      cierre?: CierreDia;
      mesa?: Mesa;
      menuItem?: MenuItem;
    }
  | { ok: false; error: string; state: RestaurantState };

function makeNotificacion(
  tipo: NotificacionLive['tipo'],
  mensaje: string,
  mesaNumero?: number
): NotificacionLive {
  return {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo,
    mensaje,
    mesaNumero,
    creadoEn: Date.now(),
  };
}

export function applyRestaurantAction(
  current: RestaurantState,
  action: RestaurantAction
): ActionResult {
  switch (action.type) {
    case 'CREAR_PEDIDO': {
      const { mesaNumero, items, pedidoId } = action;
      if (current.jornadaCerrada) {
        return {
          ok: false,
          error: 'La jornada de hoy ya fue cerrada por caja. No se reciben más pedidos.',
          state: current,
        };
      }

      const mesa = current.mesas.find((m) => m.numero === mesaNumero);
      if (!mesa) {
        return { ok: false, error: `La mesa ${mesaNumero} no existe.`, state: current };
      }

      if (mesa.pedidoActivoId) {
        const activo = current.pedidos.find((p) => p.id === mesa.pedidoActivoId);
        if (activo && activo.estado !== 'pagado' && activo.estado !== 'rechazado') {
          return {
            ok: false,
            error: `${getNombreMesa(mesa)} ya tiene un pedido abierto (${activo.codigo}).`,
            state: current,
          };
        }
      }

      if (!items || items.length === 0) {
        return {
          ok: false,
          error: 'Agrega al menos un plato antes de confirmar tu pedido.',
          state: current,
        };
      }

      for (const item of items) {
        const menuDish = current.menu.find((m) => m.id === item.menuItemId);
        if (!menuDish || menuDish.agotado) {
          return {
            ok: false,
            error: `"${item.nombre}" se agotó en cocina. Retíralo para continuar.`,
            state: current,
          };
        }
      }

      const tasa = current.cotizacionBcv?.tasaBsPorUsd || 1;
      const itemsConArea: PedidoItem[] = items.map((item) => {
        const menuDish = current.menu.find((m) => m.id === item.menuItemId);
        const unitUsd =
          typeof item.precioUnitarioUsd === 'number' && Number.isFinite(item.precioUnitarioUsd)
            ? item.precioUnitarioUsd
            : menuDish?.precioUsd ?? Math.round((item.precioUnitarioBs / tasa) * 100) / 100;
        const unitBs = usdToBs(unitUsd, tasa);
        return {
          ...item,
          areaDespacho: item.areaDespacho ?? menuDish?.areaDespacho ?? 'cocina',
          precioUnitarioUsd: unitUsd,
          precioUnitarioBs: unitBs,
        };
      });

      const totalBrutoUsd = itemsConArea.reduce(
        (sum, it) => sum + (it.precioUnitarioUsd ?? 0) * it.cantidad,
        0
      );
      const desglose = calcularDesgloseIvaDual(totalBrutoUsd, tasa);
      const consecutivo = 101 + current.pedidos.length;
      const nuevoPedido: Pedido = {
        id: pedidoId || `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        codigo: `C360-${consecutivo}`,
        mesaNumero,
        items: itemsConArea,
        ...desglose,
        tasaBcvAplicada: tasa,
        estado: 'en_revision',
        estadoPago: 'pendiente',
        creadoEn: Date.now(),
      };

      const next: RestaurantState = {
        ...current,
        pedidos: [nuevoPedido, ...current.pedidos],
        mesas: current.mesas.map((m) =>
          m.numero === mesaNumero
            ? { ...m, estado: 'ocupada', pedidoActivoId: nuevoPedido.id }
            : m
        ),
        ultimaNotificacion: makeNotificacion(
          'nuevo_pedido',
          `Nuevo pedido de ${getNombreMesa(mesa)} (${nuevoPedido.codigo}) en revisión`,
          mesaNumero
        ),
      };

      return { ok: true, state: next, pedido: nuevoPedido };
    }

    case 'APROBAR_PEDIDO': {
      if (current.jornadaCerrada) return { ok: true, state: current };
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado !== 'en_revision') return { ok: true, state: current };

      const ahora = Date.now();
      const requiereCocina = target.items.some(
        (it) => resolveAreaDespacho(it, current.menu) === 'cocina'
      );
      const mesaNombre = getNombreMesa(target.mesaNumero, current.mesas);

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? requiereCocina
              ? { ...p, estado: 'aprobado', aprobadoEn: ahora }
              : { ...p, estado: 'listo', aprobadoEn: ahora, listoEn: ahora }
            : p
        ),
        ultimaNotificacion: makeNotificacion(
          requiereCocina ? 'pedido_aprobado' : 'pedido_listo',
          requiereCocina
            ? `${mesaNombre} (${target.codigo}) enviada a cocina`
            : `${mesaNombre} (${target.codigo}) aprobada para despacho directo (Mostrador / Nevera)`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'RECHAZAR_PEDIDO': {
      const cleanMotivo = action.motivo.trim() || 'Plato o disponibilidad no confirmada en caja';
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado !== 'en_revision') return { ok: true, state: current };

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? {
                ...p,
                estado: 'rechazado',
                motivoRechazo: cleanMotivo,
                rechazadoEn: Date.now(),
              }
            : p
        ),
        mesas: current.mesas.map((m) =>
          m.numero === target.mesaNumero && m.pedidoActivoId === action.pedidoId
            ? { ...m, estado: 'libre', pedidoActivoId: null }
            : m
        ),
        ultimaNotificacion: makeNotificacion(
          'pedido_rechazado',
          `Pedido ${target.codigo} (${getNombreMesa(target.mesaNumero, current.mesas)}) rechazado: ${cleanMotivo}`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'INICIAR_PREPARACION': {
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado !== 'aprobado') return { ok: true, state: current };

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? { ...p, estado: 'en_preparacion', enPreparacionEn: Date.now() }
            : p
        ),
      };
      return { ok: true, state: next };
    }

    case 'MARCAR_LISTO': {
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || (target.estado !== 'en_preparacion' && target.estado !== 'aprobado')) {
        return { ok: true, state: current };
      }

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? {
                ...p,
                estado: 'listo',
                enPreparacionEn: p.enPreparacionEn ?? Date.now(),
                listoEn: Date.now(),
              }
            : p
        ),
        ultimaNotificacion: makeNotificacion(
          'pedido_listo',
          `${getNombreMesa(target.mesaNumero, current.mesas)} (${target.codigo}) está lista para entregar`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'SELECCIONAR_METODO_PAGO': {
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado === 'pagado' || target.estado === 'rechazado') {
        return { ok: true, state: current };
      }

      const metodoLabel =
        action.metodo === 'pago_movil'
          ? 'Pago Móvil'
          : action.metodo === 'tarjeta'
            ? 'Tarjeta (Punto de Venta)'
            : action.metodo === 'biopago'
              ? 'Biopago'
              : 'Efectivo';

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? {
                ...p,
                metodoPago: action.metodo,
                pagoMovilNotificado: action.metodo === 'pago_movil' ? p.pagoMovilNotificado : false,
              }
            : p
        ),
        ultimaNotificacion: makeNotificacion(
          'pago_registrado',
          `${getNombreMesa(target.mesaNumero, current.mesas)} eligió pagar con ${metodoLabel}`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'NOTIFICAR_PAGO_MOVIL': {
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado === 'pagado' || target.estado === 'rechazado') {
        return { ok: true, state: current };
      }

      const cleanRef = action.referencia?.trim();
      const mesaNombre = getNombreMesa(target.mesaNumero, current.mesas);
      const refTexto = cleanRef ? ` (Ref. ${cleanRef})` : '';

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? {
                ...p,
                metodoPago: 'pago_movil',
                pagoMovilNotificado: true,
                pagoMovilReferencia: cleanRef || undefined,
                pagoMovilNotificadoEn: Date.now(),
              }
            : p
        ),
        ultimaNotificacion: makeNotificacion(
          'pago_registrado',
          `${mesaNombre} notificó Pago Móvil realizado${refTexto}`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'CONFIRMAR_PAGO': {
      if (current.jornadaCerrada) return { ok: true, state: current };
      const target = current.pedidos.find((p) => p.id === action.pedidoId);
      if (!target || target.estado === 'pagado' || target.estado === 'rechazado') {
        return { ok: true, state: current };
      }

      const metodo = action.metodoFinal ?? target.metodoPago ?? 'pago_movil';

      const next: RestaurantState = {
        ...current,
        pedidos: current.pedidos.map((p) =>
          p.id === action.pedidoId
            ? {
                ...p,
                estado: 'pagado',
                metodoPago: metodo,
                estadoPago: 'confirmado',
                pagadoEn: Date.now(),
              }
            : p
        ),
        mesas: current.mesas.map((m) =>
          m.numero === target.mesaNumero
            ? { ...m, estado: 'libre', pedidoActivoId: null }
            : m
        ),
        ultimaNotificacion: makeNotificacion(
          'pago_registrado',
          `Cobro confirmado en ${getNombreMesa(target.mesaNumero, current.mesas)} (${target.codigo}). Mesa libre.`,
          target.mesaNumero
        ),
      };
      return { ok: true, state: next };
    }

    case 'TOGGLE_AGOTADO': {
      const next: RestaurantState = {
        ...current,
        menu: current.menu.map((item) =>
          item.id === action.menuItemId ? { ...item, agotado: !item.agotado } : item
        ),
      };
      return { ok: true, state: next };
    }

    case 'CAMBIAR_AREA_DESPACHO': {
      const target = current.menu.find((item) => item.id === action.menuItemId);
      if (!target) return { ok: true, state: current };
      const next: RestaurantState = {
        ...current,
        menu: current.menu.map((item) =>
          item.id === action.menuItemId
            ? { ...item, areaDespacho: action.areaDespacho }
            : item
        ),
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          `"${target.nombre}" categorizado en ${AREA_DESPACHO_LABELS[action.areaDespacho]}`
        ),
      };
      return { ok: true, state: next };
    }

    case 'ACTUALIZAR_TASA_BCV': {
      const tasa = Math.round(action.tasaBsPorUsd * 10000) / 10000;
      if (!Number.isFinite(tasa) || tasa <= 0) {
        return {
          ok: false,
          error: 'La tasa BCV debe ser un número mayor que 0.',
          state: current,
        };
      }

      const fecha = action.fechaISO || getFechaHoyISO(0);
      const fuenteDetalle =
        action.fuenteDetalle ||
        (action.origen === 'bcv_auto' ? 'BCV Oficial automático' : 'Ajuste manual en Caja');

      const next: RestaurantState = {
        ...current,
        cotizacionBcv: {
          tasaBsPorUsd: tasa,
          fechaISO: fecha,
          actualizadoEn: Date.now(),
          origen: action.origen,
          fuenteDetalle,
        },
        menu: current.menu.map((item) => ({
          ...item,
          precioBs: usdToBs(item.precioUsd, tasa),
        })),
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          `Tasa BCV ${action.origen === 'bcv_auto' ? 'actualizada' : 'ajustada'} a ${formatTasaBcv(tasa)} por USD`
        ),
      };
      return { ok: true, state: next };
    }

    case 'CERRAR_DIA': {
      if (current.jornadaCerrada) {
        return { ok: false, error: 'La jornada actual ya se encuentra cerrada.', state: current };
      }

      const activosSinPagar = current.pedidos.filter(
        (p) => p.estado !== 'pagado' && p.estado !== 'rechazado'
      );
      if (activosSinPagar.length > 0) {
        return {
          ok: false,
          error: `Aún hay ${activosSinPagar.length} pedido(s) abierto(s). Cobra o rechaza los pedidos pendientes antes de cerrar el día.`,
          state: current,
        };
      }

      const tasaCierre = current.cotizacionBcv?.tasaBsPorUsd || 1;
      const pagadosHoy = current.pedidos.filter((p) => p.estado === 'pagado');
      const totalVentasBs = pagadosHoy.reduce((sum, p) => sum + p.totalBs, 0);
      const totalVentasUsd = pagadosHoy.reduce(
        (sum, p) => sum + getValorUsdSeguro(p.totalUsd, p.totalBs, p.tasaBcvAplicada ?? tasaCierre),
        0
      );
      const cantidadPedidos = pagadosHoy.length;
      const ticketPromedioBs = cantidadPedidos > 0 ? totalVentasBs / cantidadPedidos : 0;
      const ticketPromedioUsd = cantidadPedidos > 0 ? totalVentasUsd / cantidadPedidos : 0;

      const desgloseMetodos: Record<MetodoPago, number> = {
        pago_movil: 0,
        tarjeta: 0,
        biopago: 0,
        efectivo: 0,
      };
      const desgloseMetodosUsd: Record<MetodoPago, number> = {
        pago_movil: 0,
        tarjeta: 0,
        biopago: 0,
        efectivo: 0,
      };

      const platosMap = new Map<
        string,
        { menuItemId: string; nombre: string; cantidad: number; totalUsd: number; totalBs: number }
      >();
      const mesasAtendidas: Record<number, number> = {};

      for (const p of pagadosHoy) {
        const m = p.metodoPago ?? 'pago_movil';
        const tasaP = p.tasaBcvAplicada ?? tasaCierre;
        const pUsd = getValorUsdSeguro(p.totalUsd, p.totalBs, tasaP);
        desgloseMetodos[m] += p.totalBs;
        desgloseMetodosUsd[m] += pUsd;
        mesasAtendidas[p.mesaNumero] = (mesasAtendidas[p.mesaNumero] ?? 0) + 1;

        for (const item of p.items) {
          const existing = platosMap.get(item.menuItemId);
          const subtotalBs = item.precioUnitarioBs * item.cantidad;
          const subtotalUsd =
            getValorUsdSeguro(item.precioUnitarioUsd, item.precioUnitarioBs, tasaP) * item.cantidad;
          if (existing) {
            existing.cantidad += item.cantidad;
            existing.totalBs += subtotalBs;
            existing.totalUsd += subtotalUsd;
          } else {
            platosMap.set(item.menuItemId, {
              menuItemId: item.menuItemId,
              nombre: item.nombre,
              cantidad: item.cantidad,
              totalUsd: subtotalUsd,
              totalBs: subtotalBs,
            });
          }
        }
      }

      const nuevoCierre: CierreDia = {
        id: `cierre-${current.fechaJornadaISO}-${Date.now()}`,
        fechaISO: current.fechaJornadaISO,
        fechaEtiqueta: formatFechaCorta(current.fechaJornadaISO),
        totalVentasUsd: Math.round(totalVentasUsd * 100) / 100,
        totalVentasBs: Math.round(totalVentasBs * 100) / 100,
        cantidadPedidos,
        ticketPromedioUsd: Math.round(ticketPromedioUsd * 100) / 100,
        ticketPromedioBs: Math.round(ticketPromedioBs * 100) / 100,
        tasaBcvCierre: tasaCierre,
        desgloseMetodos,
        desgloseMetodosUsd,
        platosVendidos: Array.from(platosMap.values()).sort((a, b) => b.cantidad - a.cantidad),
        mesasAtendidas,
        cerradoEn: Date.now(),
      };

      const next: RestaurantState = {
        ...current,
        jornadaCerrada: true,
        cierres: [...current.cierres, nuevoCierre],
        ultimaNotificacion: makeNotificacion(
          'dia_cerrado',
          `Cierre del día (${nuevoCierre.fechaEtiqueta}) guardado y jornada bloqueada.`
        ),
      };

      return { ok: true, state: next, cierre: nuevoCierre };
    }

    case 'INICIAR_NUEVA_JORNADA': {
      const next: RestaurantState = {
        ...current,
        fechaJornadaISO: getFechaHoyISO(0),
        jornadaCerrada: false,
        pedidos: [],
        mesas: current.mesas.map((m) => ({
          ...m,
          estado: 'libre',
          pedidoActivoId: null,
        })),
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          'Nueva jornada abierta. Todas las mesas están listas.'
        ),
      };
      return { ok: true, state: next };
    }

    case 'AGREGAR_MESA': {
      const maxNum = current.mesas.reduce((max, m) => Math.max(max, m.numero), 0);
      const nuevoNumero = maxNum + 1;
      const nuevaMesa: Mesa = {
        numero: nuevoNumero,
        nombre: action.datos?.nombre?.trim() || `Mesa ${nuevoNumero}`,
        zona: action.datos?.zona?.trim() || 'Salón Principal',
        capacidad: Math.max(1, Math.min(20, action.datos?.capacidad ?? 4)),
        estado: 'libre',
        pedidoActivoId: null,
      };
      const next: RestaurantState = {
        ...current,
        mesas: [...current.mesas, nuevaMesa],
      };
      return { ok: true, state: next, mesa: nuevaMesa };
    }

    case 'ACTUALIZAR_MESA': {
      const existe = current.mesas.find((m) => m.numero === action.numero);
      if (!existe) {
        return { ok: false, error: `No se encontró la mesa #${action.numero}.`, state: current };
      }

      const next: RestaurantState = {
        ...current,
        mesas: current.mesas.map((m) =>
          m.numero === action.numero
            ? {
                ...m,
                nombre:
                  action.cambios.nombre !== undefined
                    ? action.cambios.nombre.trim() || `Mesa ${action.numero}`
                    : m.nombre,
                zona:
                  action.cambios.zona !== undefined
                    ? action.cambios.zona.trim() || 'Salón Principal'
                    : m.zona,
                capacidad:
                  action.cambios.capacidad !== undefined
                    ? Math.max(1, Math.min(20, Math.round(action.cambios.capacidad) || 4))
                    : m.capacidad,
              }
            : m
        ),
      };
      return { ok: true, state: next };
    }

    case 'ELIMINAR_MESA': {
      if (current.mesas.length <= 1) {
        return {
          ok: false,
          error: 'Debe quedar al menos una mesa activa en el salón.',
          state: current,
        };
      }
      const target = current.mesas.find((m) => m.numero === action.numero);
      if (!target) {
        return { ok: false, error: 'La mesa seleccionada no existe.', state: current };
      }
      const pedidoActivo = target.pedidoActivoId
        ? current.pedidos.find((p) => p.id === target.pedidoActivoId)
        : null;
      if (
        target.estado === 'ocupada' ||
        (pedidoActivo && pedidoActivo.estado !== 'pagado' && pedidoActivo.estado !== 'rechazado')
      ) {
        return {
          ok: false,
          error: `${getNombreMesa(target)} está ocupada con un pedido activo. Cóbralo o recházalo antes de eliminarla.`,
          state: current,
        };
      }

      const next: RestaurantState = {
        ...current,
        mesas: current.mesas.filter((m) => m.numero !== action.numero),
      };
      return { ok: true, state: next };
    }

    case 'RESTAR_ULTIMA_MESA': {
      if (current.mesas.length <= 1) {
        return {
          ok: false,
          error: 'Debe quedar al menos una mesa activa en el salón.',
          state: current,
        };
      }
      const ultima = current.mesas[current.mesas.length - 1];
      return applyRestaurantAction(current, { type: 'ELIMINAR_MESA', numero: ultima.numero });
    }

    case 'AGREGAR_PRODUCTO': {
      const nombre = action.producto.nombre?.trim() ?? '';
      if (!nombre) {
        return {
          ok: false,
          error: 'El nombre del producto es obligatorio.',
          state: current,
        };
      }
      const precioUsd = Math.round(Number(action.producto.precioUsd) * 100) / 100;
      if (!Number.isFinite(precioUsd) || precioUsd <= 0) {
        return {
          ok: false,
          error: 'El precio en USD debe ser mayor que 0.',
          state: current,
        };
      }
      const tasa = current.cotizacionBcv?.tasaBsPorUsd || 1;
      const tiempoRaw = Number(action.producto.tiempoPrepMin);
      const tiempoPrepMin = Number.isFinite(tiempoRaw) ? Math.max(0, Math.min(180, Math.round(tiempoRaw))) : 0;
      const imagenUrl = action.producto.imagenUrl?.trim() || undefined;

      const nuevoItem: MenuItem = {
        id:
          action.producto.id?.trim() ||
          `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nombre,
        categoria: action.producto.categoria,
        areaDespacho: action.producto.areaDespacho,
        descripcion: action.producto.descripcion?.trim() || 'Preparación del día en Comanda 360.',
        precioUsd,
        precioBs: usdToBs(precioUsd, tasa),
        imagenUrl,
        ilustracionKey: action.producto.ilustracionKey,
        tiempoPrepMin,
        agotado: Boolean(action.producto.agotado),
      };

      const next: RestaurantState = {
        ...current,
        menu: [...current.menu, nuevoItem],
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          `Producto "${nuevoItem.nombre}" agregado a la carta.`
        ),
      };
      return { ok: true, state: next, menuItem: nuevoItem };
    }

    case 'ACTUALIZAR_PRODUCTO': {
      const existente = current.menu.find((m) => m.id === action.menuItemId);
      if (!existente) {
        return { ok: false, error: 'No se encontró el producto seleccionado.', state: current };
      }

      const nextNombre =
        action.cambios.nombre !== undefined ? action.cambios.nombre.trim() : existente.nombre;
      if (!nextNombre) {
        return {
          ok: false,
          error: 'El nombre del producto no puede quedar vacío.',
          state: current,
        };
      }

      const nextPrecioUsd =
        action.cambios.precioUsd !== undefined
          ? Math.round(Number(action.cambios.precioUsd) * 100) / 100
          : existente.precioUsd;
      if (!Number.isFinite(nextPrecioUsd) || nextPrecioUsd <= 0) {
        return {
          ok: false,
          error: 'El precio en USD debe ser mayor que 0.',
          state: current,
        };
      }

      const tasa = current.cotizacionBcv?.tasaBsPorUsd || 1;
      const nextTiempo =
        action.cambios.tiempoPrepMin !== undefined
          ? Math.max(0, Math.min(180, Math.round(Number(action.cambios.tiempoPrepMin) || 0)))
          : existente.tiempoPrepMin;
      const nextImagenUrl =
        action.cambios.imagenUrl !== undefined
          ? action.cambios.imagenUrl.trim() || undefined
          : existente.imagenUrl;

      let actualizado: MenuItem | undefined;
      const nextMenu = current.menu.map((item) => {
        if (item.id !== action.menuItemId) return item;
        actualizado = {
          ...item,
          nombre: nextNombre,
          categoria: action.cambios.categoria ?? item.categoria,
          areaDespacho: action.cambios.areaDespacho ?? item.areaDespacho,
          descripcion:
            action.cambios.descripcion !== undefined
              ? action.cambios.descripcion.trim()
              : item.descripcion,
          precioUsd: nextPrecioUsd,
          precioBs: usdToBs(nextPrecioUsd, tasa),
          tiempoPrepMin: nextTiempo,
          imagenUrl: nextImagenUrl,
          ilustracionKey:
            action.cambios.ilustracionKey !== undefined
              ? action.cambios.ilustracionKey
              : item.ilustracionKey,
          agotado:
            action.cambios.agotado !== undefined ? action.cambios.agotado : item.agotado,
        };
        return actualizado;
      });

      const next: RestaurantState = {
        ...current,
        menu: nextMenu,
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          `Producto "${nextNombre}" actualizado en la carta.`
        ),
      };
      return { ok: true, state: next, menuItem: actualizado };
    }

    case 'ELIMINAR_PRODUCTO': {
      if (current.menu.length <= 1) {
        return {
          ok: false,
          error: 'Debe quedar al menos un producto activo en la carta.',
          state: current,
        };
      }
      const target = current.menu.find((m) => m.id === action.menuItemId);
      if (!target) {
        return { ok: false, error: 'El producto seleccionado no existe.', state: current };
      }

      const next: RestaurantState = {
        ...current,
        menu: current.menu.filter((m) => m.id !== action.menuItemId),
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          `Producto "${target.nombre}" eliminado de la carta.`
        ),
      };
      return { ok: true, state: next };
    }

    case 'REINICIAR_CERO': {
      const base = action.incluirCartaYMesas ? createInitialState() : current;
      const next: RestaurantState = {
        ...base,
        fechaJornadaISO: getFechaHoyISO(0),
        jornadaCerrada: false,
        cotizacionBcv: current.cotizacionBcv ?? base.cotizacionBcv,
        pedidos: [],
        cierres: [],
        mesas: base.mesas.map((m) => ({
          ...m,
          estado: 'libre',
          pedidoActivoId: null,
        })),
        ultimaNotificacion: makeNotificacion(
          'pedido_aprobado',
          'Sistema reiniciado desde cero. Jornada lista para operar.'
        ),
      };
      return { ok: true, state: next };
    }

    case 'RESTABLECER_DEMO': {
      return { ok: true, state: createInitialState() };
    }

    default:
      return { ok: true, state: current };
  }
}
