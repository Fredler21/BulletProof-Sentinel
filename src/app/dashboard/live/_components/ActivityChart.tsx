"use client";

import { useState } from "react";

const W = 600;
const H = 120;
const PAD = 2;

/**
 * Sixty one minute bars for the last hour. Each bar is a real count from the
 * stats endpoint; heights ease to their new value on every refresh.
 */
export function ActivityChart({
  perMinute,
  serverTime,
}: {
  perMinute: number[] | null;
  serverTime: number | null;
}): React.ReactElement {
  const [hover, setHover] = useState<number | null>(null);
  const data = perMinute ?? new Array<number>(60).fill(0);
  const max = Math.max(1, ...data);
  const total = data.reduce((a, b) => a + b, 0);
  const slot = W / data.length;
  const barW = slot - PAD;

  // Labels wait for the server's clock so the first render matches on both sides.
  function minuteLabel(i: number): string {
    if (serverTime === null) return "";
    const ts = serverTime - (data.length - 1 - i) * 60_000;
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  return (
    <section className="live-card p-4" aria-label="Activity in the last hour">
      <header className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Last hour</h2>
        <span className="text-[11px] text-sentinel-faint">
          {hover === null ? `${total.toLocaleString()} events` : `${minuteLabel(hover)}, ${data[hover]} ${data[hover] === 1 ? "event" : "events"}`}
        </span>
      </header>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-28 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${total} events in the last hour`}
        onMouseLeave={() => setHover(null)}
      >
        <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} stroke="rgb(var(--s-border))" strokeWidth="1" />
        {data.map((v, i) => {
          const h = v === 0 ? 2 : Math.max(3, (v / max) * (H - 8));
          const x = i * slot;
          const active = hover === i;
          return (
            <g key={i}>
              <rect
                x={x}
                y={0}
                width={slot}
                height={H}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
              />
              <rect
                x={x + PAD / 2}
                y={H - h}
                width={barW}
                height={h}
                rx={1.5}
                fill={v === 0 ? "rgb(var(--s-border))" : active ? "rgb(var(--s-accent-hover))" : "rgb(var(--s-accent))"}
                opacity={v === 0 ? 1 : 0.55 + 0.45 * (v / max)}
                style={{ transition: "height 400ms ease, y 400ms ease, fill 150ms ease" }}
              />
            </g>
          );
        })}
      </svg>
      <div className="mt-1.5 flex justify-between text-[10px] text-sentinel-faint">
        <span>{minuteLabel(0)}</span>
        <span>{minuteLabel(data.length - 1)}</span>
      </div>
    </section>
  );
}
