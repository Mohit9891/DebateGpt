import { Knowledge } from "../models/Knowledge.js";
import { embedText, getEmbeddingModel } from "./embedding.service.js";
import { env } from '../config/env.js';
import { logger } from "../utils/logger.js";
import { contentWords } from "../utils/textUtils.js";

const PERSONA_DOMAINS = {
  lawyer: ["law", "general"],
  doctor: ["health", "science"],
  scientist: ["science", "general"],
  philosopher: ["philosophy", "general"],
  economist: ["economics", "general"],
  journalist: ["general"],
};

// Minimum Atlas vectorSearchScore (cosine, normalized 0-1) for a chunk to be usable.
// Below this, results are "top-3 but irrelevant" — better to try keyword fallback
// or return nothing than to feed the LLM garbage and let it cite it.
// Hash embeddings use keyword retrieval instead. Atlas cosine scores are
// normalized, so 0.5 corresponds to zero cosine similarity, not strong relevance.
// Starting value only: calibrate against a passage-labelled evaluation set.
const SCORE_THRESHOLD = env.RAG_SCORE_THRESHOLD;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function toSources(docs) {
  return docs.map((r) => ({
    chunk: r.chunk,
    topic: r.topic,
    source: r.source,
    sourceUrl: r.sourceUrl,
    score: r.score ?? 1,
    embeddingModel: r.embeddingModel,
  }));
}

/**
 * Tier 2 — indexed keyword fallback.
 * Queries the per-chunk `keywords[]` field (indexed) built at ingest; legacy docs
 * that predate the field fall back to a bounded regex scan over `chunk`.
 * Relevance is scored by DISTINCT topic words matched — requiring >= 2 (>= 1 if
 * the topic is a single word) is what killed the stopword false-citation bug.
 */
async function keywordFallback({ topic, allowedDomains, topK }) {
  const words = contentWords(topic, { dedupe: true, cap: 6 });
  // No meaningful keywords → honest miss beats false citation
  if (!words.length) return [];

  const minMatches = words.length >= 2 ? 2 : 1;

  const domainFilter = allowedDomains ? { domain: { $in: allowedDomains } } : {};

  // 1. Fast path: indexed keywords field (new ingest)
  const indexedQuery = domainFilter.domain
    ? { ...domainFilter, keywords: { $in: words } }
    : { keywords: { $in: words } };
  const indexedHits = await Knowledge.find(indexedQuery).limit(topK * 5).lean();

  // 2. Legacy path: docs without keywords — bounded regex scan
  const legacyQuery = {
    $or: [
      { keywords: { $exists: false } },
      { keywords: { $size: 0 } },
    ],
    $and: [{ $or: words.map((w) => ({ chunk: new RegExp(`\\b${esc(w)}\\b`, "i") })) }],
    ...(domainFilter.domain ? { domain: domainFilter.domain } : {}),
  };
  const legacyHits = await Knowledge.find(legacyQuery).limit(topK * 5).lean();

  // Merge + dedupe by _id, then score by number of distinct words matched
  const candidates = new Map();
  for (const d of [...indexedHits, ...legacyHits]) candidates.set(String(d._id), d);

  const scored = [...candidates.values()]
    .map((d) => {
      const tokens = new Set(contentWords(`${d.topic} ${d.chunk}`));
      const hits = words.filter((w) => tokens.has(w)).length;
      return { d, hits };
    })
    .filter((x) => x.hits >= minMatches)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, topK)
    .map((x) => x.d);

  return toSources(scored);
}

/**
 * Tier 1 — vector search. Returns { sources, tier: "vector" } when a chunk
 * clears SCORE_THRESHOLD, otherwise { sources: [], tier } so the caller falls back.
 */
async function vectorSearch({ query, allowedDomains, topK }) {
  let results;
  try {
    const queryEmbedding = await embedText(query);
    // Hash vectors are lexical, not semantic. Use explicit keyword matching.
    if (getEmbeddingModel() !== 'minilm') return { results: [], error: null };
    results = await Knowledge.aggregate([
      {
        $vectorSearch: {
          index: "vector_index",
          path: "embedding",
          queryVector: queryEmbedding,
          numCandidates: topK * 10,
          limit: topK,
          filter: { domain: { $in: allowedDomains } },
        },
      },
      {
        $project: {
          chunk: 1,
          topic: 1,
          source: 1,
          sourceUrl: 1,
          embeddingModel: 1,
          score: { $meta: "vectorSearchScore" },
        },
      },
    ]);
  } catch (err) {
    return { results: null, error: err };
  }

  const passed = (results || []).filter((r) => r.embeddingModel === getEmbeddingModel() && (r.score ?? 0) >= SCORE_THRESHOLD);
  return { results: passed, error: null };
}

export async function retrieveContext({ topic, personalityId, userMessage, topK = 3 }) {
  const startedAt = Date.now();
  const allowedDomains = PERSONA_DOMAINS[personalityId] || ["general"];
  const query = `${topic}: ${userMessage}`.slice(0, 500);

  // Tier 1 — vector search (any throw → keyword; empty/low-score → keyword)
  const { results, error } = await vectorSearch({ query, allowedDomains, topK });
  let tier;
  let sources;

  if (error) {
    tier = "keyword"; // vector failed outright
  } else if (results.length) {
    tier = "vector";
  } else {
    tier = "keyword"; // vector empty or all below threshold
  }

  // Tier 2 — keyword fallback; Tier 3 — total failure → [] (honest miss)
  if (tier === "keyword") {
    try {
      sources = await keywordFallback({ topic, allowedDomains, topK });
      if (!sources.length) sources = await keywordFallback({ topic, allowedDomains: null, topK });
      if (!sources.length) tier = 'none';
    } catch (err) {
      logger.error({ event: "rag.keyword_failed", err: err.message?.slice(0, 150) });
      sources = [];
      tier = "none";
    }
  } else {
    sources = toSources(results);
  }

  const topScore = sources[0]?.score ?? 0;
  if (tier !== "vector") {
    // Fallback fired — in production this is the signal retrieval is degrading
    // (bad embeddings, threshold too high, or knowledge gap). Never silent.
    logger.warn({
      event: "rag.fallback_fired",
      reason: error ? `vector_error: ${error.message?.slice(0, 100)}` : "empty_or_below_threshold",
      tier,
      sourcesFound: sources.length,
    });
  }
  logger.info({
    event: "rag.retrieve",
    tier,
    sourcesCount: sources.length,
    topScore: Number(topScore.toFixed(3)),
    threshold: SCORE_THRESHOLD,
    domains: allowedDomains.join(","),
    latencyMs: Date.now() - startedAt,
  });

  return sources;
}
