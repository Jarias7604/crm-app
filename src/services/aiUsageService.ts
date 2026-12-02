import { supabase } from './supabase';

export interface AiUsageSummary {
    totalCostUsd: number;
    todayCostUsd: number;
    totalCalls: number;
    todayCalls: number;
    uniqueLeadsCount: number;
    avgCostPerLeadUsd: number;
    avgCostPerMessageUsd: number;
    qualifierCostUsd: number;
    qualifierCalls: number;
    qualifierChatCostUsd: number;
    qualifierChatCalls: number;
    qualifierChatTokens: number;
    followupCostUsd: number;
    followupCalls: number;
    followupTokens: number;
    whisperCostUsd: number;
    whisperCalls: number;
    whisperMinutes: number;
    adsPlannerCostUsd: number;
    adsPlannerCalls: number;
    supportCostUsd: number;
    supportCalls: number;
    totalTokens: number;
}

export function createEmptyAiUsageSummary(): AiUsageSummary {
    return {
        totalCostUsd: 0,
        todayCostUsd: 0,
        totalCalls: 0,
        todayCalls: 0,
        uniqueLeadsCount: 0,
        avgCostPerLeadUsd: 0,
        avgCostPerMessageUsd: 0,
        qualifierCostUsd: 0,
        qualifierCalls: 0,
        qualifierChatCostUsd: 0,
        qualifierChatCalls: 0,
        qualifierChatTokens: 0,
        followupCostUsd: 0,
        followupCalls: 0,
        followupTokens: 0,
        whisperCostUsd: 0,
        whisperCalls: 0,
        whisperMinutes: 0,
        adsPlannerCostUsd: 0,
        adsPlannerCalls: 0,
        supportCostUsd: 0,
        supportCalls: 0,
        totalTokens: 0,
    };
}

const ymdFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getYmdFormatter(timeZone: string): Intl.DateTimeFormat | null {
    const cached = ymdFormatterCache.get(timeZone);
    if (cached) return cached;
    try {
        const fmt = new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
        ymdFormatterCache.set(timeZone, fmt);
        return fmt;
    } catch {
        return null;
    }
}

function getMonthStartIso(timeZone = 'America/El_Salvador'): string {
    try {
        const fmt = getYmdFormatter(timeZone);
        const ymd = fmt ? fmt.format(new Date()) : new Date().toISOString().slice(0, 10);
        return new Date(`${ymd.slice(0, 7)}-01T00:00:00-06:00`).toISOString();
    } catch {
        const now = new Date();
        return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 6, 0, 0)).toISOString();
    }
}

function getTodayStartIso(timeZone = 'America/El_Salvador'): string {
    try {
        const fmt = getYmdFormatter(timeZone);
        const ymd = fmt ? fmt.format(new Date()) : new Date().toISOString().slice(0, 10);
        return new Date(`${ymd}T00:00:00-06:00`).toISOString();
    } catch {
        return new Date().toISOString().slice(0, 10) + 'T06:00:00.000Z';
    }
}

function getTodayDateKey(isoOrDate: string | Date, timeZone = 'America/El_Salvador'): string {
    const fmt = getYmdFormatter(timeZone);
    if (fmt) {
        try {
            return fmt.format(typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate);
        } catch {
            // fallback below
        }
    }
    return new Date(isoOrDate).toISOString().slice(0, 10);
}

