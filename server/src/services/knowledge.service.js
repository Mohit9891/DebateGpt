import { Knowledge } from "../models/Knowledge.js";
import { embedTexts, getEmbeddingModel } from "./embedding.service.js";
import { PDFParse } from "pdf-parse";
import { chunkHash, deriveKeywords } from "../utils/textUtils.js";
import { logger } from "../utils/logger.js";
import { storeDocumentChunks } from './document.service.js';
import { knowledgeScope } from './ownership.service.js';

const MAX_WORDS = 400;
const OVERLAP_WORDS = 50;

// Fetch with timeout + one retry — Wikipedia/URL seeding must not hang or die on
// a single transient failure. (Production hardening of the ingest adapters.)
async function fetchRetry(url, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetch(url, { signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      if (attempt === retries) throw err;
      logger.warn({ event: "ingest.fetch_retry", attempt: attempt + 1, url });
    }
  }
}

/**
 * Builds the final Knowledge document: chunk hash (dedup), keywords (indexed
 * keyword retrieval) and embeddingModel (detect stale/mismatched vectors).
 */
function buildDoc({ chunk, topic, domain, source, sourceUrl, personaRelevance, embedding }, suffix = {}) {
  return {
    chunk,
    topic,
    domain,
    source,
    sourceUrl,
    embedding,
    personaRelevance,
    // Scope deduplication to provenance, domain and engine. Identical passages
    // in different sources must not erase each other's attribution.
    chunkHash: chunkHash(JSON.stringify([domain, topic, source, sourceUrl || '', getEmbeddingModel(), chunk])),
    keywords: deriveKeywords(`${topic} ${chunk}`, 0),
    embeddingModel: getEmbeddingModel(),
    ...suffix,
  };
}

/**
 * Idempotent insert: same chunk text → same chunkHash → unique sparse index
 * blocks the duplicate. ordered:false lets the non-duplicates insert anyway.
 * Returns how many actually stored vs how many were skipped as duplicates.
 */
export async function insertDedupe(docs) {
  // Validate before unordered insertion so invalid documents cannot be silently skipped.
  await Promise.all(docs.map(doc => new Knowledge(doc).validate()));
  try {
    const stored = await Knowledge.insertMany(docs, { ordered: false });
    return { stored: stored.length, skipped: docs.length - stored.length };
  } catch (err) {
    const errors = err.writeErrors || [];
    if (errors.length && errors.every(e => e.code === 11000) && !err.writeConcernErrors?.length && !err.result?.getWriteConcernError?.()) {
      const stored = err.result?.insertedCount ?? err.insertedDocs?.length;
      if (!Number.isInteger(stored)) throw err;
      logger.info({ event: "ingest.dedupe_skipped", duplicates: docs.length - stored });
      return { stored, skipped: docs.length - stored };
    }
    throw err;
  }
}

export function chunkText(text, maxWords = MAX_WORDS, overlap = OVERLAP_WORDS) {
  if (!Number.isInteger(maxWords) || !Number.isInteger(overlap) || maxWords <= 0 || overlap < 0 || overlap >= maxWords) {
    throw new RangeError('Chunk overlap must be non-negative and smaller than chunk size');
  }
  if (!text.trim()) return [];
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return [text];

  const chunks = [];
  let start = 0;

  while (start < words.length) {
    const end = Math.min(start + maxWords, words.length);
    const chunk = words.slice(start, end).join(" ");
    chunks.push(chunk);

    if (end >= words.length) break;
    start = end - overlap;
  }

  return chunks;
}

export async function ingestDocument({ text, topic, domain, source, sourceUrl, personaRelevance = [], ownerId, documentId, visibility = 'private' }) {
  const chunks = chunkText(text);
  const embeddings = await embedTexts(chunks);

  const docs = chunks.map((chunk, i) =>
    buildDoc({ chunk, topic, domain, source, sourceUrl, personaRelevance, embedding: embeddings[i] }, { ownerId, documentId, visibility, chunkHash: chunkHash(`${documentId}:${i}:${chunk}`) })
  );

  if (documentId) return storeDocumentChunks(docs, { ownerId, documentId, visibility });
  const { stored, skipped } = await insertDedupe(docs);
  return { chunks: stored, skipped };
}

