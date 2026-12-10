import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

let server: Server;
let baseUrl: string;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.SUPABASE_URL = '';
  process.env.SUPABASE_SECRET_KEY = '';
  process.env.GEMINI_API_KEY = '';
  const { default: app } = await import('../index.js');
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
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

describe('ReclaimAI REST API & RBAC', () => {
  it('GET /api/health returns ok status, modes, and security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const body = (await res.json()) as { status: string; aiMode: string; dbMode: string };
    assert.equal(body.status, 'ok');
    assert.ok(['mock', 'gemini'].includes(body.aiMode));
    assert.ok(['sqlite', 'supabase'].includes(body.dbMode));
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard`);
    assert.equal(res.status, 401);
  });

  it('enforces RBAC: standard user cannot access /api/admin/overview', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = (await loginRes.json()) as { token: string };

    const adminRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(adminRes.status, 403);
  });

  it('redacts private_details on public browsing for non-owners', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };

    const itemsRes = await fetch(`${baseUrl}/api/items`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(itemsRes.status, 200);
    const { items } = (await itemsRes.json()) as { items: Array<Record<string, unknown>> };
    const alexItem = items.find((i) => i.user_id === 'usr-alex');
    assert.ok(alexItem, 'Expected seeded item from Alex');
    assert.equal(alexItem.private_details, undefined, 'Private details must not leak to other users');
    assert.equal(alexItem.private_details_redacted, true);
  });

  it('returns ranked 94% match in /api/matches', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };

    const matchRes = await fetch(`${baseUrl}/api/matches`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(matchRes.status, 200);
    const { matches } = (await matchRes.json()) as { matches: Array<{ overall_confidence: number; lost_title: string }> };
    assert.ok(matches.length > 0);
    const samsungMatch = matches.find((m) => /Samsung/i.test(m.lost_title));
    assert.ok(samsungMatch, 'Expected seeded Samsung smartphone match');
    assert.equal(samsungMatch.overall_confidence, 94);
  });
});
