# DebateGPT — System Architecture

> Full-stack MERN debate platform with voice mode and a zero-cost RAG pipeline.
> Frontend: React (Vercel) · Backend: Node/Express (Render) · DB: MongoDB Atlas · LLM: Groq · Embeddings: local MiniLM.

---

## 1. High-Level Design (HLD)

```
┌────────────────────┐         HTTPS + JWT          ┌────────────────────┐        Groq API        ┌──────────────┐
│   React SPA        │ ◄──────────────────────────► │  Express API       │ ◄────────────────────► │  Groq LLM    │
│   (Vercel)         │   JSON / multipart            │  (Render)          │   chat completions     │  primary +   │
│                    │                               │                    │                        │  fallback    │
│ • DebateSetup      │   Google Identity Services    │ • debate.routes    │                        └──────────────┘
│ • DebateChat       │   (ID token verify)           │ • knowledge.routes │
│ • ArgumentSummary  │                               │ • auth.routes      │      Mongoose           ┌────────────────────┐
│ • History/Analytics│                               │ • feedback.routes  │ ──────────────────────► │  MongoDB Atlas     │
│ • Voice (mic)      │                               │ • analytics.routes │                         │  Users, Debates,   │
└─────────┬──────────┘                               │ • personalities    │                         │  Messages,         │
          │                                          └─────────┬──────────┘                         │  Knowledge,        │
          ▼                                                    │                                    │  Feedback          │
┌────────────────────┐                                         ▼                                    └─────────┬──────────┘
│  Google OAuth 2.0  │                              ┌─────────────────────┐    ┌──────────────────────┐    │
│  (JWKS verify)     │                              │ RAG pipeline        │◄───│ embedding.service    │◄───┘
└────────────────────┘                              │ rag.service         │    │ MiniLM 384-dim local │  Atlas $vectorSearch
                                                    │ (vector + keyword)  │    │ + hash fallback $0   │  ("vector_index")
                                                    └─────────────────────┘    └──────────────────────┘
```

**Client (React 18 + Vite + Tailwind)** — `client/src/`
- **Pages**: Home, DebateSetup, DebateChat, ArgumentSummary, History, Analytics, Feedback, Login, NotFound
- **Contexts**: `DebateContext` (config, messages, voice, timer) · `AuthContext` (JWT in `debate_jwt` localStorage)
- **Voice**: `useSpeechRecognition` (Web Speech API STT, fresh instance per start) · `useSpeechSynthesis` (auto-speak replies)
- **Components**: `VoiceButton`, `TimerBar`, `RAGBadge` (expandable source citations), `ProtectedRoute`, `Navbar`, `Footer`
- **API layer**: `api/client.js` — fetch wrapper attaching `Authorization: Bearer <JWT>` + `X-Session-Id`

**Server (Express, ESM, layered)** — `server/src/`

| Layer | Files | Responsibility |
|---|---|---|
| Entry | `server.js`, `app.js` | Boot, CORS (`CLIENT_URL`), route mounting, static health |
| Routes | `debate`, `knowledge`, `auth`, `feedback`, `analytics`, `personalities` | HTTP surface; zod validation; `optionalAuth` vs `requireAuth` |
| Services | `debate.service`, `groq.service`, `prompt.service`, `rag.service`, `embedding.service`, `knowledge.service`, `summary.service` | Business logic; RAG; LLM orchestration |
| Models | `User`, `Debate`, `Message`, `Knowledge`, `Feedback` | Mongoose schemas + indexes |
| Middleware | `auth.js`, `rateLimit.js`, `validate.js`, `errorHandler.js` | JWT verify, 20 AI req/10 min, zod parsing, error normalization |
| Config | `env.js`, `db.js`, `personalities.js` | Env access, Mongo connection, persona definitions |

**External services**
- **Groq** — LLM inference (primary model + fallback model, 25 s timeout, normalized errors)
- **Google OAuth** — ID token verified server-side via JWKS; 30-day JWT issued
- **Wikipedia REST API** — knowledge seeding source
- **HuggingFace (optional)** — downloads MiniLM weights once; `HF_TOKEN` avoids 401 on restricted network

---

## 2. Low-Level Design (LLD)

### 2.1 Data models

