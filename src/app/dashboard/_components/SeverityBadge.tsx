import type { ThreatSeverity } from "@/lib/types";

const CHIP: Record<ThreatSeverity, string> = {
  critical: "badge-critical",
  high: "badge-high",
  medium: "badge-medium",
  low: "badge-low",
};

const DOT: Record<ThreatSeverity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
};

export function SeverityBadge({
  severity,
  pulse = false,
}: {
  severity: ThreatSeverity;
  pulse?: boolean;
}): React.ReactElement {
  return (
    <span className={`badge capitalize ${CHIP[severity]}`}>
      <span
        className={`h-1.5 w-1.5 rounded-full ${DOT[severity]} ${
          pulse && severity === "critical" ? "animate-pulse" : ""
        }`}
        aria-hidden
      />
      {severity}
    </span>
  );
}
