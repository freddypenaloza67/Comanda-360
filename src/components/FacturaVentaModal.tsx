import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  Printer,
  ReceiptText,
  Share2,
  X,
} from 'lucide-react';
import { useBusinessConfig } from '../store/businessConfigStore';
import type { DatosPagoMovil, Mesa, MetodoPago, Pedido } from '../types/restaurant';
import {
  renderFacturaToPng,
  type FacturaImagenResult,
  type TicketFontStyle,
} from '../utils/facturaImagen';
import {
  formatBs,
  formatHora,
  formatTasaBcv,
  formatUsd,
  getNombreMesa,
  getValorUsdSeguro,
  METODO_PAGO_LABELS,
  usdToBs,
} from '../utils/formatters';

interface FacturaVentaModalProps {
  pedido: Pedido;
  nombreRestaurante: string;
  mesas: Mesa[];
  tasaBcvFallback: number;
  datosNegocio?: DatosPagoMovil;
  metodoPagoOverride?: MetodoPago;
  justoDespuesDeCobro?: boolean;
  onClose: () => void;
}

const STORAGE_KEY_WIDTH = 'comanda360_ticket_width_mm';
const STORAGE_KEY_FONT = 'comanda360_ticket_font_style';
const WIDTH_MIN = 55;
const WIDTH_MAX = 80;
const WIDTH_PRESETS = [55, 58, 72, 80] as const;

function getSavedTicketWidth(): number {
  if (typeof window === 'undefined') return 58;
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_KEY_WIDTH));
    if (Number.isFinite(raw) && raw >= WIDTH_MIN && raw <= WIDTH_MAX) {
      return Math.round(raw);
    }
  } catch {
    // ignore storage errors
  }
  return 58;
}

function getSavedTicketFont(): TicketFontStyle {
  if (typeof window === 'undefined') return 'sans';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_FONT);
    if (raw === 'sans' || raw === 'mono') return raw;
  } catch {
    // ignore storage errors
  }
  return 'sans';
}

function clampWidth(val: number): number {
  if (!Number.isFinite(val)) return 58;
  return Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, Math.round(val)));
}

function normalizePhoneForWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Formato común Venezuela: 0412xxxxxxx (11 dígitos) -> 58412xxxxxxx
  if (digits.length === 11 && digits.startsWith('0')) {
    return `58${digits.slice(1)}`;
  }
  // 10 dígitos empezando por 4 (412xxxxxxx) -> 58412xxxxxxx
  if (digits.length === 10 && digits.startsWith('4')) {
    return `58${digits}`;
  }
  return digits;
}

