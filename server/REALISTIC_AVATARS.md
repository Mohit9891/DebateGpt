# Photorealistic avatars: D-ID Embeddable Agents

## Activate

1. Create an Embeddable Agent in D-ID Studio and copy its `<script>` snippet. It must contain both `data-agent-id` and `data-client-key`. Choose a licensed presenter and natural/neural voice. Use a multilingual voice for Hindi/Hinglish and enable interruption if available.
2. Set these client variables in `client/.env` and your frontend hosting dashboard:

   ```dotenv
   VITE_DID_AGENT_ID=<data-agent-id from the embed snippet>
   VITE_DID_CLIENT_KEY=<data-client-key from the embed snippet>
   ```

   The scoped client key is intended for browser use and should be restricted to your website domain in D-ID Studio. Never put the D-ID master API key in `VITE_*` or frontend code.
3. Restart/redeploy the updated client. Sign in, open a debate, choose **Voice debate → Connect realistic avatar**. Speak, finish dictation, send and watch the reply. Use Replay, Interrupt and speak, Pause and Disconnect video. If autoplay is blocked, press Enable audio / video playback.

Production needs HTTPS for microphone/WebRTC. Test target networks and mobile browsers. Realistic mode currently uses explicit turns. Hands-free cycling remains available in browser-voice mode; realistic mode does not infer audible playback completion from provider generation events.

## Architecture

Browser speech recognition → existing debate API → private RAG + Groq → saved reply → D-ID SDK `speak()` → WebRTC video and natural voice.

The client uses D-ID's official `@d-id/client-sdk` with the domain-scoped client key from the embed snippet. The SDK creates the WebRTC session, attaches the media stream to the video element and exposes `speak()` and `interrupt()`. The master D-ID API credential remains server-side and is not needed for this browser session path.

The D-ID SDK loads on explicit connection. DebateGPT uses `agent.speak()` for its already-generated Groq/RAG reply, not D-ID's own `chat()` model. This preserves DebateGPT's prompts, private retrieval, transcripts and evidence. Browser recognition may use an online browser service.

D-ID receives generated replies, which may contain private research information. `chat_persist:false` is requested; this is not a zero-retention guarantee. Review provider data retention and recording settings.

## Controls and lifecycle

- Video is labeled AI-generated. Captions display reply text, not word-timed subtitles.
- Interrupt mutes local audio immediately and sends the provider interrupt command. Failed interruption closes the room.
- Closing the room, changing persona, hiding the tab or leaving the page disconnects and detaches tracks. Reconnection is explicit.
- Late session responses and playback events after cancellation are ignored.
- Avatar-off and app/OS reduced motion hide video but retain audio/captions. Hiding video does not stop billing; Disconnect video leaves the room.
- Provider errors preserve saved replies for replay or browser-voice playback.

## Costs and deployment limits

D-ID requires its own paid plan/credits. Configure provider spending and concurrency limits before public use. Session-creation throttling is not metered billing or a global concurrency quota. A valid room token grants the provider capabilities encoded in that token.

Disconnect leaves the LiveKit room; it does not delete a provider session archive. Verify provider idle-timeout/disconnect billing in staging, including abrupt browser closure and sessions created after the browser has left. Production usage accounting and distributed rate limits remain separate work.

## Verification

- Run `npm test` in `server/` and `npm run lint` / `npm run build` in `client/`.
- With Vite running, evaluate `import('/test/realistic-avatar.browser.js').then(m => m.runAvatarChecks())` in the browser console for mocked lifecycle checks. These create no paid sessions.
- Live acceptance requires credentials: test face/voice quality, latency, video timing, interruption, mobile autoplay, multilingual voice, reconnection, tab hiding and actual provider charges.

## Provider references

- https://docs.d-id.com/docs/livekit-quickstart
- https://docs.d-id.com/reference/createsession
- https://docs.d-id.com/docs/livekit-commands
- https://docs.d-id.com/docs/livekit-events
- https://docs.d-id.com/docs/livekit-media-tracks

The deprecated `/talks/streams` API is not used.
