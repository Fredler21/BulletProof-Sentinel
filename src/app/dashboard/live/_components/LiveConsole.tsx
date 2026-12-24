"use client";

import { useMemo, useState } from "react";
import type { ThreatSeverity } from "@/lib/types";
import { ActivityChart } from "./ActivityChart";
import { BreakdownPanel } from "./BreakdownPanel";
import { EventStream } from "./EventStream";
import { LiveHeader } from "./LiveHeader";
import { SourcesPanel } from "./SourcesPanel";
import { StatTiles } from "./StatTiles";
import { Toasts } from "./Toasts";
import { WorldMap } from "./WorldMap";
import { useLiveStream } from "./useLiveStream";

const ALL_SEVERITIES: ThreatSeverity[] = ["critical", "high", "medium", "low"];

export function LiveConsole(): React.ReactElement {
  const stream = useLiveStream();
  const [severities, setSeverities] = useState<Set<ThreatSeverity>>(new Set(ALL_SEVERITIES));
  const [projectId, setProjectId] = useState<string>("");
  const [showMap, setShowMap] = useState(false);

  const filtered = useMemo(
    () =>
      stream.items.filter(
        (it) => severities.has(it.severity) && (projectId === "" || it.projectId === projectId),
      ),
    [stream.items, severities, projectId],
  );

  const hiddenCount = stream.items.length - filtered.length;

  return (
    <div className="live-canvas relative rounded-2xl border border-sentinel-border p-3 sm:p-4 md:p-5">
      <div className="flex flex-col gap-4">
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

        <div className="live-enter" style={{ animationDelay: "60ms" }}>
          <StatTiles stats={stream.stats} />
        </div>

        <div className="live-enter lg:hidden" style={{ animationDelay: "120ms" }}>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="btn-secondary w-full text-xs"
            aria-expanded={showMap}
          >
            {showMap ? "Hide map" : "Show map"}
          </button>
        </div>
        {/* No entrance animation here on purpose: Chrome left the map card as a
            stale blank layer when the atlas landed while the card was animating. */}
        <div className={`${showMap ? "block" : "hidden"} lg:block`}>
          <WorldMap items={filtered} />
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
