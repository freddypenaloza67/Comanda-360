import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { RolStaff, StaffUserPublic } from '../types/restaurant';
import { setStoreAuthToken, setStoreUnauthorizedHandler } from './restaurantStore';

export interface AuthStatusInfo {
  needsAdminSetup: boolean;
  envAdminConfigured: boolean;
}

interface AuthContextValue {
  user: StaffUserPublic | null;
  token: string | null;
  status: AuthStatusInfo;
  loadingStatus: boolean;
  refreshStatus: () => Promise<AuthStatusInfo | null>;
  bootstrapAdmin: (
    nombre: string,
    pin: string
  ) => Promise<{ ok: true } | { ok: false; error: string; alreadyConfigured?: boolean }>;
  loginWithPin: (pin: string) => Promise<{ ok: true; user: StaffUserPublic } | { ok: false; error: string }>;
  logout: () => void;
  downloadBackup: () => Promise<{ ok: true } | { ok: false; error: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ROL_LABELS: Record<RolStaff, string> = {
  admin: 'Administrador',
  cajero: 'Cajero',
  cocina: 'Cocina',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  // Token y usuario viven únicamente en memoria React (nunca en localStorage ni sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<StaffUserPublic | null>(null);
  const [status, setStatus] = useState<AuthStatusInfo>({
    needsAdminSetup: false,
    envAdminConfigured: false,
  });
  const [loadingStatus, setLoadingStatus] = useState(true);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setStoreAuthToken(null);
  }, []);

  useEffect(() => {
    setStoreUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
      setStoreAuthToken(null);
    });
    return () => setStoreUnauthorizedHandler(null);
  }, []);

  const refreshStatus = useCallback(async (): Promise<AuthStatusInfo | null> => {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok: boolean;
        needsAdminSetup?: boolean;
        envAdminConfigured?: boolean;
      };
      if (data?.ok) {
        const next: AuthStatusInfo = {
          needsAdminSetup: Boolean(data.needsAdminSetup),
          envAdminConfigured: Boolean(data.envAdminConfigured),
        };
        setStatus(next);
        return next;
      }
      return null;
    } catch {
      return null;
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (user) return;
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatus();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [user, refreshStatus]);

  const bootstrapAdmin = useCallback(
    async (
      nombre: string,
      pin: string
    ): Promise<{ ok: true } | { ok: false; error: string; alreadyConfigured?: boolean }> => {
      try {
        const res = await fetch('/api/auth/bootstrap-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre, pin }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: StaffUserPublic;
          error?: string;
        };
        if (res.status === 409) {
          setStatus((prev) => ({ ...prev, needsAdminSetup: false }));
          void refreshStatus();
          return {
            ok: false,
            alreadyConfigured: true,
            error: data.error || 'El acceso de Administrador ya está configurado.',
          };
        }
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'No se pudo configurar el PIN de Administrador.' };
        }
        setToken(data.token);
        setUser(data.user);
        setStoreAuthToken(data.token);
        setStatus((prev) => ({ ...prev, needsAdminSetup: false }));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Sin conexión con el servidor.' };
      }
    },
    [refreshStatus]
  );

  const loginWithPin = useCallback(
    async (
      pin: string
    ): Promise<{ ok: true; user: StaffUserPublic } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: StaffUserPublic;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'PIN incorrecto.' };
        }
        setToken(data.token);
        setUser(data.user);
        setStoreAuthToken(data.token);
        return { ok: true, user: data.user };
      } catch {
        return { ok: false, error: 'Sin conexión con el servidor.' };
      }
    },
    []
  );

  const downloadBackup = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (!token) {
      return { ok: false, error: 'Sesión no válida.' };
    }
    try {
      const res = await fetch('/api/backup', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, error: data?.error || 'No se pudo generar el respaldo.' };
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `comanda360-respaldo-${new Date().toISOString().slice(0, 10)}.db`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Error de red al descargar el respaldo SQLite.' };
    }
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        status,
        loadingStatus,
        refreshStatus,
        bootstrapAdmin,
        loginWithPin,
        logout,
        downloadBackup,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}
