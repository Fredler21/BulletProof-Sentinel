"use client";

import { useMemo, useState } from "react";
import { AttackMap } from "@/app/dashboard/_components/AttackMap";
import type { LiveStatsPayload } from "@/lib/liveTypes";
import { HOUR_MS } from "@/lib/server/liveStats";
import type { ThreatSeverity } from "@/lib/types";
import { ActivityChart } from "./ActivityChart";
import { BreakdownPanel } from "./BreakdownPanel";
import { EventStream } from "./EventStream";
import { LiveHeader } from "./LiveHeader";
import { SourcesPanel } from "./SourcesPanel";
import { StatTiles } from "./StatTiles";
import { Toasts } from "./Toasts";
import { TrafficStormBanner } from "./TrafficStormBanner";
import { useLiveStream } from "./useLiveStream";

const ALL_SEVERITIES: ThreatSeverity[] = ["critical", "high", "medium", "low"];

export function LiveConsole({ canRespond }: { canRespond: boolean }): React.ReactElement {
  const stream = useLiveStream();
  const [severities, setSeverities] = useState<Set<ThreatSeverity>>(new Set(ALL_SEVERITIES));
  const [projectId, setProjectId] = useState<string>("");

  const filtered = useMemo(
    () =>
      stream.items.filter(
        (it) => severities.has(it.severity) && (projectId === "" || it.projectId === projectId),
      ),
    [stream.items, severities, projectId],
  );

  const hiddenCount = stream.items.length - filtered.length;

  const stats = stream.stats;
  const hourSources = useMemo(
    () => (stats ? stats.mapSources.filter((s) => s.lastSeen >= stats.serverTime - HOUR_MS) : []),
    [stats],
  );

  return (
    <div className="live-canvas relative rounded-2xl border border-sentinel-border p-3 sm:p-4 md:p-5">
      <div className="flex flex-col gap-4">
        {stats && <TrafficStormBanner storm={stats.storm} canRespond={canRespond} />}
        <div className="live-enter" style={{ animationDelay: "0ms" }}>
          <LiveHeader
            status={stream.status}
            lastUpdate={stream.lastUpdate}
            paused={stream.paused}
            onTogglePause={() => stream.setPaused(!stream.paused)}
            severities={severities}
            onSeveritiesChange={setSeverities}
            projectId={projectId}
            onProjectChange={setProjectId}
            threat={stream.stats?.threat ?? null}
          />
        </div>

        {/* No entrance animation here on purpose: Chrome left the map card as a
            stale blank layer when the map painted while the card was animating.
            No fallback: on phones the Countries panel below already covers it. */}
        <AttackMap
          sources={hourSources}
          height={300}
          legend={"Last hour · " + hourSources.length + (hourSources.length === 1 ? " source" : " sources")}
          overlay={<MapStats stats={stats} />}
        />

        {/* On wide screens these numbers live in the map overlay instead. */}
        <div className="live-enter lg:hidden" style={{ animationDelay: "60ms" }}>
          <StatTiles stats={stats} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="live-enter min-w-0 lg:col-span-2" style={{ animationDelay: "180ms" }}>
            <EventStream items={filtered} freshIds={stream.freshIds} hiddenCount={hiddenCount} status={stream.status} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="live-enter" style={{ animationDelay: "240ms" }}>
              <ActivityChart perMinute={stream.stats?.perMinute ?? null} serverTime={stream.stats?.serverTime ?? null} />
            </div>
            <div className="live-enter" style={{ animationDelay: "300ms" }}>
              <SourcesPanel sources={stream.stats?.topSources ?? []} />
            </div>
            <div className="live-enter" style={{ animationDelay: "360ms" }}>
              <BreakdownPanel
                countries={stream.stats?.topCountries ?? []}
                decoys={stream.stats?.topDecoys ?? []}
                capped24h={stream.stats?.capped24h ?? false}
                eventsLast24h={stream.stats?.eventsLast24h ?? 0}
              />
            </div>
          </div>
        </div>
      </div>
      <Toasts items={stream.items} />
    </div>
  );
}

/** The key numbers floating over the map, as in the Realtime overview. */
function MapStats({ stats }: { stats: LiveStatsPayload | null }): React.ReactElement {
  const rows: [string, number][] = [
    ["Honeypot hits", stats?.honeypotHits ?? 0],
    ["Attackers", stats?.sourcesLastHour ?? 0],
    ["Brute force", stats?.bruteForceFlags24h ?? 0],
    ["Flood alerts", stats?.floodAlerts24h ?? 0],
  ];
  return (
    <div className="w-[200px]">
      <p className="text-[11px] text-sentinel-onBand/70">Events</p>
      <p className="mt-1 font-mono text-[28px] leading-none tabular-nums">
        {(stats?.eventsLastHour ?? 0).toLocaleString()}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/10 pt-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] text-sentinel-onBand/70">{label}</dt>
            <dd className="mt-0.5 font-mono text-[15px] leading-none tabular-nums">{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
