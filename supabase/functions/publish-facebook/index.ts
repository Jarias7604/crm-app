// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { setFacebookVideoThumbnail } from "../_shared/facebookVideoThumbnail.ts";

/**
 * 📘 PUBLISH-FACEBOOK Edge Function
 * Publica imagen o video en una Facebook Page via Meta Graph API v22.0
 * ---------------------------------------------------------------
 * ⚠️ META_API_VERSION: Actualizar cuando Meta depreca versiones.
 *    Revisar: developers.facebook.com/docs/graph-api/changelog
 *    Próxima revision: Septiembre 2026
 */
const META_API_VERSION = "v22.0";

const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

    try {
        const { post_id, company_id, account_id } = await req.json();

        const SUPABASE_URL = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL')!;
        const SUPABASE_KEY = Deno.env.get('CRM_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

        // 1. Get the post
        const { data: post, error: postErr } = await supabase
            .from('social_posts')
            .select('*')
            .eq('id', post_id)
            .single();

        if (postErr || !post) {
            return new Response(JSON.stringify({ error: 'Post not found' }), { status: 404, headers: cors });
        }

        // 2. Get Facebook account credentials
        let accountQuery = supabase
            .from('social_accounts')
            .select('*')
            .eq('company_id', company_id || post.company_id)
            .eq('platform', 'facebook')
            .eq('is_active', true);

        if (account_id) {
            accountQuery = accountQuery.eq('account_id', account_id);
        } else {
            accountQuery = accountQuery.order('is_default', { ascending: false }).order('created_at');
        }

        const { data: accounts } = await accountQuery;
        const account = accounts?.[0];

        if (!account?.access_token || !account?.account_id) {
            await supabase.from('social_posts').update({
                results: { ...post.results, facebook: { error: 'Facebook account not connected. Go to Social Hub → Connect Accounts.' } }
            }).eq('id', post_id);
            return new Response(JSON.stringify({ error: 'Facebook not connected' }), { status: 400, headers: cors });
        }

        // 2b. Agency Mode server-side guard (fail-closed if caller is a scoped agency user)
        const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || '';
        const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (bearer && bearer !== SUPABASE_KEY && !bearer.startsWith('sb_publishable_')) {
            const { data: callerData } = await supabase.auth.getUser(bearer).catch(() => ({ data: null }));
            const callerId = callerData?.user?.id;
            if (callerId) {
                const effCompanyId = company_id || post.company_id;
                const [{ data: prof }, { data: agencyRow }] = await Promise.all([
                    supabase.from('profiles').select('role, is_platform_owner').eq('id', callerId).maybeSingle(),
                    supabase
                        .from('social_agency_access')
                        .select('enabled, can_publish, publish_requires_approval, allowed_account_ids, allowed_page_ids')
                        .eq('company_id', effCompanyId)
                        .eq('user_id', callerId)
                        .eq('enabled', true)
                        .maybeSingle(),
                ]);
                const isCompanyAdmin = prof?.role === 'super_admin' || prof?.role === 'company_admin' || prof?.is_platform_owner === true;
                if (!isCompanyAdmin && agencyRow?.enabled) {
                    if (!agencyRow.can_publish || agencyRow.publish_requires_approval) {
                        return new Response(
                            JSON.stringify({ error: 'Tu perfil de Agencia solo puede guardar borradores o no tiene permiso de publicación directa.' }),
                            { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } },
                        );
                    }
                    const allowedAccIds = Array.isArray(agencyRow.allowed_account_ids) ? agencyRow.allowed_account_ids.map(String) : [];
                    const allowedPageIds = Array.isArray(agencyRow.allowed_page_ids) ? agencyRow.allowed_page_ids.map(String) : [];
                    const accAllowed =
                        allowedAccIds.includes(String(account.id)) ||
                        allowedPageIds.includes(String(account.account_id)) ||
                        allowedPageIds.includes(String(account.metadata?.page_id || ''));
                    if (!accAllowed) {
                        return new Response(
                            JSON.stringify({ error: 'Esta página de Facebook no está asignada a tu cuenta de Agencia.' }),
                            { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } },
                        );
                    }
                }
            }
        }

        const pageId = account.account_id;
        const pageToken = account.access_token;
        const caption = post.captions?.facebook || post.captions?.default || '';

        let fbResult: any = {};
        let publishedAs: 'reel' | 'video' | 'photo' = 'photo';

        // 3. Publish based on content type (supports native Facebook Reels 9:16, Videos, and Photos)
        if (post.content_type === 'reel') {
            // Official Facebook Reels API v22.0: 3-step hosted file_url flow (start -> rupload -> finish)
            publishedAs = 'reel';
            try {
                const startRes = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/video_reels`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        upload_phase: 'start',
                        access_token: pageToken,
                    }),
                });
                const startData = await startRes.json();
                if (startData?.video_id && startData?.upload_url) {
                    const uploadRes = await fetch(startData.upload_url, {
                        method: 'POST',
                        headers: {
                            Authorization: `OAuth ${pageToken}`,
                            file_url: String(post.content_url || ''),
                        },
                    });
                    const uploadData = await uploadRes.json().catch(() => ({}));
                    if (uploadRes.ok && uploadData?.success !== false && !uploadData?.error) {
                        const finishRes = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/video_reels`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                upload_phase: 'finish',
                                video_id: startData.video_id,
                                video_state: 'PUBLISHED',
                                description: caption,
                                access_token: pageToken,
                            }),
                        });
                        const finishData = await finishRes.json();
                        if (finishData?.success && !finishData?.error) {
                            fbResult = { id: startData.video_id, post_id: finishData.post_id || startData.video_id, ...finishData };
                        } else {
                            console.warn('[publish-facebook] video_reels finish failed, falling back to /videos:', JSON.stringify(finishData));
                        }
                    } else {
                        console.warn('[publish-facebook] video_reels upload failed, falling back to /videos:', JSON.stringify(uploadData));
                    }
                } else {
                    console.warn('[publish-facebook] video_reels start failed, falling back to /videos:', JSON.stringify(startData));
                }
            } catch (reelErr: any) {
                console.warn('[publish-facebook] video_reels exception, falling back to /videos:', reelErr?.message);
            }

            // Safe fallback to standard /videos if Reels endpoint rejects aspect ratio / duration
            if (!fbResult?.id) {
                publishedAs = 'video';
                const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/videos`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        file_url: post.content_url,
                        description: caption,
                        access_token: pageToken,
                    }),
                });
                fbResult = await res.json();
            }
        } else if (post.content_type === 'video') {
            publishedAs = 'video';
            const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/videos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    file_url: post.content_url,
                    description: caption,
                    access_token: pageToken,
                })
            });
            fbResult = await res.json();
        } else {
            // Photo post
            publishedAs = 'photo';
            const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/photos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: post.content_url,
                    caption,
                    access_token: pageToken,
                })
            });
            fbResult = await res.json();
        }

        const success = !!fbResult.id && !fbResult.error;
        console.log(`[publish-facebook] ${success ? '✅' : '❌'} (${publishedAs}) Result:`, JSON.stringify(fbResult));

        // 3b. Portada personalizada (best-effort, nunca hace fallar la publicación):
        // Facebook no acepta portada al publicar un Reel, así que se aplica después con /{video-id}/thumbnails.
        let thumbnailApplied: boolean | null = null;
        let thumbnailError: string | null = null;
        const rawThumbUrl = typeof post.thumbnail_url === 'string' ? post.thumbnail_url.trim() : '';
        if (success && publishedAs !== 'photo' && rawThumbUrl) {
            try {
                const imgRes = await fetch(rawThumbUrl);
                const ctype = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
                if (imgRes.ok && ctype.startsWith('image/')) {
                    const bytes = new Uint8Array(await imgRes.arrayBuffer());
                    const videoId = String(fbResult.video_id || fbResult.id);
                    const thumbRes = await setFacebookVideoThumbnail(videoId, { bytes, mimeType: ctype }, pageToken, META_API_VERSION);
                    thumbnailApplied = thumbRes.applied;
                    thumbnailError = thumbRes.error || null;
                } else {
                    thumbnailApplied = false;
                    thumbnailError = `No se pudo descargar la portada (HTTP ${imgRes.status}).`;
                }
            } catch (thumbErr: any) {
                thumbnailApplied = false;
                thumbnailError = thumbErr?.message || 'Error aplicando la portada';
            }
            if (!thumbnailApplied) console.warn('[publish-facebook] Custom thumbnail skipped:', thumbnailError);
        }

        // 4. Update post results
        await supabase.from('social_posts').update({
            results: {
                ...post.results,
                facebook: success
                    ? {
                        post_id: fbResult.id,
                        published_as: publishedAs,
                        published_at: new Date().toISOString(),
                        ...(thumbnailApplied !== null ? { thumbnail_applied: thumbnailApplied, thumbnail_error: thumbnailError } : {}),
                    }
                    : { error: fbResult.error?.message || 'Unknown error', code: fbResult.error?.code }
            }
        }).eq('id', post_id);

        return new Response(JSON.stringify({ success, result: fbResult, thumbnail_applied: thumbnailApplied, thumbnail_error: thumbnailError }), {
            headers: { ...cors, 'Content-Type': 'application/json' }
        });

    } catch (err) {
        console.error('[publish-facebook] Error:', err);
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: cors });
    }
});
