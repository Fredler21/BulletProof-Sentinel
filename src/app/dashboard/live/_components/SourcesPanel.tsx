"use client";

import Link from "next/link";
import { useState } from "react";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import type { LiveSource } from "@/lib/liveTypes";
import { flagFromCountryCode, SEV_BG } from "./format";

type BlockState = "idle" | "confirm" | "working" | "done" | "failed";

function BlockButton({ ip }: { ip: string }): React.ReactElement {
  const [state, setState] = useState<BlockState>("idle");
  const [detail, setDetail] = useState<string>("");

  async function block(): Promise<void> {
    setState("working");
    try {
      const r = await fetch("/api/blocklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ip, reason: "Blocked from the live console", ttlHours: 24 }),
      });
      if (r.ok) {
        setState("done");
      } else {
        const body = (await r.json().catch(() => ({}))) as { error?: string; message?: string };
        setDetail(body.message ?? (r.status === 403 ? "Your role cannot block addresses." : `The blocklist answered ${r.status}.`));
        setState("failed");
      }
    } catch {
      setDetail("Network error. Try again.");
      setState("failed");
    }
  }

  if (state === "done") {
    return <span className="badge badge-healthy shrink-0">Blocked 24h</span>;
  }
  if (state === "confirm") {
    return (
      <span className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => void block()} className="btn-danger px-2 py-0.5 text-[11px]">
          Block 24h
        </button>
        <button type="button" onClick={() => setState("idle")} className="btn-ghost px-2 py-0.5 text-[11px]">
          Keep
        </button>
      </span>
    );
  }
  if (state === "working") {
    return <span className="shrink-0 text-[11px] text-sentinel-faint">Blocking</span>;
  }
  return (
    <span className="flex shrink-0 flex-col items-end gap-0.5">
      <button type="button" onClick={() => setState("confirm")} className="btn-ghost px-2 py-0.5 text-[11px]">
        Block
      </button>
      {state === "failed" && <span className="text-[10px] text-sev-critical">{detail}</span>}
    </span>
  );
}

export function SourcesPanel({ sources }: { sources: LiveSource[] }): React.ReactElement {
  const max = Math.max(1, ...sources.map((s) => s.count));
  return (
    <section className="live-card" aria-label="Top sources in the last hour">
      <header className="flex items-baseline justify-between border-b border-sentinel-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Top sources</h2>
        <span className="text-[11px] text-sentinel-faint">last hour</span>
      </header>
      {sources.length === 0 ? (
        <p className="px-4 py-5 text-[12px] text-sentinel-muted">No source addresses in the last hour.</p>
      ) : (
        <ul className="divide-y divide-sentinel-border">
          {sources.map((s) => {
            const flag = flagFromCountryCode(s.countryCode);
            return (
              <li key={s.ip} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${SEV_BG[s.worst]}`} aria-label={`worst severity ${s.worst}`} />
                    <Link
                      prefetch={false}
                      href={`/dashboard/investigate?ip=${encodeURIComponent(s.ip)}`}
                      className="truncate font-mono text-[12px] text-sentinel-fg hover:text-sentinel-accent"
                    >
                      {s.ip}
                    </Link>
                    {flag && <span className="text-[13px]">{flag}</span>}
                    <span className="ml-auto shrink-0 font-mono text-[11px] tabular-nums text-sentinel-muted">
                      {s.count}
                    </span>
                  </div>
                  {s.flags.length > 0 && (
                    <div className="mt-1.5">
                      <FlagChips flags={s.flags} />
                    </div>
                  )}
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-sentinel-border">
                    <div
                      className="h-full rounded-full bg-sentinel-accent"
                      style={{ width: `${Math.max(6, (s.count / max) * 100)}%`, transition: "width 400ms ease" }}
                    />
                  </div>
                </div>
                <BlockButton ip={s.ip} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
