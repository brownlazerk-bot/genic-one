import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app.ts';

let server: http.Server;
let baseUrl = '';

const FORGED_JWT =
  'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDAiLCJleHAiOjk5OTk5OTk5OTl9.invalidsig';

before(async () => {
  const app = createApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('API Authentication Guards & Regression Checks', () => {
  it('returns health flags and security headers without leaking secrets', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const json = (await res.json()) as Record<string, unknown>;
    assert.equal(json.ok, true);
    for (const key of [
      'supabaseConfigured',
      'adminConfigured',
      'geminiConfigured',
      'userProfilesReady',
      'memoryTablesReady',
      'assistantTablesReady',
      'productivityTablesReady',
      'financeTablesReady',
      'musicTablesReady',
      'browserTablesReady',
      'goalsTablesReady',
      'activityTablesReady',
      'pushTablesReady',
      'pushConfigured',
      'pwaManifestConfigured',
      'accountExportAvailable',
      'accountDeletionConfigured',
    ]) {
      assert.equal(typeof json[key], 'boolean', `Health flag ${key} should be boolean`);
    }

    const pubRes = await fetch(`${baseUrl}/api/public-config`);
    assert.equal(pubRes.status, 200);
    const pubJson = (await pubRes.json()) as Record<string, unknown>;
    assert.deepEqual(
      Object.keys(pubJson).sort(),
      ['configured', 'supabaseAnonKey', 'supabaseUrl'],
      'public-config must expose only public client keys'
    );
  });

  it('rejects unauthenticated and forged-JWT requests across Phases 1–10 routes', async () => {
    const routes: Array<[string, string]> = [
      ['GET', '/api/profile'],
      ['GET', '/api/memories'],
      ['GET', '/api/memory-preferences'],
      ['GET', '/api/assistant/conversations'],
      ['GET', '/api/tasks'],
      ['GET', '/api/calendar/events'],
      ['GET', '/api/reminders'],
      ['GET', '/api/notifications'],
      ['GET', '/api/finance/dashboard'],
      ['GET', '/api/music/overview'],
      ['GET', '/api/browser/overview'],
      ['GET', '/api/goals'],
      ['GET', '/api/activity'],
      ['GET', '/api/push/status'],
      ['POST', '/api/push/subscribe'],
      ['POST', '/api/push/test'],
      ['GET', '/api/account/summary'],
      ['POST', '/api/account/export'],
      ['POST', '/api/account/delete'],
    ];

    for (const [method, path] of routes) {
      const baseOpts: RequestInit = { method };
      if (method === 'POST') {
        baseOpts.headers = { 'Content-Type': 'application/json' };
        baseOpts.body = '{}';
      }

      const resNoAuth = await fetch(`${baseUrl}${path}`, baseOpts);
      assert.ok(
        resNoAuth.status === 401 || resNoAuth.status === 503,
        `${method} ${path} unauthenticated returned ${resNoAuth.status}`
      );

      const resForged = await fetch(`${baseUrl}${path}`, {
        ...baseOpts,
        headers: { ...(baseOpts.headers as Record<string, string>), Authorization: FORGED_JWT },
      });
      assert.ok(
        resForged.status === 401 || resForged.status === 503,
        `${method} ${path} forged JWT returned ${resForged.status}`
      );
    }
  });

  it('fails closed on Chrome extension routes and cron endpoint', async () => {
    const extRes = await fetch(`${baseUrl}/api/browser/extension/poll`);
    assert.equal(extRes.status, 401);

    const extBad = await fetch(`${baseUrl}/api/browser/extension/poll`, {
      headers: { Authorization: 'Bearer invalid_token_value' },
    });
    assert.ok(extBad.status === 401 || extBad.status === 503);

    const cronRes = await fetch(`${baseUrl}/api/cron/reminders`);
    assert.ok(cronRes.status === 401 || cronRes.status === 503);
  });

  it('returns structured JSON errors for unknown API routes and invalid JSON bodies', async () => {
    const notFound = await fetch(`${baseUrl}/api/nonexistent-phase10-route`);
    assert.equal(notFound.status, 404);
    const nfJson = (await notFound.json()) as { error?: string };
    assert.ok(nfJson.error);

    const badJson = await fetch(`${baseUrl}/api/account/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJson.status, 400);
    const bjJson = (await badJson.json()) as { error?: string };
    assert.ok(bjJson.error);
  });
});
