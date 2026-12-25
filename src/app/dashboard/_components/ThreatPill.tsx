import type { LiveThreat, ThreatLevel } from "@/lib/liveTypes";

const LOOK: Record<ThreatLevel, { label: string; tone: string; dot: string }> = {
  calm: {
    label: "Calm",
    tone: "border-sev-healthy/30 bg-sev-healthy/10 text-sev-healthy",
    dot: "bg-sev-healthy",
  },
  elevated: {
    label: "Elevated",
    tone: "border-sev-high/30 bg-sev-high/10 text-sev-high",
    dot: "bg-sev-high",
  },
  critical: {
    label: "Critical",
    tone: "border-sev-critical/30 bg-sev-critical/10 text-sev-critical",
    dot: "bg-sev-critical",
  },
};

export function ThreatPill({ threat }: { threat: LiveThreat }): React.ReactElement {
  const look = LOOK[threat.level];
  return (
    <span className={`badge ${look.tone}`} title={threat.reason}>
      <span className={`h-1.5 w-1.5 rounded-full ${look.dot}`} aria-hidden="true" />
      {look.label}
    </span>
  );
}
