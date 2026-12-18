import { useState } from 'react';
import { Delete, KeyRound, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../store/authStore';
import { ThemeToggleButton } from '../store/themeStore';
import { BrandLogo } from './BrandLogo';

interface PinLoginGateProps {
  destinoLabel: string;
  onNavigate?: (path: string) => void;
}

export function PinLoginGate({ destinoLabel, onNavigate }: PinLoginGateProps) {
  const { status, loadingStatus, refreshStatus, bootstrapAdmin, loginWithPin } = useAuth();

  // Estado para login con PIN
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Estado para configuración inicial del Administrador
  const [adminNombre, setAdminNombre] = useState('Administrador');
  const [adminPin, setAdminPin] = useState('');
  const [adminPinConfirm, setAdminPinConfirm] = useState('');

  const handleDigito = (d: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setPin((prev) => (prev.length < 8 ? prev + d : prev));
  };

  const handleBorrar = () => {
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleLoginSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!/^\d{4,8}$/.test(pin)) {
      setErrorMsg('Ingresa un PIN numérico de 4 a 8 dígitos.');
      return;
    }
    setEnviando(true);
    const res = await loginWithPin(pin);
    setEnviando(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      setPin('');
      return;
    }
    if (res.user.rol === 'cocina' && onNavigate) {
      onNavigate('/cocina');
    }
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!adminNombre.trim()) {
      setErrorMsg('Escribe el nombre del Administrador.');
      return;
    }
    if (!/^\d{4,8}$/.test(adminPin)) {
      setErrorMsg('El PIN debe tener entre 4 y 8 dígitos numéricos.');
      return;
    }
    if (adminPin !== adminPinConfirm) {
      setErrorMsg('Los PIN ingresados no coinciden.');
      return;
    }
    setEnviando(true);
    const res = await bootstrapAdmin(adminNombre.trim(), adminPin);
    setEnviando(false);
    if (!res.ok) {
      if (res.alreadyConfigured) {
        setAdminPin('');
        setAdminPinConfirm('');
        setInfoMsg('El acceso de Administrador ya está configurado. Ingresa tu PIN para entrar.');
      } else {
        setErrorMsg(res.error);
      }
    }
  };

  const handleVerificarPinExistente = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setEnviando(true);
    const next = await refreshStatus();
    setEnviando(false);
    if (next && !next.needsAdminSetup) {
      setInfoMsg('Acceso configurado detectado. Ingresa tu PIN para continuar.');
    } else {
      setInfoMsg('Aún no hay un Administrador registrado. Define tu PIN maestro arriba.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF8F2] text-[#2A1A15] dark:bg-[#160F0D] dark:text-[#F8F1E6] flex flex-col items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggleButton />
      </div>

      <div className="w-full max-w-md bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-3">
          <BrandLogo variant="full" className="w-56 h-40 mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
            {loadingStatus
              ? 'Verificando acceso...'
              : status.needsAdminSetup
                ? 'Configurar PIN de Administrador'
                : `Acceso a ${destinoLabel}`}
          </h1>
          <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] leading-relaxed">
            {status.needsAdminSetup
              ? 'Primer ingreso: define el PIN maestro del Administrador para proteger Caja, Cocina, Resumen y respaldos.'
              : 'Ingresa tu PIN de Administrador, Cajero o Cocina para continuar.'}
          </p>
        </div>

        {errorMsg && (
          <div className="bg-[#CE1408]/10 border border-[#CE1408]/35 rounded-xl px-3.5 py-2.5 text-xs text-[#CE1408] dark:bg-[#CE1408]/15 dark:text-[#FCA5A5] text-center font-medium">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="bg-[#E5BE73]/25 border border-[#E5BE73] rounded-xl px-3.5 py-2.5 text-xs text-[#2A1A15] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:text-[#E5BE73] text-center font-medium">
            {infoMsg}
          </div>
        )}

        {loadingStatus ? (
          <div className="py-8 text-center text-xs text-[#8E6D61] dark:text-[#A78D80]">
            Conectando con el servidor...
          </div>
        ) : status.needsAdminSetup ? (
          <form onSubmit={handleBootstrapSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0] mb-1">
                Nombre del Administrador
              </label>
              <input
                type="text"
                value={adminNombre}
                onChange={(e) => setAdminNombre(e.target.value)}
                maxLength={40}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#FCF8F2] text-[#2A1A15] focus:outline-none focus:border-[#CE5A11] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0] mb-1">
                  PIN (4–8 dígitos)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ej: 1234"
                  autoFocus
                  className="w-full font-mono-tabular text-center tracking-widest text-base px-3 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#FCF8F2] text-[#2A1A15] focus:outline-none focus:border-[#CE5A11] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#6B453A] dark:text-[#D8C3B0] mb-1">
                  Confirmar PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  value={adminPinConfirm}
                  onChange={(e) => setAdminPinConfirm(e.target.value.replace(/\D/g, ''))}
                  placeholder="Repetir PIN"
                  className="w-full font-mono-tabular text-center tracking-widest text-base px-3 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#FCF8F2] text-[#2A1A15] focus:outline-none focus:border-[#CE5A11] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={enviando}
              className="w-full min-h-[46px] bg-[#CE5A11] text-white text-sm font-semibold rounded-xl hover:bg-[#B24B0C] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{enviando ? 'Guardando PIN...' : 'Guardar PIN y entrar'}</span>
            </button>

            <button
              type="button"
              disabled={enviando}
              onClick={() => void handleVerificarPinExistente()}
              className="w-full text-xs font-semibold text-[#CE5A11] dark:text-[#E5BE73] hover:underline py-1"
            >
              ¿Ya configuraste el PIN? Ir al ingreso con PIN
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {/* Indicador visual / teclado físico */}
            <div>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                value={pin}
                onChange={(e) => {
                  setErrorMsg(null);
                  setPin(e.target.value.replace(/\D/g, ''));
                }}
                placeholder="••••"
                autoFocus
                aria-label="PIN de acceso"
                className="w-full font-mono-tabular text-center text-2xl tracking-[0.45em] py-3 px-4 rounded-2xl border border-[#E5D8C8] bg-[#FCF8F2] text-[#2A1A15] focus:outline-none focus:border-[#CE5A11] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
              />
            </div>

            {/* Teclado numérico táctil para tablet / pantalla */}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigito(d)}
                  className="h-12 rounded-xl bg-[#FCF8F2] border border-[#E5D8C8] text-lg font-mono-tabular font-bold text-[#2A1A15] hover:border-[#CE5A11] active:bg-[#E5BE73]/25 dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73] dark:active:bg-[#CE5A11]/25 transition-colors"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBorrar}
                className="h-12 rounded-xl bg-[#F4EDE3] border border-[#E5D8C8] text-xs font-semibold text-[#6B453A] hover:text-[#CE1408] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#FCA5A5] flex items-center justify-center gap-1 transition-colors"
                aria-label="Borrar último dígito"
              >
                <Delete className="w-4 h-4" />
                <span>Borrar</span>
              </button>
              <button
                type="button"
                onClick={() => handleDigito('0')}
                className="h-12 rounded-xl bg-[#FCF8F2] border border-[#E5D8C8] text-lg font-mono-tabular font-bold text-[#2A1A15] hover:border-[#CE5A11] active:bg-[#E5BE73]/25 dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73] dark:active:bg-[#CE5A11]/25 transition-colors"
              >
                0
              </button>
              <button
                type="submit"
                disabled={enviando || pin.length < 4}
                className="h-12 rounded-xl bg-[#CE5A11] text-white text-xs font-bold hover:bg-[#B24B0C] disabled:opacity-40 transition-colors"
              >
                {enviando ? '...' : 'Entrar'}
              </button>
            </div>
          </form>
        )}

        <div className="pt-3 border-t border-[#E5D8C8] dark:border-[#432D26] flex items-center justify-between text-[11px] text-[#8E6D61] dark:text-[#A78D80]">
          <span>Carta de clientes por QR es libre</span>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/mesa/1')}
              className="font-semibold text-[#CE5A11] dark:text-[#E5BE73] hover:underline inline-flex items-center gap-1"
            >
              <UtensilsCrossed className="w-3 h-3" />
              <span>Ver Carta QR</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
