import mongoose from 'mongoose';

// Temporary binary data is never part of a document listing or account export.
const schema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, required: true },
  position: { type: Number, required: true },
  bytes: { type: Buffer, required: true },
}, { versionKey: false });
schema.index({ documentId: 1, position: 1 }, { unique: true });
export default mongoose.model('UploadPart', schema);
