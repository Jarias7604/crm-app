import { digits, shellSafe } from './types.ts';

// =============================================================================
// WhatsApp Evolution Bridge Stability & Anti-Ban Invariants
// Pure, unit-tested safety guards so background watchdogs and outbox drains
// NEVER sabotage a live WhatsApp session (+503 7971-8911) or trigger ban bursts.
// =============================================================================

export const OUTBOX_MAX_BATCH_PER_POLL = 5;
export const OUTBOX_PACE_SLEEP_SECONDS = 5;
export const WATCHDOG_CONNECTING_STREAK_THRESHOLD = 3; // >= 6 min (3 × 2-min checks) before auto-heal
export const WATCHDOG_AUTO_HEAL_COOLDOWN_MS = 15 * 60 * 1000;
export const WATCHDOG_QR_401_BACKOFF_MS = 6 * 60 * 60 * 1000; // Stop auto-spamming connect for 6h after 401/QR

// =============================================================================
// Unified Anti-Ban Budget for +503 7971-8911 (Team Reactivations + AI Reserved)
// =============================================================================
export const REACTIVATION_MAX_PER_HOUR = 8;
export const REACTIVATION_MAX_PER_DAY = 20;
export const REACTIVATION_MIN_GAP_SECONDS = 45;
export const REACTIVATION_MAX_DELAY_SECONDS = 75;
export const AI_RESERVED_PER_HOUR = 4;
export const AI_RESERVED_PER_DAY = 20;
export const GLOBAL_COLD_MAX_PER_HOUR = 12; // 8 team + 4 AI reserved
export const GLOBAL_COLD_MAX_PER_DAY = 40; // 20 team + 20 AI reserved
export const SAFE_WINDOW_START_HOUR_SV = 8; // 8:00 AM America/El_Salvador (UTC-6, no DST)
export const SAFE_WINDOW_END_HOUR_SV = 18; // 6:00 PM America/El_Salvador (UTC-6, no DST)
const SV_OFFSET_MS = 6 * 60 * 60 * 1000;

export function resolveEffectiveWaConnectionState(
  wd: Record<string, any> | null | undefined,
  heal: Record<string, any> | null | undefined,
): string | null {
  const wdTs = wd?.checked_at ? Date.parse(String(wd.checked_at)) : 0;
  const healTs = heal?.completed_at ? Date.parse(String(heal.completed_at)) : 0;
  const wdState = typeof wd?.connection_state === 'string' && wd.connection_state.trim()
    ? wd.connection_state.trim().toLowerCase()
    : null;
  const healState = typeof heal?.connection_after === 'string' && heal.connection_after.trim()
    ? heal.connection_after.trim().toLowerCase()
    : null;
  const chosen = healTs >= wdTs ? (healState || wdState) : (wdState || healState);
  return chosen && chosen !== 'unknown' ? chosen : null;
}

/**
 * Only drain whatsapp_outbox when session is 'open' (or state not yet known on cold boot).
 * When known disconnected ('close' / 'connecting'), keep messages safely queued instead of
 * hammering Evolution API with doomed sendText calls.
 */
export function shouldDrainOutboxNow(
  wd: Record<string, any> | null | undefined,
  heal: Record<string, any> | null | undefined,
): boolean {
  const state = resolveEffectiveWaConnectionState(wd, heal);
  return state === null || state === 'open';
}

/**
 * Builds the Evolution /instance/connect URL.
 * CRITICAL INVARIANT: ?number=<phone> (Pairing Code mode) is ONLY allowed when a human admin
 * explicitly clicked "Reconectar / Generar QR" (manualPairQr === true). Background silent
 * reconnects MUST NEVER pass ?number=, because requesting a pairing code aborts saved-credential
 * reconnection in Baileys/Evolution v2 and forces manual QR re-linking.
 */
export function buildEvoConnectUrl(
  evoBase: string,
  inst: string,
  opts: { manualPairQr: boolean; pairingPhone?: string | null },
): string {
  const cleanInst = shellSafe(inst);
  const base = `${evoBase}/instance/connect/${cleanInst}`;
  if (!opts.manualPairQr) return base;
  const safePhone = shellSafe(digits(opts.pairingPhone || ''));
  return safePhone ? `${base}?number=${safePhone}` : base;
}

