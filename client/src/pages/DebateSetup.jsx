import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useDebate } from '../context/DebateContext';
import { debatesApi } from '../api/client';
import { PERSONALITIES } from '../constants/personalities';
import PersonaCard from '../components/PersonaCard';
import { ErrorNotice, PageHeader } from '../components/ui';
export default function DebateSetup() {
  const [params] = useSearchParams(); const [topic, setTopic] = useState(params.get('topic') || ''); const [argument, setArgument] = useState(''); const [stance, setStance] = useState('for'); const [persona, setPersona] = useState(PERSONALITIES.some(p => p.id === params.get('persona')) ? params.get('persona') : 'philosopher'); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const { setDebateConfig, setMessages } = useDebate(); const navigate = useNavigate();
  async function submit(e) {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const data = await debatesApi.create({ topic: topic.trim(), openingArgument: argument.trim(), stance, personalityId: persona });
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages([{ role: 'user', content: argument.trim(), time }, { role: 'ai', content: data.reply, sources: data.sources || [], time }]);
      setDebateConfig({ topic: topic.trim(), argument: argument.trim(), stance: stance === 'for' ? 'agree' : 'disagree', personality: PERSONALITIES.find(p => p.id === persona), debateId: data.debateId, persisted: !!data.persisted });
      navigate(data.debateId ? `/chat/${data.debateId}` : '/chat');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <><PageHeader eyebrow="THE ARENA OF IDEAS" title="What’s on your mind?" subtitle="Bring a conviction. Leave with a broader perspective."/><form className="setup-grid" onSubmit={submit}><section className="card form-card"><span className="step-label">01 / SET THE CONVERSATION</span><label htmlFor="topic">Your debate topic</label><input id="topic" required minLength={5} maxLength={200} value={topic} onChange={e => setTopic(e.target.value)} placeholder="Should artificial intelligence be regulated?"/><div className="chips">{['Universal basic income', 'The future of remote work', 'Climate change policy'].map(t => <button type="button" className="chip" key={t} onClick={() => setTopic(t)}>{t}</button>)}</div><label>Your position</label><div className="segmented">{[['for', 'In favor'], ['against', 'Against']].map(([v, text]) => <label key={v} className={stance === v ? 'active' : ''}><input type="radio" name="stance" value={v} checked={stance === v} onChange={() => setStance(v)}/>{text}</label>)}</div><label htmlFor="argument">Make your opening argument</label><textarea id="argument" required minLength={10} maxLength={2000} rows={6} value={argument} onChange={e => setArgument(e.target.value)} placeholder="I believe this because…"/><small>{argument.length}/2,000 characters · The AI will argue the opposing side.</small><ErrorNotice message={error}/><button className="btn full" disabled={busy}>{busy ? 'Preparing your first counterargument…' : 'Enter the debate'}<ArrowRight size={18}/></button></section><section><span className="step-label">02 / CHOOSE YOUR COUNTERPART</span><div className="persona-grid setup-personas">{PERSONALITIES.map(p => <PersonaCard key={p.id} persona={p} compact selected={persona === p.id} onSelect={setPersona}/>)}</div><div className="info-note"><Sparkles size={20}/><p>A strong argument starts with an open mind. Retrieved evidence is shown when available; AI responses can still be mistaken.</p></div></section></form></>;
}
