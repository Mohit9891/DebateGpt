import express from "express";
import multer from "multer";
import { z } from "zod";
import { Knowledge } from "../models/Knowledge.js";
import { seedFromWikipedia, getKnowledgeStats } from "../services/knowledge.service.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { isDBConnected } from '../config/db.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import { processDocument, deleteDocumentData } from '../services/document.service.js';
import { guardAccount, objectId, httpError } from '../services/ownership.service.js';

import { enqueue } from '../services/jobs.js';
const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!isDBConnected()) return res.status(503).json({ error: 'Database unavailable' });
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 8, fieldSize: 4096 },
});

const VALID_DOMAINS = ["science", "law", "economics", "philosophy", "health", "general"];

const ingestSchema = z.object({
  text: z.string().trim().min(50).refine(value => Buffer.byteLength(value) <= 5 * 1024 * 1024, 'Text exceeds 5 MB'),
  topic: z.string().trim().min(1).max(200),
  domain: z.enum(["science", "law", "economics", "philosophy", "health", "general"]),
  source: z.string().trim().min(1).max(200),
  sourceUrl: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),
  personaRelevance: z.array(z.string().max(80)).max(20).optional(),
});

const seedSchema = z.object({
  topic: z.string().trim().min(1).max(180),
  domain: z.enum(["science", "law", "economics", "philosophy", "health", "general"]),
  personaRelevance: z.array(z.string().max(80)).max(20).optional(),
});

router.post("/ingest", aiLimiter, async (req, res, next) => {
  try {
    const data = ingestSchema.parse(req.body);
    res.status(202).json(await enqueue(req.user.sub, data.source, data));
  } catch (err) {
    next(err);
  }
});

router.post("/seed", aiLimiter, async (req, res, next) => {
  try {
    const data = seedSchema.parse(req.body);
    const result = await processDocument(req.user.sub, { name: `Wikipedia: ${data.topic}`, topic: data.topic, domain: data.domain }, context => seedFromWikipedia({ ...data, ...context }));
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const stats = await getKnowledgeStats(req.user.sub);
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

    res.status(202).json(await enqueue(req.user.sub, req.file.originalname.slice(0, 200), { topic, domain, source, personaRelevance, buffer: req.file.buffer }));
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
    // Bulk deletion is no longer safe now that knowledge has document owners.
    res.status(409).json({ error: 'Use per-document deletion. Bulk purge is disabled for owned knowledge.' });
  } catch (err) {
    next(err);
  }
});

export default router;

router.get('/documents', async (req, res, next) => {
  try { res.json(await Document.find({ ownerId: req.user.sub }).sort({ createdAt: -1 }).lean()); }
  catch (error) { next(error); }
});

router.get('/documents/:id', async (req, res, next) => {
  try {
    const document = await Document.findOne({ _id: objectId(req.params.id), ownerId: req.user.sub }).lean();
    if (!document) throw httpError(404, 'Document not found');
    const chunks = await Knowledge.find({ documentId: document._id, ownerId: req.user.sub }).select('chunk source sourceUrl topic').sort({ _id: 1 }).limit(200).lean();
    res.json({ document, chunks });
  } catch (error) { next(error); }
});

router.delete('/documents/:id', async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    await mongoose.connection.transaction(async session => {
      await guardAccount(req.user.sub, session);
      const document = await Document.findOne({ _id: id, ownerId: req.user.sub }).session(session);
      if (!document) throw httpError(404, 'Document not found');
      await deleteDocumentData([id], session);
    });
    res.json({ deleted: true });
  } catch (error) { next(error); }
});
