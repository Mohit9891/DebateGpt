import mongoose from "mongoose";

const knowledgeSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', index: true },
    visibility: { type: String, enum: ['private', 'public'], default: 'private' },
    chunk: {
      type: String,
      required: true,
      trim: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    domain: {
      type: String,
      required: true,
      enum: [
        "science",
        "law",
        "economics",
        "philosophy",
        "health",
        "general",
      ],
      index: true,
    },
    source: {
      type: String,
      required: true,
      trim: true,
    },
    sourceUrl: {
      type: String,
      required: false,
      default: "",
      trim: true,
    },
    embedding: {
      type: [Number],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length === 384 && v.every(Number.isFinite),
        message: "Embedding must be a 384-dim vector (local all-MiniLM-L6-v384)",
      },
    },
    personaRelevance: {
      type: [String],
      default: [],
    },
    // Which engine produced the embedding — "minilm" | "hash". Critical for safe
    // re-embedding: vectors from different models live in incompatible spaces.
    embeddingModel: {
      type: String,
      enum: ["minilm", "hash"],
      default: "hash",
    },
    // sha1 of normalized chunk text — unique sparse index makes re-ingest idempotent
    // (same chunk → same hash → insert skipped, no duplicates on re-seeding)
    chunkHash: {
      type: String,
    },
    // Indexed content-word list for fast keyword-fallback retrieval
    // (replaces slow regex $or scans over `chunk`)
    keywords: {
      type: [String],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

knowledgeSchema.index({ topic: 1, domain: 1 });
knowledgeSchema.index({ ownerId: 1, documentId: 1 });
knowledgeSchema.index({ domain: 1, personaRelevance: 1 });
knowledgeSchema.index({ documentId: 1, keywords: 1 });
knowledgeSchema.index({ keywords: 1 });
knowledgeSchema.index({ domain: 1, keywords: 1 });
knowledgeSchema.index({ chunkHash: 1 }, { unique: true, sparse: true });

export const Knowledge = mongoose.model("Knowledge", knowledgeSchema);
