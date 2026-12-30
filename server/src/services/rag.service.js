import Document from '../models/Document.js';
import { Knowledge } from "../models/Knowledge.js";
import { embedText, getEmbeddingModel } from "./embedding.service.js";
import { env } from '../config/env.js';
import { logger } from "../utils/logger.js";
import { contentWords } from "../utils/textUtils.js";
import { knowledgeScope, objectId, httpError } from './ownership.service.js';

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
    chunkId: r._id,
    documentId: r.documentId,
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
export async function keywordFallback({ topic, allowedDomains, topK, userId }) {
  const words = contentWords(topic, { dedupe: true, cap: 6 });
  // No meaningful keywords → honest miss beats false citation
  if (!words.length) return [];

  const minMatches = words.length >= 2 ? 2 : 1;

  const domainFilter = allowedDomains ? { domain: { $in: allowedDomains } } : {};

  // 1. Fast path: indexed keywords field (new ingest)
  const indexedQuery = domainFilter.domain
    ? { ...domainFilter, keywords: { $in: words } }
    : { keywords: { $in: words } };
  const indexedHits = await Knowledge.find({ $and: [indexedQuery, knowledgeScope(userId)] }).limit(topK * 5).lean();

  // 2. Legacy path: docs without keywords — bounded regex scan
  const legacyQuery = {
    $or: [
      { keywords: { $exists: false } },
      { keywords: { $size: 0 } },
    ],
    $and: [{ $or: words.map((w) => ({ chunk: new RegExp(`\\b${esc(w)}\\b`, "i") })) }],
    ...(domainFilter.domain ? { domain: domainFilter.domain } : {}),
  };
  const legacyHits = await Knowledge.find({ $and: [legacyQuery, knowledgeScope(userId)] }).limit(topK * 5).lean();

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
async function vectorSearch({ queryEmbedding, filter, topK }) {
  let results;
  try {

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
          filter,
        },
      },
      {
        $project: {
          chunk: 1,
          documentId: 1,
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


// Re-score the union of semantic and lexical candidates. Query terms in the
// latest turn outweigh generic matches to the debate title.
export function rerank(rows, topic, message, embedding, vectorScores, topK) {
  const keywords = text => contentWords(text, { dedupe: true, cap: 40 });
  const turn = keywords(message);
  const title = keywords(topic);
  const ranked = [];
  for (const row of rows) {
    const tokens = new Set(contentWords(row.chunk));
    const coverage = words => words.filter(w => tokens.has(w)).length / Math.max(words.length, 1);
    const lexical = coverage(turn) * 0.7 + coverage(title) * 0.3;
    let semantic = vectorScores.get(String(row._id)) || 0;
    if (embedding && row.embeddingModel === 'minilm' && row.embedding?.length === embedding.length) {
      const cosine = embedding.reduce((sum, x, i) => sum + x * row.embedding[i], 0);
      const similarity = (1 + cosine) / 2;
      if (similarity >= SCORE_THRESHOLD) semantic = similarity;
    }
    if (semantic || lexical) ranked.push({ ...row, score: semantic * 0.55 + lexical * 0.45 });
  }
  ranked.sort((a,b) => b.score - a.score);
  const docs = new Set();
  const leaders = [], rest = [];
  for (const row of ranked) {
    const id = String(row.documentId);
    (docs.has(id) ? rest : leaders).push(row);
    docs.add(id);
  }
  return toSources([...leaders, ...rest].slice(0, topK));
}

export async function retrieveContext({ topic, personalityId, userMessage = '', topK = 10, userId = null, documentId, documentIds }) {
  const ids = [...new Set((documentIds || (documentId ? [documentId] : [])).map(String))].map(objectId);
  const selected = ids.length > 0;
  if (selected) {
    if (!userId) throw httpError(401, 'Sign in to use private documents');
    const ready = await Document.countDocuments({ _id: { $in: ids }, ownerId: userId, status: 'ready' });
    if (ready !== ids.length) throw httpError(404, 'Selected document unavailable. Check your library.');
  }
  const scope = selected
    ? { ownerId: objectId(userId), documentId: { $in: ids }, visibility: { $in: ['private','public'] } }
    : knowledgeScope(userId);
  const domains = PERSONA_DOMAINS[personalityId] || ['general'];
  const filter = selected ? scope : { $and: [scope, { domain: { $in: domains } }] };
  const words = text => contentWords(text, { dedupe: true, cap: 40 });
  const turn = words(userMessage), title = words(topic);
  const query = (userMessage + ' ' + topic).slice(0, 1000);
  let embedding = null;
  let vectors = [];
  try {
    const vector = await embedText(query);
    if (getEmbeddingModel() === 'minilm') {
      embedding = vector;
      const search = await vectorSearch({ queryEmbedding: vector, filter, topK: topK * 3 });
      vectors = search.results || [];
      if (search.error) logger.warn({ event: 'rag.vector_unavailable' });
    }
  } catch { logger.warn({ event: 'rag.embedding_unavailable' }); }

  const candidateIds = new Set(vectors.map(v => String(v._id)));
  // Bound memory for large uploads and give every selected file a candidate pool.
  for (const id of selected ? ids : [null]) {
    const match = id ? { ...scope, documentId: id } : scope;
    const hits = await Knowledge.aggregate([
      { $match: { ...match, keywords: { $in: [...turn, ...title] } } },
      { $project: { rank: { $add: [
        { $multiply: [3, { $size: { $setIntersection: ['$keywords', turn] } }] },
        { $size: { $setIntersection: ['$keywords', title] } },
      ] } } },
      { $sort: { rank: -1, _id: 1 } }, { $limit: topK * 4 },
    ]);
    for (const hit of hits) candidateIds.add(String(hit._id));
  }
  if (!candidateIds.size && !selected) {
    const fallback = await keywordFallback({ topic, allowedDomains: null, topK, userId });
    for (const row of fallback) candidateIds.add(String(row.chunkId));
  }
  // Atlas can lag behind deletions. Always re-read authorized source rows.
  const rows = await Knowledge.find({ $and: [scope, { _id: { $in: [...candidateIds] } }] })
    .select('topic documentId source sourceUrl chunk embedding embeddingModel').lean();
  const scores = new Map(vectors.map(v => [String(v._id), v.score]));
  const sources = rerank(rows, topic, userMessage, embedding, scores, topK);
  logger.info({ event: 'rag.retrieve', tier: vectors.length ? 'hybrid' : 'keyword', sourcesCount: sources.length });
  return sources;
}
