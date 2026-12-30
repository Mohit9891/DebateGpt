// Run against Vite: import('/test/realistic-avatar.browser.js').then(m => m.runAvatarChecks())
// Uses controlled transport/session responses; never opens a paid provider session.
import React, { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { useRealisticAvatar } from '../src/hooks/useRealisticAvatar';

export async function runAvatarChecks() {
  const checks = [];
  const assert = (condition, label) => { if (!condition) throw new Error(label); checks.push(label); };
  const rooms = [];
  const events = Object.fromEntries(['TrackSubscribed', 'TrackUnsubscribed', 'AudioPlaybackStatusChanged', 'DataReceived', 'Reconnecting', 'Reconnected', 'Disconnected'].map(key => [key, key]));
  class Room {
    constructor() {
      this.handlers = {}; this.commands = []; this.disconnected = false;
      this.localParticipant = { sendText: async (text, options) => { this.commands.push({ text, topic: options.topic }); } };
      rooms.push(this);
    }
    on(event, callback) { this.handlers[event] = callback; }
    emit(event, value) { this.handlers[event]?.(value); }
    async connect() {}
    async disconnect() { this.disconnected = true; }
    removeAllListeners() { this.handlers = {}; }
  }
  const credentials = { session_url: 'wss://test.invalid', session_token: 'test-only', interrupt_enabled: true };
  let getSession = async () => credentials;
  const dependencies = {
    loadClient: async () => ({ Room, RoomEvent: events, Track: { Kind: { Video: 'video', Audio: 'audio' } } }),
    createSession: () => getSession(),
  };
  let avatar;
  function Probe() {
    const value = useRealisticAvatar('scientist', dependencies);
    useLayoutEffect(() => { avatar = value; });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const previousAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => root.render(React.createElement(Probe)));
    await act(async () => avatar.connect());
    assert(avatar.status === 'connected', 'Connect succeeds with short-lived credentials');
    const room = rooms[0];
    const media = { muted: true, pause() {}, play: async () => {}, srcObject: null };
    avatar.audioRef.current = media;
    const event = subject => room.emit('DataReceived', new TextEncoder().encode(JSON.stringify({ subject })));
    let finished;
    await act(async () => avatar.speak('Evidence supports this argument.', { onFinish: ok => { finished = ok; } }));
    assert(room.commands.at(-1).topic === 'did.speak', 'Existing debate reply uses speak, not provider chat');
    assert(JSON.parse(room.commands.at(-1).text).script.input === 'Evidence supports this argument.', 'Reply content reaches the video command');
    await act(async () => event('stream-video/started'));
    assert(avatar.isSpeaking && !media.muted && !!avatar.caption, 'Playback event enables audio and captions');
    await act(async () => avatar.stop());
    assert(room.commands.at(-1).topic === 'did.interrupt' && media.muted && !avatar.isSpeaking && finished === false, 'Interrupt mutes immediately and cancels playback');
    await act(async () => event('stream-video/done'));
    assert(!avatar.isSpeaking && finished === false, 'Late completion does not revive an interrupted reply');
    await act(async () => avatar.speak('Second reply.', { onFinish: ok => { finished = ok; } }));
    await act(async () => { event('stream-video/started'); event('stream-video/done'); });
    assert(finished === true && !avatar.isSpeaking, 'Normal video completion resets playback state');
    let detached = false;
    await act(async () => room.emit('TrackSubscribed', { kind: 'audio', attach() {}, detach() { detached = true; } }));
    await act(async () => avatar.disconnect());
    assert(room.disconnected && detached && avatar.status === 'disconnected', 'Disconnect releases tracks and the room');
    let resolveSession;
    getSession = () => new Promise(resolve => { resolveSession = resolve; });
    let connection;
    await act(async () => { connection = avatar.connect(); });
    await act(async () => avatar.disconnect());
    await act(async () => { resolveSession(credentials); await connection; });
    assert(rooms.length === 1 && avatar.status === 'disconnected', 'A late session response cannot reconnect a closed room');
    getSession = async () => { throw Object.assign(new Error('Realistic avatars are not configured yet.'), { status: 503 }); };
    await act(async () => avatar.connect());
    assert(avatar.status === 'disconnected' && avatar.error.includes('not configured'), 'Configuration errors are actionable');
    return checks;
  } finally {
    await act(async () => root.unmount());
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousAct;
  }
}
