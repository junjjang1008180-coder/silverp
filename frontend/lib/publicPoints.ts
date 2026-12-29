import type { Point } from './api-types';
import { corridorDistance } from './walk';

type Kind = 'cctv' | 'wifi' | 'signal' | 'traffic';
type Group = { labels: string[]; cells: Record<number, number[]> };
type Source = { name: string; url: string; kind: Exclude<Kind, 'wifi'>; added: number; date: string };
type Base = Record<'cctv' | 'wifi', Group>;
type Roads = Record<Source['kind'], Group & { count: number }> & { sources: Source[] };
type Layer = { kind: Kind; data: Group; indexed: boolean };
export type Grid = { base: Base | null; roads: Roads | null; layers: Layer[] };
export type PublicPoint = [Kind, number, number, string];

let cached: Promise<Grid> | undefined;
async function load(path: string) {
  const response = await fetch(path, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw Error();
  return response.json();
}
async function loadPublicPoints(): Promise<Grid> {
  const [original, extra] = await Promise.all([
    load('./public-points.json').catch(() => null),
    load('./road-points.json').catch(() => null),
  ]);
  const base: Base | null = original?.cctv?.cells && original.wifi?.cells ? original : null;
  const roads: Roads | null = extra?.cctv?.cells && extra.signal?.cells && extra.traffic?.cells &&
    Array.isArray(extra.sources) ? extra : null;
  if (!base && !roads) throw Error();
  const layers: Layer[] = [];
  if (base) for (const kind of ['cctv', 'wifi'] as const)
    layers.push({ kind, data: base[kind], indexed: false });
  if (roads) for (const kind of ['cctv', 'signal', 'traffic'] as const)
    layers.push({ kind, data: roads[kind], indexed: true });
  return { base, roads, layers };
}
export function publicPoints() {
  return cached ??= loadPublicPoints().then(grid => {
    if (!grid.base || !grid.roads) cached = undefined;
    return grid;
  }).catch(e => { cached = undefined; throw e; });
}

// Original CSV labels are a bit mask. Additional sources use a label index,
// including index zero. Both files use local offsets in a 0.01 degree cell.
function label(layer: Layer, code: number) {
  const { labels } = layer.data;
  return layer.indexed ? labels[code] : labels.filter((_, n) => code & (1 << n)).join(' · ');
}
function forCell(layers: Layer[], key: number,
  visit: (layer: Layer, lng: number, lat: number, code: number) => void) {
  const x = Math.floor(key / 10000) * 10000, y = (key % 10000) * 10000;
  for (const layer of layers) {
    const values = layer.data.cells[key];
    if (!values) continue;
    for (let j = 0; j < values.length; j += 3)
      visit(layer, (x + values[j]) / 1e6, (y + values[j + 1]) / 1e6, values[j + 2]);
  }
}
export function inBounds(grid: Grid, west: number, south: number, east: number, north: number,
  visible: readonly string[]) {
  const result: PublicPoint[] = [];
  const layers = grid.layers.filter(({ kind }) => visible.includes(kind));
  if (!layers.length) return result;
  for (let i = Math.floor(west * 100); i <= Math.floor(east * 100); i++) {
    for (let j = Math.floor(south * 100); j <= Math.floor(north * 100); j++) {
      forCell(layers, i * 10000 + j, (layer, x, y, code) => {
        if (x >= west && x <= east && y >= south && y <= north)
          result.push([layer.kind, x, y, label(layer, code)]);
      });
    }
  }
  return result;
}

// Which pins survive thinning depends only on the zoom and on neighbours of the
// same kind, never on other layers, their order or the viewport. A pin shown at
// one zoom stays shown at every closer zoom as long as the gap does not grow.
export function thin<T extends readonly [string, number, number, ...unknown[]]>(
  points: T[], project: (lng: number, lat: number) => { x: number; y: number }, gap: number): T[] {
  if (!gap) return points;
  const cells = new Map<string, { x: number; y: number; rank: number }[]>();
  const placed = points.map(point => {
    const [kind, lng, lat] = point;
    const { x, y } = project(lng, lat);
    const a = Math.round(lng * 1e6), b = Math.round(lat * 1e6);
    let hash = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
    const rank = ((hash ^ (hash >>> 13)) >>> 0) + (a % 1e6) / 1e7;
    const item = { point, kind, x, y, rank, i: Math.floor(x / gap), j: Math.floor(y / gap) };
    const key = `${kind}:${item.i}:${item.j}`;
    const cell = cells.get(key);
    if (cell) cell.push(item); else cells.set(key, [item]);
    return item;
  });
  return placed.filter(({ kind, x, y, rank, i, j }) => {
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++)
      if (cells.get(`${kind}:${a}:${b}`)?.some(o => o.rank < rank && Math.hypot(o.x - x, o.y - y) < gap)) return false;
    return true;
  }).map(({ point }) => point);
}

export function routeCounts(grid: Grid, line: Point[]) {
  // The importer guarantees unique coordinates within each kind. Visit each
  // cell only once even on a looping road, without scanning the national box.
  const cells = new Set<number>();
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1], [u, v] = line[i];
    const right = Math.floor((Math.max(x, u) + .0013) * 100);
    const top = Math.floor((Math.max(y, v) + .001) * 100);
    for (let a = Math.floor((Math.min(x, u) - .0013) * 100); a <= right; a++)
      for (let b = Math.floor((Math.min(y, v) - .001) * 100); b <= top; b++)
        cells.add(a * 10000 + b);
  }
  const distance = corridorDistance(line, 100);
  const counts = { wifi: 0, cctv: 0, security: 0, signal: 0, pedestrian: 0, traffic: 0 };
  function count(layer: Layer, x: number, y: number, code: number) {
    if (distance([x, y]) > 100) return;
    counts[layer.kind]++;
    if (layer.kind === 'cctv' && label(layer, code).includes('생활방범')) counts.security++;
    if (layer.kind === 'signal' && label(layer, code).includes('보행 신호')) counts.pedestrian++;
  }
  for (const cell of cells) forCell(grid.layers, cell, count);
  return counts;
}
