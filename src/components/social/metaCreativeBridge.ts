import type { MetaFlyerOption } from '../../services/social/metaAdsService';

export type CreativeRecommendationKind = 'reel_9_16' | 'carousel' | 'creative_refresh';

export interface CreativeMetaHandoff {
    creativeJobId: string;
    format: 'flyer_4_5' | 'carousel_4_5' | 'reel_9_16' | 'brief_copy';
    title: string;
    headline: string;
    primaryText: string;
    cta: 'LEARN_MORE' | 'SIGN_UP' | 'GET_QUOTE';
    mediaUrl: string;
    mediaType: 'image' | 'video';
    mediaLabel: string;
    thumbnailUrl?: string | null;
    carouselUrls?: string[];
    sourceCampaignId?: string | null;
    sourceCampaignName?: string | null;
    createdAt: string;
}

export interface CreativeJobLibraryInput {
    id: string;
    format: string;
    status: string;
    title?: string | null;
    output_urls?: string[] | null;
    thumbnail_url?: string | null;
    brief_payload?: {
        headline?: string | null;
        meta_ad_headline?: string | null;
        meta_ad_primary_text?: string | null;
        social_caption?: string | null;
        cta?: string | null;
    } | null;
    source_campaign_id?: string | null;
    source_campaign_name?: string | null;
    created_at?: string | null;
}

export interface RecommendedCreativeSelection {
    mode: 'single' | 'carousel';
    item: MetaFlyerOption | null;
    carouselItems: Array<{ url: string; label: string }>;
    matchedFromCreativeAgent: boolean;
}

const HANDOFF_STORAGE_PREFIX = 'arias_creative_to_meta_handoff_v1_';
const HANDOFF_TTL_MS = 20 * 60 * 1000; // 20 minutes
const VIDEO_URL_RE = /\.(mp4|mov|webm)(\?|$)/i;

