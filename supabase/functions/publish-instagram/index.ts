// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * 📸 PUBLISH-INSTAGRAM Edge Function
 * Publica en Instagram Business via Meta Graph API v22.0
 * Proceso: Crear Media Container → Publicar Container (2 pasos requeridos por Meta)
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

async function sleep(ms: number) {
    return new Promise(r => setTimeout(r, ms));
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

    try {
        const { post_id, company_id, account_id } = await req.json();

        const SUPABASE_URL = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL')!;
        const SUPABASE_KEY = Deno.env.get('CRM_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

        // 1. Get post
        const { data: post, error: postErr } = await supabase
            .from('social_posts')
            .select('*')
            .eq('id', post_id)
            .single();

        if (postErr || !post) {
            return new Response(JSON.stringify({ error: 'Post not found' }), { status: 404, headers: cors });
        }

        // 2. Get Instagram account (stored as instagram_business_id in metadata)
        let accountQuery = supabase
            .from('social_accounts')
            .select('*')
            .eq('company_id', company_id || post.company_id)
            .eq('platform', 'instagram')
            .eq('is_active', true);

        if (account_id) {
            accountQuery = accountQuery.eq('account_id', account_id);
        } else {
            accountQuery = accountQuery.order('is_default', { ascending: false }).order('created_at');
        }

        const { data: accounts } = await accountQuery;
        const account = accounts?.[0];

        if (!account?.access_token || !account?.metadata?.instagram_business_id) {
            await supabase.from('social_posts').update({
                results: { ...post.results, instagram: { error: 'Instagram Business account not connected.' } }
            }).eq('id', post_id);
            return new Response(JSON.stringify({ error: 'Instagram not connected' }), { status: 400, headers: cors });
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
                            JSON.stringify({ error: 'Esta cuenta de Instagram no está asignada a tu perfil de Agencia.' }),
                            { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } },
                        );
                    }
                }
            }
        }

        const igBusinessId = account.metadata.instagram_business_id;
        const accessToken = account.access_token;
        const caption = post.captions?.instagram || post.captions?.default || '';

        // 3. Step 1: Create Media Container (Meta Graph API v22.0 requires media_type='REELS' for all IG videos)
        const isVideo = post.content_type === 'video' || post.content_type === 'reel';
        const containerBody: any = {
            caption,
            access_token: accessToken,
        };

        if (isVideo) {
            containerBody.media_type = 'REELS';
            containerBody.video_url = post.content_url;
            containerBody.share_to_feed = true;
            const thumbUrl = typeof post.thumbnail_url === 'string' ? post.thumbnail_url.trim() : '';
            if (/^https:\/\//i.test(thumbUrl)) {
                containerBody.cover_url = thumbUrl;
            }
        } else {
            containerBody.image_url = post.content_url;
        }

        let containerRes = await fetch(
            `https://graph.facebook.com/${META_API_VERSION}/${igBusinessId}/media`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(containerBody)
            }
        );
        let container = await containerRes.json();

        // Safe fallback: if Instagram rejects a custom cover_url (e.g. aspect ratio mismatch), retry without cover_url
        if (!container.id && isVideo && containerBody.cover_url) {
            console.warn('[publish-instagram] Retrying Reels container without cover_url:', JSON.stringify(container));
            delete containerBody.cover_url;
            containerRes = await fetch(
                `https://graph.facebook.com/${META_API_VERSION}/${igBusinessId}/media`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(containerBody)
                }
            );
            container = await containerRes.json();
        }

        if (!container.id) {
            console.error('[publish-instagram] Container creation failed:', JSON.stringify(container));
            await supabase.from('social_posts').update({
                results: { ...post.results, instagram: { error: container.error?.message || 'Container creation failed' } }
            }).eq('id', post_id);
            return new Response(JSON.stringify({ error: 'Container creation failed', detail: container }), { status: 400, headers: cors });
        }

        console.log(`[publish-instagram] Container created: ${container.id} (isVideo=${isVideo})`);

        // 4. Step 2: Poll container status until FINISHED (critical for Reels/Videos which take 8-60s to transcode)
        if (isVideo) {
            let ready = false;
            let lastStatus = 'IN_PROGRESS';
            let lastErrDetail: any = null;
            for (let attempt = 0; attempt < 25; attempt++) {
                await sleep(3000);
                const statusRes = await fetch(
                    `https://graph.facebook.com/${META_API_VERSION}/${container.id}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`,
                );
                const statusData = await statusRes.json().catch(() => ({}));
                lastStatus = String(statusData?.status_code || 'IN_PROGRESS').toUpperCase();
                if (lastStatus === 'FINISHED' || lastStatus === 'PUBLISHED') {
                    ready = true;
                    break;
                }
                if (lastStatus === 'ERROR' || lastStatus === 'EXPIRED') {
                    lastErrDetail = statusData;
                    break;
                }
            }
            if (!ready) {
                const errMsg = lastStatus === 'ERROR' || lastStatus === 'EXPIRED'
                    ? `Instagram rechazó el procesamiento del Reel (${lastStatus}): ${lastErrDetail?.status || 'verifica formato MP4 H.264, audio AAC y duración <= 90s'}`
                    : `Instagram sigue procesando el Reel (${lastStatus}). Intenta publicar nuevamente en unos segundos o usa un MP4 más ligero.`;
                console.error('[publish-instagram] Container not ready:', lastStatus, JSON.stringify(lastErrDetail));
                await supabase.from('social_posts').update({
                    results: { ...post.results, instagram: { error: errMsg, status_code: lastStatus } }
                }).eq('id', post_id);
                return new Response(JSON.stringify({ success: false, error: errMsg, status_code: lastStatus }), {
                    status: 400,
                    headers: { ...cors, 'Content-Type': 'application/json' },
                });
            }
        } else {
            await sleep(2000);
        }

        const publishRes = await fetch(
            `https://graph.facebook.com/${META_API_VERSION}/${igBusinessId}/media_publish`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    creation_id: container.id,
                    access_token: accessToken,
                })
            }
        );
        const publishResult = await publishRes.json();

        const success = !!publishResult.id && !publishResult.error;
        console.log(`[publish-instagram] ${success ? '✅' : '❌'}`, JSON.stringify(publishResult));

        await supabase.from('social_posts').update({
            results: {
                ...post.results,
                instagram: success
                    ? { media_id: publishResult.id, published_as: isVideo ? 'reel' : 'image', published_at: new Date().toISOString() }
                    : { error: publishResult.error?.message || 'Publish failed', code: publishResult.error?.code }
            }
        }).eq('id', post_id);

        return new Response(JSON.stringify({ success, result: publishResult }), {
            headers: { ...cors, 'Content-Type': 'application/json' }
        });

    } catch (err) {
        console.error('[publish-instagram] Error:', err);
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: cors });
    }
});
