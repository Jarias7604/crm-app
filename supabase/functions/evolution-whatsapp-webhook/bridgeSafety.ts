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
