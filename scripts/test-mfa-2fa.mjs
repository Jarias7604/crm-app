import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-mfa-2fa-tests-'));

let policyMod;
let backendMod;

test.before(async () => {
  const policyOut = path.join(tmpDir, 'mfaPolicy.mjs');
  const backendOut = path.join(tmpDir, 'mfaHelpers.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('src/utils/mfaPolicy.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: policyOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/mfa-management/helpers.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: backendOut,
    }),
  ]);
  policyMod = await import(pathToFileURL(policyOut).href);
  backendMod = await import(pathToFileURL(backendOut).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── 1. FRONTEND MFA POLICY ENGINE & ZERO-REGRESSION MATRIX ─────────────────

test('Zero-regression default: mfaAddonEnabled=false & policy=off allows all roles without friction', () => {
  for (const role of ['collaborator', 'company_admin', 'super_admin']) {
    const decision = policyMod.evaluateMfaGate({
      currentLevel: 'aal1',
      nextLevel: 'aal1',
      hasVerifiedFactor: false,
      mfaAddonEnabled: false,
      companyPolicy: 'off',
      userRole: role,
      isPlatformOwner: role === 'super_admin',
      isSimulating: false,
    });
    assert.equal(decision.action, 'allow');
    assert.equal(decision.mustVerifyMfa, false);
    assert.equal(decision.mustEnrollMfa, false);
  }
});

test('Optional policy allows non-enrolled users to enter and allows self-enrollment & self-disable', () => {
  const decision = policyMod.evaluateMfaGate({
    currentLevel: 'aal1',
    nextLevel: 'aal1',
    hasVerifiedFactor: false,
    mfaAddonEnabled: true,
    companyPolicy: 'optional',
    userRole: 'collaborator',
  });
  assert.equal(decision.action, 'allow');
  assert.equal(decision.mustEnrollMfa, false);

  const canEnroll = policyMod.canUserEnrollMfa({
    mfaAddonEnabled: true,
    companyPolicy: 'optional',
    userRole: 'collaborator',
  });
  assert.equal(canEnroll.allowed, true);

  const canDisable = policyMod.canUserDisableOwnMfa({
    mfaAddonEnabled: true,
    companyPolicy: 'optional',
    userRole: 'collaborator',
  });
  assert.equal(canDisable.allowed, true);
});

test('required_admins forces enrollment ONLY for company_admin, not collaborator', () => {
  const adminDecision = policyMod.evaluateMfaGate({
    currentLevel: 'aal1',
    nextLevel: 'aal1',
    hasVerifiedFactor: false,
    mfaAddonEnabled: true,
    companyPolicy: 'required_admins',
    userRole: 'company_admin',
  });
  assert.equal(adminDecision.action, 'enroll_required');
  assert.equal(adminDecision.mustEnrollMfa, true);
  assert.equal(adminDecision.isRequiredByPolicy, true);

  const collabDecision = policyMod.evaluateMfaGate({
    currentLevel: 'aal1',
    nextLevel: 'aal1',
    hasVerifiedFactor: false,
    mfaAddonEnabled: true,
    companyPolicy: 'required_admins',
    userRole: 'collaborator',
  });
  assert.equal(collabDecision.action, 'allow');
  assert.equal(collabDecision.mustEnrollMfa, false);

  assert.equal(
    policyMod.canUserDisableOwnMfa({
      mfaAddonEnabled: true,
      companyPolicy: 'required_admins',
      userRole: 'company_admin',
    }).allowed,
    false,
  );
  assert.equal(
    policyMod.canUserDisableOwnMfa({
      mfaAddonEnabled: true,
      companyPolicy: 'required_admins',
      userRole: 'collaborator',
    }).allowed,
    true,
  );
});

test('required_all forces enrollment for both collaborator and company_admin and blocks self-disable', () => {
  for (const role of ['collaborator', 'company_admin']) {
    const decision = policyMod.evaluateMfaGate({
      currentLevel: 'aal1',
      nextLevel: 'aal1',
      hasVerifiedFactor: false,
      mfaAddonEnabled: true,
      companyPolicy: 'required_all',
      userRole: role,
    });
    assert.equal(decision.action, 'enroll_required');
    assert.equal(decision.mustEnrollMfa, true);
    assert.equal(
      policyMod.canUserDisableOwnMfa({
        mfaAddonEnabled: true,
        companyPolicy: 'required_all',
        userRole: role,
      }).allowed,
      false,
    );
  }
});

test('Anti-bypass: ANY user with a verified TOTP factor at AAL1 MUST complete 6-digit challenge (even super_admin)', () => {
  for (const role of ['collaborator', 'company_admin', 'super_admin']) {
    const decision = policyMod.evaluateMfaGate({
      currentLevel: 'aal1',
      nextLevel: 'aal2',
      hasVerifiedFactor: true,
      mfaAddonEnabled: false, // Even if company later turned addon off, enrolled personal 2FA is never bypassed
      companyPolicy: 'off',
      userRole: role,
      isPlatformOwner: role === 'super_admin',
      isSimulating: role === 'super_admin',
    });
    assert.equal(decision.action, 'verify_challenge');
    assert.equal(decision.mustVerifyMfa, true);
    assert.equal(decision.mustEnrollMfa, false);
  }
});

test('Verified AAL2 session passes gate cleanly under every policy', () => {
  for (const policy of ['off', 'optional', 'required_admins', 'required_all']) {
    const decision = policyMod.evaluateMfaGate({
      currentLevel: 'aal2',
      nextLevel: 'aal2',
      hasVerifiedFactor: true,
      mfaAddonEnabled: true,
      companyPolicy: policy,
      userRole: 'company_admin',
    });
    assert.equal(decision.action, 'allow');
    assert.equal(decision.mustVerifyMfa, false);
    assert.equal(decision.mustEnrollMfa, false);
  }
});

test('Anti-lockout: Platform Owner simulating a client tenant with required_all is never locked out', () => {
  const decision = policyMod.evaluateMfaGate({
    currentLevel: 'aal1',
    nextLevel: 'aal1',
    hasVerifiedFactor: false,
    mfaAddonEnabled: true,
    companyPolicy: 'required_all',
    userRole: 'company_admin',
    isPlatformOwner: true,
    isSimulating: true,
  });
  assert.equal(decision.action, 'allow');
  assert.equal(decision.mustEnrollMfa, false);
});

test('Commercial SaaS Add-on gating: blocks self-enrollment when addon is disabled for tenant users', () => {
  const collabBlocked = policyMod.canUserEnrollMfa({
    mfaAddonEnabled: false,
    companyPolicy: 'optional',
    userRole: 'collaborator',
  });
  assert.equal(collabBlocked.allowed, false);
  assert.match(collabBlocked.reason, /Add-on/i);

  const policyOffBlocked = policyMod.canUserEnrollMfa({
    mfaAddonEnabled: true,
    companyPolicy: 'off',
    userRole: 'collaborator',
  });
  assert.equal(policyOffBlocked.allowed, false);

  const ownerAllowed = policyMod.canUserEnrollMfa({
    mfaAddonEnabled: false,
    companyPolicy: 'off',
    userRole: 'super_admin',
    isPlatformOwner: true,
  });
  assert.equal(ownerAllowed.allowed, true);
});

test('TOTP input normalization, manual Base32 formatting (Sophos/MS Auth), and error translations', () => {
  assert.equal(policyMod.normalizeTotpCodeInput(' 12a3-456789 '), '123456');
  assert.equal(policyMod.isValidTotpCode('123456'), true);
  assert.equal(policyMod.isValidTotpCode('12345'), false);
  assert.equal(policyMod.formatManualSecret('jbswy3dpehpk3pxp'), 'JBSW Y3DP EHPK 3PXP');

  const invalidErr = policyMod.translateMfaError('Invalid TOTP code provided');
  assert.match(invalidErr, /hora de tu celular/i);

  const rateErr = policyMod.translateMfaError('429 Too many requests');
  assert.match(rateErr, /Demasiados intentos/i);

  assert.equal(policyMod.sanitizeMfaPolicy('required_all'), 'required_all');
  assert.equal(policyMod.sanitizeMfaPolicy('invalid_value'), 'off');
});

// ─── 2. BACKEND CRYPTO, RECOVERY CODES, RATE-LIMIT & RBAC ISOLATION ─────────

test('Recovery codes: generates 8 unique XXXX-XXXX codes with zero ambiguous chars (0/O/1/I/L)', () => {
  const allGenerated = [];
  for (let i = 0; i < 25; i++) {
    const batch = backendMod.generateRecoveryCodes();
    assert.equal(batch.length, 8);
    assert.equal(new Set(batch).size, 8);
    for (const c of batch) {
      assert.match(c, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      assert.equal(/[0O1IL]/.test(c), false, `Ambiguous character found in recovery code: ${c}`);
      allGenerated.push(c);
    }
  }
  assert.ok(new Set(allGenerated).size >= 195, 'High entropy expected across 200 generated codes');
});

test('Recovery code salted SHA-256 hashing & constant-time verification', async () => {
  const code = 'ABCD-2345';
  const salt1 = backendMod.generateSaltHex(16);
  const salt2 = backendMod.generateSaltHex(16);
  assert.equal(salt1.length, 32);
  assert.notEqual(salt1, salt2);

  const hash1 = await backendMod.hashRecoveryCode(code, salt1);
  const hashLowerSpaced = await backendMod.hashRecoveryCode(' abcd 2345 ', salt1);
  const hashDiffSalt = await backendMod.hashRecoveryCode(code, salt2);
  const hashWrongCode = await backendMod.hashRecoveryCode('ABCD-2346', salt1);

  assert.equal(hash1.length, 64);
  assert.equal(backendMod.constantTimeEqual(hash1, hashLowerSpaced), true);
  assert.equal(backendMod.constantTimeEqual(hash1, hashDiffSalt), false);
  assert.equal(backendMod.constantTimeEqual(hash1, hashWrongCode), false);
  assert.equal(backendMod.constantTimeEqual('', ''), false);
});

test('Anti-bruteforce rate limit on recovery codes: max 5 failed attempts in 15 min window', () => {
  assert.deepEqual(backendMod.evaluateRecoveryRateLimit(0), {
    allowed: true,
    remainingAttempts: 5,
    retryAfterMinutes: 0,
  });
  assert.deepEqual(backendMod.evaluateRecoveryRateLimit(4), {
    allowed: true,
    remainingAttempts: 1,
    retryAfterMinutes: 0,
  });
  assert.deepEqual(backendMod.evaluateRecoveryRateLimit(5), {
    allowed: false,
    remainingAttempts: 0,
    retryAfterMinutes: 15,
  });
  assert.deepEqual(backendMod.evaluateRecoveryRateLimit(12), {
    allowed: false,
    remainingAttempts: 0,
    retryAfterMinutes: 15,
  });
});

test('Session inactivity timeout clamping (5 to 480 min, default 30)', () => {
  assert.equal(backendMod.sanitizeSessionTimeoutMinutes(undefined), 30);
  assert.equal(backendMod.sanitizeSessionTimeoutMinutes('abc'), 30);
  assert.equal(backendMod.sanitizeSessionTimeoutMinutes(1), 5);
  assert.equal(backendMod.sanitizeSessionTimeoutMinutes(9999), 480);
  assert.equal(backendMod.sanitizeSessionTimeoutMinutes(45), 45);
});

test('Commercial policy update RBAC: blocks non-admins and enforces mfa_addon_enabled', () => {
  // Collaborator denied
  assert.equal(
    backendMod.validateCompanyPolicyUpdate({
      callerRole: 'collaborator',
      addonEnabled: true,
      requestedPolicy: 'optional',
    }).ok,
    false,
  );

  // Company Admin denied if SaaS Add-on is OFF and requesting non-off policy
  const addonOffRes = backendMod.validateCompanyPolicyUpdate({
    callerRole: 'company_admin',
    addonEnabled: false,
    requestedPolicy: 'required_all',
  });
  assert.equal(addonOffRes.ok, false);
  assert.match(addonOffRes.error, /Add-on/i);

  // Company Admin allowed to set policy when Add-on is ON
  const addonOnRes = backendMod.validateCompanyPolicyUpdate({
    callerRole: 'company_admin',
    addonEnabled: true,
    requestedPolicy: 'required_all',
    requestedTimeoutMinutes: 60,
  });
  assert.equal(addonOnRes.ok, true);
  assert.equal(addonOnRes.policy, 'required_all');
  assert.equal(addonOnRes.sessionTimeoutMinutes, 60);

  // Invalid policy rejected
  assert.equal(
    backendMod.validateCompanyPolicyUpdate({
      callerRole: 'super_admin',
      addonEnabled: true,
      requestedPolicy: 'super_magic_mode',
    }).ok,
    false,
  );
});

test('Admin Reset 2FA RBAC & Fail-Closed Cross-Tenant IDOR Prevention', () => {
  // Collaborator cannot reset anyone
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'collaborator',
      callerCompanyId: 'comp-a',
      targetRole: 'collaborator',
      targetCompanyId: 'comp-a',
    }).allowed,
    false,
  );

  // Company Admin CAN reset collaborator in same company
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'collaborator',
      targetCompanyId: 'comp-a',
    }).allowed,
    true,
  );

  // Company Admin CAN reset collaborator in direct child workspace
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'collaborator',
      targetCompanyId: 'comp-a-child',
      targetParentCompanyId: 'comp-a',
    }).allowed,
    true,
  );

  // Company Admin CANNOT reset user in another company (IDOR blocked)
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'collaborator',
      targetCompanyId: 'comp-b',
      targetParentCompanyId: null,
    }).allowed,
    false,
  );

  // Company Admin CANNOT reset when company_id is missing (fail-closed)
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'collaborator',
      targetCompanyId: null,
    }).allowed,
    false,
  );

  // Company Admin CANNOT reset a super_admin or platform_owner
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'super_admin',
      targetCompanyId: 'comp-a',
    }).allowed,
    false,
  );
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'company_admin',
      callerCompanyId: 'comp-a',
      targetRole: 'company_admin',
      targetIsPlatformOwner: true,
      targetCompanyId: 'comp-a',
    }).allowed,
    false,
  );

  // Super Admin CAN reset across companies
  assert.equal(
    backendMod.canAdminResetTargetMfa({
      callerRole: 'super_admin',
      isPlatformOwner: true,
      callerCompanyId: 'comp-root',
      targetRole: 'company_admin',
      targetCompanyId: 'comp-other',
    }).allowed,
    true,
  );
});

