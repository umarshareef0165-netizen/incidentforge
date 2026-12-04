# IncidentForge — Multi-Agent Incident Triage & Resolution Copilot

Built solo for the **Zyrelyx Global AI Hackathon** (Dec 1–7, 2026 sprint, $15,000
winner-take-all). Live demo: see the Devpost submission for the deployed URL.

## The problem

When a production alert fires at 2am, an on-call engineer has to correlate logs,
metrics, recent deploys and runbooks under pressure. That correlation is slow,
manual, and error-prone — and it is exactly where incidents get longer.

## What it does

IncidentForge runs **four specialised agents in sequence** over an alert, its logs,
deploy history and a runbook knowledge base:

1. **Triage Agent** — classifies severity (SEV1–3), service and alert type.
2. **Log Analyst Agent** — searches the logs, groups identical failures and finds
   the dominant error signature and its first occurrence.
3. **Change Correlator Agent** — lists recent deploys and flags any that landed in
   the 90 minutes before the first error.
4. **Mitigation Planner Agent** — matches the runbook KB and returns ranked
   mitigation actions plus a draft status-page update.

Every claim in the final report cites its evidence (log line, deploy or runbook
id). Root-cause confidence is stated explicitly, and timing correlation is never
presented as proof of causation.

## Architecture

- **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind 4**, deployed on
  Vercel (free tier).
- **Tools are real functions** (`lib/tools.ts`): `search_logs`, `list_deploys`,
  `search_runbooks`, `get_metrics` — pure functions over the incident data.
- **Two engines, one output shape** (`lib/orchestrator.ts`):
  - **Live AI** — Gemini 3.8 Flash, structured JSON per agent, 25s timeout,
    one retry, output validated before use.
  - **Deterministic** — rule-based agents over the same tools and data.
  - Any live failure (missing key, 429 rate limit, 5xx, timeout, invalid JSON)
    falls back to the deterministic engine **for that agent only**, and the UI
    records which engine produced each step.
- **Failure handling is demonstrable**: a "Simulate LLM outage" toggle forces
  deterministic mode so graceful degradation can be seen live.
- Run history is stored in the browser (localStorage). No accounts, no database,
  no payments.

## Running it

```bash
npm install
npm run build
npm start
```

Optional: set `GEMINI_API_KEY` to enable the live Gemini agents. Without it the
app runs fully in deterministic mode and says so on screen.

## Tests

`tests/api-check.mjs` starts the production server and exercises the triage API
against all three sample incidents plus a custom pasted incident and the outage
simulator, asserting the report shape and evidence links:

```bash
npm run build && node tests/api-check.mjs
```

## Honest limits

- The three sample incidents are fictional but realistic; agents reason only over
  the alert, logs, deploys and runbooks given to them.
- The live deployment runs in deterministic mode unless a Gemini API key is
  configured — it never claims live AI when it is not running.
- No accuracy percentage is claimed; confidence is per-incident and explicit.

## Credits

Built Dec 4–6, 2026 by Umar Shareef (UAF BSCS, final year) for the Zyrelyx
Global AI Hackathon. Third-party components: Next.js, React, Tailwind CSS,
Gemini API. All application code, prompts and agent logic were written during
the Dec 1–7, 2026 sprint window.
