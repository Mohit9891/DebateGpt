import { useCallback, useEffect, useRef, useState } from 'react';

const configuredAgentId = import.meta.env.VITE_DID_AGENT_ID || '';
const configuredClientKey = import.meta.env.VITE_DID_CLIENT_KEY || '';
const loadAvatarClient = () => import('@d-id/client-sdk');

// D-ID's scoped client key is intentionally used in the browser for Embeddable
// Agents. It is restricted by allowed domains in D-ID Studio; the master API key
// never leaves the backend.
export function useRealisticAvatar(_personaId, { agentId = configuredAgentId, clientKey = configuredClientKey, loadClient = loadAvatarClient } = {}) {
  const videoRef = useRef(null);
  const manager = useRef(null);
  const stream = useRef(null);
  const epoch = useRef(0);
  const [status, setStatus] = useState('disconnected');
  const [error, setError] = useState('');
  const [isSpeaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState('');
  const [needsAudio, setNeedsAudio] = useState(false);

  const disconnect = useCallback(async () => {
    epoch.current++;
    const current = manager.current;
    manager.current = null;
    stream.current = null;
    setSpeaking(false); setCaption(''); setNeedsAudio(false); setStatus('disconnected');
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.srcObject = null; }
    try { await current?.disconnect(); } catch { /* The SDK is already closed. */ }
  }, []);

  useEffect(() => () => { void disconnect(); }, [disconnect]);
  useEffect(() => {
    const leave = () => { void disconnect(); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); };
  }, [disconnect]);

  const connect = useCallback(async () => {
    if (manager.current) return;
    if (!agentId || !clientKey) { setError('Add VITE_DID_AGENT_ID and VITE_DID_CLIENT_KEY to client/.env.'); return; }
    const token = ++epoch.current;
    setStatus('connecting'); setError('');
    try {
      const sdk = await loadClient();
      if (epoch.current !== token) return;
      const created = await sdk.createAgentManager(agentId, {
        auth: { type: 'key', clientKey },
        callbacks: {
          onSrcObjectReady: value => {
            if (epoch.current !== token) return;
            stream.current = value;
            if (videoRef.current) {
              videoRef.current.muted = false;
              videoRef.current.srcObject = value;
              void videoRef.current.play().catch(() => setNeedsAudio(true));
            }
          },
          onConnectionStateChange: state => {
            if (epoch.current !== token) return;
            setStatus(state === 'connected' ? 'connected' : state === 'connecting' ? 'connecting' : state === 'disconnected' ? 'disconnected' : state);
          },
          onVideoStateChange: state => {
            if (epoch.current !== token) return;
            const talking = String(state).toLowerCase() === 'start' || String(state).toLowerCase() === 'started';
            setSpeaking(talking);
            if (!talking) setCaption('');
          },
          onAgentActivityStateChange: state => {
            if (epoch.current !== token) return;
            const value = String(state).toLowerCase();
            if (value.includes('talk') || value.includes('speak')) setSpeaking(true);
            if (value.includes('idle')) setSpeaking(false);
          },
          onNewMessage: (messages, type) => {
            if (epoch.current !== token || type !== 'answer') return;
            setCaption(messages.at(-1)?.content || '');
          },
          onError: providerError => {
            if (epoch.current === token) setError(providerError?.message || 'D-ID avatar connection failed.');
          },
        },
      });
      if (epoch.current !== token) { await created.disconnect(); return; }
      manager.current = created;
      await created.connect();
      if (epoch.current !== token) { await created.disconnect(); return; }
      setStatus('connected');
    } catch (failure) {
      if (epoch.current !== token) return;
      manager.current = null; setStatus('disconnected');
      setError(failure?.message || 'Could not connect the D-ID avatar. Check the client key, allowed domain and agent ID.');
    }
  }, [agentId, clientKey, loadClient]);

  const stop = useCallback(() => {
    const current = manager.current;
    if (!current) return;
    current.interrupt?.({ type: 'click' });
    setSpeaking(false); setCaption('');
  }, []);

  const speak = useCallback(async (text, { onFinish } = {}) => {
    const current = manager.current;
    if (!current || status !== 'connected') { setError('Connect the realistic avatar before playback.'); onFinish?.(false); return; }
    stop();
    const input = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\[\d+\]/g, '').replace(/[*#`]/g, '').trim();
    if (!input) { onFinish?.(false); return; }
    setCaption(input); setSpeaking(true); setError('');
    try { await current.speak({ type: 'text', input }); onFinish?.(true); }
    catch (failure) { setSpeaking(false); setCaption(''); setError(failure?.message || 'D-ID could not speak this reply.'); onFinish?.(false); }
  }, [status, stop]);

  const enableAudio = useCallback(async () => {
    try {
      if (videoRef.current) videoRef.current.muted = false;
      await videoRef.current?.play();
      setNeedsAudio(false);
    }
    catch { setError('Playback was blocked. Allow audio/video in your browser, then try again.'); }
  }, []);

  return { videoRef, audioRef: { current: null }, status, error, isSpeaking, caption, needsAudio, connect, disconnect, speak, stop, enableAudio };
}
