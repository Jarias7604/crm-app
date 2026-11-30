import type {
    CampaignNormalizedStatus,
    CampaignWinnerSummary,
    MetaAdsCampaignPoint,
    MetaAdsMonitorHeartbeat,
    MetaAdsWonDealItem,
} from '../../services/social/metaAdsService';
export {
    buildStandardizedCampaignName,
    canManageMetaAdsRole,
    computeCampaignHealthAlerts,
    type MetaCampaignHealthAlert,
} from '../../../supabase/functions/meta-ads-insights/helpers';

/**
 * "Última revisión automática: hace X min" — the visible proof that the 15-min monitor runs.
 * ok (green) ≤ 20 min · late (amber) ≤ 45 min · down (red) > 45 min, never ran, or last run failed.
 */
export function formatMonitorHeartbeat(
    hb: MetaAdsMonitorHeartbeat | null | undefined,
    nowMs = Date.now(),
): { label: string; tone: 'ok' | 'late' | 'down'; minutesAgo: number | null; detail: string } {
    const cronIso = hb?.last_cron_run_at || null;
    const cronMs = cronIso ? Date.parse(cronIso) : NaN;
    if (!hb || !Number.isFinite(cronMs)) {
        return {
            label: 'Monitor automático: sin revisiones registradas aún',
            tone: 'down',
            minutesAgo: null,
            detail: 'El monitor de 15 min todavía no ha reportado una ejecución.',
        };
    }
    const minutesAgo = Math.max(0, Math.floor((nowMs - cronMs) / 60_000));
    const ago =
        minutesAgo < 1
            ? 'hace menos de 1 min'
            : minutesAgo < 60
              ? `hace ${minutesAgo} min`
              : `hace ${Math.floor(minutesAgo / 60)} h ${minutesAgo % 60} min`;
    const failed = hb.last_status === 'error' && hb.last_source === 'cron';
    const tone: 'ok' | 'late' | 'down' = failed || minutesAgo > 45 ? 'down' : minutesAgo > 20 ? 'late' : 'ok';
    const detail = failed
        ? `Última revisión con error: ${hb.last_error || 'sin detalle'}`
        : `${hb.checked_campaigns} campaña(s) activa(s) revisada(s) · ${hb.paused_count} auto-pausa(s)`;
    return { label: `Última revisión automática: ${ago}`, tone, minutesAgo, detail };
}

/**
 * Splits "Inversión total" so the subtitle ALWAYS adds up to the big number (to the cent):
 * Leads + Crecimiento + IA = Total.
 */
export function buildInvestmentBreakdown(input: {
    totalInvestment: number;
    metaSpend: number;
    leadSpend: number;
    otherSpend: number;
    aiCost: number;
}): string {
    const toCents = (n: number) => Math.round((Number(n) || 0) * 100);
    const totalC = toCents(input.totalInvestment);
    const otherC = Math.max(0, toCents(input.otherSpend));
    const metaC = toCents(input.metaSpend);
    const leadC = otherC > 0 ? Math.max(0, metaC - otherC) : metaC;
    const aiC = Math.max(0, totalC - leadC - otherC);
    const parts: string[] = [];
    if (otherC > 0) {
        parts.push(`${fmtUsd(leadC / 100)} Leads`, `${fmtUsd(otherC / 100)} Crecimiento`);
    } else {
        parts.push(`Meta Ads ${fmtUsd(leadC / 100)}`);
    }
    if (aiC > 0) {
        parts.push(`IA ${fmtUsd(aiC / 100)}`);
    } else if ((Number(input.aiCost) || 0) > 0) {
        parts.push('IA <$0.01');
    }
    return parts.join(' · ');
}

