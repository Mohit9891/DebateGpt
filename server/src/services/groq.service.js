import Groq from 'groq-sdk';
import { env } from '../config/env.js';

const groq = new Groq({ apiKey: env.GROQ_API_KEY });

async function tryModel(client, model, { system, messages, signal, onDelta, json }) {
  const reasoning = model.startsWith('openai/gpt-oss-');
  const response = await client.chat.completions.create({
    model,
    stream: Boolean(onDelta),
    messages: [{ role: 'system', content: system }, ...messages],
    // GPT-OSS spends part of the completion budget before producing visible text.
    max_completion_tokens: json ? 3000 : reasoning ? 1536 : 350,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    ...(reasoning ? { reasoning_effort: 'low' } : {}),
    temperature: json ? 0.2 : 0.7,
  }, { timeout: 25000, signal, maxRetries: 1 });

  let reply = '';
  let finish;
  if (onDelta) {
    for await (const part of response) {
      const choice = part.choices[0];
      finish = choice?.finish_reason || finish;
      const delta = choice?.delta?.content;
      if (delta) {
        reply += delta;
        if (reply.trim()) onDelta(delta);
      }
    }
  } else {
    finish = response.choices[0]?.finish_reason;
    reply = response.choices[0]?.message?.content || '';
  }
  signal?.throwIfAborted();
  if (finish === 'length' || !reply.trim()) {
    throw Object.assign(new Error('Incomplete AI reply'), { code: 'incomplete_reply' });
  }
  return reply.trim();
}

export function makeChatComplete(client, primary, fallback) {
  return async function complete({ system, messages, signal, onDelta, json }) {
    let delivered = false;
    const emit = onDelta && (delta => { delivered = true; onDelta(delta); });
    for (const model of new Set([primary, fallback].filter(Boolean))) {
      signal?.throwIfAborted();
      try {
        return await tryModel(client, model, { system, messages, signal, json, onDelta: emit });
      } catch (error) {
        signal?.throwIfAborted();
        const code = error.error?.error?.code || error.code;
        const retryable = error.status === 404 || error.status >= 500 ||
          ['model_decommissioned', 'model_not_found', 'incomplete_reply'].includes(code);
        // Never splice another model's answer into an already visible stream.
        if (!delivered && retryable && model === primary && fallback && fallback !== primary) continue;
        if (error.status === 429) throw Object.assign(new Error('AI rate limit'), { status: 429 });
        // Upstream authorization errors must not expire the user's login.
        throw Object.assign(new Error('AI completion failed (' + (error.status || error.name) + ')'), {
          status: 502, code: error.code === 'incomplete_reply' ? 'incomplete_reply' : 'provider_error',
        });
      }
    }
    throw Object.assign(new Error('No AI model configured'), { status: 502 });
  };
}

export const chatComplete = makeChatComplete(groq, env.GROQ_MODEL, env.GROQ_FALLBACK_MODEL);
