import { useState } from 'react';
import { Delete, KeyRound, Lock, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../store/authStore';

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
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E4E0D8] rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#1C1917] text-white flex items-center justify-center mx-auto">
            {status.needsAdminSetup ? (
              <ShieldCheck className="w-6 h-6 text-[#F59E0B]" />
            ) : (
              <Lock className="w-5 h-5 text-[#F59E0B]" />
            )}
          </div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#B45309]">
            Comanda 360
          </p>
          <h1 className="font-display text-2xl font-bold text-[#1C1917]">
            {loadingStatus
              ? 'Verificando acceso...'
              : status.needsAdminSetup
                ? 'Configurar PIN de Administrador'
                : `Acceso a ${destinoLabel}`}
          </h1>
          <p className="text-xs text-[#57534E] leading-relaxed">
            {status.needsAdminSetup
              ? 'Primer ingreso: define el PIN maestro del Administrador para proteger Caja, Cocina, Resumen y respaldos.'
              : 'Ingresa tu PIN de Administrador, Cajero o Cocina para continuar.'}
          </p>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-800 text-center font-medium">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900 text-center font-medium">
            {infoMsg}
          </div>
        )}

        {loadingStatus ? (
          <div className="py-8 text-center text-xs text-[#78716C]">Conectando con el servidor...</div>
        ) : status.needsAdminSetup ? (
          <form onSubmit={handleBootstrapSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                Nombre del Administrador
              </label>
              <input
                type="text"
                value={adminNombre}
                onChange={(e) => setAdminNombre(e.target.value)}
                maxLength={40}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                  className="w-full font-mono-tabular text-center tracking-widest text-base px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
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
                  className="w-full font-mono-tabular text-center tracking-widest text-base px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={enviando}
              className="w-full min-h-[46px] bg-[#1C1917] text-white text-sm font-semibold rounded-xl hover:bg-[#B45309] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{enviando ? 'Guardando PIN...' : 'Guardar PIN y entrar'}</span>
            </button>

            <button
              type="button"
              disabled={enviando}
              onClick={() => void handleVerificarPinExistente()}
              className="w-full text-xs font-semibold text-[#B45309] hover:underline py-1"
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
                className="w-full font-mono-tabular text-center text-2xl tracking-[0.45em] py-3 px-4 rounded-2xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
              />
            </div>

            {/* Teclado numérico táctil para tablet / pantalla */}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigito(d)}
                  className="h-12 rounded-xl bg-[#FAF9F6] border border-[#E4E0D8] text-lg font-mono-tabular font-bold text-[#1C1917] hover:border-[#B45309] active:bg-amber-50 transition-colors"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBorrar}
                className="h-12 rounded-xl bg-[#FAF9F6] border border-[#E4E0D8] text-xs font-semibold text-[#57534E] hover:text-[#1C1917] flex items-center justify-center gap-1"
                aria-label="Borrar último dígito"
              >
                <Delete className="w-4 h-4" />
                <span>Borrar</span>
              </button>
              <button
                type="button"
                onClick={() => handleDigito('0')}
                className="h-12 rounded-xl bg-[#FAF9F6] border border-[#E4E0D8] text-lg font-mono-tabular font-bold text-[#1C1917] hover:border-[#B45309] active:bg-amber-50 transition-colors"
              >
                0
              </button>
              <button
                type="submit"
                disabled={enviando || pin.length < 4}
                className="h-12 rounded-xl bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] disabled:opacity-40 transition-colors"
              >
                {enviando ? '...' : 'Entrar'}
              </button>
            </div>
          </form>
        )}

        <div className="pt-3 border-t border-[#EFECE6] flex items-center justify-between text-[11px] text-[#78716C]">
          <span>Carta de clientes por QR es libre</span>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/mesa/1')}
              className="font-semibold text-[#B45309] hover:underline inline-flex items-center gap-1"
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
