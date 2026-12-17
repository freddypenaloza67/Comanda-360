import { useEffect, useState } from 'react';
import { AlertTriangle, Printer, Wifi, X } from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { Mesa } from '../types/restaurant';
import { getNombreMesa } from '../utils/formatters';

interface QrPrintModalProps {
  mesas: Mesa[];
  mesaSeleccionada: number | 'todas';
  onClose: () => void;
  onCambiarSeleccion: (val: number | 'todas') => void;
}

const QR_ORIGIN_STORAGE_KEY = 'comanda360_qr_base_url';

function isLocalhostHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export function QrPrintModal({
  mesas,
  mesaSeleccionada,
  onClose,
  onCambiarSeleccion,
}: QrPrintModalProps) {
  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const browserIsLocalhost =
    typeof window !== 'undefined' ? isLocalhostHost(window.location.hostname) : false;

  const [baseOrigin, setBaseOrigin] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(QR_ORIGIN_STORAGE_KEY)?.trim();
      if (saved) return saved.replace(/\/+$/, '');
    }
    return browserOrigin;
  });
  const [localIps, setLocalIps] = useState<string[]>([]);
  const [serverPort, setServerPort] = useState<number>(3000);
  const [usandoAutoLan, setUsandoAutoLan] = useState(false);

  useEffect(() => {
    let active = true;
    const loadNetwork = async () => {
      try {
        const res = await fetch('/api/network-info', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok: boolean;
          port?: number;
          localIps?: string[];
          suggestedOrigin?: string | null;
        };
        if (!active || !data?.ok) return;
        const ips = Array.isArray(data.localIps) ? data.localIps : [];
        const port = typeof data.port === 'number' ? data.port : 3000;
        setLocalIps(ips);
        setServerPort(port);

        const saved = window.localStorage.getItem(QR_ORIGIN_STORAGE_KEY)?.trim();
        if (!saved && browserIsLocalhost && data.suggestedOrigin) {
          setBaseOrigin(data.suggestedOrigin);
          setUsandoAutoLan(true);
        }
      } catch {
        // Ignore network info fetch error
      }
    };
    void loadNetwork();
    return () => {
      active = false;
    };
  }, [browserIsLocalhost]);

  const normalizedOrigin = (baseOrigin.trim() || browserOrigin).replace(/\/+$/, '');
  const pointsToLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(
    normalizedOrigin
  );

  const handleSelectOrigin = (nextOrigin: string) => {
    const clean = nextOrigin.trim().replace(/\/+$/, '');
    setBaseOrigin(clean);
    setUsandoAutoLan(false);
    try {
      if (clean && clean !== browserOrigin) {
        window.localStorage.setItem(QR_ORIGIN_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(QR_ORIGIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const mesasMostrar =
    mesaSeleccionada === 'todas'
      ? mesas
      : mesas.filter((m) => m.numero === mesaSeleccionada);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E0D8] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1C1917]">
              Códigos QR para Mesas — Comanda 360
            </h2>
            <p className="text-xs text-[#57534E]">
              Cada código dirige directamente a <span className="font-mono-tabular">/mesa/:numero</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={mesaSeleccionada}
              onChange={(e) => {
                const val = e.target.value;
                onCambiarSeleccion(val === 'todas' ? 'todas' : Number(val));
              }}
              className="text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] font-medium"
            >
              <option value="todas">Todas las mesas ({mesas.length})</option>
              {mesas.map((m) => (
                <option key={m.numero} value={m.numero}>
                  {getNombreMesa(m)} ({m.zona})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir QR</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-[#57534E] hover:bg-[#FAF9F6]"
              aria-label="Cerrar modal QR"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Selector de dirección Wi-Fi / LAN para que los teléfonos puedan escanear */}
        <div className="px-6 py-3 border-b border-[#E4E0D8] bg-white space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
              <Wifi className="w-4 h-4 text-[#B45309]" />
              <span>Dirección para teléfonos (Wi-Fi):</span>
            </div>
            <input
              type="url"
              value={baseOrigin}
              onChange={(e) => handleSelectOrigin(e.target.value)}
              placeholder="http://192.168.1.X:3000"
              className="flex-1 min-w-[220px] font-mono-tabular text-xs px-3 py-1.5 rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
            />
            {localIps.map((ip) => {
              const candidate = `http://${ip}:${serverPort}`;
              const active = normalizedOrigin === candidate;
              return (
                <button
                  key={ip}
                  type="button"
                  onClick={() => handleSelectOrigin(candidate)}
                  className={`text-[11px] font-mono-tabular px-2.5 py-1 rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#1C1917] text-white border-[#1C1917]'
                      : 'bg-[#FAF9F6] text-[#57534E] border-[#E4E0D8] hover:border-[#B45309]'
                  }`}
                >
                  {ip}
                </button>
              );
            })}
          </div>

          {usandoAutoLan && (
            <p className="text-[11px] text-[#166534]">
              Se detectó automáticamente la IP local de tu PC ({normalizedOrigin}) para que los teléfonos en tu misma red Wi-Fi puedan abrir la carta.
            </p>
          )}

          {pointsToLocalhost && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <span>
                El QR apunta a <strong>localhost</strong>, que solo funciona dentro del mismo PC. Para que cargue en teléfonos, coloca arriba la IP Wi-Fi de tu PC (por ejemplo <span className="font-mono-tabular">http://192.168.1.X:{serverPort}</span>).
              </span>
            </div>
          )}
        </div>

        <div className="p-6 overflow-y-auto bg-[#FAF9F6]">
          <div
            id="qr-print-sheet"
            className={`grid gap-5 ${
              mesasMostrar.length === 1
                ? 'grid-cols-1 max-w-sm mx-auto'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {mesasMostrar.map((mesa) => {
              const url = `${normalizedOrigin}/mesa/${mesa.numero}`;
              return (
                <div
                  key={mesa.numero}
                  className="bg-white border border-[#E4E0D8] rounded-2xl p-5 flex flex-col items-center text-center space-y-3 break-inside-avoid"
                >
                  <div>
                    <p className="font-display text-base font-bold text-[#1C1917]">
                      Comanda 360
                    </p>
                    <p className="text-xs text-[#78716C]">{mesa.zona}</p>
                  </div>

                  <div className="p-2.5 bg-white border border-[#EFECE6] rounded-xl">
                    <QrCodeSvg value={url} size={mesasMostrar.length === 1 ? 210 : 156} />
                  </div>

                  <div>
                    <p className="font-display text-xl font-bold text-[#1C1917]">
                      {getNombreMesa(mesa)}
                    </p>
                    <p className="text-xs text-[#57534E] mt-0.5">
                      Escanea para ver la carta y ordenar
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#78716C] mt-1 break-all">
                      {url}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
