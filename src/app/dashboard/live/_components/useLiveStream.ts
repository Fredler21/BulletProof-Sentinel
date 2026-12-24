"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveFeedItem, LiveFeedResponse, LiveStatsPayload } from "@/lib/liveTypes";

export type StreamStatus = "connecting" | "live" | "paused" | "reconnecting";

const FEED_EVERY = 3_000;
const STATS_EVERY = 10_000;
const MAX_ROWS = 250;
const INITIAL_LIMIT = 120;

export interface LiveStream {
  items: LiveFeedItem[];
  stats: LiveStatsPayload | null;
  status: StreamStatus;
  /** Wall clock time of the last successful fetch, or null before the first. */
  lastUpdate: number | null;
  paused: boolean;
  setPaused: (next: boolean) => void;
  /** Ids of rows that arrived in the latest poll; cleared on the next one. */
  freshIds: ReadonlySet<string>;
}

function mergeNewest(prev: LiveFeedItem[], incoming: LiveFeedItem[]): LiveFeedItem[] {
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((i) => i.id));
  const fresh = incoming.filter((i) => !seen.has(i.id));
  if (fresh.length === 0) return prev;
  return [...fresh, ...prev]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_ROWS);
}

/**
 * Polls the live feed with a `since` cursor every three seconds and the
 * stats every ten while the tab is visible. Both pause when the tab is hidden
 * or the operator pauses the stream, and both refresh at once on resume.
 */
export function useLiveStream(): LiveStream {
  const [items, setItems] = useState<LiveFeedItem[]>([]);
  const [stats, setStats] = useState<LiveStatsPayload | null>(null);
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);
  const [paused, setPausedState] = useState(false);
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());

  const cursor = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const feedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  const pullFeed = useCallback(async (): Promise<void> => {
    try {
      const url =
        cursor.current === null
          ? `/api/live/feed?limit=${INITIAL_LIMIT}`
          : `/api/live/feed?since=${cursor.current}`;
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as LiveFeedResponse;
      if (!alive.current) return;
      const incoming = d.items ?? [];
      if (incoming.length > 0) {
        const newest = Math.max(...incoming.map((i) => i.createdAt));
        cursor.current = Math.max(cursor.current ?? 0, newest);
      }
      setItems((prev) => {
        const next = mergeNewest(prev, incoming);
        const known = new Set(prev.map((i) => i.id));
        setFreshIds(new Set(next.filter((i) => !known.has(i.id)).map((i) => i.id)));
        return next;
      });
      setLastUpdate(Date.now());
      setStatus(pausedRef.current ? "paused" : "live");
    } catch {
      if (alive.current && !pausedRef.current) setStatus("reconnecting");
    }
  }, []);

  const pullStats = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch("/api/live/stats", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as LiveStatsPayload;
      if (alive.current) setStats(d);
    } catch {
      /* the feed loop reports connectivity */
    }
  }, []);

  const schedule = useCallback((): void => {
    if (feedTimer.current) clearTimeout(feedTimer.current);
    if (statsTimer.current) clearTimeout(statsTimer.current);
    const hidden = typeof document !== "undefined" && document.hidden;
    if (pausedRef.current || hidden) return;
    const feedLoop = async (): Promise<void> => {
      await pullFeed();
      if (!alive.current || pausedRef.current || document.hidden) return;
      feedTimer.current = setTimeout(feedLoop, FEED_EVERY);
    };
    const statsLoop = async (): Promise<void> => {
      await pullStats();
      if (!alive.current || pausedRef.current || document.hidden) return;
      statsTimer.current = setTimeout(statsLoop, STATS_EVERY);
    };
    void feedLoop();
    void statsLoop();
  }, [pullFeed, pullStats]);

  const setPaused = useCallback(
    (next: boolean): void => {
      pausedRef.current = next;
      setPausedState(next);
      if (next) {
        if (feedTimer.current) clearTimeout(feedTimer.current);
        if (statsTimer.current) clearTimeout(statsTimer.current);
        setStatus("paused");
      } else {
        setStatus("connecting");
        schedule();
      }
    },
    [schedule],
  );

  useEffect(() => {
    alive.current = true;
    schedule();
    const onVisibility = (): void => {
      if (document.hidden) {
        if (feedTimer.current) clearTimeout(feedTimer.current);
        if (statsTimer.current) clearTimeout(statsTimer.current);
      } else if (!pausedRef.current) {
        setStatus("connecting");
        schedule();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      if (feedTimer.current) clearTimeout(feedTimer.current);
      if (statsTimer.current) clearTimeout(statsTimer.current);
    };
  }, [schedule]);

  return { items, stats, status, lastUpdate, paused, setPaused, freshIds };
}
