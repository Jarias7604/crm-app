import { supabase } from '../supabase';
import { getSimulatedCompanyId, simGuard } from '../simGuard';
import { pickVideoCandidateTimestamps } from '../../lib/socialMediaUtils';
import {
    buildChatGptOpenApiSchema,
    buildChatGptSystemInstructions,
    type TargetAccountRef,
} from '../../../supabase/functions/arias-social-bridge/helpers';

export { buildChatGptOpenApiSchema, buildChatGptSystemInstructions };
export type { TargetAccountRef };

export interface PlanningSocialPost {
    id: string;
    company_id: string;
    content_url: string | null;
    thumbnail_url?: string | null;
    content_type: 'image' | 'video' | 'reel' | 'story';
    captions: Record<string, string>;
    platforms: string[];
    target_account_ids?: TargetAccountRef[];
    editorial_line?: string | null;
    episode_label?: string | null;
    topic?: string | null;
    source?: string | null;
    status: 'draft' | 'publishing' | 'published' | 'scheduled' | 'failed';
    scheduled_at: string | null;
    published_at: string | null;
    deleted_at?: string | null;
    deleted_by?: string | null;
    deleted_by_email?: string | null;
    error_message?: string | null;
    results: Record<string, any>;
    created_by: string | null;
    created_at: string;
    updated_at?: string | null;
}

export interface SocialBridgeTokenRecord {
    id: string;
    label: string;
    token_prefix: string;
    can_publish_directly: boolean;
    is_active: boolean;
    last_used_at: string | null;
    created_at: string;
    user_id: string;
    user_name?: string | null;
    user_email?: string | null;
}

async function invokeBridge<T = any>(body: Record<string, any>): Promise<T> {
    const simId = getSimulatedCompanyId();
    const { data, error } = await supabase.functions.invoke('arias-social-bridge', {
        body,
        headers: simId ? { 'x-company-id': simId } : undefined,
    });
    if (error) throw new Error(error.message || 'Error al invocar arias-social-bridge');
    if (data && data.ok === false) {
        throw new Error(data.error || 'El conector reportó un error');
    }
    return data as T;
}

export interface SuggestedVideoFrame {
    timestamp: number;
    dataUrl: string;
    blob: Blob;
}

const MAX_THUMB_EDGE = 720;
const autoThumbInFlight = new Map<string, Promise<string | null>>();
const autoThumbAttempted = new Set<string>();

function drawVideoToCanvasBlob(
    video: HTMLVideoElement,
    quality = 0.86,
): Promise<{ blob: Blob; dataUrl: string } | null> {
    return new Promise((resolve) => {
        try {
            const vw = video.videoWidth || 0;
            const vh = video.videoHeight || 0;
            if (!vw || !vh) {
                resolve(null);
                return;
            }
            const scale = Math.min(1, MAX_THUMB_EDGE / Math.max(vw, vh));
            const w = Math.max(1, Math.round(vw * scale));
            const h = Math.max(1, Math.round(vh * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                resolve(null);
                return;
            }
            ctx.drawImage(video, 0, 0, w, h);
            let dataUrl = '';
            try {
                dataUrl = canvas.toDataURL('image/jpeg', quality);
            } catch {
                resolve(null);
                return;
            }
            canvas.toBlob(
                (blob) => {
                    if (!blob || blob.size === 0) {
                        resolve(null);
                        return;
                    }
                    resolve({ blob, dataUrl });
                },
                'image/jpeg',
                quality,
            );
        } catch {
            resolve(null);
        }
    });
}

function seekVideoOnce(video: HTMLVideoElement, targetTime: number, timeoutMs = 4500): Promise<boolean> {
    return new Promise((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            video.removeEventListener('seeked', onSeeked);
            video.removeEventListener('error', onErr);
            resolve(ok);
        };
        const onSeeked = () => finish(true);
        const onErr = () => finish(false);
        const timer = setTimeout(() => finish(false), timeoutMs);
        video.addEventListener('seeked', onSeeked);
        video.addEventListener('error', onErr);
        try {
            const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetTime + 1;
            const clamped = Math.min(Math.max(0.05, targetTime), Math.max(0.05, dur - 0.1));
            video.currentTime = clamped;
        } catch {
            finish(false);
        }
    });
}

