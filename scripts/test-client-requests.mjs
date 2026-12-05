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

test('Portal Excellence Pack: similarity radar, duplicate pair detection (no false positive on disjoint project codes), #1 jump, and CSAT/NPS engine', () => {
    const argozSample = [
        {
            id: 'r1',
            portal_account_id: 'argoz',
            request_code: 'SOL-001',
            title: 'Reporte de ventas personalizado muestra códigos 540 y 541 en lugar de 539',
            module_name: 'Reportes / Hacienda',
            status: 'ready_for_approval',
            client_priority_rank: 0,
            created_at: '2026-11-28T16:00:00Z',
        },
        {
            id: 'r4',
            portal_account_id: 'argoz',
            request_code: 'SOL-004',
            title: 'Ajustar formato de Reporte de Sujetos Excluidos (Anexo 5 · Casilla #66) para Hacienda',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 1,
            created_at: '2026-11-28T16:03:00Z',
        },
        {
            id: 'r5',
            portal_account_id: 'argoz',
            request_code: 'SOL-005',
            title: 'Habilitar exportación CSV de reportes de ventas (Consumidor Final, Contribuyentes y Casilla #108)',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 2,
            created_at: '2026-11-28T16:04:00Z',
        },
        {
            id: 'r6',
            portal_account_id: 'argoz',
            request_code: 'SOL-006',
            title: 'Reporte de ventas personalizado muestra código 5256 en lugar de 5253',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 3,
            created_at: '2026-11-28T16:05:00Z',
        },
        {
            id: 'r13',
            portal_account_id: 'argoz',
            request_code: 'SOL-013',
            title: 'Mostrar siempre el código del proyecto en todas las búsquedas de proyectos',
            module_name: 'Interfaz / Búsquedas',
            status: 'queued',
            client_priority_rank: 10,
            created_at: '2026-11-28T16:12:00Z',
        },
        {
            id: 'r29',
            portal_account_id: 'argoz',
            request_code: 'SOL-029',
            title: 'Agregar código de proyecto junto al nombre en el buscador de Reporte de Ventas',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 26,
            created_at: '2026-11-28T16:28:00Z',
        },
        {
            id: 'r31',
            portal_account_id: 'argoz',
            request_code: 'SOL-031',
            title: 'Habilitar reportes de archivos para declaraciones de ventas (Consumidor Final, Contribuyentes, Casillas 66, 108 y 163)',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 28,
            created_at: '2026-11-28T16:30:00Z',
        },
    ];

    // 1. Live client radar surfaces SOL-004 for Anexo 5 / Casilla 66 and SOL-005/SOL-031 for CSV Casilla 108
    const mAnexo = mod.findSimilarClientRequests('Error en anexo 5 sujetos excluidos casilla 66', 'Reportes / Hacienda', argozSample);
    assert.equal(mAnexo[0]?.request.request_code, 'SOL-004');

    const mCsv = mod.findSimilarClientRequests('Exportar ventas consumidor final contribuyentes casilla 108', 'Reportes / Hacienda', argozSample);
    const csvCodes = mCsv.map((m) => m.request.request_code);
    assert(csvCodes.includes('SOL-005') && csvCodes.includes('SOL-031'), `Expected SOL-005 & SOL-031, got ${csvCodes}`);

    // 2. Admin duplicate pair radar detects SOL-005 <-> SOL-031 and ignores disjoint project codes SOL-001 (539) vs SOL-006 (5253)
    const pairs = mod.detectSimilarRequestPairs(argozSample);
    assert(
        pairs.some((p) => [p.primary.request_code, p.secondary.request_code].sort().join(':') === 'SOL-005:SOL-031'),
        'Admin radar must catch SOL-005 <-> SOL-031'
    );
    assert(
        !pairs.some((p) => [p.primary.request_code, p.secondary.request_code].sort().join(':') === 'SOL-001:SOL-006'),
        'Admin radar must NOT false-positive distinct project code bugs (539 vs 5253)'
    );

    // 3. 1-click jump to #1 preserves relative order
    assert.deepEqual(mod.moveQueueItemToTop(['a', 'b', 'c', 'd'], 'c'), ['c', 'a', 'b', 'd']);
    assert.deepEqual(mod.moveQueueItemToTop(['a', 'b'], 'a'), ['a', 'b']);

    // 4. CSAT + 5-Question Survey + NPS summary math
    const summary = mod.computePortalSatisfactionSummary(
        [{ csat_rating: 5 }, { csat_rating: 4 }, { csat_rating: 3 }, { csat_rating: null }],
        [
            { score_speed: 5, score_quality: 5, score_communication: 4, score_portal_ux: 5, nps_score: 10 },
            { score_speed: 4, score_quality: 4, score_communication: 4, score_portal_ux: 5, nps_score: 8 },
        ]
    );
    assert.equal(summary.ratedDeliveries, 3);
    assert.equal(summary.avgDeliveryCsat, 4);
    assert.equal(summary.lowRatingAlerts, 1);
    assert.equal(summary.surveyCount, 2);
    assert.equal(summary.avgSurveyStars, 4.5);
    assert.equal(summary.npsScore, 50); // 1 promoter (10), 1 passive (8), 0 detractors -> 50

    // 5. Static security & UX guards across Edge Function, Portal, Hub & Migration
    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');
    const hubSrc = fs.readFileSync(path.resolve('src/pages/support/ClientRequestsHub.tsx'), 'utf8');
    const migSql = fs.readFileSync(path.resolve('supabase/migrations/20261205030000_portal_pilot_excellence_pack.sql'), 'utf8');

    assert.match(fnSrc, /action === "toggle_upvote"/);
    assert.match(fnSrc, /action === "submit_delivery_csat"/);
    assert.match(fnSrc, /action === "submit_executive_survey"/);
    assert.match(migSql, /merge_duplicate_client_request/);
    assert.match(migSql, /TENANT_MISMATCH/);
    assert.match(portalSrc, /data-testid="portal-similar-radar"/);
    assert.match(portalSrc, /data-testid="portal-executive-survey-modal"/);
    assert.match(portalSrc, /portal-move-top-/);
    assert.equal(portalSrc.includes('<select'), false);
    assert.match(hubSrc, /data-testid="hub-duplicates-btn"/);
    assert.match(hubSrc, /data-testid="hub-request-survey-btn"/);
});

