import { useCallback, useEffect, useState } from 'react';
import { createInitialState, DEFAULT_TASA_BCV, MENU_INICIAL } from '../data/seedData.ts';
import type {
  AreaDespacho,
  CategoriaMenu,
  CierreDia,
  MenuItem,
  Mesa,
  MetodoPago,
  Pedido,
  PedidoItem,
  RestaurantState,
  SyncMessage,
} from '../types/restaurant.ts';
import { getFechaHoyISO, usdToBs } from '../utils/formatters.ts';
import { applyRestaurantAction } from './stateEngine.ts';
import type { ActionResult, RestaurantAction } from './stateEngine.ts';

const STORAGE_KEY = 'comanda360_estado_v1';
const CHANNEL_NAME = 'comanda360_sync_channel';

interface ServerSnapshot {
  version: number;
  state: RestaurantState;
}

function normalizeState(rawState: RestaurantState): RestaurantState {
  const cotizacion = rawState.cotizacionBcv?.tasaBsPorUsd
    ? rawState.cotizacionBcv
    : {
        tasaBsPorUsd: DEFAULT_TASA_BCV,
        fechaISO: getFechaHoyISO(0),
        actualizadoEn: Date.now(),
        origen: 'bcv_auto' as const,
        fuenteDetalle: 'BCV Oficial (referencia)',
      };

  const needsMenuNorm = rawState.menu.some(
    (item) => !item.areaDespacho || typeof item.precioUsd !== 'number'
  );
  if (!needsMenuNorm && rawState.cotizacionBcv?.tasaBsPorUsd) return rawState;

  return {
    ...rawState,
    cotizacionBcv: cotizacion,
    menu: rawState.menu.map((item) => {
      const seed = MENU_INICIAL.find((s) => s.id === item.id);
      const precioUsd =
        typeof item.precioUsd === 'number' && Number.isFinite(item.precioUsd)
          ? item.precioUsd
          : seed?.precioUsd ?? Math.round((item.precioBs / cotizacion.tasaBsPorUsd) * 100) / 100;
      return {
        ...item,
        areaDespacho: item.areaDespacho ?? seed?.areaDespacho ?? 'cocina',
        precioUsd,
        precioBs: usdToBs(precioUsd, cotizacion.tasaBsPorUsd),
      };
    }),
  };
}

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
    return normalizeState(parsed);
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
let lastKnownServerVersion = 0;
let inMemoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setStoreAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
  if (token) {
    void fetchServerState();
  }
}

export function setStoreUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

function getAuthHeaders(base: Record<string, string> = {}): Record<string, string> {
  if (inMemoryAuthToken) {
    return { ...base, Authorization: `Bearer ${inMemoryAuthToken}` };
  }
  return base;
}

function persistAndBroadcastLocal(nextState: RestaurantState): void {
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

function applyServerSnapshot(snapshot: ServerSnapshot): void {
  if (!snapshot?.state || !Array.isArray(snapshot.state.mesas)) return;
  if (typeof snapshot.version === 'number') {
    if (snapshot.version < lastKnownServerVersion) return;
    lastKnownServerVersion = snapshot.version;
  }
  persistAndBroadcastLocal(normalizeState(snapshot.state));
}

export async function fetchServerState(): Promise<void> {
  try {
    const res = await fetch('/api/state', {
      cache: 'no-store',
      headers: getAuthHeaders(),
    });
    if (!res.ok) return;
    const data = (await res.json()) as ServerSnapshot;
    applyServerSnapshot(data);
  } catch {
    // Offline or local-only fallback
  }
}

async function postServerAction(action: RestaurantAction): Promise<void> {
  try {
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action }),
    });
    if (res.status === 401) {
      onUnauthorizedHandler?.();
      void fetchServerState();
      return;
    }
    if (!res.ok) {
      void fetchServerState();
      return;
    }
    const data = (await res.json()) as ServerSnapshot & { ok: boolean };
    if (data?.state) {
      applyServerSnapshot({ version: data.version, state: data.state });
    }
  } catch {
    // Offline fallback stays persisted in localStorage
  }
}

// Singleton SSE connection shared across hook consumers in the same tab
let activeEventSource: EventSource | null = null;
let sseSubscribers = 0;
let fallbackInterval: number | null = null;

