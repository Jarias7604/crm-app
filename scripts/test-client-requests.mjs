import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const bundleResult = await esbuild.build({
    entryPoints: [path.resolve('src/utils/clientRequests.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
});

const code = bundleResult.outputFiles[0].text;
const mod = await import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);

test('only queued (En cola) requests can be reordered; in_review, in_progress, waiting_client, ready_for_approval, completed are LOCKED', () => {
    assert.equal(mod.canClientReorderStatus('queued'), true);
    assert.equal(mod.canClientReorderStatus('in_review'), false);
    assert.equal(mod.canClientReorderStatus('in_progress'), false);
    assert.equal(mod.canClientReorderStatus('waiting_client'), false);
    assert.equal(mod.canClientReorderStatus('ready_for_approval'), false);
    assert.equal(mod.canClientReorderStatus('completed'), false);
});

test('computeReorderedQueue reorders queued requests cleanly 1..N and preserves unlisted queued items', () => {
    const reqs = [
        { id: 'r1', status: 'queued', client_priority_rank: 1 },
        { id: 'r2', status: 'queued', client_priority_rank: 2 },
        { id: 'r3', status: 'queued', client_priority_rank: 3 },
        { id: 'r4', status: 'in_progress', client_priority_rank: 1 },
    ];
    const result = mod.computeReorderedQueue(reqs, ['r3', 'r1']);
    assert.deepEqual(result, [
        { id: 'r3', client_priority_rank: 1 },
        { id: 'r1', client_priority_rank: 2 },
        { id: 'r2', client_priority_rank: 3 },
    ]);
});

test('computeReorderedQueue rejects attempting to reorder locked (in_review or in_progress) requests', () => {
    const reqs = [
        { id: 'r1', status: 'queued', client_priority_rank: 1 },
        { id: 'r2', status: 'in_review', client_priority_rank: 1 },
        { id: 'r3', status: 'in_progress', client_priority_rank: 2 },
    ];
    assert.throws(() => mod.computeReorderedQueue(reqs, ['r2', 'r1']), /LOCKED_STATUS/);
    assert.throws(() => mod.computeReorderedQueue(reqs, ['r3', 'r1']), /LOCKED_STATUS/);
});

test('getClientVisibleSteps shows clean 3-step fast flow for common bugs and adds optional stages dynamically only when active', () => {
    const bugFast = mod.getClientVisibleSteps('in_progress', 'bug');
    assert.deepEqual(
        bugFast.map((s) => s.key),
        ['queued', 'in_progress', 'completed']
    );
    assert.equal(bugFast[0].state, 'done');
    assert.equal(bugFast[1].state, 'current');
    assert.equal(bugFast[2].state, 'upcoming');

    const featureApproval = mod.getClientVisibleSteps('ready_for_approval', 'feature');
    assert.deepEqual(
        featureApproval.map((s) => s.key),
        ['queued', 'in_progress', 'ready_for_approval', 'completed']
    );
    assert.equal(featureApproval[2].state, 'current');

    const waiting = mod.getClientVisibleSteps('waiting_client', 'bug');
    assert.deepEqual(
        waiting.map((s) => s.key),
        ['queued', 'in_progress', 'waiting_client', 'completed']
    );
});

test('isEmailAuthorizedForPortal authorizes explicit whitelist users AND allowed corporate domains (case-insensitive)', () => {
    const users = ['ana@cliente.com', 'luis@cliente.com'];
    const domains = ['empresa-b.com', '@empresa-c.sv'];

    assert.equal(mod.isEmailAuthorizedForPortal('ANA@CLIENTE.COM', users, domains), true);
    assert.equal(mod.isEmailAuthorizedForPortal('gerente@empresa-b.com', users, domains), true);
    assert.equal(mod.isEmailAuthorizedForPortal('soporte@empresa-c.sv', users, domains), true);
    assert.equal(mod.isEmailAuthorizedForPortal('intruso@gmail.com', users, domains), false);
    assert.equal(mod.isEmailAuthorizedForPortal('invalid-email', users, domains), false);
});

test('partitionClientRequests separates activeLocked, queued (by client_priority_rank), and completed cleanly', () => {
    const items = [
        { id: 'q2', status: 'queued', client_priority_rank: 2, updated_at: '2026-12-01T10:00:00Z', completed_at: null },
        { id: 'q1', status: 'queued', client_priority_rank: 1, updated_at: '2026-12-01T09:00:00Z', completed_at: null },
        { id: 'p1', status: 'in_progress', client_priority_rank: 1, updated_at: '2026-12-01T11:00:00Z', completed_at: null },
        { id: 'a1', status: 'ready_for_approval', client_priority_rank: 1, updated_at: '2026-12-01T08:00:00Z', completed_at: null },
        { id: 'c1', status: 'completed', client_priority_rank: 1, updated_at: '2026-12-01T12:00:00Z', completed_at: '2026-12-01T12:00:00Z' },
    ];
    const parts = mod.partitionClientRequests(items);
    assert.deepEqual(parts.activeLocked.map((x) => x.id), ['a1', 'p1']);
    assert.deepEqual(parts.queued.map((x) => x.id), ['q1', 'q2']);
    assert.deepEqual(parts.completed.map((x) => x.id), ['c1']);
});

test('slugifyPortalName and formatRequestCode produce clean URL slugs and SOL-XXX codes', () => {
    assert.equal(mod.slugifyPortalName('Gasolinera San José S.A. de C.V.'), 'gasolinera-san-jose-s-a-de-c-v');
    assert.equal(mod.formatRequestCode(1), 'SOL-001');
    assert.equal(mod.formatRequestCode(42), 'SOL-042');
});

test('Edge Function client-requests-portal exists, keeps verify_jwt = false in config.toml, and enforces server-side priority lock + Resend OTP', () => {
    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const configToml = fs.readFileSync(path.resolve('supabase/config.toml'), 'utf8');

    assert.match(configToml, /\[functions\.client-requests-portal\][\s\S]*verify_jwt\s*=\s*false/);
    assert.match(fnSrc, /https:\/\/api\.resend\.com\/emails/);
    assert.match(fnSrc, /if \(row\.status !== "queued"\)/);
    assert.match(fnSrc, /sanitizeRequestForClient/);
    assert.match(fnSrc, /\.eq\("is_internal", false\)/);
    assert.match(fnSrc, /get_linked_request_for_ticket/);
    assert.match(fnSrc, /source:\s*"client_portal"/);
});

test('Lean Chain Sync maps Tickets <-> Client Requests deterministically (bugs fast-close, features enter ready_for_approval)', () => {
    assert.equal(mod.mapTicketStatusToClientRequest('new', 'bug', 'queued', false), 'queued');
    assert.equal(mod.mapTicketStatusToClientRequest('open', 'bug', 'queued', false), 'in_progress');
    assert.equal(mod.mapTicketStatusToClientRequest('pending', 'feature', 'in_progress', false), 'waiting_client');
    assert.equal(mod.mapTicketStatusToClientRequest('resolved', 'bug', 'in_progress', false), 'completed');
    assert.equal(mod.mapTicketStatusToClientRequest('resolved', 'feature', 'in_progress', false), 'ready_for_approval');
    assert.equal(mod.mapTicketStatusToClientRequest('resolved', 'feature', 'ready_for_approval', true), 'completed');
    assert.equal(mod.mapTicketStatusToClientRequest('closed', 'feature', 'ready_for_approval', false), 'completed');

    assert.equal(mod.mapClientRequestStatusToTicket('queued'), 'new');
    assert.equal(mod.mapClientRequestStatusToTicket('in_progress'), 'open');
    assert.equal(mod.mapClientRequestStatusToTicket('waiting_client'), 'pending');
    assert.equal(mod.mapClientRequestStatusToTicket('ready_for_approval'), 'resolved');
    assert.equal(mod.mapClientRequestStatusToTicket('completed'), 'closed');
});

test('Anti-spam email guard only notifies clients on meaningful ticket milestones or due date updates', () => {
    assert.equal(
        mod.shouldNotifyClientOnTicketChange({ previousStatus: 'new', nextStatus: 'new', previousDueDate: null, nextDueDate: null }),
        false
    );
    assert.equal(
        mod.shouldNotifyClientOnTicketChange({ previousStatus: 'new', nextStatus: 'open', previousDueDate: null, nextDueDate: null }),
        true
    );
    assert.equal(
        mod.shouldNotifyClientOnTicketChange({ previousStatus: 'open', nextStatus: 'open', previousDueDate: '2026-12-04T18:00:00Z', nextDueDate: '2026-12-05T18:00:00Z' }),
        true
    );
    assert.equal(
        mod.shouldNotifyClientOnTicketChange({ previousStatus: 'open', nextStatus: 'resolved', previousDueDate: null, nextDueDate: null }),
        true
    );
});

test('Chain sync SQL migration and TicketPanel privacy guards remain intact (internal notes NEVER cross to portal)', () => {
    const migSql = fs.readFileSync(
        path.resolve('supabase/migrations/20261202000000_client_requests_tickets_chain_sync.sql'),
        'utf8'
    );
    const panelSrc = fs.readFileSync(
        path.resolve('src/pages/support/components/TicketPanel.tsx'),
        'utf8'
    );

    assert.match(migSql, /pg_trigger_depth\(\) > 1/);
    assert.match(migSql, /IF COALESCE\(NEW\.is_internal, true\) = true THEN\s+RETURN NEW;/);
    assert.match(migSql, /trg_chain_sync_ticket_to_client_request/);
    assert.match(migSql, /trg_chain_sync_client_request_to_ticket/);
    assert.match(panelSrc, /useState\(isPortalTicket\)/);
});

test('Anti-chat guardrails block comments on completed requests server-side and collapse chat box by default in Portal UI', () => {
    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');

    assert.match(fnSrc, /if \(reqRow\.status === "completed"\)/);
    assert.match(portalSrc, /showClarificationBox/);
    assert.match(portalSrc, /Alcance original de la solicitud/);
    assert.equal(portalSrc.includes('<select'), false, 'ClientRequestsPortal must use modern CustomSelect instead of native <select>');
});

test('Portal summary status pills filter exclusively between En curso, En cola, Por revisar, and Completadas', () => {
    assert.deepEqual(mod.resolvePortalVisibleSections('active', 'all'), {
        showLocked: true,
        showQueued: true,
        showCompleted: false,
        onlyAttention: false,
    });
    assert.deepEqual(mod.resolvePortalVisibleSections('active', 'in_progress'), {
        showLocked: true,
        showQueued: false,
        showCompleted: false,
        onlyAttention: false,
    });
    assert.deepEqual(mod.resolvePortalVisibleSections('active', 'queued'), {
        showLocked: false,
        showQueued: true,
        showCompleted: false,
        onlyAttention: false,
    });
    assert.deepEqual(mod.resolvePortalVisibleSections('active', 'attention'), {
        showLocked: true,
        showQueued: false,
        showCompleted: false,
        onlyAttention: true,
    });
    assert.deepEqual(mod.resolvePortalVisibleSections('completed', 'in_progress'), {
        showLocked: false,
        showQueued: false,
        showCompleted: true,
        onlyAttention: false,
    });

    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');
    assert.match(portalSrc, /toggleSectionPill\('in_progress'\)/);
    assert.match(portalSrc, /toggleSectionPill\('queued'\)/);
    assert.match(portalSrc, /toggleCompletedPill/);
    assert.match(portalSrc, /visibleSections\.showLocked/);
    assert.match(portalSrc, /visibleSections\.showQueued/);
});

test('Hardening invariants: Portal Edge Function blocks arbitrary storage paths, cross-tenant Resend hijack, body.origin phishing, and N+1 signing on list_requests', () => {
    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const hardenSql = fs.readFileSync(
        path.resolve('supabase/migrations/20261202100000_client_requests_portal_hardening.sql'),
        'utf8'
    );

    // No @ts-nocheck and no wildcard CORS
    assert.equal(fnSrc.includes('@ts-nocheck'), false, 'client-requests-portal must NOT disable TypeScript via @ts-nocheck');
    assert.equal(fnSrc.includes('"Access-Control-Allow-Origin": "*"'), false, 'client-requests-portal must NOT use wildcard CORS');

    // Tenant-scoped storage path validation & batched createSignedUrls
    assert.match(fnSrc, /function isSafeScopedPath\(/);
    assert.match(fnSrc, /createSignedUrls\(/);
    assert.match(fnSrc, /sanitizeIncomingAttachments\(/);

    // Never borrow another tenant's Resend integration or trust client body.origin
    assert.equal(fnSrc.includes('platformResend'), false, 'getResendConfig must NOT fall back to another tenant row');
    assert.equal(fnSrc.includes('body?.origin'), false, 'notify_status_change must NOT trust client-supplied body.origin');

    // Active staff check & atomic RPCs
    assert.match(fnSrc, /is_active === false/);
    assert.match(fnSrc, /verify_and_consume_portal_otp/);
    assert.match(fnSrc, /allocate_client_request_slot/);
    assert.match(fnSrc, /reorder_client_request_queue/);

    // Hardening migration: composite FKs + GUC trigger guard + status-change guard
    assert.match(hardenSql, /FOREIGN KEY \(company_id, portal_account_id\)/);
    assert.match(hardenSql, /FOREIGN KEY \(company_id, request_id\)/);
    assert.match(hardenSql, /app\.portal_chain_sync/);
    assert.match(hardenSql, /WHEN NEW\.status IS DISTINCT FROM OLD\.status THEN/);

    // Pure status mapping preserves in_review on 'open' and ready_for_approval bugs on 'resolved'
    assert.equal(mod.mapTicketStatusToClientRequest('open', 'bug', 'in_review', false), 'in_review');
    assert.equal(mod.mapTicketStatusToClientRequest('resolved', 'bug', 'ready_for_approval', false), 'ready_for_approval');

    // Timezone-safe due_date comparison avoids false email on UTC evening rollover
    assert.equal(
        mod.shouldNotifyClientOnTicketChange({
            previousStatus: 'open',
            nextStatus: 'open',
            previousDueDate: '2026-12-10T18:00:00Z',
            nextDueDate: '2026-12-11T00:30:00Z', // still Dec 10 in America/El_Salvador (UTC-6)!
        }),
        false
    );
});

test('isNewClientRequest highlights freshly arrived unhandled requests and clears once triaged', () => {
    const now = new Date('2026-12-02T17:00:00Z').getTime();

    // Fresh queued request without assignee or due date -> NUEVA
    assert.equal(
        mod.isNewClientRequest(
            { status: 'queued', assigned_to: null, due_date: null, requested_at: '2026-12-02T15:00:00Z', created_at: '2026-12-02T15:00:00Z' },
            now
        ),
        true
    );

    // Assigned -> no longer NUEVA
    assert.equal(
        mod.isNewClientRequest(
            { status: 'queued', assigned_to: 'user-1', due_date: null, requested_at: '2026-12-02T15:00:00Z', created_at: '2026-12-02T15:00:00Z' },
            now
        ),
        false
    );

    // Due date set -> no longer NUEVA
    assert.equal(
        mod.isNewClientRequest(
            { status: 'queued', assigned_to: null, due_date: '2026-12-05', requested_at: '2026-12-02T15:00:00Z', created_at: '2026-12-02T15:00:00Z' },
            now
        ),
        false
    );

    // Moved out of queued -> no longer NUEVA
    assert.equal(
        mod.isNewClientRequest(
            { status: 'in_progress', assigned_to: null, due_date: null, requested_at: '2026-12-02T15:00:00Z', created_at: '2026-12-02T15:00:00Z' },
            now
        ),
        false
    );

    // Older than 24h -> no longer NUEVA
    assert.equal(
        mod.isNewClientRequest(
            { status: 'queued', assigned_to: null, due_date: null, requested_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z' },
            now
        ),
        false
    );

    // Static sync invariants: Hub updates React Query cache + Realtime; Portal auto-refreshes on tab visibility
    const hubSrc = fs.readFileSync(path.resolve('src/pages/support/ClientRequestsHub.tsx'), 'utf8');
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');
    const ticketPanelSrc = fs.readFileSync(path.resolve('src/pages/support/components/TicketPanel.tsx'), 'utf8');

    assert.match(hubSrc, /setQueryData/);
    assert.match(hubSrc, /postgres_changes/);
    assert.match(hubSrc, /isNewClientRequest/);
    assert.match(portalSrc, /visibilitychange/);
    assert.match(portalSrc, /syncPortalNow/);
    assert.match(ticketPanelSrc, /queryKeys\.clientRequests\.hub/);
});

test('resolvePortalViewState prevents OTP login flash on F5 reload while stored session hydrates', () => {
    // 1. Authenticated F5 reload at t=0ms (token in localStorage, branding & listRequests in flight)
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: true,
            hasPortalInfo: false,
            portalError: null,
            hasSessionToken: true,
            hasUser: false,
            sessionLoadError: null,
        }),
        'restoring_session'
    );

    // 2. Authenticated F5 reload at t=150ms (getPortalInfo finished BEFORE listRequests -> MUST NOT flash login!)
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: false,
            hasPortalInfo: true,
            portalError: null,
            hasSessionToken: true,
            hasUser: false,
            sessionLoadError: null,
        }),
        'restoring_session'
    );

    // 3. Authenticated F5 reload when listRequests finishes (even if getPortalInfo is still settling)
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: true,
            hasPortalInfo: true,
            portalError: null,
            hasSessionToken: true,
            hasUser: true,
            sessionLoadError: null,
        }),
        'board'
    );

    // 4. Transient network error while restoring stored session -> show retry screen, NOT OTP login
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: false,
            hasPortalInfo: true,
            portalError: null,
            hasSessionToken: true,
            hasUser: false,
            sessionLoadError: 'Error de red temporal',
        }),
        'session_error'
    );

    // 5. Expired token cleared after 401 -> cleanly show OTP login screen
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: false,
            hasPortalInfo: true,
            portalError: null,
            hasSessionToken: false,
            hasUser: false,
            sessionLoadError: null,
        }),
        'login'
    );

    // 6. Unauthenticated first visit while branding loads -> boot_loading
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: true,
            hasPortalInfo: false,
            portalError: null,
            hasSessionToken: false,
            hasUser: false,
            sessionLoadError: null,
        }),
        'boot_loading'
    );

    // 7. Invalid portal slug -> portal_error even if a stale token existed
    assert.equal(
        mod.resolvePortalViewState({
            bootLoading: false,
            hasPortalInfo: false,
            portalError: 'Portal no encontrado.',
            hasSessionToken: true,
            hasUser: false,
            sessionLoadError: null,
        }),
        'portal_error'
    );

    // Static guard: ClientRequestsPortal uses resolvePortalViewState and renders restoring_session skeleton
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
    assert.match(portalSrc, /resolvePortalViewState/);
    assert.match(portalSrc, /viewState === 'restoring_session'/);
    assert.match(portalSrc, /viewState === 'session_error'/);
    assert.match(portalSrc, /PortalBoardSkeleton/);
    // Zero pre-React OAuth text flash in JS-enabled browsers while preserving static crawler HTML
    assert.match(indexHtml, /js-enabled/);
    assert.match(indexHtml, /oauth-static-fallback/);
    assert.match(indexHtml, /Privacy Policy/);
    // App Suspense uses route-aware portal skeleton instead of flashing CRM sidebar on /portal/solicitudes/*
    assert.match(appSrc, /RouteSuspenseFallback/);
    assert.match(appSrc, /PortalBoardSkeleton/);
});

