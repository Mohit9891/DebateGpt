import express from "express";
import multer from "multer";
import { z } from "zod";
import { Knowledge } from "../models/Knowledge.js";
import {
  ingestDocument,
  seedFromWikipedia,
  getKnowledgeStats,
  ingestPdfBuffer,
  purgeKnowledge,
} from "../services/knowledge.service.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { isDBConnected } from '../config/db.js';
import { aiLimiter } from '../middleware/rateLimit.js';

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!isDBConnected()) return res.status(503).json({ error: 'Database unavailable' });
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
});

const VALID_DOMAINS = ["science", "law", "economics", "philosophy", "health", "general"];

const ingestSchema = z.object({
  text: z.string().trim().min(50).max(500000),
  topic: z.string().trim().min(1).max(200),
  domain: z.enum(["science", "law", "economics", "philosophy", "health", "general"]),
  source: z.string().min(1),
  sourceUrl: z.string().url(),
  personaRelevance: z.array(z.string()).optional(),
});

const seedSchema = z.object({
  topic: z.string().min(1),
  domain: z.enum(["science", "law", "economics", "philosophy", "health", "general"]),
  personaRelevance: z.array(z.string()).optional(),
});

router.post("/ingest", aiLimiter, async (req, res, next) => {
  try {
    const data = ingestSchema.parse(req.body);
    const result = await ingestDocument(data);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.post("/seed", aiLimiter, async (req, res, next) => {
  try {
    const data = seedSchema.parse(req.body);
    const result = await seedFromWikipedia(data);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const stats = await getKnowledgeStats();
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

// PDF ingestion — multipart form-data:
// pdf (file), topic (string), domain (string), source (string, optional), personaRelevance (comma-separated, optional)
router.post("/ingest-pdf", aiLimiter, upload.single("pdf"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No PDF uploaded. Send multipart field 'pdf'." });
    if (req.file.mimetype !== "application/pdf" || !req.file.buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
      return res.status(400).json({ error: `Wrong file type: ${req.file.mimetype}. Only PDF allowed.` });
    }

    const fields = z.object({
      topic: z.string().trim().min(1).max(200),
      domain: z.enum(VALID_DOMAINS),
      source: z.string().trim().min(1).max(120).optional(),
      personaRelevance: z.string().max(300).optional(),
    }).parse(req.body);
    const topic = fields.topic;
    const domain = fields.domain;
    if (!topic) return res.status(400).json({ error: "topic is required" });
    if (!VALID_DOMAINS.includes(domain)) {
      return res.status(400).json({ error: `domain must be one of: ${VALID_DOMAINS.join(", ")}` });
    }

    const source = fields.source || "PDF document";
    const personaRelevance = (fields.personaRelevance || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const result = await ingestPdfBuffer({
      buffer: req.file.buffer,
      topic,
      domain,
      source,
      personaRelevance,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// Purge knowledge — use before re-seeding after an embedding-model switch
// (old vectors are incompatible with new-model vectors). Optional ?domain=health
router.delete("/purge", requireAdmin, async (req, res, next) => {
  try {
    const domainParam = req.query.domain ? String(req.query.domain).trim() : "";
    if (domainParam && !VALID_DOMAINS.includes(domainParam)) {
      return res.status(400).json({ error: `domain must be one of: ${VALID_DOMAINS.join(", ")}` });
    }
    const result = await purgeKnowledge({ domain: domainParam || null });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
