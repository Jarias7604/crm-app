// @ts-nocheck
/**
 * WHATSAPP EMBEDDED SIGNUP — Multi-Tenant Secure SaaS Edge Function
 * ---------------------------------------------------------------------------
 * 1. Validates Supabase Auth JWT in code via callerClient.auth.getUser() (ES256-safe)
 * 2. Enforces strict tenant authorization (company_admin of target company or platform admin)
 * 3. Exchanges Meta Embedded Signup OAuth code using META_WA_APP_ID / META_WA_APP_SECRET
 *    (falls back to META_APP_ID / META_APP_SECRET) — NEVER leaks system tokens or Arias WABAs!
 * 4. Exchanges short-lived user token for long-lived token when supported
 * 5. Fetches ONLY the caller's own granted WABAs & phone numbers via Graph API v22.0
 * 6. Optionally subscribes the selected WABA to app webhooks (POST /{waba_id}/subscribed_apps)
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const META_API_VERSION = "v22.0";

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const SUPABASE_URL = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('CRM_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

    // ── 1. Authenticate caller via Supabase JWT ───────────────────────────────
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonRes({ error: 'No autorizado: falta token de sesión.' }, 401);
    }

    const callerClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: { user }, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !user) {
      return jsonRes({ error: 'Sesión inválida o expirada.' }, 401);
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    const body = await req.json();
    const { action = 'exchange', code, company_id, redirect_uri, waba_id, token: providedToken } = body || {};
    if (!company_id) return jsonRes({ error: 'Missing company_id' }, 400);

    // ── 2. Authorize caller for target company_id ─────────────────────────────
    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, company_id, is_platform_owner, is_active')
      .eq('id', user.id)
      .maybeSingle();

    if (!callerProfile || callerProfile.is_active === false) {
      return jsonRes({ error: 'Perfil inactivo o no encontrado.' }, 403);
    }

    const isPlatformAdmin = callerProfile.role === 'super_admin' || Boolean(callerProfile.is_platform_owner);
    let isAuthorized = isPlatformAdmin;

    if (!isAuthorized && callerProfile.role === 'company_admin') {
      if (callerProfile.company_id === company_id) {
        isAuthorized = true;
      } else {
        // Also allow parent company_admin managing a child workspace
        const { data: targetComp } = await adminClient
          .from('companies')
          .select('parent_company_id')
          .eq('id', company_id)
          .maybeSingle();
        if (targetComp?.parent_company_id && targetComp.parent_company_id === callerProfile.company_id) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return jsonRes({ error: 'Solo el administrador de esta empresa puede vincular WhatsApp.' }, 403);
    }

    // ── Optional Action: Subscribe WABA to platform webhooks ──────────────────
    if (action === 'subscribe_waba') {
      if (!waba_id || !providedToken) {
        return jsonRes({ error: 'Faltan waba_id y token para suscribir el webhook.' }, 400);
      }
      const subRes = await fetch(
        `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(waba_id)}/subscribed_apps`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${providedToken}` },
        }
      );
      const subData = await subRes.json().catch(() => ({}));
      if (!subRes.ok || subData?.error) {
        return jsonRes({
          success: false,
          subscribed: false,
          warning: subData?.error?.message || 'No se pudo suscribir el WABA automáticamente.',
        });
      }
      return jsonRes({ success: true, subscribed: true });
    }

    // ── 3. Exchange Meta Embedded Signup code (strictly tenant-owned token) ───
    const APP_ID = (Deno.env.get('META_WA_APP_ID') || Deno.env.get('META_APP_ID') || '').trim();
    const APP_SECRET = (Deno.env.get('META_WA_APP_SECRET') || Deno.env.get('META_APP_SECRET') || '').trim();

    if (!code || code === 'direct_fetch') {
      return jsonRes({ error: 'Se requiere código de autorización de Meta.' }, 400);
    }
    if (!APP_ID || !APP_SECRET) {
      return jsonRes({
        error: 'Meta WhatsApp App no configurada en el servidor (META_WA_APP_ID / META_WA_APP_SECRET). Usa la pestaña de Conexión Manual o QR Rápido.',
      }, 503);
    }

    const cleanRedirectUri = redirect_uri
      ? String(redirect_uri).replace('://www.', '://')
      : 'https://ariascrm.com/integrations/wa/callback';

    const tokenParams = new URLSearchParams({
      client_id: APP_ID,
      client_secret: APP_SECRET,
      redirect_uri: cleanRedirectUri,
      code: String(code),
    });

    const tokenRes = await fetch(`https://graph.facebook.com/${META_API_VERSION}/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || tokenData?.error || !tokenData?.access_token) {
      return jsonRes({
        error: `Error al intercambiar token con Meta: ${tokenData?.error?.message || 'código inválido o expirado'}`,
      }, 400);
    }

    let userToken = String(tokenData.access_token).trim();

    // Try upgrading to a long-lived token (60 days) when Meta allows it
    try {
      const llParams = new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: APP_ID,
        client_secret: APP_SECRET,
        fb_exchange_token: userToken,
      });
      const llRes = await fetch(`https://graph.facebook.com/${META_API_VERSION}/oauth/access_token?${llParams.toString()}`);
      const llData = await llRes.json().catch(() => ({}));
      if (llRes.ok && llData?.access_token) {
        userToken = String(llData.access_token).trim();
      }
    } catch {
      // Non-blocking: keep original token
    }

    // ── 4. Discover ONLY the authenticated tenant's own WABAs & phone numbers ─
    const results: { waba_id: string; numbers: any[] }[] = [];

    // Query A: debug_token granular_scopes (Official Meta Tech Provider Embedded Signup method)
    try {
      const dbgRes = await fetch(
        `https://graph.facebook.com/${META_API_VERSION}/debug_token?input_token=${encodeURIComponent(userToken)}&access_token=${encodeURIComponent(`${APP_ID}|${APP_SECRET}`)}`
      );
      const dbgData = await dbgRes.json().catch(() => ({}));
      const scopes = dbgData?.data?.granular_scopes || [];
      const wabaIds = new Set<string>();
      for (const s of scopes) {
        if (s?.scope === 'whatsapp_business_management' || s?.scope === 'whatsapp_business_messaging') {
          for (const tid of s?.target_ids || []) wabaIds.add(String(tid));
        }
      }
      for (const wid of wabaIds) {
        const numRes = await fetch(
          `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(wid)}/phone_numbers?fields=id,display_phone_number,verified_name,status,quality_rating`,
          { headers: { Authorization: `Bearer ${userToken}` } }
        );
        const numData = await numRes.json().catch(() => ({}));
        if (Array.isArray(numData?.data) && numData.data.length > 0) {
          results.push({ waba_id: wid, numbers: numData.data });
        }
      }
    } catch (e: any) {
      console.warn('[whatsapp-embedded-signup] debug_token lookup warning:', e.message);
    }

    // Query B: me/businesses owned & client WABAs (scoped strictly to caller's userToken)
    if (results.length === 0) {
      try {
        const r2 = await fetch(
          `https://graph.facebook.com/${META_API_VERSION}/me/businesses?fields=id,name,owned_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name,status,quality_rating}},client_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name,status,quality_rating}}`,
          { headers: { Authorization: `Bearer ${userToken}` } }
        );
        const d2 = await r2.json().catch(() => ({}));
        for (const biz of d2?.data || []) {
          for (const waba of biz.owned_whatsapp_business_accounts?.data || []) {
            const nums = waba.phone_numbers?.data || [];
            if (nums.length > 0) results.push({ waba_id: waba.id, numbers: nums });
          }
          for (const waba of biz.client_whatsapp_business_accounts?.data || []) {
            const nums = waba.phone_numbers?.data || [];
            if (nums.length > 0) results.push({ waba_id: waba.id, numbers: nums });
          }
        }
      } catch (e: any) {
        console.warn('[whatsapp-embedded-signup] businesses lookup warning:', e.message);
      }
    }

    let allNumbers = results.flatMap((r) =>
      r.numbers.map((n: any) => ({
        id: n.id,
        display_phone_number: n.display_phone_number,
        verified_name: n.verified_name || 'WhatsApp Business',
        status: n.status || 'CONNECTED',
        waba_id: r.waba_id,
      }))
    );

    const seen = new Set<string>();
    allNumbers = allNumbers.filter((n) => {
      if (!n.id || seen.has(n.id)) return false;
      seen.add(n.id);
      return true;
    });

    if (allNumbers.length === 0) {
      return jsonRes({
        error: 'No se encontraron números de WhatsApp Business en tu cuenta de Meta. Verifica que autorizaste tu cuenta WABA.',
      }, 404);
    }

    // Auto-subscribe each discovered WABA to our app webhook so inbound leads flow immediately
    for (const wid of new Set(allNumbers.map((n) => n.waba_id).filter(Boolean))) {
      try {
        await fetch(`https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(wid)}/subscribed_apps`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${userToken}` },
        });
      } catch {
        // Non-blocking
      }
    }

    return jsonRes({
      success: true,
      auto_saved: false,
      token: userToken,
      numbers: allNumbers,
    });
  } catch (err: any) {
    console.error('[whatsapp-embedded-signup] Error:', err.message);
    return jsonRes({ error: err.message || 'Error interno' }, 500);
  }
});
