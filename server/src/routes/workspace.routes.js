import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { guardAccount, httpError, knowledgeScope, objectId, ownedDebates } from '../services/ownership.service.js';
import Debate from '../models/Debate.js';
import Document from '../models/Document.js';
import CollectionItem from '../models/CollectionItem.js';
import { Knowledge } from '../models/Knowledge.js';

const router = Router();
router.use(requireAuth);
router.get('/', async (req, res, next) => {
  try {
    const items = await CollectionItem.find({ ownerId: req.user.sub }).sort({ createdAt: -1 }).lean();
    const bookmarks = await Debate.find({ $and: [ownedDebates(req.account), { _id: { $in: items.filter(i => i.kind === 'bookmark').map(i => i.targetId) } }] }).select('-turnToken -turnLeaseUntil').lean();
    const evidence = await Knowledge.find({ $and: [knowledgeScope(req.user.sub), { _id: { $in: items.filter(i => i.kind === 'evidence').map(i => i.targetId) } }] }).select('-embedding -keywords -chunkHash').lean();
    const documents = await Document.find({ ownerId: req.user.sub }).sort({ createdAt: -1 }).lean();
    res.json({ personas: req.account.personas, bookmarks, evidence: evidence.map(e => ({ ...e, chunkId: e._id })), documents });
  } catch (error) { next(error); }
});

router.post('/:kind', validate(z.object({ targetId: z.string() })), async (req, res, next) => {
  try {
    const kind = z.enum(['bookmark', 'evidence']).parse(req.params.kind);
    const targetId = objectId(req.body.targetId);
    await CollectionItem.init();
    await mongoose.connection.transaction(async session => {
      await guardAccount(req.user.sub, session);
      if (kind === 'bookmark') {
        const target = await Debate.findOneAndUpdate({ $and: [ownedDebates(req.account), { _id: targetId }] }, { $set: { updatedAt: new Date() } }, { session });
        if (!target) throw httpError(404, 'Debate not found');
      } else {
        const target = await Knowledge.findOne({ $and: [knowledgeScope(req.user.sub), { _id: targetId }] }).session(session);
        if (!target) throw httpError(404, 'Evidence not found');
        if (target.documentId) {
          const touched = await Document.updateOne({ _id: target.documentId, status: 'ready' }, { $inc: { writeVersion: 1 } }, { session });
          if (!touched.matchedCount) throw httpError(404, 'Evidence not available');
        }
      }
      await CollectionItem.updateOne({ ownerId: req.user.sub, kind, targetId }, { $setOnInsert: { ownerId: req.user.sub, kind, targetId } }, { upsert: true, session });
    });
    res.json({ saved: true });
  } catch (error) { next(error); }
});

router.delete('/:kind/:id', async (req, res, next) => {
  try {
    const kind = z.enum(['bookmark', 'evidence']).parse(req.params.kind);
    await CollectionItem.deleteOne({ ownerId: req.user.sub, kind, targetId: objectId(req.params.id) });
    res.json({ deleted: true });
  } catch (error) { next(error); }
});
export default router;
