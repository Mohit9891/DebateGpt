import { selectEvidence } from './evidence.js';
import { formalRounds } from '../config/practice.js';
import mongoose from 'mongoose';
import Debate from '../models/Debate.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import { Knowledge } from '../models/Knowledge.js';
import { buildSystemPrompt } from './prompt.service.js';
import { chatComplete } from './groq.service.js';
import { retrieveContext } from './rag.service.js';
import { isDBConnected } from '../config/db.js';
import { guardAccount, httpError, knowledgeScope } from './ownership.service.js';
import { reserveOperation, finishOperation, releaseOperation } from './operation.service.js';

export async function recentHistory(debateId, content, replaceId, openingArgument) {
  const rows = await Message.find({ debateId }).sort({ createdAt: -1, _id: -1 }).limit(19);
  if (replaceId) {
    if (rows[0]?.role !== 'assistant' || String(rows[0]._id) !== replaceId ||
        rows[1]?.role !== 'user' || rows[1].content !== content)
      throw httpError(409, 'Only the most recent reply can be regenerated');
    rows.splice(0, 2);
  }
  // Preserve the opening position when the rolling context window fills up.
  if (openingArgument && rows.length === (replaceId ? 17 : 19)) {
    rows.splice(18);
    rows.push({ role: 'user', content: openingArgument });
  }
  return [...rows.reverse().map(m => ({ role: m.role, content: m.content })), { role: 'user', content }];
}

async function numberedSources(retrieve, query) {
  const rows = await retrieve(query);
  return selectEvidence(rows);
}

async function validateSources(sources, userId, session) {
  if (!sources.length) return;
  const ids = sources.map(s => s.chunkId);
  const chunks = await Knowledge.find({ $and: [{ _id: { $in: ids } }, knowledgeScope(userId)] }).session(session);
  if (chunks.length !== new Set(ids.map(String)).size) throw httpError(409, 'A source was removed during generation. Retry this request.');
  const documentIds = [...new Set(chunks.map(c => c.documentId?.toString()).filter(Boolean))];
  // Coordinate with source deletion/publication changes during generation.
  for (const id of documentIds) {
    const touched = await Document.updateOne({ _id: id, status: 'ready' }, { $inc: { writeVersion: 1 } }, { session });
    if (!touched.matchedCount) throw httpError(409, 'A source is no longer available');
  }
}

