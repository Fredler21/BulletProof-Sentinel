import type { SecurityEventType, ThreatSeverity } from "@/lib/types";

export function flagFromCountryCode(cc: string | null | undefined): string {
  if (!cc || cc.length !== 2) return "";
  const code = cc.toUpperCase();
  const a = code.charCodeAt(0);
  const b = code.charCodeAt(1);
  if (a < 65 || a > 90 || b < 65 || b > 90) return "";
  return String.fromCodePoint(0x1f1e6 + a - 65, 0x1f1e6 + b - 65);
}

const TYPE_LABEL: Record<SecurityEventType, string> = {
  "auth.login.success": "Sign in",
  "auth.login.failure": "Sign in failed",
  "auth.signup": "Sign up",
  "honeypot.trigger": "Decoy hit",
  "honeypot.credentials": "Credential attempt",
  "honeypot.upload": "Webshell upload",
  "scan.suspicious": "Suspicious scan",
  "tripwire.triggered": "Tripwire",
  "flood.detected": "Request flood",
  "detection.flagged": "Attacker flagged",
  system: "System",
};

export function typeLabel(type: SecurityEventType | string): string {
  return TYPE_LABEL[type as SecurityEventType] ?? String(type);
}

export const SEV_TEXT: Record<ThreatSeverity, string> = {
  critical: "text-sev-critical",
  high: "text-sev-high",
  medium: "text-sev-medium",
  low: "text-sev-low",
};

export const SEV_BG: Record<ThreatSeverity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
};

/** RGB triplet of the severity colour, for CSS variables. */
export const SEV_RGB_VAR: Record<ThreatSeverity, string> = {
  critical: "var(--sev-critical)",
  high: "var(--sev-high)",
  medium: "var(--sev-medium)",
  low: "var(--sev-low)",
};

export function clock(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function utcClock(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
}

export function ago(ts: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function compact(n: number): string {
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
