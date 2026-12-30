import PersonaAvatar, { AvatarControls } from '../components/PersonaAvatar';
import PracticeClock from '../components/PracticeClock';
import Markdown from 'react-markdown';
import { useReplyStream } from '../hooks/useReplyStream';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bookmark, BookOpen, Check, ChevronRight, Copy, Flag, Headphones, Lightbulb, Mic, Play, Send, Share2, Sparkles, Volume2, VolumeX, WandSparkles } from 'lucide-react';
import { debatesApi } from '../api/client';
import { useDebate } from '../context/DebateContext';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { PERSONALITIES } from '../constants/personalities';
import { PERSONA_ICONS } from '../constants/personaDesign';
import { EmptyState, ErrorNotice, EvidenceCard, LoadingSkeleton, Modal } from '../components/ui';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import TimerBar from '../components/TimerBar';
import './DebateArena.css';

function SafeLink({ href, children }) {
  return /^https?:\/\//i.test(href || '')
    ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    : <>{children}</>;
}

export default function DebateChat() {
  const { id } = useParams();
  return <DebateSession key={id || 'guest'} />;
}

function DebateSession() {
  const stream = useReplyStream();
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { debateConfig, setDebateConfig, messages, setMessages, voiceMode, setVoiceMode, timerSeconds, setTimerSeconds } = useDebate();
  const { data, toggleBookmark, saveEvidence, notify } = useWorkspace();
  const [loading, setLoading] = useState(!!id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [ended, setEnded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [revision, setRevision] = useState(0);
  const [failedTurn, setFailedTurn] = useState(null);
  const bottom = useRef(null);
  const lock = useRef(false);
  const { speak, stop, isSpeaking, mouthOpen, error: audioError, isSupported: speechSupported } = useSpeechSynthesis();
  const { startListening, stopListening, phase, error: micError, transcript, isListening, isSupported: micSupported } = useSpeechRecognition();
  const autoRead = useRef(voiceMode);

  useEffect(() => { autoRead.current = voiceMode; }, [voiceMode]);

  function toggleMic() {
    if (isListening) return stopListening();
    stop();
    startListening(text => {
      if (!text) return;
      setInput(previous => [previous.trim(), text].filter(Boolean).join(' '));
      document.getElementById('reply')?.focus();
    });
  }

  useEffect(() => {
    if (!id) return;
    let active = true;
    debatesApi.get(id).then(({ debate, messages: rows }) => {
      if (!active) return;
      setDebateConfig({ ...debate, debateId: debate._id, persisted: true, stance: debate.stance === 'for' ? 'agree' : 'disagree', personality: debate.persona || PERSONALITIES.find(persona => persona.id === debate.personalityId) || PERSONALITIES[3] });
      setMessages(rows.map(message => ({ ...message, role: message.role === 'assistant' ? 'ai' : 'user', time: new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
      setEnded(debate.status === 'ended');
      setError('');
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, revision, setDebateConfig, setMessages]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: data.reducedMotion ? 'instant' : 'smooth', block: 'end' });
  }, [messages.length, busy, data.reducedMotion]);

  const { mode = 'standard', difficulty = 'intermediate', roundSeconds = 0 } = debateConfig;
  const turns = messages.filter(message => message.role === 'user').length;
  const persona = debateConfig.personality || PERSONALITIES[3];
  const Icon = PERSONA_ICONS[persona.id] || Lightbulb;
  const evidenceCount = messages.filter(message => message.role === 'ai' && message.sources?.length).length;
  const bookmarked = data.bookmarks?.some(debate => debate._id === id);

  async function send(event, regenerate = false, voice) {
    event?.preventDefault();
    const text = regenerate ? messages.at(-2)?.content : (voice?.text ?? input).trim();
    if (!text || text.length > 2000 || input.length > 2000 || lock.current || ended || isListening) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setFailedTurn(null);
    stop();
    stopListening();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      const options = stream.begin();
      const history = regenerate ? messages.slice(0, -2) : messages;
      const response = id
        ? await debatesApi.sendMessage(id, text, options, regenerate ? messages.at(-1)._id : undefined, voice?.language)
        : await debatesApi.legacyChat({ language: voice?.language, mode, difficulty, topic: debateConfig.topic, stance: debateConfig.stance === 'agree' ? 'for' : 'against', personalityId: persona.id, messages: [...history, { role: 'user', content: text }].map(message => ({ role: message.role === 'ai' ? 'assistant' : 'user', content: message.content })).slice(-20) }, options);
      if (options.signal.aborted) return;
      if (response.ended) setEnded(true);
      if (!regenerate) setInput('');
      if (id) {
        try {
          const saved = await debatesApi.get(id);
          if (options.signal.aborted) return;
          setEnded(saved.debate.status === 'ended');
          setMessages(saved.messages.map(message => ({ ...message, role: message.role === 'assistant' ? 'ai' : 'user', time: new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
        } catch {
          setError('Your reply was saved, but the transcript could not refresh. Reload it before continuing.');
          return;
        }
      } else {
        setMessages([...history, { role: 'user', content: text, time }, { role: 'ai', content: response.reply, sources: response.sources || [], time }]);
      }
      if (!voice && autoRead.current && !options.signal.aborted) speak(response.reply);
      return response;
    } catch (e) {
      if (e.name === 'AbortError') {
        if (id) setRevision(value => value + 1);
        setError('Generation stopped.');
        return;
      }
      setFailedTurn({ text, regenerate, voice });
      setError(e.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function end() {
    if (lock.current) return;
    setFailedTurn(null);
    lock.current = true;
    setBusy(true);
    try {
      if (id) await debatesApi.end(id);
      setEnded(true);
      setConfirm(false);
      stop();
      stopListening();
      if (id) navigate(user ? `/summary/${id}` : `/login?next=${encodeURIComponent(`/summary/${id}`)}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function share() {
    try {
      const text = `DebateGPT — ${debateConfig.topic}\n\n${messages.map(message => `${message.role === 'user' ? 'You' : persona.name}: ${message.content}`).join('\n\n')}`;
      await navigator.clipboard.writeText(text);
      notify('Transcript copied. Share it with someone who sees things differently.');
    } catch {
      notify('Clipboard access was denied. Try your browser’s copy controls.');
    }
  }

  if (loading) return <LoadingSkeleton count={4}/>;
  if (id && error && debateConfig.debateId !== id) return <ErrorNotice message={error} retry={() => setRevision(value => value + 1)}/>;
  if (!debateConfig.topic) return <EmptyState title="An open arena. Your move." description="Choose a topic and a persona to start your debate." action="Set up a debate"/>;

  const status = isListening ? 'Listening to you' : busy ? 'Thinking through your argument' : isSpeaking ? 'Speaking' : ended ? 'Debate complete' : 'Ready to debate';
  return <main className="arena-studio">
    <header className="arena-topline">
      <div className="arena-topic"><span className="arena-topic-dot"/><span className="eyebrow">CURRENT DEBATE</span><strong>{debateConfig.topic}</strong><button className="icon-btn" aria-label="Edit topic" onClick={() => navigate(`/setup?topic=${encodeURIComponent(debateConfig.topic)}`)}>Edit</button></div>
      <div className="arena-top-actions"><button className="icon-btn" disabled={!id} onClick={() => toggleBookmark({ _id: id, topic: debateConfig.topic, personalityId: persona.id, createdAt: debateConfig.createdAt || new Date().toISOString(), status: ended ? 'ended' : 'active' })} aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark debate'}><Bookmark size={17} fill={bookmarked ? 'currentColor' : 'none'}/></button><button className="icon-btn" onClick={share} aria-label="Share transcript"><Share2 size={17}/></button><button className="btn secondary" onClick={() => { stop(); setConfirm(true); }} disabled={busy || ended || isListening}><Flag size={15}/>{ended ? 'Completed' : 'End debate'}</button></div>
    </header>

    <div className="arena-studio-grid">
      <section className="avatar-experience-card">
        <div className="studio-card-heading"><div><span className="eyebrow">AI VOICE EXPERIENCE</span><h1>Think out loud.</h1></div><span className="live-status"><i/>{status}</span></div>
        <div className={`avatar-orbit ${isSpeaking || isListening ? 'active' : ''}`} data-listening={isListening}>
          <span className="orbit-ring orbit-ring-one"/><span className="orbit-ring orbit-ring-two"/>
          <div className="avatar-glow"><PersonaAvatar persona={persona} state={isListening ? 'listening' : busy ? 'thinking' : isSpeaking ? 'speaking' : 'idle'} mouthOpen={mouthOpen}/></div>
          <span className="avatar-state-badge"><i/>{isSpeaking ? 'Speaking' : isListening ? 'Listening' : 'Online'}</span>
        </div>
        <div className="avatar-identity"><div className={`persona-mark ${persona.id}`}><Icon size={18}/></div><div><h2>The {persona.name}</h2><p>{persona.description}</p></div></div>
        <div className="voice-waveform" data-active={isSpeaking || isListening} aria-label={isSpeaking ? 'AI is speaking' : 'Voice activity'}>{[14, 25, 18, 35, 22, 42, 28, 48, 24, 36, 17, 29, 13].map((height, index) => <i key={index} style={{ '--wave-height': `${height}px` }}/>)}</div>
        <div className="avatar-actions"><button className={`btn arena-speak ${isListening ? 'recording' : ''}`} onClick={toggleMic} disabled={busy || ended}><Mic size={17}/>{isListening ? 'Stop listening' : 'Speak to AI'}</button>{speechSupported && <button className="btn secondary" onClick={() => messages.at(-1) && speak(messages.at(-1).content)} disabled={busy || !messages.length}><Play size={16}/>Replay reply</button>}</div>
        <div className="voice-preferences"><Headphones size={15}/><span>Browser voice</span><select value={voiceMode ? 'auto' : 'manual'} onChange={event => { const enabled = event.target.value === 'auto'; autoRead.current = enabled; setVoiceMode(enabled); if (!enabled) stop(); }}><option value="manual">Manual playback</option><option value="auto">Read replies aloud</option></select></div>
      </section>

      <aside className="avatar-customization-card">
        <div className="studio-card-heading"><div><span className="eyebrow">YOUR AI COUNTERPART</span><h2>Customize your experience</h2></div><WandSparkles size={20} className="heading-spark"/></div>
        <div className="free-voice-banner"><span className="feature-icon"><Sparkles size={16}/></span><div><strong>Animated avatar + browser voice</strong><small>Free, instant and private on your device</small></div><span className="ready-check"><Check size={14}/></span></div>
        <div className="feature-grid"><Feature icon={<Sparkles size={16}/>} title="Expressive avatar" detail="Animated reactions"/><Feature icon={<Headphones size={16}/>} title="Natural voice" detail="Device voices"/><Feature icon={<Play size={16}/>} title="Instant playback" detail="No waiting"/><Feature icon={<Mic size={16}/>} title="Voice ready" detail={micSupported ? 'Microphone available' : 'Type your reply'}/></div>
        <div className="gallery-heading"><strong>Choose a perspective</strong><Link to="/personas">Manage personas <ChevronRight size={14}/></Link></div>
        <div className="persona-gallery">{PERSONALITIES.map(option => <button type="button" key={option.id} className={`gallery-persona ${option.id === persona.id ? 'selected' : ''}`} onClick={() => setDebateConfig({ ...debateConfig, personality: option })}><PersonaAvatar persona={option} compact/><span>{option.name}</span>{option.id === persona.id && <Check size={14}/>}</button>)}</div>
        <AvatarControls/>
      </aside>
    </div>

    <section className="debate-conversation-card">
      <div className="conversation-heading"><div><span className="eyebrow">THE DEBATE TRANSCRIPT</span><h2>Make your case. Get a sharper answer.</h2></div><div className="conversation-metrics"><span>{turns} {turns === 1 ? 'argument' : 'arguments'}</span><span>{evidenceCount} evidence-backed replies</span></div></div>
      <div className="conversation-feed" aria-label="Debate transcript">
        {messages.map((message, index) => <article className={`studio-message ${message.role}`} key={message._id || index}>
          <header><span className={`message-avatar ${message.role === 'ai' ? persona.id : 'you'}`}>{message.role === 'ai' ? <Icon size={17}/> : 'Y'}</span><div><strong>{message.role === 'ai' ? `The ${persona.name}` : 'Your argument'}</strong><time>{message.time}</time></div><span className="message-number">{String(index + 1).padStart(2, '0')}</span></header>
          <div className="studio-message-body">{message.role === 'ai' ? <Markdown skipHtml disallowedElements={['img']} components={{ a: SafeLink }}>{message.content}</Markdown> : <p>{message.content}</p>}</div>
          <div className="message-tools">{message.role === 'ai' && speechSupported && <button className="text-btn" type="button" disabled={busy || isListening} onClick={() => speak(message.content)}><Volume2 size={14}/> Listen</button>}<button className="text-btn" type="button" onClick={async () => { try { await navigator.clipboard.writeText(message.content); notify('Copied to clipboard.'); } catch { notify('Select the text to copy it manually.'); } }}><Copy size={14}/> Copy</button>{message.sources?.length > 0 && <details className="evidence-details"><summary><BookOpen size={14}/>{message.sources.length} references</summary><small>Retrieved context, not independently verified citations.</small>{message.sources.map((source, sourceIndex) => <div key={source.chunkId || sourceIndex}><strong>[{source.citation || sourceIndex + 1}]</strong><EvidenceCard source={source} onSave={saveEvidence}/></div>)}</details>}</div>
        </article>)}
        {busy && !confirm && <article className="studio-message ai loading-message"><div className="loading-dots"><i/><i/><i/></div><p role="status">{stream.draft || 'Preparing a thoughtful reply...'}</p><button className="text-btn" onClick={stream.cancel}>Stop generating</button></article>}
        <div ref={bottom}/>
      </div>
      {isSpeaking && <div className="spoken-status"><Volume2 size={15}/><span role="status">Reading the reply aloud</span><button className="text-btn" onClick={stop}>Stop audio</button></div>}
      {(audioError || error) && <ErrorNotice message={audioError || error} retry={failedTurn ? (!busy && !isListening && (failedTurn.regenerate || input.trim() === failedTurn.text) ? () => send(null, failedTurn.regenerate, failedTurn.voice) : undefined) : id ? () => setRevision(value => value + 1) : undefined}/>}
      {ended ? <div className="debate-complete"><Check size={21}/><div><h3>A good conversation stays with you.</h3><p>This debate is complete. Revisit the arguments or explore a new question.</p></div><Link className="btn" to={id ? `/summary/${id}` : '/setup'}>{id ? 'View summary' : 'Start another debate'}</Link></div> : <Composer mode={mode} turns={turns} roundSeconds={roundSeconds} busy={busy} isListening={isListening} input={input} setInput={setInput} send={send} toggleMic={toggleMic} micSupported={micSupported} speechSupported={speechSupported} voiceMode={voiceMode} setVoiceMode={setVoiceMode} stop={stop} phase={phase} micError={micError} transcript={transcript} timerSeconds={timerSeconds} setTimerSeconds={setTimerSeconds}/>}
    </section>

    {confirm && <Modal title="Ready to reflect?" onClose={() => setConfirm(false)}><p>Ending the debate closes new replies. Your saved transcript remains available.</p><div className="actions"><button className="btn secondary" onClick={() => setConfirm(false)}>Keep exploring</button><button className="btn" disabled={busy} onClick={end}>End debate</button></div></Modal>}
  </main>;
}

function Feature({ icon, title, detail }) {
  return <div className="feature-item"><span>{icon}</span><div><strong>{title}</strong><small>{detail}</small></div></div>;
}

function Composer({ mode, turns, roundSeconds, busy, isListening, input, setInput, send, toggleMic, micSupported, speechSupported, voiceMode, setVoiceMode, stop, phase, micError, transcript, timerSeconds, setTimerSeconds }) {
  return <form className="studio-composer" onSubmit={send}>
    {mode === 'formal' && <strong>{turns === 1 ? 'Rebuttal: answer the strongest objection.' : 'Closing: explain which argument matters most and why.'}</strong>}
    <PracticeClock key={turns} duration={roundSeconds} disabled={busy}/>
    <div className="composer-prompts">{['What evidence supports that?', 'What about the long-term impact?', 'Consider the opposing view.'].map(prompt => <button type="button" className="prompt-chip" disabled={busy || isListening} key={prompt} onClick={() => setInput(prompt)}>{prompt}</button>)}</div>
    <label className="sr-only" htmlFor="reply">Your next argument</label>
    <textarea id="reply" value={input} onChange={event => setInput(event.target.value)} maxLength={input.length > 2000 ? undefined : 2000} rows={3} readOnly={isListening} disabled={busy} placeholder="Make your case or ask a sharper question…" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }}/>
    {isListening && <div className="dictation"><strong role="status">{phase === 'starting' ? 'Waiting for microphone...' : phase === 'stopping' ? 'Finishing dictation...' : 'Listening. Stop to review your draft.'}</strong><p>{transcript}</p>{phase === 'listening' && timerSeconds > 0 && <TimerBar duration={timerSeconds} label="Dictation time remaining" onTimeUp={stop}/>}</div>}
    {micError && <p role="alert">{micError}</p>}
    <div className="composer-footer"><div className="composer-tools">{micSupported && <button type="button" className={isListening ? 'btn secondary recording' : 'icon-btn'} aria-label={isListening ? 'Stop microphone' : 'Dictate argument'} aria-pressed={isListening} disabled={busy || phase === 'stopping'} onClick={toggleMic}><Mic size={18}/>{isListening && 'Stop'}</button>}{speechSupported && <button type="button" className={`icon-btn ${voiceMode ? 'selected' : ''}`} aria-label={voiceMode ? 'Turn off spoken replies' : 'Turn on spoken replies'} onClick={() => { setVoiceMode(!voiceMode); stop(); }}>{voiceMode ? <Volume2 size={18}/> : <VolumeX size={18}/>}</button>}<Link className="icon-btn" to="/research" aria-label="Open Research Mode"><BookOpen size={18}/></Link>{micSupported && <select disabled={isListening} aria-label="Voice turn timer" value={timerSeconds} onChange={event => setTimerSeconds(Number(event.target.value))}><option value={0}>No timer</option><option value={30}>30s</option><option value={60}>60s</option><option value={90}>90s</option></select>}</div><button className="btn send-button" disabled={busy || isListening || input.length > 2000 || !input.trim()}>Send argument <Send size={16}/></button></div>
    <small>Enter to send · Shift + Enter for a new line · {input.length}/2,000</small>
  </form>;
}
