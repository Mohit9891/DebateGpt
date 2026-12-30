import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BrainCircuit, Check, ChevronDown, FileText, Mic, MessageSquare, Sparkles, Volume2 } from 'lucide-react';
import { formats, levels } from '../constants/practice';
import { useReplyStream } from '../hooks/useReplyStream';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDebate } from '../context/DebateContext';
import { debatesApi } from '../api/client';
import { PERSONALITIES, customOpponents } from '../constants/personalities';
import PersonaAvatar from '../components/PersonaAvatar';
import { ErrorNotice } from '../components/ui';
import './DebateSetup.css';

const stages = [
  ['topic', 'Your topic', 'Start with a question'],
  ['voice', 'Voice input', 'Optional dictation'],
  ['analysis', 'Analyze input', 'Relevant context'],
  ['avatar', 'AI avatar', 'Free voice conversation'],
];

export default function DebateSetup() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const stream = useReplyStream();
  const { data: workspace } = useWorkspace();
  const { setDebateConfig, setMessages } = useDebate();
  const [topic, setTopic] = useState(params.get('topic') || '');
  const [argument, setArgument] = useState('');
  const [stance, setStance] = useState(params.get('stance') === 'against' ? 'against' : 'for');
  const [persona, setPersona] = useState(PERSONALITIES.some(p => p.id === params.get('persona')) ? params.get('persona') : 'philosopher');
  const [mode, setMode] = useState('standard');
  const [difficulty, setDifficulty] = useState('intermediate');
  const [roundSeconds, setSeconds] = useState(0);
  const [documentIds, setDocumentIds] = useState(() => params.getAll('document').filter(Boolean).slice(0, 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opponents = [...customOpponents(workspace.personas), ...PERSONALITIES];
  const selectedPersona = opponents.find(p => p.id === persona) || PERSONALITIES[3];
  const documents = workspace.documents.filter(d => d.status === 'ready');
  const mic = useSpeechRecognition();

  function dictate() {
    if (mic.isListening) return mic.stopListening();
    mic.startListening(text => { if (text) setArgument(previous => [previous.trim(), text].filter(Boolean).join(' ')); });
  }

  async function submit(e, entryMode = 'video') {
    e?.preventDefault();
    if (busy || topic.trim().length < 5) return;
    setBusy(true); setError('');
    try {
      const cleanTopic = topic.trim();
      const opening = argument.trim() || `Let's examine ${cleanTopic} from both sides.`;
      const result = await debatesApi.create({ mode, difficulty, roundSeconds, topic: cleanTopic, openingArgument: opening, stance, personalityId: persona, documentIds: documentIds.length ? documentIds : undefined }, stream.begin());
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages([{ role: 'user', content: opening, time }, { role: 'ai', content: result.reply, sources: result.sources || [], time }]);
      setDebateConfig({ mode, difficulty, roundSeconds, topic: cleanTopic, argument: opening, stance: stance === 'for' ? 'agree' : 'disagree', personality: selectedPersona, debateId: result.debateId, persisted: !!result.persisted });
      const destination = result.debateId ? `/chat/${result.debateId}` : '/chat';
      if (entryMode === 'video') {
        navigate(`${destination}?video=1`);
      } else {
        navigate(`${destination}?text=1`);
      }
    } catch (e) { setError(e.name === 'AbortError' ? 'Generation stopped. Retry to continue.' : e.message); }
    finally { setBusy(false); }
  }

  return <main className="talking-start">
    <header className="talking-heading"><div><span className="eyebrow">DEBATEGPT · LIVE ARENA</span><h1>Bring a question.<br/><em>Meet its other side.</em></h1><p>Start with a topic and your AI counterpart will introduce the question, share an opening perspective, and talk it through with you.</p></div><div className="live-pill"><span/>Live voice conversation</div></header>
    <form className="talking-window" onSubmit={submit}>
      <section className="talking-input card">
        <div className="panel-title"><span className="panel-icon"><Mic size={17}/></span><div><span className="eyebrow">YOUR TOPIC + VOICE</span><h2>What should we explore?</h2></div></div>
        <label htmlFor="topic">Debate topic</label>
        <textarea id="topic" required minLength={5} maxLength={200} rows={3} value={topic} onChange={e => setTopic(e.target.value)} placeholder="Should artificial intelligence be regulated?" autoFocus/>
        <div className="topic-suggestions">{['Universal basic income', 'The future of remote work', 'Climate change policy'].map(item => <button type="button" className="mini-chip" key={item} onClick={() => setTopic(item)}>{item}</button>)}</div>
        <div className="voice-capture" data-listening={mic.isListening}>
          <button type="button" className={`record-button ${mic.isListening ? 'recording' : ''}`} onClick={dictate} aria-label={mic.isListening ? 'Stop voice input' : 'Add voice input'}><Mic size={19}/></button>
          <div className="waveform" aria-hidden="true">{[12,22,16,34,20,44,28,52,25,38,17,29,12].map((height, i) => <i key={i} style={{ '--bar-height': `${height}px` }}/>)}</div>
          <div><strong>{mic.isListening ? 'Listening…' : 'Add a voice note'}</strong><small>{mic.isListening ? 'Speak your opening thought' : mic.isSupported ? 'Or dictate your first idea' : 'Microphone unavailable · type instead'}</small></div>
        </div>
        {argument && <div className="draft-preview"><Volume2 size={14}/><span>{argument}</span><button type="button" onClick={() => setArgument('')}>Clear</button></div>}
        <div className="or-divider"><span>or continue with topic only</span></div>
        <div className="upload-honesty"><span>Chat with an animated AI persona and free browser voice. No paid video service needed.</span></div>
        <div className="position-row"><span>Your position</span><div className="segmented">{[['for', 'In favor'], ['against', 'Against']].map(([value, label]) => <label key={value} className={stance === value ? 'active' : ''}><input type="radio" name="stance" value={value} checked={stance === value} onChange={() => setStance(value)}/>{label}</label>)}</div></div>
        <ErrorNotice message={error}/>
        {busy && <div className="generation-status" role="status"><span className="spinner"/>{stream.draft || 'Preparing your voice conversation…'}<button type="button" onClick={stream.cancel}>Stop</button></div>}
        <button className="btn talking-primary" type="submit" disabled={busy || topic.trim().length < 5}>{busy ? 'Preparing conversation…' : 'Start free avatar conversation'}<ArrowRight size={18}/></button>
        <button className="text-btn talking-text-entry" type="button" disabled={busy || topic.trim().length < 5} onClick={() => submit(null, 'text')}><MessageSquare size={15}/> Enter text chat instead</button>
      </section>

      <section className="talking-avatar card">
        <div className="avatar-card-top"><span className="ai-label"><Sparkles size={13}/> AI AVATAR</span><span className="avatar-ready"><span/> Ready when you are</span></div>
        <div className="avatar-preview"><PersonaAvatar persona={selectedPersona}/><div className="avatar-preview-label"><strong>The {selectedPersona.name}</strong><small>{selectedPersona.description}</small></div></div>
        <div className="avatar-preview-footer"><span><BrainCircuit size={15}/> Will speak your topic first</span><span>AI-generated</span></div>
      </section>

      <section className="talking-process card"><div className="process-heading"><div><span className="eyebrow">THE CONVERSATION FLOW</span><h2>From question to dialogue</h2></div><span className="process-count">01 / 04</span></div><div className="process-line">{stages.map(([id, title, detail], index) => <div className={`process-step ${index === 0 ? 'current' : ''}`} key={id}><span className="process-number">{index === 0 ? <Check size={13}/> : String(index + 1).padStart(2, '0')}</span><strong>{title}</strong><small>{detail}</small>{index < stages.length - 1 && <span className="process-arrow">→</span>}</div>)}</div></section>

      <section className="talking-options card"><div className="panel-title"><span className="panel-icon"><Sparkles size={17}/></span><div><span className="eyebrow">YOUR COUNTERPART</span><h2>Choose a perspective</h2></div></div><div className="persona-strip">{opponents.map(item => <button type="button" key={item.id} className={`persona-choice ${persona === item.id ? 'selected' : ''}`} onClick={() => setPersona(item.id)}><PersonaAvatar persona={item} compact/><span>{item.name}</span>{persona === item.id && <Check size={14}/>}</button>)}</div><details className="advanced-options"><summary><ChevronDown size={15}/> Research and practice settings</summary><div className="advanced-grid"><label>Debate mode<select value={mode} onChange={e => setMode(e.target.value)}>{Object.entries(formats).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select></label><label>Difficulty<select value={difficulty} onChange={e => setDifficulty(e.target.value)}>{Object.keys(levels).map(id => <option key={id} value={id}>{id[0].toUpperCase() + id.slice(1)}</option>)}</select></label><label>Time per turn<select value={roundSeconds} onChange={e => setSeconds(Number(e.target.value))}><option value={0}>Untimed</option>{[60,120,180].map(n => <option key={n} value={n}>{n} seconds</option>)}</select></label><div className="source-select"><span>Private research</span><select value="" onChange={e => e.target.value && setDocumentIds([...documentIds, e.target.value])} disabled={!documents.length || documentIds.length >= 5}><option value="">{documents.length ? 'Choose a document' : 'No ready documents'}</option>{documents.map(doc => <option key={doc._id} value={doc._id} disabled={documentIds.includes(doc._id)}>{doc.name}</option>)}</select>{documentIds.length > 0 && <small><FileText size={13}/> {documentIds.length} selected · up to 5</small>}</div></div></details></section>
    </form>
  </main>;
}
