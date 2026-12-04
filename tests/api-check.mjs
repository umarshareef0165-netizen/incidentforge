// IncidentForge API check — run against a production build.
// Usage: npm run build && node tests/api-check.mjs
// Starts `next start` on port 3101, exercises the triage API, then exits.
// Exits non-zero on any failed assertion.

import { spawn } from "node:child_process";

const PORT = 3101;
const BASE = `http://127.0.0.1:${PORT}`;
let failures = 0;

function check(name, cond, extra = "") {
  if (cond) {
    console.log(`  PASS ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

async function waitReady(tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function post(body) {
  const r = await fetch(`${BASE}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}

const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
  cwd: new URL("..", import.meta.url).pathname,
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", () => {});
server.stderr.on("data", () => {});

try {
  console.log("waiting for server…");
  if (!(await waitReady())) throw new Error("server did not come up");

  console.log("home page loads");
  {
    const r = await fetch(`${BASE}/`);
    const t = await r.text();
    check("GET / returns 200", r.status === 200, `got ${r.status}`);
    check("page contains IncidentForge", t.includes("IncidentForge"));
    check("page contains sample incident name", t.includes("Payments 5xx spike"));
  }

  console.log("samples list");
  {
    const r = await fetch(`${BASE}/api/triage`);
    const j = await r.json();
    check("GET /api/triage returns 3 samples", Array.isArray(j.samples) && j.samples.length === 3);
  }

  for (const sampleId of ["payments-5xx", "checkout-pool", "catalog-stampede"]) {
    console.log(`sample: ${sampleId}`);
    const { status, json } = await post({ sampleId });
    check("200", status === 200, `got ${status}`);
    check("4 agent steps", Array.isArray(json.steps) && json.steps.length === 4);
    check("report has severity", ["SEV1", "SEV2", "SEV3"].includes(json.report?.severity));
    check("report has root cause + evidence", Boolean(json.report?.rootCause?.summary) && (json.report?.rootCause?.evidence?.length ?? 0) > 0);
    check("mitigations ranked", (json.report?.mitigations?.length ?? 0) >= 2);
    check("comms draft present", typeof json.report?.commsDraft === "string" && json.report.commsDraft.length > 10);
    check("mode is deterministic without key", json.mode === "deterministic", `got ${json.mode}`);
    check("every step has tool calls", json.steps.every((s) => Array.isArray(s.toolCalls) && s.toolCalls.length > 0));
  }

  console.log("sample: payments-5xx expects SEV1 + suspect deploy v2.14.3");
  {
    const { json } = await post({ sampleId: "payments-5xx" });
    check("severity SEV1", json.report.severity === "SEV1", `got ${json.report.severity}`);
    check("suspect deploy v2.14.3", json.report.suspectDeploy?.version === "v2.14.3", `got ${json.report.suspectDeploy?.version}`);
    check("confidence high", json.report.rootCause.confidence === "high", `got ${json.report.rootCause.confidence}`);
    check("rollback is mitigation #1", /roll back/i.test(json.report.mitigations[0]?.action ?? ""));
  }

  console.log("sample: checkout-pool expects no suspect deploy");
  {
    const { json } = await post({ sampleId: "checkout-pool" });
    check("no suspect deploy", json.report.suspectDeploy === null, `got ${JSON.stringify(json.report.suspectDeploy)}`);
    check("restart is mitigation #1", /restart/i.test(json.report.mitigations[0]?.action ?? ""));
  }

  console.log("outage simulator");
  {
    const { json } = await post({ sampleId: "catalog-stampede", simulateOutage: true });
    check("mode deterministic under simulated outage", json.mode === "deterministic", `got ${json.mode}`);
    check("steps carry fallback reasons", json.steps.every((s) => typeof s.fallbackReason === "string"));
  }

  console.log("custom pasted incident");
  {
    const { status, json } = await post({
      alert: "ALERT: orders-api 5xx rate 11%, started 10 minutes ago",
      logsText: [
        "[2026-12-04T10:01:00Z] ERROR orders-api: payment timeout after 5000ms (order ord_1)",
        "[2026-12-04T10:02:00Z] ERROR orders-api: payment timeout after 5000ms (order ord_2)",
        "[2026-12-04T10:03:00Z] WARN orders-api: retry queue depth 42",
      ].join("\n"),
      deploysText: "orders-api v4.2.0 2026-12-04T09:55:00Z — payment client timeout 30s -> 5s",
    });
    check("200", status === 200, `got ${status}`);
    check("4 steps", Array.isArray(json.steps) && json.steps.length === 4);
    check("dominant pattern mentions payment timeout", /payment timeout/i.test(json.report?.rootCause?.summary ?? ""));
  }

  console.log("bad input");
  {
    const { status } = await post({ sampleId: "nope" });
    check("unknown sampleId -> 400", status === 400, `got ${status}`);
    const e2 = await post({ alert: "   ", logsText: "" });
    check("empty alert -> 400", e2.status === 400, `got ${e2.status}`);
  }
} catch (e) {
  failures++;
  console.log("  FAIL harness:", e.message);
} finally {
  server.kill("SIGTERM");
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
