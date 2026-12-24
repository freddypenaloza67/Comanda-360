import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Globe,
  ImagePlus,
  Instagram,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  ReceiptText,
  Save,
  Settings,
  Trash2,
} from 'lucide-react';
import { LicensePanelContent } from '../components/LicensePanelContent';
import { OperationalHeader } from '../components/OperationalHeader';
import { useAuth } from '../store/authStore';
import { useBusinessConfig } from '../store/businessConfigStore';
import { useLicense } from '../store/licenseStore';
import type { BusinessConfigInput } from '../types/config';

type ConfigTab = 'negocio' | 'licencia';

interface ConfiguracionViewProps {
  initialTab?: ConfigTab;
  onNavigate: (path: string) => void;
}

const EMPTY_FORM: BusinessConfigInput = {
  nombreComercial: '',
  razonSocial: '',
  rif: '',
  logoDataUrl: null,
  eslogan: '',
  direccion: '',
  telefono: '',
  correo: '',
  instagram: '',
  sitioWeb: '',
  mensajePieTicket: '¡Gracias por su visita!',
};

const MAX_LOGO_SIZE_BYTES = 480 * 1024;
const ALLOWED_INPUT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  return Math.floor(((dataUrl.length - comma - 1) * 3) / 4);
}

async function processLogoFile(file: File): Promise<string> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error('Formato no permitido. Selecciona una imagen PNG, JPG o WEBP.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });

  // Cargar imagen en memoria para redimensionar si es grande y optimizar para pantalla y ticket térmico
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('La imagen no se pudo decodificar.'));
    el.src = rawDataUrl;
  });

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const targetW = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const targetH = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  // Si ya es pequeña y está dentro del límite, conservarla tal cual
  if (scale === 1 && estimateDataUrlBytes(rawDataUrl) <= MAX_LOGO_SIZE_BYTES) {
    return rawDataUrl;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar el logo en este navegador.');
  }
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Intentar PNG primero para mantener transparencia; si supera el límite, usar WEBP/JPEG
  const preferPng = file.type === 'image/png';
  if (preferPng) {
    const pngUrl = canvas.toDataURL('image/png');
    if (estimateDataUrlBytes(pngUrl) <= MAX_LOGO_SIZE_BYTES) return pngUrl;
  }

  const webpUrl = canvas.toDataURL('image/webp', 0.88);
  if (webpUrl.startsWith('data:image/webp;') && estimateDataUrlBytes(webpUrl) <= MAX_LOGO_SIZE_BYTES) {
    return webpUrl;
  }

  const jpgCanvas = document.createElement('canvas');
  jpgCanvas.width = targetW;
  jpgCanvas.height = targetH;
  const jctx = jpgCanvas.getContext('2d');
  if (!jctx) throw new Error('No se pudo comprimir el logo.');
  jctx.fillStyle = '#FFFFFF';
  jctx.fillRect(0, 0, targetW, targetH);
  jctx.drawImage(img, 0, 0, targetW, targetH);
  const jpgUrl = jpgCanvas.toDataURL('image/jpeg', 0.86);
  if (estimateDataUrlBytes(jpgUrl) <= MAX_LOGO_SIZE_BYTES) return jpgUrl;

  throw new Error('La imagen sigue siendo muy pesada (máx. 500 KB). Prueba con un logo más simple.');
}