async function captureVideoMetaAndFrame(
    source: File | string,
    preferredSeekSeconds?: number,
): Promise<{ blob: Blob | null; isVerticalReel: boolean; duration: number }> {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
        return { blob: null, isVerticalReel: true, duration: 0 };
    }
    const isFile = typeof source !== 'string';
    const srcUrl = isFile ? URL.createObjectURL(source) : source;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!isFile) {
        video.crossOrigin = 'anonymous';
    }

    const cleanup = () => {
        try {
            video.pause();
            video.removeAttribute('src');
            video.load();
        } catch {}
        if (isFile) {
            try { URL.revokeObjectURL(srcUrl); } catch {}
        }
    };

    try {
        const metaLoaded = await new Promise<boolean>((resolve) => {
            let done = false;
            const finish = (ok: boolean) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), 7000);
            video.onloadedmetadata = () => finish(true);
            video.onerror = () => finish(false);
            video.src = srcUrl;
        });

        if (!metaLoaded) {
            return { blob: null, isVerticalReel: true, duration: 0 };
        }

        const isVerticalReel = video.videoHeight > video.videoWidth;
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        const seekAt =
            preferredSeekSeconds !== undefined
                ? preferredSeekSeconds
                : duration > 1
                ? Math.min(1.0, Math.max(0.35, duration * 0.12))
                : 0.2;

        const seeked = await seekVideoOnce(video, seekAt, 6000);
        if (!seeked) {
            return { blob: null, isVerticalReel, duration };
        }

        const captured = await drawVideoToCanvasBlob(video, 0.85);
        return { blob: captured?.blob || null, isVerticalReel, duration };
    } finally {
        cleanup();
    }
}

export async function captureVideoElementFrameBlob(
    video: HTMLVideoElement | null,
): Promise<{ blob: Blob; dataUrl: string } | null> {
    if (!video || video.readyState < 2) return null;
    return drawVideoToCanvasBlob(video, 0.88);
}

export async function extractSuggestedVideoFrames(
    videoUrl: string,
): Promise<SuggestedVideoFrame[]> {
    if (typeof document === 'undefined' || !videoUrl) return [];
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    const cleanup = () => {
        try {
            video.pause();
            video.removeAttribute('src');
            video.load();
        } catch {}
    };

    try {
        const metaLoaded = await new Promise<boolean>((resolve) => {
            let done = false;
            const finish = (ok: boolean) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), 8000);
            video.onloadedmetadata = () => finish(true);
            video.onerror = () => finish(false);
            video.src = videoUrl;
        });
        if (!metaLoaded) return [];

        const timestamps = pickVideoCandidateTimestamps(video.duration || 0);
        const frames: SuggestedVideoFrame[] = [];
        for (const ts of timestamps) {
            const ok = await seekVideoOnce(video, ts, 5500);
            if (!ok) continue;
            const shot = await drawVideoToCanvasBlob(video, 0.84);
            if (shot) {
                frames.push({ timestamp: ts, dataUrl: shot.dataUrl, blob: shot.blob });
            }
        }
        return frames;
    } finally {
        cleanup();
    }
}

