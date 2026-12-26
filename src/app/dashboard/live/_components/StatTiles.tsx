"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveStatsPayload } from "@/lib/liveTypes";
import { prefersReducedMotion } from "./format";

/** Tweens from the previous value to the next one over about half a second. */
function AnimatedNumber({ value, suffix = "" }: { value: number; suffix?: string }): React.ReactElement {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const begin = from.current;
    const delta = value - begin;
    if (delta === 0) return;
    const step = (t: number): void => {
      const p = Math.min(1, (t - start) / 500);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(begin + delta * eased));
      if (p < 1) raf.current = requestAnimationFrame(step);
      else from.current = value;
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      from.current = value;
    };
  }, [value]);

  return (
    <span className="tabular-nums">
      {shown.toLocaleString()}
      {suffix}
    </span>
  );
}

function Sparkline({ points }: { points: number[] }): React.ReactElement {
  const w = 120;
  const h = 28;
  const max = Math.max(1, ...points);
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const d = points
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`)
    .join(" ");
  const area = `${d} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill="rgb(var(--s-accent) / 0.15)" />
      <path
        d={d}
        fill="none"
        stroke="rgb(var(--s-accent))"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ transition: "d 400ms ease" }}
      />
    </svg>
  );
}

function Tile({
  label,
  value,
  caption,
  tone = "default",
  spark,
  suffix,
}: {
  label: string;
  value: number;
  caption: string;
  tone?: "default" | "danger" | "warn" | "accent";
  spark?: number[];
  suffix?: string;
}): React.ReactElement {
  const color =
    tone === "danger"
      ? "text-sev-critical"
      : tone === "warn"
        ? "text-sev-high"
        : tone === "accent"
          ? "text-sentinel-accent"
          : "text-sentinel-fg";
  return (
    <div className="live-card flex min-w-0 flex-col p-3.5">
      <p className="text-[12px] font-medium text-sentinel-muted">{label}</p>
      <p className={`mt-1.5 font-mono text-[26px] font-medium leading-none ${color}`}>
        <AnimatedNumber value={value} suffix={suffix} />
      </p>
      {spark ? (
        <div className="mt-2">
          <Sparkline points={spark} />
        </div>
      ) : null}
      <p className="mt-2 truncate text-[11px] text-sentinel-faint">{caption}</p>
    </div>
  );
}

/**
 * The key numbers under the map below lg, where the map overlay is hidden; so
 * they include the overlay's brute force and flood counts.
 */
export function StatTiles({ stats }: { stats: LiveStatsPayload | null }): React.ReactElement {
  const s = stats;
  const perMinute = s?.perMinute ?? new Array<number>(60).fill(0);
  const sourcesSpark = perMinute; // same window, shown for rhythm
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile label="Events, last hour" value={s?.eventsLastHour ?? 0} caption="minute by minute" spark={perMinute} />
      <Tile label="Sources, last hour" value={s?.sourcesLastHour ?? 0} caption="distinct addresses" spark={sourcesSpark} tone="accent" />
      <Tile
        label="Credential attempts"
        value={s?.credentialAttempts24h ?? 0}
        caption="last 24 hours"
        tone={(s?.credentialAttempts24h ?? 0) > 0 ? "danger" : "default"}
      />
      <Tile
        label="Brute force flags"
        value={s?.bruteForceFlags24h ?? 0}
        caption="last 24 hours"
        tone={(s?.bruteForceFlags24h ?? 0) > 0 ? "danger" : "default"}
      />
      <Tile
        label="Flood alerts"
        value={s?.floodAlerts24h ?? 0}
        caption="last 24 hours"
        tone={(s?.floodAlerts24h ?? 0) > 0 ? "warn" : "default"}
      />
      <Tile label="Open alerts" value={s?.openAlerts ?? 0} caption="waiting for a decision" tone={(s?.openAlerts ?? 0) > 0 ? "warn" : "default"} />
      <Tile label="Blocked addresses" value={s?.blockedIps ?? 0} caption="manual and automatic" />
      <Tile label="Decoys armed" value={s?.decoysArmed ?? 0} caption="built in traps" />
    </div>
  );
}
