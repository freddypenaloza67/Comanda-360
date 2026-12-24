import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { LicenseStatusResponse } from '../types/license';

interface LicenseContextValue {
  license: LicenseStatusResponse | null;
  loading: boolean;
  error: string | null;
  modalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  refreshLicense: () => Promise<LicenseStatusResponse | null>;
  activateLicense: (
    licenseKey: string
  ) => Promise<{ ok: true; license: LicenseStatusResponse } | { ok: false; error: string }>;
  clearLicense: (
    adminToken: string
  ) => Promise<{ ok: true; license: LicenseStatusResponse } | { ok: false; error: string }>;
}

const LicenseContext = createContext<LicenseContextValue | null>(null);

export function LicenseProvider({ children }: { children: ReactNode }) {
  const [license, setLicense] = useState<LicenseStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const refreshLicense = useCallback(async (): Promise<LicenseStatusResponse | null> => {
    try {
      const res = await fetch('/api/license/status', { cache: 'no-store' });
      if (!res.ok) {
        setError('No se pudo verificar el estado de la licencia.');
        return null;
      }
      const data = (await res.json()) as LicenseStatusResponse;
      if (data?.ok) {
        setLicense(data);
        setError(null);
        return data;
      }
      return null;
    } catch {
      setError('Sin conexión con el servidor para verificar la licencia.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshLicense();
    const interval = window.setInterval(() => {
      void refreshLicense();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [refreshLicense]);

  const activateLicense = useCallback(
    async (
      licenseKey: string
    ): Promise<{ ok: true; license: LicenseStatusResponse } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/license/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ licenseKey }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          license?: LicenseStatusResponse;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.license) {
          return {
            ok: false,
            error: data.error || 'No se pudo activar la licencia.',
          };
        }
        setLicense(data.license);
        setError(null);
        return { ok: true, license: data.license };
      } catch {
        return { ok: false, error: 'Sin conexión con el servidor.' };
      }
    },
    []
  );

  const clearLicense = useCallback(
    async (
      adminToken: string
    ): Promise<{ ok: true; license: LicenseStatusResponse } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/license/clear', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        const data = (await res.json()) as {
          ok: boolean;
          license?: LicenseStatusResponse;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.license) {
          return {
            ok: false,
            error: data.error || 'No se pudo retirar la licencia.',
          };
        }
        setLicense(data.license);
        setError(null);
        return { ok: true, license: data.license };
      } catch {
        return { ok: false, error: 'Sin conexión con el servidor.' };
      }
    },
    []
  );

  return (
    <LicenseContext.Provider
      value={{
        license,
        loading,
        error,
        modalOpen,
        openModal: () => setModalOpen(true),
        closeModal: () => setModalOpen(false),
        refreshLicense,
        activateLicense,
        clearLicense,
      }}
    >
      {children}
    </LicenseContext.Provider>
  );
}

export function useLicense() {
  const ctx = useContext(LicenseContext);
  if (!ctx) {
    throw new Error('useLicense debe usarse dentro de LicenseProvider');
  }
  return ctx;
}