export function extractEvoDisconnectionCode(
  evoInfo: unknown,
  instanceName = 'soporte',
): number | null {
  const list = Array.isArray(evoInfo) ? evoInfo : evoInfo && typeof evoInfo === 'object' ? [evoInfo] : [];
  const item =
    list.find((i: any) => String(i?.name || i?.instance?.instanceName || '').toLowerCase() === String(instanceName).toLowerCase()) ||
    list[0] ||
    null;
  const raw = item?.disconnectionReasonCode ?? item?.instance?.disconnectionReasonCode ?? null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export interface WatchdogHealDecision {
  action: 'none' | 'catchup_only' | 'silent_reconnect' | 'sync_baileys_recv';
  reason: string;
  nextConnectingStreak: number;
}

/**
 * Deterministic watchdog decision engine:
 * 1. NEVER restarts/reconnects an instance whose connection state is 'open' (if messages were
 *    missed while open, runs read-only catchup_only without touching the socket).
 * 2. NEVER spams /instance/connect while waiting on a human QR scan (401 or recent QR within 6h).
 * 3. NEVER reacts to transient 2-minute 'connecting' blips (requires 3 consecutive checks = >=6 min).
 * 4. Background heals ALWAYS use 'silent_reconnect' (NO ?number= pairing code).
 */
export function evaluateWatchdogHealDecision(input: {
  connState: string;
  recovered: number;
  baileysUnpatched: boolean;
  nowMs: number;
  lastAutoHealMs: number;
  prevConnectingStreak: number;
  curHeal?: Record<string, any> | null;
  instanceName?: string;
}): WatchdogHealDecision {
  const state = String(input.connState || 'unknown').trim().toLowerCase();
  const nextConnectingStreak = state === 'connecting' ? Math.max(0, Number(input.prevConnectingStreak) || 0) + 1 : 0;
  const canAutoHeal = input.nowMs - (Number(input.lastAutoHealMs) || 0) > WATCHDOG_AUTO_HEAL_COOLDOWN_MS;

  if (input.baileysUnpatched) {
    if (canAutoHeal) {
      return { action: 'sync_baileys_recv', reason: 'watchdog_baileys_status_unpatched', nextConnectingStreak };
    }
    return { action: 'none', reason: 'baileys_patch_cooldown', nextConnectingStreak };
  }

  // HARD INVARIANT: Never restart/reconnect an already OPEN session.
  if (state === 'open') {
    if ((Number(input.recovered) || 0) >= 3) {
      return {
        action: 'catchup_only',
        reason: `watchdog_recovered_${input.recovered}_while_open`,
        nextConnectingStreak: 0,
      };
    }
    return { action: 'none', reason: 'session_open_healthy', nextConnectingStreak: 0 };
  }

  // Respect 6-hour backoff when Evolution already reported 401 (unlinked) or emitted a QR/pairing code.
  const curHeal = input.curHeal || null;
  const curHealAt = curHeal?.completed_at ? Date.parse(String(curHeal.completed_at)) : 0;
  const disconnCode = extractEvoDisconnectionCode(curHeal?.evo_info, input.instanceName || 'soporte');
  const hadQrOrPairing = Boolean(
    curHeal?.restart?.base64 ||
      curHeal?.restart?.code ||
      curHeal?.restart?.qrcode?.base64 ||
      curHeal?.restart?.pairingCode,
  );
  if (curHealAt > 0 && input.nowMs - curHealAt < WATCHDOG_QR_401_BACKOFF_MS && (disconnCode === 401 || hadQrOrPairing)) {
    return {
      action: 'none',
      reason: disconnCode === 401 ? 'awaiting_manual_qr_401' : 'awaiting_manual_qr_scan',
      nextConnectingStreak,
    };
  }

  if (!canAutoHeal) {
    return { action: 'none', reason: 'auto_heal_cooldown', nextConnectingStreak };
  }

  if (state === 'connecting') {
    if (nextConnectingStreak >= WATCHDOG_CONNECTING_STREAK_THRESHOLD) {
      return { action: 'silent_reconnect', reason: 'watchdog_connecting_stuck_6m', nextConnectingStreak };
    }
    return { action: 'none', reason: 'transient_connecting_wait', nextConnectingStreak };
  }

  if (state === 'close') {
    return { action: 'silent_reconnect', reason: 'watchdog_connection_closed', nextConnectingStreak };
  }

  return { action: 'none', reason: `unhandled_state_${state}`, nextConnectingStreak };
}

// =============================================================================
// Unified Anti-Ban Quota Evaluator (El Salvador UTC-6, exact next unlock time)
// =============================================================================

export interface ElSalvadorClock {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  svDayStartUtcMs: number;
}

export function getElSalvadorClock(utcMs: number): ElSalvadorClock {
  const shifted = new Date(utcMs - SV_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const svDayStartUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) + SV_OFFSET_MS;
  return { year, month, day, hour, minute, svDayStartUtcMs };
}

export function isWithinSafeReactivationWindow(utcMs: number): boolean {
  const clk = getElSalvadorClock(utcMs);
  return clk.hour >= SAFE_WINDOW_START_HOUR_SV && clk.hour < SAFE_WINDOW_END_HOUR_SV;
}

export function snapToSafeReactivationWindow(targetUtcMs: number): number {
  const clk = getElSalvadorClock(targetUtcMs);
  if (clk.hour < SAFE_WINDOW_START_HOUR_SV) {
    return clk.svDayStartUtcMs + SAFE_WINDOW_START_HOUR_SV * 3600 * 1000;
  }
  if (clk.hour >= SAFE_WINDOW_END_HOUR_SV) {
    return clk.svDayStartUtcMs + (24 + SAFE_WINDOW_START_HOUR_SV) * 3600 * 1000;
  }
  return targetUtcMs;
}

export function formatElSalvadorTime12h(utcMs: number): string {
  const clk = getElSalvadorClock(utcMs);
  const period = clk.hour >= 12 ? 'p. m.' : 'a. m.';
  const h12 = clk.hour % 12 === 0 ? 12 : clk.hour % 12;
  const mm = String(clk.minute).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}

export function formatNextAllowedLabelSv(targetUtcMs: number, nowMs: number): string {
  const nowClk = getElSalvadorClock(nowMs);
  const targetClk = getElSalvadorClock(targetUtcMs);
  const timeStr = formatElSalvadorTime12h(targetUtcMs);
  const dayDiff = Math.round((targetClk.svDayStartUtcMs - nowClk.svDayStartUtcMs) / (24 * 3600 * 1000));
  if (dayDiff <= 0) return `hoy a las ${timeStr}`;
  if (dayDiff === 1) return `mañana a las ${timeStr}`;
  return `${String(targetClk.day).padStart(2, '0')}/${String(targetClk.month).padStart(2, '0')} a las ${timeStr}`;
}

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

function formatWaitDuration(waitMinutes: number): string {
  if (waitMinutes <= 1) return 'menos de 1 min';
  if (waitMinutes < 60) return `${waitMinutes} min`;
  const h = Math.floor(waitMinutes / 60);
  const m = waitMinutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function evaluateReactivationQuota(input: {
  nowMs: number;
  connectionState: string | null;
  teamTimestampsMs: number[];
  aiHourDistinctCount: number;
  aiDayDistinctCount: number;
  aiOldestHourMs?: number | null;
  aiOldestDayMs?: number | null;
  enforceMinGap?: boolean;
}): ReactivationQuotaStatus {
  const nowMs = input.nowMs;
  const hourCutoff = nowMs - 60 * 60 * 1000;
  const dayCutoff = nowMs - 24 * 60 * 60 * 1000;

  const validDayTs = (input.teamTimestampsMs || [])
    .filter((t) => Number.isFinite(t) && t >= dayCutoff && t <= nowMs + 60_000)
    .sort((a, b) => a - b);
  const validHourTs = validDayTs.filter((t) => t >= hourCutoff);

  const teamUsedHour = validHourTs.length;
  const teamUsedDay = validDayTs.length;
  const teamRemHour = Math.max(0, REACTIVATION_MAX_PER_HOUR - teamUsedHour);
  const teamRemDay = Math.max(0, REACTIVATION_MAX_PER_DAY - teamUsedDay);

  const aiUsedHour = Math.max(0, Number(input.aiHourDistinctCount) || 0);
  const aiUsedDay = Math.max(0, Number(input.aiDayDistinctCount) || 0);
  const aiRemHour = Math.max(0, AI_RESERVED_PER_HOUR - aiUsedHour);
  const aiRemDay = Math.max(0, AI_RESERVED_PER_DAY - aiUsedDay);

  const globalUsedHour = teamUsedHour + aiUsedHour;
  const globalUsedDay = teamUsedDay + aiUsedDay;
  const globalRemHour = Math.max(0, GLOBAL_COLD_MAX_PER_HOUR - globalUsedHour);
  const globalRemDay = Math.max(0, GLOBAL_COLD_MAX_PER_DAY - globalUsedDay);

  const rawConn = input.connectionState ? String(input.connectionState).trim().toLowerCase() : 'unknown';
  const isDisconnected = Boolean(input.connectionState) && rawConn !== 'open';
  const withinWindow = isWithinSafeReactivationWindow(nowMs);

  const latestTeamMs = validDayTs.length > 0 ? validDayTs[validDayTs.length - 1] : 0;
  const elapsedSinceLastMs = latestTeamMs > 0 ? nowMs - latestTeamMs : Infinity;
  const cooldownSeconds =
    latestTeamMs > 0 && elapsedSinceLastMs < REACTIVATION_MIN_GAP_SECONDS * 1000
      ? Math.ceil((REACTIVATION_MIN_GAP_SECONDS * 1000 - elapsedSinceLastMs) / 1000)
      : 0;

  // Next slot refill timestamp (for friendly anticipation even while slots remain)
  const rawNextRefillMs = validHourTs.length > 0 ? validHourTs[0] + 60 * 60 * 1000 + 60_000 : nowMs + 60 * 60 * 1000;
  const nextRefillMs = snapToSafeReactivationWindow(rawNextRefillMs);

  const baseObj = {
    connection_state: rawConn,
    cooldown_seconds: cooldownSeconds,
    next_refill_at: new Date(nextRefillMs).toISOString(),
    next_refill_label: formatNextAllowedLabelSv(nextRefillMs, nowMs),
    team: {
      used_hour: teamUsedHour,
      limit_hour: REACTIVATION_MAX_PER_HOUR,
      remaining_hour: teamRemHour,
      used_day: teamUsedDay,
      limit_day: REACTIVATION_MAX_PER_DAY,
      remaining_day: teamRemDay,
    },
    ai: {
      used_hour: aiUsedHour,
      reserved_hour: AI_RESERVED_PER_HOUR,
      remaining_hour: aiRemHour,
      used_day: aiUsedDay,
      reserved_day: AI_RESERVED_PER_DAY,
      remaining_day: aiRemDay,
    },
    global: {
      used_hour: globalUsedHour,
      limit_hour: GLOBAL_COLD_MAX_PER_HOUR,
      remaining_hour: globalRemHour,
      used_day: globalUsedDay,
      limit_day: GLOBAL_COLD_MAX_PER_DAY,
      remaining_day: globalRemDay,
    },
    business_hours: {
      within_window: withinWindow,
      start_label: '8:00 a. m.',
      end_label: '6:00 p. m.',
      timezone: 'America/El_Salvador',
    },
    pacing: {
      min_seconds: REACTIVATION_MIN_GAP_SECONDS,
      max_seconds: REACTIVATION_MAX_DELAY_SECONDS,
    },
  };

  const makeBlocked = (
    reason: ReactivationBlockReason,
    targetMs: number | null,
    buildMsg: (label: string | null, waitMin: number | null, waitSec: number | null) => string,
  ): ReactivationQuotaStatus => {
    const snapped = targetMs ? snapToSafeReactivationWindow(targetMs) : null;
    const waitSec = snapped ? Math.max(1, Math.ceil((snapped - nowMs) / 1000)) : null;
    const waitMin = waitSec !== null ? Math.max(1, Math.ceil(waitSec / 60)) : null;
    const label = snapped ? formatNextAllowedLabelSv(snapped, nowMs) : null;
    const shortTime = snapped ? formatElSalvadorTime12h(snapped) : null;
    return {
      ...baseObj,
      status_level: 'blocked',
      can_send_now: false,
      remaining_now: 0,
      block_reason: reason,
      block_message: buildMsg(label, waitMin, waitSec),
      next_allowed_at: snapped ? new Date(snapped).toISOString() : null,
      next_allowed_label: label,
      next_allowed_time_short: shortTime,
      wait_minutes: waitMin,
      wait_seconds: waitSec,
    };
  };

  // 1. WhatsApp session disconnected / restricted
  if (isDisconnected) {
    return makeBlocked(
      'whatsapp_disconnected',
      null,
      () =>
        'WhatsApp (+503 7971-8911) está desconectado o en pausa por restricción. Reconecta la sesión en ⚙️ cuando esté habilitada antes de enviar reactivaciones.',
    );
  }

  // 2. Outside safe El Salvador business hours (8:00 AM - 6:00 PM)
  if (!withinWindow) {
    const nextOpenMs = snapToSafeReactivationWindow(nowMs);
    return makeBlocked(
      'outside_business_hours',
      nextOpenMs,
      (label, waitMin) =>
        `Envío pausado fuera de horario seguro (8:00 a. m. – 6:00 p. m. El Salvador) para proteger +503 7971-8911. Se habilita ${label} (en ${formatWaitDuration(waitMin || 1)}).`,
    );
  }

  // 3. Team daily cap (20/24h)
  if (teamRemDay <= 0) {
    const oldest = validDayTs[0] || nowMs;
    const unlockMs = oldest + 24 * 60 * 60 * 1000 + 60_000;
    return makeBlocked(
      'team_daily_limit',
      unlockMs,
      (label, waitMin) =>
        `Escudo Anti-Ban: cupo diario de reactivación completado (${teamUsedDay}/${REACTIVATION_MAX_PER_DAY} en 24h) para proteger +503 7971-8911. Puedes volver a enviar ${label} (en ${formatWaitDuration(waitMin || 1)}).`,
    );
  }

  // 4. Global cold daily cap (40/24h = Team + AI)
  if (globalRemDay <= 0) {
    const candidates = [validDayTs[0], input.aiOldestDayMs].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= dayCutoff,
    );
    const oldest = candidates.length > 0 ? Math.min(...candidates) : nowMs;
    const unlockMs = oldest + 24 * 60 * 60 * 1000 + 60_000;
    return makeBlocked(
      'global_daily_limit',
      unlockMs,
      (label, waitMin) =>
        `Escudo Anti-Ban: límite diario global alcanzado (${globalUsedDay}/${GLOBAL_COLD_MAX_PER_DAY} envíos fríos entre Equipo e IA). Próximo cupo disponible ${label} (en ${formatWaitDuration(waitMin || 1)}).`,
    );
  }

  // 5. Team hourly cap (8/hour)
  if (teamRemHour <= 0) {
    const oldest = validHourTs[0] || nowMs;
    const unlockMs = oldest + 60 * 60 * 1000 + 60_000;
    return makeBlocked(
      'team_hourly_limit',
      unlockMs,
      (label, waitMin) =>
        `Escudo Anti-Ban: límite por hora alcanzado (${teamUsedHour}/${REACTIVATION_MAX_PER_HOUR} reactivaciones en la última hora) para cuidar +503 7971-8911. Puedes enviar el siguiente lote ${label} (faltan ${formatWaitDuration(waitMin || 1)}).`,
    );
  }

  // 6. Global hourly cap (12/hour = Team + AI)
  if (globalRemHour <= 0) {
    const candidates = [validHourTs[0], input.aiOldestHourMs].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= hourCutoff,
    );
    const oldest = candidates.length > 0 ? Math.min(...candidates) : nowMs;
    const unlockMs = oldest + 60 * 60 * 1000 + 60_000;
    return makeBlocked(
      'global_hourly_limit',
      unlockMs,
      (label, waitMin) =>
        `Escudo Anti-Ban: límite horario global alcanzado (${globalUsedHour}/${GLOBAL_COLD_MAX_PER_HOUR} entre Equipo e IA). Próximo cupo disponible ${label} (faltan ${formatWaitDuration(waitMin || 1)}).`,
    );
  }

  // 7. Minimum 45s human pacing gap between reactivation sends (enforced on send_reactivation)
  if (input.enforceMinGap && cooldownSeconds > 0) {
    const unlockMs = latestTeamMs + REACTIVATION_MIN_GAP_SECONDS * 1000;
    return {
      ...baseObj,
      status_level: 'blocked',
      can_send_now: false,
      remaining_now: Math.min(teamRemHour, teamRemDay, globalRemHour, globalRemDay),
      block_reason: 'min_gap_cooldown',
      block_message: `Escudo Anti-Ban: pausa humana mínima de ${REACTIVATION_MIN_GAP_SECONDS} segundos entre envíos. Espera ${cooldownSeconds}s antes del siguiente prospecto.`,
      next_allowed_at: new Date(unlockMs).toISOString(),
      next_allowed_label: `en ${cooldownSeconds} segundos`,
      next_allowed_time_short: formatElSalvadorTime12h(unlockMs),
      wait_minutes: 1,
      wait_seconds: cooldownSeconds,
    };
  }

  const remainingNow = Math.max(0, Math.min(teamRemHour, teamRemDay, globalRemHour, globalRemDay));
  const statusLevel: 'ok' | 'warning' = remainingNow <= 3 || teamRemDay <= 5 ? 'warning' : 'ok';

  return {
    ...baseObj,
    status_level: statusLevel,
    can_send_now: remainingNow > 0,
    remaining_now: remainingNow,
    block_reason: 'ok',
    block_message: `Cupo activo: puedes enviar hasta ${remainingNow} prospecto${remainingNow === 1 ? '' : 's'} ahora (pausa segura ${REACTIVATION_MIN_GAP_SECONDS}–${REACTIVATION_MAX_DELAY_SECONDS}s). El Calificador IA mantiene su cupo protegido.`,
    next_allowed_at: null,
    next_allowed_label: null,
    next_allowed_time_short: null,
    wait_minutes: null,
    wait_seconds: null,
  };
}
