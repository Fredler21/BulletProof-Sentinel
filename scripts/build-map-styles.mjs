// Builds the Night and Day map style sheets by recolouring the public
// OpenFreeMap Positron style. Run with: npm run map:styles
import { writeFile, mkdir } from "node:fs/promises";

const SOURCE = "https://tiles.openfreemap.org/styles/positron";

const NIGHT = { canvas: "#0b0b0d", land: "#0f0f12", water: "#141418", road: "#232328", border: "#2f2f36", label: "#6f6f6a" };
const DAY = { canvas: "#f6f5f2", land: "#f6f5f2", water: "#e9e7e2", road: "#e3e1dc", border: "#d6d3cd", label: "#a8a29e" };

const REMOVED_SYMBOL = /^(poi|road|highway|airport|housenumber)/;

export function recolour(style, palette) {
  const out = structuredClone(style);
  out.layers = out.layers.filter((l) => !(l.type === "symbol" && REMOVED_SYMBOL.test(l.id)));
  for (const layer of out.layers) {
    layer.paint = layer.paint ?? {};
    if (layer.type === "background") {
      layer.paint["background-color"] = palette.canvas;
    } else if (layer.type === "fill") {
      if (layer.id.includes("water")) {
        layer.paint["fill-color"] = palette.water;
      } else {
        layer.paint["fill-color"] = palette.land;
        delete layer.paint["fill-outline-color"];
      }
    } else if (layer.type === "line") {
      if (layer.id.includes("boundary")) {
        layer.paint["line-color"] = palette.border;
        layer.paint["line-opacity"] = 0.6;
      } else {
        layer.paint["line-color"] = palette.road;
      }
    } else if (layer.type === "symbol") {
      layer.paint["text-color"] = palette.label;
      layer.paint["text-halo-color"] = palette.land;
      layer.paint["text-halo-width"] = 1.2;
      if (layer.layout) delete layer.layout["icon-image"];
    }
  }
  return out;
}

async function main() {
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`Positron fetch failed: ${res.status}`);
  const style = await res.json();
  await mkdir("public/map", { recursive: true });
  await writeFile("public/map/night.json", JSON.stringify(recolour(style, NIGHT), null, 0));
  await writeFile("public/map/day.json", JSON.stringify(recolour(style, DAY), null, 0));
  console.log(`wrote night.json and day.json from ${style.layers.length} source layers`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
