import type { Lead } from '../types';

export type DuplicatePolicy = 'block_exact' | 'warn_only';

export type DuplicateMatchReason =
    | 'exact_phone'
    | 'exact_email'
    | 'similar_name'
    | 'similar_company';

export type DuplicateMatchStrength = 'exact' | 'possible';

export interface GlobalDuplicateMatch {
    lead_id: string;
    name: string;
    company_name: string | null;
    status: string;
    assigned_to: string | null;
    assigned_to_name: string;
    last_follow_up_at: string | null;
    created_at: string;
    match_reasons: DuplicateMatchReason[];
    match_strength: DuplicateMatchStrength;
    is_mine: boolean;
    duplicate_policy?: DuplicatePolicy;
}

export interface BlindGlobalSearchMatch {
    lead_id: string;
    name: string;
    company_name: string | null;
    status: string;
    assigned_to: string | null;
    assigned_to_name: string;
    last_follow_up_at: string | null;
    created_at: string;
    match_field: 'phone' | 'email' | 'name' | 'company';
}

export interface DuplicateGuardDecision {
    action: 'allow' | 'warn_confirm' | 'block_exact';
    exactMatches: GlobalDuplicateMatch[];
    possibleMatches: GlobalDuplicateMatch[];
    policy: DuplicatePolicy;
    message: string;
}

export interface DuplicateCluster {
    id: string;
    companyId: string;
    matchType: 'exact_phone' | 'exact_email' | 'similar_name';
    matchKey: string;
    matchLabel: string;
    strength: DuplicateMatchStrength;
    leads: Lead[];
}

export interface MergedLeadPreview {
    winnerId: string;
    duplicateId: string;
    enrichedFields: Array<{ field: string; label: string; value: string }>;
    combinedContactCount: number;
    resultingValue: number;
    resultingClosingAmount: number;
    resultingNextFollowUpDate: string | null;
    transfersQuoteFromDuplicate: boolean;
    hasQuoteOverall: boolean;
    mergedNotes: string | null;
}

/**
 * Mirrors SQL `public.normalize_phone_dedupe`:
 * strips all non-digits; <7 digits => ''; >=8 digits => rightmost 8 digits; 7 digits => all 7.
 * Ensures "+503 7971-8911", "50379718911", and "7971-8911" all produce "79718911".
 */
export function normalizePhoneForDedupe(raw?: string | null): string {
    const digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length < 7) return '';
    if (digits.length >= 8) return digits.slice(-8);
    return digits;
}

/**
 * Mirrors SQL `public.normalize_text_dedupe`:
 * removes accents/diacritics, lowercases, collapses internal spaces, trims.
 */
export function normalizeTextForDedupe(raw?: string | null): string {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Normalized email suitable for exact case-insensitive duplicate matching.
 */
export function normalizeEmailForDedupe(raw?: string | null): string {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean.length < 5 || !clean.includes('@')) return '';
    return clean;
}

export function getMatchReasonLabel(reason: DuplicateMatchReason): string {
    switch (reason) {
        case 'exact_phone':
            return 'Mismo teléfono';
        case 'exact_email':
            return 'Mismo correo';
        case 'similar_name':
            return 'Nombre similar';
        case 'similar_company':
            return 'Misma empresa';
        default:
            return 'Coincidencia';
    }
}

export function hasEnoughSignalForDuplicateCheck(input: {
    phone?: string | null;
    email?: string | null;
    name?: string | null;
    company_name?: string | null;
}): boolean {
    return (
        normalizePhoneForDedupe(input.phone).length >= 7 ||
        normalizeEmailForDedupe(input.email).length >= 5 ||
        normalizeTextForDedupe(input.name).length >= 4 ||
        normalizeTextForDedupe(input.company_name).length >= 5
    );
}

/**
 * Evaluates whether lead creation should be allowed, require explicit confirmation, or hard-blocked.
 */
