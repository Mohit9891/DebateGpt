import { useCallback, useEffect, useRef, useState } from 'react';

const engine = window.speechSynthesis;

function spokenText(text) {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\d+\]/g, '').replace(/[*#`]/g, '')
    .replace(/\s+([.,!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

export function useSpeechSynthesis() {
  const current = useRef(null);
  const [isSpeaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [caption, setCaption] = useState('');
  const [mouthOpen, setMouthOpen] = useState(false);
  const mouthTimer = useRef(null);
  const isSupported = Boolean(engine && window.SpeechSynthesisUtterance);

  const stop = useCallback(() => {
    clearTimeout(mouthTimer.current);
    setMouthOpen(false);
    setCaption('');
    if (!current.current) return;
    current.current = null;
    engine.cancel();
    setSpeaking(false);
  }, []);
  useEffect(() => stop, [stop]);

  const speak = useCallback((text, { lang = 'en-US', voiceURI, rate = 1, onFinish } = {}) => {
    if (!isSupported) return;
    stop();
    setError('');
    // Keep utterances short without forcing a paused speech engine to resume.
    const chunks = spokenText(text).match(/.{1,160}(?:\s+|$)|.{1,160}/g) || [];
    function play() {
      const chunk = chunks.shift();
      if (!chunk) {
        clearTimeout(mouthTimer.current);
        setMouthOpen(false);
        setCaption('');
        current.current = null;
        setSpeaking(false);
        onFinish?.(true);
        return;
      }
      const failed = () => {
        clearTimeout(mouthTimer.current);
        setMouthOpen(false);
        setCaption('');
        current.current = null;
        setSpeaking(false);
        onFinish?.(false);
        setError('Audio playback failed. Try Listen again or check browser audio permissions.');
      };
      try {
        const line = new SpeechSynthesisUtterance(chunk);
        line.lang = lang;
        line.rate = rate;
        const voices = engine.getVoices();
        const compatible = voices.filter(v => v.lang.slice(0, 2) === lang.slice(0, 2));
        const voice = compatible.find(v => v.voiceURI === voiceURI)
          || compatible.find(v => v.lang === lang)
          || compatible.find(v => v.default) || compatible[0];
        if (voice) { line.voice = voice; line.lang = voice.lang; }
        // Native synthesis exposes word boundaries, not phonemes or audio samples.
        // A short mouth pulse follows each boundary; voices without boundaries
        // use a gentle CSS speaking animation in the avatar.
        const pulse = () => {
          clearTimeout(mouthTimer.current);
          setMouthOpen(true);
          mouthTimer.current = setTimeout(() => setMouthOpen(false), 130 / rate);
        };
        line.onstart = () => {
          if (current.current !== line) return;
          setSpeaking(true); setCaption(chunk); pulse();
        };
        line.onboundary = () => { if (current.current === line) pulse(); };
        line.onpause = () => {
          if (current.current !== line) return;
          clearTimeout(mouthTimer.current); setMouthOpen(false); setSpeaking(false);
        };
        line.onresume = () => { if (current.current === line) { setSpeaking(true); pulse(); } };
        line.onend = () => {
          if (current.current !== line) return;
          clearTimeout(mouthTimer.current); setMouthOpen(false); setSpeaking(false); play();
        };
        line.onerror = () => { if (current.current === line) failed(); };
        current.current = line;
        engine.speak(line);
      } catch { failed(); }
    }
    play();
  }, [isSupported, stop]);

  return { speak, stop, isSpeaking, isSupported, error, caption, mouthOpen };
}