function ensureServerConnection(): () => void {
  sseSubscribers += 1;

  if (typeof window !== 'undefined' && !activeEventSource) {
    void fetchServerState();

    if (typeof EventSource !== 'undefined') {
      const es = new EventSource('/api/stream');
      es.onmessage = (event) => {
        try {
          const snapshot = JSON.parse(event.data) as ServerSnapshot;
          if (inMemoryAuthToken) {
            if (typeof snapshot.version === 'number' && snapshot.version > lastKnownServerVersion) {
              void fetchServerState();
            }
          } else {
            applyServerSnapshot(snapshot);
          }
        } catch {
          // ignore malformed SSE payload
        }
      };
      activeEventSource = es;
    }

    fallbackInterval = window.setInterval(() => {
      if (!activeEventSource || activeEventSource.readyState !== EventSource.OPEN) {
        void fetchServerState();
      }
    }, 3500);
  }

  const handleVisibilityOrOnline = () => {
    if (document.visibilityState === 'visible') {
      void fetchServerState();
    }
  };
  window.addEventListener('visibilitychange', handleVisibilityOrOnline);
  window.addEventListener('online', handleVisibilityOrOnline);
  window.addEventListener('focus', handleVisibilityOrOnline);

  return () => {
    window.removeEventListener('visibilitychange', handleVisibilityOrOnline);
    window.removeEventListener('online', handleVisibilityOrOnline);
    window.removeEventListener('focus', handleVisibilityOrOnline);

    sseSubscribers -= 1;
    if (sseSubscribers <= 0) {
      sseSubscribers = 0;
      activeEventSource?.close();
      activeEventSource = null;
      if (fallbackInterval !== null) {
        window.clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
    }
  };
}

function dispatchAction(action: RestaurantAction): ActionResult {
  const current = readStoredState();
  const result = applyRestaurantAction(current, action);
  if (result.ok) {
    persistAndBroadcastLocal(result.state);
    void postServerAction(action);
  }
  return result;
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

    const releaseServer = ensureServerConnection();

    return () => {
      localListeners.delete(handleLocalUpdate);
      channel?.removeEventListener('message', handleChannelMessage);
      window.removeEventListener('storage', handleStorageEvent);
      releaseServer();
    };
  }, []);

  const crearPedido = useCallback(
    (
      mesaNumero: number,
      items: PedidoItem[]
    ): { ok: true; pedido: Pedido } | { ok: false; error: string } => {
      const pedidoId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const res = dispatchAction({ type: 'CREAR_PEDIDO', mesaNumero, items, pedidoId });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, pedido: res.pedido! };
    },
    []
  );

  const aprobarPedido = useCallback((pedidoId: string) => {
    dispatchAction({ type: 'APROBAR_PEDIDO', pedidoId });
  }, []);

  const rechazarPedido = useCallback((pedidoId: string, motivo: string) => {
    dispatchAction({ type: 'RECHAZAR_PEDIDO', pedidoId, motivo });
  }, []);

  const iniciarPreparacion = useCallback((pedidoId: string) => {
    dispatchAction({ type: 'INICIAR_PREPARACION', pedidoId });
  }, []);

  const marcarListo = useCallback((pedidoId: string) => {
    dispatchAction({ type: 'MARCAR_LISTO', pedidoId });
  }, []);

  const seleccionarMetodoPago = useCallback((pedidoId: string, metodo: MetodoPago) => {
    dispatchAction({ type: 'SELECCIONAR_METODO_PAGO', pedidoId, metodo });
  }, []);

  const notificarPagoMovil = useCallback((pedidoId: string, referencia?: string) => {
    dispatchAction({ type: 'NOTIFICAR_PAGO_MOVIL', pedidoId, referencia });
  }, []);

  const confirmarPago = useCallback((pedidoId: string, metodoFinal?: MetodoPago) => {
    dispatchAction({ type: 'CONFIRMAR_PAGO', pedidoId, metodoFinal });
  }, []);

  const toggleAgotado = useCallback((menuItemId: string) => {
    dispatchAction({ type: 'TOGGLE_AGOTADO', menuItemId });
  }, []);

  const cambiarAreaDespacho = useCallback((menuItemId: string, areaDespacho: AreaDespacho) => {
    dispatchAction({ type: 'CAMBIAR_AREA_DESPACHO', menuItemId, areaDespacho });
  }, []);

  const ajustarTasaManual = useCallback(
    (tasaBsPorUsd: number): { ok: true } | { ok: false; error: string } => {
      const res = dispatchAction({
        type: 'ACTUALIZAR_TASA_BCV',
        tasaBsPorUsd,
        origen: 'manual',
        fechaISO: getFechaHoyISO(0),
        fuenteDetalle: 'Ajuste manual en Caja',
      });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true };
    },
    []
  );

  const sincronizarTasaBcv = useCallback(
    async (): Promise<{ ok: true; tasa: number } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/bcv/sync', {
          method: 'POST',
          headers: getAuthHeaders(),
        });
        if (res.status === 401) {
          onUnauthorizedHandler?.();
        }
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          version?: number;
          state?: RestaurantState;
        };
        if (data?.state && typeof data.version === 'number') {
          applyServerSnapshot({ version: data.version, state: data.state });
        }
        if (!data?.ok) {
          return {
            ok: false,
            error: data?.error || 'No se pudo consultar la tasa oficial del BCV.',
          };
        }
        return {
          ok: true,
          tasa: data.state?.cotizacionBcv?.tasaBsPorUsd ?? DEFAULT_TASA_BCV,
        };
      } catch {
        return {
          ok: false,
          error: 'Sin conexión con el servidor para sincronizar con el BCV.',
        };
      }
    },
    []
  );

  const cerrarDia = useCallback((): { ok: true; cierre: CierreDia } | { ok: false; error: string } => {
    const res = dispatchAction({ type: 'CERRAR_DIA' });
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, cierre: res.cierre! };
  }, []);

  const iniciarNuevaJornada = useCallback(() => {
    dispatchAction({ type: 'INICIAR_NUEVA_JORNADA' });
  }, []);

  const agregarMesa = useCallback(
    (datos?: { nombre?: string; zona?: string; capacidad?: number }): Mesa => {
      const res = dispatchAction({ type: 'AGREGAR_MESA', datos });
      if (res.ok && res.mesa) return res.mesa;
      return {
        numero: state.mesas.length + 1,
        nombre: datos?.nombre || `Mesa ${state.mesas.length + 1}`,
        zona: datos?.zona || 'Salón Principal',
        capacidad: datos?.capacidad || 4,
        estado: 'libre',
        pedidoActivoId: null,
      };
    },
    [state.mesas.length]
  );

  const actualizarMesa = useCallback(
    (
      numero: number,
      cambios: { nombre?: string; zona?: string; capacidad?: number }
    ): { ok: true } | { ok: false; error: string } => {
      const res = dispatchAction({ type: 'ACTUALIZAR_MESA', numero, cambios });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true };
    },
    []
  );

  const eliminarMesa = useCallback(
    (numero: number): { ok: true } | { ok: false; error: string } => {
      const res = dispatchAction({ type: 'ELIMINAR_MESA', numero });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true };
    },
    []
  );

  const restarUltimaMesa = useCallback((): { ok: true } | { ok: false; error: string } => {
    const res = dispatchAction({ type: 'RESTAR_ULTIMA_MESA' });
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true };
  }, []);

  const agregarProducto = useCallback(
    (producto: {
      nombre: string;
      categoria: CategoriaMenu;
      areaDespacho: AreaDespacho;
      descripcion?: string;
      precioUsd: number;
      tiempoPrepMin?: number;
      imagenUrl?: string;
      ilustracionKey?: MenuItem['ilustracionKey'];
      agotado?: boolean;
    }): { ok: true; menuItem?: MenuItem } | { ok: false; error: string } => {
      const id = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const res = dispatchAction({ type: 'AGREGAR_PRODUCTO', producto: { ...producto, id } });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, menuItem: res.menuItem };
    },
    []
  );

  const actualizarProducto = useCallback(
    (
      menuItemId: string,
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
      }
    ): { ok: true; menuItem?: MenuItem } | { ok: false; error: string } => {
      const res = dispatchAction({ type: 'ACTUALIZAR_PRODUCTO', menuItemId, cambios });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, menuItem: res.menuItem };
    },
    []
  );

  const eliminarProducto = useCallback(
    (menuItemId: string): { ok: true } | { ok: false; error: string } => {
      const res = dispatchAction({ type: 'ELIMINAR_PRODUCTO', menuItemId });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true };
    },
    []
  );

  const reiniciarSistemaDesdeCero = useCallback(
    async (
      incluirCartaYMesas = false,
      adminPin = ''
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/action', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            action: { type: 'REINICIAR_CERO', incluirCartaYMesas },
            adminPin,
          }),
        });
        if (res.status === 401) {
          onUnauthorizedHandler?.();
          return { ok: false, error: 'Tu sesión expiró. Inicia sesión nuevamente.' };
        }
        const data = (await res.json().catch(() => null)) as
          | (ServerSnapshot & { ok?: boolean; error?: string })
          | null;
        if (!res.ok || !data?.ok || !data?.state) {
          return {
            ok: false,
            error: data?.error || 'No se pudo verificar el PIN para reiniciar el sistema.',
          };
        }
        applyServerSnapshot({ version: data.version, state: data.state });
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Sin conexión con el servidor. No se ejecutó el reinicio por seguridad.',
        };
      }
    },
    []
  );

  const restablecerDemo = useCallback(() => {
    dispatchAction({ type: 'RESTABLECER_DEMO' });
  }, []);

  return {
    state,
    crearPedido,
    aprobarPedido,
    rechazarPedido,
    iniciarPreparacion,
    marcarListo,
    seleccionarMetodoPago,
    notificarPagoMovil,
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
    restablecerDemo,
  };
}
