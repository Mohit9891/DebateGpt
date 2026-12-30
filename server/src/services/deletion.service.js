import mongoose from 'mongoose';
import Debate from '../models/Debate.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import Feedback from '../models/Feedback.js';
import Document from '../models/Document.js';
import CollectionItem from '../models/CollectionItem.js';
import Operation from '../models/Operation.js';
import { guardAccount, httpError, ownedDebates } from './ownership.service.js';
import { deleteDocumentData } from './document.service.js';

export async function deleteDebateData(ids, session) {
  await Message.deleteMany({ debateId: { $in: ids } }, { session });
  await Feedback.deleteMany({ debateId: { $in: ids } }, { session });
  await CollectionItem.deleteMany({ kind: 'bookmark', targetId: { $in: ids } }, { session });
  // Keep a content-free tombstone so a late creation retry cannot recreate a deleted debate.
  await Operation.updateMany({ debateId: { $in: ids } }, { $set: { state: 'done', result: { deleted: true } } }, { session });
  await Debate.deleteMany({ _id: { $in: ids } }, { session });
}

export async function deleteOwnedDebate(account, id) {
  await mongoose.connection.transaction(async session => {
    await guardAccount(account._id, session);
    const debate = await Debate.findOne({ $and: [{ _id: id }, ownedDebates(account)] }).session(session);
    if (!debate) throw httpError(404, 'Debate not found');
    await deleteDebateData([debate._id], session);
  });
}

export async function deleteAccount(userId) {
  await mongoose.connection.transaction(async session => {
    await guardAccount(userId, session);
    const account = await User.findById(userId).session(session);
    const debates = await Debate.find(ownedDebates(account)).select('_id').session(session);
    const documents = await Document.find({ ownerId: userId }).select('_id').session(session);
    await deleteDocumentData(documents.map(d => d._id), session);
    await deleteDebateData(debates.map(d => d._id), session);
    await CollectionItem.deleteMany({ ownerId: userId }, { session });
    await Operation.deleteMany({ $or: [{ ownerId: userId }, { debateId: { $in: debates.map(d => d._id) } }, { scope: { $in: account.sessionIds.map(id => `create:${id}`) } }] }, { session });
    await Feedback.deleteMany({ $or: [{ ownerId: userId }, { ownerId: null, sessionId: { $in: account.sessionIds } }] }, { session });
    await User.deleteOne({ _id: userId }, { session });
  });
}
