import type { LeadStatus } from '../types';

/**
 * Single Source of Truth for Lead Lifecycle & Follow-up Closure Rules (Arias CRM).
 *
 * Keeps Leads, QuickCallLogger, LeadDetailPanel, Calendar, and Performance Reports
 * strictly aligned with the same terminal statuses used by WhatsApp / AI Qualifier triggers.
 */

export type LeadStatusCategory = 'active' | 'won' | 'lost' | 'discarded';

export const WON_LEAD_STATUSES: readonly LeadStatus[] = ['Cerrado', 'Cliente'] as const;
export const LOST_LEAD_STATUSES: readonly LeadStatus[] = ['Perdido'] as const;
export const DISCARDED_LEAD_STATUSES: readonly LeadStatus[] = ['Erróneo'] as const;
export const TERMINAL_LEAD_STATUSES: readonly LeadStatus[] = [
    'Cerrado',
    'Cliente',
    'Perdido',
    'Erróneo',
] as const;

export const ERRONEOUS_DISCARD_REASONS: readonly string[] = [
    'Número equivocado / no existe',
    'Sin WhatsApp / incontactable',
    'Spam / formulario falso',
    'Lead duplicado',
    'Fuera de mercado / no califica',
    'Otro motivo',
] as const;

export const MIN_LOSS_NOTES_LENGTH = 8;
export const MIN_WON_NOTES_LENGTH = 5;
export const MIN_DISCARD_NOTES_LENGTH = 5;

function normalizeStatus(status?: string | null): string {
    return String(status || '').trim().toLowerCase();
}

export function getLeadStatusCategory(status?: string | null): LeadStatusCategory {
    const norm = normalizeStatus(status);
    if (norm === 'cerrado' || norm === 'cliente' || norm === 'ganado' || norm === 'won') {
        return 'won';
    }
    if (norm === 'perdido' || norm === 'lost') {
        return 'lost';
    }
    if (norm === 'erróneo' || norm === 'erroneo' || norm === 'descartado' || norm === 'spam') {
        return 'discarded';
    }
    return 'active';
}

export function isTerminalLeadStatus(status?: string | null): boolean {
    return getLeadStatusCategory(status) !== 'active';
}

export function isWonLeadStatus(status?: string | null): boolean {
    return getLeadStatusCategory(status) === 'won';
}

export function isLostLeadStatus(status?: string | null): boolean {
    return getLeadStatusCategory(status) === 'lost';
}

export function isDiscardedLeadStatus(status?: string | null): boolean {
    return getLeadStatusCategory(status) === 'discarded';
}

/** Active pipeline statuses expect a next commercial follow-up. Terminal statuses do NOT. */
export function requiresNextFollowUp(status?: string | null): boolean {
    return getLeadStatusCategory(status) === 'active';
}

/** Won deals may optionally schedule a post-sale / onboarding touchpoint (OFF by default). */
export function allowsOptionalFollowUp(status?: string | null): boolean {
    const cat = getLeadStatusCategory(status);
    return cat === 'active' || cat === 'won';
}

/** Whenever a lead enters a terminal status, pending commercial follow-ups must be auto-cancelled. */
export function shouldAutoCancelPendingFollowUps(status?: string | null): boolean {
    return isTerminalLeadStatus(status);
}

export function buildFollowUpCancelReason(status?: string | null): string {
    const clean = String(status || '').trim() || 'terminal';
    return `status_${clean}`;
}

export function isCancelledFollowUp(fu?: {
    cancelled_at?: string | null;
    cancelled_reason?: string | null;
} | null): boolean {
    if (!fu) return false;
    return Boolean(fu.cancelled_at || (fu.cancelled_reason && String(fu.cancelled_reason).trim()));
}

/**
 * Filters follow_ups for Calendar and active agenda views:
 * - Always excludes administratively cancelled follow-ups (never shown as pending OR overdue, never inflate KPIs).
 * - Excludes uncompleted follow-ups belonging to leads that are ALREADY in a terminal status,
 *   while preserving historical completed follow-ups for full audit traceability.
 */
export function filterActiveCalendarFollowUps<
    T extends {
        completed?: boolean | null;
        cancelled_at?: string | null;
        cancelled_reason?: string | null;
        lead?: { status?: string | null } | null;
    },
