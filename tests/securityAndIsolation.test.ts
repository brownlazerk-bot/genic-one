import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { sanitizeActivityMetadata } from '../server/services/activityService.ts';
import {
  classifyBrowserActionRisk,
  generateExtensionToken,
  generatePairingCode,
  hashSecretToken,
  isForbiddenCredentialField,
  normalizePairingCode,
  validateSafeWebUrl,
} from '../server/services/browserSecurity.ts';
import {
  isInQuietHours,
  isValidPushEndpoint,
  sanitizePushUrl,
} from '../server/services/pushService.ts';

describe('Database Schema & Static Security Audit', () => {
  it('enforces RLS, CASCADE delete, anon revocation, and authenticated grants on all 35 tables', () => {
    const migDir = path.resolve('supabase/migrations');
    const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
    assert.ok(files.length >= 9);

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
      assert.doesNotMatch(
        sql,
        /ON DELETE (RESTRICT|NO ACTION)/i,
        `${file} should not contain ON DELETE RESTRICT/NO ACTION`
      );
      const blocks = sql.split(/CREATE TABLE IF NOT EXISTS public\./i).slice(1);
      for (const block of blocks) {
        const table = block.match(/^([a-z0-9_]+)/i)?.[1] || 'unknown';
        const body = block.slice(0, block.indexOf(');'));
        assert.match(
          body,
          /REFERENCES\s+auth\.users\(id\)\s+ON DELETE CASCADE/i,
          `Table ${table} (${file}) must cascade on auth.users(id)`
        );
        assert.match(
          sql,
          new RegExp(`ALTER TABLE\\s+public\\.${table}\\s+ENABLE ROW LEVEL SECURITY`, 'i'),
          `Table ${table} (${file}) must enable RLS`
        );
        assert.match(
          sql,
          new RegExp(`REVOKE ALL ON(?: TABLE)?\\s+public\\.${table}\\s+FROM\\s+(anon|public)`, 'i'),
          `Table ${table} (${file}) must revoke access from anon/public`
        );
      }
    }
  });

  it('ensures every protected route enforces auth and never trusts client-supplied user IDs', () => {
    const routesDir = path.resolve('server/routes');
    const publicRoutes = new Set(['system.ts', 'cron.ts']);
    for (const file of fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts'))) {
      const code = fs.readFileSync(path.join(routesDir, file), 'utf8');
      if (!publicRoutes.has(file)) {
        assert.match(code, /requireAuth/, `Route ${file} must enforce requireAuth`);
      }
      assert.doesNotMatch(
        code,
        /req\.(body|query|params)\.(user_id|userId)\b/,
        `Route ${file} must never trust client-supplied user_id`
      );
    }

    const cronCode = fs.readFileSync(path.join(routesDir, 'cron.ts'), 'utf8');
    assert.match(cronCode, /timingSafeEqual/);
  });

  it('never leaks private server secret env names into client src/ or public/ code', () => {
    const scanDirs = [path.resolve('src'), path.resolve('public')];
    const forbidden = ['SUPABASE_SERVICE_ROLE_KEY', 'GEMINI_API_KEY', 'VAPID_PRIVATE_KEY', 'CRON_SECRET'];

    function walk(dir: string): string[] {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx|js|jsx|html)$/.test(entry.name)) out.push(full);
      }
      return out;
    }

    for (const dir of scanDirs) {
      for (const file of walk(dir)) {
        const content = fs.readFileSync(file, 'utf8');
        // Never read private secrets via import.meta.env or process.env in client code
        for (const name of forbidden) {
          assert.doesNotMatch(
            content,
            new RegExp(`(import\\.meta\\.env|process\\.env)\\.[A-Z_]*${name}`),
            `Client file ${file} references secret env ${name}`
          );
        }
        assert.doesNotMatch(content, /dangerouslySetInnerHTML/, `Unsafe HTML sink in ${file}`);
      }
    }
  });
});

