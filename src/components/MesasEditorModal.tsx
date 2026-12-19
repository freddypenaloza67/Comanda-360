import { useState } from 'react';
import { AlertTriangle, Check, Plus, Trash2, X } from 'lucide-react';
import { Mesa } from '../types/restaurant';
import { getNombreMesa } from '../utils/formatters';

interface MesasEditorModalProps {
  mesas: Mesa[];
  mesaInicialNumero?: number | null;
  onAgregarMesa: (datos?: { nombre?: string; zona?: string; capacidad?: number }) => Mesa;
  onActualizarMesa: (
    numero: number,
    cambios: { nombre?: string; zona?: string; capacidad?: number }
  ) => { ok: true } | { ok: false; error: string };
  onEliminarMesa: (numero: number) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}

const ZONAS_SUGERIDAS = [
  'Salón Principal',
  'Terraza',
  'Barra Alta',
  'Salón Privado',
  'Jardín',
];

export function MesasEditorModal({
  mesas,
  mesaInicialNumero,
  onAgregarMesa,
  onActualizarMesa,
  onEliminarMesa,
  onClose,
}: MesasEditorModalProps) {
  const [borradores, setBorradores] = useState<
    Record<number, { nombre: string; zona: string; capacidad: number }>
  >(() => {
    const map: Record<number, { nombre: string; zona: string; capacidad: number }> = {};
    for (const m of mesas) {
      map[m.numero] = {
        nombre: getNombreMesa(m),
        zona: m.zona,
        capacidad: m.capacidad,
      };
    }
    return map;
  });

  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevaZona, setNuevaZona] = useState('Salón Principal');
  const [nuevaCapacidad, setNuevaCapacidad] = useState(4);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoNumero, setGuardadoNumero] = useState<number | null>(null);

  const getDraft = (m: Mesa) =>
    borradores[m.numero] ?? {
      nombre: getNombreMesa(m),
      zona: m.zona,
      capacidad: m.capacidad,
    };

  const setDraftField = (
    numero: number,
    field: 'nombre' | 'zona' | 'capacidad',
    value: string | number
  ) => {
    setErrorMsg(null);
    setBorradores((prev) => {
      const base = prev[numero] ?? {
        nombre: `Mesa ${numero}`,
        zona: 'Salón Principal',
        capacidad: 4,
      };
      return {
        ...prev,
        [numero]: {
          ...base,
          [field]: value,
        },
      };
    });
  };

  const handleGuardarMesa = (m: Mesa) => {
    setErrorMsg(null);
    const draft = getDraft(m);
    const res = onActualizarMesa(m.numero, {
      nombre: draft.nombre,
      zona: draft.zona,
      capacidad: draft.capacidad,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setGuardadoNumero(m.numero);
    window.setTimeout(() => {
      setGuardadoNumero((cur) => (cur === m.numero ? null : cur));
    }, 1500);
  };

  const handleAgregar = () => {
    setErrorMsg(null);
    const creada = onAgregarMesa({
      nombre: nuevoNombre.trim() || undefined,
      zona: nuevaZona,
      capacidad: nuevaCapacidad,
    });
    setBorradores((prev) => ({
      ...prev,
      [creada.numero]: {
        nombre: getNombreMesa(creada),
        zona: creada.zona,
        capacidad: creada.capacidad,
      },
    }));
    setNuevoNombre('');
  };

  const handleEliminar = (numero: number) => {
    setErrorMsg(null);
    const res = onEliminarMesa(numero);
    if (!res.ok) {
      setErrorMsg(res.error);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-4 dark:bg-black/70">
      <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-[0_24px_56px_-16px_rgba(24,24,27,0.22),0_4px_12px_-2px_rgba(15,41,30,0.10)] dark:bg-[#221714] dark:backdrop-blur-none dark:border-[#432D26] dark:shadow-none">
        <div className="px-6 py-4 border-b border-[#CBEAD4] flex items-center justify-between gap-4 dark:border-[#432D26]">
          <div>
            <h2 className="text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Editar Mesas del Salón ({mesas.length})
            </h2>
            <p className="text-xs text-[#3F6250] dark:text-[#D8C3B0]">
              Cambia nombres, zonas o capacidad, y suma o quita mesas libremente
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#3F6250] hover:bg-[#ECF9F0] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B]"
            aria-label="Cerrar editor de mesas"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 bg-[#ECF9F0] dark:bg-[#2E1F1B]">
          {/* Agregar nueva mesa */}
          <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-3 shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
            <h3 className="text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">Sumar nueva mesa</h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Nombre de la mesa (opcional)
                </label>
                <input
                  type="text"
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder={`Ej: Terraza VIP o Mesa ${mesas.reduce((max, m) => Math.max(max, m.numero), 0) + 1}`}
                  maxLength={32}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Zona
                </label>
                <select
                  value={nuevaZona}
                  onChange={(e) => setNuevaZona(e.target.value)}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                >
                  {ZONAS_SUGERIDAS.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 flex items-center gap-2">
                <div className="w-20">
                  <label className="block text-[11px] font-medium text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Puestos
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={nuevaCapacidad}
                    onChange={(e) => setNuevaCapacidad(Math.max(1, Math.min(20, Number(e.target.value) || 2)))}
                    className="w-full font-mono-tabular text-xs px-2.5 py-2.5 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] text-center dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAgregar}
                  className="flex-1 min-h-[40px] mt-4 px-3 py-2 bg-[#0E5A40] text-white text-xs font-semibold rounded-xl hover:bg-[#0A422F] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Sumar</span>
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-xs text-[#B91C1C] flex items-start gap-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Lista editable de mesas */}
          <div className="space-y-2.5">
            {mesas.map((mesa) => {
              const draft = getDraft(mesa);
              const ocupada = mesa.estado === 'ocupada';
              const esDestacada = mesaInicialNumero === mesa.numero;
              const recienGuardada = guardadoNumero === mesa.numero;
              const tieneCambios =
                draft.nombre.trim() !== getNombreMesa(mesa) ||
                draft.zona.trim() !== mesa.zona ||
                draft.capacidad !== mesa.capacidad;

              return (
                <div
                  key={mesa.numero}
                  className={`bg-white dark:bg-[#221714] border rounded-xl p-3.5 transition-colors ${
 esDestacada
 ? 'border-[#7FD19C] dark:border-[#E5BE73]/45'
 : 'border-[#CBEAD4] dark:border-[#432D26]'
 }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-4">
                      <div className="flex items-center justify-between text-[11px] text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                        <span className="font-mono-tabular">QR /mesa/{mesa.numero}</span>
                        <span
                          className={
                            ocupada
                              ? 'text-[#92400E] font-semibold dark:text-[#E5BE73]'
                              : 'text-[#047857] font-semibold dark:text-[#E5BE73]'
                          }
                        >
                          {ocupada ? 'Ocupada' : 'Libre'}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={draft.nombre}
                        onChange={(e) => setDraftField(mesa.numero, 'nombre', e.target.value)}
                        placeholder={`Mesa ${mesa.numero}`}
                        maxLength={32}
                        className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] text-[#3F6250] mb-1 dark:text-[#D8C3B0]">Zona</label>
                      <input
                        type="text"
                        value={draft.zona}
                        onChange={(e) => setDraftField(mesa.numero, 'zona', e.target.value)}
                        list="zonas-salon-list"
                        maxLength={28}
                        className="w-full text-xs px-3 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] focus:outline-none focus:border-[#0E5A40] dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6] dark:focus:border-[#E5BE73]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#3F6250] mb-1 dark:text-[#D8C3B0]">Puestos</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={draft.capacidad}
                        onChange={(e) =>
                          setDraftField(
                            mesa.numero,
                            'capacidad',
                            Math.max(1, Math.min(20, Number(e.target.value) || 2))
                          )
                        }
                        className="w-full font-mono-tabular text-xs px-2.5 py-2 rounded-xl border border-[#CBEAD4] bg-[#ECF9F0] text-[#0F291E] text-center dark:border-[#432D26] dark:bg-[#2E1F1B] dark:text-[#F8F1E6]"
                      />
                    </div>

                    <div className="sm:col-span-3 flex items-center justify-end gap-2 sm:pt-4">
                      <button
                        type="button"
                        onClick={() => handleGuardarMesa(mesa)}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
 recienGuardada
 ? 'bg-[#0E5A40] text-white dark:bg-[#CE5A11]'
 : tieneCambios
 ? 'bg-[#0E5A40] text-white hover:bg-[#0A422F] dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]'
 : 'bg-[#ECF9F0] border border-[#CBEAD4] text-[#0F291E] hover:border-[#0E5A40]/60 dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73]'
 }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{recienGuardada ? 'Guardado' : 'Guardar'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={ocupada || mesas.length <= 1}
                        onClick={() => handleEliminar(mesa.numero)}
                        title={
                          mesas.length <= 1
                            ? 'Debe quedar al menos una mesa'
                            : ocupada
                              ? 'No se puede eliminar una mesa ocupada'
                              : `Eliminar ${getNombreMesa(mesa)}`
                        }
                        aria-label={`Eliminar ${getNombreMesa(mesa)}`}
                        className="w-9 h-9 flex items-center justify-center rounded-xl border border-[#CBEAD4] text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-35 disabled:cursor-not-allowed transition-colors dark:border-[#432D26] dark:text-[#FCA5A5] dark:hover:bg-[#CE1408]/25"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <datalist id="zonas-salon-list">
            {ZONAS_SUGERIDAS.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
      </div>
    </div>
  );
}
