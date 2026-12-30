import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  visibility: { type: String, enum: ['private', 'public'], default: 'private', required: true },
  name: { type: String, required: true, maxlength: 200 },
  topic: { type: String, required: true },
  domain: { type: String, required: true },
  sourceUrl: { type: String, default: '' },
  status: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
  pendingText: { type: String, select: false },
  pendingPdf: { type: Buffer, select: false },
  job: { type: mongoose.Schema.Types.Mixed, select: false },
  leaseUntil: { type: Date, select: false },
  attempts: { type: Number, select: false },
  chunks: { type: Number, default: 0 },
  pages: Number,
  error: { type: String, default: '' },
  writeVersion: { type: Number, default: 0 },
}, { timestamps: true });
schema.index({ ownerId: 1, createdAt: -1 });
schema.index({ status: 1, leaseUntil: 1 });
export default mongoose.model('Document', schema);
