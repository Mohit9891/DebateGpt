import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic, Pause, Volume2 } from 'lucide-react';
import { Modal } from './ui';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import PersonaAvatar, { AvatarControls } from './PersonaAvatar';

const languages = { english: ['English', 'en-US'], hindi: ['Hindi', 'hi-IN'], hinglish: ['Hinglish', 'en-IN'] };
const rates = { scientist: 0.95, philosopher: 0.9, journalist: 1.05 };

export default function VoiceRoom({ persona, topic, busy, ended, error, draft, setDraft, lastReply,
  autoStart = false, partial, cancelGeneration, submit, close, embedded = false }) {
  const [language, setLanguage] = useState('english');
  const [rate, setRate] = useState(rates[persona.id] || 1);
  const [voiceURI, setVoice] = useState('');
  const [voices, setVoices] = useState(() => window.speechSynthesis?.getVoices() || []);
  const [automatic, setAutomatic] = useState(false);
  const [notice, setNotice] = useState('');
  const lang = languages[language][1];
  const mic = useSpeechRecognition({ lang });
  const audio = useSpeechSynthesis();
  const running = useRef(false);
  const generation = useRef(0);
  const latest = useRef(null);
  const paused = useRef(null);
  const autoSpoken = useRef(false);
  const caption = useRef(null);
  const active = busy || mic.isListening || audio.isSpeaking;
  const choices = voices.filter(voice => voice.lang.slice(0, 2) === lang.slice(0, 2));
  const state = mic.isListening
    ? { starting: 'Opening microphone', listening: 'Listening', stopping: 'Finishing your turn' }[mic.phase]
    : busy ? 'Preparing reply' : audio.isSpeaking ? 'Speaking' : ended ? 'Debate complete' : 'Ready';

  useEffect(() => {
    if (!autoStart || ended || autoSpoken.current || !lastReply || !audio.isSupported) return;
    const start = setTimeout(() => {
      autoSpoken.current = true;
      audio.speak(lastReply, { lang, voiceURI, rate });
    }, 0);
    return () => clearTimeout(start);
  }, [autoStart, ended, lastReply, audio, lang, voiceURI, rate]);

  useEffect(() => {
    const synth = window.speechSynthesis;
    const update = () => setVoices(synth.getVoices());
    synth?.addEventListener?.('voiceschanged', update);
    return () => synth?.removeEventListener?.('voiceschanged', update);
  }, []);

  function disableAuto() { running.current = false; setAutomatic(false); }
  const invalidate = useCallback(() => { generation.current += 1; clearTimeout(paused.current); }, []);

  function pause() {
    invalidate(); disableAuto(); audio.stop();
    const captured = mic.cancelListening();
    if (captured) setDraft(previous => [previous, captured].filter(Boolean).join(' '));
  }

  function play(text, resume = false) {
    const token = generation.current;
    audio.speak(text, { lang, voiceURI, rate, onFinish: success => {
      if (token !== generation.current) return;
      if (!success || !resume) { disableAuto(); return; }
      paused.current = setTimeout(() => {
        if (running.current && !document.hidden && generation.current === token) latest.current.listen(true);
      }, 450);
    } });
  }

  async function sendTurn(text) {
    const token = generation.current;
    setNotice('');
    const response = await submit({ text, language });
    if (token !== generation.current || document.hidden) return;
    if (!response) { disableAuto(); return; }
    if (response.ended) disableAuto();
    if (audio.isSupported) play(response.reply, running.current);
  }

  async function listen(auto = false) {
    if (busy || ended || document.hidden) return;
    clearTimeout(paused.current);
    const token = ++generation.current;
    audio.stop();
    if (generation.current !== token || document.hidden) return;
    setNotice(''); running.current = auto; setAutomatic(auto);
    mic.startListening((text, final) => {
      if (generation.current !== token) return;
      const combined = [draft.trim(), text].filter(Boolean).join(' ');
      setDraft(combined);
      if (running.current && final && !document.hidden && combined.length <= 2000) sendTurn(combined);
      else { if (running.current && text) setNotice('Automatic sending paused. Review your draft.'); disableAuto(); }
    }, auto);
  }

  useLayoutEffect(() => { latest.current = { listen, pause }; });
  useEffect(() => {
    const hidden = () => { if (document.hidden) latest.current.pause(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { invalidate(); document.removeEventListener('visibilitychange', hidden); };
  }, [invalidate]);
  useEffect(() => {
    if (caption.current && (busy || mic.isListening)) caption.current.scrollTop = caption.current.scrollHeight;
  }, [busy, partial, mic.isListening, mic.transcript]);

  const display = busy ? partial || 'Waiting for the first words...' : mic.isListening
    ? mic.transcript || 'Speak when ready.' : audio.isSpeaking ? audio.caption : lastReply;
  const roomContent = <section className="voice-room">
    <p className="voice-topic">{topic}</p>
    <div className="free-voice-note"><strong>Animated avatar + browser voice</strong><small>Free voice playback uses your device’s built-in speech engine. No paid video service is required.</small></div>
    <div className="voice-stage" data-active={active}>
      <PersonaAvatar persona={persona} state={mic.isListening ? 'listening' : busy ? 'thinking' : audio.isSpeaking ? 'speaking' : 'idle'} mouthOpen={audio.mouthOpen}/>
      <strong>The {persona.name} · AI</strong><strong role="status">{state}</strong><small>{automatic ? 'Hands-free on' : 'Free voice controls'}</small>
    </div>
    <AvatarControls/>
    <div className="voice-caption" ref={caption}><strong>{mic.isListening ? 'You' : persona.name}</strong><p>{display}</p></div>
    <div className="actions">
      {active || automatic ? <>
        {busy && <button className="btn" onClick={() => { pause(); cancelGeneration(); }}>Stop generating</button>}
        {audio.isSpeaking && mic.isSupported && !ended && <button className="btn" onClick={() => listen(automatic)}>Interrupt and speak</button>}
        {mic.isListening && !automatic && <button className="btn" onClick={mic.stopListening}>Finish dictation</button>}
        {(!busy || automatic) && <button className="btn secondary" onClick={pause}><Pause size={16}/>Pause</button>}
      </> : <>
        {mic.isSupported && !ended && <button className="btn" onClick={() => listen()}><Mic size={16}/>Speak</button>}
        {audio.isSupported && lastReply && <button className="btn secondary" onClick={() => play(lastReply)}><Volume2 size={16}/>Replay</button>}
      </>}
    </div>
    {(error || mic.error || audio.error || notice) && <p role="alert">{error || mic.error || audio.error || notice}</p>}
    {!ended && <>
      <label>Your draft<textarea rows={2} value={draft} disabled={active || automatic} onChange={event => setDraft(event.target.value)} placeholder="Speak or type your argument"/></label>
      {draft.length > 2000 && <p role="alert">Shorten your draft to 2,000 characters.</p>}
      <button className="btn" disabled={active || automatic || !draft.trim() || draft.length > 2000} onClick={() => sendTurn(draft.trim())}>Send voice turn</button>
    </>}
    <fieldset disabled={active || automatic} className="voice-options">
      <label>Language<select value={language} onChange={event => { setLanguage(event.target.value); setVoice(''); }}>{Object.entries(languages).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Speed<select value={rate} onChange={event => setRate(Number(event.target.value))}>{[0.75, 0.9, 0.95, 1, 1.05, 1.2, 1.5].map(value => <option key={value} value={value}>{value}x</option>)}</select></label>
      <label>Playback voice<select value={voiceURI} onChange={event => setVoice(event.target.value)}><option value="">Device default</option>{choices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}</select></label>
    </fieldset>
    {language === 'hinglish' && <small>Uses Indian English recognition. Mixed Hindi and English accuracy varies by device.</small>}
    {!mic.isSupported && <p>Dictation is unavailable here. You can type instead.</p>}
    {!audio.isSupported && <p>Browser speech playback is unavailable. You can still read the captions.</p>}
    {!ended && mic.isSupported && audio.isSupported && <><small>Hands-free sends finalized speech after a short pause and reopens the microphone after each reply.</small><button className="btn secondary" disabled={active || automatic || !!draft.trim()} onClick={() => listen(true)}>Start hands-free</button></>}
  </section>;

  if (embedded) return <div className="voice-room-embedded">{roomContent}</div>;
  return <Modal title="Voice debate" onClose={() => { pause(); close(); }}>{roomContent}</Modal>;
}
