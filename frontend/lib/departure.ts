// KST sunrise/sunset estimate for dates without forecast sunrise/sunset (NOAA solar equations).
export function sunlight(day: string, lat: number, lng: number) {
  const n =
    (Date.parse(day + "T00:00:00Z") -
      Date.parse(day.slice(0, 4) + "-01-01T00:00:00Z")) /
    86400000;
  const g = (2 * Math.PI * n) / 365,
    rad = Math.PI / 180;
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const noon = 720 + 540 - 4 * lng - eq,
    half =
      (4 *
        Math.acos(
          Math.cos(rad * 90.833) / Math.cos(lat * rad) / Math.cos(decl) -
            Math.tan(lat * rad) * Math.tan(decl),
        )) /
      rad;
  return [Math.round(noon - half), Math.round(noon + half)];
}
type ContextRow = {
  seconds: number;
  sidewalk: number | null;
  completeSidewalk: boolean;
  light: number | null;
  lamp?: { coverage: string; gap: { length: number } | null };
};
export function rankContext<T extends ContextRow>(
  rows: T[],
  night: boolean,
  harsh: boolean,
) {
  const fast = rows[0];
  const sidewalk = rows.every((r) => r.completeSidewalk && r.sidewalk !== null);
  const light = rows.every(
    (r) =>
      r.light !== null && r.lamp?.coverage === "full" && r.lamp.gap != null,
  );
  function score(r: T) {
    const time = Math.min(1, (r.seconds - fast.seconds) / 240);
    const walk = sidewalk ? Math.min(1, r.sidewalk! / 300) : 0;
    const density = light ? Math.min(1, r.light! / 4) : 0;
    const gap = light ? Math.min(1, r.lamp!.gap!.length / 300) : 0;
    return (
      -(harsh ? 1.75 : 0.45) * time +
      (harsh ? 1.15 : night ? 0.35 : 0.85) * walk +
      (night ? 0.65 : 0.08) * density -
      (night ? 0.65 : 0.08) * gap
    );
  }
  const best = rows.reduce((a, b) => (score(b) > score(a) ? b : a), fast);
  return { score, best, sidewalk, light };
}
