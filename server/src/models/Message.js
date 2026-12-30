import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    debateId: { type: mongoose.Schema.Types.ObjectId, ref: "Debate", required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 4000 },
    sources: {
      type: [{ citation: Number, chunkId: mongoose.Schema.Types.ObjectId, documentId: mongoose.Schema.Types.ObjectId, chunk: String, source: String, sourceUrl: String, score: Number }],
      default: [],
    },
  },
  { timestamps: true }
);

messageSchema.index({ debateId: 1, createdAt: 1 });

export default mongoose.model("Message", messageSchema);
