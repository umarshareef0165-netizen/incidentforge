// IncidentForge — seeded sample incidents.
// All three are fictional but realistic: a real alert, real-looking logs,
// a deploy history and a small runbook knowledge base. The agents only ever
// reason over the data given to them; nothing here is a claim about a real
// production system.

import type { SampleIncident } from "./types";

export const SAMPLES: SampleIncident[] = [
  {
    id: "payments-5xx",
    name: "Payments 5xx spike after deploy",
    service: "payments-service",
    alert:
      "ALERT [SEV1]: payments-service 5xx rate 18.4% (threshold 5%), error budget burn 14x. Started 02:14 UTC. Checkout success rate dropped 96% -> 71%. Affects all regions.",
    logs: [
      { id: "L01", ts: "2026-12-03T02:11:58Z", service: "payments-service", level: "INFO", message: "deploy v2.14.3 finished, 12/12 pods healthy" },
      { id: "L02", ts: "2026-12-03T02:12:40Z", service: "payments-service", level: "INFO", message: "migration 0047_add_customer_id applied in 812ms" },
      { id: "L03", ts: "2026-12-03T02:14:02Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88120)" },
      { id: "L04", ts: "2026-12-03T02:14:03Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88121)" },
      { id: "L05", ts: "2026-12-03T02:14:11Z", service: "payments-service", level: "WARN", message: "retry queue depth 184, growing 12/s" },
      { id: "L06", ts: "2026-12-03T02:14:26Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88144)" },
      { id: "L07", ts: "2026-12-03T02:15:00Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88157)" },
      { id: "L08", ts: "2026-12-03T02:15:31Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88190)" },
      { id: "L09", ts: "2026-12-03T02:16:04Z", service: "payments-service", level: "WARN", message: "checkout-service reporting upstream timeouts on /v1/charge (p95 4.8s)" },
      { id: "L10", ts: "2026-12-03T02:16:40Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88231)" },
      { id: "L11", ts: "2026-12-03T02:17:12Z", service: "payments-service", level: "INFO", message: "outbox: 214 failed charges parked for replay" },
      { id: "L12", ts: "2026-12-03T02:18:05Z", service: "payments-service", level: "ERROR", message: "charge.create failed: null value in column customer_id violates not-null constraint (order ord_88290)" },
    ],
    deploys: [
      { id: "D1", service: "payments-service", version: "v2.14.3", ts: "2026-12-03T02:11:58Z", author: "deploy-bot", changes: "migration 0047: add NOT NULL customer_id to payments; new fraud-check call" },
      { id: "D2", service: "payments-service", version: "v2.14.2", ts: "2026-12-02T18:40:00Z", author: "sara", changes: "retry backoff tuning, log redaction" },
      { id: "D3", service: "checkout-service", version: "v1.88.0", ts: "2026-12-02T15:02:00Z", author: "omar", changes: "cart totals caching" },
    ],
    runbooks: [
      { id: "R1", title: "Payments 5xx — rollback and replay", triggers: ["payments", "5xx", "charge.create"], steps: ["Freeze new deploys for payments-service", "Roll back to the previous known-good version", "Replay parked charges from the outbox in small batches", "Verify checkout success rate returns above 95% for 10 minutes"] },
      { id: "R2", title: "DB migration failure", triggers: ["migration", "not-null", "constraint"], steps: ["Identify the failing migration and the column it touched", "Apply a compensating migration (default value or nullable column)", "Do not re-run the original migration blindly", "Replay affected writes from the outbox"] },
    ],
    metricsNote: "5xx rate 18.4% (baseline 0.3%). Checkout success 71% (baseline 96%). Retry queue 184 and growing. No CPU/memory anomaly on payments pods.",
  },
  {
    id: "checkout-pool",
    name: "DB connection pool exhaustion",
    service: "checkout-worker",
    alert:
      "ALERT [SEV2]: checkout-worker DB connection pool exhausted 48/48, p95 latency 8.2s (baseline 240ms). Started 21:47 UTC during flash sale. No deploy in the last 6 hours.",
    logs: [
      { id: "L01", ts: "2026-12-03T21:40:12Z", service: "checkout-worker", level: "INFO", message: "flash sale started, traffic 6.2x baseline" },
      { id: "L02", ts: "2026-12-03T21:47:03Z", service: "checkout-worker", level: "ERROR", message: "timeout acquiring DB connection after 30000ms (pool 48/48)" },
      { id: "L03", ts: "2026-12-03T21:47:04Z", service: "checkout-worker", level: "ERROR", message: "timeout acquiring DB connection after 30000ms (pool 48/48)" },
      { id: "L04", ts: "2026-12-03T21:47:19Z", service: "checkout-worker", level: "WARN", message: "retry attempt 3 for order ord_77410, opening new connection" },
      { id: "L05", ts: "2026-12-03T21:47:22Z", service: "checkout-worker", level: "ERROR", message: "timeout acquiring DB connection after 30000ms (pool 48/48)" },
      { id: "L06", ts: "2026-12-03T21:47:40Z", service: "checkout-worker", level: "WARN", message: "retry attempt 3 for order ord_77418, opening new connection" },
      { id: "L07", ts: "2026-12-03T21:48:02Z", service: "checkout-worker", level: "ERROR", message: "timeout acquiring DB connection after 30000ms (pool 48/48)" },
      { id: "L08", ts: "2026-12-03T21:48:31Z", service: "checkout-worker", level: "INFO", message: "active connections by holder: retry-loop 41, checkout 7" },
      { id: "L09", ts: "2026-12-03T21:49:00Z", service: "checkout-worker", level: "WARN", message: "shed load: returning 503 for 12% of checkout requests" },
      { id: "L10", ts: "2026-12-03T21:49:44Z", service: "checkout-worker", level: "ERROR", message: "timeout acquiring DB connection after 30000ms (pool 48/48)" },
    ],
    deploys: [
      { id: "D1", service: "checkout-worker", version: "v3.9.1", ts: "2026-12-03T14:20:00Z", author: "omar", changes: "retry policy: 3 attempts with jitter" },
      { id: "D2", service: "checkout-worker", version: "v3.9.0", ts: "2026-12-01T11:00:00Z", author: "sara", changes: "pool size 32 -> 48" },
    ],
    runbooks: [
      { id: "R1", title: "Connection pool exhaustion", triggers: ["pool", "connection", "timeout acquiring"], steps: ["Restart workers in rolling fashion to drain leaked connections", "Temporarily raise pool size if the DB can take it", "Find the holder leaking connections (check per-holder counts)", "Fix the leak: close connections in a finally block, cap retries"] },
      { id: "R2", title: "Flash sale load shedding", triggers: ["flash sale", "503", "shed load"], steps: ["Enable load shedding early and keep checkout degraded but up", "Scale workers horizontally before raising pool size", "Watch DB CPU before raising the pool — a bigger pool can make it worse"] },
    ],
    metricsNote: "Pool 48/48 saturated. p95 latency 8.2s (baseline 240ms). DB CPU 61% (not saturated). Retry-loop holds 41 of 48 connections. Traffic 6.2x baseline.",
  },
  {
    id: "catalog-stampede",
    name: "CDN cache stampede after purge",
    service: "catalog-api",
    alert:
      "ALERT [SEV2]: catalog-api origin latency p99 4.1s (baseline 180ms), cache hit ratio 92% -> 31%. Started 03:02 UTC, minutes after a full CDN cache purge.",
    logs: [
      { id: "L01", ts: "2026-12-03T03:00:00Z", service: "cdn-edge", level: "INFO", message: "operator purge-all issued for catalog cache (ticket CHG-2210)" },
      { id: "L02", ts: "2026-12-03T03:02:11Z", service: "catalog-api", level: "WARN", message: "cache miss rate 69%, origin concurrency 412 (limit 500)" },
      { id: "L03", ts: "2026-12-03T03:02:40Z", service: "catalog-api", level: "WARN", message: "origin latency p99 2.4s and climbing" },
      { id: "L04", ts: "2026-12-03T03:03:05Z", service: "catalog-api", level: "ERROR", message: "origin timeout on /v1/products?category=phones (12 concurrent identical queries)" },
      { id: "L05", ts: "2026-12-03T03:03:31Z", service: "catalog-api", level: "ERROR", message: "origin timeout on /v1/products?category=laptops (9 concurrent identical queries)" },
      { id: "L06", ts: "2026-12-03T03:04:02Z", service: "catalog-api", level: "WARN", message: "origin concurrency 489/500, shedding lowest-priority reads" },
      { id: "L07", ts: "2026-12-03T03:04:44Z", service: "catalog-api", level: "ERROR", message: "origin timeout on /v1/products?category=phones (15 concurrent identical queries)" },
      { id: "L08", ts: "2026-12-03T03:05:20Z", service: "catalog-api", level: "INFO", message: "stale-while-revalidate is OFF for catalog routes" },
      { id: "L09", ts: "2026-12-03T03:06:01Z", service: "catalog-api", level: "WARN", message: "cache hit ratio recovering slowly: 31% -> 38%" },
    ],
    deploys: [
      { id: "D1", service: "catalog-api", version: "v1.44.0", ts: "2026-12-02T09:30:00Z", author: "sara", changes: "product search filters" },
    ],
    runbooks: [
      { id: "R1", title: "Cache stampede / thundering herd", triggers: ["cache", "purge", "stampede", "hit ratio"], steps: ["Re-warm the cache from the last snapshot instead of letting traffic rebuild it", "Enable stale-while-revalidate so a miss can serve stale content", "Turn on request coalescing at the edge for identical queries", "Never purge-all in peak hours; purge by tag instead"] },
      { id: "R2", title: "Origin overload", triggers: ["origin", "timeout", "concurrency"], steps: ["Shed low-priority reads first", "Raise origin concurrency only if the DB can take it", "Add a short circuit-breaker on the slowest endpoints"] },
    ],
    metricsNote: "Cache hit ratio 31% (baseline 92%). Origin p99 4.1s (baseline 180ms). Origin concurrency 489/500. Identical queries for the same products repeat 9-15x concurrently.",
  },
];

export function getSample(id: string): SampleIncident | undefined {
  return SAMPLES.find((s) => s.id === id);
}