test('JWT AAL claim extraction parses Bearer tokens safely', () => {
  const makeJwt = (payload) => {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${h}.${p}.sig`;
  };
  assert.equal(backendMod.extractJwtAal(`Bearer ${makeJwt({ sub: 'u1', aal: 'aal2' })}`), 'aal2');
  assert.equal(backendMod.extractJwtAal(makeJwt({ sub: 'u1', aal: 'aal1' })), 'aal1');
  assert.equal(backendMod.extractJwtAal(makeJwt({ sub: 'u1' })), null);
  assert.equal(backendMod.extractJwtAal('not-a-jwt'), null);
});

// ─── 3. RFC 6238 TOTP STANDARD COMPATIBILITY (MICROSOFT AUTH & SOPHOS) ──────

test('RFC 6238 TOTP test vector compatibility (Microsoft Authenticator & Sophos Intercept X standard)', () => {
  // Base32 decode + RFC 6238 HMAC-SHA1 6-digit code computation
  const base32ToBuf = (b32) => {
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    for (const ch of b32.replace(/=+$/g, '').toUpperCase()) {
      const idx = alpha.indexOf(ch);
      assert.ok(idx >= 0, `Invalid Base32 char ${ch}`);
      bits += idx.toString(2).padStart(5, '0');
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) {
      bytes.push(parseInt(bits.slice(i, i + 8), 2));
    }
    return Buffer.from(bytes);
  };

  const computeTotp = (secretBase32, unixSeconds) => {
    const counter = Math.floor(unixSeconds / 30);
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', base32ToBuf(secretBase32)).update(msg).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(bin % 1_000_000).padStart(6, '0');
  };

  // Standard RFC 6238 secret "12345678901234567890" in Base32 = GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
  // At t=59s, RFC 6238 specifies 6-digit TOTP = 287082
  const rfcCode = computeTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59);
  assert.equal(rfcCode, '287082');
  assert.equal(policyMod.isValidTotpCode(rfcCode), true);

  const uri = 'otpauth://totp/Arias%20CRM:cliente%40empresa.com?secret=JBSWY3DPEHPK3PXP&issuer=Arias%20CRM';
  const parsed = new URL(uri);
  assert.equal(parsed.protocol, 'otpauth:');
  assert.equal(parsed.searchParams.get('issuer'), 'Arias CRM');
  assert.equal(policyMod.formatManualSecret(parsed.searchParams.get('secret')), 'JBSW Y3DP EHPK 3PXP');
});

// ─── 4. UX & SECURITY STRUCTURAL CHECKS ─────────────────────────────────────

test('All user-facing 2FA screens include visual ? SecurityHelpTip guidance icons', () => {
  const files = [
    'src/components/auth/MfaChallengePanel.tsx',
    'src/components/auth/MfaSetupModal.tsx',
    'src/components/company/CompanyMfaSecurityPanel.tsx',
    'src/components/UserProfileModal.tsx',
    'src/pages/admin/Companies.tsx',
    'src/pages/admin/AuditLog.tsx',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('SecurityHelpTip'), `${rel} must include visual ? SecurityHelpTip guidance`);
  }
});
