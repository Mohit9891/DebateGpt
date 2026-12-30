import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAvatarService } from '../src/services/avatar.service.js';

const session = { id: 'session_test', session_url: 'wss://livekit.d-id.com', session_token: 'ephemeral-token', interrupt_enabled: true };
test('avatar disabled configuration never contacts the paid provider', async () => {
  let called = false;
  const service = makeAvatarService({ fetcher: async () => { called = true; } });
  await assert.rejects(service.createSession('scientist'), e => e.status === 503);
  assert.equal(called, false);
});
test('avatar session uses server persona mapping and returns only session fields', async () => {
  let request;
  const service = makeAvatarService({ apiKey: 'Basic server-secret', defaultAgent: 'agt_default', agents: { scientist: 'agt_science' },
    fetcher: async (url, options) => { request = { url, ...options }; return Response.json({ ...session, internal: 'private', echo_token: 'never-forward' }); } });
  assert.deepEqual(await service.createSession('scientist'), session);
  assert.equal(request.url, 'https://api.d-id.com/v2/agents/agt_science/sessions');
  assert.equal(request.headers.Authorization, 'Basic server-secret');
  assert.deepEqual(JSON.parse(request.body), { session_type: 'interactive', chat_persist: false });
  await service.createSession('custom-user-persona');
  assert.match(request.url, /agt_default\/sessions$/);
});
test('unmapped client persona cannot select an arbitrary provider agent', async () => {
  const service = makeAvatarService({ apiKey: 'secret', agents: { lawyer: 'agt_law' }, fetcher: () => assert.fail('must not call') });
  await assert.rejects(service.createSession('agt_attacker'), e => e.status === 503);
  await assert.rejects(service.createSession('__proto__'), e => e.status === 503);
});
test('provider errors are sanitized and invalid session URLs are rejected', async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const service = makeAvatarService({ apiKey: 'secret', defaultAgent: 'agt_default',
      fetcher: async () => Response.json({ description: 'sensitive-provider-debug' }, { status }) });
    await assert.rejects(service.createSession('scientist'), e => !e.message.includes('sensitive-provider-debug') && e.status === (status === 429 ? 429 : 502));
  }
  const service = makeAvatarService({ apiKey: 'secret', defaultAgent: 'agt_default', fetcher: async () => Response.json({ ...session, session_url: 'http://unsafe.invalid' }) });
  await assert.rejects(service.createSession('scientist'), e => e.status === 502);
});
test('provider network failure produces a retryable sanitized timeout', async () => {
  const service = makeAvatarService({ apiKey: 'secret', defaultAgent: 'agt_default', fetcher: async () => { throw new Error('internal-secret'); } });
  await assert.rejects(service.createSession('doctor'), e => e.status === 504 && !e.message.includes('internal-secret'));
});

test('avatar session route denies unauthenticated requests before provider work', async () => {
  process.env.GROQ_API_KEY = 'test-key-not-used';
  process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-characters';
  const { default: app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/avatar/sessions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ personaId: 'scientist' }),
    });
    assert.equal(response.status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
