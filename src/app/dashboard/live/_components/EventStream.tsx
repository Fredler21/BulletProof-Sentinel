"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LiveFeedItem } from "@/lib/liveTypes";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import { Icon } from "@/app/dashboard/_components/Icon";
import { clock, flagFromCountryCode, SEV_RGB_VAR, typeLabel } from "./format";
import type { StreamStatus } from "./useLiveStream";

const FLASH_MS = 1500;

export function EventStream({
  items,
  freshIds,
  hiddenCount,
  status,
}: {
  items: LiveFeedItem[];
  freshIds: ReadonlySet<string>;
  hiddenCount: number;
  status: StreamStatus;
}): React.ReactElement {
  // Rows flash for a moment after they arrive, then settle.
  const [flashing, setFlashing] = useState<Set<string>>(new Set());
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      // The initial batch is not "new": it is history.
      first.current = false;
      return;
    }
    if (freshIds.size === 0) return;
    setFlashing((prev) => new Set([...prev, ...freshIds]));
    const t = setTimeout(() => {
      setFlashing((prev) => {
        const next = new Set(prev);
        for (const id of freshIds) next.delete(id);
        return next;
      });
    }, FLASH_MS);
    return () => clearTimeout(t);
  }, [freshIds]);

  return (
    <section className="live-card flex h-full min-h-[420px] flex-col" aria-label="Event stream">
      <header className="flex items-center justify-between border-b border-sentinel-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Stream</h2>
        <span className="text-[11px] text-sentinel-faint">
          {items.length.toLocaleString()} shown
          {hiddenCount > 0 ? `, ${hiddenCount.toLocaleString()} filtered out` : ""}
        </span>
      </header>
      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-14 text-center">
          <span className="sev-disc sev-disc-healthy">
            <Icon name="check" className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <p className="text-sm font-medium text-sentinel-fg">
            {status === "connecting" ? "Connecting to the stream" : "Quiet. The decoys are armed."}
          </p>
          <p className="max-w-xs text-xs text-sentinel-muted">
            New hits appear here within a few seconds of landing on a decoy.
          </p>
        </div>
      ) : (
        <ol className="min-h-0 max-h-[70vh] flex-1 divide-y divide-sentinel-border overflow-y-auto font-mono text-[12px] lg:max-h-none">
          {items.map((it) => {
            const isNew = flashing.has(it.id);
            const flag = flagFromCountryCode(it.geo?.countryCode);
            return (
              <li
                key={it.id}
                className={`grid grid-cols-[62px_minmax(0,1fr)] items-center gap-x-3 px-3 py-2 sm:grid-cols-[62px_32px_128px_minmax(0,1fr)] sm:px-4 ${isNew ? "live-row-new" : ""}`}
                style={isNew ? ({ "--flash": SEV_RGB_VAR[it.severity] } as React.CSSProperties) : undefined}
              >
                <span className="text-[11px] tabular-nums text-sentinel-faint">{clock(it.createdAt)}</span>
                <span className="hidden sm:block">
                  <span className={`sev-disc sev-disc-${it.severity} !h-6 !w-6`} aria-label={`${it.severity} severity`}>
                    <Icon name={it.severity === "low" ? "info" : "warning"} className="h-3 w-3" strokeWidth={2.2} />
                  </span>
                </span>
                <span className="hidden truncate font-sans text-[12px] text-sentinel-body sm:block">
                  {typeLabel(it.type)}
                </span>
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-sev-${it.severity} sm:hidden`} />
                    {it.ip ? (
                      <Link
                        prefetch={false}
                        href={`/dashboard/investigate?ip=${encodeURIComponent(it.ip)}`}
                        className="shrink-0 text-sentinel-accent hover:underline"
                      >
                        {it.ip}
                      </Link>
                    ) : (
                      <span className="shrink-0 text-sentinel-faint">no address</span>
                    )}
                    <FlagChips flags={it.flags} />
                    {flag && (
                      <span className="shrink-0 text-[13px]" title={it.geo?.country ?? undefined}>
                        {flag}
                      </span>
                    )}
                    <span className="truncate text-sentinel-body" title={it.message}>
                      {it.route ?? it.message}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate font-sans text-[11px] text-sentinel-faint sm:hidden">
                    {typeLabel(it.type)}
                    {it.geo?.city ? `, ${it.geo.city}` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
