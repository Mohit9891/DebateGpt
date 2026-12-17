import mongoose from 'mongoose';
import Debate from '../models/Debate.js';
import User from '../models/User.js';
import { isDBConnected } from '../config/db.js';

export function validSessionId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function canAccessDebate(user, sessionId, debate) {
  // Once claimed, only the account may access a debate, not the old guest token.
  if (debate.userId) return String(debate.userId) === user?.sub;
  if (validSessionId(sessionId) && sessionId === debate.sessionId) return true;
  if (!user) return false;
  const account = await User.findById(user.sub);
  return Boolean(account?.sessionIds.includes(debate.sessionId));
}

export async function requireDebateAccess(req, res, next) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ error: 'Invalid debate ID' });
    if (!isDBConnected()) return res.status(503).json({ error: 'Database unavailable' });
    const debate = await Debate.findById(req.params.id);
    if (!debate || !(await canAccessDebate(req.user, req.header('X-Session-Id'), debate))) {
      return res.status(404).json({ error: 'Debate not found' });
    }
    req.debate = debate;
    next();
  } catch (error) { next(error); }
}
