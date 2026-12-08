// Portada personalizada para videos/Reels ya publicados en una Página de Facebook.
// Graph API: POST /{video-id}/thumbnails con `source` (imagen, máx. 10 MB) e `is_preferred=true`.
// Cambia la miniatura del video existente sin volver a publicarlo.
// Instagram no ofrece una API para cambiar la portada de un Reel ya publicado
// (cover_url solo se acepta al crear el contenedor).

export const FB_THUMBNAIL_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_GRAPH_VERSION = 'v22.0';

export interface FacebookThumbnailResult {
  applied: boolean;
  video_id: string;
  error?: string;
  error_code?: number | string;
}

/**
 * Busca el ID del video de Facebook en `social_posts.results` para una cuenta (o la primera que tenga).
 * Formatos conocidos:
 *  - results.facebook = { post_id, published_as }            (publish-facebook)
 *  - results[`facebook_${account_id}`] = { success, result: { id } } (arias-social-bridge dispatch)
 */
export function findFacebookVideoIds(results: any): Array<{ account_id: string | null; video_id: string }> {
  const out: Array<{ account_id: string | null; video_id: string }> = [];
  const seen = new Set<string>();
  if (!results || typeof results !== 'object') return out;
  const push = (accountId: string | null, raw: unknown) => {
    const id = String(raw ?? '').trim();
    if (!/^\d+(_\d+)?$/.test(id)) return;
    const videoId = id.includes('_') ? id.split('_')[1] : id;
    if (seen.has(videoId)) return;
    seen.add(videoId);
    out.push({ account_id: accountId, video_id: videoId });
  };
  for (const [key, value] of Object.entries(results)) {
    if (!value || typeof value !== 'object') continue;
    const v: any = value;
    if (key === 'facebook') {
      if (v.published_as === 'photo') continue;
      push(null, v.video_id || v.post_id);
    } else if (key.startsWith('facebook_')) {
      if (v.success === false || v.error) continue;
      const accountId = key.slice('facebook_'.length) || null;
      push(accountId, v.result?.video_id || v.result?.id || v.video_id || v.id);
    }
  }
  return out;
}

export async function setFacebookVideoThumbnail(
  videoId: string,
  image: { bytes: Uint8Array; mimeType: string; fileName?: string },
  pageAccessToken: string,
  graphVersion = DEFAULT_GRAPH_VERSION,
  fetchImpl: typeof fetch = fetch,
): Promise<FacebookThumbnailResult> {
  if (!videoId || !pageAccessToken) {
    return { applied: false, video_id: videoId, error: 'Falta el ID del video o el token de la página.' };
  }
  if (!image?.bytes?.byteLength) {
    return { applied: false, video_id: videoId, error: 'La imagen de portada está vacía.' };
  }
  if (image.bytes.byteLength > FB_THUMBNAIL_MAX_BYTES) {
    return { applied: false, video_id: videoId, error: 'Facebook acepta portadas de hasta 10 MB.' };
  }
  try {
    const form = new FormData();
    form.append('is_preferred', 'true');
    form.append('access_token', pageAccessToken);
    form.append(
      'source',
      new Blob([image.bytes as BlobPart], { type: image.mimeType || 'image/jpeg' }),
      image.fileName || (image.mimeType === 'image/png' ? 'cover.png' : 'cover.jpg'),
    );
    const res = await fetchImpl(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(videoId)}/thumbnails`, {
      method: 'POST',
      body: form,
    });
    const data: any = await res.json().catch(() => ({}));
    if (res.ok && (data?.success === true || data?.id)) {
      return { applied: true, video_id: videoId };
    }
    return {
      applied: false,
      video_id: videoId,
      error: data?.error?.message || `Facebook respondió HTTP ${res.status}`,
      error_code: data?.error?.code,
    };
  } catch (err: any) {
    return { applied: false, video_id: videoId, error: err?.message || 'Error de red llamando a Facebook' };
  }
}
