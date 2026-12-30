# DebateGPT remaining work

This roadmap begins after the core persistence work in server/PHASE1.md. Keep the existing Vercel and Render domains while registration is on hold.

## 1. Product experience

- First release slice covers topic and side selection, account activity, persona distribution and transcript links.
- Added a sample exchange, device theme controls, Markdown replies, per-message copy, history sorting and date filters, research shortcuts, passage search and account export feedback.
- Chrome smoke tests exercise these flows with a simulated provider and check page width at 375px. Manual keyboard, screen reader and real device review remains before release.
- Exit when a new user can get from the landing page to a first debate, return to it, and understand their activity on desktop and mobile.

## 2. Debate coaching and evidence

- Phase 2.1 adds three difficulty levels, open debate, Socratic questioning, devil's advocate and a three-round formal format. Optional practice timers leave drafts editable. Saved debates retain their settings and opening position. Live model behavior still needs evaluation.
- Advanced voice practice started before coaching. Open Voice debate in chat for optional hands-free turns, device voices and live captions. Pause keeps pending text and prevents microphone restart. Interruption is button-driven. Hindi and Hinglish need real-device evaluation. Speech synthesis waits for a completed reply.
- Phase 2.2 adds on-demand coaching for completed account debates. Summary shows three equally weighted ratings (1 to 5), strength, optional reasoning concern, suggested revision and a practice exercise. The report covers the first and last seven user turns for longer conversations. Ratings are subjective. Only report structure and cited turn numbers are checked automatically. Analytics links the ten latest reports.
- Phase 2.5 adds account-owned custom opponents under AI Personas. Pick a name, expertise, tone and method. A saved debate retains its opponent profile after edits and deletion. Deleting the debate removes its profile copy and coaching report.
- Remaining work includes document comparison and research intelligence.
- Ground feedback in specific turns, link claims to passages, evaluate citation quality and export a report.
- Exit when representative transcripts pass a reviewed feedback rubric and unsupported claims are flagged.

## 3. Subscriptions and operations

- Measure per-user AI and storage costs before selecting plan limits. Enforce allowances server-side.
- Integrate sandbox checkout, subscription changes, billing portal, verified webhook retries and account notifications. Build role-restricted admin views and audit records.
- Exit when payment, retry, cancellation and quota tests pass and plan costs are understood.

## 4. Production readiness

- Verify live Google sign-in, Groq streaming, Atlas retrieval and cross-device sync on staging. Review legacy ownership before migration.
- Test security, accessibility, load, monitoring, backups, restoration and rollback. Complete privacy and support materials.
- After GoDaddy verification, connect Vercel and Render, align OAuth and CORS with the canonical origin, and check HTTPS.
- Exit after staging acceptance and a monitored release with a tested rollback path.
