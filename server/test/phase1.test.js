import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.GROQ_API_KEY = 'test-key-not-used';
process.env.EMBEDDING_MODE = 'offline';
process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-characters';
const { default: User } = await import('../src/models/User.js');
const { default: Debate } = await import('../src/models/Debate.js');
const { default: Message } = await import('../src/models/Message.js');
const { default: Document } = await import('../src/models/Document.js');
const { default: Operation } = await import('../src/models/Operation.js');
const { default: CollectionItem } = await import('../src/models/CollectionItem.js');
const { Knowledge } = await import('../src/models/Knowledge.js');
const { processDocument, storeDocumentChunks } = await import('../src/services/document.service.js');
const { makeDebateService } = await import('../src/services/debate.service.js');
const { keywordFallback } = await import('../src/services/rag.service.js');
const { signToken } = await import('../src/middleware/auth.js');
const { default: app } = await import('../src/app.js');
let mongo, server, base, alice, bob, aliceToken, bobToken;
const sessionId = crypto.randomUUID();
const sourceChunk = { topic: 'private research', domain: 'general', source: 'Test research', chunk: 'private research contains detailed evidence for this debate', keywords: ['private', 'research'], embedding: Array(384).fill(0), embeddingModel: 'hash' };

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([User, Debate, Message, Document, Knowledge, Operation, CollectionItem].map(model => model.init()));
  alice = await User.create({ googleId: 'alice', email: 'alice@test.invalid', sessionIds: [sessionId] });
  bob = await User.create({ googleId: 'bob', email: 'bob@test.invalid' });
  aliceToken = signToken(alice); bobToken = signToken(bob);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}, { timeout: 300000 });
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect(); if (mongo) await mongo.stop();
});
async function request(path, token, method = 'GET', body) {
  const res = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Session-Id': sessionId }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}
async function upload(owner) {
  return processDocument(owner._id, { name: 'Private paper', topic: 'private research', domain: 'general' }, context => storeDocumentChunks([{ ...sourceChunk, chunkHash: crypto.randomUUID() }], context));
}
function input(owner = alice) { return { sessionId, userId: String(owner._id), topic: 'Private research', openingArgument: 'My opening argument with evidence.', stance: 'for', personalityId: 'journalist', requestKey: crypto.randomUUID() }; }

test('private documents and chunks are inaccessible to another account', async () => {
  const doc = await upload(alice);
  const row = await Knowledge.findOne({ documentId: doc.documentId });
  assert.equal((await request(`/api/knowledge/documents/${doc.documentId}`, bobToken)).status, 404);
  assert.equal((await request(`/api/knowledge/documents/${doc.documentId}`, bobToken, 'DELETE')).status, 404);
  assert.equal((await request('/api/workspace/evidence', bobToken, 'POST', { targetId: String(row._id) })).status, 404);
  assert.equal((await request('/api/knowledge/documents', bobToken)).data.length, 0);
  assert.equal((await keywordFallback({ topic: 'private research', allowedDomains: ['general'], topK: 5, userId: String(bob._id) })).length, 0);
  assert.equal((await keywordFallback({ topic: 'private research', allowedDomains: ['general'], topK: 5, userId: String(alice._id) })).length, 1);
});
test('unclassified legacy knowledge is hidden; explicit public reference is retrievable', async () => {
  await Knowledge.collection.insertOne({ ...sourceChunk, chunkHash: crypto.randomUUID() });
  assert.equal((await keywordFallback({ topic: 'private research', topK: 5, userId: String(bob._id) })).length, 0);
  const row = await Knowledge.create({ ...sourceChunk, visibility: 'public', chunkHash: crypto.randomUUID() });
  const sources = await keywordFallback({ topic: 'private research', topK: 5 });
  assert.equal(sources.length, 1); assert.equal(String(sources[0].chunkId), String(row._id));
  await Knowledge.deleteOne({ _id: row._id });
});
test('same-key creation retry returns same debate and exactly two messages', async () => {
  let calls = 0;
  const service = makeDebateService({ complete: async () => { calls++; return 'A real service boundary test reply.'; }, retrieve: async () => [] });
  const args = input(); const first = await service.createDebate(args); const second = await service.createDebate(args);
  assert.equal(String(first.debateId), String(second.debateId)); assert.equal(calls, 1);
  assert.equal(await Message.countDocuments({ debateId: first.debateId }), 2);
  await assert.rejects(service.createDebate({ ...args, openingArgument: 'Changed request under same key' }), e => e.status === 409);
});
test('LLM failure persists no debate and the same request key can retry', async () => {
  const args = input(); let fail = true;
  const service = makeDebateService({ complete: async () => { if (fail) throw new Error('provider unavailable'); return 'Recovered'; }, retrieve: async () => [] });
  const beforeCount = await Debate.countDocuments();
  await assert.rejects(service.createDebate(args), /provider unavailable/);
  assert.equal(await Debate.countDocuments(), beforeCount);
  fail = false; await service.createDebate(args);
  assert.equal(await Debate.countDocuments(), beforeCount + 1);
});
test('message persistence failure rolls back debate creation and both messages', async () => {
  const service = makeDebateService({ complete: async () => 'x'.repeat(4001), retrieve: async () => [] });
  const count = await Debate.countDocuments(); const messages = await Message.countDocuments();
  await assert.rejects(service.createDebate(input()));
  assert.equal(await Debate.countDocuments(), count); assert.equal(await Message.countDocuments(), messages);
});
test('DB lease excludes simultaneous turns and replay does not append messages', async () => {
  let release; let started;
  const ready = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const service = makeDebateService({ complete: async ({ messages }) => { if (messages.at(-1).content === 'first turn') { started(); await gate; } return 'Reply'; }, retrieve: async () => [] });
  const created = await service.createDebate(input());
  const args = { debateId: created.debateId, content: 'first turn', userId: String(alice._id), requestKey: crypto.randomUUID() };
  const pending = service.addUserMessage(args); await ready;
  await assert.rejects(service.addUserMessage({ ...args, content: 'second turn', requestKey: crypto.randomUUID() }), e => e.status === 409);
  release(); await pending; await service.addUserMessage(args);
  assert.equal(await Message.countDocuments({ debateId: created.debateId }), 4);
});
test('bookmarks and evidence synchronize; document deletion removes chunks and references', async () => {
  const doc = await upload(alice); const chunk = await Knowledge.findOne({ documentId: doc.documentId });
  const sources = [{ chunkId: chunk._id, documentId: doc.documentId, source: chunk.source, chunk: chunk.chunk }];
  const service = makeDebateService({ complete: async () => 'Reply with source', retrieve: async () => sources });
  const created = await service.createDebate(input());
  assert.equal((await request('/api/workspace/bookmark', aliceToken, 'POST', { targetId: String(created.debateId) })).status, 200);
  assert.equal((await request('/api/workspace/evidence', aliceToken, 'POST', { targetId: String(chunk._id) })).status, 200);
  const synced = await request('/api/workspace', signToken(alice));
  assert.ok(synced.data.bookmarks.some(d => d._id === String(created.debateId)));
  assert.ok(synced.data.evidence.some(d => d.chunkId === String(chunk._id)));
  assert.equal((await request(`/api/knowledge/documents/${doc.documentId}`, aliceToken, 'DELETE')).status, 200);
  assert.equal(await Knowledge.countDocuments({ documentId: doc.documentId }), 0);
  assert.equal(await CollectionItem.countDocuments({ targetId: chunk._id }), 0);
  const message = await Message.findOne({ debateId: created.debateId, role: 'assistant' });
  assert.equal(message.sources.length, 0);
});
test('deleting an in-flight document prevents chunks being recreated', async () => {
  let context, go, begun;
  const ready = new Promise(resolve => { begun = resolve; }); const gate = new Promise(resolve => { go = resolve; });
  const pending = processDocument(alice._id, { name: 'Pending', topic: 'private research', domain: 'general' }, async value => { context = value; begun(); await gate; return storeDocumentChunks([{ ...sourceChunk, chunkHash: crypto.randomUUID() }], value); });
  await ready;
  assert.equal((await request(`/api/knowledge/documents/${context.documentId}`, aliceToken, 'DELETE')).status, 200);
  const rejection = assert.rejects(pending, e => e.status === 409); go(); await rejection;
  assert.equal(await Knowledge.countDocuments({ documentId: context.documentId }), 0);
});
test('debate deletion removes transcript and bookmarks, preserves retry tombstone', async () => {
  const service = makeDebateService({ complete: async () => 'Reply', retrieve: async () => [] }); const args = input();
  const created = await service.createDebate(args);
  assert.equal((await request(`/api/debates/${created.debateId}`, bobToken, 'DELETE')).status, 404);
  assert.equal((await request(`/api/debates/${created.debateId}`, aliceToken, 'DELETE')).status, 200);
  assert.equal(await Message.countDocuments({ debateId: created.debateId }), 0);
  await assert.rejects(service.createDebate(args), e => e.status === 410);
});
test('pending uploads stay private, survive worker restart and are erased on completion', async () => {
  const { runNext } = await import('../src/services/jobs.js');
  const response = await request('/api/knowledge/ingest', aliceToken, 'POST', {
    source: 'Queue test', sourceUrl: 'https://example.org', domain: 'general',
    text: sourceChunk.chunk, topic: 'Private research',
  });
  assert.equal(response.status, 202);
  const id = response.data.documentId;
  const exported = await request('/api/auth/export', aliceToken);
  assert.equal(exported.data.documents.find(d => d._id === id).pendingText, undefined);
  const processText = async ({ text, documentId, ownerId }) => {
    assert.equal(text, sourceChunk.chunk);
    await storeDocumentChunks([{ ...sourceChunk, chunkHash: crypto.randomUUID() }], { documentId, ownerId });
  };
  assert.deepEqual((await Promise.all([runNext(processText), runNext(processText)])).sort(), [false,true]);
  const doc = await Document.collection.findOne({ _id: new mongoose.Types.ObjectId(id) });
  assert.equal(doc.status, 'ready');
  assert.equal(doc.pendingText, undefined);
  assert.equal(doc.job, undefined);
});

test('preferences persist and export excludes another account and session keys', async () => {
  const prefs = { voiceMode: true, reducedMotion: true };
  assert.equal((await request('/api/auth/preferences', aliceToken, 'POST', prefs)).status, 200);
  assert.deepEqual((await request('/api/auth/me', aliceToken)).data.user.preferences, prefs);
  const exported = await request('/api/auth/export', bobToken);
  assert.equal(exported.status, 200);
  assert.ok(exported.data.documents.every(d => d.ownerId === String(bob._id)));
  assert.ok(!JSON.stringify(exported.data).includes(sessionId));
});

test('selected document retrieval, cancellation and idempotent regeneration', async () => {
  const { documentId } = await upload(alice);
  let calls = 0;
  const service = makeDebateService({ complete: async ({ messages, onDelta }) => {
    assert.equal(messages.length, 1);
    onDelta?.('Test');
    return 'Answer ' + ++calls;
  } });
  await assert.rejects(service.createDebate({ ...input(bob), documentId }), e => e.status === 404);
  const args = { ...input(), documentId };
  const result = await service.createDebate(args);
  assert.equal(result.sources.length, 1);
  assert.equal(String(result.sources[0].documentId), String(documentId));
  const debateId = result.debateId;
  const last = await Message.findOne({ debateId, role: 'assistant' });
  const turn = { debateId, content: args.openingArgument, replaceId: String(last._id),
    userId: args.userId, requestKey: crypto.randomUUID() };
  await assert.rejects(service.addUserMessage({ ...turn, signal: AbortSignal.abort() }));
  assert.equal((await Message.findById(last._id)).content, 'Answer 1');
  let streamed = '';
  await service.addUserMessage({ ...turn, onDelta: delta => { streamed += delta; } });
  assert.equal(streamed, 'Test');
  await service.addUserMessage(turn);
  assert.equal(calls, 3);
  assert.equal((await Message.findById(last._id)).content, 'Answer 3');
  assert.equal(await Message.countDocuments({ debateId }), 2);
});

function makePdf(objects) {
  let pdf = '%PDF-1.4\n';
  let table = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    table += String(pdf.length).padStart(10, '0') + ' 00000 n \n';
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  pdf += table + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF';
  return Buffer.from(pdf);
}

test('reclaim an interrupted PDF, extract page attribution and erase failed uploads', async () => {
  const { enqueue, runNext } = await import('../src/services/jobs.js');
  const body = 'BT /F1 9 Tf 20 700 Td (Solar panels produce electricity using sunlight. Storage batteries provide electricity after sunset.) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const metadata = { topic: 'Solar energy', domain: 'science', source: 'Solar report' };
  const { documentId } = await enqueue(alice._id, 'solar.pdf', { ...metadata, buffer: makePdf(objects) });
  await Document.updateOne({ _id: documentId }, { attempts: 1, leaseUntil: new Date(Date.now() - 1000) });
  assert.ok(await runNext());
  const record = await Document.collection.findOne({ _id: documentId });
  assert.equal(record.status, 'ready');
  assert.equal(record.pendingPdf, undefined);
  const { retrieveContext } = await import('../src/services/rag.service.js');
  const query = { documentId, userId: alice._id, topic: 'Energy' };
  const hits = await retrieveContext({ ...query, userMessage: 'How do storage batteries work?' });
  assert.equal(hits[0].source, 'Solar report (p.1)');
  assert.deepEqual(await retrieveContext({ ...query, userMessage: 'Rainforest ecology' }), []);
  const bad = await enqueue(alice._id, 'bad.pdf', { ...metadata, buffer: Buffer.from('%PDF-invalid') });
  await runNext();
  const failed = await Document.collection.findOne({ _id: bad.documentId });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.pendingPdf, undefined);
});

