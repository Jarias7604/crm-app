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