export function ConfiguracionView({
  initialTab = 'negocio',
  onNavigate,
}: ConfiguracionViewProps) {
  const { config, loading, saveConfig } = useBusinessConfig();
  const { license } = useLicense();
  const { token } = useAuth();

  const [activeTab, setActiveTab] = useState<ConfigTab>(initialTab);
  const [form, setForm] = useState<BusinessConfigInput>(EMPTY_FORM);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [processingLogo, setProcessingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const licenseNeedsAttention =
    !license ||
    license.status === 'expiring' ||
    license.status === 'unconfigured' ||
    !license.valid;

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!config || dirty) return;
    setForm({
      nombreComercial: config.nombreComercial,
      razonSocial: config.razonSocial,
      rif: config.rif,
      logoDataUrl: config.logoDataUrl,
      eslogan: config.eslogan,
      direccion: config.direccion,
      telefono: config.telefono,
      correo: config.correo,
      instagram: config.instagram,
      sitioWeb: config.sitioWeb,
      mensajePieTicket: config.mensajePieTicket,
    });
  }, [config, dirty]);

  const updateField = <K extends keyof BusinessConfigInput>(
    field: K,
    value: BusinessConfigInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
    setFeedback(null);
  };

  const handleSelectTab = (tab: ConfigTab) => {
    setActiveTab(tab);
    const targetPath = tab === 'licencia' ? '/configuracion/licencia' : '/configuracion';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState({}, '', targetPath);
    }
  };

  const handleLogoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setProcessingLogo(true);
    try {
      const processed = await processLogoFile(file);
      updateField('logoDataUrl', processed);
    } catch (err) {
      setFeedback({
        tipo: 'err',
        msg: err instanceof Error ? err.message : 'No se pudo cargar la imagen del logo.',
      });
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      setFeedback({ tipo: 'err', msg: 'Tu sesión expiró. Inicia sesión nuevamente.' });
      return;
    }
    if (!form.nombreComercial.trim()) {
      setFeedback({
        tipo: 'err',
        msg: 'Ingresa el nombre comercial del restaurante.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const res = await saveConfig(token, {
      ...form,
      nombreComercial: form.nombreComercial.trim(),
      razonSocial: form.razonSocial.trim(),
      rif: form.rif.trim().toUpperCase(),
      eslogan: form.eslogan.trim(),
      direccion: form.direccion.trim(),
      telefono: form.telefono.trim(),
      correo: form.correo.trim(),
      instagram: form.instagram.trim(),
      sitioWeb: form.sitioWeb.trim(),
      mensajePieTicket: form.mensajePieTicket.trim() || '¡Gracias por su visita!',
    });
    setSaving(false);

    if (!res.ok) {
      setFeedback({ tipo: 'err', msg: res.error });
      return;
    }

    setDirty(false);
    setFeedback({
      tipo: 'ok',
      msg: 'Información del negocio guardada correctamente. Ya se aplica en el encabezado y las facturas.',
    });
  };

  return (
    <div className="min-h-screen text-[#0F291E] dark:bg-[#160F0D] dark:text-[#F8F1E6]">
      <OperationalHeader activePath="/configuracion" onNavigate={onNavigate} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Encabezado del módulo */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0E5A40] dark:text-[#E5BE73]">
              <Settings className="w-4 h-4" />
              <span>Administración del sistema</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F291E] dark:text-[#F8F1E6] leading-tight">
              Configuración
            </h1>
            <p className="text-sm text-[#3F6250] dark:text-[#D8C3B0]">
              Gestiona la identidad fiscal del restaurante, el logo para tus facturas y la licencia del equipo.
            </p>
          </div>

          {/* Pestañas */}
          <div
            role="tablist"
            aria-label="Secciones de configuración"
            className="inline-flex p-1 rounded-2xl bg-white border border-[#CBEAD4] shadow-[0_2px_10px_-4px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'negocio'}
              onClick={() => handleSelectTab('negocio')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'negocio'
                  ? 'bg-[#0E5A40] text-white shadow-sm dark:bg-[#CE5A11] dark:text-white'
                  : 'text-[#3F6250] hover:text-[#0F291E] hover:bg-[#ECF9F0] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B] dark:hover:text-[#F8F1E6]'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Negocio</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'licencia'}
              onClick={() => handleSelectTab('licencia')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'licencia'
                  ? 'bg-[#0E5A40] text-white shadow-sm dark:bg-[#CE5A11] dark:text-white'
                  : 'text-[#3F6250] hover:text-[#0F291E] hover:bg-[#ECF9F0] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B] dark:hover:text-[#F8F1E6]'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              <span>Licencia</span>
              {licenseNeedsAttention && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    license?.status === 'expiring' || license?.status === 'unconfigured'
                      ? 'bg-[#F59E0B]'
                      : 'bg-[#DC2626]'
                  }`}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>

        {/* Contenido Tab 1: Negocio */}
        {activeTab === 'negocio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="lg:col-span-8 v60-glass rounded-2xl p-5 sm:p-6 space-y-6"
            >
              {loading && !config ? (
                <div className="py-10 text-center text-sm text-[#3F6250] dark:text-[#D8C3B0]">
                  Cargando información del restaurante...
                </div>
              ) : (
                <>
                  {/* Bloque Logo e identidad */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 border-b border-[#CBEAD4] pb-2.5 dark:border-[#432D26]">
                      <ImagePlus className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                      <h2 className="font-display text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Identidad y logo del restaurante
                      </h2>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 bg-[#ECF9F0] border border-[#CBEAD4] rounded-2xl p-4 dark:bg-[#2E1F1B] dark:border-[#432D26]">
                      <div className="w-24 h-24 shrink-0 rounded-2xl bg-white border border-dashed border-[#A7DFB9] flex items-center justify-center overflow-hidden p-2 shadow-xs dark:border-[#432D26] dark:bg-[#221714]">
                        {form.logoDataUrl ? (
                          <img
                            src={form.logoDataUrl}
                            alt="Logo del negocio"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 text-[#3F6250] dark:text-[#A78D80]">
                            <Building2 className="w-7 h-7 opacity-60" />
                            <span className="text-[9px] font-bold uppercase tracking-wider">
                              Tu logo
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
                        <p className="text-xs font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          Logo de tu negocio (junto a Comanda 360 y en facturas)
                        </p>
                        <p className="text-[11px] text-[#3F6250] leading-relaxed dark:text-[#D8C3B0]">
                          Sube una imagen PNG, JPG o WEBP (se optimiza automáticamente hasta 512 px). Se mostrará a la derecha de <strong>Comanda 360</strong> en el encabezado y en el tope de tus facturas térmicas.
                        </p>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => void handleLogoChange(e)}
                        />
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <button
                            type="button"
                            disabled={processingLogo}
                            onClick={() => fileInputRef.current?.click()}
                            className="v60-btn-secondary min-h-[38px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>
                              {processingLogo
                                ? 'Procesando...'
                                : form.logoDataUrl
                                  ? 'Cambiar logo'
                                  : 'Subir logo'}
                            </span>
                          </button>

                          {form.logoDataUrl && (
                            <button
                              type="button"
                              onClick={() => updateField('logoDataUrl', null)}
                              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] inline-flex items-center gap-1.5 dark:text-[#FCA5A5] dark:border-[#CE1408]/45 dark:hover:bg-[#CE1408]/20"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Quitar logo</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Bloque Datos fiscales */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 border-b border-[#CBEAD4] pb-2.5 dark:border-[#432D26]">
                      <Building2 className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                      <h2 className="font-display text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Datos fiscales y comerciales
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="cfg-nombre-comercial"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          Nombre comercial *
                        </label>
                        <input
                          id="cfg-nombre-comercial"
                          type="text"
                          maxLength={80}
                          required
                          value={form.nombreComercial}
                          onChange={(e) => updateField('nombreComercial', e.target.value)}
                          placeholder="Ej. Restaurante Los Cocos"
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-rif"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          RIF
                        </label>
                        <input
                          id="cfg-rif"
                          type="text"
                          maxLength={30}
                          value={form.rif}
                          onChange={(e) => updateField('rif', e.target.value.toUpperCase())}
                          placeholder="Ej. J-50482910-4"
                          className="v60-input w-full h-11 px-3 text-sm font-mono-tabular uppercase"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cfg-razon-social"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          Razón social / Nombre fiscal
                        </label>
                        <input
                          id="cfg-razon-social"
                          type="text"
                          maxLength={120}
                          value={form.razonSocial}
                          onChange={(e) => updateField('razonSocial', e.target.value)}
                          placeholder="Ej. Inversiones Los Cocos, C.A."
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cfg-eslogan"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          Eslogan o subtítulo
                        </label>
                        <input
                          id="cfg-eslogan"
                          type="text"
                          maxLength={80}
                          value={form.eslogan}
                          onChange={(e) => updateField('eslogan', e.target.value)}
                          placeholder="Ej. Cocina venezolana, brasas y café"
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* Bloque Contacto y ubicación */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 border-b border-[#CBEAD4] pb-2.5 dark:border-[#432D26]">
                      <MapPin className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                      <h2 className="font-display text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Ubicación y contacto
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cfg-direccion"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          Dirección fiscal / del local
                        </label>
                        <textarea
                          id="cfg-direccion"
                          rows={2}
                          maxLength={220}
                          value={form.direccion}
                          onChange={(e) => updateField('direccion', e.target.value)}
                          placeholder="Ej. Av. Principal, Centro Comercial El Parque, Local 4, Caracas"
                          className="v60-input w-full px-3 py-2.5 text-sm resize-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-telefono"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#0E5A40] dark:text-[#E5BE73]" />
                            <span>Teléfono / WhatsApp</span>
                          </span>
                        </label>
                        <input
                          id="cfg-telefono"
                          type="text"
                          maxLength={40}
                          value={form.telefono}
                          onChange={(e) => updateField('telefono', e.target.value)}
                          placeholder="Ej. 0412-555-3600"
                          className="v60-input w-full h-11 px-3 text-sm font-mono-tabular"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-correo"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-[#0E5A40] dark:text-[#E5BE73]" />
                            <span>Correo electrónico</span>
                          </span>
                        </label>
                        <input
                          id="cfg-correo"
                          type="email"
                          maxLength={120}
                          value={form.correo}
                          onChange={(e) => updateField('correo', e.target.value)}
                          placeholder="Ej. contacto@restaurante.com"
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-instagram"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Instagram className="w-3.5 h-3.5 text-[#0E5A40] dark:text-[#E5BE73]" />
                            <span>Instagram</span>
                          </span>
                        </label>
                        <input
                          id="cfg-instagram"
                          type="text"
                          maxLength={80}
                          value={form.instagram}
                          onChange={(e) => updateField('instagram', e.target.value)}
                          placeholder="Ej. @loscocosrest"
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cfg-web"
                          className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-[#0E5A40] dark:text-[#E5BE73]" />
                            <span>Sitio web</span>
                          </span>
                        </label>
                        <input
                          id="cfg-web"
                          type="text"
                          maxLength={160}
                          value={form.sitioWeb}
                          onChange={(e) => updateField('sitioWeb', e.target.value)}
                          placeholder="Ej. www.loscocos.com"
                          className="v60-input w-full h-11 px-3 text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* Bloque Ticket / Factura */}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 border-b border-[#CBEAD4] pb-2.5 dark:border-[#432D26]">
                      <ReceiptText className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                      <h2 className="font-display text-base font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        Facturas y tickets térmicos
                      </h2>
                    </div>

                    <div>
                      <label
                        htmlFor="cfg-pie-ticket"
                        className="block text-xs font-bold text-[#0F291E] mb-1.5 dark:text-[#F8F1E6]"
                      >
                        Mensaje al pie de la factura
                      </label>
                      <input
                        id="cfg-pie-ticket"
                        type="text"
                        maxLength={160}
                        value={form.mensajePieTicket}
                        onChange={(e) => updateField('mensajePieTicket', e.target.value)}
                        placeholder="Ej. ¡Gracias por su visita! Síguenos en @loscocosrest"
                        className="v60-input w-full h-11 px-3 text-sm"
                      />
                    </div>
                  </section>

                  {feedback && (
                    <div
                      className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-start gap-2 ${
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

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#CBEAD4] dark:border-[#432D26]">
                    <span className="text-xs text-[#3F6250] dark:text-[#A78D80]">
                      {dirty
                        ? 'Tienes cambios sin guardar.'
                        : 'Todos los cambios están guardados.'}
                    </span>
                    <button
                      type="submit"
                      disabled={saving || processingLogo}
                      className="v60-btn-primary min-h-[44px] px-6 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
                    </button>
                  </div>
                </>
              )}
            </form>

            {/* Vista previa en vivo del ticket / identidad */}
            <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
              <div className="v60-glass rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                    Vista previa en factura térmica
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#2E1F1B] dark:text-[#E5BE73]">
                    En vivo
                  </span>
                </div>

                <div className="bg-[#D7EFE0] border border-[#CBEAD4] rounded-xl p-4 flex justify-center dark:bg-[#160F0D] dark:border-[#432D26]">
                  <div className="w-full max-w-[240px] bg-white text-black border border-dashed border-black p-4 font-semibold text-[11px] leading-snug space-y-2 shadow-sm">
                    <div className="text-center space-y-1 pb-2 border-b-[1.5px] border-dashed border-black">
                      {form.logoDataUrl && (
                        <img
                          src={form.logoDataUrl}
                          alt="Vista previa logo térmico"
                          className="w-16 h-16 mx-auto object-contain grayscale contrast-200 mb-1"
                        />
                      )}
                      <p className="font-extrabold text-[13px] uppercase tracking-tight break-words">
                        {form.nombreComercial || 'Comanda 360'}
                      </p>
                      {form.razonSocial.trim() && (
                        <p className="text-[10px] font-bold break-words">
                          {form.razonSocial.trim()}
                        </p>
                      )}
                      {form.rif.trim() && (
                        <p className="text-[10.5px] font-extrabold font-mono-tabular">
                          RIF: {form.rif.trim().toUpperCase()}
                        </p>
                      )}
                      {form.direccion.trim() && (
                        <p className="text-[9.5px] font-semibold break-words">
                          {form.direccion.trim()}
                        </p>
                      )}
                      {form.telefono.trim() && (
                        <p className="text-[9.5px] font-semibold font-mono-tabular">
                          Tel: {form.telefono.trim()}
                        </p>
                      )}
                      <p className="font-extrabold text-[11px] pt-1">FACTURA DE VENTA</p>
                    </div>

                    <div className="space-y-0.5 text-[10px] py-1 border-b-[1.5px] border-dashed border-black">
                      <div className="flex justify-between">
                        <span>N.°:</span>
                        <span className="font-bold">C360-101</span>
                      </div>
                      <div className="flex justify-between">
                        <span>1x Almuerzo del día</span>
                        <span className="font-bold">$12.00</span>
                      </div>
                    </div>

                    <div className="text-center space-y-0.5 pt-0.5">
                      <p className="font-extrabold text-[10.5px] break-words">
                        {form.mensajePieTicket.trim() || '¡Gracias por su visita!'}
                      </p>
                      {form.instagram.trim() && (
                        <p className="text-[9.5px] font-semibold">{form.instagram.trim()}</p>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-[#3F6250] leading-relaxed dark:text-[#D8C3B0]">
                  Al guardar, estos datos se aplicarán automáticamente en el encabezado del sistema, en la impresión térmica (55–80 mm) y en las facturas PNG que envías por WhatsApp o correo.
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Contenido Tab 2: Licencia */}
        {activeTab === 'licencia' && (
          <section className="max-w-3xl v60-glass rounded-2xl p-5 sm:p-6">
            <LicensePanelContent />
          </section>
        )}
      </main>
    </div>
  );
}