test('full passages reach prompts with contiguous citations and a token ceiling', async () => {
  const { selectEvidence, reference } = await import('../src/services/evidence.js');
  const { buildSystemPrompt } = await import('../src/services/prompt.service.js');
  const { encode } = await import('gpt-tokenizer/encoding/o200k_base');
  const row = { source: 'Study', chunk: 'Long background. '.repeat(100) + 'Important conclusion.' };
  const rows = selectEvidence([row, row, { ...row, chunk: 'extra '.repeat(9000) }, { ...row, chunk: 'Short.' }]);
  assert.deepEqual(rows.map(r => r.citation), [1, 2]);
  assert.match(buildSystemPrompt({ ragContext: rows }), /Important conclusion/);
  assert.ok(rows.reduce((sum, r) => sum + encode(reference(r, r.citation)).length, 0) <= 6000);
});

test('multiple documents retain their scope across turns and refuse a foreign selection', async () => {
  const { enqueue, runNext } = await import('../src/services/jobs.js');
  const ids = [];
  for (const word of ['turbines', 'batteries']) {
    const { documentId } = await enqueue(alice._id, word, {
      source: word, topic: 'electricity', domain: 'science',
      text: 'Research about electricity and sustainable power using ' + word,
    });
    await runNext();
    ids.push(String(documentId));
  }
  const service = makeDebateService({ complete: async () => 'Reply.' });
  const result = await service.createDebate({ ...input(), topic: 'electricity', documentIds: ids });
  assert.equal(result.sources.length, 2);
  const reply = await service.addUserMessage({ debateId: result.debateId, content: 'batteries',
    userId: String(alice._id), requestKey: crypto.randomUUID() });
  assert.equal(reply.sources[0].source, 'batteries');
  const foreign = await upload(bob);
  await assert.rejects(service.createDebate({ ...input(), documentIds: [ids[0], foreign.documentId] }),
    e => e.status === 404);
});

