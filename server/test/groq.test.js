import test from 'node:test';
import assert from 'node:assert/strict';
process.env.GROQ_API_KEY = 'test-only';
const { makeChatComplete } = await import('../src/services/groq.service.js');
const primary = 'openai/gpt-oss-120b';
const fallback = 'openai/gpt-oss-20b';
const create = fn => makeChatComplete({ chat: { completions: { create: fn } } }, primary, fallback);
const args = { system: 'test', messages: [] };

test('empty reasoning stream retries once with a clean fallback', async () => {
  const calls = [];
  const complete = create(async options => {
    calls.push(options.model);
    assert.equal(options.reasoning_effort, 'low');
    assert.ok(options.max_completion_tokens > 350);
    return [{ choices: [options.model === primary ? { finish_reason: 'length' } :
      { delta: { content: 'Complete' }, finish_reason: 'stop' }] }];
  });
  let output = '';
  assert.equal(await complete({ ...args, onDelta: text => { output += text; } }), 'Complete');
  assert.equal(output, 'Complete');
  assert.deepEqual(calls, [primary, fallback]);
});

test('truncated visible streams do not append another answer', async () => {
  let count = 0;
  const complete = create(async () => {
    count++;
    return [{ choices: [{ delta: { content: 'partial' }, finish_reason: 'length' }] }];
  });
  await assert.rejects(complete({ ...args, onDelta() {} }), { code: 'incomplete_reply' });
  assert.equal(count, 1);
});

test('rate limit and credential errors remain distinct from user authentication', async () => {
  for (const status of [401,429]) {
    const complete = create(async () => { throw Object.assign(new Error('private'), { status }); });
    await assert.rejects(complete(args), e => e.status === (status === 401 ? 502 : 429) && !e.message.includes('private'));
  }
});
