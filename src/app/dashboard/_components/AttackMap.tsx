"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, Popup } from "maplibre-gl";
import type { MapSource } from "@/lib/liveTypes";
import { bubbleRadius, GOLD, HOME, popupLines, severityColour, type Shift } from "@/lib/mapTheme";
import { prefersReducedMotion } from "@/app/dashboard/live/_components/format";

const STYLE_URL: Record<Shift, string> = { night: "/map/night.json", day: "/map/day.json" };
/** The background colour of each style sheet, used for the bubble and home strokes. */
const CANVAS: Record<Shift, string> = { night: "#0b0b0d", day: "#f6f5f2" };
const PULSE_MS = 1800;
/** Phones narrower than this get the fallback and never download maplibre. */
const NARROW_PX = 480;

/**
 * The shift the map sits in. The Live console wraps itself in `.dark` to keep
 * the night palette in both shifts, so look for the nearest `.dark` ancestor;
 * everywhere else that is the <html> element.
 */
function readShift(el: HTMLElement): Shift {
  return el.closest(".dark") ? "night" : "day";
}

function attackData(sources: MapSource[], shift: Shift): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: sources.map((s, index) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [s.lon, s.lat] },
      properties: { ip: s.ip, colour: severityColour(shift, s.worst), radius: bubbleRadius(s.count), index },
    })),
  };
}

function homeData(): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Point", coordinates: [HOME.lon, HOME.lat] }, properties: {} }],
  };
}

/** City, org and IP come from a third party lookup: text nodes only, never HTML. */
function popupNode(source: MapSource): HTMLElement {
  const root = document.createElement("div");
  root.className = "space-y-0.5 text-[12px] text-sentinel-band";
  popupLines(source).forEach((line, i) => {
    const row = document.createElement("div");
    if (i === 0) row.className = "font-mono";
    row.textContent = line;
    root.appendChild(row);
  });
  return root;
}