export function evaluateDuplicateGuard(
    matches: GlobalDuplicateMatch[],
    policy: DuplicatePolicy = 'block_exact',
    userConfirmedDistinct = false
): DuplicateGuardDecision {
    const exactMatches = matches.filter((m) => m.match_strength === 'exact');
    const possibleMatches = matches.filter((m) => m.match_strength !== 'exact');

    if (matches.length === 0) {
        return {
            action: 'allow',
            exactMatches,
            possibleMatches,
            policy,
            message: '',
        };
    }

    if (exactMatches.length > 0 && policy === 'block_exact') {
        return {
            action: 'block_exact',
            exactMatches,
            possibleMatches,
            policy,
            message:
                'Ya existe un prospecto con el mismo teléfono o correo electrónico en esta empresa. Solicita transferencia o abre la ficha existente para evitar duplicados.',
        };
    }

    if (!userConfirmedDistinct) {
        return {
            action: 'warn_confirm',
            exactMatches,
            possibleMatches,
            policy,
            message:
                exactMatches.length > 0
                    ? 'Se detectó una coincidencia exacta en la empresa. Confirma explícitamente que deseas crear una ficha aparte.'
                    : 'Se detectaron prospectos con nombre o empresa similar. Verifica si ya existe antes de crearlo.',
        };
    }

    return {
        action: 'allow',
        exactMatches,
        possibleMatches,
        policy,
        message: '',
    };
}

/**
 * Computes a richness score to pick the best default "Winner" lead inside a duplicate cluster.
 * Prefers leads with more activity, higher value, quote attached, complete contact data, and earlier creation.
 */
export function scoreLeadCompleteness(lead: Lead): number {
    let score = 0;
    if (normalizePhoneForDedupe(lead.phone)) score += 15;
    if (normalizeEmailForDedupe(lead.email)) score += 15;
    if (lead.company_name?.trim()) score += 8;
    if (lead.document_path || (lead.cotizaciones?.length ?? 0) > 0) score += 25;
    if ((lead.contact_count || 0) > 0) score += Math.min(30, (lead.contact_count || 0) * 5);
    if ((lead.value || 0) > 0) score += 12;
    if ((lead.closing_amount || 0) > 0) score += 20;
    if (lead.last_follow_up_at) score += 10;
    if (lead.status === 'Cerrado' || lead.status === 'Cliente') score += 40;
    if (lead.status === 'Negociación') score += 20;
    return score;
}

/**
 * Clusters existing leads into duplicate groups for the Admin Duplicate Detector (Pilar 3).
 * Strictly partitions by `company_id` first so multi-station rollups ("Todas las Estaciones")
 * NEVER mix leads across different companies/workspaces.
 */
