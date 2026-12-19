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

export interface FacturaImagenParams {
  pedido: Pedido;
  nombreRestaurante: string;
  mesas: Mesa[];
  tasaBcvFallback: number;
  datosNegocio?: DatosPagoMovil;
  metodoPagoOverride?: MetodoPago;
  paperWidthMm: number;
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

const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

type DrawOp = (ctx: CanvasRenderingContext2D) => void;

export async function renderFacturaToPng(
  params: FacturaImagenParams
): Promise<FacturaImagenResult> {
  const {
    pedido,
    nombreRestaurante,
    mesas,
    tasaBcvFallback,
    datosNegocio,
    metodoPagoOverride,
    paperWidthMm,
    clienteNombre = '',
    clienteDoc = '',
  } = params;

  // Esperar fuentes web si están disponibles para máxima nitidez
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continuar con fuente monoespaciada del sistema
    }
  }

  const clampedMm = Math.max(55, Math.min(80, Math.round(paperWidthMm || 58)));
  const pxPerMm = 6;
  const scale = 2; // alta resolución para WhatsApp y correo
  const logicalWidth = clampedMm * pxPerMm;
  const padX = clampedMm <= 60 ? 18 : 24;
  const padTop = 24;
  const padBottom = 26;
  const contentWidth = logicalWidth - padX * 2;
  const baseFont = clampedMm <= 60 ? 13 : clampedMm <= 72 ? 14 : 15;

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

  const setFont = (ctx: CanvasRenderingContext2D, size: number, bold = false) => {
    ctx.font = `${bold ? '700' : '400'} ${size}px ${MONO_FONT}`;
  };

  const addCentered = (
    text: string,
    size: number,
    bold = false,
    color = '#000000',
    lineH = Math.round(size * 1.38)
  ) => {
    setFont(mctx, size, bold);
    const lines = wrapText(mctx, text, contentWidth);
    for (const line of lines) {
      const ly = y + size;
      ops.push((ctx) => {
        setFont(ctx, size, bold);
        ctx.fillStyle = color;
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
    size = baseFont * 0.94,
    bold = false,
    leftColor = '#000000',
    rightColor = '#000000',
    indentLeft = 0
  ) => {
    const fSize = Math.round(size * 10) / 10;
    const lineH = Math.round(fSize * 1.42);
    setFont(mctx, fSize, bold);
    const rightW = mctx.measureText(right).width;
    const availLeft = Math.max(80, contentWidth - indentLeft - rightW - 10);
    const leftLines = wrapText(mctx, left, availLeft);

    leftLines.forEach((line, idx) => {
      const ly = y + fSize;
      ops.push((ctx) => {
        setFont(ctx, fSize, bold);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillStyle = leftColor;
        ctx.fillText(line, padX + indentLeft, ly);
        if (idx === 0 && right) {
          ctx.textAlign = 'right';
          ctx.fillStyle = rightColor;
          ctx.fillText(right, logicalWidth - padX, ly);
        }
      });
      y += lineH;
    });
  };

  const addDivider = (gapBefore = 7, gapAfter = 9) => {
    y += gapBefore;
    const dy = y;
    ops.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#525252';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padX, dy);
      ctx.lineTo(logicalWidth - padX, dy);
      ctx.stroke();
      ctx.restore();
    });
    y += gapAfter;
  };

  // Encabezado
  addCentered((nombreRestaurante || 'Comanda 360').toUpperCase(), Math.round(baseFont * 1.28), true);
  if (datosNegocio?.rif) {
    addCentered(`RIF: ${datosNegocio.rif}`, Math.round(baseFont * 0.9), false, '#333333');
  }
  y += 3;
  addCentered(tipoDocumento, Math.round(baseFont * 1.02), true);
  addDivider(8, 10);

  // Metadatos
  addPair('N.°:', pedido.codigo, baseFont * 0.94, false, '#000000', '#000000');
  addPair('Fecha:', `${formatFechaCorta(fechaEmision)} ${formatHora(fechaEmision)}`, baseFont * 0.92);
  addPair('Mesa:', nombreMesa, baseFont * 0.94);
  if (clienteNombre.trim()) {
    addPair('Cliente:', clienteNombre.trim(), baseFont * 0.92);
  }
  if (clienteDoc.trim()) {
    addPair('C.I./RIF:', clienteDoc.trim(), baseFont * 0.92);
  }
  if (metodoPago) {
    addPair('Pago:', METODO_PAGO_LABELS[metodoPago], baseFont * 0.92);
  }
  if (pedido.pagoMovilReferencia) {
    addPair('Ref.:', `#${pedido.pagoMovilReferencia}`, baseFont * 0.92);
  }
  addDivider(8, 10);

  // Ítems
  addPair('CANT / DESCRIPCIÓN', 'USD', baseFont * 0.88, true);
  y += 3;
  for (const it of pedido.items) {
    const unitUsd = getValorUsdSeguro(it.precioUnitarioUsd, it.precioUnitarioBs, tasa);
    const subUsd = unitUsd * it.cantidad;
    const subBs = it.precioUnitarioBs * it.cantidad;
    addPair(`${it.cantidad}x ${it.nombre}`, formatUsd(subUsd), baseFont * 0.95, true);
    addPair(
      `c/u ${formatUsd(unitUsd)}`,
      formatBs(subBs),
      baseFont * 0.84,
      false,
      '#525252',
      '#525252',
      10
    );
    y += 3;
  }
  addDivider(6, 10);

  // Totales
  addPair('Base Imp.:', formatUsd(baseUsd), baseFont * 0.94);
  addPair('IVA (16%):', formatUsd(ivaUsd), baseFont * 0.94);
  y += 4;
  addPair('TOTAL USD:', formatUsd(totalUsd), baseFont * 1.18, true);
  addPair('TOTAL Bs.:', formatBs(totalBsExacto), baseFont * 1.0, true);
  y += 2;
  addPair('Tasa BCV:', formatTasaBcv(tasa), baseFont * 0.86, false, '#404040', '#404040');
  addDivider(9, 11);

  // Pie
  addCentered('¡Gracias por su visita!', Math.round(baseFont * 0.96), true);
  addCentered(
    esPagado ? 'Comprobante de venta' : 'Documento informativo no fiscal',
    Math.round(baseFont * 0.84),
    false,
    '#525252'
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

  // Fondo blanco puro tipo papel térmico con borde sutil
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, logicalWidth - 1, logicalHeight - 1);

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
