import { Router } from "express";
import { z } from "zod";
import { validate } from "../middleware/validate.js";
import { aiLimiter } from "../middleware/rateLimit.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { isDBConnected } from "../config/db.js";
import Debate from "../models/Debate.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { createDebate, addUserMessage, getDebateWithMessages } from "../services/debate.service.js";
import { buildSummaryStats } from "../services/summary.service.js";
import { chatComplete } from "../services/groq.service.js";
import { buildSystemPrompt } from "../services/prompt.service.js";
import { requireDebateAccess, validSessionId } from '../middleware/debateAccess.js';
import { PERSONALITIES } from '../config/personalities.js';
import { ownedDebates } from '../services/ownership.service.js';
import { deleteOwnedDebate } from '../services/deletion.service.js';

import { modes, difficulties, roundTimes, formalRounds } from '../config/practice.js';

import { coach } from '../services/coach.service.js';

const router = Router();

// Attach req.user when a Bearer token is present (public routes stay open for guests)
router.use(optionalAuth);

// A terminal result means the transaction committed.
async function respond(req, res, status, generate) {
  if (req.get('Accept') !== 'application/x-ndjson') return res.status(status).json(await generate({}));
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  res.status(status).type('application/x-ndjson').set('Cache-Control', 'no-store').set('X-Accel-Buffering', 'no');
  const send = value => res.write(JSON.stringify(value) + '\n');
  try {
    const result = await generate({ signal: controller.signal, onDelta: delta => send({ delta }) });
    send({ result });
    res.end();
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!res.headersSent) throw error;
    send({ error: 'Reply interrupted. Retry to check whether it was saved.' });
    res.end();
  }
}

const createSchema = z.object({
  mode: z.enum(modes).optional(),
  difficulty: z.enum(difficulties).optional(),
  roundSeconds: z.number().int().refine(value => roundTimes.includes(value)).optional(),
  topic: z.string().trim().min(5, "Topic min 5 chars").max(200),
  documentIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(5).optional(),
  documentId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  openingArgument: z.string().trim().min(10, "Argument min 10 chars").max(2000),
  stance: z.enum(["for", "against"]),
  personalityId: z.union([z.enum(PERSONALITIES.map(p => p.id)), z.string().regex(/^custom-[a-f0-9]{24}$/)]),
});

const voiceLanguage = z.enum(['english', 'hindi', 'hinglish']).optional();
const messageSchema = z.object({
  language: voiceLanguage,
  replaceId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  content: z.string().trim().min(1).max(2000),
});

// True if the debate belongs to the logged-in user (directly or via linked guest session)
async function ownsDebate(user, debate) {
  if (!user || !debate) return false;
  if (debate.userId && debate.userId.toString() === user.sub) return true;
  const account = await User.findById(user.sub);
  return Boolean(account && account.sessionIds.includes(debate.sessionId));
}

// PUBLIC: legacy stateless proxy (try-a-debate without login)
const legacySchema = createSchema.omit({ openingArgument: true }).partial().extend({
  language: voiceLanguage,
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) })).min(1).max(100),
});
router.post("/", aiLimiter, validate(legacySchema), async (req, res, next) => {
  try {
    const { messages, topic, stance, personalityId } = req.body;
    if (!messages || !Array.isArray(messages)) return res.status(400).json({ error: "Invalid messages format." });
    if (personalityId?.startsWith('custom-')) return res.status(400).json({ error: 'Custom opponents require saved debates.' });
    const round = messages.filter(m => m.role === 'user').length;
    const { mode, difficulty } = req.body;
    if (mode === 'formal' && (round < 1 || round > formalRounds.length)) {
      return res.status(409).json({ error: 'A formal debate has three rounds.' });
    }
    const system = buildSystemPrompt({
      mode, difficulty, round, language: req.body.language,
      topic: topic || "general debate",
      stance: stance === "against" ? "against" : "for",
      personalityId: personalityId || "philosopher",
    });
    await respond(req, res, 200, async stream => ({
      ended: mode === 'formal' && round === formalRounds.length,
      reply: await chatComplete({ ...stream, system, messages: messages.slice(-20) })
    }));
  } catch (e) { next(e); }
});

// PUBLIC: create debate + first AI reply (stamps userId when logged in)
router.post("/create", aiLimiter, validate(createSchema), async (req, res, next) => {
  try {
    const sessionId = req.header("X-Session-Id");
    if (!validSessionId(sessionId)) return res.status(400).json({ error: 'A valid X-Session-Id UUID is required' });
    await respond(req, res, 201, stream => createDebate({ ...stream, sessionId, userId: req.user?.sub || null, requestKey: req.header('Idempotency-Key'), ...req.body }));
  } catch (e) { next(e); }
});