>(items: T[]): T[] {
    return (items || []).filter((item) => {
        if (!item) return false;
        if (isCancelledFollowUp(item)) return false;
        if (!item.completed && item.lead?.status && isTerminalLeadStatus(item.lead.status)) {
            return false;
        }
        return true;
    });
}

export interface CycleClosureValidationInput {
    targetStatus: LeadStatus | string;
    lostReasonId?: string | null;
    discardReason?: string | null;
    notes?: string | null;
    wonDate?: string | null;
}

export interface CycleClosureValidationResult {
    valid: boolean;
    missingFields: Array<'lost_reason' | 'discard_reason' | 'notes' | 'won_date'>;
    title: string;
    guidance: string;
}

/**
 * Intuitive, actionable validation before closing a commercial cycle (Perdido, Erróneo, Cerrado/Cliente).
 * Explains clearly to the sales advisor WHAT is missing and WHY so cycles are never closed blank.
 */
export function validateCycleClosure(input: CycleClosureValidationInput): CycleClosureValidationResult {
    const category = getLeadStatusCategory(input.targetStatus);
    const notes = String(input.notes || '').trim();
    const missingFields: Array<'lost_reason' | 'discard_reason' | 'notes' | 'won_date'> = [];

    if (category === 'lost') {
        if (!String(input.lostReasonId || '').trim()) {
            missingFields.push('lost_reason');
        }
        if (notes.length < MIN_LOSS_NOTES_LENGTH) {
            missingFields.push('notes');
        }
        if (missingFields.length > 0) {
            const steps: string[] = [];
            if (missingFields.includes('lost_reason')) {
                steps.push('1) Selecciona el motivo de pérdida');
            }
            if (missingFields.includes('notes')) {
                steps.push(
                    `${steps.length + 1}) Agrega una nota breve del cierre (mín. ${MIN_LOSS_NOTES_LENGTH} caracteres, ej. qué respondió el cliente o por qué no avanzó)`
                );
            }
            return {
                valid: false,
                missingFields,
                title: 'Completa la información antes de marcar como Perdido',
                guidance: steps.join(' · '),
            };
        }
        return { valid: true, missingFields: [], title: '', guidance: '' };
    }

    if (category === 'discarded') {
        const hasReason = Boolean(String(input.discardReason || '').trim());
        const hasNotes = notes.length >= MIN_DISCARD_NOTES_LENGTH;
        if (!hasReason) missingFields.push('discard_reason');
        if (!hasNotes) missingFields.push('notes');
        // Require either a quick discard reason chip + optional details, OR require both if "Otro motivo" is chosen
        const isOther = String(input.discardReason || '').trim().toLowerCase().startsWith('otro');
        if (!hasReason || (isOther && !hasNotes) || (!hasReason && !hasNotes)) {
            return {
                valid: false,
                missingFields: !hasReason ? ['discard_reason', ...(hasNotes ? [] : ['notes' as const])] : ['notes'],
                title: 'Indica el motivo antes de marcar como Erróneo',
                guidance: !hasReason
                    ? 'Selecciona una causa rápida (ej. Número equivocado, Spam o Duplicado) y agrega una nota breve si aplica.'
                    : `Al elegir "Otro motivo", escribe una nota breve (mín. ${MIN_DISCARD_NOTES_LENGTH} caracteres) explicando por qué se descarta.`,
            };
        }
        return { valid: true, missingFields: [], title: '', guidance: '' };
    }

    if (category === 'won') {
        if (!String(input.wonDate || '').trim()) {
            missingFields.push('won_date');
        }
        if (notes.length < MIN_WON_NOTES_LENGTH) {
            missingFields.push('notes');
        }
        if (missingFields.length > 0) {
            const steps: string[] = [];
            if (missingFields.includes('won_date')) {
                steps.push('1) Selecciona la fecha oficial de cierre');
            }
            if (missingFields.includes('notes')) {
                steps.push(
                    `${steps.length + 1}) Escribe una nota breve de cierre o acuerdo comercial (mín. ${MIN_WON_NOTES_LENGTH} caracteres)`
                );
            }
            return {
                valid: false,
                missingFields,
                title: 'Agrega el detalle de cierre antes de confirmar la venta',
                guidance: steps.join(' · '),
            };
        }
        return { valid: true, missingFields: [], title: '', guidance: '' };
    }

    return { valid: true, missingFields: [], title: '', guidance: '' };
}
