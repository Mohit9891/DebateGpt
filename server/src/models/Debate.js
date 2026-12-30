import { modes, difficulties, roundTimes } from '../config/practice.js';
import mongoose from "mongoose";

const debateSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    documentIds: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
    title: String,
    topic: { type: String, required: true, maxlength: 200 },
    openingArgument: { type: String, required: true, maxlength: 2000 },
    stance: { type: String, enum: ["for", "against"], required: true },
    mode: { type: String, enum: modes, default: 'standard' },
    difficulty: { type: String, enum: difficulties, default: 'intermediate' },
    roundSeconds: { type: Number, enum: roundTimes, default: 0 },
    persona: { type: mongoose.Schema.Types.Mixed, default: undefined },
    coaching: { type: mongoose.Schema.Types.Mixed, select: false },
    coachingLease: { type: Date, select: false },
    personalityId: { type: String, required: true },
    status: { type: String, enum: ["active", "ended"], default: "active" },
    turnToken: String,
    turnLeaseUntil: Date,
  },
  { timestamps: true }
);

debateSchema.index({ sessionId: 1, createdAt: -1 });

debateSchema.index({ userId: 1, createdAt: -1 });
export default mongoose.model("Debate", debateSchema);
