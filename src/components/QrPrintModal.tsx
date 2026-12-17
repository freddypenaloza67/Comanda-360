import { Printer, X } from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { Mesa } from '../types/restaurant';
import { getNombreMesa } from '../utils/formatters';

interface QrPrintModalProps {
  mesas: Mesa[];
  mesaSeleccionada: number | 'todas';
  onClose: () => void;
  onCambiarSeleccion: (val: number | 'todas') => void;
}

export function QrPrintModal({
  mesas,
  mesaSeleccionada,
  onClose,
  onCambiarSeleccion,
}: QrPrintModalProps) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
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
              const url = `${origin}/mesa/${mesa.numero}`;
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
                    <p className="font-mono-tabular text-[11px] text-[#78716C] mt-1">
                      /mesa/{mesa.numero}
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