export function AttackMap({
  sources,
  height,
  legend,
  overlay,
  fallback,
}: {
  sources: MapSource[];
  height: number;
  legend: string;
  overlay?: React.ReactNode;
  fallback?: React.ReactNode;
}): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const sourcesRef = useRef<MapSource[]>(sources);
  const shiftRef = useRef<Shift>("night");
  const [narrow, setNarrow] = useState(false);

  // Keep the latest sources for the style reload, and push them to the map.
  useEffect(() => {
    sourcesRef.current = sources;
    mapRef.current?.getSource<GeoJSONSource>("attacks")?.setData(attackData(sources, shiftRef.current));
  }, [sources]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (window.innerWidth < NARROW_PX) {
      setNarrow(true);
      return;
    }

    let disposed = false;
    let map: MapLibreMap | null = null;
    let popup: Popup | null = null;
    let classObserver: MutationObserver | null = null;
    let frame = 0;
    const animate = !prefersReducedMotion();

    async function start(el: HTMLDivElement): Promise<void> {
      const maplibregl = (await import("maplibre-gl")).default;
      if (disposed) return;

      shiftRef.current = readShift(el);
      const m = new maplibregl.Map({
        container: el,
        style: STYLE_URL[shiftRef.current],
        center: [10, 30],
        zoom: 1.4,
        attributionControl: { compact: true },
      });
      map = m;
      mapRef.current = m;
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
      popup = tip;

      // Runs for the first style and again after every shift switch.
      m.on("style.load", () => {
        const shift = shiftRef.current;
        m.addSource("attacks", { type: "geojson", data: attackData(sourcesRef.current, shift) });
        m.addSource("home", { type: "geojson", data: homeData() });
        m.addLayer({
          id: "attack-halo",
          type: "circle",
          source: "attacks",
          paint: {
            "circle-radius": ["*", ["get", "radius"], 2.2],
            "circle-color": ["get", "colour"],
            "circle-opacity": 0.18,
            "circle-blur": 0.6,
          },
        });
        m.addLayer({
          id: "attack-body",
          type: "circle",
          source: "attacks",
          paint: {
            "circle-radius": ["get", "radius"],
            "circle-color": ["get", "colour"],
            "circle-stroke-width": 1.5,
            "circle-stroke-color": CANVAS[shift],
          },
        });
        if (animate) {
          m.addLayer({
            id: "attack-pulse",
            type: "circle",
            source: "attacks",
            paint: {
              "circle-radius": ["get", "radius"],
              "circle-color": ["get", "colour"],
              "circle-opacity": 0,
              "circle-stroke-width": 1.5,
              "circle-stroke-color": ["get", "colour"],
              "circle-stroke-opacity": 0,
            },
          });
        }
        m.addLayer({
          id: "home-dot",
          type: "circle",
          source: "home",
          paint: {
            "circle-radius": 6,
            "circle-color": GOLD[shift],
            "circle-stroke-width": 2,
            "circle-stroke-color": CANVAS[shift],
          },
        });
        m.addLayer({
          id: "home-label",
          type: "symbol",
          source: "home",
          layout: {
            "text-field": HOME.label,
            "text-font": ["Noto Sans Bold"],
            "text-size": 11,
            "text-anchor": "top",
            "text-offset": [0, 0.9],
          },
          paint: {
            "text-color": GOLD[shift],
            "text-halo-color": CANVAS[shift],
            "text-halo-width": 1,
          },
        });
      });

      const sourceAt = (e: MapLayerMouseEvent): MapSource | undefined => {
        const props = e.features?.[0]?.properties;
        if (!props) return undefined;
        const s = sourcesRef.current[Number(props.index)];
        return s && s.ip === props.ip ? s : undefined;
      };

      let hovered: string | null = null;
      m.on("mousemove", "attack-body", (e) => {
        const s = sourceAt(e);
        if (!s) return;
        m.getCanvas().style.cursor = "pointer";
        if (hovered === s.ip && tip.isOpen()) return;
        hovered = s.ip;
        tip
          .setLngLat([s.lon, s.lat])
          .setOffset(bubbleRadius(s.count) + 4)
          .setDOMContent(popupNode(s))
          .addTo(m);
      });
      m.on("mouseleave", "attack-body", () => {
        m.getCanvas().style.cursor = "";
        hovered = null;
        tip.remove();
      });
      m.on("click", "attack-body", (e) => {
        const s = sourceAt(e);
        if (!s) return;
        tip.remove();
        m.once("moveend", () => {
          window.location.assign("/dashboard/investigate?ip=" + encodeURIComponent(s.ip));
        });
        m.flyTo({ center: [s.lon, s.lat], zoom: 9, duration: 900 });
      });

      classObserver = new MutationObserver(() => {
        const next = readShift(el);
        if (next === shiftRef.current) return;
        shiftRef.current = next;
        hovered = null;
        tip.remove();
        // A full reload, not a diff, so style.load fires and re-adds our layers.
        m.setStyle(STYLE_URL[next], { diff: false });
      });
      classObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

      if (animate) {
        const pulse = (now: number): void => {
          frame = requestAnimationFrame(pulse);
          if (sourcesRef.current.length === 0 || !m.getLayer("attack-pulse")) return;
          const t = (now % PULSE_MS) / PULSE_MS;
          m.setPaintProperty("attack-pulse", "circle-radius", ["*", ["get", "radius"], 1 + 1.4 * t]);
          m.setPaintProperty("attack-pulse", "circle-opacity", 0.12 * (1 - t));
          m.setPaintProperty("attack-pulse", "circle-stroke-opacity", 0.7 * (1 - t));
        };
        frame = requestAnimationFrame(pulse);
      }
    }

    // Lazy: nothing loads until the card scrolls into view.
    const viewObserver = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      viewObserver.disconnect();
      void start(container);
    });
    viewObserver.observe(container);

    return () => {
      disposed = true;
      viewObserver.disconnect();
      classObserver?.disconnect();
      cancelAnimationFrame(frame);
      popup?.remove();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  if (narrow) return <>{fallback ?? null}</>;

  return (
    <div className="relative overflow-hidden rounded-xl border border-sentinel-border" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" />
      {overlay ? <div className="glass absolute left-3 top-3 p-4">{overlay}</div> : null}
      {/* The zoom buttons and the legend sit just above the bottom edge: MapLibre
          shows the attribution expanded along the bottom until the first drag,
          and on narrow frames it spans the full width. */}
      <div className="absolute bottom-10 left-2.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          className="glass flex h-7 w-7 items-center justify-center text-[15px] leading-none"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          className="glass flex h-7 w-7 items-center justify-center text-[15px] leading-none"
          aria-label="Zoom out"
        >
          -
        </button>
      </div>
      <p className="glass absolute bottom-10 right-2.5 px-2 py-1 font-mono text-[11px]">{legend}</p>
    </div>
  );
}
