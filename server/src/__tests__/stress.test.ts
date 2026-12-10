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

describe('Stress, Concurrency & Edge-Case Resilience', () => {
  it('handles 45 concurrent authenticated API requests without errors', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };
    const headers = { Authorization: `Bearer ${token}` };

    const requests: Array<Promise<Response>> = [];
    for (let i = 0; i < 15; i++) {
      requests.push(fetch(`${baseUrl}/api/items`, { headers }));
      requests.push(fetch(`${baseUrl}/api/dashboard`, { headers }));
      requests.push(fetch(`${baseUrl}/api/matches`, { headers }));
    }

    const start = Date.now();
    const responses = await Promise.all(requests);
    const elapsed = Date.now() - start;

    assert.equal(responses.length, 45);
    for (const r of responses) {
      assert.equal(r.status, 200);
    }
    assert.ok(elapsed < 5000, `Expected 45 concurrent requests < 5s, took ${elapsed}ms`);
  });

  it('rejects malformed inputs gracefully (400/401, never 500)', async () => {
    const badEmail = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', email: 'not-an-email', password: 'Password123' }),
    });
    assert.equal(badEmail.status, 400);

    const badToken = await fetch(`${baseUrl}/api/items`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badToken.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };

    // Invalid date should return 400, not 500
    const badDateForm = new FormData();
    badDateForm.append('type', 'lost');
    badDateForm.append('title', 'Test Item');
    badDateForm.append('category', 'Other');
    badDateForm.append('description', 'Testing bad date');
    badDateForm.append('location_name', 'Library');
    badDateForm.append('occurred_at', 'not-a-valid-date');

    const badDateRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: badDateForm,
    });
    assert.equal(badDateRes.status, 400);

    // SQL-injection-like search query should be safely parameterized
    const sqliRes = await fetch(`${baseUrl}/api/items?q=${encodeURIComponent("' OR 1=1 --")}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(sqliRes.status, 200);
    const sqliBody = (await sqliRes.json()) as { items: unknown[] };
    assert.equal(sqliBody.items.length, 0);
  });

  it('completes full end-to-end Lost -> Found -> Match -> Verify -> Recover workflow', async () => {
    const mayaLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'maya.chen@university.edu', password: 'Demo@1234' }),
    });
    const { token: mayaToken } = (await mayaLogin.json()) as { token: string };

    const alexLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex.rivera@university.edu', password: 'Demo@1234' }),
    });
    const { token: alexToken } = (await alexLogin.json()) as { token: string };

    // 1. Maya reports lost silver mechanical keyboard
    const lostForm = new FormData();
    lostForm.append('type', 'lost');
    lostForm.append('title', 'Silver Keychron Mechanical Keyboard');
    lostForm.append('category', 'Electronics');
    lostForm.append('description', 'Compact 75% silver Keychron mechanical keyboard left in Engineering Lab');
    lostForm.append('private_details', 'Custom orange escape keycap and serial KC9912');
    lostForm.append('location_name', 'Engineering Quad');
    lostForm.append('latitude', '37.8741');
    lostForm.append('longitude', '-122.2588');

    const lostRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mayaToken}` },
      body: lostForm,
    });
    assert.equal(lostRes.status, 201);
    const lostBody = (await lostRes.json()) as { item: { id: string } };

    // 2. Alex reports found silver keyboard nearby
    const foundForm = new FormData();
    foundForm.append('type', 'found');
    foundForm.append('title', 'Silver Keychron Keyboard');
    foundForm.append('category', 'Electronics');
    foundForm.append('description', 'Found compact silver Keychron mechanical keyboard at Engineering Lab');
    foundForm.append('private_details', 'Orange escape keycap, serial KC9912');
    foundForm.append('storage_location', 'Engineering Front Desk');
    foundForm.append('location_name', 'Engineering Quad');
    foundForm.append('latitude', '37.8742');
    foundForm.append('longitude', '-122.2587');

    const foundRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alexToken}` },
      body: foundForm,
    });
    assert.equal(foundRes.status, 201);
    const foundBody = (await foundRes.json()) as {
      item: { id: string };
      matchesFound: number;
      matches: Array<{ id: string; overall_confidence: number }>;
    };
    assert.ok(foundBody.matchesFound >= 1, 'Matching Agent should identify the Keychron match');
    const match = foundBody.matches[0];
    assert.ok(match.overall_confidence >= 60);

    // 3. Initiate verification
    const initVerRes = await fetch(`${baseUrl}/api/verifications/initiate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mayaToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: match.id }),
    });
    assert.equal(initVerRes.status, 201);
    const { verification } = (await initVerRes.json()) as { verification: { id: string } };

    // 4. Submit accurate answers -> should pass and trigger Recovery Coordination Agent
    const submitVerRes = await fetch(`${baseUrl}/api/verifications/${verification.id}/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mayaToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: {
          q1: 'Custom orange escape keycap and serial KC9912',
          q2: 'Engineering Quad lab',
          q3: 'Silver Keychron mechanical keyboard',
        },
      }),
    });
    assert.equal(submitVerRes.status, 200);
    const submitBody = (await submitVerRes.json()) as { status: string; recoveryId: string | null };
    assert.equal(submitBody.status, 'passed');
    assert.ok(submitBody.recoveryId);

    // 5. Confirm handover
    const handoverRes = await fetch(`${baseUrl}/api/verifications/recoveries/${submitBody.recoveryId}/confirm-handover`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alexToken}` },
    });
    assert.equal(handoverRes.status, 200);

    // Clean up test items
    await fetch(`${baseUrl}/api/items/${lostBody.item.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${mayaToken}` } });
    await fetch(`${baseUrl}/api/items/${foundBody.item.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${alexToken}` } });
  });
});