// LOGIN REQUIRED: history shows only your debates
router.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.json([]);
    const account = await User.findById(req.user.sub);
    if (!account) return res.status(401).json({ error: 'Account not found', loginRequired: true });
    const debates = await Debate.find(ownedDebates(account)).select('-turnToken -turnLeaseUntil').sort({ createdAt: -1 }).limit(100).lean();
    const counts = await Message.aggregate([{ $match: { debateId: { $in: debates.map(d => d._id) } } }, { $group: { _id: '$debateId', turns: { $sum: { $cond: [{ $eq: ['$role', 'user'] }, 1, 0] } }, messageCount: { $sum: 1 } } }]);
    res.json(debates.map(d => ({ ...d, turns: counts.find(c => String(c._id) === String(d._id))?.turns || 0, messageCount: counts.find(c => String(c._id) === String(d._id))?.messageCount || 0 })));
  } catch (e) { next(e); }
});

// PUBLIC: fetch transcript (needed mid-debate); summary/export stay protected
router.get("/:id", requireDebateAccess, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.status(503).json({ error: "DB not configured. Set MONGO_URI." });
    const data = await getDebateWithMessages(req.params.id);
    res.json(data);
  } catch (e) { next(e); }
});

// PUBLIC: continue debating without login
router.post("/:id/messages", requireDebateAccess, aiLimiter, validate(messageSchema), async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.status(503).json({ error: "DB not configured. Set MONGO_URI." });
    await respond(req, res, 200, stream => addUserMessage({ ...stream, language: req.body.language, replaceId: req.body.replaceId, debateId: req.params.id, content: req.body.content, userId: req.user?.sub || null, requestKey: req.header('Idempotency-Key') }));
  } catch (e) { next(e); }
});

// PUBLIC: ending just marks status; reading the summary requires login
router.post("/:id/end", requireDebateAccess, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.json({ ended: true, persisted: false });
    const debate = await Debate.findOneAndUpdate({ _id: req.params.id, $or: [{ turnToken: { $exists: false } }, { turnLeaseUntil: { $lte: new Date() } }] }, { $set: { status: 'ended' }, $unset: { turnToken: '', turnLeaseUntil: '' } });
    if (!debate) return res.status(409).json({ error: 'A reply is processing; wait before ending the debate.' });
    res.json({ ended: true });
  } catch (e) { next(e); }
});

router.post('/:id/coach', requireAuth, requireDebateAccess, aiLimiter, async (req, res) => {
  res.json(await coach(req.params.id, req.user.sub));
});

// LOGIN REQUIRED: argument summary
router.get("/:id/summary", requireAuth, requireDebateAccess, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.status(503).json({ error: "DB not configured. Set MONGO_URI." });
    const { debate, messages } = await getDebateWithMessages(req.params.id);
    if (!(await ownsDebate(req.user, debate))) return res.status(403).json({ error: "Not your debate.", loginRequired: true });
    const saved = await Debate.findOne({ _id: debate._id, userId: req.user.sub }).select('+coaching').lean();
    res.json({ ...buildSummaryStats({ debate, messages }), status: debate.status,
      coaching: saved?.coaching || null, canCoach: Boolean(saved) });
  } catch (e) { next(e); }
});

// LOGIN REQUIRED: export download
router.get("/:id/export", requireAuth, requireDebateAccess, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.status(503).json({ error: "DB not configured." });
    const { debate, messages } = await getDebateWithMessages(req.params.id);
    if (!(await ownsDebate(req.user, debate))) return res.status(403).json({ error: "Not your debate.", loginRequired: true });
    const lines = messages.map((m) => `[${m.createdAt.toISOString()}] ${m.role === "user" ? "You" : debate.persona?.name || debate.personalityId}: ${m.content}`);
    const safe = (debate.topic || "debate").replace(/[^\w\- ]+/g, "").slice(0, 30) || "debate";
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="debate-${safe}.txt"`);
    res.send(`Topic: ${debate.topic}\nStance: ${debate.stance}\n\n${lines.join("\n\n")}`);
  } catch (e) { next(e); }
});

export default router;

router.delete('/:id', requireAuth, requireDebateAccess, async (req, res, next) => {
  try {
    await deleteOwnedDebate(req.account, req.params.id);
    res.json({ deleted: true });
  } catch (error) { next(error); }
});
