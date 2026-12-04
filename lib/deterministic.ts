// IncidentForge — deterministic agent engine.
// Rule-based implementations of the four agents. These run whenever the
// live LLM is unavailable (no key, timeout, rate limit, or the outage
// simulator) — and they are the fallback for any single live agent that
// fails, so a run never dies halfway. They reason over the same tools and
// the same data as the live agents, and they produce the same output shape.

import {
  deploysBefore,
  dominantError,
  getMetrics,
  listDeploys,
  searchLogs,
  searchRunbooks,
  type ToolContext,
} from "./tools";
import type { Severity, ToolCall } from "./types";

export interface AgentResult {
  output: Record<string, unknown>;
  toolCalls: ToolCall[];
}

/** Agent 1 — Triage: severity, service, alert type from the alert text. */
export function triageAgent(alert: string, ctx: ToolContext): AgentResult {
  const toolCalls: ToolCall[] = [];
  const m = getMetrics(ctx);
  toolCalls.push(m.call);
  const lower = alert.toLowerCase();

  let severity: Severity = "SEV3";
  if (/sev1|5xx rate|error budget burn|exhausted|down|outage/.test(lower)) severity = "SEV1";
  else if (/sev2|latency|p95|p99|degraded|pool/.test(lower)) severity = "SEV2";

  const serviceMatch = alert.match(/([a-z][a-z0-9-]*-(service|worker|api))/i);
  const service = serviceMatch ? serviceMatch[1].toLowerCase() : "unknown-service";

  let alertType = "general degradation";
  if (/5xx/.test(lower)) alertType = "elevated 5xx errors";
  else if (/pool|connection/.test(lower)) alertType = "connection pool exhaustion";
  else if (/latency|p99|p95/.test(lower)) alertType = "latency regression";
  else if (/cache|hit ratio/.test(lower)) alertType = "cache hit-ratio collapse";

  return {
    toolCalls,
    output: {
      severity,
      service,
      alertType,
      summary: `Triage: ${severity} — ${alertType} on ${service}. Metrics: ${m.note}`,
    },
  };
}

/** Agent 2 — Log Analyst: dominant error signature, first occurrence, count. */
export function logAnalystAgent(ctx: ToolContext): AgentResult {
  const toolCalls: ToolCall[] = [];
  const err = searchLogs(ctx, [], "ERROR");
  toolCalls.push(err.call);
  const dom = dominantError(ctx);
  const warn = searchLogs(ctx, [], "WARN");
  toolCalls.push(warn.call);

  return {
    toolCalls,
    output: {
      errorCount: err.lines.length,
      warnCount: warn.lines.length,
      dominantPattern: dom.pattern,
      dominantCount: dom.count,
      firstErrorTs: dom.firstTs,
      firstErrorId: dom.firstId,
      evidenceIds: dom.ids,
      summary:
        dom.count > 0
          ? `${dom.count} ERROR lines share one signature, first seen ${dom.firstTs} (${dom.firstId}): "${dom.pattern}"`
          : "No ERROR lines in the supplied logs — the signal is in WARN lines and metrics, not errors.",
    },
  };
}

/** Agent 3 — Change Correlator: deploys shortly before the first error. */
export function changeCorrelatorAgent(
  ctx: ToolContext,
  service: string,
  firstErrorTs: string,
): AgentResult {
  const toolCalls: ToolCall[] = [];
  const dep = listDeploys(ctx, service);
  toolCalls.push(dep.call);
  const recent = firstErrorTs ? deploysBefore(ctx, firstErrorTs, 90) : [];
  const suspect = recent[0] ?? null;

  const minutes =
    suspect && firstErrorTs
      ? Math.round((Date.parse(firstErrorTs) - Date.parse(suspect.ts)) / 60000)
      : null;

  return {
    toolCalls,
    output: {
      suspectDeployId: suspect ? suspect.id : null,
      suspectVersion: suspect ? suspect.version : null,
      minutesBeforeFirstError: minutes,
      recentDeployCount: recent.length,
      summary: suspect
        ? `Deploy ${suspect.version} (${suspect.id}) landed ${minutes} min before the first error. Changes: ${suspect.changes}. Correlation is strong; causation is not proven by timing alone.`
        : "No deploy in the 90 minutes before the first error — this does not look deploy-caused.",
    },
  };
}

/** Agent 4 — Mitigation Planner: runbook match + ranked actions + comms draft. */
export function mitigationPlannerAgent(
  ctx: ToolContext,
  keywords: string[],
  suspectVersion: string | null,
  service: string,
  severity: Severity,
): AgentResult {
  const toolCalls: ToolCall[] = [];
  const rb = searchRunbooks(ctx, keywords);
  toolCalls.push(rb.call);
  const runbook = rb.runbooks[0] ?? null;

  const mitigations: { rank: number; action: string; why: string }[] = [];
  if (suspectVersion) {
    mitigations.push({
      rank: 1,
      action: `Roll back ${service} from ${suspectVersion} to the previous known-good version and freeze new deploys for ${service}.`,
      why: "The suspect deploy landed minutes before the first error; rollback is the fastest way to stop the bleeding.",
    });
  } else {
    mitigations.push({
      rank: 1,
      action: `Restart ${service} workers in a rolling fashion to drain the bad state, and keep load shedding on until latency recovers.`,
      why: "No deploy is implicated, so the fix is operational: clear the saturated resource and protect the service while it recovers.",
    });
  }
  if (runbook) {
    runbook.steps.slice(0, 3).forEach((s, i) => {
      mitigations.push({ rank: mitigations.length + 1, action: s, why: `From runbook "${runbook.title}" (${runbook.id}).` });
    });
  }
  mitigations.push({
    rank: mitigations.length + 1,
    action: "Post a status update, then verify the fix with 10 minutes of clean metrics before declaring recovery.",
    why: "Recovery is only real when the metrics say so, not when the action is taken.",
  });

  const commsDraft =
    severity === "SEV1"
      ? `We are investigating elevated errors on ${service} affecting checkout. We have identified the likely cause and are rolling back the recent change. Next update in 30 minutes.`
      : `We are investigating degraded performance on ${service}. We have a mitigation in progress and will update here as metrics recover.`;

  return {
    toolCalls,
    output: {
      runbookId: runbook ? runbook.id : null,
      runbookTitle: runbook ? runbook.title : null,
      mitigations,
      commsDraft,
      summary: runbook
        ? `Matched runbook "${runbook.title}" (${runbook.id}); ${mitigations.length} ranked actions produced.`
        : `No runbook matched; ${mitigations.length} ranked actions produced from first principles.`,
    },
  };
}
