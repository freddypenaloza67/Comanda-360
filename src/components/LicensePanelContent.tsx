import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { LICENSE_PLAN_OPTIONS, type LicenseStatusCode } from '../types/license';
import { useAuth } from '../store/authStore';
import { useLicense } from '../store/licenseStore';
import { QrCodeSvg } from './QrCodeSvg';

interface LicensePanelContentProps {
  compact?: boolean;
  onActivated?: () => void;
}

const STATUS_BADGE_MAP: Record<
  LicenseStatusCode,
  { label: string; className: string; icon: typeof ShieldCheck }
> = {
  active: {
    label: 'Licencia activa',
    className:
      'bg-[#DCFCE7] border-[#86EFAC] text-[#047857] dark:bg-emerald-950/60 dark:border-emerald-700/60 dark:text-emerald-300',
    icon: ShieldCheck,
  },
  expiring: {
    label: 'Próxima a vencer',
    className:
      'bg-[#FEF9E7] border-[#FCD34D] text-[#92400E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45 dark:text-[#E5BE73]',
    icon: Clock,
  },
  expired: {
    label: 'Licencia vencida',
    className:
      'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]',
    icon: ShieldAlert,
  },
  unlicensed: {
    label: 'Sin licencia',
    className:
      'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]',
    icon: KeyRound,
  },
  clock_tampered: {
    label: 'Reloj alterado',
    className:
      'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]',
    icon: AlertTriangle,
  },
  invalid: {
    label: 'Licencia inválida',
    className:
      'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]',
    icon: ShieldAlert,
  },
  unconfigured: {
    label: 'Falta clave de firma',
    className:
      'bg-[#FEF9E7] border-[#FCD34D] text-[#92400E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/45 dark:text-[#E5BE73]',
    icon: AlertTriangle,
  },
};

