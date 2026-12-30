import test from 'node:test';
import assert from 'node:assert/strict';

test('production upload preflight permits only configured origins', async () => {
  process.env.NODE_ENV = 'production';
  process.env.GROQ_API_KEY = 'test-only';
  process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-characters';
  process.env.CLIENT_URL = 'https://www.debategpt.in/';
  const { default: app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    for (const [origin, allowed] of [
      ['https://www.debategpt.in', true],
      ['https://debate-gpt-six.vercel.app', true],
      ['https://www.debategpt.in.example.org', false],
      ['http://localhost:5173', false],
    ]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/knowledge/ingest`, {
        method: 'OPTIONS',
        headers: { origin, 'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type' },
      });
      assert.equal(response.status, 204);
      assert.equal(response.headers.get('access-control-allow-origin'), allowed ? origin : null);
    }
  } finally {
    server.close();
  }
});