test('Client queued-only editing guardrail: strictly allows edits ONLY in queued (En cola) and locks all other stages both in UI and Edge Function', () => {
    assert.equal(mod.canClientEditRequest('queued'), true);
    assert.equal(mod.canClientEditRequest('in_review'), false);
    assert.equal(mod.canClientEditRequest('in_progress'), false);
    assert.equal(mod.canClientEditRequest('waiting_client'), false);
    assert.equal(mod.canClientEditRequest('ready_for_approval'), false);
    assert.equal(mod.canClientEditRequest('completed'), false);

    const before = {
        title: 'Error reporte 539',
        description: 'Detalle inicial',
        request_type: 'bug',
        module_name: 'Reportes / Hacienda',
        urgency: 'normal',
        attachments_count: 0,
    };
    assert.deepEqual(mod.buildClientEditChanges(before, {}), []);
    assert.deepEqual(mod.buildClientEditChanges(before, { urgency: 'normal', title: 'Error reporte 539' }), []);
    assert.deepEqual(
        mod.buildClientEditChanges(before, {
            urgency: 'critical',
            module_name: 'Facturación / DTE',
            attachments_count: 2,
        }),
        [
            'Prioridad Normal → Crítico',
            'Módulo Reportes / Hacienda → Facturación / DTE',
            'Adjuntos (0 → 2)',
        ]
    );

    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');

    // Edge Function strict lock + optimistic concurrency guard + ticket sync + audit comment
    assert.match(fnSrc, /if \(action === "update_queued_request"\)/);
    assert.match(fnSrc, /if \(reqRow\.status !== "queued"\)/);
    assert.match(fnSrc, /\.eq\("status", "queued"\)/);
    assert.match(fnSrc, /editó la solicitud en cola:/);

    // Portal UI exposes edit + quick urgency ONLY behind canClientEditRequest and uses zero native <select>
    assert.match(portalSrc, /canClientEditRequest\(detailRequest\.status\)/);
    assert.match(portalSrc, /data-testid="portal-drawer-edit-btn"/);
    assert.match(portalSrc, /data-testid="portal-edit-form"/);
    assert.match(portalSrc, /portal-queued-urgency-btn-/);
    assert.equal(portalSrc.includes('<select'), false);
});