export const socialPlanningService = {
    async listPosts(includeDeleted = false): Promise<PlanningSocialPost[]> {
        let query = supabase
            .from('social_posts')
            .select('*')
            .order('scheduled_at', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false })
            .limit(150);

        query = simGuard(query);
        if (includeDeleted) {
            query = query.not('deleted_at', 'is', null);
        } else {
            query = query.is('deleted_at', null);
        }

        const { data, error } = await query;
        if (error) throw error;
        return (data || []) as PlanningSocialPost[];
    },

    async uploadPlanningThumbnail(
        companyId: string,
        fileOrBlob: File | Blob,
        fileExt = 'jpg',
    ): Promise<{ url: string }> {
        const cleanExt = fileExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
        const contentType =
            fileOrBlob.type ||
            (cleanExt === 'png' ? 'image/png' : cleanExt === 'webp' ? 'image/webp' : 'image/jpeg');
        const thumbPath = `social/${companyId}/thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${cleanExt}`;

        const { error: upErr } = await supabase.storage
            .from('marketing_assets')
            .upload(thumbPath, fileOrBlob, {
                contentType,
                cacheControl: '31536000',
                upsert: true,
            });

        if (!upErr) {
            const {
                data: { publicUrl },
            } = supabase.storage.from('marketing_assets').getPublicUrl(thumbPath);
            return { url: publicUrl };
        }

        const fallbackPath = `public/social-planning/${companyId}/thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${cleanExt}`;
        const { error: fbErr } = await supabase.storage
            .from('avatars')
            .upload(fallbackPath, fileOrBlob, {
                contentType,
                cacheControl: '31536000',
                upsert: true,
            });
        if (fbErr) throw fbErr;

        const {
            data: { publicUrl },
        } = supabase.storage.from('avatars').getPublicUrl(fallbackPath);
        return { url: publicUrl };
    },

    async ensurePostVideoThumbnail(
        companyId: string,
        postId: string,
        videoUrl: string,
    ): Promise<string | null> {
        if (!companyId || !postId || !videoUrl) return null;
        if (autoThumbAttempted.has(postId)) {
            return autoThumbInFlight.get(postId) ?? null;
        }
        autoThumbAttempted.add(postId);

        const task = (async () => {
            try {
                const { blob } = await captureVideoMetaAndFrame(videoUrl);
                if (!blob) return null;
                const { url: thumbUrl } = await socialPlanningService.uploadPlanningThumbnail(companyId, blob, 'jpg');
                const { error } = await supabase
                    .from('social_posts')
                    .update({ thumbnail_url: thumbUrl, updated_at: new Date().toISOString() })
                    .eq('id', postId)
                    .is('thumbnail_url', null);
                if (error) return null;
                return thumbUrl;
            } catch {
                return null;
            } finally {
                autoThumbInFlight.delete(postId);
            }
        })();

        autoThumbInFlight.set(postId, task);
        return task;
    },

    async uploadPlanningMedia(
        companyId: string,
        file: File,
    ): Promise<{ url: string; thumbnailUrl: string | null; isVideo: boolean; isVerticalReel: boolean }> {
        const ext = (file.name.split('.').pop() || 'png').toLowerCase();
        const isVideo = file.type.startsWith('video/') || ext === 'mp4' || ext === 'mov' || ext === 'webm';
        if (isVideo && file.size > 100 * 1024 * 1024) {
            throw new Error('El video supera los 100 MB recomendados para Reels/Video. Comprímelo a MP4 (H.264) e intenta de nuevo.');
        }

        let isVerticalReel = false;
        let autoThumbBlob: Blob | null = null;
        if (isVideo) {
            const meta = await captureVideoMetaAndFrame(file);
            isVerticalReel = meta.isVerticalReel;
            autoThumbBlob = meta.blob;
        }

        const filePath = `social/${companyId}/planning-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

        let publicUrl = '';
        const { error: upErr } = await supabase.storage
            .from('marketing_assets')
            .upload(filePath, file, { cacheControl: '3600', upsert: true });

        if (!upErr) {
            const {
                data: { publicUrl: url },
            } = supabase.storage.from('marketing_assets').getPublicUrl(filePath);
            publicUrl = url;
        } else {
            const fallbackPath = `public/social-planning/${companyId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
            const { error: fbErr } = await supabase.storage
                .from('avatars')
                .upload(fallbackPath, file, { cacheControl: '3600', upsert: true });
            if (fbErr) throw fbErr;

            const {
                data: { publicUrl: url },
            } = supabase.storage.from('avatars').getPublicUrl(fallbackPath);
            publicUrl = url;
        }

        let thumbnailUrl: string | null = null;
        if (autoThumbBlob) {
            try {
                const uploadedThumb = await socialPlanningService.uploadPlanningThumbnail(
                    companyId,
                    autoThumbBlob,
                    'jpg',
                );
                thumbnailUrl = uploadedThumb.url;
            } catch {
                thumbnailUrl = null;
            }
        }

        return { url: publicUrl, thumbnailUrl, isVideo, isVerticalReel };
    },

    async createPlanningPost(input: {
        companyId: string;
        contentUrl: string | null;
        thumbnailUrl?: string | null;
        contentType: 'image' | 'video' | 'reel';
        caption: string;
        youtubeTitle?: string | null;
        targets: TargetAccountRef[];
        editorialLine?: string | null;
        episodeLabel?: string | null;
        topic?: string | null;
        status: 'draft' | 'scheduled' | 'publishing';
        scheduledAt?: string | null;
    }): Promise<PlanningSocialPost> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        const platforms = [...new Set(input.targets.map((t) => t.platform))];
        const captions: Record<string, string> = { default: input.caption };
        for (const plat of platforms) {
            captions[plat] = input.caption;
        }
        if (input.youtubeTitle?.trim()) {
            captions.youtube_title = input.youtubeTitle.trim().slice(0, 100);
        }

        const { data, error } = await supabase
            .from('social_posts')
            .insert({
                company_id: input.companyId,
                content_url: input.contentUrl,
                thumbnail_url: input.thumbnailUrl || null,
                content_type: input.contentType,
                captions,
                platforms,
                target_account_ids: input.targets,
                editorial_line: input.editorialLine || null,
                episode_label: input.episodeLabel || null,
                topic: input.topic || null,
                source: 'crm',
                status: input.status,
                scheduled_at: input.scheduledAt || null,
                created_by: user?.id || null,
            })
            .select('*')
            .single();

        if (error) throw error;
        return data as PlanningSocialPost;
    },

    async updatePlanningPost(
        postId: string,
        patch: {
            caption?: string;
            youtube_title?: string | null;
            content_url?: string | null;
            thumbnail_url?: string | null;
            content_type?: 'image' | 'video' | 'reel' | 'story';
            platforms?: string[];
            target_account_ids?: TargetAccountRef[];
            editorial_line?: string | null;
            episode_label?: string | null;
            topic?: string | null;
            status?: PlanningSocialPost['status'];
            scheduled_at?: string | null;
        },
    ): Promise<void> {
        const payload: Record<string, any> = {
            updated_at: new Date().toISOString(),
        };
        if (patch.caption !== undefined) {
            const plats = patch.platforms || ['facebook'];
            const capObj: Record<string, string> = { default: patch.caption };
            for (const p of plats) capObj[p] = patch.caption;
            if (patch.youtube_title?.trim()) {
                capObj.youtube_title = patch.youtube_title.trim().slice(0, 100);
            }
            payload.captions = capObj;
        }
        if (patch.content_url !== undefined) payload.content_url = patch.content_url;
        if (patch.thumbnail_url !== undefined) payload.thumbnail_url = patch.thumbnail_url;
        if (patch.content_type !== undefined) payload.content_type = patch.content_type;
        if (patch.platforms !== undefined) payload.platforms = patch.platforms;
        if (patch.target_account_ids !== undefined) payload.target_account_ids = patch.target_account_ids;
        if (patch.editorial_line !== undefined) payload.editorial_line = patch.editorial_line;
        if (patch.episode_label !== undefined) payload.episode_label = patch.episode_label;
        if (patch.topic !== undefined) payload.topic = patch.topic;
        if (patch.status !== undefined) payload.status = patch.status;
        if (patch.scheduled_at !== undefined) payload.scheduled_at = patch.scheduled_at;

        const { error } = await supabase.from('social_posts').update(payload).eq('id', postId);
        if (error) throw error;
    },

    async softDeletePost(postId: string, userId?: string | null, userEmail?: string | null): Promise<void> {
        const { error } = await supabase
            .from('social_posts')
            .update({
                deleted_at: new Date().toISOString(),
                deleted_by: userId || null,
                deleted_by_email: userEmail || null,
            })
            .eq('id', postId);
        if (error) throw error;
    },

    async restorePost(postId: string): Promise<void> {
        const { error } = await supabase
            .from('social_posts')
            .update({
                deleted_at: null,
                deleted_by: null,
                deleted_by_email: null,
                status: 'draft',
            })
            .eq('id', postId);
        if (error) throw error;
    },

    async publishPostNow(companyId: string, postId: string) {
        return invokeBridge<{ ok: boolean; status: string; error?: string | null }>({
            action: 'publish_post_now',
            company_id: companyId,
            post_id: postId,
        });
    },

    async getChatGptSetup(companyId: string) {
        return invokeBridge<{
            ok: boolean;
            mcp_url?: string;
            authorization_url: string;
            token_url: string;
            openapi_schema: Record<string, any>;
            instructions: string;
        }>({
            action: 'get_chatgpt_setup',
            company_id: companyId,
        });
    },

    async listTokens(companyId: string): Promise<SocialBridgeTokenRecord[]> {
        const res = await invokeBridge<{ ok: boolean; tokens: SocialBridgeTokenRecord[] }>({
            action: 'list_tokens',
            company_id: companyId,
        });
        return res.tokens || [];
    },

    async createToken(companyId: string, label: string, canPublishDirectly: boolean) {
        return invokeBridge<{ ok: boolean; token: string; record: SocialBridgeTokenRecord }>({
            action: 'create_token',
            company_id: companyId,
            label,
            can_publish_directly: canPublishDirectly,
        });
    },

    async revokeToken(companyId: string, tokenId: string) {
        return invokeBridge<{ ok: boolean }>({
            action: 'revoke_token',
            company_id: companyId,
            token_id: tokenId,
        });
    },

    async toggleTokenPublish(companyId: string, tokenId: string, canPublishDirectly: boolean) {
        return invokeBridge<{ ok: boolean }>({
            action: 'toggle_token_publish',
            company_id: companyId,
            token_id: tokenId,
            can_publish_directly: canPublishDirectly,
        });
    },

    async issueOAuthCode(
        companyId: string,
        clientId: string,
        redirectUri: string,
        codeChallenge?: string | null,
        codeChallengeMethod?: string | null,
    ) {
        return invokeBridge<{ ok: boolean; code: string }>({
            action: 'issue_oauth_code',
            company_id: companyId,
            client_id: clientId,
            redirect_uri: redirectUri,
            code_challenge: codeChallenge || null,
            code_challenge_method: codeChallengeMethod || null,
        });
    },
};
