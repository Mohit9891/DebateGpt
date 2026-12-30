import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['bookmark', 'evidence'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
}, { timestamps: true });
schema.index({ ownerId: 1, kind: 1, targetId: 1 }, { unique: true });
export default mongoose.model('CollectionItem', schema);
