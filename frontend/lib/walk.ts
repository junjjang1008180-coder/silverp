import Queue from "tinyqueue";
import type { InputRoute, Point, Segment } from "./api-types";

export function meters(a: Point, b: Point) {
  const d = Math.PI / 180;
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a[1] - b[1]) * d) / 2) ** 2 +
            Math.cos(a[1] * d) *
              Math.cos(b[1] * d) *
              Math.sin(((a[0] - b[0]) * d) / 2) ** 2,
        ),
      ),
    )
  );
}
export function lineDistance(point: Point, line: Point[]) {
  const x = 111195 * Math.cos((point[1] * Math.PI) / 180),
    y = 111195;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      dx = (b[0] - a[0]) * x,
      dy = (b[1] - a[1]) * y,
      ax = (a[0] - point[0]) * x,
      ay = (a[1] - point[1]) * y;
    const t = Math.max(
      0,
      Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
export function near(segments: Segment[], point: Point, seen: Set<string>) {
  return segments.filter((s) => {
    if (
      seen.has(s.segment_id) ||
      lineDistance(point, s.geometry.coordinates) > 50
    )
      return false;
    seen.add(s.segment_id);
    return true;
  });
}
export function validPoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
export function checkRoutes(routes: InputRoute[], allowSingle = false) {
  if (!Array.isArray(routes) || !routes.length)
    throw Error("연결된 도보 경로를 찾지 못했어요. 지점을 바꿔 주세요.");
  if (!allowSingle && routes.length === 1)
    throw Error("도보 경로가 하나뿐이라 비교할 수 없어요. 지점을 바꿔 주세요.");
  if (routes.length > 3) throw Error("경로는 2~3개만 선택해 주세요.");
  const ids = new Set<string>();
  for (const [index, r] of routes.entries()) {
    const line = r?.geometry?.coordinates;
    if (
      typeof r?.route_id !== "string" ||
      !/^[-a-zA-Z0-9_]{1,64}$/.test(r.route_id) ||
      ids.has(r.route_id) ||
      r.geometry?.type !== "LineString" ||
      !Array.isArray(line) ||
      line.length < 2 ||
      line.length > 2500 ||
      !line.every(validPoint)
    )
      throw Error("경로 이름과 좌표 순서(경도, 위도)를 확인해 주세요.");
    ids.add(r.route_id);
    const length = line.slice(1).reduce((s, p, i) => s + meters(line[i], p), 0);
    if (
      ![r.duration_minutes, r.distance_m].every(
        (v) => Number.isFinite(v) && v > 0,
      ) ||
      r.duration_minutes > 1440 ||
      length <= 0 ||
      length > 100000 ||
      Math.abs(r.distance_m - length) > Math.max(3, length * 0.05)
    )
      throw Error("경로 거리(미터)와 시간(분)을 확인해 주세요.");
    for (const prev of routes.slice(0, index)) {
      const ref = prev.geometry.coordinates;
      if (
        meters(line[0], ref[0]) > 15 ||
        meters(line.at(-1)!, ref.at(-1)!) > 15
      )
        throw Error("출발지와 도착지가 같은 길만 비교할 수 있어요.");
      if (
        line.every((p) => lineDistance(p, ref) < 2) &&
        ref.every((p) => lineDistance(p, line) < 2)
      )
        throw Error("같은 길이 중복되어 비교할 수 없어요.");
    }
  }
  return routes;
}
export function readRoutes(text: string) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error("GeoJSON 파일을 읽을 수 없어요.");
  }
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features))
    throw Error("경로 묶음 형식을 확인해 주세요.");
  return checkRoutes(
    data.features.map(
      (f: { geometry: InputRoute["geometry"]; properties: InputRoute }) => ({
        route_id: f?.properties?.route_id,
        geometry: f?.geometry,
        duration_minutes: f?.properties?.duration_minutes,
        distance_m: f?.properties?.distance_m,
      }),
    ),
  );
}
export type Graph = { nodes: Point[]; edges: [number, number, number][] };
export function walk({ nodes, edges }: Graph, from: Point, to: Point) {
  const links: [number, number, number][][] = nodes.map(() => []);
  edges.forEach(([a, b, d], i) => {
    const length = meters(nodes[a], nodes[b]);
    if (d >= 0) links[a].push([b, length, i]);
    if (d <= 0) links[b].push([a, length, i]);
  });
  function snap(p: Point) {
    const i = nodes.reduce(
      (best, n, k) => (meters(n, p) < meters(nodes[best], p) ? k : best),
      0,
    );
    if (meters(nodes[i], p) > 120)
      throw Error("광양읍 중심부 도로에서 120m 안쪽의 지점을 골라주세요.");
    return i;
  }
  const start = snap(from),
    end = snap(to);
  if (start === end) throw Error("출발지와 도착지가 너무 가까워요.");
  const results: InputRoute[] = [],
    used = new Set<number>(),
    penalty = new Map<number, number>();
  for (let attempt = 0; attempt < 6 && results.length < 3; attempt++) {
    const dist = nodes.map(() => Infinity),
      prev = new Map<number, [number, number, number]>();
    const queue = new Queue([[start, 0]], (a, b) => a[1] - b[1]);
    dist[start] = 0;
    while (queue.length) {
      const [u, c] = queue.pop()!;
      if (u === end) break;
      if (c > dist[u]) continue;
      for (const [v, w, id] of links[u]) {
        const next = c + w * (1 + (penalty.get(id) || 0));
        if (next < dist[v]) {
          prev.set(v, [u, id, w]);
          dist[v] = next;
          queue.push([v, next]);
        }
      }
    }
    if (!prev.has(end)) break;
    let v = end,
      length = 0,
      unique = 0;
    const ids = [],
      coords = [nodes[end]];
    while (v !== start) {
      const [u, id, w] = prev.get(v)!;
      length += w;
      if (!used.has(id)) unique += w;
      ids.push(id);
      penalty.set(id, (penalty.get(id) || 0) + 1);
      coords.push(nodes[u]);
      v = u;
    }
    if (
      results.length &&
      (unique < length * 0.12 || length > results[0].distance_m * 1.8)
    )
      continue;
    ids.forEach((i) => used.add(i));
    results.push({
      route_id: `walk_${results.length + 1}`,
      distance_m: length,
      duration_minutes: length / 70,
      geometry: { type: "LineString", coordinates: coords.reverse() },
    });
  }
  return checkRoutes(results);
}
