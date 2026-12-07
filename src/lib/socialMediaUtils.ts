export type SocialSourceKey = 'claude' | 'chatgpt' | 'mcp' | 'api' | 'crm';

export interface SocialSourceMeta {
    key: SocialSourceKey;
    label: string;
    badgeClass: string;
    mutedTextClass: string;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)(\?.*)?(#.*)?$/i;

export function isSocialVideoMedia(
    contentType?: string | null,
    contentUrl?: string | null,
): boolean {
    const t = String(contentType || '').toLowerCase().trim();
    if (t === 'video' || t === 'reel' || t === 'reels' || t === 'short') return true;
    const url = String(contentUrl || '').trim();
    if (!url) return false;
    return VIDEO_EXT_RE.test(url);
}

export function isSocialReelMedia(contentType?: string | null): boolean {
    const t = String(contentType || '').toLowerCase().trim();
    return t === 'reel' || t === 'reels' || t === 'short';
}

export function buildVideoPreviewSrc(url?: string | null, seekSeconds = 0.5): string {
    const clean = String(url || '').trim();
    if (!clean) return '';
    if (clean.includes('#')) return clean;
    const sec = Number.isFinite(seekSeconds) && seekSeconds >= 0 ? seekSeconds : 0.5;
    return `${clean}#t=${sec}`;
}

export function pickVideoCandidateTimestamps(durationSeconds: number): number[] {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0.4) {
        return [0.2];
    }
    if (durationSeconds < 2.5) {
        const mid = Number((durationSeconds * 0.45).toFixed(2));
        return [0.2, Math.max(0.4, mid)];
    }
    const maxSafe = Math.max(0.5, durationSeconds - 0.35);
    const raw = [durationSeconds * 0.12, durationSeconds * 0.48, durationSeconds * 0.8];
    const unique: number[] = [];
    for (const val of raw) {
        const clamped = Number(Math.min(maxSafe, Math.max(0.35, val)).toFixed(2));
        if (!unique.some((existing) => Math.abs(existing - clamped) < 0.25)) {
            unique.push(clamped);
        }
    }
    return unique.length > 0 ? unique : [0.5];
}

export function getSocialSourceMeta(source?: string | null): SocialSourceMeta {
    const s = String(source || '').toLowerCase().trim();
    if (s.includes('claude') || s.includes('anthropic')) {
        return {
            key: 'claude',
            label: 'Claude',
            badgeClass: 'text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA]',
            mutedTextClass: 'text-[#C2410C]',
        };
    }
    if (s.includes('chatgpt') || s.includes('openai') || s.includes('gpt')) {
        return {
            key: 'chatgpt',
            label: 'ChatGPT',
            badgeClass: 'text-emerald-700 bg-emerald-50 border border-emerald-200',
            mutedTextClass: 'text-emerald-700',
        };
    }
    if (s.includes('mcp') || s.includes('cursor') || s.includes('gemini') || s.includes('agent') || s === 'ai') {
        return {
            key: 'mcp',
            label: 'IA · MCP',
            badgeClass: 'text-indigo-700 bg-indigo-50 border border-indigo-200',
            mutedTextClass: 'text-indigo-600',
        };
    }
    if (s.includes('api') || s.includes('n8n') || s.includes('make') || s.includes('zapier')) {
        return {
            key: 'api',
            label: 'API',
            badgeClass: 'text-sky-700 bg-sky-50 border border-sky-200',
            mutedTextClass: 'text-sky-700',
        };
    }
    return {
        key: 'crm',
        label: 'CRM',
        badgeClass: 'text-slate-600 bg-slate-100 border border-slate-200',
        mutedTextClass: 'text-slate-400',
    };
}