// The provider call is outside the transaction. Unique operations + DB leases
// prevent duplicate writes across processes; fencing tokens reject stale workers.
export function makeDebateService({ complete = chatComplete, retrieve = retrieveContext } = {}) {
  return {
    async createDebate({ sessionId, userId = null, topic, openingArgument, stance, personalityId, mode, difficulty, roundSeconds, requestKey, documentId, documentIds, signal, onDelta }) {
      if (documentIds && documentId) throw httpError(400, 'Choose one document selection format');
      const payload = { topic, openingArgument, stance, personalityId, documentId, documentIds, mode, difficulty, roundSeconds };
      const custom = personalityId.startsWith('custom-');
      if (custom && !userId) throw httpError(401, 'Sign in to use a custom opponent');
      if (!isDBConnected()) {
        if (custom) throw httpError(503, 'Custom opponent unavailable');
        if (documentId || documentIds) throw httpError(503, 'Document unavailable');
        const reply = await complete({ signal, onDelta, system: buildSystemPrompt(payload), messages: [{ role: 'user', content: openingArgument }] });
        return { debateId: null, reply, persisted: false, sources: [] };
      }
      const operation = await reserveOperation({ scope: `create:${userId || sessionId}`, key: requestKey, payload, ownerId: userId });
      if (operation.state === 'done') {
        if (operation.result?.deleted) throw httpError(410, 'This debate has been deleted');
        return operation.result;
      }
      try {
        if (custom) {
          const account = await User.findById(userId).select('personas');
          const profile = account?.personas.id(personalityId.slice(7));
          if (!profile) throw httpError(404, 'Custom opponent unavailable');
          payload.persona = { ...profile.toObject(), id: personalityId,
            description: profile.tone + ' / ' + profile.expertise + ' / ' + profile.style };
        }
        const sources = await numberedSources(retrieve, { topic, personalityId, userMessage: openingArgument, userId, documentId, documentIds });
        const reply = await complete({ signal, onDelta, system: buildSystemPrompt({ ...payload, ragContext: sources }), messages: [{ role: 'user', content: openingArgument }] });
        let result;
        await mongoose.connection.transaction(async session => {
          signal?.throwIfAborted();
          await guardAccount(userId, session);
          await validateSources(sources, userId, session);
          const [debate] = await Debate.create([{ ...payload, title: topic.length > 70 ? topic.slice(0, 67).trimEnd() + "..." : topic, sessionId, userId }], { session });
          await Message.insertMany([
            { debateId: debate._id, role: 'user', content: openingArgument },
            { debateId: debate._id, role: 'assistant', content: reply, sources },
          ], { session });
          result = { debateId: debate._id, reply, persisted: true, sources };
          await finishOperation(operation, result, session, debate._id);
        });
        return result;
      } catch (error) { await releaseOperation(operation); throw error; }
    },

    async addUserMessage({ debateId, content, userId = null, requestKey, replaceId, language, signal, onDelta }) {
      const operation = await reserveOperation({ scope: `turn:${debateId}`, key: requestKey, payload: { content, replaceId, language }, ownerId: userId, debateId });
      if (operation.state === 'done') return operation.result;
      try {
        const debate = await Debate.findOneAndUpdate({ _id: debateId, status: 'active', $or: [{ turnToken: { $exists: false } }, { turnLeaseUntil: { $lte: new Date() } }] }, { $set: { turnToken: operation.token, turnLeaseUntil: new Date(Date.now() + 180000) } }, { returnDocument: 'after' });
        if (!debate) throw httpError(409, 'Debate is closed or another reply is in progress');
        const messages = await recentHistory(debateId, content, replaceId, debate.openingArgument);
        const round = messages.filter(message => message.role === 'user').length;
        const ended = debate.mode === 'formal' && round === formalRounds.length;
        if (debate.mode === 'formal' && round > formalRounds.length) throw httpError(409, 'Formal debate completed');
        // A guest cannot acquire access to private documents by continuing an old debate.
        const sources = await numberedSources(retrieve, { topic: debate.topic, personalityId: debate.personalityId, userMessage: content, userId, documentId: debate.documentId, documentIds: debate.documentIds });
        const reply = await complete({ signal, onDelta, system: buildSystemPrompt({ topic: debate.topic, stance: debate.stance, personalityId: debate.personalityId, persona: debate.persona, mode: debate.mode, difficulty: debate.difficulty, round, language, ragContext: sources }), messages });
        const result = { reply, sources, ended };
        await mongoose.connection.transaction(async session => {
          signal?.throwIfAborted();
          await guardAccount(userId, session);
          await validateSources(sources, userId, session);
          const unlocked = await Debate.updateOne({ _id: debateId, status: 'active', turnToken: operation.token, userId: userId ? { $in: [null, userId] } : null }, { ...(ended ? { $set: { status: 'ended' } } : {}), $unset: { turnToken: '', turnLeaseUntil: '' } }, { session });
          if (!unlocked.matchedCount) throw httpError(409, 'Debate changed during generation; retry with the same key');
          if (replaceId) {
            const saved = await Message.updateOne({ _id: replaceId, debateId, role: 'assistant' },
              { $set: { content: reply, sources } }, { session, runValidators: true });
            if (!saved.matchedCount) throw httpError(409, 'Reply no longer available');
          } else await Message.insertMany([{ debateId, role: 'user', content }, { debateId, role: 'assistant', content: reply, sources }], { session });
          await finishOperation(operation, result, session);
        });
        return result;
      } catch (error) {
        await Debate.updateOne({ _id: debateId, turnToken: operation.token }, { $unset: { turnToken: '', turnLeaseUntil: '' } });
        await releaseOperation(operation);
        throw error;
      }
    },
  };
}
export const { createDebate, addUserMessage } = makeDebateService();

export async function getDebateWithMessages(debateId) {
  const debate = await Debate.findById(debateId).select('-turnToken -turnLeaseUntil');
  if (!debate) throw httpError(404, 'Debate not found');
  const messages = await Message.find({ debateId }).sort({ createdAt: 1, _id: 1 });
  return { debate, messages };
}
