import { useCallback, useEffect, useState } from 'react';
import { createInitialState } from '../data/seedData';
import {
  CierreDia,
  MetodoPago,
  NotificacionLive,
  Pedido,
  PedidoItem,
  RestaurantState,
  SyncMessage,
} from '../types/restaurant';
import { calcularDesgloseIva, formatFechaCorta, getFechaHoyISO } from '../utils/formatters';

const STORAGE_KEY = 'comanda360_estado_v1';
const CHANNEL_NAME = 'comanda360_sync_channel';

function readStoredState(): RestaurantState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as RestaurantState;
    if (!parsed || !Array.isArray(parsed.menu) || !Array.isArray(parsed.mesas)) {
      const initial = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

let sharedChannel: BroadcastChannel | null = null;
function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    sharedChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return sharedChannel;
}

const localListeners = new Set<(state: RestaurantState) => void>();

function persistAndBroadcast(nextState: RestaurantState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota issues safely
  }

  localListeners.forEach((listener) => listener(nextState));

  const channel = getBroadcastChannel();
  if (channel) {
    const message: SyncMessage = {
      type: 'STATE_UPDATED',
      updatedAt: Date.now(),
      state: nextState,
    };
    channel.postMessage(message);
  }
}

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

export function useRestaurantStore() {
  const [state, setState] = useState<RestaurantState>(() => readStoredState());

  useEffect(() => {
    const handleLocalUpdate = (next: RestaurantState) => {
      setState(next);
    };
    localListeners.add(handleLocalUpdate);

    const channel = getBroadcastChannel();
    const handleChannelMessage = (event: MessageEvent<SyncMessage>) => {
      if (event.data?.type === 'STATE_UPDATED' && event.data.state) {
        setState(event.data.state);
      }
    };
    channel?.addEventListener('message', handleChannelMessage);

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as RestaurantState;
          setState(parsed);
        } catch {
          // ignore malformed JSON
        }
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      localListeners.delete(handleLocalUpdate);
      channel?.removeEventListener('message', handleChannelMessage);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const updateState = useCallback((updater: (prev: RestaurantState) => RestaurantState) => {
    const current = readStoredState();
    const next = updater(current);
    persistAndBroadcast(next);
  }, []);

  const crearPedido = useCallback(
    (
      mesaNumero: number,
      items: PedidoItem[]
    ): { ok: true; pedido: Pedido } | { ok: false; error: string } => {
      const current = readStoredState();

      if (current.jornadaCerrada) {
        return { ok: false, error: 'La jornada de hoy ya fue cerrada por caja. No se reciben más pedidos.' };
      }

      const mesa = current.mesas.find((m) => m.numero === mesaNumero);
      if (!mesa) {
        return { ok: false, error: `La mesa ${mesaNumero} no existe.` };
      }

      if (mesa.pedidoActivoId) {
        const activo = current.pedidos.find((p) => p.id === mesa.pedidoActivoId);
        if (activo && activo.estado !== 'pagado' && activo.estado !== 'rechazado') {
          return {
            ok: false,
            error: `La Mesa ${mesaNumero} ya tiene un pedido abierto (${activo.codigo}).`,
          };
        }
      }

      if (items.length === 0) {
        return { ok: false, error: 'Agrega al menos un plato antes de confirmar tu pedido.' };
      }

      for (const item of items) {
        const menuDish = current.menu.find((m) => m.id === item.menuItemId);
        if (!menuDish || menuDish.agotado) {
          return {
            ok: false,
            error: `"${item.nombre}" se agotó en cocina. Retíralo para continuar.`,
          };
        }
      }

      const totalBruto = items.reduce((sum, it) => sum + it.precioUnitarioBs * it.cantidad, 0);
      const desglose = calcularDesgloseIva(totalBruto);
      const consecutivo = 101 + current.pedidos.length;
      const nuevoPedido: Pedido = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        codigo: `C360-${consecutivo}`,
        mesaNumero,
        items,
        ...desglose,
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
          `Nuevo pedido de Mesa ${mesaNumero} (${nuevoPedido.codigo}) en revisión`,
          mesaNumero
        ),
      };

      persistAndBroadcast(next);
      return { ok: true, pedido: nuevoPedido };
    },
    []
  );

  const aprobarPedido = useCallback(
    (pedidoId: string) => {
      updateState((current) => {
        if (current.jornadaCerrada) return current;
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || target.estado !== 'en_revision') return current;

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId
              ? { ...p, estado: 'aprobado', aprobadoEn: Date.now() }
              : p
          ),
          ultimaNotificacion: makeNotificacion(
            'pedido_aprobado',
            `Mesa ${target.mesaNumero} (${target.codigo}) enviada a cocina`,
            target.mesaNumero
          ),
        };
      });
    },
    [updateState]
  );

  const rechazarPedido = useCallback(
    (pedidoId: string, motivo: string) => {
      const cleanMotivo = motivo.trim() || 'Plato o disponibilidad no confirmada en caja';
      updateState((current) => {
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || target.estado !== 'en_revision') return current;

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId
              ? {
                  ...p,
                  estado: 'rechazado',
                  motivoRechazo: cleanMotivo,
                  rechazadoEn: Date.now(),
                }
              : p
          ),
          mesas: current.mesas.map((m) =>
            m.numero === target.mesaNumero && m.pedidoActivoId === pedidoId
              ? { ...m, estado: 'libre', pedidoActivoId: null }
              : m
          ),
          ultimaNotificacion: makeNotificacion(
            'pedido_rechazado',
            `Pedido ${target.codigo} (Mesa ${target.mesaNumero}) rechazado: ${cleanMotivo}`,
            target.mesaNumero
          ),
        };
      });
    },
    [updateState]
  );

  const iniciarPreparacion = useCallback(
    (pedidoId: string) => {
      updateState((current) => {
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || target.estado !== 'aprobado') return current;

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId
              ? { ...p, estado: 'en_preparacion', enPreparacionEn: Date.now() }
              : p
          ),
        };
      });
    },
    [updateState]
  );

  const marcarListo = useCallback(
    (pedidoId: string) => {
      updateState((current) => {
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || (target.estado !== 'en_preparacion' && target.estado !== 'aprobado')) {
          return current;
        }

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId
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
            `Mesa ${target.mesaNumero} (${target.codigo}) está lista para entregar`,
            target.mesaNumero
          ),
        };
      });
    },
    [updateState]
  );

  const seleccionarMetodoPago = useCallback(
    (pedidoId: string, metodo: MetodoPago) => {
      updateState((current) => {
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || target.estado === 'pagado' || target.estado === 'rechazado') {
          return current;
        }

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId ? { ...p, metodoPago: metodo } : p
          ),
          ultimaNotificacion: makeNotificacion(
            'pago_registrado',
            `Mesa ${target.mesaNumero} eligió pagar con ${
              metodo === 'pago_movil'
                ? 'Pago Móvil'
                : metodo === 'tarjeta'
                  ? 'Tarjeta'
                  : 'Biopago'
            }`,
            target.mesaNumero
          ),
        };
      });
    },
    [updateState]
  );

  const confirmarPago = useCallback(
    (pedidoId: string, metodoFinal?: MetodoPago) => {
      updateState((current) => {
        if (current.jornadaCerrada) return current;
        const target = current.pedidos.find((p) => p.id === pedidoId);
        if (!target || target.estado === 'pagado' || target.estado === 'rechazado') {
          return current;
        }

        const metodo = metodoFinal ?? target.metodoPago ?? 'pago_movil';

        return {
          ...current,
          pedidos: current.pedidos.map((p) =>
            p.id === pedidoId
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
            `Cobro confirmado en Mesa ${target.mesaNumero} (${target.codigo}). Mesa libre.`,
            target.mesaNumero
          ),
        };
      });
    },
    [updateState]
  );

  const toggleAgotado = useCallback(
    (menuItemId: string) => {
      updateState((current) => ({
        ...current,
        menu: current.menu.map((item) =>
          item.id === menuItemId ? { ...item, agotado: !item.agotado } : item
        ),
      }));
    },
    [updateState]
  );

  const cerrarDia = useCallback((): { ok: true; cierre: CierreDia } | { ok: false; error: string } => {
    const current = readStoredState();
    if (current.jornadaCerrada) {
      return { ok: false, error: 'La jornada actual ya se encuentra cerrada.' };
    }

    const activosSinPagar = current.pedidos.filter(
      (p) => p.estado !== 'pagado' && p.estado !== 'rechazado'
    );
    if (activosSinPagar.length > 0) {
      return {
        ok: false,
        error: `Aún hay ${activosSinPagar.length} pedido(s) abierto(s). Cobra o rechaza los pedidos pendientes antes de cerrar el día.`,
      };
    }

    const pagadosHoy = current.pedidos.filter((p) => p.estado === 'pagado');
    const totalVentasBs = pagadosHoy.reduce((sum, p) => sum + p.totalBs, 0);
    const cantidadPedidos = pagadosHoy.length;
    const ticketPromedioBs = cantidadPedidos > 0 ? totalVentasBs / cantidadPedidos : 0;

    const desgloseMetodos: Record<MetodoPago, number> = {
      pago_movil: 0,
      tarjeta: 0,
      biopago: 0,
    };

    const platosMap = new Map<string, { menuItemId: string; nombre: string; cantidad: number; totalBs: number }>();
    const mesasAtendidas: Record<number, number> = {};

    for (const p of pagadosHoy) {
      const m = p.metodoPago ?? 'pago_movil';
      desgloseMetodos[m] += p.totalBs;
      mesasAtendidas[p.mesaNumero] = (mesasAtendidas[p.mesaNumero] ?? 0) + 1;

      for (const item of p.items) {
        const existing = platosMap.get(item.menuItemId);
        const subtotal = item.precioUnitarioBs * item.cantidad;
        if (existing) {
          existing.cantidad += item.cantidad;
          existing.totalBs += subtotal;
        } else {
          platosMap.set(item.menuItemId, {
            menuItemId: item.menuItemId,
            nombre: item.nombre,
            cantidad: item.cantidad,
            totalBs: subtotal,
          });
        }
      }
    }

    const nuevoCierre: CierreDia = {
      id: `cierre-${current.fechaJornadaISO}-${Date.now()}`,
      fechaISO: current.fechaJornadaISO,
      fechaEtiqueta: formatFechaCorta(current.fechaJornadaISO),
      totalVentasBs,
      cantidadPedidos,
      ticketPromedioBs,
      desgloseMetodos,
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

    persistAndBroadcast(next);
    return { ok: true, cierre: nuevoCierre };
  }, []);

  const iniciarNuevaJornada = useCallback(() => {
    updateState((current) => ({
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
    }));
  }, [updateState]);

  const restablecerDemo = useCallback(() => {
    const fresh = createInitialState();
    persistAndBroadcast(fresh);
  }, []);

  return {
    state,
    crearPedido,
    aprobarPedido,
    rechazarPedido,
    iniciarPreparacion,
    marcarListo,
    seleccionarMetodoPago,
    confirmarPago,
    toggleAgotado,
    cerrarDia,
    iniciarNuevaJornada,
    restablecerDemo,
  };
}
