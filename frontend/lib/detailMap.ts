import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import type { Coords, DoneCallback } from "leaflet";

// Render the same OpenMapTiles data on phones without WebGL and on desktop.
const pending = new Map<string, Promise<VectorTile>>();
let catalog: Promise<string> | undefined;
async function tileUrl(z: number, x: number, y: number) {
  // Two ODbL tiles for the opening Seoul example (OpenFreeMap 2026-12-20).
  if (z === 14 && y === 6344 && (x === 13970 || x === 13971))
    return `./central-${x}.pbf`;
  catalog ??= fetch("https://tiles.openfreemap.org/planet", {
    signal: AbortSignal.timeout(6500),
  })
    .then((r) => r.json())
    .then((t) => {
      const url: string = t.tiles[0];
      if (!url.startsWith("https://tiles.openfreemap.org/")) throw Error();
      return url;
    })
    .catch((e) => {
      catalog = undefined;
      throw e;
    });
  return (await catalog)
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
}
async function load(z: number, x: number, y: number) {
  const url = await tileUrl(z, x, y);
  if (!pending.has(url)) {
    if (pending.size >= 32) pending.delete(pending.keys().next().value!);
    pending.set(
      url,
      fetch(url, { signal: AbortSignal.timeout(9000) })
        .then(async (r) => {
          if (!r.ok) throw Error();
          return new VectorTile(new Pbf(new Uint8Array(await r.arrayBuffer())));
        })
        .catch((e) => {
          pending.delete(url);
          throw e;
        }),
    );
  }
  return pending.get(url)!;
}
const green = [
  "park",
  "grass",
  "forest",
  "wood",
  "grassland",
  "garden",
  "recreation_ground",
  "pitch",
  "cemetery",
  "meadow",
  "national_park",
];
async function draw(canvas: HTMLCanvasElement, { x, y, z }: Coords) {
  const level = Math.min(14, z - 1),
    mult = 2 ** (z - 1 - level),
    size = 512;
  const t = await load(level, Math.floor(x / mult), Math.floor(y / mult));
  const c = canvas.getContext("2d")!,
    ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = size * ratio;
  c.scale(ratio, ratio);
  c.fillStyle = "#f5f4ee";
  c.fillRect(0, 0, size, size);
  c.lineCap = "round";
  c.lineJoin = "round";
  type Label = {
    x: number;
    y: number;
    name: string;
    priority: number;
    fill: string;
    px: number;
  };
  const labels: Label[] = [],
    roads: { path: Path2D; w: number; color: string }[] = [];
  for (const id of [
    "landuse",
    "landcover",
    "park",
    "water",
    "waterway",
    "building",
    "transportation",
    "transportation_name",
    "place",
    "poi",
    "housenumber",
  ]) {
    if (
      (id === "poi" && z < 15) ||
      (id === "building" && z < 15) ||
      (id === "housenumber" && z < 19)
    )
      continue;
    const layer = t.layers[id];
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i),
        p = f.properties,
        k = String(p.class),
        sub = String(p.subclass),
        name = String(p["name:ko"] || p.name || p.housenumber || "");
      const poi = id === "poi",
        streets = id === "transportation_name",
        place = id === "place",
        number = id === "housenumber";
      const station =
        ["railway", "rail", "station"].includes(k) || sub === "station";
      if (
        poi &&
        (!name ||
          (!station && Number(p.rank) > (z >= 18 ? 1000 : z >= 17 ? 40 : 9)))
      )
        continue;
      const major = [
        "trunk",
        "motorway",
        "primary",
        "secondary",
        "tertiary",
      ].includes(k);
      if (streets && ((!major && z < 17) || !name)) continue;
      if (id === "transportation" && ["rail", "transit", "ferry"].includes(k))
        continue;
      if (
        id === "landuse" &&
        !green.includes(k) &&
        !["hospital", "school", "university", "college"].includes(k)
      )
        continue;
      const scale = (size * mult) / f.extent,
        dx = (x % mult) * size,
        dy = (y % mult) * size;
      const lines = f.loadGeometry();
      if (!lines[0]?.length) continue;
      if (poi || place || streets || number) {
        if (
          !name ||
          name.length > 24 ||
          (place &&
            z >= 15 &&
            ["city", "country", "state", "province", "town"].includes(k))
        )
          continue;
        const a = lines[0][Math.floor(lines[0].length / 2)],
          lx = a.x * scale - dx,
          ly = a.y * scale - dy;
        if (lx < 0 || lx > size || ly < 12 || ly > size - 12) continue;
        labels.push({
          x: lx,
          y: ly,
          name: station && !name.endsWith("역") ? name + "역" : name,
          priority: station
            ? 0
            : place
              ? 1
              : streets && major
                ? 2
                : poi
                  ? 3
                  : number
                    ? 5
                    : 4,
          fill: station
            ? "#336caa"
            : place
              ? "#55645e"
              : streets
                ? "#818787"
                : "#697574",
          px: station ? 14 : place ? 16 : number ? 10 : 12,
        });
        continue;
      }
      const path = new Path2D();
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const line of lines)
        line.forEach((a, j) => {
          const x = a.x * scale - dx,
            y = a.y * scale - dy;
          minX = Math.min(x, minX);
          maxX = Math.max(x, maxX);
          minY = Math.min(y, minY);
          maxY = Math.max(y, maxY);
          if (j) path.lineTo(x, y);
          else path.moveTo(x, y);
        });
      if (minX > size + 35 || maxX < -35 || minY > size + 35 || maxY < -35)
        continue;
      if (id === "transportation") {
        const w = Math.max(
          1,
          (major ? 14 : k === "minor" ? 7 : k === "service" ? 4 : 2.4) *
            2 ** ((z - 16) * 0.78),
        );
        if (f.type === 3) {
          c.fillStyle = "#fdfbf5";
          c.fill(path);
          continue;
        }
        c.strokeStyle = major ? "#e8cf99" : "#dfdfd9";
        c.lineWidth = w + 1.6;
        c.stroke(path);
        roads.push({ path, w, color: major ? "#ffe2a7" : "#ffffff" });
      } else if (id === "waterway") {
        c.lineWidth = z >= 15 ? 5 : 2;
        c.strokeStyle = "#a6d7ee";
        c.stroke(path);
      } else {
        const park = id === "park" || green.includes(k);
        c.fillStyle = park
          ? "#c5e5be"
          : id === "water"
            ? "#a6d7ee"
            : id === "building"
              ? "#e4e5e1"
              : id === "landuse"
                ? "#f5e5db"
                : "#e5edd8";
        c.fill(path, "evenodd");
        if (id === "building") {
          c.lineWidth = 0.7;
          c.strokeStyle = "#d5d9d6";
          c.stroke(path);
        }
        if (park && name && maxX - minX > 70 && maxY - minY > 30)
          labels.push({
            x: (minX + maxX) / 2,
            y: (minY + maxY) / 2,
            name,
            priority: 1,
            fill: "#408353",
            px: 13,
          });
      }
    }
  }
  for (const r of roads) {
    c.strokeStyle = r.color;
    c.lineWidth = r.w;
    c.stroke(r.path);
  }
  const used: number[][] = [];
  const seen = new Set<string>();
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const a of labels.sort((a, b) => a.priority - b.priority)) {
    const { x, y, name, priority, fill, px } = a;
    if (seen.has(name)) continue;
    c.font = `${priority < 2 ? 700 : 500} ${px}px Pretendard,sans-serif`;
    const w = c.measureText(name).width / 2 + 5;
    if (
      x < w ||
      x > size - w ||
      y < 10 ||
      y > size - 10 ||
      used.some(
        ([u, v, h]) =>
          Math.abs(x - u) < w + h + 9 && Math.abs(y - v) < (z >= 18 ? 20 : 28),
      )
    )
      continue;
    used.push([x, y, w]);
    seen.add(name);
    c.strokeStyle = "#ffffffed";
    c.lineWidth = 3.5;
    c.strokeText(name, x, y);
    c.fillStyle = fill;
    c.fillText(name, x, y);
  }
}
export function detailMap(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  fallback: () => void,
) {
  const layer = L.gridLayer({
    tileSize: 512,
    minZoom: 7,
    maxZoom: 20,
    keepBuffer: 1,
    updateWhenIdle: true,
    attribution:
      '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  Object.assign(layer, {
    createTile(coords: Coords, done: DoneCallback) {
      const canvas = document.createElement("canvas");
      draw(canvas, coords).then(
        () => done(undefined, canvas),
        () => done(new Error("지도 자료 없음"), canvas),
      );
      return canvas;
    },
  });
  layer.once("tileerror", () => {
    if (!map.hasLayer(layer)) return;
    layer.remove();
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxNativeZoom: 19,
      maxZoom: 20,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
      .once("tileerror", fallback)
      .addTo(map);
  });
  layer.addTo(map);
}
