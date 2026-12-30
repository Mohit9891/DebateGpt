import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import User from '../models/User.js';
import { isDBConnected } from '../config/db.js';

export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), email: user.email }, env.JWT_SECRET, { expiresIn: "30d" });
}

// Optional: attaches req.user if a valid Bearer token is present, never rejects
export async function optionalAuth(req, res, next) {
  const header = req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next();
  try {
    req.user = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.', loginRequired: true });
  }
  if (!isDBConnected()) return res.status(503).json({ error: 'Database unavailable' });
  try {
    const account = await User.findById(req.user.sub);
    if (!account) return res.status(401).json({ error: 'Account no longer exists', loginRequired: true });
    req.account = account;
  } catch (error) { return next(error); }
  next();
}

// Required: rejects guests with 401
export async function requireAuth(req, res, next) {
  if (req.account) return next();
  const header = req.header("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Login required", loginRequired: true });
  try {
    req.user = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: "Session expired. Please login again.", loginRequired: true });
  }
  if (!isDBConnected()) return res.status(503).json({ error: 'Database unavailable' });
  try {
    const account = await User.findById(req.user.sub);
    if (!account) return res.status(401).json({ error: 'Account no longer exists', loginRequired: true });
    req.account = account;
    next();
  } catch (error) { next(error); }
}

export function requireAdmin(req, res, next) {
  const admins = env.ADMIN_USER_IDS.split(',').map(id => id.trim()).filter(Boolean);
  if (!req.user || !admins.includes(req.user.sub)) return res.status(403).json({ error: 'Administrator access required' });
  next();
}
