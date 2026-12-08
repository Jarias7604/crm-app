// @ts-nocheck
// =============================================================================
// whatsapp-tenant-qr — Multi-Tenant Isolated QR WhatsApp-to-Leads Gateway
// -----------------------------------------------------------------------------
// STRICT ISOLATION: Uses dedicated SAAS_EVOLUTION_API_URL / SAAS_EVOLUTION_API_KEY
// (completely separate from Arias Defense's +503 7971-8911 'soporte' bridge).
// Each company gets its own isolated instance (`tenant_<8hex>`) stored in
// `public.whatsapp_tenant_instances`.
//
// In default 'leads_only' mode:
//   - Listens ONLY to inbound messages (zero outbound sends -> minimal ban risk)
//   - Automatically creates/updates Leads in `public.leads` via
//     `process_incoming_marketing_message` with source + first message context.
// =============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function buildTenantInstanceName(companyId: string): string {
  const clean = String(companyId || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 12);
  return `tenant_${clean}`;
}

function extractInboundText(msgObj: any, fallbackData?: any): string {
  if (!msgObj || typeof msgObj !== 'object') {
    return String(fallbackData?.body || fallbackData?.text || '').trim();
  }
  return String(
    msgObj.conversation ||
    msgObj.extendedTextMessage?.text ||
    msgObj.imageMessage?.caption ||
    msgObj.videoMessage?.caption ||
    msgObj.documentMessage?.caption ||
    (msgObj.audioMessage ? '[Nota de voz recibida]' : '') ||
    (msgObj.imageMessage ? '[Imagen recibida]' : '') ||
    (msgObj.videoMessage ? '[Video recibido]' : '') ||
    (msgObj.documentMessage ? `[Documento: ${msgObj.documentMessage?.fileName || 'Archivo'}]` : '') ||
    fallbackData?.body ||
    fallbackData?.text ||
    ''
  ).trim();
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const SUPABASE_URL = (Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('CRM_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const SAAS_EVO_URL = (Deno.env.get('SAAS_EVOLUTION_API_URL') || '').replace(/\/$/, '');
    const SAAS_EVO_KEY = (Deno.env.get('SAAS_EVOLUTION_API_KEY') || '').trim();

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const action = url.searchParams.get('action') || body?.action || '';

    // =========================================================================
    // 1. INBOUND WEBHOOK FROM ISOLATED SAAS EVOLUTION SERVER
    // =========================================================================
    if (action === 'webhook') {
      const targetCompanyId = String(url.searchParams.get('company_id') || '').trim();
      const providedSecret = String(url.searchParams.get('secret') || req.headers.get('x-webhook-secret') || '').trim();

      if (!targetCompanyId || !providedSecret) {
        return json({ ok: false, error: 'Missing company_id or secret' }, 401);
      }

      const { data: inst } = await admin
        .from('whatsapp_tenant_instances')
        .select('*')
        .eq('company_id', targetCompanyId)
        .maybeSingle();

      if (!inst || !constantTimeEqual(String(inst.webhook_secret || ''), providedSecret)) {
        return json({ ok: false, error: 'Invalid webhook secret' }, 401);
      }

      const eventName = String(body?.event || body?.type || '').toLowerCase();

      // Connection status update
      if (eventName.includes('connection')) {
        const state = String(body?.data?.state || body?.state || '').toLowerCase();
        const mapped = state === 'open' ? 'open' : state === 'connecting' ? 'connecting' : 'disconnected';
        const ownerJid = String(body?.data?.wuid || body?.sender || '');
        const ownerDigits = ownerJid.replace(/@.*/, '').replace(/\D/g, '');
        await admin
          .from('whatsapp_tenant_instances')
          .update({
            connection_status: mapped,
            ...(ownerDigits ? { connected_phone: `+${ownerDigits}` } : {}),
            ...(mapped === 'open' ? { qr_base64: null, last_error: null } : {}),
            last_event_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', inst.id);
        return json({ ok: true, state: mapped });
      }

      // QR code refresh push
      if (eventName.includes('qrcode')) {
        const qr = body?.data?.qrcode?.base64 || body?.data?.base64 || body?.qrcode?.base64 || null;
        if (qr) {
          await admin
            .from('whatsapp_tenant_instances')
            .update({
              qr_base64: qr,
              qr_generated_at: new Date().toISOString(),
              connection_status: 'connecting',
              updated_at: new Date().toISOString(),
            })
            .eq('id', inst.id);
        }
        return json({ ok: true, qr_updated: Boolean(qr) });
      }

      // Inbound message -> automatic Lead creation
      if (eventName.includes('message')) {
        const evoData = body?.data || body;
        const key = evoData?.key || {};
        const remoteJid = String(key?.remoteJid || evoData?.remoteJid || '');
        const fromMe = Boolean(key?.fromMe ?? evoData?.fromMe ?? false);

        if (fromMe || !remoteJid || remoteJid.includes('status@broadcast') || remoteJid.endsWith('@newsletter')) {
          return json({ ok: true, ignored: 'system_or_outbound' });
        }

        const filters = inst.lead_intake_filters || {};
        const isGroup = remoteJid.endsWith('@g.us');
        if (isGroup && filters.block_groups !== false) {
          return json({ ok: true, ignored: 'group_blocked' });
        }

        const cleanPhone = remoteJid.replace(/@.*/, '').replace(/\D/g, '');
        if (!cleanPhone || cleanPhone.length < 7) {
          return json({ ok: true, ignored: 'invalid_phone' });
        }

        const allowedCountries: string[] = Array.isArray(filters.allowed_country_codes)
          ? filters.allowed_country_codes.map((c: any) => String(c).replace(/\D/g, '')).filter(Boolean)
          : [];
        if (allowedCountries.length > 0 && !allowedCountries.some((cc) => cleanPhone.startsWith(cc))) {
          return json({ ok: true, ignored: 'country_filtered' });
        }

        const messageText = extractInboundText(evoData?.message, evoData);
        if (!messageText) {
          return json({ ok: true, ignored: 'empty_message' });
        }

        const senderName = String(evoData?.pushName || `+${cleanPhone}`).trim();
        const isSocialRef = /facebook\.com|fb\.me|instagram\.com|anuncio|publicaci[oó]n/i.test(messageText);

        const metadata: Record<string, any> = {
          whatsapp_id: key?.id || null,
          source: isSocialRef ? 'Facebook Ads' : 'WhatsApp',
          source_slug: isSocialRef ? 'facebook_ads' : 'whatsapp',
          phone: `+${cleanPhone}`,
          chat_id: cleanPhone,
          provider: 'evolution_qr_tenant',
          instance_name: inst.instance_name,
        };

        const { data: convId, error: rpcErr } = await admin.rpc('process_incoming_marketing_message', {
          p_company_id: targetCompanyId,
          p_channel: 'whatsapp',
          p_external_id: cleanPhone,
          p_sender_name: senderName,
          p_content: messageText,
          p_metadata: metadata,
        });

        await admin
          .from('whatsapp_tenant_instances')
          .update({
            connection_status: 'open',
            last_event_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', inst.id);

        if (rpcErr) {
          console.error('[whatsapp-tenant-qr] process_incoming_marketing_message error:', rpcErr.message);
          return json({ ok: false, error: rpcErr.message }, 500);
        }

        return json({ ok: true, conversation_id: convId, capture_mode: inst.capture_mode });
      }

      return json({ ok: true, ignored: eventName || 'unknown' });
    }

    // =========================================================================
    // 2. AUTHENTICATED CRM UI ACTIONS (company_admin / super_admin only)
    // =========================================================================
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ ok: false, error: 'No autorizado' }, 401);
    }

    const callerClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: { user }, error: authErr } = await callerClient.auth.getUser();
    if (authErr || !user) return json({ ok: false, error: 'Sesión inválida' }, 401);

    const { data: prof } = await admin
      .from('profiles')
      .select('id, role, company_id, is_platform_owner, is_active')
      .eq('id', user.id)
      .maybeSingle();

    if (!prof || prof.is_active === false) return json({ ok: false, error: 'Usuario inactivo' }, 403);
    const isPlatformAdmin = prof.role === 'super_admin' || Boolean(prof.is_platform_owner);
    if (!isPlatformAdmin && prof.role !== 'company_admin') {
      return json({ ok: false, error: 'Solo administradores pueden gestionar WhatsApp' }, 403);
    }

    const companyId = isPlatformAdmin && body?.company_id ? String(body.company_id) : String(prof.company_id || '');
    if (!companyId) return json({ ok: false, error: 'company_id requerido' }, 400);

    const qrServerReady = Boolean(SAAS_EVO_URL && SAAS_EVO_KEY);

    if (action === 'status') {
      const { data: inst } = await admin
        .from('whatsapp_tenant_instances')
        .select('id, company_id, provider, instance_name, capture_mode, connection_status, connected_phone, qr_base64, qr_generated_at, lead_intake_filters, last_event_at, last_error, updated_at')
        .eq('company_id', companyId)
        .maybeSingle();

      // Live state check if server is configured & instance exists
      let liveStatus = inst?.connection_status || 'disconnected';
      if (inst && qrServerReady) {
        try {
          const stRes = await fetch(`${SAAS_EVO_URL}/instance/connectionState/${encodeURIComponent(inst.instance_name)}`, {
            headers: { apikey: SAAS_EVO_KEY },
          });
          const stData = await stRes.json().catch(() => ({}));
          const rawState = String(stData?.instance?.state || stData?.state || '').toLowerCase();
          if (rawState === 'open' || rawState === 'connecting' || rawState === 'close') {
            liveStatus = rawState === 'close' ? 'disconnected' : rawState;
            if (liveStatus !== inst.connection_status) {
              await admin
                .from('whatsapp_tenant_instances')
                .update({
                  connection_status: liveStatus,
                  ...(liveStatus === 'open' ? { qr_base64: null, last_error: null } : {}),
                  updated_at: new Date().toISOString(),
                })
                .eq('id', inst.id);
            }
          }
        } catch {
          // Keep cached status on transient check failure
        }
      }

      return json({
        ok: true,
        qr_server_ready: qrServerReady,
        instance: inst ? { ...inst, connection_status: liveStatus } : null,
      });
    }

    if (action === 'update_config') {
      const captureMode = ['leads_only', 'leads_and_chat', 'leads_and_ai'].includes(body?.capture_mode)
        ? body.capture_mode
        : 'leads_only';
      const filters = body?.lead_intake_filters && typeof body.lead_intake_filters === 'object'
        ? body.lead_intake_filters
        : undefined;

      const instanceName = buildTenantInstanceName(companyId);
      const { data: existing } = await admin
        .from('whatsapp_tenant_instances')
        .select('id')
        .eq('company_id', companyId)
        .maybeSingle();

      if (existing) {
        const patch: Record<string, any> = {
          capture_mode: captureMode,
          updated_at: new Date().toISOString(),
        };
        if (filters) patch.lead_intake_filters = filters;
        await admin.from('whatsapp_tenant_instances').update(patch).eq('id', existing.id);
      } else {
        await admin.from('whatsapp_tenant_instances').insert({
          company_id: companyId,
          provider: 'evolution_qr',
          instance_name: instanceName,
          capture_mode: captureMode,
          ...(filters ? { lead_intake_filters: filters } : {}),
        });
      }

      return json({ ok: true, capture_mode: captureMode });
    }

    if (action === 'create_or_connect') {
      if (!qrServerReady) {
        return json({
          ok: false,
          qr_server_ready: false,
          error: 'El servidor QR Multi-Empresa (SAAS_EVOLUTION_API_URL / SAAS_EVOLUTION_API_KEY) aún no está activado en Supabase Secrets. Puedes conectar ahora mismo con Meta Oficial (Cloud API).',
        }, 503);
      }

      const instanceName = buildTenantInstanceName(companyId);
      const captureMode = ['leads_only', 'leads_and_chat', 'leads_and_ai'].includes(body?.capture_mode)
        ? body.capture_mode
        : 'leads_only';

      let { data: inst } = await admin
        .from('whatsapp_tenant_instances')
        .select('*')
        .eq('company_id', companyId)
        .maybeSingle();

      if (!inst) {
        const { data: created, error: insErr } = await admin
          .from('whatsapp_tenant_instances')
          .insert({
            company_id: companyId,
            provider: 'evolution_qr',
            instance_name: instanceName,
            capture_mode: captureMode,
            connection_status: 'connecting',
          })
          .select('*')
          .single();
        if (insErr) return json({ ok: false, error: insErr.message }, 500);
        inst = created;
      }

      const webhookUrl = `${SUPABASE_URL}/functions/v1/whatsapp-tenant-qr?action=webhook&company_id=${encodeURIComponent(companyId)}&secret=${encodeURIComponent(inst.webhook_secret)}`;

      // Create instance if it doesn't exist yet on SaaS Evolution server
      await fetch(`${SAAS_EVO_URL}/instance/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SAAS_EVO_KEY },
        body: JSON.stringify({
          instanceName: inst.instance_name,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
          webhook: {
            url: webhookUrl,
            byEvents: false,
            base64: false,
            events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED'],
          },
        }),
      }).catch(() => null);

      // Ensure webhook is set even if instance already existed
      await fetch(`${SAAS_EVO_URL}/webhook/set/${encodeURIComponent(inst.instance_name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SAAS_EVO_KEY },
        body: JSON.stringify({
          webhook: {
            enabled: true,
            url: webhookUrl,
            webhookByEvents: false,
            events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED'],
          },
        }),
      }).catch(() => null);

      // Request fresh QR code
      const connRes = await fetch(`${SAAS_EVO_URL}/instance/connect/${encodeURIComponent(inst.instance_name)}`, {
        headers: { apikey: SAAS_EVO_KEY },
      });
      const connData = await connRes.json().catch(() => ({}));
      const qrBase64 = connData?.base64 || connData?.qrcode?.base64 || null;
      const isAlreadyOpen = String(connData?.instance?.state || '').toLowerCase() === 'open';

      await admin
        .from('whatsapp_tenant_instances')
        .update({
          connection_status: isAlreadyOpen ? 'open' : 'connecting',
          qr_base64: isAlreadyOpen ? null : qrBase64,
          qr_generated_at: qrBase64 ? new Date().toISOString() : inst.qr_generated_at,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', inst.id);

      return json({
        ok: true,
        qr_server_ready: true,
        connection_status: isAlreadyOpen ? 'open' : 'connecting',
        qr_base64: isAlreadyOpen ? null : qrBase64,
        qr_generated_at: qrBase64 ? new Date().toISOString() : null,
        instance_name: inst.instance_name,
      });
    }

    if (action === 'disconnect') {
      const { data: inst } = await admin
        .from('whatsapp_tenant_instances')
        .select('*')
        .eq('company_id', companyId)
        .maybeSingle();

      if (inst && qrServerReady) {
        await fetch(`${SAAS_EVO_URL}/instance/logout/${encodeURIComponent(inst.instance_name)}`, {
          method: 'DELETE',
          headers: { apikey: SAAS_EVO_KEY },
        }).catch(() => null);
      }
      if (inst) {
        await admin
          .from('whatsapp_tenant_instances')
          .update({
            connection_status: 'disconnected',
            qr_base64: null,
            connected_phone: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', inst.id);
      }
      return json({ ok: true, connection_status: 'disconnected' });
    }

    return json({ ok: false, error: `Acción desconocida: ${action}` }, 400);
  } catch (err: any) {
    console.error('[whatsapp-tenant-qr] Error:', err);
    return json({ ok: false, error: err?.message || 'Internal error' }, 500);
  }
});
