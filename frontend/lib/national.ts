import { cities } from "./tripDefaults";
import type { InputRoute, Point } from "./api-types";
import places from "./places.json";
import placeLabels from "./placeLabels.json";
import { checkRoutes, corridorDistance, meters, nationalLimits, validPoint, walk } from "./walk";

export type Place = { name: string; point: Point; area?: string; fromDevice?: true };
export function deviceLocation(p: Place | null) {
  // Older tab drafts used only the display name for current-location pins.
  return p?.fromDevice || p?.name === '현재 위치' || p?.name === '지도에서 확인한 위치';
}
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
const compact = (s: string) => s.replace(/\s/g, "").replace(/버스정류장$/, '정류장').toLowerCase();
const stopPoints: Record<string, number[]> = placeLabels.busStops;
const districtPlaces: Place[] = Object.entries(places).map(([name, point]) => {
  const stop = stopPoints[name];
  const bus = stop && stop[0] === point[0] && stop[1] === point[1];
  return {
    name: bus && !name.endsWith('정류장') ? `${name} 정류장` : name,
    point: point as Point,
    area: bus ? '광양 일대 · 버스 정류장' : '광양 일대',
  };
});
const stationDetails = new Map(placeLabels.stations.map(([name, x, y, detail]) => [`${name}:${x}:${y}`, detail]));
let loadingStations: Promise<Place[]> | undefined;
export function stationCatalog() {
  return loadingStations ??= fetch('./stations.json', { signal: AbortSignal.timeout(6500) })
    .then(r => r.json())
    .then(({ items }: { items: [string, number, number, string][] }) =>
      items.map(([name, x, y, address]) => {
        const detail = stationDetails.get(`${name}:${x}:${y}`);
        return { name, point: [x, y] as Point, area: [address, detail].filter(Boolean).join(' · ') };
      }))
    .catch(error => { loadingStations = undefined; throw error; });
}

