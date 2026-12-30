const BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

export const avatarApi = {
  createSession: personaId => api('/api/avatar/sessions', { method: 'POST', body: JSON.stringify({ personaId }) }),
};

export const knowledgeApi = {
  list: () => api('/api/knowledge/documents'),
  get: id => api(`/api/knowledge/documents/${id}`),
  remove: id => api(`/api/knowledge/documents/${id}`, { method: 'DELETE' }),
  stats: () => api('/api/knowledge/stats'),
  ingest: data => api('/api/knowledge/ingest', { method: 'POST', body: JSON.stringify(data) }),
  uploadPdf: (form, onProgress) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api/knowledge/ingest-pdf`);
    xhr.setRequestHeader('Authorization', `Bearer ${getToken() || ''}`);
    xhr.setRequestHeader('X-Session-Id', getSessionId());
    xhr.timeout = 180000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => {
      let result;
      try { result = JSON.parse(xhr.responseText); } catch { reject(new Error('The server returned an unreadable response.')); return; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(result);
      else reject(new Error(result.error || 'Upload failed.'));
    };
    xhr.onerror = () => reject(new Error('Network error. Check your connection and try again.'));
    xhr.ontimeout = () => reject(new Error('Processing timed out. The server may still be processing this upload. Check knowledge statistics before retrying.'));
    xhr.send(form);
  }),
};

export function getSessionId() {
  let id = localStorage.getItem("debate_session_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("debate_session_id", id);
  }
  return id;
}

export function getToken() {
  return localStorage.getItem("debate_jwt") || null;
}

export async function api(path, opts = {}) {
  const { onDelta, ...options } = opts;
  const headers = {
    ...(onDelta ? { Accept: 'application/x-ndjson' } : {}),
    "Content-Type": "application/json",
    "X-Session-Id": getSessionId(),
    ...(opts.headers || {}),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (res.ok && res.headers.get('content-type')?.includes('application/x-ndjson')) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Reply interrupted. Please retry.');
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        if (event.result) return event.result;
        if (event.delta) onDelta(event.delta);
      }
    }
  }
  if (res.status === 401 && token && token === getToken() && path !== '/api/auth/google') {
    window.dispatchEvent(new Event('session-expired'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    err.loginRequired = data.loginRequired === true || res.status === 401;
    throw err;
  }
  return data;
}

export const personaApi = {
  save: (profile, id) => api('/api/personalities/mine' + (id ? '/' + id : ''), {
    method: 'POST', body: JSON.stringify(profile),
  }),
  remove: id => api('/api/personalities/mine/' + id, { method: 'DELETE' }),
};

export const debatesApi = {
  coach: id => api('/api/debates/' + id + '/coach', { method: 'POST' }),
  remove: id => api(`/api/debates/${id}`, { method: 'DELETE' }),
  listPersonalities: () => api("/api/personalities"),
  // Legacy single-shot (stateless) — server builds the system prompt
  legacyChat: ({ messages, topic, stance, personalityId, mode, difficulty, language }, stream) =>
    api("/api/debate", { ...stream,
      method: "POST",
      body: JSON.stringify({ messages, topic, stance, personalityId, mode, difficulty, language }),
    }),
  create: (payload, stream) =>
    idempotentPost('/api/debates/create', payload, stream),
  list: () => api(`/api/debates?sessionId=${getSessionId()}`),
  get: (id) => api(`/api/debates/${id}`),
  sendMessage: (id, content, stream, replaceId, language) =>
    idempotentPost(`/api/debates/${id}/messages`, { content, replaceId, language }, stream),
  end: (id) => api(`/api/debates/${id}/end`, { method: "POST" }),
  summary: (id) => api(`/api/debates/${id}/summary`),
};

export const feedbackApi = {
  submit: ({ debateId, rating, comment }) =>
    api("/api/feedback", { method: "POST", body: JSON.stringify({ debateId, rating, comment }) }),
};

export const authApi = {
  exportData: () => api('/api/auth/export'),
  preferences: prefs => api('/api/auth/preferences', { method: 'POST', body: JSON.stringify(prefs) }),
  remove: () => api('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ confirmation: 'DELETE' }) }),
  google: ({ idToken, sessionId }) =>
    api("/api/auth/google", { method: "POST", body: JSON.stringify({ idToken, sessionId: sessionId || getSessionId() }) }),
  me: () => api("/api/auth/me"),
};

export const analyticsApi = {
  get: () => api("/api/analytics"),
};

export const workspaceApi = {
  get: () => api('/api/workspace'),
  save: (kind, targetId) => api(`/api/workspace/${kind}`, { method: 'POST', body: JSON.stringify({ targetId }) }),
  remove: (kind, id) => api(`/api/workspace/${kind}/${id}`, { method: 'DELETE' }),
};

// Preserve the key across network failures and reloads. A successful response
// completes the intent; a later deliberate action receives a new key.
async function idempotentPost(path, payload, stream) {
  const body = JSON.stringify(payload);
  const storageKey = `debategpt.pending.${getSessionId()}.${getToken()?.slice(-16) || 'guest'}.${path}`;
  let previous;
  try { previous = JSON.parse(sessionStorage.getItem(storageKey)); } catch { /* Empty storage. */ }
  const key = previous?.body === body ? previous.key : crypto.randomUUID();
  sessionStorage.setItem(storageKey, JSON.stringify({ body, key }));
  const result = await api(path, { ...stream, method: 'POST', headers: { 'Idempotency-Key': key }, body });
  sessionStorage.removeItem(storageKey);
  return result;
}
