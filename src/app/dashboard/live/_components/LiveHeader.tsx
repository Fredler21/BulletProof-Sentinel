"use client";

import { useEffect, useState } from "react";
import type { LiveThreat } from "@/lib/liveTypes";
import type { HoneypotProject, ThreatSeverity } from "@/lib/types";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ago, utcClock } from "./format";
import type { StreamStatus } from "./useLiveStream";

const SEVERITIES: ThreatSeverity[] = ["critical", "high", "medium", "low"];

const SEV_CHIP: Record<ThreatSeverity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
};

const THREAT_STYLE: Record<LiveThreat["level"], { dot: string; text: string; label: string }> = {
  calm: { dot: "bg-sev-healthy", text: "text-sev-healthy", label: "Calm" },
  elevated: { dot: "bg-sev-high", text: "text-sev-high", label: "Elevated" },
  critical: { dot: "bg-sev-critical", text: "text-sev-critical", label: "Critical" },
};

export function LiveHeader({
  status,
  lastUpdate,
  paused,
  onTogglePause,
  severities,
  onSeveritiesChange,
  projectId,
  onProjectChange,
  threat,
}: {
  status: StreamStatus;
  lastUpdate: number | null;
  paused: boolean;
  onTogglePause: () => void;
  severities: Set<ThreatSeverity>;
  onSeveritiesChange: (next: Set<ThreatSeverity>) => void;
  projectId: string;
  onProjectChange: (id: string) => void;
  threat: LiveThreat | null;
}): React.ReactElement {
  // The clock starts after mount so the server and client never disagree
  // about the second they rendered.
  const [now, setNow] = useState<number | null>(null);
  const [projects, setProjects] = useState<Pick<HoneypotProject, "id" | "name">[]>([]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/v1/projects", { cache: "no-store" });
        if (!r.ok) return;
        const d = (await r.json()) as { projects?: HoneypotProject[] };
        if (alive) setProjects((d.projects ?? []).map((p) => ({ id: p.id, name: p.name })));
      } catch {
        /* the filter simply stays empty */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const statusText =
    status === "paused"
      ? "Paused"
      : status === "reconnecting"
        ? "Reconnecting"
        : status === "connecting"
          ? "Connecting"
          : lastUpdate && now !== null
            ? `Live, updated ${ago(lastUpdate, now)}`
            : "Live";

  const dotClass =
    status === "live"
      ? "bg-sev-healthy"
      : status === "reconnecting"
        ? "bg-sev-high"
        : status === "paused"
          ? "bg-sentinel-faint"
          : "bg-sentinel-accent";

  function toggleSeverity(sev: ThreatSeverity): void {
    const next = new Set(severities);
    if (next.has(sev)) {
      if (next.size === 1) return; // keep at least one
      next.delete(sev);
    } else {
      next.add(sev);
    }
    onSeveritiesChange(next);
  }

  const t = threat ? THREAT_STYLE[threat.level] : null;

  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
            {status === "live" && (
              <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-sev-healthy/60" />
            )}
            <span className={`relative inline-flex h-3 w-3 rounded-full ${dotClass}`} />
          </span>
          <div className="min-w-0">
            <h1 className="text-headline-md text-sentinel-fg">Live console</h1>
            <p className="truncate text-[12px] text-sentinel-muted" aria-live="polite">
              {statusText}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden min-w-[88px] font-mono text-[12px] tabular-nums text-sentinel-muted sm:inline">
            {now !== null ? utcClock(now) : ""}
          </span>
          <button
            type="button"
            onClick={onTogglePause}
            className="btn-secondary text-xs"
            aria-pressed={paused}
          >
            <Icon name={paused ? "live" : "clock"} className="h-3.5 w-3.5" />
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {t && threat && (
          <span
            className="inline-flex max-w-full items-center gap-2 rounded-md border border-sentinel-border bg-sentinel-panel px-2.5 py-1 text-[12px]"
            title={threat.reason}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${t.dot}`} />
            <span className={`font-medium ${t.text}`}>{t.label}</span>
            <span className="hidden truncate text-sentinel-muted md:inline">{threat.reason}</span>
          </span>
        )}
        <div className="flex items-center gap-1" role="group" aria-label="Severity filter">
          {SEVERITIES.map((sev) => {
            const on = severities.has(sev);
            return (
              <button
                key={sev}
                type="button"
                onClick={() => toggleSeverity(sev)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] capitalize transition-colors ${
                  on
                    ? "border-sentinel-borderStrong bg-sentinel-panel text-sentinel-fg"
                    : "border-transparent text-sentinel-faint hover:text-sentinel-body"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${SEV_CHIP[sev]} ${on ? "" : "opacity-40"}`} />
                {sev}
              </button>
            );
          })}
        </div>
        {projects.length > 0 && (
          <label className="ml-auto flex items-center gap-2 text-[11px] text-sentinel-muted">
            <span className="hidden sm:inline">Project</span>
            <select
              value={projectId}
              onChange={(e) => onProjectChange(e.target.value)}
              className="input h-8 w-auto py-0 text-[12px]"
              aria-label="Filter by project"
            >
              <option value="">All sources</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </header>
  );
}