export function groupDuplicateLeads(leads: Lead[]): DuplicateCluster[] {
    if (!Array.isArray(leads) || leads.length < 2) return [];

    // Partition strictly by company_id so every cluster is 100% mergeable inside its own tenant/station
    const leadsByCompany = new Map<string, Lead[]>();
    for (const lead of leads) {
        if (!lead?.id) continue;
        const cid = lead.company_id || '__default__';
        const bucket = leadsByCompany.get(cid) || [];
        bucket.push(lead);
        leadsByCompany.set(cid, bucket);
    }

    const result: DuplicateCluster[] = [];

    for (const [companyId, companyLeads] of leadsByCompany.entries()) {
        if (companyLeads.length < 2) continue;

        const parent = new Map<string, string>();
        const find = (id: string): string => {
            let cur = id;
            while (parent.get(cur) !== cur) {
                cur = parent.get(cur)!;
            }
            let x = id;
            while (parent.get(x) !== cur) {
                const next = parent.get(x)!;
                parent.set(x, cur);
                x = next;
            }
            return cur;
        };
        const union = (a: string, b: string) => {
            const ra = find(a);
            const rb = find(b);
            if (ra !== rb) parent.set(rb, ra);
        };

        const byPhone = new Map<string, string[]>();
        const byEmail = new Map<string, string[]>();
        const byName = new Map<string, string[]>();

        for (const lead of companyLeads) {
            parent.set(lead.id, lead.id);

            const normPhone = normalizePhoneForDedupe(lead.phone);
            if (normPhone) {
                const arr = byPhone.get(normPhone) || [];
                arr.push(lead.id);
                byPhone.set(normPhone, arr);
            }

            const normEmail = normalizeEmailForDedupe(lead.email);
            if (normEmail) {
                const arr = byEmail.get(normEmail) || [];
                arr.push(lead.id);
                byEmail.set(normEmail, arr);
            }

            const normName = normalizeTextForDedupe(lead.name);
            const wordCount = normName ? normName.split(' ').filter(Boolean).length : 0;
            // Require >= 2 words (or >= 10 chars) so generic single names like "Juan" don't over-group
            if (normName && ((wordCount >= 2 && normName.length >= 6) || normName.length >= 10)) {
                const arr = byName.get(normName) || [];
                arr.push(lead.id);
                byName.set(normName, arr);
            }
        }

        const linkGroup = (ids: string[]) => {
            if (ids.length < 2) return;
            for (let i = 1; i < ids.length; i++) {
                union(ids[0], ids[i]);
            }
        };

        const rootMeta = new Map<
            string,
            { matchType: 'exact_phone' | 'exact_email' | 'similar_name'; matchKey: string; matchLabel: string; priority: number }
        >();

        for (const ids of byPhone.values()) linkGroup(ids);
        for (const ids of byEmail.values()) linkGroup(ids);
        for (const ids of byName.values()) linkGroup(ids);

        const assignMeta = (
            ids: string[],
            matchType: 'exact_phone' | 'exact_email' | 'similar_name',
            matchKey: string,
            matchLabel: string,
            priority: number
        ) => {
            if (ids.length < 2) return;
            const root = find(ids[0]);
            const existing = rootMeta.get(root);
            if (!existing || priority < existing.priority) {
                rootMeta.set(root, { matchType, matchKey, matchLabel, priority });
            }
        };

        for (const [phoneKey, ids] of byPhone.entries()) {
            assignMeta(ids, 'exact_phone', phoneKey, `Mismo teléfono (···${phoneKey.slice(-4)})`, 1);
        }
        for (const [emailKey, ids] of byEmail.entries()) {
            assignMeta(ids, 'exact_email', emailKey, `Mismo correo (${emailKey})`, 2);
        }
        for (const [nameKey, ids] of byName.entries()) {
            assignMeta(ids, 'similar_name', nameKey, `Mismo nombre (${nameKey})`, 3);
        }

        const clustersByRoot = new Map<string, Lead[]>();
        for (const lead of companyLeads) {
            const root = find(lead.id);
            const list = clustersByRoot.get(root) || [];
            list.push(lead);
            clustersByRoot.set(root, list);
        }

        for (const [root, clusterLeads] of clustersByRoot.entries()) {
            if (clusterLeads.length < 2) continue;
            const meta = rootMeta.get(root) || {
                matchType: 'similar_name' as const,
                matchKey: root,
                matchLabel: 'Coincidencia detectada',
                priority: 3,
            };

            const sortedLeads = [...clusterLeads].sort((a, b) => {
                const scoreDiff = scoreLeadCompleteness(b) - scoreLeadCompleteness(a);
                if (scoreDiff !== 0) return scoreDiff;
                return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
            });

            result.push({
                id: `${companyId}:${meta.matchType}:${meta.matchKey}:${sortedLeads[0].id}`,
                companyId,
                matchType: meta.matchType,
                matchKey: meta.matchKey,
                matchLabel: meta.matchLabel,
                strength: meta.matchType === 'similar_name' ? 'possible' : 'exact',
                leads: sortedLeads,
            });
        }
    }

    // Sort clusters: exact duplicates first, then largest clusters, then most recent activity
    return result.sort((a, b) => {
        if (a.strength !== b.strength) return a.strength === 'exact' ? -1 : 1;
        if (b.leads.length !== a.leads.length) return b.leads.length - a.leads.length;
        const aTime = Math.max(...a.leads.map((l) => new Date(l.last_follow_up_at || l.created_at || 0).getTime()));
        const bTime = Math.max(...b.leads.map((l) => new Date(l.last_follow_up_at || l.created_at || 0).getTime()));
        return bTime - aTime;
    });
}

