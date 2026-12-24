import { useEffect } from 'react';
import { KeyRound, X } from 'lucide-react';
import { useLicense } from '../store/licenseStore';
import { LicensePanelContent } from './LicensePanelContent';

export function LicenseManagerModal() {
  const { modalOpen, closeModal } = useLicense();

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, closeModal]);

  if (!modalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto dark:bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-licencia"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-2xl w-full my-auto overflow-hidden shadow-[0_20px_44px_-14px_rgba(15,41,30,0.22),0_4px_12px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-2xl">
        <div className="px-5 py-4 border-b border-[#CBEAD4] bg-[#ECF9F0] flex items-center justify-between gap-3 dark:border-[#432D26] dark:bg-[#160F0D]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0E5A40] text-white flex items-center justify-center shrink-0 dark:bg-[#CE5A11]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="titulo-modal-licencia"
                className="font-display text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]"
              >
                Licencia e ID Machine
              </h2>
              <p className="text-xs text-[#3F6250] truncate dark:text-[#D8C3B0]">
                Planes Demo, Un mes, Semestral, Anual y Vitalicia
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="w-9 h-9 flex items-center justify-center rounded-[10px] border border-[#CBEAD4] bg-white text-[#3F6250] hover:bg-[#E3F6EA] hover:text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B] dark:hover:text-[#F8F1E6]"
            aria-label="Cerrar ventana de licencia"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto">
          <LicensePanelContent compact />
        </div>
      </div>
    </div>
  );
}
