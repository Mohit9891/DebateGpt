import { Router } from "express";
import { z } from "zod";
import { OAuth2Client } from "google-auth-library";
import { env, hasDB } from "../config/env.js";
import { validate } from "../middleware/validate.js";
import { requireAuth } from "../middleware/auth.js";
import { signToken } from "../middleware/auth.js";
import User from "../models/User.js";
import Debate from "../models/Debate.js";
import Feedback from "../models/Feedback.js";
import { validSessionId } from '../middleware/debateAccess.js';
import { ownedDebates } from '../services/ownership.service.js';
import { deleteAccount } from '../services/deletion.service.js';

import Document from '../models/Document.js';
import Message from '../models/Message.js';
import CollectionItem from '../models/CollectionItem.js';
import { Knowledge } from '../models/Knowledge.js';

const router = Router();
const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);

const googleSchema = z.object({
  idToken: z.string().min(10, "Missing Google credential"),
  sessionId: z.string().optional(),
});

// POST /api/auth/google { idToken, sessionId? } -> { token, user }
router.post("/google", validate(googleSchema), async (req, res, next) => {
  try {
    if (!hasDB()) return res.status(503).json({ error: "DB not configured. Set MONGO_URI to enable login." });
    if (!env.GOOGLE_CLIENT_ID) return res.status(500).json({ error: "GOOGLE_CLIENT_ID not configured on server." });

    const ticket = await googleClient.verifyIdToken({ idToken: req.body.idToken, audience: env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload?.email) return res.status(401).json({ error: "Invalid Google credential." });

    let user = await User.findOne({ googleId: payload.sub });
    if (!user) {
      user = await User.create({
        googleId: payload.sub,
        email: payload.email,
        name: payload.name || "",
        avatar: payload.picture || "",
        sessionIds: [],
      });
    } else {
      user.name = payload.name || user.name;
      user.avatar = payload.picture || user.avatar;
    }

    // Hybrid: link guest debates/feedback from this browser to the account
    const sessionId = req.body.sessionId || req.header("X-Session-Id");
    if (validSessionId(sessionId)) {
      if (!user.sessionIds.includes(sessionId)) user.sessionIds.push(sessionId);
      await Debate.updateMany({ sessionId, userId: null }, { $set: { userId: user._id } });
      await Feedback.updateMany({ sessionId, ownerId: null }, { $set: { ownerId: user._id } });
      await user.save();
    } else {
      await user.save();
    }

    const token = signToken(user);
    res.json({ token, user: { id: user._id, email: user.email, name: user.name, avatar: user.avatar, preferences: user.preferences } });
  } catch (e) {
    if (/wrong recipient|invalid/i.test(e.message || "")) return res.status(401).json({ error: "Google sign-in failed. Check OAuth Client ID." });
    next(e);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.sub);
    if (!user) return res.status(404).json({ error: "User not found" });
    const debateCount = await Debate.countDocuments(ownedDebates(user));
    const feedbackCount = await Feedback.countDocuments({ $or: [{ ownerId: user._id }, { ownerId: null, sessionId: { $in: user.sessionIds } }] });
    res.json({ user: { id: user._id, email: user.email, name: user.name, avatar: user.avatar, preferences: user.preferences }, stats: { debateCount, feedbackCount } });
  } catch (e) { next(e); }
});

export default router;

router.delete('/me', requireAuth, validate(z.object({ confirmation: z.literal('DELETE') })), async (req, res, next) => {
  try { await deleteAccount(req.user.sub); res.json({ deleted: true }); }
  catch (error) { next(error); }
});

router.post('/preferences', requireAuth, validate(z.object({
  reducedMotion: z.boolean(), voiceMode: z.boolean(),
})), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user.sub, { $set: { preferences: req.body } }, { returnDocument: 'after' });
  if (!user) return res.sendStatus(401);
  res.json(user.preferences);
});

router.get('/export', requireAuth, async (req, res) => {
  const { name, email, preferences, createdAt, _id: ownerId } = req.account;
  const debates = await Debate.find(ownedDebates(req.account)).select('-turnToken -turnLeaseUntil -sessionId +coaching').lean();
  const messages = await Message.find({ debateId: { $in: debates.map(d => d._id) } }).sort({ createdAt: 1, _id: 1 }).lean();
  const documents = await Document.find({ ownerId }).lean();
  const passages = await Knowledge.find({ ownerId }).select('-embedding -chunkHash -keywords').lean();
  const saved = await CollectionItem.find({ ownerId }).lean();
  const feedback = await Feedback.find({ $or: [{ ownerId }, { ownerId: null, sessionId: { $in: req.account.sessionIds } }] }).select('-sessionId').lean();
  res.set('Cache-Control', 'no-store').json({
    profile: { name, email, preferences, createdAt, personas: req.account.personas }, debates, messages, documents, passages, saved, feedback,
  });
});
