# Backend fixes and deployment notes

## Fixed
- Transcript reads, message writes, end, summary and export require ownership. Unclaimed guest debates use the existing UUID session header. Claimed debates require the owning account. Invalid IDs return 400.
- Missing accounts cannot accidentally query unowned debates in history/analytics. Guest linking rejects the old shared `anon` session value.
- Creation now uses the AI rate limiter; input validation rejects unsupported personas, blank arguments and user-supplied system roles on legacy chat.
- Conversation context uses the newest 19 saved messages plus the current user input. Provider failures no longer leave a newly persisted user turn.
- Stateless creation skips database retrieval rather than waiting on Mongoose buffering.
- Shared knowledge purge requires `ADMIN_USER_IDS` (comma-separated account ObjectIds), with no administrator enabled by default.
- Correct MiniLM repository: `Xenova/all-MiniLM-L6-v2`. Concurrent callers share one model load. Transformers.js 2.x reads `HF_TOKEN` itself.
- Vector results must match the active embedding engine. Hash fallback uses keyword matching; embedding errors fall back as well. Domain-miss keyword retry is restored and scoring matches whole tokens.
- `RAG_SCORE_THRESHOLD` is validated (0–1); default 0.75 is a starting value, not an evaluated quality guarantee.
- Deduplication is source/domain/topic/engine scoped for newly ingested chunks. Missing hashes no longer default to an empty string in the sparse unique index. Bulk failures other than duplicates propagate; documents validate before insertion.
- Invalid chunk overlap cannot loop forever. PDF citations preserve original page numbers, including blank pages. Multipart inputs and PDF signature are checked.
- JSON text-ingestion size limit now accommodates the UI's text-file limit. Validation, file-size and multipart errors return appropriate 4xx codes, and unexpected server errors are sanitized.
- CORS permits the existing DELETE endpoint. Recent analytics are sorted by creation time.

## Configuration / existing data
- Production requires a random `JWT_SECRET` of at least 32 characters. Do not use the development default.
- Configure `ADMIN_USER_IDS` only for operators who should be allowed to delete shared knowledge.
- Old chunks are not rewritten or deleted by these changes. Old hash/unversioned vectors are excluded from semantic results and remain eligible for keyword fallback. Re-ingesting under the new scoped hash may create a second copy of a legacy chunk; plan a reviewed migration rather than globally purging data.
- Verify model download and Atlas vector-index configuration in deployment. These tests do not contact production services.
- Run `npm test` in `server/`. Tests cover authorization, request validation, chunking, insertion failure classification and latest-history ordering without external services.

## Still outstanding
- Knowledge is shared, not tenant-isolated. Authenticated ingestion can affect all users. Private uploads require ownership metadata and query scoping throughout ingestion/retrieval.
- Message-pair writes are not transactional, and concurrent requests for one debate are not serialized across server instances. Database failures can still leave partial persistence; add transactions and request idempotency before scale-out.
- In-memory rate limits need a shared store for multi-instance deployment; configure trusted proxy hops for the actual hosting topology.
- Evaluation currently matches topic labels, not passage relevance or factual entailment. Its hit rate does not prove citation correctness.
- The unused URL ingestion service is not exposed as an HTTP route. Add SSRF-resistant URL/network validation and response-size limits before exposing arbitrary URL fetches.
- PDF processing is synchronous in the API worker; asynchronous jobs and extraction limits remain work for larger workloads.
