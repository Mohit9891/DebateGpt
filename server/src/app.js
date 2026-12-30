import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { env } from "./config/env.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { generalLimiter } from "./middleware/rateLimit.js";
import debateRoutes from "./routes/debate.routes.js";
import feedbackRoutes from "./routes/feedback.routes.js";
import personalityRoutes from "./routes/personalities.routes.js";
import authRoutes from "./routes/auth.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import knowledgeRoutes from "./routes/knowledge.routes.js";
import workspaceRoutes from './routes/workspace.routes.js';
import avatarRoutes from './routes/avatar.routes.js';

const app = express();
app.use(helmet({
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
}));
app.use(pinoHttp({ autoLogging: false }));
app.use(
  cors({
    origin: [
      "https://debategpt.in",
      "https://www.debategpt.in",
      "https://debate-gpt-six.vercel.app",
      ...(process.env.NODE_ENV === "production"
        ? (env.CLIENT_URL.startsWith("https://") ? [new URL(env.CLIENT_URL).origin] : [])
        : [env.CLIENT_URL, "http://localhost:5173", "http://localhost:3000"]),
    ],
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Session-Id", "Accept"],
  })
);
app.use('/api/knowledge/ingest', express.json({ limit: '12mb' }));
app.use(express.json({ limit: "100kb" }));
app.use(generalLimiter);

app.get("/", (req, res) => res.json({ name: "DebateGPT API", health: "/api/health" }));
app.get("/api/health", async (req, res) => {
  const { isDBConnected } = await import("./config/db.js");
  res.json({ ok: true, db: isDBConnected() ? "connected" : "stateless", time: new Date().toISOString() });
});

// New full-stack routes
app.use("/api/personalities", personalityRoutes);
app.use("/api/debates", debateRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/knowledge", knowledgeRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/avatar', avatarRoutes);

// Legacy single-shot route for the current frontend (POST /api/debate {messages, topic?, stance?, personalityId?})
app.use("/api/debate", debateRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
