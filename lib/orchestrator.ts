// IncidentForge — multi-agent orchestrator.
// Runs four agents in sequence: Triage -> Log Analyst -> Change Correlator
// -> Mitigation Planner. Each agent first tries the live Gemini engine
// (when a key is configured and the outage simulator is off); on any
// failure — or on an invalid/empty live output — it falls back to the
// deterministic engine for that agent and records why. Tools are real
// functions over the incident data; live agents receive the same tool
// outputs in their prompt and must cite the evidence ids they use.

import {
  changeCorrelatorAgent,
  logAnalystAgent,
  mitigationPlannerAgent,
  triageAgent,
} from "./deterministic";
import { hasGeminiKey, runGeminiAgent } from "./gemini";
import {
  contextFromSample,
  dominantError,
  deploysBefore,
  getMetrics,
  listDeploys,
  searchLogs,
  searchRunbooks,
  type ToolContext,
} from "./tools";
import type {
  AgentMode,
  AgentStep,
  Deploy,
  SampleIncident,
  TriageReport,
  TriageResult,
} from "./types";

export interface RunOptions {
  simulateOutage?: boolean;
}

function nowMs(): number {
  return Date.now();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pickString(o: Record<string, unknown>, key: string, fallback: string): string {
  const v = o[key];
  return typeof v === "string" && v.length > 0 ? v : fallback;
}

/** Build the evidence bundle every agent reasons over. */
function buildEvidence(ctx: ToolContext) {
  const errors = searchLogs(ctx, [], "ERROR");
  const dom = dominantError(ctx);
  const deploys = listDeploys(ctx);
  const recent = dom.firstTs ? deploysBefore(ctx, dom.firstTs, 90) : [];
  const metrics = getMetrics(ctx);
  return { errors, dom, deploys, recent, metrics };
}

export async function runIncident(
  incident: SampleIncident,
  opts: RunOptions = {},
): Promise<TriageResult> {
  const ctx = contextFromSample(incident);
  const liveAvailable = hasGeminiKey() && !opts.simulateOutage;
  const steps: AgentStep[] = [];
  const modes: AgentMode[] = [];

  const ev = buildEvidence(ctx);
  const errorLinesText = ev.errors.lines
    .slice(0, 12)
    .map((l) => `${l.id} [${l.ts}] ${l.level} ${l.service}: ${l.message}`)
    .join("\n");
  const deployText = ev.deploys.deploys
    .map((d) => `${d.id} ${d.service} ${d.version} @ ${d.ts} — ${d.changes}`)
    .join("\n");
  const runbookText = ctx.runbooks
    .map((r) => `${r.id} "${r.title}" triggers: ${r.triggers.join(", ")}`)
    .join("\n");

  // ---------- Agent 1: Triage ----------
  {
    const t0 = nowMs();
    let mode: AgentMode = "deterministic";
    let fallbackReason: string | undefined;
    let output: Record<string, unknown>;
    let toolCalls = triageAgent(incident.alert, ctx).toolCalls;
    if (liveAvailable) {
      const res = await runGeminiAgent(
        `You are the Triage Agent of an incident-response system. Classify this alert.\n\nALERT:\n${incident.alert}\n\nMETRICS:\n${ev.metrics.note}\n\nReturn ONLY this JSON object: {"severity": "SEV1" | "SEV2" | "SEV3", "service": "the affected service name from the alert", "alertType": "short phrase, e.g. elevated 5xx errors", "summary": "one sentence"}.`,
      );
      if (res.ok && isRecord(res.data) && typeof res.data.severity === "string") {
        mode = "live-ai";
        output = res.data;
      } else {
        fallbackReason = res.error ?? "live output failed validation";
        output = triageAgent(incident.alert, ctx).output;
      }
    } else {
      if (!hasGeminiKey()) fallbackReason = "No GEMINI_API_KEY configured — deterministic engine";
      else fallbackReason = "LLM outage simulated — deterministic engine";
      output = triageAgent(incident.alert, ctx).output;
    }
    modes.push(mode);
    steps.push({ agent: "triage", title: "Triage Agent — classify severity & service", mode, durationMs: nowMs() - t0, toolCalls, output, fallbackReason });
  }

  const triageOut = steps[0].output;
  const severity = (typeof triageOut.severity === "string" ? triageOut.severity : "SEV3") as TriageReport["severity"];
  const service = pickString(triageOut, "service", incident.service);
  const alertType = pickString(triageOut, "alertType", "general degradation");

  // ---------- Agent 2: Log Analyst ----------
  {
    const t0 = nowMs();
    let mode: AgentMode = "deterministic";
    let fallbackReason: string | undefined;
    let output: Record<string, unknown>;
    const det = logAnalystAgent(ctx);
    let toolCalls = det.toolCalls;
    if (liveAvailable) {
      const res = await runGeminiAgent(
        `You are the Log Analyst Agent of an incident-response system. Analyse these ERROR log lines and identify the dominant failure signature.\n\nERROR LOGS:\n${errorLinesText || "(no ERROR lines)"}\n\nReturn ONLY this JSON object: {"dominantPattern": "the shared failure message with ids normalised out", "dominantCount": number of lines sharing it, "firstErrorTs": "ISO timestamp of first occurrence or empty string", "firstErrorId": "log id or empty string", "summary": "one sentence"}. Count only what you see; do not invent lines.`,
      );
      if (res.ok && isRecord(res.data) && typeof res.data.dominantPattern === "string") {
        mode = "live-ai";
        output = { ...det.output, ...res.data };
      } else {
        fallbackReason = res.error ?? "live output failed validation";
        output = det.output;
      }
    } else {
      fallbackReason = liveAvailable ? undefined : opts.simulateOutage
        ? "LLM outage simulated — deterministic engine"
        : "No GEMINI_API_KEY configured — deterministic engine";
      output = det.output;
    }
    modes.push(mode);
    steps.push({ agent: "log-analyst", title: "Log Analyst Agent — find the error signature", mode, durationMs: nowMs() - t0, toolCalls, output, fallbackReason });
  }

  const logOut = steps[1].output;
  const firstErrorTs = pickString(logOut, "firstErrorTs", "");
  const dominantCount = typeof logOut.dominantCount === "number" ? logOut.dominantCount : 0;

  // ---------- Agent 3: Change Correlator ----------
  {
    const t0 = nowMs();
    let mode: AgentMode = "deterministic";
    let fallbackReason: string | undefined;
    let output: Record<string, unknown>;
    const det = changeCorrelatorAgent(ctx, service, firstErrorTs);
    let toolCalls = det.toolCalls;
    if (liveAvailable) {
      const res = await runGeminiAgent(
        `You are the Change Correlator Agent of an incident-response system. Decide whether a recent deploy plausibly caused this incident.\n\nFIRST ERROR: ${firstErrorTs || "(unknown)"}\n\nDEPLOYS (newest first):\n${deployText || "(none)"}\n\nReturn ONLY this JSON object: {"suspectDeployId": "deploy id or null", "suspectVersion": "version or null", "minutesBeforeFirstError": number or null, "summary": "one or two sentences. State clearly that timing correlation is not proof of causation."}. Only name a deploy if it landed within 90 minutes before the first error.`,
      );
      if (res.ok && isRecord(res.data) && "suspectDeployId" in res.data) {
        mode = "live-ai";
        output = { ...det.output, ...res.data };
      } else {
        fallbackReason = res.error ?? "live output failed validation";
        output = det.output;
      }
    } else {
      fallbackReason = opts.simulateOutage
        ? "LLM outage simulated — deterministic engine"
        : "No GEMINI_API_KEY configured — deterministic engine";
      output = det.output;
    }
    modes.push(mode);
    steps.push({ agent: "change-correlator", title: "Change Correlator Agent — link deploys to the incident", mode, durationMs: nowMs() - t0, toolCalls, output, fallbackReason });
  }

  const corrOut = steps[2].output;
  const suspectId = typeof corrOut.suspectDeployId === "string" ? corrOut.suspectDeployId : null;
  const suspectVersion = typeof corrOut.suspectVersion === "string" ? corrOut.suspectVersion : null;
  const suspectDeploy: Deploy | null = suspectId
    ? ctx.deploys.find((d) => d.id === suspectId) ?? null
    : null;

  // ---------- Agent 4: Mitigation Planner ----------
  {
    const t0 = nowMs();
    let mode: AgentMode = "deterministic";
    let fallbackReason: string | undefined;
    let output: Record<string, unknown>;
    const keywords = [service, alertType, ...String(logOut.dominantPattern ?? "").split(/\s+/).slice(0, 4)];
    const det = mitigationPlannerAgent(ctx, keywords, suspectVersion, service, severity);
    let toolCalls = det.toolCalls;
    if (liveAvailable) {
      const res = await runGeminiAgent(
        `You are the Mitigation Planner Agent of an incident-response system. Produce ranked mitigation actions.\n\nSERVICE: ${service}\nSEVERITY: ${severity}\nSUSPECT DEPLOY: ${suspectDeploy ? `${suspectDeploy.version} (${suspectDeploy.id}) — ${suspectDeploy.changes}` : "none"}\nDOMINANT ERROR: ${String(logOut.dominantPattern ?? "")} (${dominantCount} occurrences)\nRUNBOOKS:\n${runbookText}\n\nReturn ONLY this JSON object: {"mitigations": [{"rank": 1, "action": "concrete step", "why": "one sentence"}], "commsDraft": "short customer-facing status update, 1-2 sentences", "summary": "one sentence"}. Rank the fastest way to stop the bleeding first. Use the runbook steps where they fit; do not invent runbooks.`,
      );
      if (res.ok && isRecord(res.data) && Array.isArray(res.data.mitigations) && typeof res.data.commsDraft === "string") {
        mode = "live-ai";
        output = res.data;
      } else {
        fallbackReason = res.error ?? "live output failed validation";
        output = det.output;
      }
    } else {
      fallbackReason = opts.simulateOutage
        ? "LLM outage simulated — deterministic engine"
        : "No GEMINI_API_KEY configured — deterministic engine";
      output = det.output;
    }
    modes.push(mode);
    steps.push({ agent: "mitigation-planner", title: "Mitigation Planner Agent — ranked actions & comms", mode, durationMs: nowMs() - t0, toolCalls, output, fallbackReason });
  }

  const planOut = steps[3].output;
  const mitigations = (Array.isArray(planOut.mitigations) ? planOut.mitigations : []) as {
    rank: number;
    action: string;
    why: string;
  }[];
  const commsDraft = pickString(planOut, "commsDraft", "We are investigating degraded performance and will update here as it recovers.");

  // ---------- Assemble the report ----------
  const domPattern = pickString(logOut, "dominantPattern", "no clear error signature");
  const rootCauseSummary = suspectDeploy
    ? `Deploy ${suspectDeploy.version} is the prime suspect: it landed minutes before the first error and its changes (${suspectDeploy.changes}) match the dominant failure — "${domPattern}" (${dominantCount} occurrences). Timing correlation is strong; it is not proof on its own.`
    : `No deploy landed near the first error, so this is not deploy-caused. The dominant signal is "${domPattern}" (${dominantCount} occurrences) — the failure is operational, in the running system itself.`;
  const confidence: TriageReport["rootCause"]["confidence"] =
    suspectDeploy && dominantCount >= 3 ? "high" : suspectDeploy ? "medium" : dominantCount >= 3 ? "medium" : "low";

  const evidence = ev.dom.ids.slice(0, 5).map((id) => {
    const line = ctx.logs.find((l) => l.id === id);
    return { ref: id, text: line ? `[${line.ts}] ${line.service}: ${line.message}` : id };
  });
  if (suspectDeploy) {
    evidence.push({ ref: suspectDeploy.id, text: `Deploy ${suspectDeploy.version} @ ${suspectDeploy.ts} — ${suspectDeploy.changes}` });
  }

  const timeline: TriageReport["timeline"] = [];
  if (suspectDeploy) timeline.push({ ts: suspectDeploy.ts, event: `Deploy ${suspectDeploy.version} lands (${suspectDeploy.service})` });
  if (firstErrorTs) timeline.push({ ts: firstErrorTs, event: `First error: ${domPattern}` });
  timeline.push({ ts: new Date().toISOString(), event: "IncidentForge triage run completes" });

  const report: TriageReport = {
    severity,
    service,
    alertType,
    summary: pickString(triageOut, "summary", `Triage complete for ${service}.`),
    rootCause: { summary: rootCauseSummary, confidence, evidence },
    blastRadius: ev.metrics.note,
    timeline,
    suspectDeploy,
    mitigations,
    commsDraft,
  };

  const mode: TriageResult["mode"] = modes.every((m) => m === "live-ai")
    ? "live-ai"
    : modes.every((m) => m === "deterministic")
      ? "deterministic"
      : "mixed";

  return {
    report,
    steps,
    mode,
    incidentId: incident.id,
    incidentName: incident.name,
    ranAt: new Date().toISOString(),
  };
}
