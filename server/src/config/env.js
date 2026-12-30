import { z } from "zod";
import dotenv from "dotenv";
dotenv.config();

const schema = z.object({
  PORT: z.string().default("5000"),
  // Optional for local dev without Atlas — server runs stateless if empty
  MONGO_URI: z.string().optional().default(""),
  GROQ_API_KEY: z.string().min(5, "GROQ_API_KEY missing in server/.env"),
  GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
  GROQ_FALLBACK_MODEL: z.string().default("openai/gpt-oss-20b"),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  JWT_SECRET: z.string().optional().default("dev-secret-change-me"),
  ADMIN_USER_IDS: z.string().default(''),
  RAG_SCORE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.75),
  CLIENT_URL: z.string().default("http://localhost:5173"),
  DID_API_KEY: z.string().default(''),
  DID_AGENT_ID: z.string().default(''),
  DID_PERSONA_AGENTS: z.string().default('{}').transform((value, ctx) => {
    try {
      return z.record(z.string(), z.string().min(1)).parse(JSON.parse(value));
    } catch {
      ctx.addIssue({ code: 'custom', message: 'DID_PERSONA_AGENTS must be a JSON object mapping persona IDs to D-ID agent IDs' });
      return z.NEVER;
    }
  }),
});

export const env = schema.parse(process.env);
if (process.env.NODE_ENV === 'production' && (env.JWT_SECRET === 'dev-secret-change-me' || env.JWT_SECRET.length < 32)) {
  throw new Error('Set JWT_SECRET to a random secret of at least 32 characters in production.');
}
export const hasDB = () => Boolean(env.MONGO_URI && env.MONGO_URI.length > 10);