test('text uploads accept exactly 5 MiB of UTF-8 and reject one extra byte', async () => {
  const data = { source: 'limit.txt', topic: 'energy', domain: 'science', text: 'x'.repeat(5 * 1024 * 1024) };
  const accepted = await request('/api/knowledge/ingest', aliceToken, 'POST', data);
  assert.equal(accepted.status, 202);
  assert.equal((await request('/api/knowledge/documents/' + accepted.data.documentId, aliceToken, 'DELETE')).status, 200);
  const rejected = await request('/api/knowledge/ingest', aliceToken, 'POST', { ...data, text: data.text + 'x' });
  assert.equal(rejected.status, 400);
});

test('semantic similarity distinguishes otherwise identical lexical matches', async () => {
  const { rerank } = await import('../src/services/rag.service.js');
  const rows = [
    { ...sourceChunk, _id: 'unrelated', embeddingModel: 'minilm', embedding: [0, 1] },
    { ...sourceChunk, _id: 'related', embeddingModel: 'minilm', embedding: [1, 0] },
  ];
  const ranked = rerank(rows, 'research', 'research', [1, 0], new Map(), 2);
  assert.equal(ranked[0].chunkId, 'related');
});

test('large binary uploads round-trip across parts and failure deletes every part', async () => {
  const { runNext } = await import('../src/services/jobs.js');
  const { default: Part } = await import('../src/models/UploadPart.js');
  const buffer = Buffer.alloc(50 * 1024 * 1024, 17);
  buffer.write('%PDF-1.4');
  buffer[buffer.length - 1] = 99;
  const form = new FormData();
  form.append('topic', 'energy');
  form.append('domain', 'science');
  form.append('pdf', new Blob([buffer], { type: 'application/pdf' }), 'big.pdf');
  const response = await fetch(base + '/api/knowledge/ingest-pdf', {
    method: 'POST', headers: { Authorization: 'Bearer ' + aliceToken }, body: form,
  });
  assert.equal(response.status, 202);
  const { documentId } = await response.json();
  assert.equal(await Part.countDocuments({ documentId }), 13);
  let identical = false;
  await runNext(undefined, async data => {
    identical = data.buffer.equals(buffer);
    throw new Error('simulate failure');
  });
  assert.equal(identical, true);
  assert.equal(await Part.countDocuments({ documentId }), 0);
});

