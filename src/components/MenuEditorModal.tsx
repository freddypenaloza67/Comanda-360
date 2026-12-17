import { useRef, useState } from 'react';
import { AlertTriangle, Check, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { AreaDespacho, CategoriaMenu, MenuItem } from '../types/restaurant';
import {
  AREA_DESPACHO_LABELS,
  CATEGORIAS_LABELS,
  formatBs,
  formatUsd,
  usdToBs,
} from '../utils/formatters';

interface MenuEditorModalProps {
  menu: MenuItem[];
  tasaBcv: number;
  productoInicialId?: string | null;
  onAgregarProducto: (producto: {
    nombre: string;
    categoria: CategoriaMenu;
    areaDespacho: AreaDespacho;
    descripcion?: string;
    precioUsd: number;
    tiempoPrepMin?: number;
    imagenUrl?: string;
    agotado?: boolean;
  }) => { ok: true; menuItem?: MenuItem } | { ok: false; error: string };
  onActualizarProducto: (
    menuItemId: string,
    cambios: {
      nombre?: string;
      categoria?: CategoriaMenu;
      areaDespacho?: AreaDespacho;
      descripcion?: string;
      precioUsd?: number;
      tiempoPrepMin?: number;
      imagenUrl?: string;
      agotado?: boolean;
    }
  ) => { ok: true; menuItem?: MenuItem } | { ok: false; error: string };
  onEliminarProducto: (menuItemId: string) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}

const CATEGORIAS_OPCIONES: CategoriaMenu[] = [
  'entradas',
  'platos_fuertes',
  'postres',
  'bebidas',
];

const AREAS_OPCIONES: AreaDespacho[] = ['cocina', 'mostrador', 'nevera'];

export function MenuEditorModal({
  menu,
  tasaBcv,
  productoInicialId,
  onAgregarProducto,
  onActualizarProducto,
  onEliminarProducto,
  onClose,
}: MenuEditorModalProps) {
  const productoInicial = productoInicialId
    ? menu.find((m) => m.id === productoInicialId) ?? null
    : null;

  const [editandoId, setEditandoId] = useState<string | null>(productoInicial?.id ?? null);
  const [nombre, setNombre] = useState(productoInicial?.nombre ?? '');
  const [categoria, setCategoria] = useState<CategoriaMenu>(
    productoInicial?.categoria ?? 'platos_fuertes'
  );
  const [areaDespacho, setAreaDespacho] = useState<AreaDespacho>(
    productoInicial?.areaDespacho ?? 'cocina'
  );
  const [precioUsdStr, setPrecioUsdStr] = useState(
    productoInicial ? String(productoInicial.precioUsd) : ''
  );
  const [tiempoPrepStr, setTiempoPrepStr] = useState(
    productoInicial ? String(productoInicial.tiempoPrepMin) : '12'
  );
  const [descripcion, setDescripcion] = useState(productoInicial?.descripcion ?? '');
  const [imagenUrl, setImagenUrl] = useState(productoInicial?.imagenUrl ?? '');
  const [agotado, setAgotado] = useState(productoInicial?.agotado ?? false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [procesandoImagen, setProcesandoImagen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exitoMsg, setExitoMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const esRutaLocalSistema = (valor: string): boolean => {
    const v = valor.trim();
    if (!v) return false;
    return (
      /^[a-zA-Z]:[\\/]/.test(v) ||
      /^\\\\/.test(v) ||
      /^file:\/\//i.test(v) ||
      /^\/(Users|home)\//i.test(v)
    );
  };

  const leerYComprimirImagen = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl) {
          reject(new Error('Archivo de imagen vacío.'));
          return;
        }
        const img = new Image();
        img.onerror = () => {
          // Si no se puede decodificar en canvas pero es data URL de imagen pequeña, usar directo
          if (rawDataUrl.length <= 450_000) {
            resolve(rawDataUrl);
          } else {
            reject(new Error('Formato de imagen no compatible con el navegador.'));
          }
        };
        img.onload = () => {
          const maxDim = 720;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#FAF9F6';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleSeleccionarArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setExitoMsg(null);
    setProcesandoImagen(true);
    try {
      const optimizedDataUrl = await leerYComprimirImagen(file);
      setImagenUrl(optimizedDataUrl);
      setExitoMsg(`Imagen "${file.name}" cargada y lista para guardar.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar la imagen.');
    } finally {
      setProcesandoImagen(false);
    }
  };

  const cargarFormularioNuevo = () => {
    setEditandoId(null);
    setNombre('');
    setCategoria('platos_fuertes');
    setAreaDespacho('cocina');
    setPrecioUsdStr('');
    setTiempoPrepStr('12');
    setDescripcion('');
    setImagenUrl('');
    setAgotado(false);
    setConfirmarEliminar(false);
    setErrorMsg(null);
    setExitoMsg(null);
  };

  const cargarProducto = (item: MenuItem) => {
    setEditandoId(item.id);
    setNombre(item.nombre);
    setCategoria(item.categoria);
    setAreaDespacho(item.areaDespacho);
    setPrecioUsdStr(String(item.precioUsd));
    setTiempoPrepStr(String(item.tiempoPrepMin));
    setDescripcion(item.descripcion);
    setImagenUrl(item.imagenUrl ?? '');
    setAgotado(item.agotado);
    setConfirmarEliminar(false);
    setErrorMsg(null);
    setExitoMsg(null);
  };

  const precioUsdNum = Number(precioUsdStr.replace(',', '.'));
  const precioBsPreview =
    Number.isFinite(precioUsdNum) && precioUsdNum > 0 ? usdToBs(precioUsdNum, tasaBcv) : 0;

  const handleGuardar = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setExitoMsg(null);

    if (!nombre.trim()) {
      setErrorMsg('Escribe el nombre del producto.');
      return;
    }
    if (!Number.isFinite(precioUsdNum) || precioUsdNum <= 0) {
      setErrorMsg('Ingresa un precio válido en USD mayor que 0.');
      return;
    }
    if (esRutaLocalSistema(imagenUrl)) {
      setErrorMsg(
        'Una ruta local (como C:\\...) no se puede mostrar en el navegador ni en teléfonos. Usa el botón "Subir imagen" para cargarla.'
      );
      return;
    }
    const tiempoPrepMin = Math.max(0, Math.min(180, Math.round(Number(tiempoPrepStr) || 0)));

    if (editandoId) {
      const res = onActualizarProducto(editandoId, {
        nombre: nombre.trim(),
        categoria,
        areaDespacho,
        descripcion: descripcion.trim(),
        precioUsd: precioUsdNum,
        tiempoPrepMin,
        imagenUrl: imagenUrl.trim(),
        agotado,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setExitoMsg(`"${nombre.trim()}" actualizado correctamente.`);
    } else {
      const res = onAgregarProducto({
        nombre: nombre.trim(),
        categoria,
        areaDespacho,
        descripcion: descripcion.trim(),
        precioUsd: precioUsdNum,
        tiempoPrepMin,
        imagenUrl: imagenUrl.trim(),
        agotado,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setExitoMsg(`"${nombre.trim()}" agregado a la carta.`);
      if (res.menuItem) {
        setEditandoId(res.menuItem.id);
      }
    }
  };

  const handleEliminar = () => {
    if (!editandoId) return;
    if (!confirmarEliminar) {
      setConfirmarEliminar(true);
      return;
    }
    const res = onEliminarProducto(editandoId);
    if (!res.ok) {
      setErrorMsg(res.error);
      setConfirmarEliminar(false);
      return;
    }
    cargarFormularioNuevo();
    setExitoMsg('Producto eliminado de la carta.');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1C1917]">
              Gestionar Productos de la Carta ({menu.length})
            </h2>
            <p className="text-xs text-[#57534E]">
              Agrega platos nuevos, edita precios en USD, cambia su área o elimínalos de la carta
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#57534E] hover:bg-[#FAF9F6]"
            aria-label="Cerrar editor de carta"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden">
          {/* Lista lateral de productos */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-[#E4E0D8] bg-[#FAF9F6] flex flex-col max-h-[260px] md:max-h-none overflow-hidden">
            <div className="p-3 border-b border-[#E4E0D8]">
              <button
                type="button"
                onClick={cargarFormularioNuevo}
                className={`w-full min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 ${
                  editandoId === null
                    ? 'bg-[#B45309] text-white'
                    : 'bg-white border border-[#E4E0D8] text-[#1C1917] hover:border-[#B45309]'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo producto</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#EFECE6] p-2">
              {menu.map((item) => {
                const activo = editandoId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => cargarProducto(item)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors ${
                      activo ? 'bg-amber-50 border border-amber-300' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold truncate ${
                          item.agotado ? 'text-[#78716C] line-through' : 'text-[#1C1917]'
                        }`}
                      >
                        {item.nombre}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#1C1917] shrink-0">
                        {formatUsd(item.precioUsd)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#78716C] mt-0.5">
                      <span>{CATEGORIAS_LABELS[item.categoria]}</span>
                      <span>{formatBs(usdToBs(item.precioUsd, tasaBcv))}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Formulario de creación / edición */}
          <form onSubmit={handleGuardar} className="md:col-span-7 p-5 sm:p-6 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1C1917]">
                {editandoId ? 'Editar producto' : 'Agregar nuevo producto'}
              </h3>
              {editandoId && (
                <button
                  type="button"
                  onClick={handleEliminar}
                  disabled={menu.length <= 1}
                  className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 disabled:opacity-40 ${
                    confirmarEliminar
                      ? 'bg-[#DC2626] text-white border-[#DC2626]'
                      : 'bg-white text-[#DC2626] border-red-200 hover:bg-red-50'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{confirmarEliminar ? 'Confirmar eliminación' : 'Eliminar'}</span>
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {exitoMsg && (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 text-xs text-[#166534]">
                {exitoMsg}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                Nombre del producto *
              </label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej: Cachapa con Queso de Mano"
                maxLength={64}
                className="w-full text-sm px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Categoría
                </label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value as CategoriaMenu)}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917]"
                >
                  {CATEGORIAS_OPCIONES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORIAS_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Área de despacho
                </label>
                <select
                  value={areaDespacho}
                  onChange={(e) => {
                    const nextArea = e.target.value as AreaDespacho;
                    setAreaDespacho(nextArea);
                    if (nextArea === 'nevera' && !editandoId) setTiempoPrepStr('0');
                  }}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917]"
                >
                  {AREAS_OPCIONES.map((area) => (
                    <option key={area} value={area}>
                      {AREA_DESPACHO_LABELS[area]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Precio en USD ($) *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={precioUsdStr}
                  onChange={(e) => setPrecioUsdStr(e.target.value)}
                  placeholder="Ej: 8.50"
                  className="w-full font-mono-tabular text-sm px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
                <p className="text-[11px] text-[#78716C] mt-1 font-mono-tabular">
                  Equivalente BCV: <strong className="text-[#1C1917]">{formatBs(precioBsPreview)}</strong>
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Tiempo de preparación (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={tiempoPrepStr}
                  onChange={(e) => setTiempoPrepStr(e.target.value)}
                  className="w-full font-mono-tabular text-sm px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
                <p className="text-[11px] text-[#78716C] mt-1">
                  Usa 0 min para productos listos en nevera o mostrador.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                Descripción para la carta
              </label>
              <textarea
                rows={2}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Describe brevemente los ingredientes o presentación..."
                maxLength={200}
                className="w-full text-xs px-3 py-2 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-[#57534E]">
                Imagen del producto (opcional)
              </label>

              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]">
                {imagenUrl && !esRutaLocalSistema(imagenUrl) ? (
                  <img
                    src={imagenUrl}
                    alt="Vista previa"
                    className="w-14 h-14 rounded-lg object-cover border border-[#E4E0D8] shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg border border-dashed border-[#D6D3CD] bg-white flex items-center justify-center text-[#A8A29E] shrink-0">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                )}

                <div className="flex-1 min-w-[180px] space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.jfif"
                      onChange={handleSeleccionarArchivo}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={procesandoImagen}
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[34px] px-3 py-1.5 text-xs font-semibold bg-[#1C1917] text-white rounded-lg hover:bg-[#44403C] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{procesandoImagen ? 'Procesando...' : 'Subir imagen desde tu equipo'}</span>
                    </button>

                    {imagenUrl && (
                      <button
                        type="button"
                        onClick={() => setImagenUrl('')}
                        className="min-h-[34px] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] bg-white border border-red-200 rounded-lg hover:bg-red-50"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#78716C]">
                    Acepta .jfif, .jpg, .png o .webp desde PC o teléfono, o pega una URL web abajo:
                  </p>
                </div>
              </div>

              <input
                type="text"
                value={imagenUrl.startsWith('data:image/') ? '' : imagenUrl}
                onChange={(e) => setImagenUrl(e.target.value)}
                placeholder={
                  imagenUrl.startsWith('data:image/')
                    ? 'Imagen cargada desde tu equipo (lista para guardar)'
                    : 'https://... (opcional; si queda vacío usa ilustración editorial)'
                }
                className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
              />

              {esRutaLocalSistema(imagenUrl) && (
                <p className="text-[11px] text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                  Las rutas locales de Windows/Mac (como <span className="font-mono-tabular">C:\...</span>) no son accesibles desde el navegador ni desde los teléfonos. Pulsa <strong>Subir imagen desde tu equipo</strong> arriba para seleccionar ese archivo.
                </p>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={agotado}
                onChange={(e) => setAgotado(e.target.checked)}
                className="rounded border-[#E4E0D8] text-[#B45309] focus:ring-[#B45309]"
              />
              <span>Marcar inicialmente como agotado</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFECE6]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
              >
                Cerrar
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] transition-colors inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{editandoId ? 'Guardar cambios' : 'Agregar a la carta'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