export const aiUsageService = {
    async getUsageSummary(companyId: string, startDateIso?: string): Promise<AiUsageSummary> {
        if (!companyId) return createEmptyAiUsageSummary();
        const sinceIso = startDateIso || getMonthStartIso();
        const todayStartIso = getTodayStartIso();
        const todayKey = getTodayDateKey(new Date());

        try {
            // Fast path: server-side SQL aggregation (1 row, <15ms, no 5,000-row client download)
            const { data: rpcData, error: rpcError } = await supabase.rpc('get_ai_usage_summary', {
                p_company_id: companyId,
                p_since: sinceIso,
                p_today_start: todayStartIso,
            });
            if (!rpcError && rpcData && typeof rpcData === 'object') {
                const r = rpcData as Record<string, any>;
                const totalCostUsd = Number(r.totalCostUsd) || 0;
                const totalCalls = Number(r.totalCalls) || 0;
                const uniqueLeadsCount = Number(r.uniqueLeadsCount) || 0;
                const qualifierChatCostUsd = Number(r.qualifierChatCostUsd) || 0;
                const qualifierChatCalls = Number(r.qualifierChatCalls) || 0;
                const followupCostUsd = Number(r.followupCostUsd) || 0;
                const followupCalls = Number(r.followupCalls) || 0;
                const whisperSeconds = Number(r.whisperSeconds) || 0;
                return {
                    totalCostUsd,
                    todayCostUsd: Number(r.todayCostUsd) || 0,
                    totalCalls,
                    todayCalls: Number(r.todayCalls) || 0,
                    uniqueLeadsCount,
                    avgCostPerLeadUsd: uniqueLeadsCount > 0 ? totalCostUsd / uniqueLeadsCount : 0,
                    avgCostPerMessageUsd: totalCalls > 0 ? totalCostUsd / totalCalls : 0,
                    qualifierCostUsd: qualifierChatCostUsd + followupCostUsd,
                    qualifierCalls: qualifierChatCalls + followupCalls,
                    qualifierChatCostUsd,
                    qualifierChatCalls,
                    qualifierChatTokens: Number(r.qualifierChatTokens) || 0,
                    followupCostUsd,
                    followupCalls,
                    followupTokens: Number(r.followupTokens) || 0,
                    whisperCostUsd: Number(r.whisperCostUsd) || 0,
                    whisperCalls: Number(r.whisperCalls) || 0,
                    whisperMinutes: Number((whisperSeconds / 60).toFixed(1)),
                    adsPlannerCostUsd: Number(r.adsPlannerCostUsd) || 0,
                    adsPlannerCalls: Number(r.adsPlannerCalls) || 0,
                    supportCostUsd: Number(r.supportCostUsd) || 0,
                    supportCalls: Number(r.supportCalls) || 0,
                    totalTokens: Number(r.totalTokens) || 0,
                };
            }

            // Graceful fallback while migration rolls out (uses cached single Intl.DateTimeFormat)
            const { data, error } = await supabase
                .from('ai_usage_logs')
                .select('feature, total_tokens, audio_seconds, estimated_cost_usd, lead_id, created_at')
                .eq('company_id', companyId)
                .gte('created_at', sinceIso)
                .order('created_at', { ascending: false })
                .limit(5000);

            if (error || !Array.isArray(data)) {
                return createEmptyAiUsageSummary();
            }

            const summary = createEmptyAiUsageSummary();
            const uniqueLeadIds = new Set<string>();
            let totalAudioSec = 0;

            for (const row of data) {
                const cost = Number(row.estimated_cost_usd) || 0;
                const tokens = Number(row.total_tokens) || 0;
                const audioSec = Number(row.audio_seconds) || 0;
                const feat = String(row.feature || '');

                summary.totalCostUsd += cost;
                summary.totalCalls += 1;
                summary.totalTokens += tokens;

                if (row.lead_id) {
                    uniqueLeadIds.add(String(row.lead_id));
                }
                if (row.created_at && getTodayDateKey(row.created_at) === todayKey) {
                    summary.todayCostUsd += cost;
                    summary.todayCalls += 1;
                }

                if (feat === 'lead_qualifier' || feat === 'lead_qualifier_sim') {
                    summary.qualifierChatCostUsd += cost;
                    summary.qualifierChatCalls += 1;
                    summary.qualifierChatTokens += tokens;
                    summary.qualifierCostUsd += cost;
                    summary.qualifierCalls += 1;
                } else if (feat === 'lead_qualifier_followup') {
                    summary.followupCostUsd += cost;
                    summary.followupCalls += 1;
                    summary.followupTokens += tokens;
                    summary.qualifierCostUsd += cost;
                    summary.qualifierCalls += 1;
                } else if (feat === 'whisper_audio') {
                    summary.whisperCostUsd += cost;
                    summary.whisperCalls += 1;
                    totalAudioSec += audioSec;
                } else if (feat === 'meta_ads_ai_planner') {
                    summary.adsPlannerCostUsd += cost;
                    summary.adsPlannerCalls += 1;
                } else {
                    summary.supportCostUsd += cost;
                    summary.supportCalls += 1;
                }
            }

            summary.uniqueLeadsCount = uniqueLeadIds.size;
            summary.avgCostPerLeadUsd =
                summary.uniqueLeadsCount > 0 ? summary.totalCostUsd / summary.uniqueLeadsCount : 0;
            summary.avgCostPerMessageUsd =
                summary.totalCalls > 0 ? summary.totalCostUsd / summary.totalCalls : 0;
            summary.whisperMinutes = Number((totalAudioSec / 60).toFixed(1));

            return summary;
        } catch {
            return createEmptyAiUsageSummary();
        }
    },
};
