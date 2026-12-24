import type { BusinessConfig } from '../types/config';
import type { DatosPagoMovil, Mesa, MetodoPago, Pedido } from '../types/restaurant';
import {
  formatBs,
  formatTasaBcv,
  formatUsd,
  formatHora,
  getNombreMesa,
  getValorUsdSeguro,
  METODO_PAGO_LABELS,
  usdToBs,
} from './formatters';

export type TicketFontStyle = 'sans' | 'mono';

export interface FacturaImagenParams {
  pedido: Pedido;
  nombreRestaurante: string;
  mesas: Mesa[];
  tasaBcvFallback: number;
  datosNegocio?: DatosPagoMovil;
  businessConfig?: BusinessConfig | null;
  metodoPagoOverride?: MetodoPago;
  paperWidthMm: number;
  fontStyle?: TicketFontStyle;
  clienteNombre?: string;
  clienteDoc?: string;
}

export interface FacturaImagenResult {
  blob: Blob;
  file: File;
  filename: string;
  widthPx: number;
  heightPx: number;
}

function formatFechaCorta(timestamp: number): string {
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'factura';
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Cortar palabras más largas que el ancho disponible
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (ctx.measureText(next).width <= maxWidth) {
            chunk = next;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

const SANS_FONT = '"Plus Jakarta Sans", Arial, "Liberation Sans", Helvetica, sans-serif';
const MONO_FONT = '"JetBrains Mono", Consolas, "Liberation Mono", "Courier New", monospace';

type DrawOp = (ctx: CanvasRenderingContext2D) => void;

async function loadThermalLogoImage(dataUrl: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function renderFacturaToPng(
  params: FacturaImagenParams
): Promise<FacturaImagenResult> {
  const {
    pedido,
    nombreRestaurante,
    mesas,
    tasaBcvFallback,
    datosNegocio,
    businessConfig,
    metodoPagoOverride,
    paperWidthMm,
    fontStyle = 'sans',
    clienteNombre = '',
    clienteDoc = '',
  } = params;

  // Esperar fuentes web para máxima nitidez
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continuar con fuente del sistema
    }
  }

  const activeFont = fontStyle === 'mono' ? MONO_FONT : SANS_FONT;
  const clampedMm = Math.max(55, Math.min(80, Math.round(paperWidthMm || 58)));
  const pxPerMm = 6;
  const scale = 3; // 3x DPI: 1044px (58mm) a 1440px (80mm) — ultra nítido en apps térmicas y WhatsApp
  const logicalWidth = clampedMm * pxPerMm;
  const padX = clampedMm <= 60 ? 18 : 24;
  const padTop = 24;
  const padBottom = 28;
  const contentWidth = logicalWidth - padX * 2;
  const baseFont = clampedMm <= 60 ? 14.5 : clampedMm <= 72 ? 15.5 : 16.5;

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

  // Canvas temporal para medir texto con precisión
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = logicalWidth;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la imagen.');
  }

  const ops: DrawOp[] = [];
  let y = padTop;

  // Todo en negro puro (#000000) y pesos fuertes (600–800) para evitar tramado borroso en térmicas
  const setFont = (ctx: CanvasRenderingContext2D, size: number, weight: 600 | 700 | 800 = 600) => {
    ctx.font = `${weight} ${size}px ${activeFont}`;
  };

  const addCentered = (
    text: string,
    size: number,
    weight: 600 | 700 | 800 = 600,
    lineH = Math.round(size * 1.35)
  ) => {
    setFont(mctx, size, weight);
    const lines = wrapText(mctx, text, contentWidth);
    for (const line of lines) {
      const ly = y + size;
      ops.push((ctx) => {
        setFont(ctx, size, weight);
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(line, logicalWidth / 2, ly);
      });
      y += lineH;
    }
  };

  const addPair = (
    left: string,
    right: string,
    size = baseFont * 0.96,
    weight: 600 | 700 | 800 = 600,
    indentLeft = 0
  ) => {
    const fSize = Math.round(size * 10) / 10;
    const lineH = Math.round(fSize * 1.38);
    setFont(mctx, fSize, weight);
    const rightW = mctx.measureText(right).width;
    const availLeft = Math.max(80, contentWidth - indentLeft - rightW - 10);
    const leftLines = wrapText(mctx, left, availLeft);

    leftLines.forEach((line, idx) => {
      const ly = y + fSize;
      ops.push((ctx) => {
        setFont(ctx, fSize, weight);
        ctx.fillStyle = '#000000';
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillText(line, padX + indentLeft, ly);
        if (idx === 0 && right) {
          ctx.textAlign = 'right';
          ctx.fillText(right, logicalWidth - padX, ly);
        }
      });
      y += lineH;
    });
  };

  const addDivider = (gapBefore = 8, gapAfter = 10) => {
    y += gapBefore;
    const dy = Math.round(y) + 0.5;
    ops.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(padX, dy);
      ctx.lineTo(logicalWidth - padX, dy);
      ctx.stroke();
      ctx.restore();
    });
    y += gapAfter;
  };

  // Encabezado con identidad fiscal y logo opcional
  const logoImg = await loadThermalLogoImage(businessConfig?.logoDataUrl);
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const maxLogoW = Math.min(contentWidth * 0.52, 148);
    const maxLogoH = 92;
    const ratio = Math.min(maxLogoW / logoImg.naturalWidth, maxLogoH / logoImg.naturalHeight);
    const drawW = Math.max(24, Math.round(logoImg.naturalWidth * ratio));
    const drawH = Math.max(24, Math.round(logoImg.naturalHeight * ratio));
    const drawX = Math.round((logicalWidth - drawW) / 2);
    const drawY = Math.round(y);
    ops.push((ctx) => {
      ctx.save();
      ctx.filter = 'grayscale(100%) contrast(170%)';
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
      ctx.restore();
    });
    y += drawH + 10;
  }

  const tituloNegocio = businessConfig?.nombreComercial?.trim() || nombreRestaurante || 'Comanda 360';
  const razonSocial = businessConfig?.razonSocial?.trim() || '';
  const rifNegocio = businessConfig?.rif?.trim() || datosNegocio?.rif?.trim() || '';
  const direccionNegocio = businessConfig?.direccion?.trim() || '';
  const telefonoNegocio = businessConfig?.telefono?.trim() || '';
  const instagramNegocio = businessConfig?.instagram?.trim() || '';
  const pieMensaje = businessConfig?.mensajePieTicket?.trim() || '¡Gracias por su visita!';

  addCentered(tituloNegocio.toUpperCase(), Math.round(baseFont * 1.24), 800);
  if (razonSocial && razonSocial.toLowerCase() !== tituloNegocio.toLowerCase()) {
    addCentered(razonSocial, Math.round(baseFont * 0.86), 700);
  }
  if (rifNegocio) {
    addCentered(`RIF: ${rifNegocio}`, Math.round(baseFont * 0.92), 700);
  }
  if (direccionNegocio) {
    addCentered(direccionNegocio, Math.round(baseFont * 0.8), 600);
  }
  if (telefonoNegocio) {
    addCentered(`Tel: ${telefonoNegocio}`, Math.round(baseFont * 0.82), 600);
  }
  y += 4;
  addCentered(tipoDocumento, Math.round(baseFont * 1.02), 800);
  addDivider(9, 11);

  // Metadatos
  addPair('N.°:', pedido.codigo, baseFont * 0.95, 700);
  addPair('Fecha:', `${formatFechaCorta(fechaEmision)} ${formatHora(fechaEmision)}`, baseFont * 0.92, 600);
  addPair('Mesa:', nombreMesa, baseFont * 0.95, 700);
  if (clienteNombre.trim()) {
    addPair('Cliente:', clienteNombre.trim(), baseFont * 0.92, 600);
  }
  if (clienteDoc.trim()) {
    addPair('C.I./RIF:', clienteDoc.trim(), baseFont * 0.92, 600);
  }
  if (metodoPago) {
    addPair('Pago:', METODO_PAGO_LABELS[metodoPago], baseFont * 0.92, 600);
  }
  if (pedido.pagoMovilReferencia) {
    addPair('Ref.:', `#${pedido.pagoMovilReferencia}`, baseFont * 0.92, 700);
  }
  addDivider(9, 11);

  // Ítems
  addPair('CANT / DESCRIPCIÓN', 'USD', baseFont * 0.9, 800);
  y += 4;
  for (const it of pedido.items) {
    const unitUsd = getValorUsdSeguro(it.precioUnitarioUsd, it.precioUnitarioBs, tasa);
    const subUsd = unitUsd * it.cantidad;
    const subBs = it.precioUnitarioBs * it.cantidad;
    addPair(`${it.cantidad}x ${it.nombre}`, formatUsd(subUsd), baseFont * 0.96, 700);
    addPair(`c/u ${formatUsd(unitUsd)}`, formatBs(subBs), baseFont * 0.88, 600, 10);
    y += 4;
  }
  addDivider(7, 11);

  // Totales
  addPair('Base Imp.:', formatUsd(baseUsd), baseFont * 0.95, 600);
  addPair('IVA (16%):', formatUsd(ivaUsd), baseFont * 0.95, 600);
  y += 4;
  addPair('TOTAL USD:', formatUsd(totalUsd), baseFont * 1.18, 800);
  addPair('TOTAL Bs.:', formatBs(totalBsExacto), baseFont * 1.04, 800);
  y += 3;
  addPair('Tasa BCV:', formatTasaBcv(tasa), baseFont * 0.9, 600);
  addDivider(10, 12);

  // Pie
  addCentered(pieMensaje, Math.round(baseFont * 0.98), 800);
  if (instagramNegocio) {
    addCentered(instagramNegocio, Math.round(baseFont * 0.86), 600);
  }
  addCentered(
    esPagado ? 'Comprobante de venta' : 'Documento informativo no fiscal',
    Math.round(baseFont * 0.88),
    600
  );

  const logicalHeight = Math.ceil(y + padBottom);
  const canvas = document.createElement('canvas');
  canvas.width = logicalWidth * scale;
  canvas.height = logicalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo renderizar la imagen de la factura.');
  }

  ctx.scale(scale, scale);

  // Fondo blanco puro tipo papel térmico
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  for (const op of ops) {
    op(ctx);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('No se pudo exportar la factura a PNG.'));
      },
      'image/png',
      1
    );
  });

  const filename = `factura-${sanitizeFilename(pedido.codigo)}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  return {
    blob,
    file,
    filename,
    widthPx: canvas.width,
    heightPx: canvas.height,
  };
}
