"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BlockIpButton } from "@/app/dashboard/alerts/_components/BlockIpButton";
import type { StormStatus } from "@/lib/liveTypes";

export function TrafficStormBanner({
  storm,
  canRespond,
}: {
  storm: StormStatus;
  canRespond: boolean;
}): React.ReactElement | null {
  const [dismissed, setDismissed] = useState<boolean>(false);
  const wasActive = useRef<boolean>(storm.active);
  const ipKey = storm.ips.map((f) => f.ip).join(",");

  // A new set of addresses, or a storm that starts again, shows the banner again.
  useEffect(() => {
    setDismissed(false);
  }, [ipKey]);
  useEffect(() => {
    if (storm.active && !wasActive.current) setDismissed(false);
    wasActive.current = storm.active;
  }, [storm.active]);

  if (!storm.active || dismissed) return null;

  // The minute count is recorded events, not requests: a flood on a plain
  // page records one event per report, so the flood peak leads when a flood
  // flag drives the banner.
  const peak = storm.ips.reduce((max, f) => Math.max(max, f.peakPerMinute), 0);
  const floodLine =
    storm.ips.length > 0
      ? (storm.ips.length === 1 ? "One address is" : `${storm.ips.length} addresses are`) +
        ` flooding the site, peaking at ${peak} requests per minute`
      : null;
  const recordedLine =
    `${storm.perMinute} ${storm.perMinute === 1 ? "event" : "events"} recorded in the last minute` +
    ` against an hourly average of ${storm.hourAverage}`;

  return (
    <div className="rounded-xl border border-sev-critical/40 bg-sev-critical/10 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Only the stable heading is announced; the numbers below change on every poll. */}
          <h2 role="alert" className="font-display text-sm font-semibold text-sentinel-fg">
            Traffic storm
          </h2>
          {floodLine && <p className="mt-0.5 text-xs text-sentinel-fg">{floodLine}</p>}
          <p className="mt-0.5 text-xs text-sentinel-muted">{recordedLine}</p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="shrink-0 rounded-md border border-sentinel-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-sentinel-muted hover:text-sentinel-fg"
        >
          Dismiss
        </button>
      </div>
      {storm.ips.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {storm.ips.map((f) => (
            <li key={f.ip} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <Link
                prefetch={false}
                href={"/dashboard/investigate?ip=" + encodeURIComponent(f.ip)}
                className="font-mono text-sentinel-fg underline-offset-2 hover:underline"
              >
                {f.ip}
              </Link>
              <span className="min-w-0 truncate font-mono text-sentinel-muted">{f.path ?? "/"}</span>
              <span className="text-sentinel-muted">peak {f.peakPerMinute} per minute</span>
              {canRespond && <BlockIpButton ip={f.ip} reason="Traffic storm" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
