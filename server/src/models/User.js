import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true },
    name: { type: String, default: "" },
    avatar: { type: String, default: "" },
    preferences: {
      voiceMode: { type: Boolean, default: false },
      reducedMotion: { type: Boolean, default: false },
    },
    personas: [{ name: String, expertise: String, tone: String, style: String }],
    sessionIds: { type: [String], default: [] },
    writeVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
