import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { knowledgeApi } from '../api/client';
import { DebateCard, EmptyState, ErrorNotice, EvidenceCard, LoadingSkeleton, Modal, PageHeader, SearchBar } from '../components/ui';

export default function Library() {
  const { data, toggleBookmark, removeItem, loading, error, refresh } = useWorkspace();
  const [tab, setTab] = useState('documents');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [passage, setPassage] = useState('');
  const [selected, setSelected] = useState(null);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const items = (data[tab] || []).filter(d => tab !== 'documents' || status === 'all' || d.status === status)
    .filter(d => `${d.name || ''} ${d.topic || ''} ${d.source || ''} ${d.chunk || ''}`.toLowerCase().includes(query.toLowerCase()));
  async function openDocument(item) {
    setBusy(true); setActionError('');
    try { setPassage(''); setSelected(await knowledgeApi.get(item._id)); } catch (e) { setActionError(e.message); } finally { setBusy(false); }
  }
  async function confirmDelete() {
    setBusy(true); setActionError('');
    try { await removeItem(tab, remove); setRemove(null); }
    catch (e) { setActionError(e.message); } finally { setBusy(false); }
  }
  return <>
    <PageHeader title="A library for your thinking." subtitle="Private research and saved ideas, synced to your account."><Link className="btn" to="/research"><Plus size={18}/> Upload document</Link></PageHeader>
    <div className="info-note"><FileText size={20}/><p>Your uploads are private. Deleting a document removes its searchable chunks and saved evidence references. Generated debate prose remains until you delete that debate. Original files are not retained; extracted text is available below.</p></div>
    <div className="tabs">{[['documents', 'My documents'], ['evidence', 'Saved evidence'], ['bookmarks', 'Bookmarked debates']].map(([value, title]) => <button key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setQuery(''); setStatus('all'); }} className={tab === value ? 'active' : ''}>{title} <span>{data[value]?.length || 0}</span></button>)}</div>
    {tab === 'documents' && <select className="library-status" aria-label="Filter by document status" value={status} onChange={e => setStatus(e.target.value)}>
      <option value="all">All documents</option><option value="ready">Ready</option>
      <option value="processing">Processing</option><option value="failed">Failed</option>
    </select>}
    <SearchBar value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your library…"/>
    <ErrorNotice message={error} retry={refresh}/><ErrorNotice message={actionError}/>
    {loading && !data[tab]?.length ? <LoadingSkeleton/> : <div className="stack library-list">{items.map(item => tab === 'documents' ? <article className="document-row" key={item._id}><span className="icon-tile"><FileText size={22}/></span><div><button className="text-btn" disabled={busy} onClick={() => openDocument(item)}>{item.name}</button><small>{item.domain} · {item.chunks} chunks · {new Date(item.createdAt).toLocaleDateString()}</small>{item.error && <small>{item.error}</small>}</div><span className={`badge ${item.status === 'ready' ? 'green' : ''}`}>{item.status}</span><button className="icon-btn" disabled={busy} aria-label={`Delete ${item.name}`} onClick={() => setRemove(item)}><Trash2 size={17}/></button></article> : tab === 'bookmarks' ? <DebateCard key={item._id} debate={item} saved onSave={toggleBookmark}/> : <div key={item._id}><EvidenceCard source={item}/><button className="text-btn" onClick={() => setRemove(item)}>Remove saved evidence</button></div>)}</div>}
    {!loading && !items.length && !error && <EmptyState title={query || status !== 'all' ? 'No matching items' : 'Keep the ideas worth keeping.'} description="Save evidence from a debate, bookmark a conversation, or upload your first private source." action="Explore Research Mode" to="/research"/>}
    {selected && <Modal title={selected.document.name} onClose={() => setSelected(null)}><dl className="detail-list"><dt>Topic</dt><dd>{selected.document.topic}</dd><dt>Status</dt><dd>{selected.document.status}</dd><dt>Visibility</dt><dd>{selected.document.visibility}</dd><dt>Chunks stored</dt><dd>{selected.document.chunks}</dd></dl><p>Extracted passages (up to 200 shown). The original file remains on your device.</p><SearchBar value={passage} onChange={e => setPassage(e.target.value)} placeholder="Find text in these passages"/>
      {!selected.chunks.some(c => c.chunk.toLowerCase().includes(passage.toLowerCase())) && <p role="status">No matching passages.</p>}
      {selected.chunks.filter(c => c.chunk.toLowerCase().includes(passage.toLowerCase())).map(chunk => <EvidenceCard key={chunk._id} source={chunk}/>)}{selected.document.status === 'ready' && <Link className="btn" to={`/setup?topic=${encodeURIComponent(selected.document.topic)}&document=${selected.document._id}`}>Debate this document</Link>}</Modal>}
    {remove && <Modal title={tab === 'documents' ? 'Delete this private document?' : 'Remove this saved item?'} onClose={() => { if (!busy) setRemove(null); }}><p>{tab === 'documents' ? 'This permanently deletes the document record and its searchable chunks. Copied source panels and saved evidence references are also removed. This cannot be undone.' : 'This removes the saved item from your account on every device.'}</p><ErrorNotice message={actionError}/><div className="actions"><button className="btn secondary" disabled={busy} onClick={() => setRemove(null)}>Cancel</button><button className="btn" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete'}</button></div></Modal>}
  </>;
}
