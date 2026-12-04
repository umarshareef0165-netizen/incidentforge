import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IncidentForge — Multi-Agent Incident Triage",
  description:
    "Four specialised AI agents triage production incidents end to end: classify, find the error signature, correlate deploys, and plan ranked mitigations — with evidence for every claim.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