/** Toast text after activating/pausing a campaign — warns when ads remain paused. */
export function buildToggleResultMessage(
    campaignName: string,
    nextStatus: 'ACTIVE' | 'PAUSED',
    res: {
        verified_status?: string;
        draft_children_activated?: number;
        paused_children_ads?: number;
        active_ads_after?: number | null;
    },
): { text: string; warn: boolean } {
    const verified = res.verified_status || nextStatus;
    if (nextStatus === 'PAUSED') {
        return { text: `Campaña "${campaignName}" pausada y verificada en Meta (${verified})`, warn: false };
    }
    if (typeof res.active_ads_after === 'number' && res.active_ads_after === 0) {
        return {
            text: `Campaña "${campaignName}" activada (${verified}), pero sus anuncios siguen pausados: no gastará hasta activar un anuncio.`,
            warn: true,
        };
    }
    const pausedNote =
        (res.paused_children_ads || 0) > 0
            ? ` · ${res.paused_children_ads} anuncio(s) pausado(s) a propósito se mantienen pausados`
            : '';
    return { text: `Campaña "${campaignName}" activada y verificada en Meta (${verified})${pausedNote}`, warn: false };
}

export function fmtUsd(n: number | null | undefined, decimals = 2): string {
    const val = Number(n) || 0;
    if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
    return `$${val.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    })}`;
}

export function formatCampaignBudgetSummary(c: {
    daily_budget?: number | null;
    lifetime_budget?: number | null;
    budget_type?: string;
    adsets_summary?: Array<{ id: string }>;
}): { primary: string; secondary: string | null } {
    const daily = Number(c.daily_budget) || 0;
    const lifetime = Number(c.lifetime_budget) || 0;
    const conjCount = Array.isArray(c.adsets_summary) ? c.adsets_summary.length : 0;
    const conjNote = conjCount > 1 ? `${conjCount} conj.` : conjCount === 1 ? '1 conj.' : null;

    if (daily > 0 && lifetime > 0) {
        return {
            primary: `${fmtUsd(daily)}/día + ${fmtUsd(lifetime)} total`,
            secondary: conjNote,
        };
    }
    if (daily > 0) {
        return {
            primary: `${fmtUsd(daily)}/día`,
            secondary: conjNote ? `Diario · ${conjNote}` : 'Presupuesto diario',
        };
    }
    if (lifetime > 0) {
        return {
            primary: `${fmtUsd(lifetime)} total`,
            secondary: conjNote ? `Lifetime · ${conjNote}` : 'Presupuesto total',
        };
    }
    return { primary: '—', secondary: null };
}

export function fmtCompactMetric(n: number | null | undefined): string {
    const val = Number(n) || 0;
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return val.toLocaleString('en-US');
}

export function formatDeltaPill(
    deltaPct: number | null | undefined,
    options?: { invertColor?: boolean; suffix?: string },
): { text: string; className: string } | null {
    if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct)) return null;
    const val = Number(deltaPct);
    const suffix = options?.suffix ?? '%';
    const sign = val > 0 ? '+' : '';
    const text = `${sign}${val}${suffix}`;
    if (Math.abs(val) < 0.05) {
        return { text: `0${suffix}`, className: 'bg-slate-100 text-slate-600' };
    }
    const isGood = options?.invertColor ? val < 0 : val > 0;
    return {
        text,
        className: isGood ? 'bg-emerald-100/90 text-emerald-800' : 'bg-rose-100/90 text-rose-800',
    };
}

