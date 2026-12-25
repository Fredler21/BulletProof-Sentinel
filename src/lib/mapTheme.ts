import type { MapSource } from "@/lib/liveTypes";
import type { AttackerFlag, ThreatSeverity } from "@/lib/types";

/**
 * Colours, sizes and popup text for the attack map. Pure: no DOM and no
 * maplibre, so the server, the client and the unit tests share it.
 */

export type Shift = "night" | "day";

const SEVERITY: Record<Shift, Record<ThreatSeverity, string>> = {
  night: { critical: "#ff5c7a", high: "#ff8f4d", medium: "#f2c14e", low: "#4fb3ff" },
  day: { critical: "#dc2626", high: "#ea580c", medium: "#ca8a04", low: "#0284c7" },
};

export function severityColour(shift: Shift, severity: ThreatSeverity): string {
  return SEVERITY[shift][severity];
}

/** Gold is only for the home node and its label. */
export const GOLD: Record<Shift, string> = { night: "#e3b341", day: "#b8860b" };

/** Square root scale so one loud address does not swallow the map. */
export function bubbleRadius(count: number): number {
  return Math.min(22, 4 + 3 * Math.sqrt(count));
}

export const HOME = { lat: 38, lon: -97, label: "Sentinel" };

// Task 9 moves these labels to src/lib/flags.ts and this becomes an import.
const FLAG_LABEL: Record<AttackerFlag, string> = {
  bruteForce: "BRUTE FORCE",
  flood: "FLOOD",
  scanner: "SCANNER",
  tor: "TOR EXIT",
  repeat: "REPEAT OFFENDER",
  cloud: "CLOUD",
};

/**
 * The hover popup, one string per line. City, org and IP come from a third
 * party lookup, so the map inserts these as text nodes, never as HTML.
 */
export function popupLines(s: MapSource): string[] {
  return [
    s.ip,
    [s.city, s.country].filter(Boolean).join(", "),
    s.org ?? "",
    s.flags.map((f) => FLAG_LABEL[f]).join(" · "),
  ].filter((line) => line !== "");
}
