import { UtensilsCrossed } from 'lucide-react';
import { ThemeToggleButton } from '../store/themeStore';
import { BrandLogo } from './BrandLogo';
import { LicensePanelContent } from './LicensePanelContent';

interface LicenseGateViewProps {
  onNavigate?: (path: string) => void;
}

export function LicenseGateView({ onNavigate }: LicenseGateViewProps) {
  return (
    <div className="min-h-screen text-[#0F291E] dark:bg-[#160F0D] dark:text-[#F8F1E6] flex flex-col items-center justify-center p-4 sm:p-6 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggleButton />
      </div>

      <div className="w-full max-w-2xl v60-glass rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-[#CBEAD4] pb-5 dark:border-[#432D26]">
          <BrandLogo variant="mark" className="w-16 h-16 shrink-0" />
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Activación de Licencia
            </h1>
            <p className="text-xs sm:text-sm text-[#3F6250] dark:text-[#D8C3B0]">
              Genera una clave válida para este ID Machine desde tu aplicación móvil (Demo, Un mes, Semestral, Anual o Vitalicia).
            </p>
          </div>
        </div>

        <LicensePanelContent />

        {onNavigate && (
          <div className="pt-3 border-t border-[#CBEAD4] dark:border-[#432D26] flex items-center justify-between text-xs text-[#3F6250] dark:text-[#A78D80]">
            <span>¿Solo necesitas revisar el menú?</span>
            <button
              type="button"
              onClick={() => onNavigate('/mesa/1')}
              className="font-semibold text-[#0E5A40] dark:text-[#E5BE73] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Ver Carta QR</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
