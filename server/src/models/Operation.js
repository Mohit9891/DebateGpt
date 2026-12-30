import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  scope: { type: String, required: true },
  key: { type: String, required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  debateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Debate', default: null, index: true },
  fingerprint: { type: String, required: true },
  token: String,
  leaseUntil: Date,
  state: { type: String, enum: ['pending', 'done'], default: 'pending' },
  result: mongoose.Schema.Types.Mixed,
}, { timestamps: true });
schema.index({ scope: 1, key: 1 }, { unique: true });
export default mongoose.model('Operation', schema);
