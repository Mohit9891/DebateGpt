// Explicit, reviewed migration only. Never auto-publish pre-ownership uploads.
// node scripts/classify-knowledge.mjs --owner USER_ID --ids CHUNK_ID,CHUNK_ID [--public]
import 'dotenv/config';
import mongoose from 'mongoose';
import { Knowledge } from '../src/models/Knowledge.js';
import Document from '../src/models/Document.js';
import User from '../src/models/User.js';
import { objectId, guardAccount } from '../src/services/ownership.service.js';

const args = process.argv.slice(2);
const owner = args[args.indexOf('--owner') + 1];
const rawIds = args[args.indexOf('--ids') + 1];
if (!args.includes('--owner') || !args.includes('--ids')) throw new Error('Provide --owner USER_ID and --ids comma-separated CHUNK_IDs. --public is optional.');
const ownerId = objectId(owner);
const ids = rawIds.split(',').map(objectId);
try {
  await mongoose.connect(process.env.MONGO_URI);
  if (!await User.exists({ _id: ownerId })) throw new Error('Owner account does not exist');
  await mongoose.connection.transaction(async session => {
    await guardAccount(ownerId, session);
    for (const id of ids) {
      const chunk = await Knowledge.findOne({ _id: id, ownerId: { $exists: false }, documentId: { $exists: false } }).session(session);
      if (!chunk) throw new Error(`Chunk ${id} is missing or already classified; no changes committed`);
      const visibility = args.includes('--public') ? 'public' : 'private';
      const [document] = await Document.create([{ ownerId, visibility, name: chunk.source, topic: chunk.topic, domain: chunk.domain, sourceUrl: chunk.sourceUrl, status: 'ready', chunks: 1 }], { session });
      await Knowledge.updateOne({ _id: id }, { $set: { ownerId, documentId: document._id, visibility } }, { session });
    }
  });
  console.log(`Classified ${ids.length} reviewed chunks. No other records changed.`);
} finally { await mongoose.disconnect(); }
