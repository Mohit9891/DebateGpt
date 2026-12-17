import Debate from "../models/Debate.js";
import Message from "../models/Message.js";
import { buildSystemPrompt } from "./prompt.service.js";
import { chatComplete } from "./groq.service.js";
import { retrieveContext } from "./rag.service.js";
import { isDBConnected } from "../config/db.js";

export async function recentHistory(debateId, content) {
  const rows = await Message.find({ debateId }).sort({ createdAt: -1, _id: -1 }).limit(19);
  return [...rows.reverse().map(m => ({ role: m.role, content: m.content })), { role: 'user', content }];
}

export async function createDebate({ sessionId, userId = null, topic, openingArgument, stance, personalityId }) {
  const ragContext = isDBConnected() ? await retrieveContext({ topic, personalityId, userMessage: openingArgument }) : [];
  const system = buildSystemPrompt({ topic, stance, personalityId, ragContext });
  const reply = await chatComplete({ system, messages: [{ role: "user", content: openingArgument }] });

  if (!isDBConnected()) return { debateId: null, reply, persisted: false, sources: ragContext };

  const debate = await Debate.create({ sessionId, userId, topic, openingArgument, stance, personalityId });
  await Message.create({ debateId: debate._id, role: "user", content: openingArgument });
  await Message.create({ debateId: debate._id, role: "assistant", content: reply, sources: ragContext });
  return { debateId: debate._id, reply, persisted: true, sources: ragContext };
}

export async function addUserMessage({ debateId, content }) {
  const debate = await Debate.findById(debateId);
  if (!debate || debate.status !== "active") {
    const err = new Error("Debate not found or already ended");
    err.status = 404;
    throw err;
  }
  // Read the latest messages, then restore chronological order. Include the new
  // user turn explicitly; do not persist it if the provider request fails.
  const history = await recentHistory(debate._id, content);
  const ragContext = await retrieveContext({ topic: debate.topic, personalityId: debate.personalityId, userMessage: content });
  const system = buildSystemPrompt({ topic: debate.topic, stance: debate.stance, personalityId: debate.personalityId, ragContext });
  const reply = await chatComplete({
    system,
    messages: history,
  });
  await Message.insertMany([
    { debateId: debate._id, role: 'user', content },
    { debateId: debate._id, role: 'assistant', content: reply, sources: ragContext },
  ]);
  return { reply, sources: ragContext };
}

export async function getDebateWithMessages(debateId) {
  const debate = await Debate.findById(debateId);
  if (!debate) {
    const err = new Error("Debate not found");
    err.status = 404;
    throw err;
  }
  const messages = await Message.find({ debateId: debate._id }).sort({ createdAt: 1 });
  return { debate, messages };
}
