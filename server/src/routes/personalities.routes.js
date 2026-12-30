import { Router } from "express";
import { PERSONALITIES } from "../config/personalities.js";

const router = Router();

// Public list — never leak full system prompts
router.get("/", (req, res) => {
  res.json(PERSONALITIES.map(({ id, emoji, name }) => ({ id, emoji, name })));
});

import { z } from 'zod';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { objectId, httpError } from '../services/ownership.service.js';

const profile = z.object({
  name: z.string().trim().min(2).max(48),
  expertise: z.string().trim().min(3).max(120),
  tone: z.enum(['Supportive', 'Direct', 'Skeptical', 'Curious']),
  style: z.enum(['Evidence first', 'First principles', 'Real-world examples', 'Ethical trade-offs']),
}).strict();

router.post('/mine', requireAuth, async (req, res) => {
  const persona = profile.parse(req.body);
  const account = await User.findByIdAndUpdate(req.user.sub, { $push: { personas: persona } }, { returnDocument: 'after' });
  if (!account) throw httpError(401, 'Account unavailable');
  res.status(201).json(account.personas.at(-1));
});

router.post('/mine/:id', requireAuth, async (req, res) => {
  const id = objectId(req.params.id);
  const result = await User.updateOne({ _id: req.user.sub, 'personas._id': id },
    { $set: { 'personas.$': { ...profile.parse(req.body), _id: id } } });
  if (!result.matchedCount) throw httpError(404, 'Persona not found');
  res.json({ updated: true });
});

router.delete('/mine/:id', requireAuth, async (req, res) => {
  const id = objectId(req.params.id);
  const result = await User.updateOne({ _id: req.user.sub, 'personas._id': id }, { $pull: { personas: { _id: id } } });
  if (!result.matchedCount) throw httpError(404, 'Persona not found');
  res.json({ deleted: true });
});

export default router;
