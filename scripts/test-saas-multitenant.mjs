import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isPermissionAllowedByCompanyLicense, getCanonicalModuleKey } from '../src/utils/permissionNormalizer.ts';
import { getWaViewerScopes } from '../src/lib/whatsappScopes.ts';

const read = (rel) => fs.readFileSync(path.resolve(rel), 'utf8');

test('Chat module is strictly hidden when company licenses only Leads (no chat/tickets)', () => {
  const leadsOnlyLicense = ['leads', 'calendar', 'quotes'];
  assert.equal(isPermissionAllowedByCompanyLicense('leads', leadsOnlyLicense), true);
  assert.equal(isPermissionAllowedByCompanyLicense('wa_chat_leads', leadsOnlyLicense), false);
  assert.equal(isPermissionAllowedByCompanyLicense('chat', leadsOnlyLicense), false);

  // When Chat is enabled later, wa_chat_* unlocks immediately
  const withChatLicense = ['leads', 'calendar', 'chat'];
  assert.equal(isPermissionAllowedByCompanyLicense('wa_chat_leads', withChatLicense), true);
  assert.equal(isPermissionAllowedByCompanyLicense('chat', withChatLicense), true);

  // Company admin with hydrated permissions lacking chat/tickets gets scope 'none'
  const scopesNoChat = getWaViewerScopes({
    role: 'company_admin',
    permissions: { leads: true, calendar: true },
  });
  assert.equal(scopesNoChat.any, false);
  assert.equal(scopesNoChat.mode, 'none');

  // Company admin with chat enabled gets admin_all
  const scopesWithChat = getWaViewerScopes({
    role: 'company_admin',
    permissions: { leads: true, chat: true },
  });
  assert.equal(scopesWithChat.any, true);
  assert.equal(scopesWithChat.mode, 'admin_all');

  // Super admin / platform owner retains full access (zero regression for Arias)
  const ownerScopes = getWaViewerScopes({
    role: 'company_admin',
    is_platform_owner: true,
    permissions: { leads: true },
  });
  assert.equal(ownerScopes.any, true);
});

test('Social Planning is an independent sellable module decoupled from Marketing Hub', () => {
  assert.equal(getCanonicalModuleKey('social_planning.publish'), 'social_planning');
  assert.equal(
    isPermissionAllowedByCompanyLicense('social_planning.publish', ['leads', 'social_planning']),
    true
  );
  assert.equal(
    isPermissionAllowedByCompanyLicense('social_planning.publish', ['leads', 'calendar']),
    false
  );
  // Backward compatibility for legacy tenants who already licensed marketing
  assert.equal(
    isPermissionAllowedByCompanyLicense('social_planning.view', ['leads', 'marketing']),
    true
  );
});

test('Zero hardcoded secrets, Arias WABAs, or Arias customer demos leak to external SaaS tenants', () => {
  const embedded = read('supabase/functions/whatsapp-embedded-signup/index.ts');
  assert.equal(embedded.includes('EAAQ4Ipb5RF0'), false, 'whatsapp-embedded-signup must NEVER contain hardcoded Meta token');
  assert.equal(embedded.includes('2058962911293336'), false, 'whatsapp-embedded-signup must NEVER leak Arias WABA IDs');
  assert.ok(embedded.includes('callerClient.auth.getUser()'), 'whatsapp-embedded-signup must verify Supabase JWT');
  assert.ok(embedded.includes('/subscribed_apps'), 'whatsapp-embedded-signup must auto-subscribe WABA webhooks');

  const geminiDrive = read('src/components/company/GeminiDriveManager.tsx');
  assert.equal(geminiDrive.includes('Finca Miramar'), false, 'GeminiDriveManager must NEVER expose real Arias client demos');
  assert.equal(geminiDrive.includes('Luis Escobar'), false, 'GeminiDriveManager must NEVER expose real Arias client demos');
  assert.equal(geminiDrive.includes('10gpzd_2sI2VPGxBOvcVNrFYR_0Ey9gevRE8ixtKhkKU'), false, 'GeminiDriveManager must NEVER expose live Arias Google Docs URL');

  const sendWa = read('supabase/functions/send-whatsapp-message/index.ts');
  assert.equal(
    sendWa.includes('Fallback B: Global active WhatsApp integration fallback'),
    false,
    'send-whatsapp-message must NEVER fall back to another tenant WhatsApp credentials'
  );

  const evoWebhook = read('supabase/functions/evolution-whatsapp-webhook/index.ts');
  assert.ok(
    evoWebhook.includes('isOwnerOfGlobalEvolutionBridge('),
    'evolution-whatsapp-webhook must isolate Arias global bridge (+503 7971-8911) from external tenant admins'
  );
});

test('Meta webhook supports multi-tenant leads_only mode and per-tenant app_secret without breaking Arias Shield Gate', () => {
  const metaWebhook = read('supabase/functions/meta-webhook/index.ts');
  assert.ok(metaWebhook.includes("captureMode === 'leads_and_ai'"), 'meta-webhook must skip ai-chat-processor in leads_only mode');
  assert.ok(metaWebhook.includes('metaAppSecret'), 'meta-webhook must support per-tenant metaAppSecret HMAC verification');
  assert.ok(metaWebhook.includes('useStrictAriasShield'), 'meta-webhook must scope Arias Shield Gate strictly to Arias');

  const tenantQr = read('supabase/functions/whatsapp-tenant-qr/index.ts');
  assert.ok(tenantQr.includes('SAAS_EVOLUTION_API_URL'), 'whatsapp-tenant-qr must use isolated SaaS Evolution server');
  assert.ok(tenantQr.includes('whatsapp_tenant_instances'), 'whatsapp-tenant-qr must store instances in tenant-isolated table');
  assert.ok(tenantQr.includes('process_incoming_marketing_message'), 'whatsapp-tenant-qr must auto-create leads via process_incoming_marketing_message');
});
