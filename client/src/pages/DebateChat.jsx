import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bookmark, BookOpen, Check, Flag, Mic, Send, Share2, Volume2, VolumeX } from 'lucide-react';
import { debatesApi } from '../api/client';
import { useDebate } from '../context/DebateContext';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { PERSONALITIES } from '../constants/personalities';
import { PERSONA_ICONS } from '../constants/personaDesign';
import { EmptyState, ErrorNotice, EvidenceCard, LoadingSkeleton, Modal, PageHeader } from '../components/ui';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import TimerBar from '../components/TimerBar';

export default function DebateChat() {
  const { id } = useParams(); const navigate = useNavigate(); const { user } = useAuth();
  const { debateConfig, setDebateConfig, messages, setMessages, voiceMode, setVoiceMode, timerSeconds, setTimerSeconds } = useDebate();
  const { data, toggleBookmark, saveEvidence, notify } = useWorkspace();
  const [loading, setLoading] = useState(!!id); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [input, setInput] = useState(''); const [ended, setEnded] = useState(false); const [confirm, setConfirm] = useState(false); const [revision, setRevision] = useState(0);
  const bottom = useRef(null); const lock = useRef(false);
  const { speak, stop, isSpeaking, isSupported: speechSupported } = useSpeechSynthesis();
  const { startListening, stopListening, transcript, isListening, isSupported: micSupported } = useSpeechRecognition();
  const timerEnd = useCallback(() => stopListening(), [stopListening]);
  useEffect(() => {
    if (!id) return;
    let active = true;
    debatesApi.get(id).then(({ debate, messages: rows }) => {
      if (!active) return;
      setDebateConfig({ ...debate, debateId: debate._id, persisted: true, stance: debate.stance === 'for' ? 'agree' : 'disagree', personality: PERSONALITIES.find(p => p.id === debate.personalityId) || PERSONALITIES[3] });
      setMessages(rows.map(m => ({ ...m, role: m.role === 'assistant' ? 'ai' : 'user', time: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
      setEnded(debate.status === 'ended'); setError('');
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, revision, setDebateConfig, setMessages]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length, busy]);
  const persona = debateConfig.personality || PERSONALITIES[3]; const Icon = PERSONA_ICONS[persona.id];
  const sources = messages.flatMap(m => m.sources || []); const evidenceCount = messages.filter(m => m.role === 'ai' && m.sources?.length).length;
  async function send(e) {
    e?.preventDefault(); const text = input.trim(); if (!text || lock.current || ended) return;
    lock.current = true; setBusy(true); setError(''); stop(); stopListening();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      const response = id ? await debatesApi.sendMessage(id, text) : await debatesApi.legacyChat({ topic: debateConfig.topic, stance: debateConfig.stance === 'agree' ? 'for' : 'against', personalityId: persona.id, messages: [...messages, { role: 'user', content: text }].map(m => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.content })) });
      setMessages(previous => [...previous, { role: 'user', content: text, time }, { role: 'ai', content: response.reply, sources: response.sources || [], time }]); setInput('');
      if (voiceMode) speak(response.reply);
    } catch (e) {
      setError(`${e.message}${id ? ' Your argument may already be saved. Reload the transcript before retrying.' : ''}`);
    } finally { setBusy(false); lock.current = false; }
  }
  async function end() {
    if (lock.current) return; lock.current = true; setBusy(true);
    try { if (id) await debatesApi.end(id); setEnded(true); setConfirm(false); stop(); stopListening(); if (id) navigate(user ? `/summary/${id}` : `/login?next=${encodeURIComponent(`/summary/${id}`)}`); }
    catch (e) { setError(e.message); } finally { setBusy(false); lock.current = false; }
  }
  async function share() {
    try { const text = `DebateGPT — ${debateConfig.topic}\n\n${messages.map(m => `${m.role === 'user' ? 'You' : persona.name}: ${m.content}`).join('\n\n')}`; await navigator.clipboard.writeText(text); notify('Transcript copied. Share it with someone who sees things differently.'); } catch { notify('Clipboard access was denied. Try your browser’s copy controls.'); }
  }
  if (loading) return <LoadingSkeleton count={4}/>;
  if (id && error && !debateConfig.topic) return <ErrorNotice message={error} retry={() => setRevision(v => v + 1)}/>;
  if (!debateConfig.topic) return <EmptyState title="An open arena. Your move." description="Choose a topic and a persona to start your debate." action="Set up a debate"/>;
  const bookmarked = data.bookmarks?.some(d => d._id === id);
  return <><PageHeader eyebrow="DEBATE ARENA" title={debateConfig.topic} subtitle={id ? 'Your conversation is saved as you go.' : 'Guest session · this conversation is not saved to the database.'}><button className="btn secondary" disabled={!id} onClick={() => toggleBookmark({ _id: id, topic: debateConfig.topic, personalityId: persona.id, createdAt: debateConfig.createdAt || new Date().toISOString(), status: ended ? 'ended' : 'active' })}><Bookmark size={16} fill={bookmarked ? 'currentColor' : 'none'}/>{bookmarked ? 'Saved' : 'Save'}</button><button className="icon-btn" onClick={share} aria-label="Copy transcript to share"><Share2 size={18}/></button><button className="btn secondary" onClick={() => setConfirm(true)} disabled={busy || ended}><Flag size={16}/>{ended ? 'Completed' : 'End debate'}</button></PageHeader>
    <div className="arena-grid"><section><div className="positions"><div><span className="avatar">{user?.name?.[0] || 'Y'}</span><span><strong>You</strong><small>{debateConfig.stance === 'agree' ? 'In favor' : 'Against'}</small></span></div><span className="vs">VS</span><div><span className={`persona-mark ${persona.id}`}><Icon size={22}/></span><span><strong>The {persona.name}</strong><small>{debateConfig.stance === 'agree' ? 'Against' : 'In favor'}</small></span></div></div>
    <div className="conversation" aria-label="Debate transcript">{messages.map((m, i) => <article className={`argument-card ${m.role}`} key={m._id || i}><header><span className={`persona-mark ${m.role === 'ai' ? persona.id : 'you'}`}>{m.role === 'ai' ? <Icon size={18}/> : 'Y'}</span><strong>{m.role === 'ai' ? `The ${persona.name}` : 'Your argument'}</strong><time>{m.time}</time><span className="argument-number">{String(i + 1).padStart(2, '0')}</span></header><p>{m.content}</p>{m.sources?.length > 0 && <details className="evidence-details"><summary><BookOpen size={15}/>{m.sources.length} retrieved reference{m.sources.length > 1 ? 's' : ''} · explore evidence</summary><small>Retrieved context, not independently verified citations.</small>{m.sources.map((s, n) => <EvidenceCard source={s} key={n} onSave={saveEvidence}/>)}</details>}</article>)}{busy && <div className="thinking" role="status"><span className="pulse-dot"/>{persona.name} is considering your perspective…</div>}<div ref={bottom}/></div>
    <ErrorNotice message={error} retry={id ? () => setRevision(v => v + 1) : undefined}/>{ended ? <div className="card"><Check size={22}/><h3>A good conversation stays with you.</h3><p>This debate is complete. Revisit the arguments or explore a new question.</p><Link className="btn" to={id ? `/summary/${id}` : '/setup'}>{id ? 'View summary' : 'Start another debate'}</Link></div> : <form className="composer" onSubmit={send}><div className="chips">{['What evidence supports that?', 'What about the long-term impact?', 'Consider the opposing view.'].map(t => <button type="button" className="chip" key={t} onClick={() => setInput(t)}>{t}</button>)}</div><label className="sr-only" htmlFor="reply">Your next argument</label><textarea id="reply" value={input} onChange={e => setInput(e.target.value)} maxLength={2000} rows={3} disabled={busy} placeholder="A different perspective? Make your case…" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}/>{isListening && <p role="status">Listening… {transcript}</p>}<div className="composer-toolbar"><div className="actions">{micSupported && <button type="button" className={`icon-btn ${isListening ? 'recording' : ''}`} aria-label={isListening ? 'Stop microphone' : 'Dictate argument'} disabled={busy} onClick={() => { stop(); if (isListening) stopListening(); else startListening(text => setInput(previous => `${previous} ${text}`.trim().slice(0, 2000))); }}><Mic size={19}/></button>}{speechSupported && <button type="button" className={`icon-btn ${voiceMode ? 'selected' : ''}`} aria-label={voiceMode ? 'Turn off spoken replies' : 'Turn on spoken replies'} aria-pressed={voiceMode} onClick={() => { setVoiceMode(!voiceMode); stop(); }}>{voiceMode ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button>}{isSpeaking && <button type="button" className="text-btn" onClick={stop}>Stop audio</button>}<Link className="icon-btn" to="/research" aria-label="Upload evidence in Research Mode"><BookOpen size={19}/></Link><select aria-label="Voice turn timer" value={timerSeconds} onChange={e => setTimerSeconds(Number(e.target.value))}><option value={0}>No timer</option><option value={30}>30s</option><option value={60}>60s</option><option value={90}>90s</option></select></div><button className="btn" disabled={busy || !input.trim()}>Send argument <Send size={16}/></button></div>{isListening && timerSeconds > 0 && <TimerBar duration={timerSeconds} isRunning={isListening} onTimeUp={timerEnd}/>}<small>Enter to send · Shift + Enter for a new line · {input.length}/2,000</small></form>}</section>
    <aside className="stack"><section className="card"><span className="eyebrow">YOUR COUNTERPART</span><span className={`persona-mark large ${persona.id}`}><Icon size={34}/></span><h3>The {persona.name}</h3><p>{persona.description}.</p><hr/><div className="section-heading"><small>Arguments</small><strong>{messages.length}</strong></div><div className="section-heading"><small>AI replies with context</small><strong>{evidenceCount}</strong></div></section><section className="card"><BookOpen size={23}/><h3>Evidence, not just eloquence.</h3><p>{sources.length ? 'Expand reference material beneath an argument, then save useful passages to your library.' : 'No retrieved sources yet. Add relevant research to the shared knowledge store.'}</p><Link className="text-link" to="/research">Explore Research Mode ↗</Link></section><blockquote className="margin-note">“The aim of argument should not be victory, but progress.”<cite>— Joseph Joubert</cite></blockquote></aside></div>
    {confirm && <Modal title="Ready to reflect?" onClose={() => setConfirm(false)}><p>Ending the debate closes new replies. Your saved transcript remains available.</p><div className="actions"><button className="btn secondary" onClick={() => setConfirm(false)}>Keep exploring</button><button className="btn" disabled={busy} onClick={end}>End debate</button></div></Modal>}</>;
}