```
User
├── googleId (unique), name, email, avatar
├── sessionIds: [String]          ← guest debates get linked here on login
└── createdAt

Debate
├── topic, domain, userStance ("for"|"against"), personalityId
├── sessionId, userId (optional), status ("active"|"ended")
├── isGuest, persisted: Boolean
└── index (userId, updatedAt), index (sessionId, updatedAt)

Message
├── debateId → Debate, role ("user"|"assistant")
├── content, sources: [{ title, sourceUrl?, snippet }]
├── meta: { model, latencyMs, tokens }
└── index (debateId, createdAt)   ← efficient last-20 history query

Knowledge                          ← the RAG store (one collection, many adapters)
├── chunk: String                 ← ~400 words, 50-word overlap (300 for PDFs)
├── topic, domain ("science"|"law"|"economics"|"philosophy"|"health"|"general")
├── source, sourceUrl (optional — PDFs have none)
├── personaRelevance: [String]    ← which personalities retrieve it
├── embedding: [Number]           ← 384 dims, validated length
└── Atlas Vector index "vector_index": 384 dims, cosine, filter on domain

Feedback
├── debateId, messageId, rating ("up"|"down"), comment
└── userId (optional) — future fine-tune data pipeline
```

### 2.2 Module interfaces (key signatures)

```js
// debate.service.js — orchestrator
createDebate(config)                         → { debate, persisted }
addUserMessage(debateId, text)               → { reply, sources[], persisted }
  // 1. save user msg → 2. last-20 history → 3. retrieveContext()
  // 4. buildDebatePrompt(persona, topic, stance, history, context)
  // 5. tryModel(primary, fallback) via groq.service → 6. save AI msg + sources

// groq.service.js
chatComplete(messages, opts)                 → { text, model }  // 25s timeout, model fallback

// prompt.service.js
buildDebatePrompt(...)                       → system+user messages incl. "[1][2][3]" REFERENCE MATERIAL
buildSummaryPrompt(...)                      → winner + argument scoring

// rag.service.js
retrieveContext(topic, query, domain, persona)
  → 1. embed(query)
  → 2. $vectorSearch top-3 (filter: domain, personaRelevance)
  → 3. miss → keywordFallback (stopwords stripped, ≥2 content-word hits,
       unfiltered retry on domain miss)
  → 4. still nothing → [] (honest miss beats wrong sources)
  → returns { chunks, sources }  // deduped by sourceUrl/title

// embedding.service.js
embedText(text) → Promise<float[384]>
  // primary: @xenova/transformers MiniLM-L6-v384 (local, cached weights, HF_TOKEN)
  // fallback: deterministic hashed bag-of-words, same 384-dim interface, L2-normalized

// knowledge.service.js — ingest adapters, one collection
seedFromWikipedia({ topic, domain, personaRelevance })  → fetch article → chunkText(400w/50) → embed → insertMany
ingestDocument({ text, topic, domain, source, sourceUrl }) → same path for raw text/URLs
ingestPdfBuffer({ buffer, topic, domain, source })      → pdf-parse v2 (PDFParse class) → per-page
                                                          → chunkText(300w/50) → page-numbered sources
getKnowledgeStats()                                    → { total, byDomain }
```

### 2.3 Auth & rate-limiting design

```
Guest:  random sessionId (uuid) held client-side → sent as X-Session-Id
        debates stamped sessionId, isGuest: true
Login:  Google ID token → server verifies (GOOGLE_CLIENT_ID, JWKS) → upsert User
        → User.sessionIds.$addToSet(sessionId) → link guest debates (updateMany)
        → issue 30-day JWT → client stores in debate_jwt
Requests: Bearer JWT (protected) or sessionId (guest); ownership = userId match OR sessionId ∈ user.sessionIds
Limits:  aiLimiter — 20 AI requests / 10 min / IP → 429 normalized by errorHandler
```

### 2.4 Failure & degradation matrix

| Failure | Behavior |
|---|---|
| Atlas down (8 s timeout) | stateless mode: debates still run, `persisted: false`, no writes |
| Groq primary 404/slow | fallback model, then normalized 429/502 + graceful client message |
| RAG (vector search fails) | keyword fallback → empty sources → debate continues, no badge |
| Embedding model download 401 | hash fallback (same dims), index stays valid |
| HF blocked entirely | hash fallback, $0, offline-capable |
| PDF has no text layer | clear 400 "scanned images not supported" |
| Persona domain miss | unfiltered vector retry, then keyword, then `[]` |

---

## 3. Data Flow Diagrams

### 3.1 Debate message flow (the core request)

