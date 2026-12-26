"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LiveFeedItem } from "@/lib/liveTypes";
import { Icon } from "@/app/dashboard/_components/Icon";
import { typeLabel } from "./format";

interface Toast {
  id: string;
  severity: "high" | "critical";
  title: string;
  body: string;
  ip: string | null;
}

const SHOW_MS = 6_000;
const MAX = 3;

/** High and critical events pop in at the bottom right and leave on their own. */
export function Toasts({ items }: { items: LiveFeedItem[] }): React.ReactElement | null {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (seen.current === null) {
      // History never toasts; only what arrives after the first load.
      seen.current = new Set(items.map((i) => i.id));
      return;
    }
    const fresh: Toast[] = [];
    for (const it of items) {
      if (seen.current.has(it.id)) continue;
      seen.current.add(it.id);
      if (it.severity !== "high" && it.severity !== "critical") continue;
      fresh.push({
        id: it.id,
        severity: it.severity,
        title: typeLabel(it.type),
        body: [it.ip, it.geo?.country].filter(Boolean).join(", ") || it.message,
        ip: it.ip,
      });
    }
    if (fresh.length === 0) return;
    setToasts((prev) => [...prev, ...fresh].slice(-MAX));
    const timers = fresh.map((t) =>
      setTimeout(() => setToasts((prev) => prev.filter((p) => p.id !== t.id)), SHOW_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, [items]);

  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-[min(92vw,340px)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="live-toast pointer-events-auto flex items-start gap-3 rounded-lg border border-sentinel-border bg-sentinel-panel p-3 shadow-raised"
        >
          <span className={`sev-disc sev-disc-${t.severity}`}>
            <Icon name="warning" className="h-4 w-4" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-sentinel-fg">{t.title}</p>
            <p className="truncate font-mono text-[11px] text-sentinel-muted">{t.body}</p>
            {t.ip && (
              <Link prefetch={false} href={`/dashboard/investigate?ip=${encodeURIComponent(t.ip)}`} className="mt-1 inline-block text-[11px] text-sentinel-accent hover:underline">
                Investigate
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((p) => p.id !== t.id))}
            className="btn-ghost -mr-1 -mt-1 p-1"
            aria-label="Dismiss"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