test('local OCR reads a raster page and labels the recovered text', async () => {
  const { recoverScans } = await import('../src/services/ocr.js');
  const { createCanvas } = await import('@napi-rs/canvas');
  const canvas = createCanvas(1050, 230);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1050, 230);
  ctx.fillStyle = 'black';
  ctx.font = '52px Arial';
  ctx.fillText('Solar energy and battery storage', 40, 110);
  // Encode a real image-only PDF so the parser, renderer and OCR run together.
  const jpeg = canvas.toBuffer('image/jpeg').toString('hex') + '>';
  const draw = 'q 1050 0 0 230 0 0 cm /Scan Do Q';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1050 230] /Resources << /XObject << /Scan 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width 1050 /Height 230 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`,
  ];
  const { enqueue, runNext } = await import('../src/services/jobs.js');
  const { documentId } = await enqueue(alice._id, 'scan.pdf', {
    buffer: makePdf(objects), topic: 'energy', domain: 'science', source: 'Scan',
  });
  await runNext();
  const row = await Knowledge.findOne({ documentId });
  assert.match(row?.chunk || '', /battery/i);
  assert.equal(row.source, 'Scan (p.1) [OCR]');
  await assert.rejects(recoverScans({}, Array(26).fill({ text: '' })), /OCR limit/);
});

test('formal rounds persist, regeneration stays in round and closing is atomic', async () => {
  const prompts = [];
  let fail = false;
  const service = makeDebateService({ retrieve: async () => [], complete: async ({ system }) => {
    prompts.push(system);
    if (fail) throw new Error('interrupted');
    return 'Response';
  } });
  const args = { ...input(), mode: 'formal', difficulty: 'expert', roundSeconds: 60 };
  const { debateId } = await service.createDebate(args);
  const turn = content => ({ debateId, userId: args.userId, content, requestKey: crypto.randomUUID() });
  await service.addUserMessage(turn('Rebuttal'));
  const last = await Message.findOne({ debateId, role: 'assistant' }).sort({ createdAt: -1, _id: -1 });
  await service.addUserMessage({ ...turn('Rebuttal'), replaceId: String(last._id) });
  const stored = await Debate.findById(debateId);
  assert.equal(stored.roundSeconds, 60);
  assert.equal(stored.difficulty, 'expert');
  const final = turn('Closing');
  fail = true;
  await assert.rejects(service.addUserMessage(final), /interrupted/);
  assert.equal((await Debate.findById(debateId)).status, 'active');
  fail = false;
  assert.equal((await service.addUserMessage(final)).ended, true);
  assert.equal((await service.addUserMessage(final)).ended, true);
  assert.equal((await Debate.findById(debateId)).status, 'ended');
  await assert.rejects(service.addUserMessage(turn('Extra')), e => e.status === 409);
  assert.equal(await Message.countDocuments({ debateId }), 6);
  assert.deepEqual(prompts.map(p => p.match(/round (\d) of 3/)[1]), ['1','2','2','3','3']);
  assert.ok(prompts.every(p => p.includes('Difficulty: expert')));
});

test('mode and level change instructions and long debates retain the opening', async () => {
  const { buildSystemPrompt } = await import('../src/services/prompt.service.js');
  const { recentHistory } = await import('../src/services/debate.service.js');
  const socratic = buildSystemPrompt({ ...input(), mode: 'socratic', difficulty: 'beginner' });
  assert.match(socratic, /Only ask one open-ended question/);
  assert.match(socratic, /step by step/);
  assert.match(buildSystemPrompt({ ...input(), language: 'hindi' }), /Devanagari/);
  assert.match(buildSystemPrompt({ ...input(), language: 'hinglish' }), /Hinglish/);
  assert.match(buildSystemPrompt({ ...input(), mode: 'devil' }), /unintended consequence/);
  const debateId = new mongoose.Types.ObjectId();
  await Message.insertMany(Array.from({ length: 26 }, (_, i) => ({
    debateId, role: i % 2 ? 'assistant' : 'user', content: 'item ' + i,
  })));
  const history = await recentHistory(debateId, 'Latest', undefined, 'item 0');
  assert.equal(history.length, 20);
  assert.equal(history[0].content, 'item 0');
  assert.equal(history.at(-2).content, 'item 25');
  assert.equal(history.at(-1).content, 'Latest');
  await Message.deleteMany({ debateId });
});

test('private personas can be edited and deleted without changing existing debates', async () => {
  const profile = { name: 'City analyst', expertise: 'Public transport', tone: 'Curious', style: 'Evidence first' };
  const path = '/api/personalities/mine';
  const result = await request(path, aliceToken, 'POST', profile);
  assert.equal(result.status, 201);
  const url = path + '/' + result.data._id;
  assert.equal((await request(url, bobToken, 'POST', profile)).status, 404);
  assert.equal((await request(url, bobToken, 'DELETE')).status, 404);
  const personalityId = 'custom-' + result.data._id;
  const service = makeDebateService({ complete: async ({system}) => {
    assert.match(system, /Public transport/);
    return 'Test';
  }, retrieve: async () => [] });
  await assert.rejects(service.createDebate({ ...input(bob), personalityId }), e => e.status === 404);
  const { debateId } = await service.createDebate({ ...input(), personalityId });
  assert.equal((await request(url, aliceToken, 'POST', { ...profile, expertise: 'Housing' })).status, 200);
  assert.equal((await request('/api/workspace', aliceToken)).data.personas.at(-1).expertise, 'Housing');
  assert.equal((await request(url, aliceToken, 'DELETE')).status, 200);
  await service.addUserMessage({ debateId, userId: String(alice._id), content: 'Test', requestKey: crypto.randomUUID() });
  await assert.rejects(service.createDebate({ ...input(), personalityId }), e => e.status === 404);
});

test('coach checks ownership, validates turn references, excludes concurrent work and caches a report', async () => {
  const { coach } = await import('../src/services/coach.service.js');
  const { example } = await import('./coach-fixture.mjs');
  const service = makeDebateService({ complete: async () => 'Reply', retrieve: async () => [] });
  const { debateId } = await service.createDebate(input());
  await assert.rejects(coach(debateId, alice._id), e => e.status === 409);
  await Debate.updateOne({ _id: debateId }, { status: 'ended' });
  await assert.rejects(coach(debateId, bob._id), e => e.status === 404);
  await assert.rejects(coach(debateId, alice._id, async () => JSON.stringify({
    ...example, strength: { ...example.strength, turn: 9 },
  })), e => e.status === 502);
  const report = await coach(debateId, alice._id, async ({ json }) => {
    assert.equal(json, true);
    await assert.rejects(coach(debateId, alice._id), e => e.status === 409);
    return JSON.stringify(example);
  });
  assert.equal(report.score, 60);
  const path = '/api/debates/' + debateId;
  assert.equal((await request(path + '/coach', bobToken, 'POST')).status, 404);
  assert.equal((await request(path + '/coach', aliceToken, 'POST')).data.score, 60);
  assert.equal((await request(path + '/summary', aliceToken)).data.coaching.score, 60);
  assert.equal((await request('/api/analytics', aliceToken)).data.coaching[0].score, 60);
  await request(path, aliceToken, 'DELETE');
  assert.equal(await Debate.findById(debateId), null);
});

test('account deletion cascades private data and invalidates existing JWT', async () => {
  const doc = await upload(bob);
  const service = makeDebateService({ complete: async () => 'Reply', retrieve: async () => [] }); const debate = await service.createDebate(input(bob));
  assert.equal((await request('/api/auth/me', bobToken, 'DELETE', { confirmation: 'wrong' })).status, 400);
  assert.equal((await request('/api/auth/me', bobToken, 'DELETE', { confirmation: 'DELETE' })).status, 200);
  assert.equal(await Knowledge.countDocuments({ documentId: doc.documentId }), 0);
  assert.equal(await Document.countDocuments({ ownerId: bob._id }), 0);
  assert.equal(await Debate.countDocuments({ _id: debate.debateId }), 0);
  assert.equal(await Operation.countDocuments({ ownerId: bob._id }), 0);
  assert.equal((await request('/api/workspace', bobToken)).status, 401);
  assert.ok(await User.exists({ _id: alice._id }));
});
