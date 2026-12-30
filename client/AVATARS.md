# Expressive AI avatars

For optional photorealistic D-ID video and activation steps, see `../server/REALISTIC_AVATARS.md`. The sections below describe the illustrated avatars.

## Where to use them

- Persona selection shows six consistent, original SVG portraits.
- The debate sidebar animates the selected persona during dictation, generation and spoken replies.
- Open **Voice debate** for a larger portrait, microphone controls, spoken captions and interruption controls.
- Disable **Show AI avatar** in the sidebar, Voice Room or Settings → Preferences. This browser-local preference replaces portraits with an AI badge without disabling speech or captions.
- Settings → Preferences → Reduce motion and the operating system's reduced-motion setting both disable portrait animation, including speech-driven mouth changes.

## Implementation

- `src/components/PersonaAvatar.jsx`: original vector artwork, deterministic built-in persona designs, accessible identity labels and shared preference controls. Custom personas currently share the philosopher-style fallback portrait.
- `src/components/PersonaAvatar.css`: idle breathing/blinking, listening tilt, thinking movement, speaking mouth, and reduced-motion overrides. Selection cards are static.
- `src/hooks/useSpeechSynthesis.js`: exposes the current spoken chunk as `caption` and word-boundary pulses as `mouthOpen`. Animation starts on the utterance's actual `start` event. Pause, stop, completion, failure and unmount clear mouth timers; stale utterance events are ignored.
- `src/components/VoiceRoom.jsx` and `src/pages/DebateChat.jsx`: derive avatar state from real microphone, generation and speech state. Captions remain available with the avatar hidden.
- `src/context/WorkspaceContext.jsx`: stores `debategpt.avatars` as `on` or `off` in localStorage. It is not an account-synced preference.

No avatar provider, external artwork, additional package or API key is required. These are illustrated AI characters, not real people or photorealistic video avatars.

## Speech synchronization limits

Native browser synthesis does not expose phoneme/viseme timing or audio samples. Mouth pulses follow word-boundary events when supplied by the selected voice. A subtle repeating mouth animation runs during active speech as a fallback. This is approximate speech animation, not phoneme-perfect lip sync. Captions show the current spoken chunk; the full response remains in the debate transcript.

Voice availability, naturalness and event timing depend on the browser and device. Existing speech services may process speech online. Avatar rendering itself uses only local SVG/CSS.

## Verification

Browser checks exercised six persona portraits, avatar-off persistence across full-page navigation, state-specific CSS animations and reduced-motion overrides. Controlled speech events exercised actual-start gating, captions, pause/resume, cancellation, stale-boundary rejection, natural completion and playback failure. These checks used a simulated speech engine, not an end-to-end microphone conversation.

For device acceptance: start a debate, open Voice debate, dictate an argument, send it and listen to the reply. Check listening → thinking → speaking → idle; interrupt playback; replay; hide/show avatars; enable Reduce motion; close the room during speech. Repeat on mobile and with a voice that does not emit boundary events.
