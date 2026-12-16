const BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

export const knowledgeApi = {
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
  const headers = {
    "Content-Type": "application/json",
    "X-Session-Id": getSessionId(),
    ...(opts.headers || {}),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    err.loginRequired = data.loginRequired === true || res.status === 401;
    throw err;
  }
  return data;
}

export const debatesApi = {
  listPersonalities: () => api("/api/personalities"),
  // Legacy single-shot (stateless) — server builds the system prompt
  legacyChat: ({ messages, topic, stance, personalityId }) =>
    api("/api/debate", {
      method: "POST",
      body: JSON.stringify({ messages, topic, stance, personalityId }),
    }),
  create: ({ topic, openingArgument, stance, personalityId }) =>
    api("/api/debates/create", {
      method: "POST",
      body: JSON.stringify({ topic, openingArgument, stance, personalityId }),
    }),
  list: () => api(`/api/debates?sessionId=${getSessionId()}`),
  get: (id) => api(`/api/debates/${id}`),
  sendMessage: (id, content) =>
    api(`/api/debates/${id}/messages`, { method: "POST", body: JSON.stringify({ content }) }),
  end: (id) => api(`/api/debates/${id}/end`, { method: "POST" }),
  summary: (id) => api(`/api/debates/${id}/summary`),
};

export const feedbackApi = {
  submit: ({ debateId, rating, comment }) =>
    api("/api/feedback", { method: "POST", body: JSON.stringify({ debateId, rating, comment }) }),
};

export const authApi = {
  google: ({ idToken, sessionId }) =>
    api("/api/auth/google", { method: "POST", body: JSON.stringify({ idToken, sessionId: sessionId || getSessionId() }) }),
  me: () => api("/api/auth/me"),
};

export const analyticsApi = {
  get: () => api("/api/analytics"),
};
