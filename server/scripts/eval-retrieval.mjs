// RAG retrieval evaluation — the proof behind any "our RAG works" claim.
//
//   npm run eval:rag      (needs MONGO_URI in server/.env, knowledge seeded)
//
// For each labeled query we run the REAL retrieveContext() (top-5) and measure:
//   Recall@5            — fraction of queries where the expected topic appears at all
//   MRR                 — mean of 1/rank of the FIRST relevant chunk (0 if none)
//   Coverage            — fraction of queries that returned any non-empty result
//   Citation integrity  — fraction of returned chunks that carry a non-empty source label
// A relevant chunk = its `topic` contains the labeled topicToken (loose match, and
// honestly documented as such — labels are by ingested topic, hand-checked).
//
// Baseline numbers are expected to be LOW with the current small seed set that
// still uses hash-fallback embeddings. Re-run after: purge → re-seed with
// MiniLM (HF_TOKEN) → numbers should jump. This script IS the regression check.

import "dotenv/config";
import fs from "node:fs";
import mongoose from "mongoose";
import { retrieveContext } from "../src/services/rag.service.js";
import { Knowledge } from "../src/models/Knowledge.js";

const TOP_K = 5;
const QUERIES_FILE = new URL("./eval-queries.json", import.meta.url);

async function main() {
  const labeled = JSON.parse(fs.readFileSync(QUERIES_FILE, "utf8"));
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI missing in server/.env — eval needs the knowledge store.");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });

  const knowledgeTotal = await Knowledge.countDocuments();
  const modelMix = await Knowledge.aggregate([
    { $group: { _id: "$embeddingModel", count: { $sum: 1 } } },
  ]);
  const withKeywords = await Knowledge.countDocuments({ keywords: { $gt: [] } });

  console.log(`\nKnowledge store: ${knowledgeTotal} chunks | embedding mix: ${modelMix.map((m) => `${m._id ?? "(unset legacy)"}: ${m.count}`).join(", ")} | keyword-indexed: ${withKeywords}/${knowledgeTotal}\n`);

  let recallHits = 0;
  let covered = 0;
  let mrrSum = 0;
  let chunksReturned = 0;
  let chunksWithSource = 0;
  let totalLatency = 0;
  const rows = [];

  for (const q of labeled) {
    const t0 = Date.now();
    let sources = [];
    let errored = false;
    try {
      sources = await retrieveContext({
        topic: q.topic,
        personalityId: q.personality,
        userMessage: q.query,
        topK: TOP_K,
      });
    } catch {
      errored = true;
    }
    const latencyMs = Date.now() - t0;
    totalLatency += latencyMs;

    if (!errored && sources.length) {
      covered += 1;
      chunksReturned += sources.length;
      chunksWithSource += sources.filter((s) => (s.source || "").trim()).length;
    }

    const firstRelevant = errored ? -1 : sources.findIndex((s) =>
      (s.topic || "").toLowerCase().includes(q.topicToken.toLowerCase())
    );
    const hit = firstRelevant !== -1;
    if (hit) recallHits += 1;
    mrrSum += hit ? 1 / (firstRelevant + 1) : 0;

    rows.push({
      topic: q.topic,
      query: q.query.slice(0, 48),
      hit,
      rank: hit ? firstRelevant + 1 : "-",
      returned: errored ? "ERR" : sources.length,
    });
  }

  const n = labeled.length;
  console.log("+---- results (top-5) " + "-".repeat(44) + "+");
  for (const r of rows) {
    console.log(`| ${r.hit ? "HIT " : "MISS"} rank=${String(r.rank).padEnd(3)} n=${r.returned} | ${r.topic.padEnd(14)} | ${r.query}`);
  }
  console.log("+" + "-".repeat(66) + "+");

  console.log("\n==== RAG EVAL SUMMARY ====");
  console.log(`Labeled queries:     ${n} (topK=${TOP_K})`);
  console.log(`Coverage:            ${covered}/${n} returned >= 1 chunk`);
  console.log(`Recall@${TOP_K}:           ${recallHits}/${n} = ${(recallHits / n).toFixed(2)}`);
  console.log(`MRR:                 ${(mrrSum / n).toFixed(3)}`);
  console.log(`Citation integrity:  ${chunksReturned ? ((chunksWithSource / chunksReturned) * 100).toFixed(1) : 100}% of chunks carry a source label`);
  console.log(`Avg latency:         ${(totalLatency / n).toFixed(0)} ms/query`);
  console.log("\nNote: chunk relevance is judged by ingested topic match (see labels).");
  console.log("Regression rule: after any retrieval change, re-run and compare.\n");

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