function normalizeText(value: string): string {
    return value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Maps a Spanish commercial CTA string from Creative Agent to a valid Meta Lead Ad CTA enum.
 */
export function mapCreativeCtaToMetaCta(rawCta?: string | null): 'LEARN_MORE' | 'SIGN_UP' | 'GET_QUOTE' {
    const clean = normalizeText(String(rawCta || ''));
    if (/\b(cotiz|presupuest|precio|demo|demostracion|solicite|solicita)/.test(clean)) {
        return 'GET_QUOTE';
    }
    if (/\b(registr|inscrib|unete|crea tu cuenta|empieza)/.test(clean)) {
        return 'SIGN_UP';
    }
    return 'LEARN_MORE';
}

/**
 * Classifies whether a Meta/CRM recommendation can be solved directly by adding a new creative ($0 extra).
 * Returns null for non-creative recommendations (CAPI, budget scaling, pausing, CRM lead quality, etc.).
 */
export function classifyCreativeRecommendation(rec: {
    rule_code?: string | null;
    meta_recommendation_type?: string | null;
    title?: string | null;
    summary?: string | null;
    action_type?: string | null;
}): CreativeRecommendationKind | null {
    if (!rec) return null;
    // Never hijack live Meta budget/pause or CAPI/lead actions
    if (
        rec.action_type === 'configure_capi' ||
        rec.action_type === 'pause_entity' ||
        rec.action_type === 'scale_budget' ||
        rec.action_type === 'lower_budget' ||
        rec.action_type === 'open_leads_erroneous' ||
        rec.action_type === 'open_leads_uncontacted'
    ) {
        return null;
    }

    const combined = normalizeText(
        [rec.rule_code, rec.meta_recommendation_type, rec.title, rec.summary].filter(Boolean).join(' '),
    );

    if (
        /\b(9:16|9_16|reels?|video vertical|con audio para reels|add_reels|reels_creative|vertical video)\b/.test(
            combined,
        )
    ) {
        return 'reel_9_16';
    }

    if (/\b(carrusel|carousel|multi_media|multi-card|laminas)\b/.test(combined)) {
        return 'carousel';
    }

    if (
        /\b(fatiga|fatigue|creative_fatigue|creative_limited|refrescar creativo|nuevo creativo|saturacion creativa|renovacion creativa|creativo agotado)\b/.test(
            combined,
        )
    ) {
        return 'creative_refresh';
    }

    return null;
}

export function getCreativeRecommendationActionLabel(kind: CreativeRecommendationKind): string {
    switch (kind) {
        case 'reel_9_16':
            return 'Aplicar Reel con IA ($0 extra)';
        case 'carousel':
            return 'Aplicar Carrusel con IA ($0 extra)';
        case 'creative_refresh':
            return 'Refrescar con IA ($0 extra)';
    }
}

export function isVideoAssetUrl(url?: string | null): boolean {
    if (!url) return false;
    return VIDEO_URL_RE.test(url);
}

/**
 * Converts completed Creative Agent jobs (Reels MP4, Flyers 4:5, Carousels) into Meta Launcher library options.
 */
export function mapCreativeJobsToMetaLibrary(jobs: CreativeJobLibraryInput[]): MetaFlyerOption[] {
    if (!Array.isArray(jobs) || jobs.length === 0) return [];
    const results: MetaFlyerOption[] = [];
    const seenUrls = new Set<string>();

    for (const job of jobs) {
        if (!job || !Array.isArray(job.output_urls) || job.output_urls.length === 0) continue;
        const st = String(job.status || '').toLowerCase();
        if (st && st !== 'ready' && st !== 'published' && st !== 'completed') continue;
        if (job.format === 'brief_copy') continue;

        const cleanUrls = job.output_urls
            .map((u) => String(u || '').trim())
            .filter((u) => /^https?:\/\//i.test(u));
        if (cleanUrls.length === 0) continue;

        const headline = String(job.brief_payload?.meta_ad_headline || job.brief_payload?.headline || job.title || '').trim();
        const primaryText = String(
            job.brief_payload?.meta_ad_primary_text || job.brief_payload?.social_caption || '',
        ).trim();
        const cta = mapCreativeCtaToMetaCta(job.brief_payload?.cta);
        const baseLabel = String(job.title || headline || 'Pieza Creative Agent').trim();
        const createdAt = job.created_at || new Date().toISOString();

        if (job.format === 'reel_9_16') {
            const videoUrl = cleanUrls.find((u) => isVideoAssetUrl(u));
            const coverUrl = cleanUrls.find((u) => !isVideoAssetUrl(u)) || job.thumbnail_url || null;
            if (!videoUrl || seenUrls.has(videoUrl)) continue;
            seenUrls.add(videoUrl);
            results.push({
                id: `ca_reel_${job.id}`,
                label: baseLabel,
                url: videoUrl,
                media_type: 'video',
                thumbnail_url: coverUrl,
                source: 'creative_agent',
                created_at: createdAt,
                creative_job_id: job.id,
                headline: headline || null,
                primary_text: primaryText || null,
                cta,
            });
            continue;
        }

        if (job.format === 'carousel_4_5') {
            const imageUrls = cleanUrls.filter((u) => !isVideoAssetUrl(u));
            if (imageUrls.length === 0 || seenUrls.has(imageUrls[0])) continue;
            seenUrls.add(imageUrls[0]);
            results.push({
                id: `ca_carousel_${job.id}`,
                label: `${baseLabel} (${imageUrls.length} láminas)`,
                url: imageUrls[0],
                media_type: 'image',
                thumbnail_url: imageUrls[0],
                source: 'creative_agent',
                created_at: createdAt,
                creative_job_id: job.id,
                headline: headline || null,
                primary_text: primaryText || null,
                cta,
                carousel_urls: imageUrls.slice(0, 5),
            });
            continue;
        }

        // Default: flyer_4_5 (or single image)
        const imgUrl = cleanUrls.find((u) => !isVideoAssetUrl(u)) || cleanUrls[0];
        if (!imgUrl || seenUrls.has(imgUrl)) continue;
        seenUrls.add(imgUrl);
        results.push({
            id: `ca_flyer_${job.id}`,
            label: baseLabel,
            url: imgUrl,
            media_type: isVideoAssetUrl(imgUrl) ? 'video' : 'image',
            thumbnail_url: isVideoAssetUrl(imgUrl) ? job.thumbnail_url || null : imgUrl,
            source: 'creative_agent',
            created_at: createdAt,
            creative_job_id: job.id,
            headline: headline || null,
            primary_text: primaryText || null,
            cta,
        });
    }

    return results;
}

/**
 * Merges Creative Agent assets ahead of Planning/ChatGPT flyers, deduplicating by URL.
 */
export function mergeMetaCreativeLibrary(
    existingFlyers: MetaFlyerOption[],
    creativeAgentItems: MetaFlyerOption[],
): MetaFlyerOption[] {
    const merged: MetaFlyerOption[] = [];
    const seen = new Set<string>();

    for (const item of creativeAgentItems) {
        if (!item?.url || seen.has(item.url)) continue;
        seen.add(item.url);
        merged.push(item);
    }

    for (const item of existingFlyers) {
        if (!item?.url || seen.has(item.url)) continue;
        seen.add(item.url);
        merged.push(item);
    }

    return merged;
}

function extractTopicKeywords(text?: string | null): string[] {
    if (!text) return [];
    const stop = new Set([
        'para',
        'como',
        'este',
        'esta',
        'clientes',
        'potencial',
        'potenciales',
        'leads',
        'always',
        'campana',
        'conjunto',
        'meta',
        'ads',
        'sv',
        'el',
        'la',
        'los',
        'las',
        'con',
        'sin',
        'por',
        'del',
        'una',
        'uno',
    ]);
    return normalizeText(text)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !stop.has(w));
}

function scoreAssetRelevance(item: MetaFlyerOption, keywords: string[]): number {
    let score = item.source === 'creative_agent' ? 100 : 10;
    const hay = normalizeText([item.label, item.headline, item.primary_text].filter(Boolean).join(' '));
    for (const kw of keywords) {
        if (hay.includes(kw)) score += 15;
    }
    return score;
}

/**
 * Auto-selects the strongest matching creative from the unified library for a Meta recommendation.
 * User remains 100% free to swap to any other video/flyer/carousel in the UI.
 */
export function pickRecommendedCreativeAsset(
    kind: CreativeRecommendationKind,
    library: MetaFlyerOption[],
    campaignName?: string | null,
): RecommendedCreativeSelection | null {
    if (!Array.isArray(library) || library.length === 0) return null;
    const keywords = extractTopicKeywords(campaignName);

    if (kind === 'reel_9_16') {
        const videos = library.filter((item) => item.media_type === 'video' || isVideoAssetUrl(item.url));
        if (videos.length === 0) return null;
        const ranked = [...videos].sort(
            (a, b) => scoreAssetRelevance(b, keywords) - scoreAssetRelevance(a, keywords),
        );
        const best = ranked[0];
        return {
            mode: 'single',
            item: best,
            carouselItems: [],
            matchedFromCreativeAgent: best.source === 'creative_agent',
        };
    }

    if (kind === 'carousel') {
        const readyCarousel = library.find(
            (item) => Array.isArray(item.carousel_urls) && item.carousel_urls.length >= 2,
        );
        if (readyCarousel && readyCarousel.carousel_urls) {
            return {
                mode: 'carousel',
                item: readyCarousel,
                carouselItems: readyCarousel.carousel_urls.slice(0, 5).map((url, idx) => ({
                    url,
                    label: `${readyCarousel.label} #${idx + 1}`,
                })),
                matchedFromCreativeAgent: readyCarousel.source === 'creative_agent',
            };
        }
        const images = library.filter((item) => item.media_type !== 'video' && !isVideoAssetUrl(item.url));
        if (images.length >= 2) {
            const ranked = [...images].sort(
                (a, b) => scoreAssetRelevance(b, keywords) - scoreAssetRelevance(a, keywords),
            );
            const picked = ranked.slice(0, 4);
            return {
                mode: 'carousel',
                item: picked[0],
                carouselItems: picked.map((img) => ({ url: img.url, label: img.label })),
                matchedFromCreativeAgent: picked.some((img) => img.source === 'creative_agent'),
            };
        }
        return null;
    }

    // creative_refresh: prefer newest Creative Agent asset (video or flyer), matching campaign keywords
    const ranked = [...library].sort(
        (a, b) => scoreAssetRelevance(b, keywords) - scoreAssetRelevance(a, keywords),
    );
    const best = ranked[0];
    if (Array.isArray(best.carousel_urls) && best.carousel_urls.length >= 2) {
        return {
            mode: 'carousel',
            item: best,
            carouselItems: best.carousel_urls.slice(0, 5).map((url, idx) => ({
                url,
                label: `${best.label} #${idx + 1}`,
            })),
            matchedFromCreativeAgent: best.source === 'creative_agent',
        };
    }
    return {
        mode: 'single',
        item: best,
        carouselItems: [],
        matchedFromCreativeAgent: best.source === 'creative_agent',
    };
}

export function buildCreativeMetaHandoffFromJob(job: CreativeJobLibraryInput): CreativeMetaHandoff | null {
    if (!job || !Array.isArray(job.output_urls) || job.output_urls.length === 0) return null;
    const cleanUrls = job.output_urls.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u));
    if (cleanUrls.length === 0) return null;

    const headline = String(job.brief_payload?.meta_ad_headline || job.brief_payload?.headline || job.title || '').trim();
    const primaryText = String(
        job.brief_payload?.meta_ad_primary_text || job.brief_payload?.social_caption || '',
    ).trim();
    const cta = mapCreativeCtaToMetaCta(job.brief_payload?.cta);

    if (job.format === 'reel_9_16') {
        const videoUrl = cleanUrls.find((u) => isVideoAssetUrl(u)) || cleanUrls[0];
        const thumbUrl = cleanUrls.find((u) => !isVideoAssetUrl(u)) || job.thumbnail_url || null;
        return {
            creativeJobId: job.id,
            format: 'reel_9_16',
            title: String(job.title || headline || 'Reel Creative Agent').trim(),
            headline,
            primaryText,
            cta,
            mediaUrl: videoUrl,
            mediaType: isVideoAssetUrl(videoUrl) ? 'video' : 'image',
            mediaLabel: String(job.title || headline || 'Reel Creative Agent').trim(),
            thumbnailUrl: thumbUrl,
            sourceCampaignId: job.source_campaign_id || null,
            sourceCampaignName: job.source_campaign_name || null,
            createdAt: new Date().toISOString(),
        };
    }

    if (job.format === 'carousel_4_5') {
        const imageUrls = cleanUrls.filter((u) => !isVideoAssetUrl(u)).slice(0, 5);
        if (imageUrls.length === 0) return null;
        return {
            creativeJobId: job.id,
            format: 'carousel_4_5',
            title: String(job.title || headline || 'Carrusel Creative Agent').trim(),
            headline,
            primaryText,
            cta,
            mediaUrl: imageUrls[0],
            mediaType: 'image',
            mediaLabel: String(job.title || headline || 'Carrusel Creative Agent').trim(),
            thumbnailUrl: imageUrls[0],
            carouselUrls: imageUrls,
            sourceCampaignId: job.source_campaign_id || null,
            sourceCampaignName: job.source_campaign_name || null,
            createdAt: new Date().toISOString(),
        };
    }

    const imgUrl = cleanUrls.find((u) => !isVideoAssetUrl(u)) || cleanUrls[0];
    return {
        creativeJobId: job.id,
        format: job.format === 'brief_copy' ? 'brief_copy' : 'flyer_4_5',
        title: String(job.title || headline || 'Flyer Creative Agent').trim(),
        headline,
        primaryText,
        cta,
        mediaUrl: imgUrl,
        mediaType: isVideoAssetUrl(imgUrl) ? 'video' : 'image',
        mediaLabel: String(job.title || headline || 'Flyer Creative Agent').trim(),
        thumbnailUrl: isVideoAssetUrl(imgUrl) ? job.thumbnail_url || null : imgUrl,
        sourceCampaignId: job.source_campaign_id || null,
        sourceCampaignName: job.source_campaign_name || null,
        createdAt: new Date().toISOString(),
    };
}

export function saveCreativeMetaHandoff(companyId: string, handoff: CreativeMetaHandoff): void {
    if (!companyId || typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(`${HANDOFF_STORAGE_PREFIX}${companyId}`, JSON.stringify(handoff));
    } catch {
        // ignore storage restrictions
    }
}

export function consumeCreativeMetaHandoff(
    companyId: string,
    expectedJobId?: string | null,
): CreativeMetaHandoff | null {
    if (!companyId || typeof window === 'undefined') return null;
    const key = `${HANDOFF_STORAGE_PREFIX}${companyId}`;
    try {
        const raw = window.sessionStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CreativeMetaHandoff;
        const createdMs = Date.parse(String(parsed?.createdAt || ''));
        if (!Number.isFinite(createdMs) || Date.now() - createdMs > HANDOFF_TTL_MS) {
            window.sessionStorage.removeItem(key);
            return null;
        }
        if (expectedJobId && parsed.creativeJobId !== expectedJobId) {
            return null;
        }
        window.sessionStorage.removeItem(key);
        return parsed;
    } catch {
        return null;
    }
}