function formatFecha(timestamp: number | null): string {
  if (!timestamp) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function LicensePanelContent({ compact = false, onActivated }: LicensePanelContentProps) {
  const { license, loading, refreshLicense, activateLicense, clearLicense } = useLicense();
  const { user, token } = useAuth();
  const isAdmin = user?.rol === 'admin';

  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedSpec, setCopiedSpec] = useState(false);
  const [showSpec, setShowSpec] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);

  if (loading && !license) {
    return (
      <div className="py-10 text-center text-sm text-[#3F6250] dark:text-[#D8C3B0]">
        Verificando licencia del equipo...
      </div>
    );
  }

  if (!license) {
    return (
      <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-xs text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
        No se pudo consultar el estado de licencia. Verifica la conexión con el servidor.
      </div>
    );
  }

  const badge = STATUS_BADGE_MAP[license.status];
  const BadgeIcon = badge.icon;

  const mobileSpecText = [
    'ESPECIFICACIÓN DE LICENCIAS — COMANDA 360',
    `ID Machine actual: ${license.machineId}`,
    '',
    'Formato del código de licencia:',
    'ED2-<payloadBase64Url>.<firmaHex>  o  C360L1.<payloadBase64Url>.<firmaBase64Url>',
    '',
    'Payload JSON (UTF-8 en Base64URL sin "="):',
    JSON.stringify(
      {
        v: 1,
        mid: license.machineId,
        plan: 'anual',
        iat: Date.now(),
        exp: Date.now() + 365 * 24 * 60 * 60 * 1000,
        holder: 'Nombre del restaurante',
      },
      null,
      2
    ),
    '',
    'Planes válidos (campo "plan"):',
    '- demo       (ej. +7 días en exp)',
    '- mensual    (+30 días en exp)',
    '- semestral  (+180 días en exp)',
    '- anual      (+365 días en exp)',
    '- vitalicia  (exp: null)',
    '',
    'Cadena exacta que debe firmar tu app móvil:',
    '- Formato ED2-:  base64Payload + "::" + machineId.toUpperCase()  (firma Ed25519 en hex)',
    '- Formato C360L1: "C360L1." + payloadBase64Url  (firma en Base64URL)',
    '',
    'Algoritmos soportados:',
    '1) Ed25519 (recomendado): firma con clave privada en tu celular y guarda la clave pública (PEM, base64 o hex de 64 caracteres) en LICENSE_PUBLIC_KEY.',
    '2) HMAC-SHA256: firma signingInput con la misma clave secreta (>=16 caracteres) guardada en LICENSE_SECRET.',
    '',
    'La firma resultante se codifica en Base64URL (sin "=" al final).',
  ].join('\n');

  const handleCopyMachineId = async () => {
    try {
      await navigator.clipboard.writeText(license.machineId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setFeedback({ tipo: 'err', msg: 'No se pudo copiar automáticamente. Cópialo manualmente.' });
    }
  };

  const handleCopySpec = async () => {
    try {
      await navigator.clipboard.writeText(mobileSpecText);
      setCopiedSpec(true);
      window.setTimeout(() => setCopiedSpec(false), 1800);
    } catch {
      setFeedback({ tipo: 'err', msg: 'No se pudo copiar la especificación.' });
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    await refreshLicense();
    setRefreshing(false);
  };

  const handleActivate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = licenseKeyInput.trim();
    if (!trimmed) {
      setFeedback({
        tipo: 'err',
        msg: 'Pega el código de licencia generado en tu aplicación móvil.',
      });
      return;
    }
    setSubmitting(true);
    const res = await activateLicense(trimmed);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tipo: 'err', msg: res.error });
      return;
    }
    setLicenseKeyInput('');
    setFeedback({
      tipo: 'ok',
      msg: `Licencia ${res.license.planLabel ?? ''} activada correctamente.`,
    });
    if (onActivated && res.license.valid) {
      window.setTimeout(onActivated, 600);
    }
  };

  const handleClear = async () => {
    if (!token) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await clearLicense(token);
    setSubmitting(false);
    setConfirmClear(false);
    if (!res.ok) {
      setFeedback({ tipo: 'err', msg: res.error });
      return;
    }
    setFeedback({
      tipo: 'ok',
      msg: 'Licencia retirada. Ahora el equipo solicitará un nuevo código para operar.',
    });
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Estado actual */}
      <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 space-y-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${badge.className}`}
            >
              <BadgeIcon className="w-3.5 h-3.5" />
              <span>{badge.label}</span>
            </span>
            {license.planLabel && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white border border-[#CBEAD4] text-[#0F291E] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#F8F1E6]">
                Plan: {license.planLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="text-xs font-semibold text-[#0E5A40] hover:underline inline-flex items-center gap-1 disabled:opacity-50 dark:text-[#E5BE73]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Verificar</span>
          </button>
        </div>

        <p className="text-xs text-[#3F6250] leading-relaxed dark:text-[#D8C3B0]">
          {license.message}
        </p>

        {(license.issuedAt || license.expiresAt || license.holder || license.plan === 'vitalicia') && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#CBEAD4] text-[11px] dark:border-[#432D26]">
            <div>
              <span className="block text-[#3F6250] dark:text-[#A78D80]">Titular</span>
              <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                {license.holder || 'No especificado'}
              </span>
            </div>
            <div>
              <span className="block text-[#3F6250] dark:text-[#A78D80]">Emitida</span>
              <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                {formatFecha(license.issuedAt)}
              </span>
            </div>
            <div>
              <span className="block text-[#3F6250] dark:text-[#A78D80]">Vencimiento</span>
              <span className="font-mono-tabular font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                {license.plan === 'vitalicia'
                  ? 'Nunca (Vitalicia)'
                  : license.expiresAt
                    ? `${formatFecha(license.expiresAt)}${
                        license.daysRemaining !== null ? ` (${license.daysRemaining} d)` : ''
                      }`
                    : '—'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ID Machine + Código QR para escanear desde el celular */}
      <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4 dark:bg-[#221714] dark:border-[#432D26]">
        <div className="shrink-0 p-2 bg-white border border-[#CBEAD4] rounded-xl dark:border-[#432D26]">
          <QrCodeSvg value={license.machineId} size={compact ? 116 : 136} />
        </div>
        <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0E5A40] dark:text-[#E5BE73]">
            <Smartphone className="w-3.5 h-3.5" />
            <span>ID Machine de este equipo</span>
          </div>
          <div className="font-mono-tabular text-lg sm:text-xl font-extrabold tracking-wider text-[#0F291E] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl px-3.5 py-2 select-all dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6]">
            {license.machineId}
          </div>
          <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
            Escanea este QR o copia el ID Machine en tu aplicación móvil para generar la clave de activación.
          </p>
          <button
            type="button"
            onClick={() => void handleCopyMachineId()}
            className="v60-btn-secondary min-h-[38px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {copiedId ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                <span>ID copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar ID Machine</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Planes soportados */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {LICENSE_PLAN_OPTIONS.map((opt) => {
          const isCurrent = license.plan === opt.id && license.valid;
          return (
            <div
              key={opt.id}
              className={`rounded-xl px-2.5 py-2 border text-center transition-colors ${
                isCurrent
                  ? 'bg-[#0E5A40] border-[#0E5A40] text-white dark:bg-[#CE5A11] dark:border-[#CE5A11]'
                  : 'bg-[#ECF9F0] border-[#CBEAD4] text-[#0F291E] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6]'
              }`}
            >
              <span className="block text-xs font-bold leading-tight">{opt.label}</span>
              <span
                className={`block text-[10px] mt-0.5 ${
                  isCurrent ? 'text-white/90' : 'text-[#3F6250] dark:text-[#A78D80]'
                }`}
              >
                {opt.suggestedDays ? `${opt.suggestedDays} días` : 'Permanente'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Formulario de activación / renovación */}
      <form onSubmit={(e) => void handleActivate(e)} className="space-y-3">
        <div>
          <label
            htmlFor="license-key-input"
            className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
          >
            Activar o renovar con código de licencia
          </label>
          <textarea
            id="license-key-input"
            rows={3}
            value={licenseKeyInput}
            onChange={(e) => {
              setLicenseKeyInput(e.target.value);
              setFeedback(null);
            }}
            placeholder="Pega aquí el código generado por tu app móvil (ED2-... o C360L1....)"
            className="v60-input w-full text-xs font-mono-tabular px-3 py-2.5 break-all"
          />
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border flex items-start gap-2 ${
              feedback.tipo === 'ok'
                ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#047857] dark:bg-emerald-950/50 dark:border-emerald-700/60 dark:text-emerald-300'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]'
            }`}
          >
            {feedback.tipo === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.msg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={submitting || !licenseKeyInput.trim()}
            className="v60-btn-primary min-h-[44px] px-5 py-2 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 flex-1 sm:flex-initial"
          >
            <KeyRound className="w-4 h-4" />
            <span>{submitting ? 'Validando firma...' : 'Activar licencia'}</span>
          </button>

          {isAdmin && license.signingConfigured && (license.valid || license.status === 'expired' || license.status === 'invalid') && (
            !confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] inline-flex items-center gap-1.5 dark:text-[#FCA5A5] dark:border-[#CE1408]/45 dark:hover:bg-[#CE1408]/20"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Retirar licencia</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleClear()}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-[10px] dark:bg-[#CE1408]"
                >
                  Confirmar retiro
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-[#3F6250] dark:text-[#D8C3B0]"
                >
                  Cancelar
                </button>
              </div>
            )
          )}
        </div>
      </form>

      {/* Especificación técnica para conectar la app móvil generadora */}
      <div className="border border-[#CBEAD4] rounded-xl overflow-hidden dark:border-[#432D26]">
        <button
          type="button"
          onClick={() => setShowSpec((v) => !v)}
          className="w-full px-4 py-3 bg-[#ECF9F0] hover:bg-[#E3F6EA] flex items-center justify-between gap-2 text-left text-xs font-bold text-[#0F291E] dark:bg-[#2E1F1B] dark:hover:bg-[#2E1F1B]/80 dark:text-[#F8F1E6]"
        >
          <span className="inline-flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
            <span>Guía para conectar tu app móvil generadora</span>
          </span>
          {showSpec ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showSpec && (
          <div className="p-4 bg-white space-y-3 text-xs text-[#3F6250] dark:bg-[#221714] dark:text-[#D8C3B0]">
            <p>
              Modo activo en el servidor:{' '}
              <strong className="text-[#0F291E] dark:text-[#F8F1E6]">
                {license.signingMode === 'ed25519'
                  ? 'Ed25519 (clave pública configurada)'
                  : license.signingMode === 'hmac-sha256'
                    ? 'HMAC-SHA256 (clave secreta configurada)'
                    : 'Pendiente — agrega LICENSE_SECRET o LICENSE_PUBLIC_KEY en Secrets'}
              </strong>
            </p>
            <pre className="p-3 rounded-xl bg-[#ECF9F0] border border-[#CBEAD4] text-[11px] font-mono-tabular text-[#0F291E] overflow-x-auto whitespace-pre-wrap dark:bg-[#160F0D] dark:border-[#432D26] dark:text-[#E5BE73]">
              {mobileSpecText}
            </pre>
            <button
              type="button"
              onClick={() => void handleCopySpec()}
              className="v60-btn-secondary min-h-[38px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copiedSpec ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" />
                  <span>Especificación copiada</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar especificación técnica</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
