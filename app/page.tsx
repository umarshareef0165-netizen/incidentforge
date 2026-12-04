"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLES } from "@/lib/data";
import type { TriageResult } from "@/lib/types";

const SEV_STYLE: Record<string, string> = {
  SEV1: "bg-[#c0392b] text-white",
  SEV2: "bg-[#c4841d] text-black",
  SEV3: "bg-[#2d5a27] text-white",
};

interface HistoryEntry {
  name: string;
  severity: string;
  mode: string;
  ranAt: string;
}

function formatLogs(s: (typeof SAMPLES)[number]): string {
  return s.logs.map((l) => `[${l.ts}] ${l.level} ${l.service}: ${l.message}`).join("\n");
}

function formatDeploys(s: (typeof SAMPLES)[number]): string {
  return s.deploys.map((d) => `${d.service} ${d.version} ${d.ts} — ${d.changes}`).join("\n");
}

export default function Home() {
  const [sampleId, setSampleId] = useState(SAMPLES[0].id);
  const [alert, setAlert] = useState(SAMPLES[0].alert);
  const [logsText, setLogsText] = useState(formatLogs(SAMPLES[0]));
  const [deploysText, setDeploysText] = useState(formatDeploys(SAMPLES[0]));
  const [simulateOutage, setSimulateOutage] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("incidentforge-history");
      if (raw) setHistory(JSON.parse(raw) as HistoryEntry[]);
    } catch {
      /* ignore */
    }
    return () => timers.current.forEach(clearTimeout);
  }, []);

  function pickSample(id: string) {
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    setSampleId(id);
    setAlert(s.alert);
    setLogsText(formatLogs(s));
    setDeploysText(formatDeploys(s));
    setResult(null);
    setRevealed(0);
    setError("");
  }

  async function runTriage() {
    setRunning(true);
    setError("");
    setResult(null);
    setRevealed(0);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleId, simulateOutage }),
      });
      const data = (await res.json()) as TriageResult & { error?: string };
      if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
      setResult(data);
      // Reveal the pipeline one agent at a time so the orchestration is visible.
      data.steps.forEach((_, i) => {
        timers.current.push(setTimeout(() => setRevealed(i + 1), 650 * (i + 1)));
      });
      const entry: HistoryEntry = {
        name: data.incidentName,
        severity: data.report.severity,
        mode: data.mode,
        ranAt: data.ranAt,
      };
      setHistory((h) => {
        const next = [entry, ...h].slice(0, 8);
        try {
          localStorage.setItem("incidentforge-history", JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function runCustom() {
    setRunning(true);
    setError("");
    setResult(null);
    setRevealed(0);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alert, logsText, deploysText, simulateOutage }),
      });
      const data = (await res.json()) as TriageResult & { error?: string };
      if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
      setResult(data);
      data.steps.forEach((_, i) => {
        timers.current.push(setTimeout(() => setRevealed(i + 1), 650 * (i + 1)));
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  function copyComms() {
    const text = result?.report.commsDraft ?? "";
    if (!text) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  }

  const modeLabel =
    result?.mode === "live-ai"
      ? "LIVE AI — Gemini 3.8 Flash"
      : result?.mode === "mixed"
        ? "MIXED — some agents fell back to deterministic"
        : result
          ? "DETERMINISTIC MODE — no LLM key configured"
          : "No run yet";

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {/* Header */}
      <header className="mb-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight">IncidentForge</h1>
          <span className="rounded-full bg-[#8b2635] px-3 py-1 text-xs font-semibold">Zyrelyx Global AI Hackathon</span>
          <span className="rounded-full border border-[#2a2a2a] bg-[#1a1a1a] px-3 py-1 text-xs text-[#f0ede8]/70">
            {modeLabel}
          </span>
        </div>
        <p className="mt-3 max-w-3xl text-[#f0ede8]/80">
          When a production alert fires at 2am, an on-call engineer has to correlate logs, metrics,
          recent deploys and runbooks under pressure. IncidentForge runs four specialised agents in
          sequence — Triage, Log Analyst, Change Correlator, Mitigation Planner — and returns a
          triage report where every claim cites its evidence. If the LLM is unavailable or rate
          limited, each agent falls back to a deterministic engine instead of failing the run.
        </p>
      </header>

      {/* Sample picker */}
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#f0ede8]/60">
          1 · Pick a sample incident
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              onClick={() => pickSample(s.id)}
              className={`rounded-lg border p-4 text-left transition ${
                sampleId === s.id
                  ? "border-[#8b2635] bg-[#1a1a1a]"
                  : "border-[#2a2a2a] bg-[#1a1a1a]/60 hover:border-[#3a3a3a]"
              }`}
            >
              <div className="font-semibold">{s.name}</div>
              <div className="mt-1 text-xs text-[#f0ede8]/60">{s.service}</div>
              <div className="mt-2 line-clamp-2 text-xs text-[#f0ede8]/70">{s.alert}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Inputs */}
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#f0ede8]/60">
          2 · The incident (edit freely, or paste your own)
        </h2>
        <label className="mb-1 block text-xs font-semibold">Alert</label>
        <textarea
          value={alert}
          onChange={(e) => setAlert(e.target.value)}
          rows={3}
          className="mb-3 w-full rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-3 font-mono text-sm"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">Logs (one line each)</label>
            <textarea
              value={logsText}
              onChange={(e) => setLogsText(e.target.value)}
              rows={10}
              className="w-full rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-3 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Recent deploys (one per line)</label>
            <textarea
              value={deploysText}
              onChange={(e) => setDeploysText(e.target.value)}
              rows={10}
              className="w-full rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-3 font-mono text-xs"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={simulateOutage}
              onChange={(e) => setSimulateOutage(e.target.checked)}
              className="h-4 w-4 accent-[#8b2635]"
            />
            Simulate LLM outage — force deterministic mode (proves graceful degradation)
          </label>
          <button
            onClick={runTriage}
            disabled={running}
            className="rounded-lg bg-[#8b2635] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {running ? "Agents running…" : "Run triage — 4 agents"}
          </button>
          <button
            onClick={runCustom}
            disabled={running || !alert.trim() || !logsText.trim()}
            className="rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            Run on my pasted incident instead
          </button>
        </div>
        {error && <p className="mt-3 rounded-lg bg-[#c0392b]/20 p-3 text-sm text-red-300">Error: {error}</p>}
      </section>

      {/* Pipeline */}
      {result && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#f0ede8]/60">
            3 · Agent pipeline — {result.mode === "live-ai" ? "live Gemini agents" : "deterministic engines"}
          </h2>
          <div className="space-y-2">
            {result.steps.slice(0, revealed).map((s, i) => (
              <div key={s.agent} className="rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#8b2635] text-xs font-bold">
                    {i + 1}
                  </span>
                  <span className="font-semibold">{s.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      s.mode === "live-ai" ? "bg-[#2d5a27] text-white" : "bg-[#c4841d] text-black"
                    }`}
                  >
                    {s.mode === "live-ai" ? "LIVE AI" : "DETERMINISTIC"}
                  </span>
                  <span className="text-xs text-[#f0ede8]/50">{s.durationMs} ms</span>
                </div>
                <p className="mt-2 text-sm text-[#f0ede8]/85">
                  {String(s.output.summary ?? "")}
                </p>
                {s.fallbackReason && (
                  <p className="mt-1 text-xs text-[#c4841d]">Fallback: {s.fallbackReason}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {s.toolCalls.map((t, j) => (
                    <span key={j} className="rounded border border-[#2a2a2a] bg-[#0f0f0f] px-2 py-1 font-mono text-xs text-[#f0ede8]/70">
                      {t.tool} → {t.resultSummary}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {revealed < result.steps.length && (
              <p className="text-sm text-[#f0ede8]/50">Agents working…</p>
            )}
          </div>
        </section>
      )}

      {/* Report */}
      {result && revealed >= result.steps.length && (
        <section className="mb-6 rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded px-3 py-1 text-sm font-bold ${SEV_STYLE[result.report.severity]}`}>
              {result.report.severity}
            </span>
            <h2 className="text-xl font-bold">{result.report.service} — {result.report.alertType}</h2>
          </div>
          <p className="mt-3 text-[#f0ede8]/85">{result.report.summary}</p>

          <h3 className="mt-5 font-semibold">Probable root cause <span className="text-xs text-[#f0ede8]/50">(confidence: {result.report.rootCause.confidence})</span></h3>
          <p className="mt-1 text-sm text-[#f0ede8]/85">{result.report.rootCause.summary}</p>
          <ul className="mt-2 space-y-1">
            {result.report.rootCause.evidence.map((e) => (
              <li key={e.ref} className="rounded bg-[#0f0f0f] p-2 font-mono text-xs text-[#f0ede8]/75">
                <span className="font-bold text-[#c4841d]">{e.ref}</span> — {e.text}
              </li>
            ))}
          </ul>

          <h3 className="mt-5 font-semibold">Blast radius</h3>
          <p className="mt-1 text-sm text-[#f0ede8]/85">{result.report.blastRadius}</p>

          {result.report.suspectDeploy && (
            <>
              <h3 className="mt-5 font-semibold">Suspect deploy</h3>
              <p className="mt-1 font-mono text-sm text-[#f0ede8]/85">
                {result.report.suspectDeploy.version} ({result.report.suspectDeploy.id}) @{" "}
                {result.report.suspectDeploy.ts} — {result.report.suspectDeploy.changes}
              </p>
            </>
          )}

          <h3 className="mt-5 font-semibold">Timeline</h3>
          <ul className="mt-1 space-y-1 text-sm text-[#f0ede8]/85">
            {result.report.timeline.map((t, i) => (
              <li key={i} className="font-mono text-xs">
                <span className="text-[#f0ede8]/50">{t.ts}</span> — {t.event}
              </li>
            ))}
          </ul>

          <h3 className="mt-5 font-semibold">Ranked mitigations</h3>
          <ol className="mt-2 space-y-2">
            {result.report.mitigations.map((m) => (
              <li key={m.rank} className="rounded bg-[#0f0f0f] p-3 text-sm">
                <span className="font-bold">{m.rank}. {m.action}</span>
                <span className="block text-xs text-[#f0ede8]/60">{m.why}</span>
              </li>
            ))}
          </ol>

          <h3 className="mt-5 font-semibold">Draft status update</h3>
          <p className="mt-1 rounded bg-[#0f0f0f] p-3 text-sm italic text-[#f0ede8]/85">
            “{result.report.commsDraft}”
          </p>
          <button
            onClick={copyComms}
            className="mt-2 rounded border border-[#2a2a2a] bg-[#0f0f0f] px-3 py-1.5 text-xs font-semibold"
          >
            {copied ? "Copied ✓" : "Copy status update"}
          </button>
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#f0ede8]/60">Run history (this browser)</h2>
          <ul className="space-y-1 text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-3 rounded border border-[#2a2a2a] bg-[#1a1a1a] px-3 py-2">
                <span className={`rounded px-2 py-0.5 text-xs font-bold ${SEV_STYLE[h.severity] ?? ""}`}>{h.severity}</span>
                <span>{h.name}</span>
                <span className="text-[#f0ede8]/50">{h.mode}</span>
                <span className="text-[#f0ede8]/50">{new Date(h.ranAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Architecture */}
      <section className="mb-6 rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-5">
        <h2 className="text-lg font-bold">How it works</h2>
        <div className="mt-3 grid gap-2 text-sm md:grid-cols-4">
          {[
            ["1 · Triage", "Classifies severity, service and alert type from the alert text and the metrics snapshot."],
            ["2 · Log Analyst", "Searches the logs, groups identical failures and finds the dominant error signature and its first occurrence."],
            ["3 · Change Correlator", "Lists recent deploys and flags any that landed in the 90 minutes before the first error."],
            ["4 · Mitigation Planner", "Matches the runbook knowledge base and returns ranked actions plus a draft status update."],
          ].map(([t, d]) => (
            <div key={t} className="rounded bg-[#0f0f0f] p-3">
              <div className="font-semibold">{t}</div>
              <p className="mt-1 text-xs text-[#f0ede8]/70">{d}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-[#f0ede8]/70">
          Tools (real functions, not mocks): <code className="font-mono text-xs">search_logs</code>,{" "}
          <code className="font-mono text-xs">list_deploys</code>,{" "}
          <code className="font-mono text-xs">search_runbooks</code>,{" "}
          <code className="font-mono text-xs">get_metrics</code>. Each agent emits structured JSON that
          is validated before use. Live agents run on Gemini 3.8 Flash when{" "}
          <code className="font-mono text-xs">GEMINI_API_KEY</code> is set; every agent falls back to
          the deterministic engine on timeout, rate limit (429), bad JSON or a missing key — and the
          UI says which engine produced each step.
        </p>
      </section>

      {/* Honest limits */}
      <footer className="text-xs leading-relaxed text-[#f0ede8]/50">
        <p className="font-semibold text-[#f0ede8]/70">Honest limits</p>
        <p>
          IncidentForge is a sprint build (Dec 1–7, 2026) for the Zyrelyx Global AI Hackathon. The
          three sample incidents are fictional but realistic; the agents reason only over the alert,
          logs, deploys and runbooks given to them. The live deployment runs in deterministic mode
          unless a Gemini API key is configured — it never claims live AI when it is not running.
          Root-cause confidence is stated explicitly and timing correlation is never presented as
          proof. Built solo by Umar Shareef (UAF BSCS, final year) with Next.js, TypeScript and
          Gemini. Source is public on GitHub.
        </p>
      </footer>
    </main>
  );
}
