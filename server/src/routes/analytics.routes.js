import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { isDBConnected } from "../config/db.js";
import Debate from "../models/Debate.js";
import Message from "../models/Message.js";
import Feedback from "../models/Feedback.js";
import User from "../models/User.js";
import { ownedDebates } from '../services/ownership.service.js';

const router = Router();

// LOGIN REQUIRED: personal analytics dashboard data
router.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) return res.json({ debates: 0, messages: 0, avgRating: null, byPersonality: [] });
    const account = await User.findById(req.user.sub);
    if (!account) return res.status(401).json({ error: 'Account not found', loginRequired: true });
    const sessionIds = account?.sessionIds || [];
    const match = ownedDebates(account);

    const debates = await Debate.find(match).sort({ createdAt: -1 });
    const debateIds = debates.map((d) => d._id);
    const messageCount = debateIds.length ? await Message.countDocuments({ debateId: { $in: debateIds } }) : 0;
    const feedbackAgg = await Feedback.aggregate([
      { $match: { $or: [{ ownerId: account._id }, { ownerId: null, sessionId: { $in: sessionIds } }] } },
      { $group: { _id: null, avgRating: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    const byPersonality = await Debate.aggregate([
      { $match: match },
      { $group: { _id: "$personalityId", count: { $sum: 1 }, name: { $last: '$persona.name' } } },
      { $sort: { count: -1 } },
    ]);

    const progress = await Debate.find({ userId: account._id, 'coaching.score': { $exists: true } })
      .select('topic +coaching').sort({ 'coaching.createdAt': -1 }).limit(10).lean();
    res.json({
      coaching: progress.map(d => ({ id: d._id, topic: d.topic, score: d.coaching.score, date: d.coaching.createdAt })),
      debates: debates.length,
      messages: messageCount,
      ended: debates.filter((d) => d.status === "ended").length,
      feedbackCount: feedbackAgg[0]?.count || 0,
      avgRating: feedbackAgg[0]?.avgRating ? Number(feedbackAgg[0].avgRating.toFixed(1)) : null,
      byPersonality,
      recent: debates.slice(0, 5).map((d) => ({ id: d._id, topic: d.topic, personalityId: d.personalityId, status: d.status, createdAt: d.createdAt })),
    });
  } catch (e) { next(e); }
});

export default router;
