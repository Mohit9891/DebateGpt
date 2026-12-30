import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle, FileText } from 'lucide-react';
import { knowledgeApi } from '../api/client';
import { useRemote } from '../hooks/useRemote';
import { useWorkspace } from '../context/WorkspaceContext';
import { ErrorNotice, PageHeader } from '../components/ui';
import UploadZone from '../components/UploadZone';
const domains = ['science', 'law', 'economics', 'philosophy', 'health', 'general'];

export default function Research() {
  const [file, setFile] = useState(null);
  const [topic, setTopic] = useState('');
  const [domain, setDomain] = useState('general');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const { data, refresh, notify, error: loadError, loading } = useWorkspace();
  const readyCount = data.documents.filter(d => d.status === 'ready').length;
  const loadStats = useCallback(() => knowledgeApi.stats(readyCount), [readyCount]);
  const stats = useRemote(loadStats);
  const pdf = file?.name.toLowerCase().endsWith('.pdf');

  const current = data.documents.find(d => d._id === result?.documentId);
  function choose(next) {
    setError(''); setResult(null); setFile(null);
    if (next && !/\.(pdf|txt|md)$/i.test(next.name)) { setError('Choose a PDF, TXT, or Markdown document.'); return; }
    if (next && next.size > (/\.pdf$/i.test(next.name) ? 50 * 1024 * 1024 : 5 * 1024 * 1024)) { setError('This document exceeds the supported size limit.'); return; }
    if (next) setTopic(next.name.replace(/\.[^.]+$/, '').slice(0, 200));
    setUrl('');
    setFile(next);
  }
  async function submit(e) {
    e.preventDefault(); if (!file || busy) return;
    setBusy(true); setError(''); setResult(null); setProgress(0);
    try {
      let response;
      if (pdf) {
        const form = new FormData(); form.append('pdf', file, file.name); form.append('topic', topic.trim()); form.append('domain', domain); form.append('source', file.name.slice(0, 120));
        response = await knowledgeApi.uploadPdf(form, setProgress);
      } else {
        const text = await file.text(); if (text.trim().length < 50) throw new Error('Text documents need at least 50 characters.');
        response = await knowledgeApi.ingest({ text, topic: topic.trim(), domain, source: file.name.slice(0, 200), sourceUrl: url });
      }
      setResult({ name: file.name, topic: topic.trim(), ...response });
      notify('Upload received. Processing continues in the background.'); stats.retry(); setFile(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); await refresh(); }
  }
  return <>
    <PageHeader eyebrow="RESEARCH MODE" title="Debate with Your Own Documents" subtitle="Private research, evidence-supported arguments, and a broader perspective."/>
    <ErrorNotice message={loadError} retry={refresh}/>
    <div className="research-grid"><div className="stack">
      <div className="info-note"><BookOpen size={21}/><p><strong>Private by default.</strong> Files are temporarily stored during processing. Relevant excerpts are sent to the AI provider when you debate. Debates can use your research alongside explicitly public reference material. Manage and permanently delete uploads in your Library.</p></div>
      <form className="card form-card" onSubmit={submit}>
        <UploadZone file={file} onFile={choose} disabled={busy}/>
        <label htmlFor="research-topic">What is this document about?</label><input id="research-topic" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Renewable energy policy" required maxLength={200}/>
        <label htmlFor="domain">Knowledge domain</label><select id="domain" value={domain} onChange={e => setDomain(e.target.value)}>{domains.map(d => <option key={d} value={d}>{d}</option>)}</select>
        {file && !pdf && <><label htmlFor="source-url">Original source URL</label><input id="source-url" type="url" placeholder="https://example.org/research" value={url} onChange={e => setUrl(e.target.value)}/><small>Optional for your own notes.</small></>}
        <ErrorNotice message={error}/>
        {busy && <div role="status" className="upload-progress">{pdf && <progress max={100} value={progress}/>}<span>{pdf && progress < 100 ? `Uploading ${progress}%` : 'Processing text, creating embeddings, and storing private chunks…'}</span></div>}
        <button className="btn full" disabled={!file || busy}>{busy ? 'Processing your document…' : 'Upload & process privately'}</button>
        {result && <div role="status" className="success-notice"><CheckCircle size={20}/><div>
          <strong>{result.name}</strong><p>{current?.error || current?.status || 'Queued'}</p>
          {current?.status === 'ready' && <Link className="text-link" to={`/setup?topic=${encodeURIComponent(result.topic)}&document=${result.documentId}`}>Debate this document</Link>}
        </div></div>}
      </form>
      <section><div className="section-heading"><h2>Your recent documents</h2><Link to="/library" className="text-link">View library ↗</Link></div>{data.documents.slice(0, 3).map(d => <div className="document-row" key={d._id}><FileText size={23}/><div><strong>{d.name}</strong>
      {d.status === 'ready' && <Link className="text-link" to={`/setup?topic=${encodeURIComponent(d.topic)}&document=${d._id}`}>Debate this document</Link>}
      {d.error && <small>{d.error}</small>}<small>{d.chunks} chunks · {d.domain}</small></div><span className={`badge ${d.status === 'ready' ? 'green' : ''}`}>{d.status}</span></div>)}{!loading && !loadError && !data.documents.length && <p className="muted">Your account’s documents will appear here, across devices.</p>}</section>
    </div><aside className="stack"><section className="card"><span className="eyebrow">HOW IT WORKS</span>{[['01', 'Bring a source', 'PDF, TXT or Markdown. English OCR supports up to 25 scanned pages.'], ['02', 'We find the substance', 'Text becomes searchable private chunks with source metadata.'], ['03', 'Put ideas to the test', 'Relevant passages can appear beneath your AI arguments.']].map(([n, t, d]) => <div className="how-step" key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></div>)}</section><section className="card"><h3>Available knowledge</h3><ErrorNotice message={stats.error} retry={stats.retry}/><strong className="big-number">{stats.data?.total ?? '—'}</strong><p>Your private chunks plus explicitly public references. Other users’ private content is excluded.</p></section></aside></div>
  </>;
}
