// IncidentForge — POST /api/triage
// Body: { sampleId?: string, alert?: string, logsText?: string,
//         deploysText?: string, simulateOutage?: boolean }
// - sampleId: run one of the three seeded incidents.
// - alert + logsText: run a custom incident. Logs are parsed loosely: each
//   line becomes a log line; "ERROR"/"WARN" anywhere in the line sets the
//   level, otherwise INFO. Deploys are one per line:
//   "service version ISO-timestamp — changes".
// The response is the full TriageResult: report + per-agent trace + mode.

import { NextResponse } from "next/server";
import { getSample, SAMPLES } from "@/lib/data";
import { runIncident } from "@/lib/orchestrator";
import type { Deploy, LogLine, Runbook, SampleIncident } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseLogs(text: string): LogLine[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((line, i) => {
      const level = /ERROR/i.test(line) ? "ERROR" : /WARN/i.test(line) ? "WARN" : "INFO";
      const tsMatch = line.match(/(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?Z?)/);
      const svcMatch = line.match(/([a-z][a-z0-9-]*-(service|worker|api))/i);
      return {
        id: `L${String(i + 1).padStart(2, "0")}`,
        ts: tsMatch ? tsMatch[1].replace(" ", "T") : new Date().toISOString(),
        service: svcMatch ? svcMatch[1].toLowerCase() : "unknown-service",
        level,
        message: line,
      } as LogLine;
    });
}

function parseDeploys(text: string): Deploy[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((line, i) => {
      const parts = line.split(/\s+/);
      const tsMatch = line.match(/(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?Z?)/);
      return {
        id: `D${i + 1}`,
        service: parts[0] ?? "unknown-service",
        version: parts[1] ?? `v?`,
        ts: tsMatch ? tsMatch[1].replace(" ", "T") : new Date().toISOString(),
        author: "pasted",
        changes: line,
      } as Deploy;
    });
}

const GENERIC_RUNBOOKS: Runbook[] = [
  { id: "R1", title: "Payments 5xx — rollback and replay", triggers: ["payments", "5xx", "charge.create"], steps: ["Freeze new deploys for payments-service", "Roll back to the previous known-good version", "Replay parked charges from the outbox in small batches", "Verify checkout success rate returns above 95% for 10 minutes"] },
  { id: "R2", title: "DB migration failure", triggers: ["migration", "not-null", "constraint"], steps: ["Identify the failing migration and the column it touched", "Apply a compensating migration (default value or nullable column)", "Do not re-run the original migration blindly", "Replay affected writes from the outbox"] },
  { id: "R3", title: "Connection pool exhaustion", triggers: ["pool", "connection", "timeout acquiring"], steps: ["Restart workers in a rolling fashion to drain leaked connections", "Temporarily raise pool size if the DB can take it", "Find the holder leaking connections (check per-holder counts)", "Fix the leak: close connections in a finally block, cap retries"] },
  { id: "R4", title: "Cache stampede / thundering herd", triggers: ["cache", "purge", "stampede", "hit ratio"], steps: ["Re-warm the cache from the last snapshot instead of letting traffic rebuild it", "Enable stale-while-revalidate so a miss can serve stale content", "Turn on request coalescing at the edge for identical queries", "Never purge-all in peak hours; purge by tag instead"] },
  { id: "R5", title: "Origin overload", triggers: ["origin", "timeout", "concurrency"], steps: ["Shed low-priority reads first", "Raise origin concurrency only if the DB can take it", "Add a short circuit-breaker on the slowest endpoints"] },
];

export async function GET() {
  return NextResponse.json({
    samples: SAMPLES.map((s) => ({ id: s.id, name: s.name, service: s.service, alert: s.alert })),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      sampleId?: string;
      alert?: string;
      logsText?: string;
      deploysText?: string;
      simulateOutage?: boolean;
    };

    let incident: SampleIncident | undefined;
    if (body.sampleId) {
      incident = getSample(body.sampleId);
      if (!incident) {
        return NextResponse.json({ error: `unknown sampleId: ${body.sampleId}` }, { status: 400 });
      }
    } else {
      const alert = (body.alert ?? "").trim();
      if (!alert) {
        return NextResponse.json({ error: "provide sampleId, or alert + logsText" }, { status: 400 });
      }
      const logs = parseLogs(body.logsText ?? "");
      if (logs.length === 0) {
        return NextResponse.json({ error: "logsText has no usable lines" }, { status: 400 });
      }
      const service = logs.find((l) => l.service !== "unknown-service")?.service ?? "unknown-service";
      incident = {
        id: "custom",
        name: "Custom incident (pasted)",
        service,
        alert,
        logs,
        deploys: body.deploysText ? parseDeploys(body.deploysText) : [],
        runbooks: GENERIC_RUNBOOKS,
        metricsNote: "No metrics snapshot attached — the agents reason from the alert and logs only.",
      };
    }

    const result = await runIncident(incident, { simulateOutage: Boolean(body.simulateOutage) });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: `triage failed: ${(e as Error).message}` }, { status: 500 });
  }
}