```
User            DebateChat        debate.routes     debate.service    rag.service   Knowledge      groq.service    Message
 │ send text ───► │ ── POST /api/debates/:id/messages ──► │                 │            (Atlas)         │          │
 │                │                    zod validate        │ save user msg ────────────────────────────────────────► │
 │                │                    aiLimiter          │ load last-20 history                                    │
 │                │                                        │── retrieveContext(topic, query, domain, persona) ──►   │
 │                │                                        │                       embed query                      │
 │                │                                        │                       $vectorSearch top-3 ────► chunks │
 │                │                                        │                       (fallback: keyword)              │
 │                │                                        │◄── { chunks, sources }                                 │
 │                │                                        │ build prompt (persona + stance + history + [1][2][3])  │
 │                │                                        │── chatComplete(messages) ────────────────────────────► │
 │                │                                        │                     (25s timeout, model fallback)      │
 │                │                                        │◄── text                                                │
 │                │                                        │ save AI msg + sources[] ─────────────────────────────► │
 │                │ ◄─────────── { reply, sources } ───────│                                                        │
 │ ◄─ render bubble + 📚 RAGBadge + auto-speak (TTS)      │                                                        │
```

### 3.2 Knowledge ingestion flow (two adapters, one store)

```
Wikipedia seed                          PDF upload (multipart)
POST /api/knowledge/seed                POST /api/knowledge/ingest-pdf
        │                                        │ requireAuth + multer(memory, 15MB)
        │                                        │ mimetype === application/pdf
        ▼                                        ▼
   fetch Wikipedia article              PDFParse({ data }).getText()
   article text                                  │ per-page text
        ▼                                        ▼
   chunkText(400 words, 50 overlap)     chunkText(300 words, 50 overlap)
        ▼                                        ▼
   embedTexts(chunks)   ← MiniLM (local) or hash fallback → float[384]
        ▼                                        ▼
   Knowledge.insertMany  (source + sourceUrl)   Knowledge.insertMany (source "X (p.3)", sourceUrl: "")
        └──────────────────────┬─────────────────────────┘
                               ▼
                 Atlas collection "Knowledge" → searchable by "vector_index"
                               ▼
       GET /api/knowledge/stats → { total, byDomain } for verification
```

### 3.3 Auth + guest-linking flow

```
Guest visits → uuid sessionId ──► debates created with sessionId, isGuest
        │
Login ──► Google GSI (popup) → ID token
        │
        ▼
POST /api/auth/google { credential }
        │ verify token (audience = GOOGLE_CLIENT_ID)
        │ upsert User, $addToSet sessionIds, updateMany guest debates → userId
        ▼
{ token (JWT, 30d) } → localStorage debate_jwt → Bearer on protected calls
        │
        ▼
History / Summary / Analytics (requireAuth + ownership check)
```

### 3.4 Voice loop (pure client-side, zero backend)

```
[Click mic] → new SpeechRecognition instance (fresh per start — Chrome reuse bug)
           → onresult → transcript → set input
           → cancel ongoing TTS (mic interrupts AI speech)
[Send]      → normal message flow
[AI reply]  → speechSynthesis.speak(reply) — auto-speak, cancel before each new reply
[TimerBar]  → optional 30/60/90 s turn timer, purely visual
```

---

## 4. Cost & Scale Notes

| Concern | Mitigation |
|---|---|
| Token cost | 20-msg history window, 350 max_tokens, 3-sentence prompt rule, 2000-char input cap, 500-char RAG query slice |
| Embedding cost | $0 — local MiniLM; hash fallback needs no network at all |
| Atlas free tier vector limits | Fine for demo; at scale → M10 (~$57/mo) or own pgvector |
| Long debates | History window truncates; roadmap: summarize-then-truncate |
| No streaming | Roadmap: SSE streaming of Groq tokens |
| Fine-tune path | Feedback table + summary scores → training data → fine-tune later (RAG = facts, FT = style) |

---

## 5. Deployment Topology

```
GitHub ──push──► Vercel (client build, VITE_* envs baked at build time)
              └► Render (server, runtime envs: MONGO_URI, GROQ_API_KEY,
                 JWT_SECRET, GOOGLE_CLIENT_ID, CLIENT_URL, HF_TOKEN?)

Google Cloud Console: OAuth client → Authorized JS origins:
  https://debate-gpt-six.vercel.app  +  http://localhost:5173

Atlas: db "test", collection "Knowledge", vector_index (384 dims, cosine, filter domain)
```
