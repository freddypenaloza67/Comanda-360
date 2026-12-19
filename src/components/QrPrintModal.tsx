import { useEffect, useState } from 'react';
import { AlertTriangle, Printer, Wifi, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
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

interface NetworkCandidate {
  address: string;
  iface: string;
  isVirtual: boolean;
  isWifi: boolean;
}

function isVirtualOrWslHost(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname;
    return /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host);
  } catch {
    return false;
  }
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
  const [candidates, setCandidates] = useState<NetworkCandidate[]>([]);
  const [serverPort, setServerPort] = useState<number>(3000);
  const [suggestedOrigin, setSuggestedOrigin] = useState<string | null>(null);
  const [mdnsOrigin, setMdnsOrigin] = useState<string | null>(null);
  const [isWsl, setIsWsl] = useState(false);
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
          isWsl?: boolean;
          localIps?: string[];
          candidates?: NetworkCandidate[];
          suggestedOrigin?: string | null;
          mdnsOrigin?: string | null;
        };
        if (!active || !data?.ok) return;

        const port = typeof data.port === 'number' ? data.port : 3000;
        const rawCandidates = Array.isArray(data.candidates)
          ? data.candidates
          : (Array.isArray(data.localIps) ? data.localIps : []).map((address) => ({
              address,
              iface: 'Red local',
              isVirtual: false,
              isWifi: false,
            }));

        const physicalCandidates = rawCandidates.filter((c) => !c.isVirtual);
        setCandidates(physicalCandidates);
        setServerPort(port);
        setSuggestedOrigin(data.suggestedOrigin ?? null);
        setMdnsOrigin(data.mdnsOrigin ?? null);
        setIsWsl(Boolean(data.isWsl));

        const saved = window.localStorage.getItem(QR_ORIGIN_STORAGE_KEY)?.trim();
        const normalizedSaved = saved?.replace(/\/+$/, '') ?? '';
        const savedIsMdnsOrCustomDomain =
          Boolean(normalizedSaved) &&
          !/^https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?$/i.test(normalizedSaved) &&
          !isLocalhostHost(normalizedSaved);
        const savedLooksVirtualOrStale =
          Boolean(normalizedSaved) &&
          Boolean(data.suggestedOrigin) &&
          !savedIsMdnsOrCustomDomain &&
          (isVirtualOrWslHost(normalizedSaved) ||
            !physicalCandidates.some((c) => `http://${c.address}:${port}` === normalizedSaved));

        if ((!saved || savedLooksVirtualOrStale) && browserIsLocalhost && data.suggestedOrigin) {
          setBaseOrigin(data.suggestedOrigin);
          setUsandoAutoLan(true);
          if (savedLooksVirtualOrStale) {
            window.localStorage.removeItem(QR_ORIGIN_STORAGE_KEY);
          }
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
  const pointsToVirtualIp = isVirtualOrWslHost(normalizedOrigin);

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
    <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
      <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-[0_24px_56px_-16px_rgba(24,24,27,0.22),0_4px_12px_-2px_rgba(15,41,30,0.10)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
        <div className="px-6 py-4 border-b border-[#CBEAD4] flex flex-wrap items-center justify-between gap-4 dark:border-[#432D26]">
          <div>
            <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Códigos QR para Mesas — Comanda 360
            </h2>
            <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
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
              className="text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] font-medium dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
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
              className="min-h-[40px] px-4 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir QR</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] cursor-pointer dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
              aria-label="Cerrar modal QR"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Selector de dirección Wi-Fi / LAN para que los teléfonos puedan escanear */}
        <div className="px-6 py-3 border-b border-[#CBEAD4] bg-white space-y-2 dark:border-[#432D26] dark:bg-[#221714]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
              <Wifi className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
              <span>Dirección para teléfonos (Wi-Fi):</span>
            </div>
            <input
              type="url"
              value={baseOrigin}
              onChange={(e) => handleSelectOrigin(e.target.value)}
              placeholder={`http://192.168.1.X:${serverPort}`}
              className="flex-1 min-w-[220px] font-mono-tabular text-xs px-3 py-1.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
            />
            {candidates.map((cand) => {
              const candidateUrl = `http://${cand.address}:${serverPort}`;
              const active = normalizedOrigin === candidateUrl;
              return (
                <button
                  key={`${cand.iface}-${cand.address}`}
                  type="button"
                  onClick={() => handleSelectOrigin(candidateUrl)}
                  className={`text-[11px] font-mono-tabular px-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
 active
 ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
 }`}
                  title={cand.iface}
                >
                  {cand.isWifi ? 'Wi-Fi · ' : ''}
                  {cand.address}
                </button>
              );
            })}
            {mdnsOrigin && (
              <button
                type="button"
                onClick={() => handleSelectOrigin(mdnsOrigin)}
                className={`text-[11px] font-mono-tabular px-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
 normalizedOrigin.toLowerCase() === mdnsOrigin.toLowerCase()
 ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:border-[#E5BE73]'
 : 'bg-[#ECF9F0] text-[#3F6250] border-[#CBEAD4] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:text-[#D8C3B0] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
 }`}
                title="Nombre fijo del equipo en la red Wi-Fi (no cambia aunque cambie la IP)"
              >
                Nombre fijo · {mdnsOrigin.replace(/^https?:\/\//i, '').replace(/:\d+$/, '')}
              </button>
            )}
          </div>

          {usandoAutoLan && (
            <p className="text-[11px] text-[#0E5A40] dark:text-[#E5BE73]">
              Se detectó automáticamente tu IP Wi-Fi local ({normalizedOrigin}) para que los teléfonos en la misma red puedan abrir la carta.
            </p>
          )}

          {pointsToVirtualIp && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 text-[11px] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
              <div className="flex items-start gap-2 flex-1 min-w-[220px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  La IP <span className="font-mono-tabular font-semibold">{normalizedOrigin}</span> pertenece a un adaptador virtual interno de Windows (WSL / Hyper-V). Solo abre en este PC, nunca en teléfonos. Usa tu IP de Wi-Fi (<span className="font-mono-tabular">192.168.x.x</span>).
                </span>
              </div>
              {suggestedOrigin && (
                <button
                  type="button"
                  onClick={() => handleSelectOrigin(suggestedOrigin)}
                  className="px-2.5 py-1 rounded-xl bg-[#0E5A40] text-white font-semibold hover:bg-[#0A422F] transition-colors whitespace-nowrap cursor-pointer dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  Usar {suggestedOrigin}
                </button>
              )}
            </div>
          )}

          {isWsl && (
            <div className="flex items-start gap-2 bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 text-[11px] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                El servidor se inició dentro de <strong>WSL</strong>, que queda aislado del Wi-Fi. Ejecuta <span className="font-mono-tabular">npm run dev</span> directamente en PowerShell o CMD de Windows para que los teléfonos puedan conectarse a tu IP <span className="font-mono-tabular">192.168.x.x</span>.
              </span>
            </div>
          )}

          {pointsToLocalhost && (
            <div className="flex items-start gap-2 bg-[#FEF9E7] border border-[#FCD34D] rounded-xl px-3 py-2 text-[11px] text-[#0F291E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:text-[#F8F1E6]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#0E5A40] dark:text-[#E5BE73]" />
              <span>
                El QR apunta a <strong>localhost</strong>, que solo funciona dentro del mismo PC. Para que cargue en teléfonos, coloca arriba la IP Wi-Fi de tu PC (por ejemplo <span className="font-mono-tabular">http://192.168.1.X:{serverPort}</span>).
              </span>
            </div>
          )}

          <p className="text-[11px] text-[#3F6250] dark:text-[#D8C3B0]">
            Si el teléfono no conecta con tu IP <span className="font-mono-tabular">192.168.x.x</span>: verifica que esté en el mismo Wi-Fi (sin datos móviles) y que el Firewall de Windows permita el puerto <span className="font-mono-tabular">{serverPort}</span> (o marca la red Wi-Fi como <strong>Privada</strong>).
          </p>
        </div>

        <div className="p-6 overflow-y-auto bg-[#ECF9F0] dark:bg-[#2E1F1B]">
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
                  className="bg-white border border-[#CBEAD4] rounded-2xl p-5 flex flex-col items-center text-center space-y-3 break-inside-avoid shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none"
                >
                  <div className="flex flex-col items-center">
                    <BrandLogo variant="mark" className="w-12 h-12 mb-1" />
                    <p className="font-display text-base font-bold leading-tight">
                      <span className="text-[#0F291E] dark:text-[#F8F1E6]">Comanda </span>
                      <span className="text-[#E8542A] dark:text-[#E5BE73]">360</span>
                    </p>
                    <p className="text-[9px] font-semibold tracking-[0.16em] uppercase text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                      RESTAURANT ERP &amp; POS
                    </p>
                    <p className="text-xs font-medium text-[#3F6250] mt-1 dark:text-[#D8C3B0]">{mesa.zona}</p>
                  </div>

                  <div className="p-2.5 bg-white border border-[#CBEAD4] rounded-xl dark:bg-[#221714] dark:border-[#432D26]">
                    <QrCodeSvg value={url} size={mesasMostrar.length === 1 ? 210 : 156} />
                  </div>

                  <div>
                    <p className="font-display text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                      {getNombreMesa(mesa)}
                    </p>
                    <p className="text-xs text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
                      Escanea para ver la carta y ordenar
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#3F6250] mt-1 break-all dark:text-[#D8C3B0]">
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
