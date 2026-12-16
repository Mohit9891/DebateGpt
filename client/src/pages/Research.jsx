import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle, FileText } from 'lucide-react';
import { knowledgeApi } from '../api/client';
import { useRemote } from '../hooks/useRemote';
import { useWorkspace } from '../context/WorkspaceContext';
import { ErrorNotice, PageHeader } from '../components/ui';
import UploadZone from '../components/UploadZone';
const domains = ['science', 'law', 'economics', 'philosophy', 'health', 'general'];
export default function Research() {
  const [file, setFile] = useState(null); const [topic, setTopic] = useState(''); const [domain, setDomain] = useState('general'); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const [progress, setProgress] = useState(0); const [error, setError] = useState(''); const [result, setResult] = useState(null);
  const stats = useRemote(knowledgeApi.stats); const { data, update, notify } = useWorkspace();
  const pdf = file?.name.toLowerCase().endsWith('.pdf');
  function choose(next) {
    setError(''); setResult(null);
    if (next && !/\.(pdf|txt|md)$/i.test(next.name)) { setError('Choose a PDF, TXT, or Markdown document.'); return; }
    if (next && next.size > (/\.pdf$/i.test(next.name) ? 15 * 1024 * 1024 : 500 * 1024)) { setError('This document exceeds the supported size limit.'); return; }
    setFile(next);
  }
  async function submit(e) {
    e.preventDefault(); if (!file || busy) return;
    setBusy(true); setError(''); setResult(null); setProgress(0);
    try {
      let response;
      if (pdf) { const form = new FormData(); form.append('pdf', file, file.name); form.append('topic', topic.trim()); form.append('domain', domain); form.append('source', file.name); response = await knowledgeApi.uploadPdf(form, setProgress); }
      else { const text = await file.text(); if (text.trim().length < 50) throw new Error('Text documents need at least 50 characters.'); response = await knowledgeApi.ingest({ text, topic: topic.trim(), domain, source: file.name, sourceUrl: url }); }
      const receipt = { id: crypto.randomUUID(), name: file.name, topic: topic.trim(), domain, chunks: response.chunks, skipped: response.skipped || 0, pages: response.pages, createdAt: new Date().toISOString() };
      update('documents', list => [receipt, ...list]); setResult(receipt); notify('Document processed by the knowledge API.'); stats.retry(); setFile(null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <><PageHeader eyebrow="RESEARCH MODE" title="Debate with Your Own Documents" subtitle="Upload research papers, articles or notes and challenge ideas using your own sources."/><div className="research-grid"><div className="stack"><div className="info-note"><BookOpen size={21}/><p><strong>Know where your research goes.</strong> Uploads enter the shared knowledge store and may inform other users’ debates. Personal document isolation and deletion are not available yet. Use documents you’re comfortable sharing.</p></div><form className="card form-card" onSubmit={submit}><UploadZone file={file} onFile={choose} disabled={busy}/><label htmlFor="research-topic">What is this document about?</label><input id="research-topic" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Renewable energy policy" required maxLength={200}/><label htmlFor="domain">Knowledge domain</label><select id="domain" value={domain} onChange={e => setDomain(e.target.value)}>{domains.map(d => <option key={d} value={d}>{d}</option>)}</select>{file && !pdf && <><label htmlFor="source-url">Original source URL</label><input id="source-url" type="url" required placeholder="https://example.org/research" value={url} onChange={e => setUrl(e.target.value)}/><small>The text-ingestion API requires a source URL.</small></>}<ErrorNotice message={error}/>{busy && <div role="status" className="upload-progress">{pdf && <progress max={100} value={progress}/>}<span>{pdf && progress < 100 ? `Uploading ${progress}%` : 'Processing text, creating embeddings, and storing chunks…'}</span></div>}<button className="btn full" disabled={!file || busy}>{busy ? 'Processing your document…' : 'Upload & process document'}</button>{result && <div className="success-notice"><CheckCircle size={20}/><div><strong>{result.name} processed</strong><p>{result.chunks} chunks stored · {result.skipped} duplicates skipped</p><Link className="text-link" to={`/setup?topic=${encodeURIComponent(result.topic)}`}>Start a debate on this topic ↗</Link></div></div>}</form><section><div className="section-heading"><h2>Recent uploads</h2><Link to="/library" className="text-link">View library ↗</Link></div>{data.documents?.slice(0, 3).map(d => <div className="document-row" key={d.id}><FileText size={23}/><div><strong>{d.name}</strong><small>{d.chunks} chunks stored · {d.domain}</small></div><span className="badge green">Processed</span></div>)}{!data.documents?.length && <p className="muted">Your successful uploads from this browser will appear here.</p>}</section></div><aside className="stack"><section className="card"><span className="eyebrow">HOW IT WORKS</span>{[['01', 'Bring a source', 'PDF text, research notes, or Markdown. Scanned PDFs need a text layer.'], ['02', 'We find the substance', 'The server splits text into chunks and builds searchable embeddings.'], ['03', 'Put ideas to the test', 'Relevant passages can appear beneath AI arguments as expandable evidence.']].map(([n, t, d]) => <div className="how-step" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</section><section className="card"><h3>Shared knowledge store</h3><ErrorNotice message={stats.error} retry={stats.retry}/><strong className="big-number">{stats.data?.total ?? '—'}</strong><p>Searchable chunks across the shared corpus, not your personal upload count.</p></section><div className="margin-note">Try a policy paper, a scientific abstract, or two opposing editorials.</div></aside></div></>;
}
