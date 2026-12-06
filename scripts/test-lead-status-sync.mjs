import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';

const bundleResult = await esbuild.build({
    entryPoints: [path.resolve('src/lib/leadStatusSync.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
});

const code = bundleResult.outputFiles[0].text;
const mod = await import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);

test('manual Perdido or En seguimiento beats stale isNonWaError (exists:false) delivery flag', () => {
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'Perdido',
            metaLeadStatus: 'Erróneo',
            isNonWaError: true,
            hasManualOverride: false,
        }),
        'Perdido',
    );
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'En seguimiento',
            metaLeadStatus: 'Erróneo',
            isNonWaError: true,
            hasManualOverride: false,
        }),
        'En seguimiento',
    );
});

test('Cliente and Cerrado are protected and never auto-downgraded to Erróneo', () => {
    assert.equal(mod.canAutoMarkLeadErroneo('Cliente'), false);
    assert.equal(mod.canAutoMarkLeadErroneo('Cerrado'), false);
    assert.equal(mod.canAutoMarkLeadErroneo('Perdido'), false);
    assert.equal(mod.canAutoMarkLeadErroneo('Prospecto'), true);
    assert.equal(mod.canAutoMarkLeadErroneo('Llamada fría'), true);
    assert.equal(mod.canAutoMarkLeadErroneo('En Nutrición'), true);
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'Cliente',
            metaLeadStatus: 'Erróneo',
            isNonWaError: true,
            hasManualOverride: false,
        }),
        'Cliente',
    );
});

test('Sin WhatsApp (exists:false) is NOT a stage: untouched Prospecto keeps its real stage (Chat = Lead)', () => {
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'Prospecto',
            metaLeadStatus: null,
            isNonWaError: true,
            hasManualOverride: false,
        }),
        'Prospecto',
    );
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'Prospecto',
            metaLeadStatus: 'Prospecto',
            isNonWaError: true,
            hasManualOverride: true,
        }),
        'Prospecto',
    );
    // A manually chosen Erróneo on the lead is still honoured.
    assert.equal(
        mod.resolveCircleLeadStatus({
            leadStatus: 'Erróneo',
            metaLeadStatus: 'Erróneo',
            isNonWaError: true,
            hasManualOverride: true,
        }),
        'Erróneo',
    );
});

test('isSinWhatsAppLlamar: flag only while the client never wrote back', () => {
    assert.equal(mod.isSinWhatsAppLlamar({ noAccountFlag: true, hasClientLine: false }), true);
    assert.equal(mod.isSinWhatsAppLlamar({ deliveryError: 'Sin cuenta de WhatsApp', hasClientLine: false }), true);
    assert.equal(mod.isSinWhatsAppLlamar({ existsFalseDetected: true, hasClientLine: false }), true);
    assert.equal(mod.isSinWhatsAppLlamar({ noAccountFlag: true, hasClientLine: true }), false);
    assert.equal(mod.isSinWhatsAppLlamar({ hasClientLine: false }), false);
    assert.equal(mod.SIN_WHATSAPP_LABEL, 'Sin WhatsApp – Llamar');
    assert.ok(!/\{|exists|jid/i.test(mod.SIN_WHATSAPP_TOOLTIP), 'tooltip must be plain language, never raw JSON');
});

test('formatPhoneForHumans / buildTelHref produce clean call links', () => {
    assert.equal(mod.formatPhoneForHumans('50376606262@s.whatsapp.net'), '+503 7660-6262');
    assert.equal(mod.formatPhoneForHumans('+503 7660 6262'), '+503 7660-6262');
    assert.equal(mod.formatPhoneForHumans('15551234567'), '+15551234567');
    assert.equal(mod.formatPhoneForHumans(''), '');
    assert.equal(mod.buildTelHref('+503 7660-6262'), 'tel:+50376606262');
    assert.equal(mod.buildTelHref('2235 2859'), 'tel:22352859');
    assert.equal(mod.buildTelHref(null), '');
});

test('shouldPauseAiOnLeadStatus pauses AI qualifier for terminal and discarded stages', () => {
    assert.equal(mod.shouldPauseAiOnLeadStatus('Perdido'), true);
    assert.equal(mod.shouldPauseAiOnLeadStatus('Erróneo'), true);
    assert.equal(mod.shouldPauseAiOnLeadStatus('Cliente'), true);
    assert.equal(mod.shouldPauseAiOnLeadStatus('Cerrado'), true);
    assert.equal(mod.shouldPauseAiOnLeadStatus('Prospecto'), false);
    assert.equal(mod.shouldPauseAiOnLeadStatus('En seguimiento'), false);
});

// ── Backend pure helpers for the bridge ack (supabase/functions/evolution-whatsapp-webhook/noWhatsApp.ts) ──
const nwBundle = await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/evolution-whatsapp-webhook/noWhatsApp.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
});
const nw = await import(`data:text/javascript;base64,${Buffer.from(nwBundle.outputFiles[0].text, 'utf8').toString('base64')}`);

test('bridge ack exists:false: never touches the lead stage, pauses AI and writes a clear system note', () => {
    assert.equal(nw.isExistsFalseError('{"response":{"message":[{"exists":false,"jid":"503"}]}}'), true);
    assert.equal(nw.isExistsFalseError('{"status":500,"message":"Connection Closed"}'), false);
    assert.equal(
        nw.buildNoWhatsAppSystemNote('50376606262@s.whatsapp.net'),
        'Sistema: WhatsApp confirmó que +503 7660-6262 no tiene cuenta. IA pausada. Llamar por teléfono.',
    );
    const meta = nw.buildNoWhatsAppTicketMeta({ wa_lead_status: 'Prospecto', source: 'whatsapp_evolution' }, '2026-12-06T00:00:00.000Z');
    assert.equal(meta.wa_lead_status, 'Prospecto', 'Chat stage must stay equal to the Lead stage');
    assert.equal(meta.wa_no_account, true);
    assert.equal(meta.ai_qualifier_active, false);
    assert.equal(meta.wa_delivery_error, 'Sin cuenta de WhatsApp');
    assert.equal(meta.wa_no_account_at, '2026-12-06T00:00:00.000Z');
    const again = nw.buildNoWhatsAppTicketMeta(meta, '2026-12-07T00:00:00.000Z');
    assert.equal(again.wa_no_account_at, '2026-12-06T00:00:00.000Z', 'first detection time is kept');
    const cleared = nw.clearNoWhatsAppTicketMeta({ ...meta, wa_no_account_notified_at: 'x' });
    assert.equal(cleared.wa_no_account, undefined);
    assert.equal(cleared.wa_delivery_error, undefined);
    assert.equal(cleared.wa_no_account_notified_at, undefined);
    assert.equal(cleared.wa_lead_status, 'Prospecto');
    assert.ok(nw.NO_WHATSAPP_CLOSABLE_SESSION_STATUSES.includes('active'));
});