// Keep stops as independent destinations even when named after a school.
export function schoolName(text: string) {
  return compact(text).replace(/^(.+?)여고$/, '$1여자고등학교').replace(/^(.+?)고$/, '$1고등학교')
    .replace(/^(.+?)여중$/, '$1여자중학교').replace(/^(.+?)중$/, '$1중학교')
    .replace(/^(.+?)초(?:교)?$/, '$1초등학교');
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
  return [...stations, ...districtPlaces].filter(p => similar(p.name)).slice(0, 5);
}
export function localSearch(q: string, stations: Place[]) {
  const query = compact(q);
  const school = schoolName(query);
  if (!query) return [];
  const seen = new Set<string>();
  const rank = (p: Place) => compact(p.name) === school ? 0 : compact(p.name) === query ? 1
    : compact(p.name).includes(query) ? 2 : 3;
  return [
    ...stations,
    ...cities.flatMap((c) =>
      [c.from, c.to].map((p) => ({ ...p, area: c.name })),
    ),
    ...districtPlaces,
  ]
    .filter(
      (p) =>
        compact(p.name) === school || compact(p.name).includes(query) ||
        compact((p.area || "") + p.name).includes(query),
    )
    .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length)
    .filter(p => {
      // Only remove exact repeats such as the same named example station.
      const key = `${compact(p.name)}:${p.point.join(',')}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 5);
}
// Islands, towns, mountains and parks found by the web search, as opposed to a
// shop that borrowed the name (the restaurant 울릉도 in Seoul).
const landmarks = new WeakSet<Place>();
const kinds: Record<string, string> = {
  island: '섬', islet: '섬', archipelago: '섬', peak: '산', beach: '해변', park: '공원', station: '역',
  restaurant: '음식점', fast_food: '음식점', cafe: '카페', school: '학교', hotel: '숙소', motel: '숙소',
};
// 해운대 also matches every station on 해운대로; such address-only hits must not
// stand in for the place itself.
export function addressOnly(text: string, p: Place) {
  const q = compact(text), name = compact(p.name);
  return !name.includes(q) && name !== schoolName(text) && compact(p.area || '').includes(q);
}
export function matchInput(text: string, matches: Place[]) {
  const formal = matches.filter(p => compact(p.name) === schoolName(text));
  const exact = formal.length ? formal : matches.filter(p => compact(p.name) === compact(text));
  if (exact.length === 1) return exact[0];
  // The search's own first answer wins only when it is the one landmark of that name.
  if (exact.filter(p => landmarks.has(p)).length === 1 && landmarks.has(matches[0]) && exact[0] === matches[0])
    return matches[0];
  // A stop containing a school's name is not a substitute for that school.
  if (matches.length === 1 && !guesses.has(matches[0]) && (!matches[0].name.endsWith('정류장') || compact(text).endsWith('정류장')))
    return matches[0];
}
// Names the search rebuilt from a branch name (스타벅스 광양중마점 → 스타벅스 in 광양).
// They are offered as suggestions and never chosen for the user.
const guesses = new WeakSet<Place>();
export const guessed = (p: Place) => guesses.has(p);
const towns = new WeakMap<Place, string>();
const transit = /(정류장|출입구|역)$/;
const same = (a: Place, b: Place) =>
  compact(a.name) === compact(b.name) && !transit.test(a.name) && meters(a.point, b.point) < 200;
export function exactName(text: string, list: Place[]) {
  return list.some(p => !addressOnly(text, p) && [compact(text), schoolName(text)].includes(compact(p.name)));
}
// Web results (buildings, shops) come before the bundled stations and stops,
// which stay in the list unless they repeat a place already found.
export function mergePlaces(text: string, found: Place[], local: Place[]) {
  const named = local.filter(p => !addressOnly(text, p));
  const exact = named.filter(p => exactName(text, [p]));
  const list: Place[] = [];
  for (const p of [...exact, ...found, ...named]) if (!list.some(o => o === p || same(o, p))) list.push(p);
  return list.slice(0, 10);
}
async function osm(query: string, signal: AbortSignal): Promise<Place[]> {
  const r = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&bbox=124,33,132,38.7&limit=10&lang=default`,
    { signal },
  );
  if (!r.ok) throw Error();
  const { features } = await r.json();
  const list: Place[] = [];
  const seen = new Set<string>();
  for (const { properties: p, geometry: g } of features) {
    if (p.countrycode !== "KR" || !inKorea(g.coordinates)) continue;
    const area = [...new Set([p.state, p.county, p.city, p.district, p.street, p.housenumber])]
      .filter(Boolean)
      .join(" ");
    const raw = p.name || area;
    if (!raw) continue;
    const kind = p.osm_value === 'bus_stop' ? '정류장' : p.osm_value === 'subway_entrance' ? '출입구' : '';
    const name = kind && !raw.endsWith(kind) ? `${raw} ${kind}` : raw;
    const key = p.osm_id && p.osm_type ? `${p.osm_type}:${p.osm_id}`
      : JSON.stringify([name, area, p.osm_key, p.osm_value, g.coordinates]);
    if (seen.has(key)) continue;
    seen.add(key);
    const place = { name, area: [area, kinds[p.osm_value]].filter(Boolean).join(' · '), point: g.coordinates };
    towns.set(place, compact([p.state, p.county, p.city, p.district].filter(Boolean).join('')));
    // One building is often mapped twice, as a point and as an outline.
    if (p.osm_value !== 'station' && list.some(o => same(o, place))) continue;
    if (['place', 'natural', 'boundary', 'historic'].includes(p.osm_key) || ['park', 'nature_reserve'].includes(p.osm_value))
      landmarks.add(place);
    list.push(place);
  }
  return list;
}
// The map data often holds a name without its town or branch: 순천성가롤로병원 is
// 성가롤로병원 in 순천. A rewritten search only counts when the town still matches.
async function rewritten(query: string, signal: AbortSignal) {
  const q = compact(query), words = query.trim().split(/\s+/);
  const tries: [string, string, boolean][] = [];
  if (words.length > 1) tries.push([q, '', false]);
  const branch = words.length > 1 ? words.at(-1)!.replace(/지?점$/, '') : '';
  if (branch.length >= 2 && branch !== words.at(-1))
    tries.push([`${words.slice(0, -1).join(' ')} ${branch.slice(0, 2)}`, branch.slice(0, 2), true]);
  for (const n of [2, 3]) if (q.length - n >= 3) tries.push([`${q.slice(n)} ${q.slice(0, n)}`, q.slice(0, n), false]);
  for (const [text, town, guess] of tries) {
    const found = (await osm(text, signal)).filter(p => towns.get(p)?.includes(town));
    if (guess) found.forEach(p => guesses.add(p));
    if (found.length) return found;
  }
  return [];
}
// Shops and buildings by their own names. The published app and the preview
// ask the server, which needs the owner's place-search key; without it this
// stays quiet for a minute and the map data below answers alone.
let retry = 0;
async function listed(query: string, signal: AbortSignal): Promise<Place[]> {
  if (process.env.NEXT_PUBLIC_PAGES === 'yes' || Date.now() < retry) return [];
  try {
    const r = await fetch(`/places?q=${encodeURIComponent(query)}`, { signal });
    if (!r.ok) {
      retry = Date.now() + 60000;
      return [];
    }
    const { places: found, off }: { places: { name: string; area: string; point: Point; kind?: string }[]; off?: true } = await r.json();
    if (off) retry = Date.now() + 60000;
    return found.filter(p => inKorea(p.point))
      .map(p => ({ name: p.name, area: [p.area, p.kind].filter(Boolean).join(' · '), point: p.point }));
  } catch {
    return [];
  }
}
export async function findPlaces(
  query: string,
  signal: AbortSignal,
): Promise<Place[]> {
  const [shops, map] = await Promise.allSettled([listed(query, signal), osm(query, signal)]);
  const first = shops.status === 'fulfilled' ? shops.value : [];
  if (map.status === 'rejected' && !first.length) throw Error();
  const open = map.status === 'fulfilled' ? map.value : [];
  if (!first.length && !open.length) return rewritten(query, signal);
  // An island or town of that exact name still leads a shop that borrowed it.
  const lead = open.filter(p => landmarks.has(p) && compact(p.name) === compact(query));
  const list: Place[] = [];
  for (const p of [...lead, ...first, ...open]) if (!list.some(o => o === p || same(o, p))) list.push(p);
  return list.slice(0, 10);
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
  if ([a, b].every((p) => meters(p, [127.584, 34.974]) < 5400)) {
    try {
      const local = await fetch("./walk.json", { signal: AbortSignal.timeout(9000) });
      if (local.ok) return walk(await local.json(), a, b, true);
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
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  if (r.status === 429)
    throw Error("길찾기 요청이 많아요. 잠시 뒤 다시 시도해 주세요.");
  if (!r.ok && r.status !== 400)
    throw Error("도보 길찾기에 연결되지 않았어요. 잠시 뒤 다시 시도해 주세요.");
  const data = await r.json();
  if (data.code === 'NoSegment')
    throw Error('지정한 곳에서 120m 안에 걸을 수 있는 도로를 찾지 못했어요. 가까운 도로에 핀을 놓아 주세요.');
  if (data.code === 'NoRoute')
    throw Error('두 지점을 잇는 도보 경로가 없어요. 다른 출입구나 가까운 도로를 선택해 주세요.');
  if (data.code === 'TooBig')
    throw Error('한 번에 찾기에는 너무 긴 길이에요. 중간 지점을 정해 나눠서 검색해 주세요.');
  const out: InputRoute[] = [];
  let tooLarge = false;
  for (const item of (example ? data : data.routes || []).slice(0, 3)) {
    if (!item) continue;
    if (item.geometry?.coordinates?.length > nationalLimits.points ||
        item.distance > nationalLimits.meters || item.duration > nationalLimits.minutes * 60) {
      tooLarge = true;
      continue;
    }
    const path: InputRoute = {
      route_id: "foot_" + (out.length + 1),
      duration_minutes: item.duration / 60,
      distance_m: item.distance,
      geometry: item.geometry,
    };
    try {
      checkRoutes([...out, path], true, nationalLimits);
    } catch {
      continue;
    }
    const coords = path.geometry.coordinates;
    if (meters(a, coords[0]) <= 120 && meters(b, coords.at(-1)!) <= 120)
      out.push(path);
  }
  if (!out.length && tooLarge)
    throw Error('한 번에 표시하기에는 경로가 너무 길어요. 중간 지점을 정해 나눠서 검색해 주세요.');
  if (!out.length) throw Error('연결된 도보 경로를 찾지 못했어요. 두 지점을 가까운 도로 쪽으로 옮겨 주세요.');
  if (!example) await detours(a, b, out).catch(() => {});
  return out;
}
// The routing service usually answers with one path, which leaves a preference
// nothing to choose between. Ask again through a point pushed to either side
// of the fastest path and keep the answers that are really another street.
async function detours(a: Point, b: Point, out: InputRoute[]) {
  const fast = out[0], line = fast.geometry.coordinates;
  if (fast.distance_m < 300 || fast.distance_m > 30000) return;
  const side = Math.min(450, Math.max(90, fast.distance_m * 0.15));
  const along = (share: number) => {
    let left = fast.distance_m * share;
    for (let i = 1; i < line.length; i++) {
      const step = meters(line[i - 1], line[i]);
      if (left <= step || i === line.length - 1) return line[i];
      left -= step;
    }
    return line[0];
  };
  for (const [share, turn] of [[0.5, 1], [0.5, -1], [0.3, 1], [0.7, -1]]) {
    if (out.length >= 3) return;
    const [x, y] = along(share), [x0, y0] = along(share - 0.08), [x1, y1] = along(share + 0.08);
    const east = (x1 - x0) * Math.cos(y * Math.PI / 180), north = y1 - y0, size = Math.hypot(east, north);
    if (!size) continue;
    const via: Point = [
      x + turn * (-north / size) * side / (111195 * Math.cos(y * Math.PI / 180)),
      y + turn * (east / size) * side / 111195,
    ];
    await new Promise(done => setTimeout(done, Math.max(0, last + 1100 - Date.now())));
    last = Date.now();
    const r = await fetch(
      `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${a.join(",")};${via.map(v => v.toFixed(6)).join(",")};${b.join(",")}?overview=full&geometries=geojson&radiuses=120;250;120`,
      { signal: AbortSignal.timeout(8000), cache: 'no-store' },
    );
    if (r.status === 429) return;
    const item = r.ok && (await r.json()).routes?.[0];
    const coords: Point[] | undefined = item?.geometry?.coordinates;
    if (!coords) continue;
    // Walking to the side point and back the same way is not part of a route:
    // drop every stretch that returns to a corner already passed.
    const steps: Point[] = [], seen = new Map<string, number>();
    for (const p of coords) {
      const back = seen.get(p.join());
      if (back !== undefined) for (const cut of steps.splice(back + 1)) seen.delete(cut.join());
      else { seen.set(p.join(), steps.length); steps.push(p); }
    }
    let distance = 0;
    for (let i = 1; i < steps.length; i++) distance += meters(steps[i - 1], steps[i]);
    const minutes = item.duration / 60 * distance / item.distance;
    // The longest detour a person can allow is ten minutes.
    if (steps.length < 2 || minutes > Math.min(...out.map(o => o.duration_minutes)) + 10) continue;
    const path: InputRoute = {
      route_id: "foot_" + (out.length + 1),
      duration_minutes: minutes,
      distance_m: distance,
      geometry: { ...item.geometry, coordinates: steps },
    };
    const repeats = out.some(o => {
      const gap = corridorDistance(o.geometry.coordinates, 20);
      let shared = 0;
      for (let i = 1; i < steps.length; i++)
        if (gap(steps[i]) <= 20 && gap(steps[i - 1]) <= 20) shared += meters(steps[i - 1], steps[i]);
      return shared > distance * 0.8;
    });
    if (repeats || meters(a, steps[0]) > 120 || meters(b, steps.at(-1)!) > 120) continue;
    try {
      checkRoutes([...out, path], true, nationalLimits);
      out.push(path);
    } catch { /* not comparable with the paths already found */ }
  }
}
