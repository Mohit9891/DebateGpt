import mongoose from 'mongoose';
import UploadPart from '../models/UploadPart.js';
import Document from '../models/Document.js';
import { guardAccount } from './ownership.service.js';
import { ingestDocument, ingestPdfBuffer } from './knowledge.service.js';

export async function enqueue(ownerId, name, { text, buffer, ...job }) {
  const partSize = 4 * 1024 * 1024;
  if (buffer) await UploadPart.init();
  const id = new mongoose.Types.ObjectId();
  await mongoose.connection.transaction(async session => {
    await guardAccount(ownerId, session);
    await Document.create([{
      _id: id, ownerId, name, topic: job.topic, domain: job.domain, sourceUrl: job.sourceUrl,
      job: { ...job, byteLength: buffer?.length }, pendingText: text, leaseUntil: new Date(0), attempts: 0,
    }], { session });
    for (let offset = 0; offset < (buffer?.length || 0); offset += partSize) {
      await UploadPart.create([{ documentId: id, position: offset / partSize,
        bytes: buffer.subarray(offset, offset + partSize) }], { session });
    }
  });
  return { documentId: id, status: 'processing' };
}

export async function runNext(processText = ingestDocument, processPdf = ingestPdfBuffer) {
  const doc = await Document.findOneAndUpdate(
    { status: 'processing', leaseUntil: { $lte: new Date() } },
    { $set: { leaseUntil: new Date(Date.now() + 600000) }, $inc: { attempts: 1 } },
    { sort: { leaseUntil: 1 }, returnDocument: 'after' }
  ).select('+job +pendingPdf +pendingText +attempts');
  if (!doc) return false;
  const claim = { _id: doc._id, status: 'processing', attempts: doc.attempts };
  const heartbeat = setInterval(() => {
    Document.updateOne(claim, { leaseUntil: new Date(Date.now() + 600000) })
      .catch(() => console.warn('Document worker could not renew its lease'));
  }, 60000);
  try {
    if (doc.attempts > 3) throw new Error('Job repeatedly interrupted');
    const data = { ...doc.job, ownerId: doc.ownerId, documentId: doc._id };
    if (doc.job?.byteLength) {
      const buffer = Buffer.alloc(doc.job.byteLength);
      let offset = 0;
      for await (const part of UploadPart.find({ documentId: doc._id }).sort({ position: 1 }).cursor()) {
        offset += part.bytes.copy(buffer, offset);
      }
      if (offset !== buffer.length) throw new Error('Incomplete PDF');
      await processPdf({ ...data, buffer });
    } else if (doc.pendingPdf) await processPdf({ ...data, buffer: Buffer.from(doc.pendingPdf) });
    else await processText({ ...data, text: doc.pendingText });
  } catch (error) {
    await mongoose.connection.transaction(async session => {
      const failed = await Document.updateOne(claim, {
        $set: { status: 'failed', error: error.publicMessage || 'Could not process this file. Check for readable text and upload again.' },
        $unset: { pendingPdf: 1, pendingText: 1, job: 1, leaseUntil: 1, attempts: 1 },
      }, { session });
      if (failed.matchedCount) await UploadPart.deleteMany({ documentId: doc._id }, { session });
    });
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

export async function pollJobs() {
  let delay = 2000;
  try { if (await runNext()) delay = 50; }
  catch { console.warn('Document worker unavailable. Retrying.'); delay = 10000; }
  setTimeout(pollJobs, delay).unref();
}
