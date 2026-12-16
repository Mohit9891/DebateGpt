// Shared text utilities: tokenizer, stopwords, chunk hashing, keyword extraction.
// Single source of truth so rag.service (query side) and knowledge.service (ingest side)
// always derive keywords the same way — otherwise indexed keyword search drifts match.

import crypto from "node:crypto";

export const STOPWORDS = new Set([
  "the", "and", "for", "are", "but", "not", "you", "all", "can", "had", "her",
  "was", "one", "our", "out", "has", "have", "will", "would", "there", "their",
  "what", "about", "which", "when", "make", "like", "into", "than", "them",
  "then", "some", "could", "should", "shall", "with", "that", "this", "from",
  "they", "been", "were", "being", "also", "more", "very", "just", "over",
  "such", "only", "other", "again", "once", "here", "when", "where",
  "why", "how", "because", "until", "while", "during", "before", "after",
]);

export function tokenizeWords(text = "") {
  return (text || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Content words: lowercase, alphanumeric, min length, stopwords removed.
 * Used for keyword-fallback matching AND for the ingested `keywords[]` field.
 */
export function contentWords(text, { minLength = 4, dedupe = false, cap = 0 } = {}) {
  let words = tokenizeWords(text).filter((w) => w.length >= minLength && !STOPWORDS.has(w));
  if (dedupe) words = [...new Set(words)];
  if (cap) words = words.slice(0, cap);
  return words;
}

/**
 * Stable hash of normalized chunk text — powers ingest dedup (unique sparse index)
 * and future resumeSessionFromChunk detection. Same chunk → same hash → skipped on re-ingest.
 */
export function chunkHash(text) {
  const normalized = (text || "").toLowerCase().replace(/\s+/g, " ").trim();
  return crypto.createHash("sha1").update(normalized).digest("hex");
}

/** Keyword list stored per chunk for indexed keyword-backend retrieval. */
export function deriveKeywords(text, cap = 40) {
  return contentWords(text, { dedupe: true, cap });
}
