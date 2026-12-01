export type ReactivationBlockReason =
  | 'ok'
  | 'whatsapp_disconnected'
  | 'outside_business_hours'
  | 'team_daily_limit'
  | 'global_daily_limit'
  | 'team_hourly_limit'
  | 'global_hourly_limit'
  | 'min_gap_cooldown';

export interface ReactivationQuotaStatus {
  connection_state: string;
  status_level: 'ok' | 'warning' | 'blocked';
  can_send_now: boolean;
  remaining_now: number;
  block_reason: ReactivationBlockReason;
  block_message: string;
  next_allowed_at: string | null;
  next_allowed_label: string | null;
  next_allowed_time_short: string | null;
  wait_minutes: number | null;
  wait_seconds: number | null;
  next_refill_at: string | null;
  next_refill_label: string | null;
  cooldown_seconds: number;
  team: {
    used_hour: number;
    limit_hour: number;
    remaining_hour: number;
    used_day: number;
    limit_day: number;
    remaining_day: number;
  };
  ai: {
    used_hour: number;
    reserved_hour: number;
    remaining_hour: number;
    used_day: number;
    reserved_day: number;
    remaining_day: number;
  };
  global: {
    used_hour: number;
    limit_hour: number;
    remaining_hour: number;
    used_day: number;
    limit_day: number;
    remaining_day: number;
  };
  business_hours: {
    within_window: boolean;
    start_label: string;
    end_label: string;
    timezone: string;
  };
  pacing: {
    min_seconds: number;
    max_seconds: number;
  };
}

export const SAFE_BATCH_OPTIONS = [4, 6, 8] as const;
export const SAFE_MIN_DELAY_SECONDS = 45;
export const SAFE_MAX_DELAY_SECONDS = 75;

const GENERIC_WORKSPACE_NAMES =
  /^(general|default|principal|mi\s+empresa|empresa|sin\s+nombre|test|prueba|demo|workspace|crm)$/i;

/**
 * Prevents robotic/broken signatures like "Grecia Vazquez de General" when the internal
 * tenant/workspace record is named "General".
 */
export function resolveCompanySignatureName(
  rawCompanyName?: string | null,
  fallbackBrand = 'Arias Defense',
): string {
  const clean = String(rawCompanyName || '').trim();
  if (!clean || GENERIC_WORKSPACE_NAMES.test(clean)) {
    return fallbackBrand;
  }
  return clean;
}

/**
 * Picks a human-like randomized delay in seconds (default 45-75s) so WhatsApp never sees
 * robotic fixed-interval bursts.
 */
export function pickHumanDelaySeconds(
  minSeconds = SAFE_MIN_DELAY_SECONDS,
  maxSeconds = SAFE_MAX_DELAY_SECONDS,
  rng: () => number = Math.random,
): number {
  const lo = Math.max(SAFE_MIN_DELAY_SECONDS, Math.round(minSeconds));
  const hi = Math.max(lo + 10, Math.round(maxSeconds));
  const r = Math.min(0.999999, Math.max(0, Number(rng()) || 0));
  return lo + Math.floor(r * (hi - lo + 1));
}

export function formatWaitMinutesFriendly(waitMinutes?: number | null): string {
  if (waitMinutes === null || waitMinutes === undefined || !Number.isFinite(waitMinutes)) return '';
  if (waitMinutes <= 1) return 'menos de 1 min';
  if (waitMinutes < 60) return `${waitMinutes} min`;
  const h = Math.floor(waitMinutes / 60);
  const m = waitMinutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

const GREETING_OPENERS = [
  { withName: (n: string) => `Hola ${n},`, bare: 'Hola,' },
  { withName: (n: string) => `¡Hola ${n}!`, bare: '¡Hola!' },
  { withName: (n: string) => `Buen día ${n},`, bare: 'Buen día,' },
  { withName: (n: string) => `Saludos ${n},`, bare: 'Saludos,' },
  { withName: (n: string) => `Estimado/a ${n},`, bare: 'Estimado/a,' },
];

const INTRO_PHRASES = [
  'le saluda',
  'le escribe',
  'por aquí le saluda',
  'mucho gusto, le escribe',
  'un gusto saludarle, le escribe',
];

const SOFT_CLOSERS = [
  '',
  ' Quedo atento/a.',
  ' Me comenta cuando tenga un momento.',
  ' Con gusto le apoyo por este medio.',
  ' Quedo a la orden.',
];

/**
 * Rotates subtle, natural Spanish opening/intro/closing phrasing per recipient index
 * so a batch of 4–8 reactivations NEVER sends byte-for-byte identical copy-paste texts.
 */
export function buildVariedReactivationMessage(baseMessage: string, leadIndex: number): string {
  const clean = String(baseMessage || '').trim();
  if (!clean) return clean;
  const variant = ((Math.floor(leadIndex) % GREETING_OPENERS.length) + GREETING_OPENERS.length) % GREETING_OPENERS.length;
  if (variant === 0) return clean;

  let out = clean;
  const opener = GREETING_OPENERS[variant];
  // Vary "Hola Nombre," or "Hola,"
  if (/^Hola\s+([^,!\n]{2,28}),/i.test(out)) {
    out = out.replace(/^Hola\s+([^,!\n]{2,28}),/i, (_m, name) => opener.withName(String(name).trim()));
  } else if (/^Hola,/i.test(out)) {
    out = out.replace(/^Hola,/i, opener.bare);
  }

  // Vary "le saluda" / "le escribe"
  const intro = INTRO_PHRASES[variant];
  if (/\ble\s+saluda\b/i.test(out)) {
    out = out.replace(/\ble\s+saluda\b/i, intro);
  } else if (/\ble\s+escribe\b/i.test(out)) {
    out = out.replace(/\ble\s+escribe\b/i, intro);
  }

  // Add subtle varied closing if not already ending with a closing courtesy phrase
  const closer = SOFT_CLOSERS[variant];
  if (closer && !/(quedo\s+(atent|a\s+la\s+orden)|muchos\s+[ée]xitos)/i.test(out)) {
    out = `${out}${closer}`;
  }

  return out.replace(/[ \t]{2,}/g, ' ').trim();
}