/**
 * Mirrors SQL `merge_duplicate_leads` smart follow-up selection:
 * Prefers the SOONEST upcoming follow-up (>= now - 1h) across BOTH leads
 * (so tomorrow's demo 05 DIC beats a later 08 DIC reminder!), else latest non-null date.
 */
export function resolveMergedNextFollowUpDate(
    winnerDate?: string | null,
    duplicateDate?: string | null,
    nowMs = Date.now()
): string | null {
    const parseTs = (iso?: string | null): number | null => {
        if (!iso || !String(iso).trim()) return null;
        const t = new Date(iso).getTime();
        return Number.isNaN(t) ? null : t;
    };

    const wTs = parseTs(winnerDate);
    const dTs = parseTs(duplicateDate);
    if (wTs === null && dTs === null) return null;
    if (wTs === null) return duplicateDate || null;
    if (dTs === null) return winnerDate || null;

    const graceCutoff = nowMs - 3600_000;
    const wUpcoming = wTs >= graceCutoff;
    const dUpcoming = dTs >= graceCutoff;

    if (wUpcoming && dUpcoming) {
        return dTs < wTs ? duplicateDate! : winnerDate!;
    }
    if (dUpcoming) return duplicateDate!;
    if (wUpcoming) return winnerDate!;
    return dTs > wTs ? duplicateDate! : winnerDate!;
}

/**
 * Previews what fields will be filled/merged when consolidating `duplicate` into `winner`.
 */
export function buildMergedLeadPreview(
    winner: Lead,
    duplicate: Lead,
    nowMs = Date.now()
): MergedLeadPreview {
    const enrichedFields: Array<{ field: string; label: string; value: string }> = [];

    const candidates: Array<{ field: keyof Lead; label: string }> = [
        { field: 'phone', label: 'Teléfono' },
        { field: 'email', label: 'Correo' },
        { field: 'company_name', label: 'Empresa' },
        { field: 'address', label: 'Dirección' },
        { field: 'industry', label: 'Rubro' },
        { field: 'source', label: 'Origen' },
    ];

    for (const c of candidates) {
        const wVal = String(winner[c.field] || '').trim();
        const dVal = String(duplicate[c.field] || '').trim();
        if (!wVal && dVal) {
            enrichedFields.push({ field: String(c.field), label: c.label, value: dVal });
        }
    }

    const winnerHasQuote =
        Boolean(winner.document_path?.startsWith('cotizacion:')) ||
        (winner.cotizaciones?.length ?? 0) > 0;
    const dupHasQuote =
        Boolean(duplicate.document_path?.startsWith('cotizacion:')) ||
        (duplicate.cotizaciones?.length ?? 0) > 0;
    const transfersQuoteFromDuplicate = !winnerHasQuote && dupHasQuote;

    const resultingNextFollowUpDate = resolveMergedNextFollowUpDate(
        winner.next_followup_date,
        duplicate.next_followup_date,
        nowMs
    );

    const wNotes = String(winner.next_action_notes || '').trim();
    const dNotes = String(duplicate.next_action_notes || '').trim();
    let mergedNotes: string | null = wNotes || dNotes || null;
    if (wNotes && dNotes && wNotes !== dNotes) {
        mergedNotes = `${wNotes}\n---\n[Fusionado de ${duplicate.name || 'duplicado'}]: ${dNotes}`;
    }

    return {
        winnerId: winner.id,
        duplicateId: duplicate.id,
        enrichedFields,
        combinedContactCount: (winner.contact_count || 0) + (duplicate.contact_count || 0),
        resultingValue: Math.max(winner.value || 0, duplicate.value || 0),
        resultingClosingAmount: Math.max(winner.closing_amount || 0, duplicate.closing_amount || 0),
        resultingNextFollowUpDate,
        transfersQuoteFromDuplicate,
        hasQuoteOverall: winnerHasQuote || dupHasQuote,
        mergedNotes,
    };
}
