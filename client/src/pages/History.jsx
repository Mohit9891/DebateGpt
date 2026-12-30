import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { debatesApi } from '../api/client';
import { useRemote } from '../hooks/useRemote';
import { useWorkspace } from '../context/WorkspaceContext';
import { DebateCard, EmptyState, ErrorNotice, LoadingSkeleton, Modal, PageHeader, SearchBar } from '../components/ui';

export default function History() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const [order, setOrder] = useState('recent');
  const [until, setUntil] = useState('');
  function clear() {
    setParams({}, { replace: true });
    setStatus('all'); setPersona('all'); setDate(''); setUntil(''); setOrder('recent');
  }
  const [status, setStatus] = useState('all');
  const [date, setDate] = useState('');
  const [persona, setPersona] = useState('all');
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remote = useRemote(debatesApi.list);
  const { data, toggleBookmark, refresh } = useWorkspace();
  const debates = (remote.data || []).filter(d => d.topic.toLowerCase().includes(query.toLowerCase()) && (persona === 'all' || (persona === 'custom' && d.persona) || d.personalityId === persona) && (!date || new Date(d.createdAt) >= new Date(date + 'T00:00:00')) && (!until || new Date(d.createdAt) <= new Date(until + 'T23:59:59.999')) && (status === 'all' || (status === 'saved' ? data.bookmarks.some(b => b._id === d._id) : d.status === status)))
    .sort((a,b) => {
      if (order === 'turns') return b.turns - a.turns;
      if (order === 'topic') return a.topic.localeCompare(b.topic);
      return (new Date(b.createdAt) - new Date(a.createdAt)) * (order === 'recent' ? 1 : -1);
    });
  async function confirmDelete() {
    setBusy(true); setError('');
    try { await debatesApi.remove(remove._id); setRemove(null); remote.retry(); await refresh(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <><PageHeader title="Your ideas, in good company." subtitle="Revisit an argument. Pick up a conversation. See how your thinking evolves."><Link className="btn" to="/setup"><Plus size={18}/> New debate</Link></PageHeader>
    <div className="tabs" role="group" aria-label="Debate status">{[['all', 'All debates'], ['active', 'In progress'], ['ended', 'Completed'], ['saved', 'Bookmarked']].map(([value, title]) => <button key={value} aria-pressed={status === value} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>{title}</button>)}</div>
    <div className="filter-bar history-tools"><SearchBar value={query} onChange={e => setParams({ q: e.target.value }, { replace: true })} placeholder="Search topics…"/><select aria-label="Filter by persona" value={persona} onChange={e => setPersona(e.target.value)}><option value="all">All personas</option><option value="custom">Custom personas</option>{['scientist', 'lawyer', 'doctor', 'economist', 'journalist', 'philosopher'].map(p => <option key={p}>{p}</option>)}</select><label className="date-filter">Since <input aria-label="Debates since date" type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
      <label className="date-filter">Until <input type="date" min={date} value={until} onChange={e => setUntil(e.target.value)}/></label>
      <select aria-label="Sort debates" value={order} onChange={e => setOrder(e.target.value)}>
        <option value="recent">Newest first</option><option value="old">Oldest first</option>
        <option value="turns">Most turns</option><option value="topic">Topic A to Z</option>
      </select>
      <button className="text-btn" onClick={clear}>Clear filters</button>
    </div>
    {!remote.loading && !remote.error && <p className="result-count" role="status">{debates.length} of {remote.data?.length} debates</p>}
    <ErrorNotice message={remote.error} retry={remote.retry}/>
    {!remote.error && (remote.loading ? <LoadingSkeleton count={4}/> : debates.length ? <div className="stack tight">{debates.map(d => <div key={d._id}><DebateCard debate={d} onSave={toggleBookmark} saved={data.bookmarks.some(b => b._id === d._id)}/><button className="text-btn" onClick={() => { setError(''); setRemove(d); }}><Trash2 size={14}/> Delete debate</button></div>)}</div> : <EmptyState title="No debates here just yet." description="Try another filter or start a conversation worth coming back to." action="Start a debate"/>)}
    <p className="footnote">Showing up to 100 recent debates. Bookmarks sync to your account across devices.</p>
    {remove && <Modal title="Permanently delete this debate?" onClose={() => { if (!busy) setRemove(null); }}><p>“{remove.topic}” and its messages, feedback, and bookmarks will be removed. This cannot be undone.</p><ErrorNotice message={error}/><div className="actions"><button className="btn secondary" disabled={busy} onClick={() => setRemove(null)}>Cancel</button><button className="btn" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete debate'}</button></div></Modal>}
  </>;
}
