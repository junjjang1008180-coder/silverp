import type { Point } from "./api-types";
export type Piece = {
  a: Point;
  b: Point;
  start: number;
  end: number;
  part: number;
  edge: number;
};
// Both the server and the map cut at the same cumulative path distances.
export function splitLine(line: Point[], maxMeters = 105001) {
  const pieces: Piece[] = [];
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    const length =
      111195 * Math.hypot(dx * Math.cos(((a[1] + b[1]) * Math.PI) / 360), dy);
    if (!length) continue;
    const end = total + length;
    if (end > maxMeters) throw new RangeError();
    let start = total,
      from = a;
    while (start < end) {
      const part = Math.floor(start / 50),
        stop = Math.min(end, (part + 1) * 50),
        t = (stop - total) / length;
      const to: Point = stop === end ? b : [a[0] + t * dx, a[1] + t * dy];
      pieces.push({ a: from, b: to, start, end: stop, part, edge: i - 1 });
      from = to;
      start = stop;
    }
    total = end;
  }
  return { pieces, total };
}

// Complement of the union of 30m lamp footprints. Unknown intervals break a gap.
export function longestGap(total: number, blocked: [number, number][]) {
  let cursor = 0,
    start = 0,
    length = 0;
  for (const [a, b] of [...blocked, [total, total]].sort(
    (x, y) => x[0] - y[0],
  )) {
    if (a - cursor > length) {
      start = cursor;
      length = a - cursor;
    }
    cursor = Math.max(cursor, b);
  }
  return { start: Math.round(start), length: Math.round(length) };
}
