import { cities, identicalPlace as samePlace } from "./tripDefaults";
import type { InputRoute, Point } from "./api-types";
import places from "./places.json";
import { checkRoutes, meters, validPoint, walk } from "./walk";

export type Place = { name: string; point: Point; area?: string };
export const school: Place[] = [
  { name: "광양용강중학교", point: places.광양용강중학교 as Point },
  { name: "용강5공원", point: places.용강5공원 as Point },
];
export type Facility = [
  "store" | "police" | "fire_station",
  number,
  number,
  string,
  number,
];
export const facilityNames = {
  store: "편의점",
  police: "경찰 시설",
  fire_station: "소방 시설",
};
export const inKorea = (p: Point) =>
  validPoint(p) && p[0] >= 124 && p[0] <= 132 && p[1] >= 33 && p[1] <= 38.7;
const compact = (s: string) => s.replace(/\s/g, "").toLowerCase();
// Keep the original short-name points selectable, but prefer a unique school
// when a school abbreviation is submitted as free text.
export function schoolName(text: string) {
  return compact(text).replace(/^(.+?)여고$/, '$1여자고등학교').replace(/^(.+?)고$/, '$1고등학교');
}
// Suggestions are never selected automatically. Allow a single missing,
// extra or mistyped syllable only after the normal search found nothing.
export function nearbySpellings(text: string, stations: Place[]): Place[] {
  const q = compact(text);
  if (q.length < 3) return [];
  function similar(name: string) {
    const p = compact(name);
    if (Math.abs(q.length - p.length) > 1) return false;
    let i = 0;
    while (i < q.length && q[i] === p[i]) i++;
    return q.slice(i + Number(q.length >= p.length)) === p.slice(i + Number(p.length >= q.length));
  }
  return stations.filter(p => similar(p.name)).concat(
    Object.entries(places).filter(([name]) => similar(name)).map(([name, point]) => ({name, point:point as Point, area:'광양 일대'}))
  ).slice(0, 5);
}
export function localSearch(q: string, stations: Place[]) {
  const query = compact(q);
  const school = schoolName(query);
  if (!query) return [];
  return [
    ...cities.flatMap((c) =>
      [c.from, c.to].map((p) => ({ ...p, area: c.name })),
    ),
    ...stations,
    ...Object.entries(places).map(([name, p]) => ({
      name,
      point: p as Point,
      area: "광양 일대",
    })),
  ]
    .filter(
      (p) =>
        compact(p.name) === school || compact(p.name).includes(query) ||
        compact((p.area || "") + p.name).includes(query),
    )
    .sort((a, b) => Number(compact(b.name) === school) - Number(compact(a.name) === school) || a.name.length - b.name.length)
    .filter((p, i, arr) => arr.findIndex((o) => samePlace(o, p)) === i)
    .slice(0, 5);
}
export async function findPlaces(
  query: string,
  signal: AbortSignal,
): Promise<Place[]> {
  const r = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&bbox=124,33,132,38.7&limit=10`,
    { signal },
  );
  if (!r.ok) throw Error();
  const { features } = await r.json();
  const list: Place[] = [];
  for (const { properties: p, geometry: g } of features) {
    if (p.countrycode !== "KR" || !inKorea(g.coordinates)) continue;
    const area = [p.state, p.city, p.district, p.street, p.housenumber]
      .filter(Boolean)
      .join(" ");
    const name = p.name || area;
    if (name && !list.some((v) => samePlace(v, { name, point: g.coordinates })))
      list.push({ name, area, point: g.coordinates });
  }
  return list;
}
let last = 0;
export async function paths(
  a: Point,
  b: Point,
  example = false,
): Promise<InputRoute[]> {
  if (!inKorea(a) || !inKorea(b)) throw Error("국내 지점을 선택해 주세요.");
  if (meters(a, b) < 15)
    throw Error("출발지와 도착지가 너무 가까워요. 다른 지점을 선택해 주세요.");
  if (meters(a, b) > 100000)
    throw Error("100km 이내의 도보 구간을 선택해 주세요.");
  if ([a, b].every((p) => meters(p, [127.584, 34.974]) < 5400)) {
    try {
      return walk(await (await fetch("./walk.json")).json(), a, b);
    } catch {
      /* 전국 길찾기로 재시도 */
    }
  }
  if (!example) {
    if (Date.now() - last < 1100) throw Error("잠시 후 다시 검색해 주세요.");
    last = Date.now();
  }
  const url = example
    ? "./busan-walk.json"
    : `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${a.join(",")};${b.join(",")}?overview=full&geometries=geojson&alternatives=true&radiuses=120;120`;
  const r = await fetch(url, { signal: AbortSignal.timeout(14000) });
  if (r.status === 429)
    throw Error("길찾기 요청이 많아요. 잠시 뒤 다시 시도해 주세요.");
  if (!r.ok && r.status !== 400)
    throw Error("도보 길찾기에 연결되지 않았어요. 잠시 뒤 다시 시도해 주세요.");
  const data = await r.json();
  const out: InputRoute[] = [];
  for (const item of (example ? data : data.routes || []).slice(0, 3)) {
    const path: InputRoute = {
      route_id: "foot_" + (out.length + 1),
      duration_minutes: item.duration / 60,
      distance_m: item.distance,
      geometry: item.geometry,
    };
    try {
      checkRoutes([...out, path], true);
    } catch {
      continue;
    }
    const coords = path.geometry.coordinates;
    if (meters(a, coords[0]) <= 120 && meters(b, coords.at(-1)!) <= 120)
      out.push(path);
  }
  return checkRoutes(out, true);
}