function formatFechaCorta(timestamp: number): string {
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function supportsFileShare(file: File): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function FacturaVentaModal({
  pedido,
  nombreRestaurante,
  mesas,
  tasaBcvFallback,
  datosNegocio,
  metodoPagoOverride,
  justoDespuesDeCobro = false,
  onClose,
}: FacturaVentaModalProps) {
  const { config: businessConfig } = useBusinessConfig();
  const [paperWidthMm, setPaperWidthMm] = useState<number>(getSavedTicketWidth);
  const tituloNegocio =
    businessConfig?.nombreComercial?.trim() || nombreRestaurante || 'Comanda 360';
  const razonSocialNegocio = businessConfig?.razonSocial?.trim() || '';
  const rifNegocio = businessConfig?.rif?.trim() || datosNegocio?.rif?.trim() || '';
  const direccionNegocio = businessConfig?.direccion?.trim() || '';
  const telefonoNegocio = businessConfig?.telefono?.trim() || '';
  const instagramNegocio = businessConfig?.instagram?.trim() || '';
  const mensajePieTicket = businessConfig?.mensajePieTicket?.trim() || '¡Gracias por su visita!';
  const [ticketFontStyle, setTicketFontStyle] = useState<TicketFontStyle>(getSavedTicketFont);
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteDoc, setClienteDoc] = useState('');
  const [telefonoWs, setTelefonoWs] = useState('');
  const [correoCliente, setCorreoCliente] = useState('');
  const [imagenInfo, setImagenInfo] = useState<FacturaImagenResult | null>(null);
  const [imagenUrl, setImagenUrl] = useState<string | null>(null);
  const [generandoImagen, setGenerandoImagen] = useState(true);
  const [errorImagen, setErrorImagen] = useState<string | null>(null);
  const [avisoEnvio, setAvisoEnvio] = useState<string | null>(null);
  const [imagenCopiada, setImagenCopiada] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_WIDTH, String(paperWidthMm));
    } catch {
      // ignore storage errors
    }
  }, [paperWidthMm]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_FONT, ticketFontStyle);
    } catch {
      // ignore storage errors
    }
  }, [ticketFontStyle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      delete document.body.dataset.printMode;
    };
  }, [onClose]);

  const tasa = pedido.tasaBcvAplicada || tasaBcvFallback || 1;
  const totalUsd = getValorUsdSeguro(pedido.totalUsd, pedido.totalBs, tasa);
  const baseUsd = getValorUsdSeguro(pedido.baseImponibleUsd, pedido.baseImponibleBs, tasa);
  const ivaUsd = getValorUsdSeguro(pedido.ivaUsd, pedido.ivaBs, tasa);
  const totalBsExacto = pedido.totalBs > 0 ? pedido.totalBs : usdToBs(totalUsd, tasa);
  const metodoPago = metodoPagoOverride ?? pedido.metodoPago;
  const esPagado = pedido.estado === 'pagado';
  const fechaEmision = pedido.pagadoEn ?? pedido.creadoEn;
  const nombreMesa = getNombreMesa(pedido.mesaNumero, mesas);
  const tipoDocumento = esPagado ? 'FACTURA DE VENTA' : 'PRE-CUENTA / PEDIDO';

  // Escala tipográfica física nítida para cabezal térmico de 203 DPI (55mm–80mm)
  const isNarrow = paperWidthMm <= 60;
  const receiptFontPx = isNarrow ? 11.5 : paperWidthMm <= 72 ? 12.5 : 13;
  const receiptPrintPt = isNarrow ? 8.8 : paperWidthMm <= 72 ? 9.5 : 10;
  const receiptPadMm = isNarrow ? 2 : 3;
  const receiptFontFamily =
    ticketFontStyle === 'mono'
      ? '"JetBrains Mono", Consolas, "Liberation Mono", "Courier New", monospace'
      : '"Plus Jakarta Sans", Arial, "Liberation Sans", Helvetica, sans-serif';

  // Generar imagen PNG de alta resolución en vivo
  useEffect(() => {
    let cancelado = false;
    let urlCreada: string | null = null;
    setGenerandoImagen(true);
    setErrorImagen(null);

    const timer = window.setTimeout(() => {
      renderFacturaToPng({
        pedido,
        nombreRestaurante: tituloNegocio,
        mesas,
        tasaBcvFallback,
        datosNegocio,
        businessConfig,
        metodoPagoOverride,
        paperWidthMm,
        fontStyle: ticketFontStyle,
        clienteNombre,
        clienteDoc,
      })
        .then((res) => {
          if (cancelado) return;
          urlCreada = URL.createObjectURL(res.blob);
          setImagenInfo(res);
          setImagenUrl(urlCreada);
          setGenerandoImagen(false);
        })
        .catch(() => {
          if (cancelado) return;
          setErrorImagen('No se pudo generar la imagen PNG de la factura.');
          setGenerandoImagen(false);
        });
    }, 120);

    return () => {
      cancelado = true;
      window.clearTimeout(timer);
      if (urlCreada) {
        URL.revokeObjectURL(urlCreada);
      }
    };
  }, [
    pedido,
    tituloNegocio,
    mesas,
    tasaBcvFallback,
    datosNegocio,
    businessConfig,
    metodoPagoOverride,
    paperWidthMm,
    ticketFontStyle,
    clienteNombre,
    clienteDoc,
  ]);

  const canShareFiles = useMemo(() => {
    if (!imagenInfo) return false;
    return supportsFileShare(imagenInfo.file);
  }, [imagenInfo]);

  const asegurarImagen = useCallback(async (): Promise<FacturaImagenResult> => {
    if (imagenInfo) return imagenInfo;
    const res = await renderFacturaToPng({
      pedido,
      nombreRestaurante: tituloNegocio,
      mesas,
      tasaBcvFallback,
      datosNegocio,
      businessConfig,
      metodoPagoOverride,
      paperWidthMm,
      fontStyle: ticketFontStyle,
      clienteNombre,
      clienteDoc,
    });
    setImagenInfo(res);
    return res;
  }, [
    imagenInfo,
    pedido,
    tituloNegocio,
    mesas,
    tasaBcvFallback,
    datosNegocio,
    businessConfig,
    metodoPagoOverride,
    paperWidthMm,
    ticketFontStyle,
    clienteNombre,
    clienteDoc,
  ]);

  const triggerDescarga = useCallback((img: FacturaImagenResult) => {
    const tempUrl = URL.createObjectURL(img.blob);
    const link = document.createElement('a');
    link.href = tempUrl;
    link.download = img.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(tempUrl), 1000);
  }, []);

  const intentarCopiarImagen = useCallback(async (img: FacturaImagenResult): Promise<boolean> => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': img.blob }),
        ]);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }, []);

  // Solo abre el chat (SIN enviar la factura como texto)
  const whatsappUrl = useMemo(() => {
    const cleanPhone = normalizePhoneForWhatsApp(telefonoWs);
    return cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  }, [telefonoWs]);

  // Correo limpio solo con asunto y breve línea de acompañamiento (NO la factura en texto)
  const mailtoUrl = useMemo(() => {
    const subject = encodeURIComponent(
      `${esPagado ? 'Factura' : 'Comprobante'} ${pedido.codigo} — ${nombreRestaurante || 'Comanda 360'}`
    );
    const body = encodeURIComponent(
      `Adjunto imagen de ${esPagado ? 'la factura de venta' : 'la pre-cuenta'} ${pedido.codigo} (${nombreRestaurante || 'Comanda 360'}).`
    );
    const to = correoCliente.trim();
    return `mailto:${encodeURIComponent(to)}?subject=${subject}&body=${body}`;
  }, [correoCliente, esPagado, pedido.codigo, nombreRestaurante]);

  const handleImprimirTermica = () => {
    const cleanup = () => {
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
    };
    window.removeEventListener('afterprint', cleanup);
    document.body.dataset.printMode = 'receipt';
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  const handleCompartirNativo = async () => {
    setAvisoEnvio(null);
    try {
      const img = await asegurarImagen();
      if (supportsFileShare(img.file)) {
        await navigator.share({
          files: [img.file],
          title: `${esPagado ? 'Factura' : 'Pre-cuenta'} ${pedido.codigo}`,
        });
        setAvisoEnvio('Imagen enviada a la opción de compartir.');
        return;
      }
      const copiada = await intentarCopiarImagen(img);
      if (copiada) {
        setAvisoEnvio('Imagen PNG copiada. Pégala (Ctrl+V / Cmd+V) en WhatsApp o correo.');
      } else {
        triggerDescarga(img);
        setAvisoEnvio('Imagen PNG descargada para que la adjuntes en WhatsApp o correo.');
      }
    } catch (err) {
      // Ignorar cancelación del usuario en la hoja de compartir
      if (err instanceof Error && err.name === 'AbortError') return;
      setAvisoEnvio('No se pudo compartir automáticamente. Usa "Copiar imagen" o "Descargar PNG".');
    }
  };

  const handleWhatsAppClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    setAvisoEnvio(null);
    // Si el dispositivo permite compartir archivo PNG directo, enviamos la imagen por hoja nativa
    if (imagenInfo && supportsFileShare(imagenInfo.file)) {
      e.preventDefault();
      try {
        await navigator.share({
          files: [imagenInfo.file],
          title: `${esPagado ? 'Factura' : 'Pre-cuenta'} ${pedido.codigo}`,
        });
        setAvisoEnvio('Selecciona WhatsApp para enviar la imagen PNG directamente.');
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        triggerDescarga(imagenInfo);
        setAvisoEnvio('Se descargó la imagen PNG para adjuntarla en WhatsApp.');
      }
      return;
    }

    // Escritorio: iniciamos la copia mientras el documento mantiene foco (sin texto de factura)
    try {
      const img = imagenInfo;
      if (img) {
        const copyPromise = intentarCopiarImagen(img);
        const copiada = await copyPromise;
        if (copiada) {
          setImagenCopiada(true);
          window.setTimeout(() => setImagenCopiada(false), 2600);
          setAvisoEnvio('Imagen PNG copiada. Pégala en el chat de WhatsApp con Ctrl+V (o Cmd+V).');
        } else {
          triggerDescarga(img);
          setAvisoEnvio('Imagen PNG descargada. Arrástrala o adjúntala en el chat de WhatsApp.');
        }
        return;
      }
      const generated = await asegurarImagen();
      triggerDescarga(generated);
      setAvisoEnvio('Imagen PNG descargada. Arrástrala o adjúntala en el chat de WhatsApp.');
    } catch {
      setAvisoEnvio('Descarga la imagen PNG abajo y adjúntala en WhatsApp.');
    }
  };

  const handleCorreoClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    setAvisoEnvio(null);
    if (imagenInfo && supportsFileShare(imagenInfo.file)) {
      e.preventDefault();
      try {
        await navigator.share({
          files: [imagenInfo.file],
          title: `${esPagado ? 'Factura' : 'Pre-cuenta'} ${pedido.codigo}`,
        });
        setAvisoEnvio('Selecciona tu app de correo para enviar la imagen PNG adjunta.');
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        triggerDescarga(imagenInfo);
        setAvisoEnvio('Se descargó la imagen PNG para adjuntarla en tu correo.');
      }
      return;
    }

    // Escritorio: descargamos la imagen PNG y copiamos al portapapeles de inmediato
    try {
      const img = imagenInfo;
      if (img) {
        triggerDescarga(img);
        const copiada = await intentarCopiarImagen(img);
        if (copiada) {
          setImagenCopiada(true);
          window.setTimeout(() => setImagenCopiada(false), 2600);
          setAvisoEnvio('Imagen PNG descargada y copiada. Adjúntala o pégala (Ctrl+V) en tu correo.');
        } else {
          setAvisoEnvio('Imagen PNG descargada. Adjúntala en tu app de correo.');
        }
        return;
      }
      const generated = await asegurarImagen();
      triggerDescarga(generated);
      setAvisoEnvio('Imagen PNG descargada. Adjúntala en tu app de correo.');
    } catch {
      setAvisoEnvio('Descarga la imagen PNG abajo y adjúntala en tu correo.');
    }
  };

  const handleCopiarImagen = async () => {
    setAvisoEnvio(null);
    try {
      const img = await asegurarImagen();
      const ok = await intentarCopiarImagen(img);
      if (ok) {
        setImagenCopiada(true);
        setAvisoEnvio('Imagen PNG copiada al portapapeles. Pégala en WhatsApp o correo con Ctrl+V.');
        window.setTimeout(() => setImagenCopiada(false), 2200);
      } else {
        triggerDescarga(img);
        setAvisoEnvio('Tu navegador no permitió copiar imágenes; se descargó el archivo PNG.');
      }
    } catch {
      setAvisoEnvio('No se pudo copiar la imagen. Intenta con "Descargar PNG".');
    }
  };

  const dynamicPageStyle = `@media print { @page { size: ${paperWidthMm}mm auto; margin: 0; } body[data-print-mode="receipt"] #thermal-receipt-sheet { width: ${paperWidthMm}mm !important; max-width: ${paperWidthMm}mm !important; padding: ${receiptPadMm}mm !important; font-size: ${receiptPrintPt}pt !important; font-family: ${receiptFontFamily} !important; font-weight: 600 !important; } }`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F291E]/45 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto dark:bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-factura-venta"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{dynamicPageStyle}</style>

      <div className="bg-white border border-[#CBEAD4] rounded-2xl max-w-4xl w-full my-auto overflow-hidden shadow-[0_20px_44px_-14px_rgba(15,41,30,0.22),0_4px_12px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-2xl">
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-[#CBEAD4] bg-[#ECF9F0] flex items-center justify-between gap-3 dark:border-[#432D26] dark:bg-[#160F0D]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0E5A40] text-white flex items-center justify-center shrink-0 dark:bg-[#CE5A11]">
              <ReceiptText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="titulo-modal-factura-venta"
                  className="font-display text-lg font-bold text-[#0F291E] dark:text-[#F8F1E6]"
                >
                  Imprimir o enviar factura
                </h2>
                <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded-lg bg-white border border-[#CBEAD4] text-[#0E5A40] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#E5BE73]">
                  {pedido.codigo}
                </span>
                {justoDespuesDeCobro && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#DCFCE7] border border-[#86EFAC] text-[#047857] dark:bg-emerald-950/60 dark:border-emerald-700/60 dark:text-emerald-300">
                    Cobro registrado · Mesa liberada
                  </span>
                )}
              </div>
              <p className="text-xs text-[#3F6250] truncate dark:text-[#D8C3B0]">
                {nombreMesa} · {esPagado ? 'Venta pagada' : 'Pre-cuenta'} · Impresora térmica 55–80 mm o imagen PNG
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-[10px] border border-[#CBEAD4] bg-white text-[#3F6250] hover:bg-[#E3F6EA] hover:text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#D8C3B0] dark:hover:bg-[#2E1F1B] dark:hover:text-[#F8F1E6]"
            aria-label="Cerrar ventana de factura"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido 2 columnas */}
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 max-h-[80vh] overflow-y-auto">
          {/* Columna izquierda: Vista previa térmica exacta */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-3.5 space-y-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Ancho de papel térmico
                </span>
                <span className="font-mono-tabular text-xs font-bold text-[#0E5A40] dark:text-[#E5BE73]">
                  {paperWidthMm} mm
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {WIDTH_PRESETS.map((w) => {
                  const active = paperWidthMm === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPaperWidthMm(w)}
                      className={`px-2.5 py-1.5 rounded-[10px] text-xs font-mono-tabular font-semibold border transition-colors ${
                        active
                          ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#CE5A11] dark:border-[#CE5A11]'
                          : 'bg-white text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40] dark:bg-[#221714] dark:text-[#D8C3B0] dark:border-[#432D26] dark:hover:border-[#E5BE73]'
                      }`}
                    >
                      {w} mm
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono-tabular text-[#3F6250] dark:text-[#A78D80]">55</span>
                <input
                  type="range"
                  min={WIDTH_MIN}
                  max={WIDTH_MAX}
                  step={1}
                  value={paperWidthMm}
                  onChange={(e) => setPaperWidthMm(clampWidth(Number(e.target.value)))}
                  aria-label="Ajustar ancho del papel térmico en milímetros"
                  className="flex-1 accent-[#0E5A40] dark:accent-[#E5BE73]"
                />
                <span className="text-[11px] font-mono-tabular text-[#3F6250] dark:text-[#A78D80]">80</span>
                <input
                  type="number"
                  min={WIDTH_MIN}
                  max={WIDTH_MAX}
                  value={paperWidthMm}
                  onChange={(e) => setPaperWidthMm(clampWidth(Number(e.target.value)))}
                  className="w-16 px-2 py-1 text-xs font-mono-tabular text-center rounded-[10px] border border-[#B0DCBD] bg-white text-[#0F291E] dark:border-[#432D26] dark:bg-[#221714] dark:text-[#F8F1E6]"
                />
              </div>
              <div className="pt-2 border-t border-[#CBEAD4] flex flex-wrap items-center justify-between gap-2 dark:border-[#432D26]">
                <span className="text-[11px] font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                  Nitidez de letra
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTicketFontStyle('sans')}
                    className={`px-2.5 py-1 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      ticketFontStyle === 'sans'
                        ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#CE5A11] dark:border-[#CE5A11]'
                        : 'bg-white text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40] dark:bg-[#221714] dark:text-[#D8C3B0] dark:border-[#432D26]'
                    }`}
                  >
                    Térmica nítida
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketFontStyle('mono')}
                    className={`px-2.5 py-1 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      ticketFontStyle === 'mono'
                        ? 'bg-[#0E5A40] text-white border-[#0E5A40] dark:bg-[#CE5A11] dark:border-[#CE5A11]'
                        : 'bg-white text-[#0F291E] border-[#CBEAD4] hover:border-[#0E5A40] dark:bg-[#221714] dark:text-[#D8C3B0] dark:border-[#432D26]'
                    }`}
                  >
                    Clásico mono
                  </button>
                </div>
              </div>
            </div>

            {/* Papel térmico en vista previa (100% negro puro sobre blanco, sin tonos grises) */}
            <div className="bg-[#D7EFE0] border border-[#CBEAD4] rounded-xl p-4 flex justify-center overflow-x-auto dark:bg-[#160F0D] dark:border-[#432D26]">
              <div
                id="thermal-receipt-sheet"
                style={{
                  width: `${paperWidthMm}mm`,
                  maxWidth: '100%',
                  padding: `${receiptPadMm}mm`,
                  fontSize: `${receiptFontPx}px`,
                  fontFamily: receiptFontFamily,
                  fontVariantNumeric: 'tabular-nums',
                }}
                className="bg-white text-black font-semibold leading-[1.32] tracking-[0.01em] border border-dashed border-black shadow-[0_6px_18px_-6px_rgba(15,41,30,0.2)]"
              >
                <div className="text-center space-y-0.5 pb-1.5 border-b-[1.5px] border-dashed border-black">
                  {businessConfig?.logoDataUrl && (
                    <img
                      src={businessConfig.logoDataUrl}
                      alt={tituloNegocio}
                      className="max-w-[52%] max-h-[60px] mx-auto object-contain grayscale contrast-200 mb-1"
                    />
                  )}
                  <p className="font-extrabold text-[1.18em] uppercase tracking-tight">
                    {tituloNegocio}
                  </p>
                  {razonSocialNegocio &&
                    razonSocialNegocio.toLowerCase() !== tituloNegocio.toLowerCase() && (
                      <p className="text-[0.86em] font-bold">{razonSocialNegocio}</p>
                    )}
                  {rifNegocio && (
                    <p className="text-[0.92em] font-bold">RIF: {rifNegocio}</p>
                  )}
                  {direccionNegocio && (
                    <p className="text-[0.8em] font-semibold break-words">{direccionNegocio}</p>
                  )}
                  {telefonoNegocio && (
                    <p className="text-[0.82em] font-semibold">Tel: {telefonoNegocio}</p>
                  )}
                  <p className="font-extrabold pt-0.5">{tipoDocumento}</p>
                </div>

                <div className="py-1.5 space-y-0.5 border-b-[1.5px] border-dashed border-black text-[0.95em]">
                  <div className="flex justify-between gap-2">
                    <span>N.°:</span>
                    <span className="font-bold">{pedido.codigo}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Fecha:</span>
                    <span>
                      {formatFechaCorta(fechaEmision)} {formatHora(fechaEmision)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Mesa:</span>
                    <span>{nombreMesa}</span>
                  </div>
                  {clienteNombre.trim() && (
                    <div className="flex justify-between gap-2">
                      <span>Cliente:</span>
                      <span className="text-right break-words">{clienteNombre.trim()}</span>
                    </div>
                  )}
                  {clienteDoc.trim() && (
                    <div className="flex justify-between gap-2">
                      <span>C.I./RIF:</span>
                      <span>{clienteDoc.trim()}</span>
                    </div>
                  )}
                  {metodoPago && (
                    <div className="flex justify-between gap-2">
                      <span>Pago:</span>
                      <span className="text-right">{METODO_PAGO_LABELS[metodoPago]}</span>
                    </div>
                  )}
                  {pedido.pagoMovilReferencia && (
                    <div className="flex justify-between gap-2">
                      <span>Ref.:</span>
                      <span>#{pedido.pagoMovilReferencia}</span>
                    </div>
                  )}
                </div>

                <div className="py-1.5 space-y-1 border-b-[1.5px] border-dashed border-black">
                  <div className="flex justify-between font-extrabold text-[0.92em]">
                    <span>CANT / DESC</span>
                    <span>USD</span>
                  </div>
                  {pedido.items.map((it, idx) => {
                    const unitUsd = getValorUsdSeguro(
                      it.precioUnitarioUsd,
                      it.precioUnitarioBs,
                      tasa
                    );
                    const subUsd = unitUsd * it.cantidad;
                    const subBs = it.precioUnitarioBs * it.cantidad;
                    return (
                      <div key={`${pedido.id}-tk-${idx}`} className="space-y-0.5">
                        <div className="flex justify-between items-start gap-2 font-bold">
                          <span className="break-words">
                            {it.cantidad}x {it.nombre}
                          </span>
                          <span className="shrink-0 font-extrabold">{formatUsd(subUsd)}</span>
                        </div>
                        <div className="flex justify-between text-[0.9em] text-black font-semibold pl-2">
                          <span>c/u {formatUsd(unitUsd)}</span>
                          <span>{formatBs(subBs)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="py-1.5 space-y-0.5 border-b-[1.5px] border-dashed border-black text-[0.95em]">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>Base Imp.:</span>
                    <span>{formatUsd(baseUsd)}</span>
                  </div>
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>IVA (16%):</span>
                    <span>{formatUsd(ivaUsd)}</span>
                  </div>
                  <div className="flex justify-between gap-2 font-extrabold text-[1.15em] pt-0.5">
                    <span>TOTAL USD:</span>
                    <span>{formatUsd(totalUsd)}</span>
                  </div>
                  <div className="flex justify-between gap-2 font-extrabold text-[1.02em]">
                    <span>TOTAL Bs.:</span>
                    <span>{formatBs(totalBsExacto)}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-[0.9em] font-semibold pt-0.5">
                    <span>Tasa BCV:</span>
                    <span>{formatTasaBcv(tasa)}</span>
                  </div>
                </div>

                <div className="pt-2 text-center text-[0.92em] space-y-0.5">
                  <p className="font-extrabold break-words">{mensajePieTicket}</p>
                  {instagramNegocio && (
                    <p className="text-[0.84em] font-semibold">{instagramNegocio}</p>
                  )}
                  <p className="text-[0.88em] text-black font-semibold">
                    {esPagado ? 'Comprobante de venta' : 'Documento informativo no fiscal'}
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleImprimirTermica}
              className="v60-btn-primary w-full min-h-[46px] px-4 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir en impresora térmica ({paperWidthMm} mm)</span>
            </button>

            <p className="text-[11px] text-[#3F6250] bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl px-3 py-2 dark:text-[#D8C3B0] dark:bg-[#2E1F1B] dark:border-[#432D26]">
              Consejo para máxima nitidez: en el diálogo de impresión selecciona <strong>Escala: 100%</strong>, <strong>Márgenes: Ninguno</strong> y desactiva encabezados/pies de página.
            </p>
          </div>

          {/* Columna derecha: Datos del cliente + Envío como IMAGEN PNG */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[#ECF9F0] border border-[#CBEAD4] rounded-xl p-4 space-y-3 dark:bg-[#2E1F1B] dark:border-[#432D26]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F291E] dark:text-[#E5BE73]">
                Datos del cliente (opcional)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    Nombre / Razón social
                  </label>
                  <input
                    type="text"
                    value={clienteNombre}
                    onChange={(e) => setClienteNombre(e.target.value)}
                    placeholder="Ej: María Pérez"
                    className="v60-input w-full text-xs px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                    C.I. / RIF
                  </label>
                  <input
                    type="text"
                    value={clienteDoc}
                    onChange={(e) => setClienteDoc(e.target.value)}
                    placeholder="Ej: V-12345678"
                    className="v60-input w-full text-xs font-mono-tabular px-3 py-2"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                Se actualizan al instante en el ticket impreso y en la imagen PNG.
              </p>
            </div>

            {/* Estado / Aviso de imagen PNG */}
            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-3 dark:bg-[#221714] dark:border-[#432D26]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F291E] dark:text-[#F8F1E6]">
                    Enviar factura como imagen (PNG)
                  </h3>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                  {generandoImagen
                    ? 'Generando...'
                    : imagenInfo
                      ? `${imagenInfo.widthPx}×${imagenInfo.heightPx} px`
                      : ''}
                </span>
              </div>

              {errorImagen && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] px-3 py-2 dark:bg-[#CE1408]/15 dark:border-[#CE1408]/45 dark:text-[#FCA5A5]">
                  {errorImagen}
                </p>
              )}

              {avisoEnvio && (
                <p className="text-xs font-medium text-[#047857] bg-[#DCFCE7] border border-[#86EFAC] rounded-[10px] px-3 py-2 dark:bg-emerald-950/50 dark:border-emerald-700/60 dark:text-emerald-300">
                  {avisoEnvio}
                </p>
              )}

              {canShareFiles && (
                <button
                  type="button"
                  onClick={handleCompartirNativo}
                  className="w-full min-h-[42px] px-4 py-2 rounded-[10px] bg-[#0E5A40] hover:bg-[#0A422F] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors dark:bg-[#CE5A11] dark:hover:bg-[#B24B0C]"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir imagen PNG directamente</span>
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={generandoImagen && !imagenInfo}
                  onClick={handleCopiarImagen}
                  className="v60-btn-secondary w-full min-h-[40px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {imagenCopiada ? (
                    <>
                      <Check className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                      <span>Imagen copiada</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar imagen</span>
                    </>
                  )}
                </button>

                {imagenUrl && imagenInfo ? (
                  <a
                    href={imagenUrl}
                    download={imagenInfo.filename}
                    onClick={() =>
                      setAvisoEnvio(`Imagen descargada como ${imagenInfo.filename}.`)
                    }
                    className="v60-btn-secondary w-full min-h-[40px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar PNG</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="v60-btn-secondary w-full min-h-[40px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-2 opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar PNG</span>
                  </button>
                )}
              </div>
            </div>

            {/* Enviar por WhatsApp (como imagen) */}
            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-3 dark:bg-[#221714] dark:border-[#432D26]">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F291E] dark:text-[#F8F1E6]">
                  WhatsApp (imagen PNG)
                </h3>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Número de WhatsApp (opcional en escritorio)
                </label>
                <input
                  type="tel"
                  value={telefonoWs}
                  onChange={(e) => setTelefonoWs(e.target.value)}
                  placeholder="Ej: 0412-1234567 o +58 412 1234567"
                  className="v60-input w-full text-xs font-mono-tabular px-3 py-2"
                />
              </div>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleWhatsAppClick}
                className="w-full min-h-[42px] px-4 py-2 rounded-[10px] bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors dark:bg-emerald-500 dark:text-[#052E16] dark:hover:bg-emerald-400"
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {canShareFiles
                    ? 'Enviar imagen por WhatsApp'
                    : 'Copiar imagen y abrir WhatsApp'}
                </span>
              </a>
              <p className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                {canShareFiles
                  ? 'Se adjuntará la imagen PNG directamente.'
                  : 'No se envía texto: al abrir el chat, solo pega la imagen (Ctrl+V).'}
              </p>
            </div>

            {/* Enviar por correo (como imagen) */}
            <div className="bg-white border border-[#CBEAD4] rounded-xl p-4 space-y-3 dark:bg-[#221714] dark:border-[#432D26]">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#0E5A40] dark:text-[#E5BE73]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F291E] dark:text-[#F8F1E6]">
                  Correo electrónico (imagen PNG)
                </h3>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3F6250] mb-1 dark:text-[#D8C3B0]">
                  Correo del cliente
                </label>
                <input
                  type="email"
                  value={correoCliente}
                  onChange={(e) => setCorreoCliente(e.target.value)}
                  placeholder="cliente@correo.com"
                  className="v60-input w-full text-xs px-3 py-2"
                />
              </div>
              <a
                href={mailtoUrl}
                onClick={handleCorreoClick}
                className="w-full min-h-[42px] px-4 py-2 rounded-[10px] bg-[#E8542A] hover:bg-[#C9411B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors dark:bg-[#E5BE73] dark:text-[#2A1A15] dark:hover:bg-[#F8F1E6]"
              >
                <Mail className="w-4 h-4" />
                <span>
                  {canShareFiles
                    ? 'Enviar imagen por correo'
                    : 'Descargar PNG y abrir correo'}
                </span>
              </a>
              <p className="text-[11px] text-[#3F6250] dark:text-[#A78D80]">
                {canShareFiles
                  ? 'Se adjuntará la imagen PNG al correo.'
                  : 'Se descarga el PNG y se copia para adjuntarlo o pegarlo en el mensaje.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
