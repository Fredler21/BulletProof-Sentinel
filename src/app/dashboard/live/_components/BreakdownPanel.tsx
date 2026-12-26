"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LiveCountry, LiveDecoy } from "@/lib/liveTypes";
import { ago, flagFromCountryCode } from "./format";

export function BreakdownPanel({
  countries,
  decoys,
  capped24h,
  eventsLast24h,
}: {
  countries: LiveCountry[];
  decoys: LiveDecoy[];
  capped24h: boolean;
  eventsLast24h: number;
}): React.ReactElement {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const maxCountry = Math.max(1, ...countries.map((c) => c.count));
  const dayLabel = capped24h ? "2,000+" : eventsLast24h.toLocaleString();

  return (
    <section className="live-card" aria-label="Where it comes from and what gets hit">
      <header className="flex items-baseline justify-between border-b border-sentinel-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Countries</h2>
        <span className="text-[11px] text-sentinel-faint">{dayLabel} events in 24h</span>
      </header>
      {countries.length === 0 ? (
        <p className="px-4 py-4 text-[12px] text-sentinel-muted">No located sources in the last day.</p>
      ) : (
        <ul className="px-4 py-2">
          {countries.map((c) => (
            <li key={c.countryCode} className="flex items-center gap-2 py-1.5">
              <span className="w-5 text-[14px]">{flagFromCountryCode(c.countryCode)}</span>
              <span className="w-24 truncate text-[12px] text-sentinel-body">{c.country ?? c.countryCode}</span>
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-sentinel-border">
                <span
                  className="block h-full rounded-full bg-sev-low"
                  style={{ width: `${(c.count / maxCountry) * 100}%`, transition: "width 400ms ease" }}
                />
              </span>
              <span className="w-8 text-right font-mono text-[11px] tabular-nums text-sentinel-muted">{c.count}</span>
            </li>
          ))}
        </ul>
      )}

      <header className="flex items-baseline justify-between border-y border-sentinel-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Decoys</h2>
        <Link href="/dashboard/honeypots" className="text-[11px] text-sentinel-accent hover:underline">
          Manage
        </Link>
      </header>
      {decoys.length === 0 ? (
        <p className="px-4 py-4 text-[12px] text-sentinel-muted">No decoys registered.</p>
      ) : (
        <ul className="divide-y divide-sentinel-border">
          {decoys.map((d) => {
            const hot = d.lastHitAt !== null && now - d.lastHitAt < 24 * 60 * 60_000;
            return (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${hot ? "bg-sev-critical" : "bg-sev-healthy"}`} />
                <span className="min-w-0 flex-1">
                  <Link prefetch={false} href={`/dashboard/honeypots/${d.id}`} className="block truncate text-[12px] text-sentinel-fg hover:text-sentinel-accent">
                    {d.name}
                  </Link>
                  <span className="block truncate font-mono text-[10px] text-sentinel-faint">{d.path}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-[11px] tabular-nums text-sentinel-muted">{d.hits.toLocaleString()} hits</span>
                  <span className="block text-[10px] text-sentinel-faint">{d.lastHitAt ? ago(d.lastHitAt, now) : "never"}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
