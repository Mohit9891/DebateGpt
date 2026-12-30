import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const errors = {
  'not-allowed': 'Microphone permission denied. Allow microphone access in site settings or type your argument.',
  'service-not-allowed': 'Speech recognition is blocked in this browser. You can still type.',
  'no-speech': 'No speech detected. Check your microphone and try again.',
  'audio-capture': 'Microphone unavailable. Check your input device and try again.',
  'network': 'Dictation lost its connection. Check the draft before retrying.',
  'language-not-supported': 'This speech service does not support the selected language.',
};

function detach(session, abort) {
  clearTimeout(session.timeout);
  clearTimeout(session.silence);
  const { rec } = session;
  rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
  if (abort) {
    try { rec.abort(); } catch { /* Device already released. */ }
  }
}

export function useSpeechRecognition({ lang = 'en-US' } = {}) {
  const current = useRef(null);
  const [phase, setPhase] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');

  useEffect(() => () => {
    const session = current.current;
    current.current = null;
    if (session) detach(session, true);
  }, []);

  const startListening = useCallback((onDraft, handsFree = false) => {
    if (!Recognition || current.current) return;
    setError('');
    setTranscript('');
    let rec;
    try { rec = new Recognition(); }
    catch { setError('Could not open the microphone. You can still type.'); onDraft('', false); return; }

    const session = { rec, text: '', stopping: false };
    current.current = session;
    const finish = (message = '', abort = false) => {
      if (current.current !== session) return;
      current.current = null;
      detach(session, abort);
      setPhase('idle');
      setTranscript('');
      setError(message);
      // Preserve the last hypothesis as an editable draft even after a network error.
      onDraft(session.text, !message && session.final === true);
    };
    session.finish = finish;
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => {
      if (current.current === session && !session.stopping) setPhase('listening');
    };
    session.stop = () => {
      if (current.current !== session || session.stopping) return;
      session.stopping = true;
      clearTimeout(session.silence);
      setPhase('stopping');
      session.timeout = setTimeout(() => finish('Review the last words before sending.', true), 3000);
      try { rec.stop(); }
      catch { finish('Dictation ended. Review your draft.', true); }
    };
    rec.onresult = event => {
      if (current.current !== session) return;
      // Every event includes previous finals and the current replaceable interim tail.
      session.text = Array.from(event.results, result => result[0].transcript.trim())
        .filter(Boolean).join(' ');
      setTranscript(session.text);
      clearTimeout(session.silence);
      session.final = Boolean(session.text) && Array.from(event.results).every(r => r.isFinal);
      if (handsFree && session.final && !session.stopping) {
        session.silence = setTimeout(session.stop, 1800);
      }
    };
    rec.onerror = event => finish(errors[event.error] || 'Dictation interrupted. Review your draft and retry.', true);
    rec.onend = () => finish(session.text ? '' : 'No speech captured. Try again or type your argument.');
    setPhase('starting');
    try { rec.start(); }
    catch { finish('Could not start dictation. Check microphone access and try again.', true); }
  }, [lang]);

  const stopListening = useCallback(() => current.current?.stop(), []);
  const cancelListening = useCallback(() => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    detach(session, true);
    setPhase('idle');
    setTranscript('');
    return session.text;
  }, []);

  return { phase, error, transcript, isListening: phase !== 'idle',
    isSupported: Boolean(Recognition), startListening, stopListening, cancelListening };
}