export async function seedFromWikipedia({ topic, domain, personaRelevance = [], ...context }) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic)}`;
  const response = await fetchRetry(url);
  if (!response.ok) throw new Error(`Wikipedia fetch failed: ${response.status}`);

  const data = await response.json();
  const text = data.extract || data.description || "";
  if (!text) throw new Error("No extract found for topic");

  return ingestDocument({
    text,
    ...context,
    topic,
    domain,
    source: "Wikipedia",
    sourceUrl: data.content_urls?.desktop?.page || url,
    personaRelevance,
  });
}

export async function seedFromUrl({ url, domain, topic, personaRelevance = [] }) {
  const response = await fetchRetry(url);
  if (!response.ok) throw new Error(`URL fetch failed: ${response.status}`);

  const html = await response.text();
  const text = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return ingestDocument({
    text,
    topic,
    domain,
    source: "Custom URL",
    sourceUrl: url,
    personaRelevance,
  });
}

export async function getKnowledgeStats(userId) {
  const scope = knowledgeScope(userId);
  const total = await Knowledge.countDocuments(scope);
  const byDomain = await Knowledge.aggregate([
    { $match: scope },
    { $group: { _id: "$domain", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  // Which embedding engines produced the stored vectors — a mixed split is the
  // signal that a re-embed is due (e.g. old hash vectors alongside new minilm ones).
  const byEmbeddingModel = await Knowledge.aggregate([
    { $match: scope },
    { $group: { _id: "$embeddingModel", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  return { total, byDomain, byEmbeddingModel };
}

// Purge knowledge — re-seeding after an embedding-model switch (hash → minilm)
// must delete mismatched vectors first. Optional domain filter.
export async function purgeKnowledge({ domain = null } = {}) {
  const filter = domain ? { domain } : {};
  const result = await Knowledge.deleteMany(filter);
  return { deleted: result.deletedCount, domain: domain ?? "all" };
}

// PDF ingestion: extract per-page text → chunk → embed → store
// Source label: who wrote/provided the PDF (e.g. "WHO Report 2024")
export async function ingestPdfBuffer({ buffer, topic, domain, source = "PDF document", sourceUrl = "", personaRelevance = [], ownerId, documentId, visibility = 'private' }) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const pages = (result.pages || [])
      .map((p) => ({ num: p.num, text: (p.text || "").replace(/\s+/g, " ").trim() }));
    if (pages.some(page => page.text.length < 25)) {
      const { recoverScans } = await import('./ocr.js');
      await recoverScans(parser, pages);
    }

    // Chunk per-page, tagging each chunk with its page number in the source label
    const docs = [];
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
      const pageText = pages[pageIndex].text;
      const chunks = chunkText(pageText, 300, 50).filter((c) => c.trim().length >= 25);
      if (!chunks.length) continue;
      const embeddings = await embedTexts(chunks);
      chunks.forEach((chunk, i) => {
        docs.push(
          buildDoc({
            chunk,
            topic,
            domain,
            source: `${source} (p.${pages[pageIndex].num})${pages[pageIndex].ocr ? " [OCR]" : ""}`,
            sourceUrl: sourceUrl || "",
            personaRelevance,
            embedding: embeddings[i],
          }, { ownerId, documentId, visibility, chunkHash: chunkHash(`${documentId}:${pages[pageIndex].num}:${i}:${chunk}`) })
        );
      });
    }

    if (!docs.length) throw Object.assign(new Error("Pages too short to chunk"), { status: 400 });
    if (documentId) return storeDocumentChunks(docs, { ownerId, documentId, visibility }, result.total);
    const { stored, skipped } = await insertDedupe(docs);
    return { chunks: stored, skipped, pages: result.total };
  } finally {
    await parser.destroy().catch(() => {});
  }
}
