import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Operation from '../models/Operation.js';
import { httpError, guardAccount } from './ownership.service.js';

export async function reserveOperation({ scope, key, payload, ownerId, debateId }) {
  // These unique indexes are correctness requirements, not optional optimizations.
  await Operation.init();
  if (!key || !/^[\w-]{16,128}$/.test(key)) throw httpError(400, 'Idempotency-Key (16–128 letters, numbers, dashes or underscores) is required');
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const token = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + 180000);
  try {
    let operation;
    await mongoose.connection.transaction(async session => {
      await guardAccount(ownerId, session);
      [operation] = await Operation.create([{ scope, key, fingerprint, token, leaseUntil, ownerId, debateId }], { session });
    });
    return operation;
  } catch (error) { if (error.code !== 11000) throw error; }
  const previous = await Operation.findOne({ scope, key });
  if (!previous || previous.fingerprint !== fingerprint) throw httpError(409, 'This request key belongs to different input');
  if (previous.state === 'done') return previous;
  const acquired = await Operation.findOneAndUpdate({ _id: previous._id, state: 'pending', leaseUntil: { $lte: new Date() } }, { $set: { token, leaseUntil } }, { returnDocument: 'after' });
  if (!acquired) throw httpError(409, 'This request is already processing. Retry with the same key shortly.');
  return acquired;
}

export async function finishOperation(operation, result, session, debateId) {
  const written = await Operation.updateOne({ _id: operation._id, token: operation.token, state: 'pending' }, { $set: { state: 'done', result, ...(debateId ? { debateId } : {}) } }, { session });
  if (!written.matchedCount) throw httpError(409, 'Request lease expired; retry with the same key');
}

export async function releaseOperation(operation) {
  await Operation.updateOne({ _id: operation._id, token: operation.token, state: 'pending' }, { $set: { leaseUntil: new Date(0) } });
}
