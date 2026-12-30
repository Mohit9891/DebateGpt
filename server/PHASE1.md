# Phase 1: private accounts and reliable persistence

## Implemented

- The browser requests NDJSON streams on creation and follow-up turns. The final result confirms persistence. Stopping cancels generation on disconnect, but a transaction already committing may finish. Retry the same input or reload history to reconcile. Regenerate targets the latest assistant message by ID and replaces it in place. Titles are shortened topics.
- Setup accepts one to five document IDs. The legacy single documentId remains supported. Every selected document must be ready and owned by the account on every turn. Deleting a selected source requires starting a new debate.
- Retrieval combines Atlas candidates with keyword matches, using MiniLM cosine similarity when available. The latest argument receives more weight than the topic. Matching documents each get a first candidate before extra passages. Up to ten unique whole excerpts fit within 6,000 o200k_base tokens including labels. Models using different tokenizers can count differently. This budget excludes conversation history and system instructions. Citations indicate retrieved evidence, not verified factual support.
- Upload limits are 50 MiB per PDF and 5 MiB per TXT or Markdown document (50 characters minimum). The API accepts up to 12 MiB of encoded JSON. Temporary PDF data is stored in ordered 4 MiB UploadPart records. Inputs are removed on success, terminal failure, document deletion or account deletion. Use a coordinated deployment so older workers cannot claim split jobs.
- Pages with fewer than 25 characters of extracted text trigger local English OCR, including blank pages. Split files with more than 25 such pages. Recognized pages are marked [OCR]. Check OCR quotations against originals. The preview still shows at most 200 stored passages.
- Allow memory for concurrent multipart buffers, PDF rendering, the embedding model, OCR and MongoDB transactions. Test representative files before enabling these limits on small instances.
- Settings saves voice and motion defaults to the account and downloads a JSON export. A network outage during account restoration offers retry. Expired credentials require Google sign-in again.

- Private-by-default document records (`ownerId`, `visibility`, status, chunk/page counts, source metadata).
- Document list, extracted-text details and deletion. Chunk insertion + ready status commit in one transaction. Failures leave a failed record; deletion during processing prevents the worker recreating chunks.
- Every retrieval path filters on explicit public visibility or private ownership. Legacy unclassified rows are not public. Atlas results are rechecked against current MongoDB records before use.
- Account-backed bookmarks and evidence store references, not client-supplied source text. Authorization is checked on save and read. The client never treats old browser receipts as verified documents.
- Transactional debate creation and paired turns. LLM calls run outside transactions. MongoDB operation keys and per-debate leases coordinate retries/concurrent API instances; stale workers cannot commit after a lease is replaced.
- `Idempotency-Key` is required for persisted creation and message requests. The browser keeps it through network errors/reloads and clears it after success. Same key + different payload returns 409. Replaying a deleted creation returns 410.
- Document/debate deletion cleans associated records. Account deletion cascades owned data, checks the account inside transactions, and invalidates JWT access by requiring a current user record on authenticated requests.
- History returns real user-turn and total-message counts.

## API additions

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/auth/export` | Account profile, transcripts, documents, extracted text, saved references and feedback |
| POST | `/api/auth/preferences` | Own voiceMode and reducedMotion booleans |
| POST | `/api/knowledge/ingest` or `/ingest-pdf` | Returns 202 and documentId for accepted uploads |
| GET | `/api/knowledge/documents` | Own documents |
| GET | `/api/knowledge/documents/:id` | Owner, up to 200 extracted chunks |
| DELETE | `/api/knowledge/documents/:id` | Owner |
| GET | `/api/workspace` | Own documents, bookmarks, accessible saved evidence |
| POST | `/api/workspace/bookmark` or `/evidence` | `{targetId}`; authorized target only |
| DELETE | `/api/workspace/:kind/:id` | Own saved reference |
| DELETE | `/api/debates/:id` | Authenticated owner |
| DELETE | `/api/auth/me` | Authenticated user + `{confirmation:"DELETE"}` |

The bulk `/api/knowledge/purge` route now returns 409 after admin authorization. Per-document deletion is the supported path; a global purge would violate document lifecycle guarantees.

## Required deployment steps

1. Deploy client and server together: persisted debate POSTs now require `Idempotency-Key`.
2. Use MongoDB Atlas or a MongoDB replica set. Transactions are required; standalone MongoDB is not supported for these mutations. No non-transactional fallback is used.
3. Allow Mongoose to create the unique Operation `(scope,key)` and CollectionItem `(ownerId,kind,targetId)` indexes. Operation creation waits for its index to initialize.
4. Update the Atlas `vector_index` filter fields:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 384, "similarity": "cosine" },
    { "type": "filter", "path": "domain" },
    { "type": "filter", "path": "visibility" },
    { "type": "filter", "path": "ownerId" },
    { "type": "filter", "path": "documentId" }
  ]
}
```

