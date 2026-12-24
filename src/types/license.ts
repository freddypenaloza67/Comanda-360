export type LicensePlan = 'demo' | 'mensual' | 'semestral' | 'anual' | 'vitalicia';

export type LicenseStatusCode =
  | 'unconfigured'
  | 'unlicensed'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'clock_tampered'
  | 'invalid';

export type LicenseSigningMode = 'none' | 'hmac-sha256' | 'ed25519';

export interface LicenseStatusResponse {
  ok: true;
  machineId: string;
  status: LicenseStatusCode;
  valid: boolean;
  enforced: boolean;
  signingConfigured: boolean;
  signingMode: LicenseSigningMode;
  plan: LicensePlan | null;
  planLabel: string | null;
  holder: string | null;
  issuedAt: number | null;
  expiresAt: number | null;
  daysRemaining: number | null;
  lastCheckedAt: number;
  message: string;
}

export const LICENSE_PLAN_OPTIONS: {
  id: LicensePlan;
  label: string;
  durationLabel: string;
  suggestedDays: number | null;
}[] = [
  { id: 'demo', label: 'Demo', durationLabel: 'Prueba temporal (ej. 7 días)', suggestedDays: 7 },
  { id: 'mensual', label: 'Un mes', durationLabel: '30 días', suggestedDays: 30 },
  { id: 'semestral', label: 'Semestral', durationLabel: '180 días', suggestedDays: 180 },
  { id: 'anual', label: 'Anual', durationLabel: '365 días', suggestedDays: 365 },
  { id: 'vitalicia', label: 'Vitalicia', durationLabel: 'Sin vencimiento', suggestedDays: null },
];

export const LICENSE_PLAN_LABELS: Record<LicensePlan, string> = {
  demo: 'Demo',
  mensual: 'Un mes',
  semestral: 'Semestral',
  anual: 'Anual',
  vitalicia: 'Vitalicia',
};
