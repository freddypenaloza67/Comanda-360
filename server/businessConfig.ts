import { getDb } from './db.ts';
import type { BusinessConfig } from '../src/types/config.ts';
import type { RestaurantState } from '../src/types/restaurant.ts';

const META_BUSINESS_CONFIG = 'business_config_json';
const MAX_LOGO_BYTES = 500 * 1024; // 500 KB decodificados máximo
const ALLOWED_LOGO_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

function sanitizeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function validateLogoDataUrl(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'El formato del logo no es válido.' };
  }
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return {
      ok: false,
      error: 'El logo debe ser una imagen PNG, JPG o WEBP válida.',
    };
  }
  const mime = match[1].toLowerCase();
  if (!ALLOWED_LOGO_MIME.has(mime)) {
    return {
      ok: false,
      error: 'Formato de logo no permitido. Usa PNG, JPG o WEBP.',
    };
  }
  const base64Data = match[2];
  const decodedBytes = Math.floor((base64Data.length * 3) / 4);
  if (decodedBytes <= 0 || decodedBytes > MAX_LOGO_BYTES) {
    return {
      ok: false,
      error: 'El logo excede el tamaño máximo permitido (500 KB).',
    };
  }
  return { ok: true, value: `data:${mime};base64,${base64Data}` };
}

function getDefaultBusinessConfig(stateFallback?: RestaurantState): BusinessConfig {
  const rawRestName = sanitizeString(stateFallback?.nombreRestaurante, 80);
  const rawTitular = sanitizeString(stateFallback?.datosPagoMovil?.titular, 120);
  return {
    nombreComercial: rawRestName.toLowerCase() === 'comanda 360' ? '' : rawRestName,
    razonSocial: rawTitular.toLowerCase().includes('comanda 360') ? '' : rawTitular,
    rif: sanitizeString(stateFallback?.datosPagoMovil?.rif, 30) || '',
    logoDataUrl: null,
    eslogan: '',
    direccion: '',
    telefono: sanitizeString(stateFallback?.datosPagoMovil?.telefono, 40) || '',
    correo: '',
    instagram: '',
    sitioWeb: '',
    mensajePieTicket: '¡Gracias por su visita!',
    actualizadoEn: Date.now(),
  };
}

export function getBusinessConfig(stateFallback?: RestaurantState): BusinessConfig {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(META_BUSINESS_CONFIG) as { value?: string } | undefined;

  const fallback = getDefaultBusinessConfig(stateFallback);
  if (!row?.value) return fallback;

  try {
    const parsed = JSON.parse(row.value) as Partial<BusinessConfig>;
    const logoCheck = validateLogoDataUrl(parsed.logoDataUrl);
    return {
      nombreComercial: sanitizeString(parsed.nombreComercial, 80) || fallback.nombreComercial,
      razonSocial: sanitizeString(parsed.razonSocial, 120) || fallback.razonSocial,
      rif: sanitizeString(parsed.rif, 30) || fallback.rif,
      logoDataUrl: logoCheck.ok ? logoCheck.value : null,
      eslogan: typeof parsed.eslogan === 'string' ? sanitizeString(parsed.eslogan, 80) : fallback.eslogan,
      direccion: sanitizeString(parsed.direccion, 220),
      telefono: sanitizeString(parsed.telefono, 40),
      correo: sanitizeString(parsed.correo, 120),
      instagram: sanitizeString(parsed.instagram, 80),
      sitioWeb: sanitizeString(parsed.sitioWeb, 160),
      mensajePieTicket:
        typeof parsed.mensajePieTicket === 'string'
          ? sanitizeString(parsed.mensajePieTicket, 160)
          : fallback.mensajePieTicket,
      actualizadoEn:
        typeof parsed.actualizadoEn === 'number' && Number.isFinite(parsed.actualizadoEn)
          ? parsed.actualizadoEn
          : Date.now(),
    };
  } catch {
    return fallback;
  }
}

export function saveBusinessConfig(
  rawInput: unknown
): { ok: true; config: BusinessConfig } | { ok: false; error: string } {
  if (!rawInput || typeof rawInput !== 'object') {
    return { ok: false, error: 'Datos de configuración inválidos.' };
  }
  const input = rawInput as Record<string, unknown>;

  const nombreComercial = sanitizeString(input.nombreComercial, 80);
  if (!nombreComercial) {
    return { ok: false, error: 'El nombre comercial del restaurante es obligatorio.' };
  }

  const razonSocial = sanitizeString(input.razonSocial, 120);
  const rif = sanitizeString(input.rif, 30).toUpperCase();
  if (rif && !/^[VJEGPC]-?\d{6,10}-?\d?$/i.test(rif.replace(/\s+/g, ''))) {
    return {
      ok: false,
      error: 'El formato del RIF no es válido (ejemplo: J-50482910-4).',
    };
  }

  const correo = sanitizeString(input.correo, 120);
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return { ok: false, error: 'El correo electrónico del negocio no es válido.' };
  }

  const sitioWeb = sanitizeString(input.sitioWeb, 160);
  if (sitioWeb && /^javascript:/i.test(sitioWeb)) {
    return { ok: false, error: 'La dirección del sitio web no es válida.' };
  }

  const logoResult = validateLogoDataUrl(input.logoDataUrl);
  if (!logoResult.ok) {
    return { ok: false, error: logoResult.error };
  }

  const config: BusinessConfig = {
    nombreComercial,
    razonSocial,
    rif,
    logoDataUrl: logoResult.value,
    eslogan: sanitizeString(input.eslogan, 80),
    direccion: sanitizeString(input.direccion, 220),
    telefono: sanitizeString(input.telefono, 40),
    correo,
    instagram: sanitizeString(input.instagram, 80),
    sitioWeb,
    mensajePieTicket: sanitizeString(input.mensajePieTicket, 160) || '¡Gracias por su visita!',
    actualizadoEn: Date.now(),
  };

  const db = getDb();
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(META_BUSINESS_CONFIG, JSON.stringify(config));

  return { ok: true, config };
}