export function formatShortDateEs(iso?: string | null): string {
    if (!iso) return '—';
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return String(iso).slice(0, 10);
    return new Intl.DateTimeFormat('es-SV', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(new Date(ts));
}

export function getStatusMeta(status?: CampaignNormalizedStatus): {
    label: string;
    dotClass: string;
    pillClass: string;
} {
    switch (status) {
        case 'active':
            return {
                label: 'Activa',
                dotClass: 'bg-emerald-500',
                pillClass: 'bg-emerald-50 text-emerald-700',
            };
        case 'paused':
            return {
                label: 'Pausada',
                dotClass: 'bg-slate-400',
                pillClass: 'bg-slate-100 text-slate-600',
            };
        case 'completed':
            return {
                label: 'Completada',
                dotClass: 'bg-amber-500',
                pillClass: 'bg-amber-50 text-amber-800',
            };
        default:
            return {
                label: 'En curso',
                dotClass: 'bg-sky-500',
                pillClass: 'bg-sky-50 text-sky-700',
            };
    }
}

function normalizeKey(raw?: string | null): string {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

export function matchesCampaignClientSide(leadLabel?: string | null, campaignName?: string | null): boolean {
    const a = normalizeKey(leadLabel);
    const b = normalizeKey(campaignName);
    if (!a || !b) return false;
    if (a === b) return true;
    return a.length >= 6 && b.length >= 6 && (a.includes(b) || b.includes(a));
}

/**
 * Ensures any legacy or partial MetaAdsCampaignPoint payload renders cleanly with
 * consistent defaults, client-side CRM fallback attribution, and a computed winner.
 */
export function resolveCampaignsWithFallback(
    rawCampaigns: MetaAdsCampaignPoint[],
    wonItems: MetaAdsWonDealItem[],
    backendWinner?: CampaignWinnerSummary | null,
): {
    campaigns: MetaAdsCampaignPoint[];
    winner: CampaignWinnerSummary | null;
} {
    const hydrated = (rawCampaigns || []).map((c) => {
        const reachOrImpr = c.reach > 0 ? c.reach : c.impressions;
        const isReachCampaign =
            c.result_type === 'reach' ||
            (c.objective || '').toUpperCase() === 'OUTCOME_AWARENESS' ||
            (c.meta_leads === 0 && /\balcance\b|\bawareness\b/i.test(c.campaign_name));

        const results =
            typeof c.results === 'number'
                ? c.results
                : c.meta_leads > 0
                  ? c.meta_leads
                  : isReachCampaign
                    ? reachOrImpr
                    : c.clicks;

        const result_label =
            c.result_label ||
            (c.meta_leads > 0
                ? 'Leads (Form)'
                : isReachCampaign
                  ? 'Alcance'
                  : 'Clics');

        const cost_per_result =
            typeof c.cost_per_result === 'number'
                ? c.cost_per_result
                : c.meta_leads > 0
                  ? c.cpl
                  : isReachCampaign && reachOrImpr > 0
                    ? Number(((c.spend / reachOrImpr) * 1000).toFixed(2))
                    : c.cpc;

        const cost_per_result_label =
            c.cost_per_result_label ||
            (c.meta_leads > 0
                ? 'Costo por lead'
                : isReachCampaign
                  ? 'Costo por 1,000'
                  : 'Costo por clic');

        let crmWonDeals = c.crm_won_deals ?? 0;
        let crmWonAmount = c.crm_won_amount ?? 0;
        let crmLeadsSample = c.crm_leads_sample ?? [];

        if (c.crm_won_deals === undefined && wonItems.length > 0) {
            const matchedWon = wonItems.filter((w) => matchesCampaignClientSide(w.campaign_label, c.campaign_name));
            crmWonDeals = matchedWon.length;
            crmWonAmount = Number(matchedWon.reduce((acc, i) => acc + (Number(i.amount) || 0), 0).toFixed(2));
            crmLeadsSample = matchedWon.slice(0, 20).map((w) => ({
                id: w.id,
                name: w.name,
                company_name: w.company_name,
                status: w.status,
                amount: w.amount,
                created_date: w.won_date || w.created_date || '',
                is_won: true,
            }));
        }

        const roas =
            c.roas !== undefined
                ? c.roas
                : c.spend > 0 && crmWonAmount > 0
                  ? Number((crmWonAmount / c.spend).toFixed(2))
                  : null;

        const frequency =
            typeof c.frequency === 'number' && c.frequency > 0
                ? c.frequency
                : c.reach > 0
                  ? Number((c.impressions / c.reach).toFixed(2))
                  : 0;

        const cpm =
            typeof c.cpm === 'number' && c.cpm > 0
                ? c.cpm
                : c.impressions > 0
                  ? Number(((c.spend / c.impressions) * 1000).toFixed(2))
                  : 0;

        return {
            ...c,
            normalized_status: c.normalized_status || 'other',
            objective_label: c.objective_label || 'Campaña Meta',
            results,
            result_label,
            cost_per_result,
            cost_per_result_label,
            crm_leads: c.crm_leads ?? crmLeadsSample.length,
            crm_won_deals: crmWonDeals,
            crm_won_amount: crmWonAmount,
            crm_leads_sample: crmLeadsSample,
            crm_valid_leads: c.crm_valid_leads ?? Math.max(0, (c.crm_leads ?? crmLeadsSample.length) - (c.crm_erroneous_leads ?? 0)),
            crm_erroneous_leads: c.crm_erroneous_leads ?? 0,
            crm_erroneous_rate_pct: c.crm_erroneous_rate_pct ?? 0,
            crm_open_leads: c.crm_open_leads ?? 0,
            crm_uncontacted_leads: c.crm_uncontacted_leads ?? 0,
            crm_active_pipeline_leads: c.crm_active_pipeline_leads ?? 0,
            crm_open_pipeline_amount: c.crm_open_pipeline_amount ?? 0,
            crm_lost_leads: c.crm_lost_leads ?? 0,
            crm_close_rate_pct: c.crm_close_rate_pct ?? 0,
            crm_close_rate_valid_pct: c.crm_close_rate_valid_pct ?? 0,
            effective_valid_cpl: c.effective_valid_cpl ?? null,
            estimated_erroneous_spend: c.estimated_erroneous_spend ?? 0,
            roas,
            frequency,
            cpm,
        };
    });

    if (backendWinner) {
        return { campaigns: hydrated, winner: backendWinner };
    }

    const withSales = hydrated.filter((c) => (c.crm_won_amount || 0) > 0 && c.spend > 0);
    if (withSales.length > 0) {
        const best = [...withSales].sort((a, b) => (b.roas || 0) - (a.roas || 0))[0];
        return {
            campaigns: hydrated,
            winner: {
                campaign_id: best.campaign_id,
                campaign_name: best.campaign_name,
                headline_metric: `${best.roas}x ROAS`,
                reason: `${best.crm_won_deals} venta(s) CRM (${fmtUsd(best.crm_won_amount)}) con ${fmtUsd(best.spend)} invertidos`,
            },
        };
    }

    const withLeads = hydrated.filter((c) => c.meta_leads > 0 && c.spend > 0);
    if (withLeads.length > 0) {
        const avgCpl =
            withLeads.reduce((a, c) => a + c.spend, 0) /
            Math.max(1, withLeads.reduce((a, c) => a + c.meta_leads, 0));
        const pool = withLeads.filter((c) => c.meta_leads >= 2);
        const best = [...(pool.length > 0 ? pool : withLeads)].sort((a, b) => a.cpl - b.cpl)[0];
        const pct = avgCpl > 0 && best.cpl < avgCpl ? Math.round(((avgCpl - best.cpl) / avgCpl) * 100) : 0;
        return {
            campaigns: hydrated,
            winner: {
                campaign_id: best.campaign_id,
                campaign_name: best.campaign_name,
                headline_metric: `${fmtUsd(best.cpl)} / lead`,
                reason:
                    pct >= 5
                        ? `CPL ${fmtUsd(best.cpl)}, ${pct}% más barato que el promedio · ${best.meta_leads} leads`
                        : `${best.meta_leads} leads a ${fmtUsd(best.cpl)} por lead`,
            },
        };
    }

    const withResults = hydrated.filter((c) => (c.results || 0) > 0 && c.spend > 0);
    if (withResults.length > 0) {
        const best = [...withResults].sort(
            (a, b) => (a.cost_per_result || Infinity) - (b.cost_per_result || Infinity),
        )[0];
        return {
            campaigns: hydrated,
            winner: {
                campaign_id: best.campaign_id,
                campaign_name: best.campaign_name,
                headline_metric: `${fmtUsd(best.cost_per_result)} / res.`,
                reason: `${fmtCompactMetric(best.results)} ${best.result_label} con ${fmtUsd(best.spend)} invertidos`,
            },
        };
    }

    return { campaigns: hydrated, winner: null };
}
