# IncidentForge — Devpost submission DRAFT (not submitted)

> DRAFT ONLY. Verify every field live on the Devpost form before submitting.
> Submission needs the entrant's separate final approval.
> Do NOT submit from this file — the parent agent files the submission.

## Title
IncidentForge — Multi-Agent Incident Triage & Resolution Copilot

## Tagline
Four specialised AI agents triage a production incident end to end — classify,
find the error signature, correlate the deploy, plan the fix — with evidence
for every claim.

## Description (draft)
When a production alert fires at 2am, an on-call engineer has to correlate
logs, metrics, recent deploys and runbooks under pressure. That correlation is
slow, manual, and exactly where incidents get longer.

IncidentForge runs four specialised agents in sequence over an alert, its logs,
deploy history and a runbook knowledge base:

1. **Triage Agent** — classifies severity (SEV1–3), service and alert type
   from the alert text and the metrics snapshot.
2. **Log Analyst Agent** — searches the logs, groups identical failures and
   finds the dominant error signature and its first occurrence.
3. **Change Correlator Agent** — lists recent deploys and flags any that landed
   in the 90 minutes before the first error.
4. **Mitigation Planner Agent** — matches the runbook knowledge base and
   returns ranked mitigation actions plus a draft status-page update.

Every claim in the final report cites its evidence (log line, deploy or
runbook id). Root-cause confidence is stated explicitly, and timing
correlation is never presented as proof of causation.

Tools are real functions, not mocks: `search_logs`, `list_deploys`,
`search_runbooks`, `get_metrics`. Each agent emits structured JSON that is
validated before use. Live agents run on Gemini 3.8 Flash when an API key is
configured; every agent falls back to a deterministic engine on timeout, rate
limit (429), bad JSON or a missing key — and the UI records which engine
produced each step. A "Simulate LLM outage" toggle forces deterministic mode
so graceful degradation can be seen live.

Three fictional-but-realistic sample incidents ship with the app (payments 5xx
after a bad migration, DB connection-pool exhaustion during a flash sale, CDN
cache stampede after a purge), and any alert + logs + deploys can be pasted in
for a custom run. Run history is kept in the browser.

## Architecture (draft — for the submission's architecture section)
- Frontend + API: Next.js 15 (App Router), React 19, TypeScript, Tailwind 4,
  deployed on Vercel (free tier). No database, no accounts, no payments.
- `lib/tools.ts` — pure functions over the incident data (the agents' tools).
- `lib/deterministic.ts` — rule-based implementations of the four agents.
- `lib/gemini.ts` — Gemini 3.8 Flash client, JSON mode, 25s timeout, one
  retry, typed failures.
- `lib/orchestrator.ts` — runs the four agents in sequence, validates live
  outputs, falls back per-agent on failure, assembles the report with
  evidence refs.
- `app/api/triage/route.ts` — POST endpoint; accepts a sample id or a pasted
  incident; returns the full report + per-agent trace + engine mode.
- Tests: `tests/api-check.mjs` — 40 checks against a production build (all
  three samples, custom incident, outage simulator, bad input). All pass.

## Links (verified live Fri Dec 4, 2026)
- Public GitHub repo: https://github.com/umarshareef0165-netizen/incidentforge
  (Public, MIT, 20 files; lib/ pushed first, then app/, then configs)
- Live app URL: https://incidentforge.vercel.app
  (verified: root returns 200; GET /api/triage returns the 3 samples)
- Demo video: PENDING — see "Demo video" section below.

## Demo video
Status: RECORDED ✅ — real screen recording of the actual app running two
real triage runs (headless Chromium via Playwright, 1280×800, 34 seconds,
VP9 webm + H.264 mp4). Verified by viewing extracted frames: home page with
3 sample incidents, badge flips to "DETERMINISTIC MODE — no LLM key
configured" after the run, full report visible (ranked mitigations, draft
status update), run history shows both SEV1 runs, "How it works" and honest
limits sections visible.
- File in repo: `docs/demo/incidentforge-demo.webm` (5.6 MB) and
  `docs/demo/incidentforge-demo.mp4` (1.0 MB)
- File on disk: `~/workspace/zyrelyx-hackathon/docs/demo/`
- STILL NEEDED (his-only step): upload one of the files to his YouTube as
  public/unlisted and paste the link here — Devpost's video field takes a
  YouTube/Vimeo URL. The recording shows the app running on a local
  production build (same code as the live deployment; the viewport-only
  recording shows no address bar). The live deployment is separately
  verified (root 200, API GET returns the 3 samples).

### Demo script (under 3 minutes, ~2:30)
0:00 — "IncidentForge — four agents triage a production incident end to end."
  Show the home page, the three sample incidents.
0:15 — Pick "Payments 5xx spike after deploy". Point at the alert, the logs,
  the deploy list. "A real alert, real-looking logs, a deploy history."
0:35 — Click "Run triage — 4 agents". The pipeline reveals one agent at a
  time: Triage (SEV1), Log Analyst (one error signature, 7 occurrences),
  Change Correlator (deploy v2.14.3, 2 minutes before the first error),
  Mitigation Planner (rollback first, then replay from the outbox).
1:30 — Scroll the report: severity, root cause with confidence "high", every
  claim linked to a log line or deploy id, ranked mitigations, draft status
  update. "Nothing here is a guess — each line cites its evidence."
2:00 — Toggle "Simulate LLM outage" and run again. "Same report, deterministic
  engines. If the model is down or rate-limited, the run still completes —
  and the UI says so."
2:20 — "IncidentForge. Built solo in the Zyrelyx sprint with Next.js,
  TypeScript and Gemini. Live link and source in the submission."

## Honest limits (stated in the submission)
- The three sample incidents are fictional but realistic; the agents reason
  only over the alert, logs, deploys and runbooks given to them.
- The live deployment runs in deterministic mode unless a Gemini API key is
  configured on Vercel — it never claims live AI when it is not running.
  (Setting GEMINI_API_KEY in the Vercel dashboard is a 1-minute optional
  step; the same key already set on the AgriYield project cannot be copied
  via the API because it is marked sensitive.)
- No accuracy percentage is claimed; confidence is per-incident and explicit.
- The live POST /api/triage check from this machine could not be completed
  (the verification call timed out awaiting approval) — local production
  tests pass 40/40 and the live GET endpoints are verified; re-verify the
  live triage run in a browser before submitting.

## Pre-submit checklist
- [x] Repo public + MIT — verified on GitHub
- [x] Live app loads (root 200) — verified via curl
- [x] GET /api/triage returns 3 samples — verified via curl
- [x] Tests 40/40 pass against a production build — verified locally
- [ ] Live POST /api/triage run verified in a browser (see note above)
- [x] Demo video recorded (34s, real screen recording, verified frames) + files in repo — YouTube upload + link still his step
- [ ] FINAL GO from Umar (per-item approval) — STILL NEEDED
- [ ] Submit on Devpost before Mon Dec 7, 1:00 PM PT (Tue Dec 8, 2:00 AM PKT)

## Bonus / categories
- No separate category selection on the Zyrelyx page; the submission is a
  single $15,000 winner-take-all prize. Judging Dec 8–12, winners Dec 13.
- Rubric: Technical Architecture & Engineering Depth 35%, Innovation &
  Originality 25%, Real-World Utility & Scalability 25%, Execution & Demo
  Clarity 15%.
