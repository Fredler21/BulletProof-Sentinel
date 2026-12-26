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

/**
 * Frames every source plus the home node. Returns false when there is
 * nothing to frame yet. The left padding keeps the overlay card off the data.
 */
function fitToSources(map: MapLibreMap, sources: MapSource[], padLeft: number): boolean {
  if (sources.length === 0) return false;
  let west = HOME.lon;
  let east = HOME.lon;
  let south = HOME.lat;
  let north = HOME.lat;
  for (const s of sources) {
    west = Math.min(west, s.lon);
    east = Math.max(east, s.lon);
    south = Math.min(south, s.lat);
    north = Math.max(north, s.lat);
  }
  map.fitBounds(
    [
      [west, south],
      [east, north],
    ],
    { padding: { top: 24, bottom: 24, left: padLeft, right: 24 }, maxZoom: 3, duration: 0 },
  );
  return true;
}

/** Room for the overlay card, only while it is on screen (it hides under lg). */
function overlayPad(overlay: HTMLElement | null): number {
  return overlay?.offsetParent ? 260 : 24;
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
  // fitted: the camera has been framed on the data. userMoved: the user dragged or zoomed.
  const viewRef = useRef({ fitted: false, userMoved: false });
  const overlayRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  // The maplibre chunk failed to load or WebGL is unavailable.
  const [failed, setFailed] = useState(false);

  // Keep the latest sources for the style reload, and push them to the map.
  // The first located sources frame the camera; later updates never move it.
  useEffect(() => {
    sourcesRef.current = sources;
    const map = mapRef.current;
    const source = map?.getSource<GeoJSONSource>("attacks");
    if (!map || !source) return;
    source.setData(attackData(sources, shiftRef.current));
    const view = viewRef.current;
    if (!view.fitted && !view.userMoved) view.fitted = fitToSources(map, sources, overlayPad(overlayRef.current));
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
    let started = false;
    let visible = false;
    let frame = 0;
    // Starts the pulse loop once the map exists; null under reduced motion.
    let resumePulse: (() => void) | null = null;
    const pausePulse = (): void => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const animate = !prefersReducedMotion();

    async function start(el: HTMLDivElement): Promise<void> {
      const maplibregl = (await import("maplibre-gl")).default;
      if (disposed) return;

      shiftRef.current = readShift(el);
      viewRef.current = { fitted: false, userMoved: false };
      // Starts on a world view; the first located sources reframe it.
      const m = new maplibregl.Map({
        container: el,
        style: STYLE_URL[shiftRef.current],
        center: [0, 25],
        zoom: 0.9,
        // One world: a repeated copy would show every bubble twice when zoomed out.
        renderWorldCopies: false,
        attributionControl: false,
      });
      // OpenFreeMap and OpenStreetMap credit stays visible, top right, clear of the controls.
      m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
      map = m;
      mapRef.current = m;
      m.on("movestart", (e) => {
        if (e.originalEvent) viewRef.current.userMoved = true;
      });
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
      popup = tip;

      // Runs for the first style and again after every shift switch.
      m.on("style.load", () => {
        const shift = shiftRef.current;
        // promoteId gives every feature an id, so the pulse can use feature state.
        m.addSource("attacks", { type: "geojson", data: attackData(sourcesRef.current, shift), promoteId: "index" });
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
            // The radius is set once: the loop only changes the feature state `k`,
            // which updates paint on the main thread with no tile reload.
            // The opacities are plain numbers, so changing them is cheap too.
            paint: {
              "circle-radius": ["*", ["get", "radius"], ["coalesce", ["feature-state", "k"], 1]],
              "circle-color": ["get", "colour"],
              "circle-opacity": 0,
              "circle-opacity-transition": { duration: 0, delay: 0 },
              "circle-stroke-width": 1.5,
              "circle-stroke-color": ["get", "colour"],
              "circle-stroke-opacity": 0,
              "circle-stroke-opacity-transition": { duration: 0, delay: 0 },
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
        // Frame the data on the first style, and again after a shift switch
        // as long as the user has not moved the camera.
        const view = viewRef.current;
        if (!view.userMoved) {
          view.fitted = fitToSources(m, sourcesRef.current, overlayPad(overlayRef.current)) || view.fitted;
        }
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
          const count = sourcesRef.current.length;
          if (count === 0 || !m.getLayer("attack-pulse")) return;
          const t = (now % PULSE_MS) / PULSE_MS;
          const k = 1 + 1.4 * t;
          for (let id = 0; id < count; id++) m.setFeatureState({ source: "attacks", id }, { k });
          m.setPaintProperty("attack-pulse", "circle-opacity", 0.12 * (1 - t));
          m.setPaintProperty("attack-pulse", "circle-stroke-opacity", 0.7 * (1 - t));
        };
        resumePulse = () => {
          if (frame === 0) frame = requestAnimationFrame(pulse);
        };
        if (visible) resumePulse();
      }
    }

    // Lazy: nothing loads until the card scrolls into view. The observer stays
    // on afterwards so the pulse pauses while the card is off screen.
    const viewObserver = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (!visible) {
        pausePulse();
      } else if (!started) {
        started = true;
        start(container).catch(() => {
          // A chunk that would not load or a browser without WebGL: show the
          // fallback instead of an empty frame.
          map?.remove();
          map = null;
          mapRef.current = null;
          if (!disposed) setFailed(true);
        });
      } else {
        resumePulse?.();
      }
    });
    viewObserver.observe(container);

    return () => {
      disposed = true;
      viewObserver.disconnect();
      classObserver?.disconnect();
      pausePulse();
      popup?.remove();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  if (narrow) return <>{fallback ?? null}</>;
  // Not the `fallback` list: the map only starts from 480px, where the
  // Overview already shows that list under the map, so a message stands in.
  if (failed) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-sentinel-border px-4 text-center text-sm text-sentinel-muted"
        style={{ height }}
      >
        The map could not load in this browser. The lists beside it still show where attacks come from.
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-sentinel-border" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" />
      {/* Wide screens only: below lg the expanded attribution would run into it,
          and the Live console shows its stat tiles under the map instead. */}
      {overlay ? (
        <div ref={overlayRef} className="glass absolute left-3 top-3 hidden p-4 lg:block">
          {overlay}
        </div>
      ) : null}
      <div className="absolute bottom-2.5 left-2.5 flex flex-col gap-1">
        <button
          type="button"
          // The DOM event marks the move as the user's, so the camera is not refit later.
          onClick={(e) => mapRef.current?.zoomIn(undefined, { originalEvent: e.nativeEvent })}
          className="glass flex h-7 w-7 items-center justify-center text-[15px] leading-none"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={(e) => mapRef.current?.zoomOut(undefined, { originalEvent: e.nativeEvent })}
          className="glass flex h-7 w-7 items-center justify-center text-[15px] leading-none"
          aria-label="Zoom out"
        >
          -
        </button>
      </div>
      <p className="glass absolute bottom-2.5 right-2.5 px-2 py-1 font-mono text-[11px]">{legend}</p>
    </div>
  );
}
