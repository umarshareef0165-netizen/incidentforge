// IncidentForge — agent tools.
// Every tool is a pure function over the incident data handed to the run.
// Tools return evidence with refs (log/deploy/runbook ids) so the final
// report can cite exactly what each claim rests on.

import type { Deploy, LogLine, Runbook, SampleIncident, ToolCall } from "./types";

export interface ToolContext {
  logs: LogLine[];
  deploys: Deploy[];
  runbooks: Runbook[];
  metricsNote: string;
}

export function contextFromSample(s: SampleIncident): ToolContext {
  return { logs: s.logs, deploys: s.deploys, runbooks: s.runbooks, metricsNote: s.metricsNote };
}

function words(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
}

function score(text: string, keywords: string[]): number {
  const ws = new Set(words(text));
  return keywords.filter((k) => ws.has(k.toLowerCase())).length;
}

/** Search log lines by keywords, optionally restricted to a level. */
export function searchLogs(
  ctx: ToolContext,
  keywords: string[],
  level?: "ERROR" | "WARN",
): { call: ToolCall; lines: LogLine[] } {
  const lines = ctx.logs.filter(
    (l) =>
      (!level || l.level === level) &&
      (keywords.length === 0 || score(l.message, keywords) > 0),
  );
  const call: ToolCall = {
    tool: "search_logs",
    args: { keywords, level: level ?? "any" },
    resultSummary: `${lines.length} matching log line(s)${level ? ` at ${level} level` : ""}`,
    evidenceIds: lines.map((l) => l.id),
  };
  return { call, lines };
}

/** List deploys, newest first, optionally for one service. */
export function listDeploys(
  ctx: ToolContext,
  service?: string,
): { call: ToolCall; deploys: Deploy[] } {
  const deploys = ctx.deploys
    .filter((d) => !service || d.service === service)
    .sort((a, b) => b.ts.localeCompare(a.ts));
  const call: ToolCall = {
    tool: "list_deploys",
    args: { service: service ?? "any" },
    resultSummary: `${deploys.length} deploy(s)${service ? ` for ${service}` : ""}`,
    evidenceIds: deploys.map((d) => d.id),
  };
  return { call, deploys };
}

/** Find runbooks whose triggers match the keywords. */
export function searchRunbooks(
  ctx: ToolContext,
  keywords: string[],
): { call: ToolCall; runbooks: Runbook[] } {
  const scored = ctx.runbooks
    .map((r) => ({ r, s: score(r.triggers.join(" ") + " " + r.title, keywords) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const runbooks = scored.map((x) => x.r);
  const call: ToolCall = {
    tool: "search_runbooks",
    args: { keywords },
    resultSummary: `${runbooks.length} matching runbook(s)`,
    evidenceIds: runbooks.map((r) => r.id),
  };
  return { call, runbooks };
}

/** Read the metrics snapshot attached to the alert. */
export function getMetrics(ctx: ToolContext): { call: ToolCall; note: string } {
  const call: ToolCall = {
    tool: "get_metrics",
    args: {},
    resultSummary: "metrics snapshot read",
    evidenceIds: [],
  };
  return { call, note: ctx.metricsNote };
}

/** Dominant error signature: the most frequent ERROR message pattern. */
export function dominantError(ctx: ToolContext): {
  pattern: string;
  count: number;
  firstTs: string;
  firstId: string;
  ids: string[];
} {
  const errors = ctx.logs.filter((l) => l.level === "ERROR");
  const buckets = new Map<string, LogLine[]>();
  for (const l of errors) {
    // Normalise: strip order ids / numbers so identical failures group together.
    const key = l.message.replace(/(ord_\d+|\d+)/g, "#").slice(0, 90);
    const arr = buckets.get(key) ?? [];
    arr.push(l);
    buckets.set(key, arr);
  }
  let best: LogLine[] = [];
  let bestKey = "";
  for (const [k, v] of buckets) {
    if (v.length > best.length) {
      best = v;
      bestKey = k;
    }
  }
  if (best.length === 0) {
    return { pattern: "no ERROR lines in the supplied logs", count: 0, firstTs: "", firstId: "", ids: [] };
  }
  return {
    pattern: bestKey,
    count: best.length,
    firstTs: best[0].ts,
    firstId: best[0].id,
    ids: best.map((l) => l.id),
  };
}

/** Deploys in the window before a timestamp (default 90 minutes). */
export function deploysBefore(ctx: ToolContext, ts: string, windowMin = 90): Deploy[] {
  const t = Date.parse(ts);
  if (Number.isNaN(t)) return [];
  return ctx.deploys
    .filter((d) => {
      const dt = Date.parse(d.ts);
      return dt <= t && t - dt <= windowMin * 60 * 1000;
    })
    .sort((a, b) => b.ts.localeCompare(a.ts));
}
