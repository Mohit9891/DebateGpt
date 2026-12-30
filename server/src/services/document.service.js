import mongoose from 'mongoose';
import UploadPart from '../models/UploadPart.js';
import Document from '../models/Document.js';
import CollectionItem from '../models/CollectionItem.js';
import Message from '../models/Message.js';
import Operation from '../models/Operation.js';
import { Knowledge } from '../models/Knowledge.js';
import { guardAccount, httpError } from './ownership.service.js';

const jobFields = ['pendingText', 'pendingPdf', 'job', 'leaseUntil', 'attempts'];
export async function processDocument(ownerId, metadata, ingest) {
  let document;
  await mongoose.connection.transaction(async session => {
    await guardAccount(ownerId, session);
    [document] = await Document.create([{ ...metadata, ownerId, visibility: 'private' }], { session });
  });
  try {
    const result = await ingest({ ownerId, documentId: document._id, visibility: 'private' });
    return { ...result, documentId: document._id };
  } catch (error) {
    await Document.updateOne({ _id: document._id, ownerId, status: 'processing' }, { $set: { status: 'failed', error: 'Processing failed. Re-upload the document to try again.' } });
    throw error;
  }
}

export async function storeDocumentChunks(docs, context, pages) {
  let count = 0;
  await mongoose.connection.transaction(async session => {
    await guardAccount(context.ownerId, session);
    const record = await Document.findOne({ _id: context.documentId, ownerId: context.ownerId, status: 'processing' }).select(jobFields.map(k => '+' + k).join(' ')).session(session);
    if (!record) throw httpError(409, 'Document was removed or already processed');
    const unique = [...new Map(docs.map(d => [d.chunkHash, d])).values()];
    await Knowledge.insertMany(unique.map(d => ({ ...d, ...context })), { session });
    count = unique.length;
    if (!count) throw httpError(400, 'No usable text');
    for (const field of jobFields) record.set(field, undefined);
    record.status = 'ready'; record.chunks = count; record.pages = pages;
    await UploadPart.deleteMany({ documentId: record._id }, { session });
    await record.save({ session });
  });
  return { chunks: count, skipped: docs.length - count, ...(pages ? { pages } : {}) };
}

export async function deleteDocumentData(documentIds, session) {
  const chunks = await Knowledge.find({ documentId: { $in: documentIds } }).select('_id').session(session);
  await CollectionItem.deleteMany({ kind: 'evidence', targetId: { $in: chunks.map(c => c._id) } }, { session });
  await Knowledge.deleteMany({ documentId: { $in: documentIds } }, { session });
  // Remove copied references too. Generated prose is retained as debate history.
  await Message.updateMany({ 'sources.documentId': { $in: documentIds } }, { $pull: { sources: { documentId: { $in: documentIds } } } }, { session });
  await Operation.updateMany({ 'result.sources.documentId': { $in: documentIds } }, { $pull: { 'result.sources': { documentId: { $in: documentIds } } } }, { session });
  await UploadPart.deleteMany({ documentId: { $in: documentIds } }, { session });
  await Document.deleteMany({ _id: { $in: documentIds } }, { session });
}
