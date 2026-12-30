import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { makeAvatarService } from '../services/avatar.service.js';

const router = Router();
const service = makeAvatarService({ apiKey: env.DID_API_KEY, defaultAgent: env.DID_AGENT_ID, agents: env.DID_PERSONA_AGENTS });
const input = z.object({ personaId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }).strict();
router.post('/sessions', requireAuth, rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5,
  keyGenerator: req => String(req.account._id),
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many avatar connections. Wait a few minutes before reconnecting.' },
}), async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { personaId } = input.parse(req.body);
    res.status(201).json(await service.createSession(personaId));
  } catch (error) {
    if (error.name === 'ZodError') return next(error);
    // Service errors are intentionally sanitized; don't log provider credentials.
    res.status(error.status || 502).json({ error: error.message });
  }
});
export default router;
