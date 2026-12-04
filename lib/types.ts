// IncidentForge — shared types.
// The orchestrator runs four agents in sequence. Each agent returns a
// structured output (validated against its shape) plus the tool calls it
// made, so every claim in the final report links back to evidence.

export type Severity = "SEV1" | "SEV2" | "SEV3";

export interface LogLine {
  id: string; // e.g. "L07"
  ts: string; // ISO timestamp
  service: string;
  level: "INFO" | "WARN" | "ERROR";
  message: string;
}

export interface Deploy {
  id: string; // e.g. "D1"
  service: string;
  version: string;
  ts: string; // ISO timestamp
  author: string;
  changes: string;
}

export interface Runbook {
  id: string; // e.g. "R2"
  title: string;
  triggers: string[];
  steps: string[];
}

export interface SampleIncident {
  id: string;
  name: string;
  service: string;
  alert: string;
  logs: LogLine[];
  deploys: Deploy[];
  runbooks: Runbook[];
  metricsNote: string;
}

export interface ToolCall {
  tool: string;
  args: Record<string, unknown>;
  resultSummary: string;
  evidenceIds: string[];
}

export type AgentMode = "live-ai" | "deterministic";

export interface AgentStep {
  agent: string;
  title: string;
  mode: AgentMode;
  durationMs: number;
  toolCalls: ToolCall[];
  output: Record<string, unknown>;
  fallbackReason?: string;
}

export interface Evidence {
  ref: string; // log/deploy/runbook id
  text: string;
}

export interface TriageReport {
  severity: Severity;
  service: string;
  alertType: string;
  summary: string;
  rootCause: {
    summary: string;
    confidence: "high" | "medium" | "low";
    evidence: Evidence[];
  };
  blastRadius: string;
  timeline: { ts: string; event: string }[];
  suspectDeploy: Deploy | null;
  mitigations: { rank: number; action: string; why: string }[];
  commsDraft: string;
}

export interface TriageResult {
  report: TriageReport;
  steps: AgentStep[];
  mode: AgentMode | "mixed";
  incidentId: string;
  incidentName: string;
  ranAt: string;
}
