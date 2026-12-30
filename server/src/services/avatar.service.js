import { z } from 'zod';

const sessionSchema = z.object({
  id: z.string().min(1),
  session_url: z.string().url().refine(value => value.startsWith('wss://')),
  session_token: z.string().min(1),
  interrupt_enabled: z.boolean(),
});

export function makeAvatarService({ apiKey = '', defaultAgent = '', agents = {}, fetcher = fetch } = {}) {
  return {
    async createSession(personaId) {
      const agent = Object.hasOwn(agents, personaId) ? agents[personaId] : defaultAgent;
      if (!apiKey || !agent) {
        throw Object.assign(new Error('Realistic avatars are not configured yet. Add the D-ID API key and Expressive Agent ID on the server.'), { status: 503 });
      }
      let response;
      try {
        response = await fetcher(`https://api.d-id.com/v2/agents/${encodeURIComponent(agent)}/sessions`, {
          method: 'POST',
          headers: { Authorization: `Basic ${apiKey.replace(/^Basic\s+/i, '').trim()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_type: 'interactive', chat_persist: false }),
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw Object.assign(new Error('The avatar provider could not be reached. Please try connecting again.'), { status: 504 });
      }
      if (!response.ok) {
        const providerBody = await response.json().catch(() => ({}));
        const providerDescription = String(providerBody.description || '');
        const message = response.status === 401 || response.status === 403
          ? providerDescription.includes('Template agents')
            ? 'This D-ID agent is a Template agent and can only be used inside D-ID Studio. Create an Expressive Agent for API sessions, then replace DID_AGENT_ID.'
            : 'The avatar provider rejected access. Check the server API key, plan and Expressive Agent permissions.'
          : response.status === 429 ? 'The avatar provider is at its session limit. Please try again later.'
          : response.status === 404 ? 'The configured avatar agent was not found. Check the server Agent ID.'
          : 'The avatar provider could not start this session. Please try again later.';
        throw Object.assign(new Error(message), { status: response.status === 429 ? 429 : 502 });
      }
      const parsed = sessionSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw Object.assign(new Error('The avatar provider returned an invalid session.'), { status: 502 });
      // Deliberately allowlist fields: never forward API credentials/provider internals.
      return parsed.data;
    },
  };
}
