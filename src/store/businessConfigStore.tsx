import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { BusinessConfig, BusinessConfigInput } from '../types/config';

interface BusinessConfigContextValue {
  config: BusinessConfig | null;
  loading: boolean;
  refreshConfig: () => Promise<void>;
  saveConfig: (
    token: string,
    input: BusinessConfigInput
  ) => Promise<{ ok: true; config: BusinessConfig } | { ok: false; error: string }>;
}

const DEFAULT_FALLBACK_CONFIG: BusinessConfig = {
  nombreComercial: '',
  razonSocial: '',
  rif: '',
  logoDataUrl: null,
  eslogan: '',
  direccion: '',
  telefono: '',
  correo: '',
  instagram: '',
  sitioWeb: '',
  mensajePieTicket: '¡Gracias por su visita!',
  actualizadoEn: 0,
};

const BusinessConfigContext = createContext<BusinessConfigContextValue | null>(null);

export function BusinessConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<BusinessConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config/business', { cache: 'no-store' });
      if (!res.ok) {
        setConfig((prev) => prev ?? DEFAULT_FALLBACK_CONFIG);
        return;
      }
      const data = (await res.json()) as { ok?: boolean; config?: BusinessConfig };
      if (data.ok && data.config) {
        setConfig(data.config);
      }
    } catch {
      setConfig((prev) => prev ?? DEFAULT_FALLBACK_CONFIG);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const saveConfig = useCallback(
    async (
      token: string,
      input: BusinessConfigInput
    ): Promise<{ ok: true; config: BusinessConfig } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/config/business', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          config?: BusinessConfig;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.config) {
          return {
            ok: false,
            error: data.error || 'No se pudo guardar la configuración del negocio.',
          };
        }
        setConfig(data.config);
        return { ok: true, config: data.config };
      } catch {
        return {
          ok: false,
          error: 'No se pudo conectar con el servidor para guardar los datos.',
        };
      }
    },
    []
  );

  return (
    <BusinessConfigContext.Provider
      value={{
        config,
        loading,
        refreshConfig,
        saveConfig,
      }}
    >
      {children}
    </BusinessConfigContext.Provider>
  );
}

export function useBusinessConfig(): BusinessConfigContextValue {
  const ctx = useContext(BusinessConfigContext);
  if (!ctx) {
    throw new Error('useBusinessConfig debe usarse dentro de BusinessConfigProvider');
  }
  return ctx;
}
