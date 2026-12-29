import type { Point } from "./api-types";
import { meters, nationalLimits, validPoint } from "./walk";

export type Fix = { point: Point; accuracy: number; heading: number | null };
export type Cue = {
  turnIndex?: number;
  kind: "straight" | "left" | "right" | "back" | "arrived" | "off" | "reverse";
  text: string;
  distance: number;
  remaining: number;
};
const inside = (p: Point) =>
  validPoint(p) && p[0] >= 124 && p[0] <= 132 && p[1] >= 33 && p[1] <= 38.7;
const angle = (a: Point, b: Point) =>
  (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) *
    180) /
  Math.PI;
const delta = (a: number, b: number) => ((b - a + 540) % 360) - 180;

// Fixed precision deltas keep the route in the fragment, never in the HTTP request.
export function encodeLine(line: Point[]) {
  const bytes: number[] = [],
    last = [0, 0];
  for (const p of line)
    p.forEach((v, i) => {
      const n = Math.round(v * 1e5),
        d = n - last[i];
      last[i] = n;
      let u = d < 0 ? -2 * d - 1 : 2 * d;
      while (u >= 128) {
        bytes.push((u & 127) | 128);
        u >>>= 7;
      }
      bytes.push(u);
    });
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.slice(i, i + 8192));
  return btoa(raw)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decodeLine(token: string, target: 'browser' | 'apple' = 'browser'): Point[] {
  // The installed Apple app still enforces the original link limits. A pair of
  // coordinates uses at most 8 bytes before base64 encoding.
  const apple = target === 'apple';
  const maxPoints = apple ? 2500 : nationalLimits.points;
  const maxChars = apple ? 32000 : Math.ceil(maxPoints * 8 / 3) * 4;
  if (token.length < 4 || token.length > maxChars || !/^[A-Za-z0-9_-]+$/.test(token)) return [];
  try {
    const bytes = atob(token.replaceAll("-", "+").replaceAll("_", "/"));
    let at = 0,
      total = 0;
    function next() {
      let n = 0;
      for (let i = 0; i < 4; i++) {
        if (at >= bytes.length) throw Error();
        const b = bytes.charCodeAt(at++);
        n += (b & 127) * 2 ** (7 * i);
        if (b < 128) return n % 2 ? -(n + 1) / 2 : n / 2;
      }
      throw Error();
    }
    const line: Point[] = [];
    let x = 0,
      y = 0;
    while (at < bytes.length) {
      x += next();
      y += next();
      const p: Point = [x / 1e5, y / 1e5];
      if (!inside(p) || line.length >= maxPoints) return [];
      if (line.length) total += meters(line[line.length - 1], p);
      line.push(p);
    }
    return total > 5 && total < (apple ? 102000 : nationalLimits.meters * 1.02) ? line : [];
  } catch {
    return [];
  }
}

export type TurnCursor = { index?: number; passed: number };
export function directions(line: Point[], fix: Fix, cursor?: TurnCursor): Cue {
  let best = Infinity,
    along = 0,
    seg = 0;
  const dist = [0],
    scale = Math.cos((fix.point[1] * Math.PI) / 180);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      len = meters(a, b);
    dist.push(dist[i - 1] + len);
    if (len < 0.01) continue;
    const dx = (b[0] - a[0]) * scale,
      dy = b[1] - a[1],
      ax = (fix.point[0] - a[0]) * scale,
      ay = fix.point[1] - a[1];
    const t = Math.max(
      0,
      Math.min(1, (ax * dx + ay * dy) / (dx * dx + dy * dy)),
    );
    const offset = Math.hypot(ax - t * dx, ay - t * dy) * 111195;
    if (offset < best) {
      best = offset;
      along = dist[i - 1] + len * t;
      seg = i - 1;
    }
  }
  const remaining = Math.round(dist.at(-1)! - along);
  if (best > Math.max(18, fix.accuracy * 1.4)) {
    if (cursor) cursor.passed = 0;
    return {
      kind: "off",
      text: "경로 이탈",
      distance: Math.round(best),
      remaining,
    };
  }
  if (
    remaining <= 12 &&
    fix.accuracy <= 15 &&
    meters(fix.point, line.at(-1)!) <= 14
  )
    return {
      kind: "arrived",
      text: "도착 지점 근처",
      distance: 0,
      remaining: 0,
    };
  if (
    fix.heading !== null &&
    Math.abs(delta(fix.heading, angle(line[seg], line[seg + 1]))) > 130 &&
    remaining > 20
  ) {
    if (cursor) cursor.passed = 0;
    return { kind: "reverse", text: "진행 방향 확인", distance: 0, remaining };
  }
  // Only GPS supplies a cursor. Replay can seek freely in either direction.
  for (let i = cursor ? cursor.index ?? 1 : seg + 1; i < line.length - 1; i++) {
    if (cursor ? cursor.index === undefined && dist[i] < along - 8 : dist[i] < along + 1) continue;
    let a = i - 1,
      b = i + 1;
    while (a > 0 && dist[i] - dist[a] < 9) a--;
    while (b < line.length - 1 && dist[b] - dist[i] < 9) b++;
    if (dist[i] - dist[a] < 3 || dist[b] - dist[i] < 3) continue;
    const turn = delta(angle(line[a], line[i]), angle(line[i], line[b]));
    if (Math.abs(turn) < 42) continue;
    if (cursor) {
      cursor.index = i;
      cursor.passed = along - dist[i] >= 8 ? cursor.passed + 1 : 0;
      if (cursor.passed >= 3) {
        cursor.passed = 0;
        cursor.index = i + 1;
        continue;
      }
    }
    const kind = Math.abs(turn) > 148 ? "back" : turn > 0 ? "right" : "left";
    return {
      kind,
      turnIndex: i,
      text:
        kind === "back"
          ? "방향 전환"
          : kind === "right"
            ? "오른쪽으로"
            : "왼쪽으로",
      distance: Math.max(0, Math.round(dist[i] - along)),
      remaining,
    };
  }
  if (cursor) cursor.index = line.length - 1;
  return {
    kind: "straight",
    text: "경로 따라 직진",
    distance: remaining,
    remaining,
  };
}
