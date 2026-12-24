"use client";

import { useEffect, useMemo, useState } from "react";
import { geoEqualEarth, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import type { FeatureCollection, Feature, Geometry } from "geojson";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { LiveFeedItem } from "@/lib/liveTypes";
import { prefersReducedMotion } from "./format";

const WIDTH = 1000;
const HEIGHT = 480;
const HOME = { lat: 38, lon: -97, label: "Sentinel" };
const MAX_POINTS = 80;

const SEV_COLOR: Record<string, string> = {
  low: "rgb(var(--sev-low))",
  medium: "rgb(var(--sev-medium))",
  high: "rgb(var(--sev-high))",
  critical: "rgb(var(--sev-critical))",
};

interface AttackPoint {
  id: string;
  ip: string | null;
  severity: string;
  city: string | null;
  country: string | null;
  org: string | null;
  x: number;
  y: number;
  idx: number;
}

function curvePath(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return `M ${x1} ${y1}`;
  const nx = -dy / dist;
  const ny = dx / dist;
  const lift = Math.min(140, dist * 0.28);
  return `M ${x1} ${y1} Q ${mx + nx * lift} ${my + ny * lift} ${x2} ${y2}`;
}

/** Real country outlines from the world atlas, one dot per located source. */
export function WorldMap({ items }: { items: LiveFeedItem[] }): React.ReactElement {
  const [countries, setCountries] = useState<Feature<Geometry>[]>([]);
  const [hover, setHover] = useState<AttackPoint | null>(null);
  const [animate, setAnimate] = useState(true);

  useEffect(() => {
    setAnimate(!prefersReducedMotion());
    let alive = true;
    (async () => {
      try {
        const mod = (await import("world-atlas/countries-110m.json")) as unknown as {
          default: Topology<{ countries: GeometryCollection }>;
        };
        const fc = feature(mod.default, mod.default.objects.countries) as unknown as FeatureCollection<Geometry>;
        if (alive) setCountries(fc.features);
      } catch {
        /* the map renders without land if the atlas cannot load */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const projection = useMemo(() => geoEqualEarth().scale(178).translate([WIDTH / 2, HEIGHT / 2 + 10]), []);
  const pathGen = useMemo(() => geoPath(projection), [projection]);
  const home = useMemo(() => {
    const p = projection([HOME.lon, HOME.lat]);
    return p ? { x: p[0], y: p[1] } : { x: WIDTH / 2, y: HEIGHT / 2 };
  }, [projection]);

  const points = useMemo<AttackPoint[]>(() => {
    const out: AttackPoint[] = [];
    const seenIp = new Set<string>();
    let i = 0;
    for (const it of items) {
      if (!it.coords) continue;
      // One dot per address keeps a noisy scanner from painting over the map.
      const key = it.ip ?? it.id;
      if (seenIp.has(key)) continue;
      seenIp.add(key);
      const xy = projection([it.coords.lon, it.coords.lat]);
      if (!xy) continue;
      out.push({
        id: it.id,
        ip: it.ip,
        severity: it.severity,
        city: it.geo?.city ?? null,
        country: it.geo?.country ?? null,
        org: it.geo?.org ?? null,
        x: xy[0],
        y: xy[1],
        idx: i++,
      });
      if (out.length >= MAX_POINTS) break;
    }
    return out;
  }, [items, projection]);

  return (
    <section className="live-card relative overflow-hidden" aria-label="Where the traffic comes from">
      <header className="flex items-baseline justify-between border-b border-sentinel-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold text-sentinel-fg">Where it comes from</h2>
        <span className="text-[11px] text-sentinel-faint">
          {points.length} located {points.length === 1 ? "address" : "addresses"} in the stream
        </span>
      </header>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-[260px] w-full sm:h-[340px] lg:h-[400px]" preserveAspectRatio="xMidYMid meet" role="img" aria-label="World map of recent sources">
        <g>
          {countries.map((c, i) => {
            const d = pathGen(c as GeoPermissibleObjects);
            if (!d) return null;
            return (
              <path
                key={i}
                d={d}
                fill="rgb(var(--s-accent) / 0.08)"
                stroke="rgb(var(--s-accent) / 0.45)"
                strokeWidth={0.5}
                strokeLinejoin="round"
              />
            );
          })}
        </g>

        {points.map((p) => {
          const color = SEV_COLOR[p.severity] ?? SEV_COLOR.low;
          const path = curvePath(p.x, p.y, home.x, home.y);
          return (
            <g key={p.id}>
              <path d={path} stroke="rgb(var(--s-accent) / 0.35)" strokeWidth={0.8} fill="none" />
              {animate && (
                <circle r={1.6} fill="rgb(var(--s-accent))">
                  <animateMotion path={path} dur={`${2.4 + (p.idx % 5) * 0.4}s`} repeatCount="indefinite" />
                </circle>
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={3.2}
                fill={color}
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover(null)}
                style={{ cursor: "pointer" }}
              />
              {animate && (
                <circle cx={p.x} cy={p.y} r={5} fill={color} opacity={0.2}>
                  <animate attributeName="r" from="3" to="13" dur="2.2s" begin={`${(p.idx % 8) * 0.25}s`} repeatCount="indefinite" />
                  <animate attributeName="opacity" from="0.4" to="0" dur="2.2s" begin={`${(p.idx % 8) * 0.25}s`} repeatCount="indefinite" />
                </circle>
              )}
            </g>
          );
        })}

        <g>
          <circle cx={home.x} cy={home.y} r={4.5} fill="rgb(var(--s-accent))" />
          {animate && (
            <circle cx={home.x} cy={home.y} r={9} fill="none" stroke="rgb(var(--s-accent))" strokeWidth={0.8} opacity={0.5}>
              <animate attributeName="r" from="6" to="24" dur="2s" repeatCount="indefinite" />
              <animate attributeName="opacity" from="0.6" to="0" dur="2s" repeatCount="indefinite" />
            </circle>
          )}
          <text x={home.x + 9} y={home.y - 6} fontFamily="Inter, system-ui, sans-serif" fontSize="11" fill="rgb(var(--s-fg))">
            {HOME.label}
          </text>
        </g>
      </svg>

      {hover && (
        <div
          className="pointer-events-none absolute z-10 max-w-[240px] rounded-md border border-sentinel-border bg-sentinel-panel px-3 py-2 text-[11px] text-sentinel-fg shadow-raised"
          style={{
            left: `${(hover.x / WIDTH) * 100}%`,
            top: `calc(${(hover.y / HEIGHT) * 100}% + 44px)`,
            transform: "translate(-50%, 0)",
          }}
        >
          <div className="font-mono text-sentinel-accent">{hover.ip ?? "no address"}</div>
          <div className="text-sentinel-body">{[hover.city, hover.country].filter(Boolean).join(", ") || "unknown location"}</div>
          {hover.org && <div className="truncate text-sentinel-muted">{hover.org}</div>}
          <div className="mt-1 capitalize" style={{ color: SEV_COLOR[hover.severity] }}>
            {hover.severity} severity
          </div>
        </div>
      )}

      <div className="absolute bottom-2 left-3 flex gap-3 text-[10px] text-sentinel-faint">
        {(["low", "medium", "high", "critical"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1 capitalize">
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: SEV_COLOR[s] }} />
            {s}
          </span>
        ))}
      </div>
    </section>
  );
}
