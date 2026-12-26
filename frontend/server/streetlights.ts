import polygons from "./streetlight-area.json";
import { splitLine, longestGap, type Piece } from "../lib/sections";

type Point = [number, number];
type Segment = [Point, Point];
type Route = { line: Point[]; distance: number };
export type Lamp = { lng: number; lat: number; count: number };
export type LightResult = {
  parts: (number | null)[];
  gap: { start: number; length: number } | null;
  count: number | null;
  density: number | null;
  coverage: "full" | "partial" | "none";
};
type Query = (sql: string, keys: string) => Promise<Lamp[]>;
// Same expression as streetlights_cell. json_each binds the corridor in one parameter.
export const nearbySQL = `SELECT lng,lat,count FROM streetlights INDEXED BY streetlights_cell
 WHERE CAST(lng*1000 AS INTEGER)*100000+CAST(lat*1000 AS INTEGER)
 IN (SELECT value FROM json_each(?))`;
const cell = (x: number, y: number) => x * 100000 + y;
const scale = (lat: number) => 111195 * Math.cos((lat * Math.PI) / 180);
// SGIS / vuski/admdongkor 2025-07-01, CC BY 4.0. Latitude buckets for ray crossing.
const bands = new Map<number, Segment[]>();
for (const polygon of polygons)
  for (const ring of polygon)
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1] as Point,
        b = ring[i] as Point;
      for (
        let y = Math.floor(Math.min(a[1], b[1]) * 1000);
        y <= Math.floor(Math.max(a[1], b[1]) * 1000);
        y++
      ) {
        if (!bands.has(y)) bands.set(y, []);
        bands.get(y)!.push([a, b]);
      }
    }
function covered(x: number, y: number) {
  let inside = false;
  for (const [a, b] of bands.get(Math.floor(y * 1000)) ?? []) {
    if (
      a[1] > y !== b[1] > y &&
      x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
    )
      inside = !inside;
  }
  return inside;
}
function near(p: Lamp, edges: Piece[], path: ReturnType<typeof corridor>) {
  const x = scale(p.lat);
  const hits = new Set<number>();
  for (const { a, b, start, end, part } of edges) {
    const dx = (b[0] - a[0]) * x,
      dy = (b[1] - a[1]) * 111195;
    const ax = (p.lng - a[0]) * x,
      ay = (p.lat - a[1]) * 111195;
    const t = Math.max(
      0,
      Math.min(1, (ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
    );
    if ((ax - t * dx) ** 2 + (ay - t * dy) ** 2 > 900 + 1e-6) continue;
    hits.add(part);
    const norm = dx * dx + dy * dy || 1,
      center = (ax * dx + ay * dy) / norm;
    const radius = Math.sqrt(
      Math.max(0, 900 - (ax - center * dx) ** 2 - (ay - center * dy) ** 2) /
        norm,
    );
    path.blocked.push([
      start + Math.max(0, center - radius) * (end - start),
      start + Math.min(1, center + radius) * (end - start),
    ]);
  }
  for (const part of hits)
    if (path.parts[part] !== null) path.parts[part] += p.count;
  return hits.size > 0;
}
function corridor({ line, distance }: Route) {
  if (
    !Array.isArray(line) ||
    line.length < 2 ||
    line.length > 2500 ||
    !Number.isFinite(distance) ||
    distance <= 0 ||
    distance > 100000 ||
    !line.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every(Number.isFinite) &&
        p[0] >= 124 &&
        p[0] <= 132 &&
        p[1] >= 33 &&
        p[1] <= 38.7,
    )
  )
    throw new RangeError();
  const tiles = new Map<number, Piece[]>();
  const { pieces, total } = splitLine(line);
  const parts: (number | null)[] = Array(Math.ceil(total / 50)).fill(0);
  const blocked: [number, number][] = [];
  let some = false,
    missing = false;
  for (const piece of pieces) {
    const { a: start, b: end, part } = piece;
    const length = piece.end - piece.start,
      n = Math.ceil(length / 8);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      if (
        covered(
          start[0] + (end[0] - start[0]) * t,
          start[1] + (end[1] - start[1]) * t,
        )
      )
        some = true;
      else {
        missing = true;
        parts[part] = null;
        blocked.push([
          piece.start + (i * length) / n,
          piece.start + ((i + 1) * length) / n,
        ]);
      }
    }
    // Conservative padding at Korean latitudes, followed by exact point-to-segment test.
    const left = Math.floor((Math.min(start[0], end[0]) - 0.00035) * 1000),
      right = Math.floor((Math.max(start[0], end[0]) + 0.00035) * 1000);
    const low = Math.floor((Math.min(start[1], end[1]) - 0.000271) * 1000),
      high = Math.floor((Math.max(start[1], end[1]) + 0.000271) * 1000);
    for (let x = left; x <= right; x++)
      for (let y = low; y <= high; y++) {
        const key = cell(x, y);
        if (!tiles.has(key)) tiles.set(key, []);
        tiles.get(key)!.push(piece);
      }
  }
  if (!total || Math.abs(total - distance) > Math.max(4, total * 0.06))
    throw new RangeError();
  return { tiles, some, missing, distance, count: 0, parts, blocked, total };
}
export async function aggregate(
  routes: Route[],
  query: Query,
): Promise<LightResult[]> {
  if (
    !Array.isArray(routes) ||
    !routes.length ||
    routes.length > 3 ||
    routes.some((r) => !r)
  )
    throw new RangeError();
  const paths = routes.map(corridor);
  const keys = [
    ...new Set(paths.flatMap((p) => (p.some ? [...p.tiles.keys()] : []))),
  ];
  // A cell is fetched only once. A row contributes at most once per route, even on a loop.
  for (let i = 0; i < keys.length; i += 600) {
    const lamps = await query(
      nearbySQL,
      JSON.stringify(keys.slice(i, i + 600)),
    );
    for (const lamp of lamps) {
      const key = cell(
        Math.floor(lamp.lng * 1000),
        Math.floor(lamp.lat * 1000),
      );
      for (const path of paths) {
        const edges = path.tiles.get(key);
        if (path.some && edges && near(lamp, edges, path))
          path.count += lamp.count;
      }
    }
  }
  return paths.map((p) => {
    if (!p.some)
      return {
        coverage: "none",
        count: null,
        density: null,
        parts: p.parts,
        gap: null,
      };
    return {
      coverage: p.missing ? "partial" : "full",
      count: p.count,
      parts: p.parts,
      gap: p.count > 0 ? longestGap(p.total, p.blocked) : null,
      density: p.missing && !p.count ? null : (p.count * 100) / p.distance,
    };
  });
}
export async function streetlights(req: Request, query: Query) {
  if (
    req.method !== "POST" ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return new Response(null, { status: 400 });
  const reader = req.body?.getReader();
  if (!reader || Number(req.headers.get("content-length")) > 400000)
    return new Response(null, { status: 413 });
  try {
    const decoder = new TextDecoder();
    let text = "",
      size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 400000) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      text += decoder.decode(value, { stream: true });
    }
    const results = await aggregate(JSON.parse(text + decoder.decode()), query);
    return Response.json(results, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return new Response(null, {
      status: e instanceof RangeError || e instanceof SyntaxError ? 400 : 503,
    });
  }
}