test('Argoz Excel exact fidelity: null requested_at ("Sin fecha"), verbatim titles, exact color statuses & 6 embedded PNGs', () => {
    const nowMs = new Date('2026-12-04T22:00:00Z').getTime();

    // 1. Undated historical Excel rows (requested_at: null) must NOT be flagged as "NUEVA" even if created_at is today
    assert.equal(
        mod.isNewClientRequest(
            {
                status: 'queued',
                assigned_to: null,
                due_date: null,
                requested_at: null,
                created_at: '2026-12-04T21:00:00Z',
            },
            nowMs
        ),
        false
    );
    // Dated request from today IS still flagged as "NUEVA"
    assert.equal(
        mod.isNewClientRequest(
            {
                status: 'queued',
                assigned_to: null,
                due_date: null,
                requested_at: '2026-12-04T18:00:00Z',
                created_at: '2026-12-04T18:00:00Z',
            },
            nowMs
        ),
        true
    );

    // 2. Verbatim Excel titles with distinct numeric project codes (539/540/541 vs 1294/1295 vs 5253/5256) never false-positive
    const verbatimSample = [
        {
            id: 'v1',
            portal_account_id: 'argoz',
            request_code: 'SOL-001',
            title: 'EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 539, 540 Y 541',
            module_name: 'Reportes / Hacienda',
            status: 'ready_for_approval',
            client_priority_rank: 0,
            created_at: '2026-11-28T16:00:00Z',
        },
        {
            id: 'v2',
            portal_account_id: 'argoz',
            request_code: 'SOL-002',
            title: 'EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 1294 Y 1295',
            module_name: 'Reportes / Hacienda',
            status: 'ready_for_approval',
            client_priority_rank: 0,
            created_at: '2026-11-28T16:01:00Z',
        },
        {
            id: 'v6',
            portal_account_id: 'argoz',
            request_code: 'SOL-006',
            title: 'EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 5253 Y 5256',
            module_name: 'Reportes / Hacienda',
            status: 'ready_for_approval',
            client_priority_rank: 0,
            created_at: '2026-11-28T16:05:00Z',
        },
        {
            id: 'v5',
            portal_account_id: 'argoz',
            request_code: 'SOL-005',
            title: 'REPORTES DE FACTURACION DE VENTAS CONSUMIDOR FINAL, CONTRIBUYENTES Y CASILLA #108',
            module_name: 'Reportes / Hacienda',
            status: 'ready_for_approval',
            client_priority_rank: 0,
            created_at: '2026-11-28T16:04:00Z',
        },
        {
            id: 'v31',
            portal_account_id: 'argoz',
            request_code: 'SOL-031',
            title: 'SOLICITO NOS HABILITEN REPORTES PARA GENERAR LOS ARCHIVOS PARA LAS DECLARACIONES EN LA PARTE DE LAS VENTAS : VENTAS A CONSUMIDOR FINAL (INCLUIR VENTAS A CUENTA DE TERCEROS NO CONTRIBUYENTES), CONTRIBUYENTES, CASILLA 66, 108, CASILLA 163',
            module_name: 'Reportes / Hacienda',
            status: 'queued',
            client_priority_rank: 21,
            created_at: '2026-11-28T16:30:00Z',
        },
    ];
    const pairs = mod.detectSimilarRequestPairs(verbatimSample);
    assert.equal(
        pairs.some((p) => ['SOL-001:SOL-002', 'SOL-001:SOL-006', 'SOL-002:SOL-006'].includes([p.primary.request_code, p.secondary.request_code].sort().join(':'))),
        false,
        'Verbatim Excel sibling project-code rows must not false-positive'
    );
    assert.equal(
        pairs.some((p) => [p.primary.request_code, p.secondary.request_code].sort().join(':') === 'SOL-005:SOL-031'),
        true,
        'Verbatim Excel SOL-005 <-> SOL-031 overlap must still be detected'
    );

    // 3. Static checks for Sin fecha UI, 420-char title cap & migration completeness
    const portalSrc = fs.readFileSync(path.resolve('src/pages/portal/ClientRequestsPortal.tsx'), 'utf8');
    const hubSrc = fs.readFileSync(path.resolve('src/pages/support/ClientRequestsHub.tsx'), 'utf8');
    const fnSrc = fs.readFileSync(path.resolve('supabase/functions/client-requests-portal/index.ts'), 'utf8');
    const fidelitySql = fs.readFileSync(
        path.resolve('supabase/migrations/20261205040000_argoz_excel_exact_titles_dates_status_images.sql'),
        'utf8'
    );

    assert.match(portalSrc, /Sin fecha/);
    assert.match(hubSrc, /Sin fecha/);
    assert.match(hubSrc, /r\.description \|\| ''/);
    assert.match(fnSrc, /\.slice\(0, 420\)/);
    assert.match(fidelitySql, /ALTER COLUMN requested_at DROP NOT NULL/);
    assert.match(fidelitySql, /sol-010-estado-cuenta-saldos\.png/);
    assert.match(fidelitySql, /sol-021-codigos-inventario\.png/);
    assert.match(fidelitySql, /sol-021-reporte-personalizado-recibos\.png/);
    assert.match(fidelitySql, /sol-023-codigo-duplicado-dte-pdf\.png/);
    assert.match(fidelitySql, /sol-024-liquidaciones-historial\.png/);
    assert.match(fidelitySql, /sol-032-archivo-verificacion-liquidaciones\.png/);

    // 4. Lean UI layout guards (Hub consolidated 2-row header + Portal wide 1440px layout for ~12 visible rows)
    assert.match(hubSrc, /data-testid="hub-lean-command-bar"/);
    assert.match(hubSrc, /data-testid="hub-filters-popover-btn"/);
    assert.match(hubSrc, /z-\[90\]/);
    assert.equal(hubSrc.includes('Todas las empresas ('), false, 'Duplicate company dropdown must stay removed in Lean Hub');
    assert.match(portalSrc, /max-w-\[1440px\]/);

    // 5. Clean Minimalist Light UI guards: mutually-exclusive counts, serene non-AI semantic palette, aligned rails & Hub inline triage
    assert.equal(mod.CLIENT_REQUEST_STATUS_META.ready_for_approval.dotCls, 'bg-teal-500');
    assert.equal(mod.CLIENT_REQUEST_STATUS_META.in_progress.dotCls, 'bg-blue-500');
    assert.equal(mod.CLIENT_REQUEST_STATUS_META.completed.dotCls, 'bg-emerald-500');
    assert.equal(mod.CLIENT_REQUEST_TYPE_META.feature.dotCls, 'bg-sky-500');
    assert.equal(/violet|bg-gradient-/.test(hubSrc), false, 'Admin Hub must stay clean minimalist light (zero violet or AI gradients)');
    assert.equal(/violet|bg-gradient-/.test(portalSrc), false, 'Client Portal must stay clean minimalist light (zero violet or AI gradients)');
    assert.match(portalSrc, /const PORTAL_GRID_COLS =/);
    assert.match(portalSrc, /data-testid="portal-attention-section"/);
    assert.match(portalSrc, /data-testid="portal-inwork-section"/);
    assert.match(portalSrc, /data-testid="portal-toggle-attention-collapse"/);
    assert.match(portalSrc, /Apoyar\$\{/);
    assert.match(hubSrc, /hub-inline-assignee-/);
    assert.match(hubSrc, /hub-inline-status-/);
    assert.match(hubSrc, /data-testid="hub-include-completed-toggle"/);
    assert.match(hubSrc, /handleQuickInlineUpdate/);

    // 6. Live faceted counts next to every Module & Type option (both Portal & Hub) + portal click-through guard
    const customSelectSrc = fs.readFileSync(path.resolve('src/components/ui/CustomSelect.tsx'), 'utf8');
    assert.match(customSelectSrc, /badge\?:\s*string \| number/);
    assert.match(customSelectSrc, /data-custom-select-portal="true"/);
    assert.match(portalSrc, /portalModuleCounts/);
    assert.match(portalSrc, /portalTypeCounts/);
    assert.match(hubSrc, /hubModuleCounts/);
    assert.match(hubSrc, /hubTypeCounts/);
    assert.match(hubSrc, /data-custom-select-portal="true"/);

    // 7. Non-destructive display title formatter (softens ALL-CAPS without losing a single word/code/acronym)
    assert.equal(
        mod.formatDisplayTitle('EN LA EMISION DE LOS DTE, EN LA VISUALIZACION DE LOS PDF OBSERVAMOS QUE ESTA COLOCANDO EL CODIGO'),
        'En la emision de los DTE, en la visualizacion de los PDF observamos que esta colocando el codigo'
    );
    assert.equal(
        mod.formatDisplayTitle('REPORTE DE SUJETOS EXCLUIDOS (ANEXO 5)'),
        'Reporte de sujetos excluidos (Anexo 5)'
    );
    assert.equal(
        mod.formatDisplayTitle('EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 539, 540 Y 541'),
        'En el reporte de ventas personalizados muestra ventas con codigo de proyecto 539, 540 y 541'
    );
    // Mixed-case user titles remain 100% untouched
    assert.equal(
        mod.formatDisplayTitle('Descarga Masiva de PDF y JSON por Proyecto'),
        'Descarga Masiva de PDF y JSON por Proyecto'
    );
    assert.match(portalSrc, /formatDisplayTitle\(/);
    assert.match(hubSrc, /formatDisplayTitle\(/);
});
