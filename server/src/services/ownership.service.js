import mongoose from 'mongoose';
import User from '../models/User.js';

export const httpError = (status, message) => Object.assign(new Error(message), { status });
export const objectId = value => {
  if (!mongoose.isObjectIdOrHexString(value)) throw httpError(400, 'Invalid ID');
  return new mongoose.Types.ObjectId(value);
};

// Legacy rows without explicit visibility are intentionally not public.
export function knowledgeScope(userId) {
  const publicScope = { visibility: 'public' };
  return userId ? { $or: [publicScope, { visibility: 'private', ownerId: objectId(userId) }] } : publicScope;
}

// A real write makes an account deletion conflict with in-flight mutations.
// Retried transactions re-check existence, so deleted accounts cannot recreate data.
export async function guardAccount(userId, session) {
  if (!userId) return;
  const result = await User.updateOne({ _id: userId }, { $inc: { writeVersion: 1 } }, { session });
  if (!result.matchedCount) throw httpError(401, 'Account no longer exists');
}

export function ownedDebates(account) {
  return { $or: [{ userId: account._id }, { userId: null, sessionId: { $in: account.sessionIds || [] } }] };
}
