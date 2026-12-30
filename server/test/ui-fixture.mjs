// Optional local UI smoke-test fixture. Ephemeral DB, no cloud calls or real accounts.
// Start with: node test/ui-fixture.mjs (API 5051). Close the process to discard data.
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
process.env.EMBEDDING_MODE = 'offline';
process.env.GROQ_API_KEY = 'test-key-not-used';
process.env.JWT_SECRET = 'ui-fixture-only-secret-not-a-production-credential';
process.env.CLIENT_URL = 'http://localhost:5174';
// Simulate the upstream SSE transport, including the real SDK parser.
import { example } from './coach-fixture.mjs';
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.groq.com/')) throw new Error('Unexpected fixture network request');
  if (JSON.parse(options.body).response_format) {
    return Response.json({ choices: [{ message: { content: JSON.stringify(example) }, finish_reason: 'stop' }] });
  }
  const parts = ['Fixture ', '**counterargument** [1].'];
  const events = parts.map(content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }));
  return new Response([...events, 'data: [DONE]', ''].join('\n\n'), {
    headers: { 'content-type': 'text/event-stream' },
  });
};
const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { signToken } = await import('../src/middleware/auth.js');
const { makeDebateService } = await import('../src/services/debate.service.js');
const { processDocument, storeDocumentChunks } = await import('../src/services/document.service.js');
const { Knowledge } = await import('../src/models/Knowledge.js');
const { default: CollectionItem } = await import('../src/models/CollectionItem.js');
const mongo = await MongoMemoryReplSet.create({ instanceOpts: [{ launchTimeout: 60000 }], replSet: { count: 1 } });
await mongoose.connect(mongo.getUri());
const user = await User.create({ name: 'UI Test Account', email: 'ui-test@example.invalid', googleId: 'ui-smoke-account' });
const doc = await processDocument(user._id, { name: 'Private research test', topic: 'Climate policy', domain: 'science' }, context => storeDocumentChunks([{ ...context, keywords: ['private','passage','test'], chunk: 'A private test passage for checking document previews and deletion.', topic: 'Climate policy', domain: 'science', source: 'Test source', embedding: Array(384).fill(0), chunkHash: 'ui-test-only' }], context));
await processDocument(user._id, { name: 'Second report', topic: 'Climate policy', domain: 'science' },
  context => storeDocumentChunks([{ ...context, keywords: ['private', 'research'],
    chunk: 'A second private research passage on energy policy.', topic: 'Climate policy', domain: 'science',
    source: 'Second report', embedding: Array(384).fill(0), chunkHash: 'ui-second' }], context));
const chunk = await Knowledge.findOne({ documentId: doc.documentId });
const source = { chunkId: chunk._id, documentId: doc.documentId, source: chunk.source, chunk: chunk.chunk };
const service = makeDebateService({ complete: async () => 'Test reply for verifying the saved transcript UI.', retrieve: async () => [source] });
const debate = await service.createDebate({ sessionId: '03a6914a-eeb1-4236-9e11-013022ef1821', userId: String(user._id), topic: 'Climate policy', openingArgument: 'An opening argument for the isolated UI test.', stance: 'for', personalityId: 'scientist', requestKey: 'ui-fixture-creation' });
await CollectionItem.create({ ownerId: user._id, kind: 'bookmark', targetId: debate.debateId });
const token = signToken(user);
// Only the isolated fixture exposes this helper; production app has no such route.
const { default: express } = await import('express');
const fixture = express();
fixture.get('/fixture-token', (_req, res) => { res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5174'); res.json({ token }); });
fixture.use(app);
if (process.env.E2E === '1') {
  const { createServer } = await import('../../client/node_modules/vite/dist/node/index.js');
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5051';
  const vite = await createServer({ root: '../client', server: { host: 'localhost', port: 5174, strictPort: true } });
  await vite.listen();
  process.stdin.on('data', () => stop());
}
const server = fixture.listen(5051, '127.0.0.1', () => console.log('Ephemeral UI fixture ready on 5051'));
async function stop() { server.close(); await mongoose.disconnect(); await mongo.stop(); process.exit(0); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
