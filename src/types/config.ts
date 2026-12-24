export interface BusinessConfig {
  nombreComercial: string;
  razonSocial: string;
  rif: string;
  logoDataUrl: string | null;
  eslogan: string;
  direccion: string;
  telefono: string;
  correo: string;
  instagram: string;
  sitioWeb: string;
  mensajePieTicket: string;
  actualizadoEn: number;
}

export interface BusinessConfigInput {
  nombreComercial: string;
  razonSocial: string;
  rif: string;
  logoDataUrl: string | null;
  eslogan: string;
  direccion: string;
  telefono: string;
  correo: string;
  instagram: string;
  sitioWeb: string;
  mensajePieTicket: string;
}

export interface BusinessConfigResponse {
  ok: true;
  config: BusinessConfig;
}