Missing filter indexes trigger ownership-filtered keyword fallback, never unscoped retrieval. Verify Atlas semantic retrieval separately in staging.

## Existing data migration

Old knowledge lacks trustworthy ownership. Nothing is automatically published, assigned, or deleted. After reviewing specific records, run from `server/`:

```
node scripts/classify-knowledge.mjs --owner USER_OBJECT_ID --ids CHUNK_ID,CHUNK_ID
```

Add `--public` only for reviewed public reference material. The entire selection is classified transactionally, one document record per legacy chunk. Already classified/missing rows abort the transaction. Original `chunkHash` values remain unchanged.

Old browser-only bookmarks/receipts/evidence remain in localStorage but are not automatically uploaded or rendered as server records. Re-bookmark real debates; legacy source panels without chunk IDs cannot be saved as verified evidence. Old upload receipts do not prove ownership; migrate the corresponding chunks explicitly.

## Deletion policy and limitations

- Pending uploads temporarily store their input in MongoDB. The worker clears those fields on success or failure. Deleting the document removes pending input too. Extracted text lives in private Knowledge rows. The model provider receives relevant excerpts.
- Document deletion removes its chunks, saved references and copied source panels in messages/idempotency results. Generated prose may paraphrase a source; it stays until its debate/account is deleted.
- Debate deletion removes messages, feedback and bookmarks. A content-free operation tombstone prevents a late creation retry recreating that debate.
- Account deletion removes profile, owned/linked unclaimed debates, documents/chunks, saved items, feedback and operation records. Deleting DebateGPT does not delete the user's Google account; signing in again creates a new account.
- Database backups expire under the deployment's retention policy; configure and disclose that policy before public launch. This implementation does not manipulate provider-managed backups.
- Stateless guest requests during DB outages cannot provide durable idempotency and return `persisted:false`.
- Run the API as a persistent Node process with npm start. Each instance runs one background worker after connecting to MongoDB. Unfinished jobs become eligible for recovery after ten minutes. Three interrupted attempts mark the upload failed on the next claim. While processing, the workspace polls every three seconds. Old processing records without a queued payload require re-upload.
- Expired turn/request leases allow recovery after 3 minutes. Provider work may execute again after a crash, but fenced transactions prevent duplicate saved turns.

## Verification

From server run `python test/browser.py` with Python Playwright, Chrome and both npm dependency trees installed. The fixture uses ports 5051 and 5174, a temporary replica set and a simulated Groq stream. For staging use a separate database with reviewed public samples, verify Google login and a real streamed reply, and run `npm run eval:rag` against the labelled corpus. Confirm the logs show hybrid retrieval. Offline keyword results do not establish semantic recall.

`npm test` runs unit/API tests plus isolated MongoDB replica-set integration tests using `mongodb-memory-server`. First run downloads MongoDB (large on Windows); later runs reuse its cache. Tests never connect to the configured Atlas database or invoke Google/Groq/Hugging Face. Controlled LLM responses are injected at the service boundary only in tests.

Tests cover private access, public/legacy separation, cross-device API state, source deletion, rollback, replay, concurrent turns and account deletion. Run `npm run build` and `npm run lint` in `client/` for frontend checks.