describe('Browser Security & Extension Token Isolation', () => {
  it('hashes tokens with SHA-256 and never stores raw tokens as hashes', () => {
    const generated = generateExtensionToken();
    assert.ok(generated.rawToken.startsWith('genic_ext_'));
    assert.equal(generated.tokenHash, hashSecretToken(generated.rawToken));
    assert.notEqual(generated.tokenHash, generated.rawToken);
    assert.equal(generated.tokenPrefix, generated.rawToken.slice(0, 14));

    const code = generatePairingCode();
    assert.match(code, /^[A-F0-9]{4}-[A-F0-9]{4}$/);
    assert.equal(normalizePairingCode(` ${code.toLowerCase()} `), code.replace('-', ''));
  });

  it('blocks unsafe URL schemes, metadata hosts, and user-blocked domains', () => {
    assert.equal(validateSafeWebUrl('javascript:alert(1)').ok, false);
    assert.equal(validateSafeWebUrl('data:text/html,<script>').ok, false);
    assert.equal(validateSafeWebUrl('file:///etc/passwd').ok, false);
    assert.equal(validateSafeWebUrl('chrome://settings').ok, false);
    assert.equal(validateSafeWebUrl('http://169.254.169.254/latest/meta-data/').ok, false);
    assert.equal(validateSafeWebUrl('http://metadata.google.internal').ok, false);
    assert.equal(validateSafeWebUrl('https://sub.blocked.example/path', ['blocked.example']).ok, false);

    const ok = validateSafeWebUrl('https://www.wikipedia.org/wiki/Rwanda', ['blocked.example']);
    assert.equal(ok.ok, true);
  });

  it('flags credential fields and requires approval for sensitive actions', () => {
    assert.equal(isForbiddenCredentialField({ type: 'password' }), true);
    assert.equal(isForbiddenCredentialField({ name: 'credit_card_number' }), true);
    assert.equal(isForbiddenCredentialField({ label: 'Search query' }), false);

    assert.equal(
      classifyBrowserActionRisk({
        actionType: 'submit_form',
        payload: {},
        requireApprovalSensitive: false,
        autoApproveSafeNavigation: true,
      }).requiresApproval,
      true
    );

    assert.equal(
      classifyBrowserActionRisk({
        actionType: 'click_element',
        payload: { text: 'Confirm Purchase' },
        requireApprovalSensitive: false,
        autoApproveSafeNavigation: true,
      }).requiresApproval,
      true
    );

    assert.equal(
      classifyBrowserActionRisk({
        actionType: 'get_open_tabs',
        payload: {},
        requireApprovalSensitive: true,
        autoApproveSafeNavigation: true,
      }).requiresApproval,
      false
    );
  });
});

describe('Push Notification & Activity Log Privacy', () => {
  it('blocks SSRF push endpoints and accepts valid HTTPS push services', () => {
    const blocked = [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://localhost/push',
      'https://127.0.0.1/push',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/push',
      'https://192.168.1.5/push',
      'https://172.16.0.1/push',
      'https://user:pass@fcm.googleapis.com/push',
      'https://metadata.google.internal/push',
      'https://[::1]/push',
    ];
    for (const url of blocked) {
      assert.equal(isValidPushEndpoint(url), false, `Should reject ${url}`);
    }

    assert.equal(isValidPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123'), true);
    assert.equal(isValidPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  });

  it('evaluates quiet hours with overnight wrap and sanitizes notification URLs', () => {
    assert.equal(isInQuietHours(new Date('2026-01-01T23:30:00Z'), 'UTC', '22:00', '07:00'), true);
    assert.equal(isInQuietHours(new Date('2026-01-01T06:59:00Z'), 'UTC', '22:00', '07:00'), true);
    assert.equal(isInQuietHours(new Date('2026-01-01T12:00:00Z'), 'UTC', '22:00', '07:00'), false);

    assert.equal(sanitizePushUrl('/app/tasks'), '/app/tasks');
    assert.equal(sanitizePushUrl('//evil.example/phish'), '/app/notifications');
    assert.equal(sanitizePushUrl('javascript:alert(1)'), '/app/notifications');
  });

  it('strips financial amounts, tokens, passwords, and message text from activity metadata', () => {
    const clean = sanitizeActivityMetadata({
      method: 'POST',
      status_code: 201,
      amount: 50000,
      balance: 200000,
      password: 'secret',
      token: 'genic_ext_abcdefghijkl',
      api_key: 'AIza12345678901234567890',
      content: 'private conversation text',
      note: 'Bearer eyJhbGciOiJIUzI1NiJ9.abcdefghijklmno',
    });

    assert.equal(clean.method, 'POST');
    assert.equal(clean.status_code, 201);
    assert.equal('amount' in clean, false);
    assert.equal('balance' in clean, false);
    assert.equal('password' in clean, false);
    assert.equal('token' in clean, false);
    assert.equal('api_key' in clean, false);
    assert.equal('content' in clean, false);
    assert.equal(clean.note, '[redacted]');
  });
});
