// Local pairwise preference model. Only a numeric summary ever enters this module.
export type Candidate = {
  seconds: number;
  sidewalk: number | null;
  help: number | null;
  security: number | null;
};
export const features = ["speed", "sidewalk", "help", "security"] as const;
type Feature = (typeof features)[number];
type Weights = Record<Feature, number>;
export type Sample = {
  choice: number;
  score: number;
  reason: string;
  candidates?: Candidate[];
};
export const threshold = 3;
export const reasons = [
  "불편 없음",
  "인도가 불편했어요",
  "어두웠어요",
  "도움 시설이 적었어요",
  "너무 오래 걸렸어요",
];
const correction: Partial<Record<number, Feature>> = {
  1: "sidewalk",
  3: "help",
  4: "speed",
};
export function snapshot(rows: Candidate[]) {
  return rows.map(({ seconds, sidewalk, help, security }) => ({
    seconds: Math.round(seconds),
    sidewalk,
    help,
    security,
  }));
}
function value(row: Candidate, k: Feature) {
  return k === "speed" ? -row.seconds : row[k];
}
function differences(rows: Candidate[]) {
  return features.filter((k) => {
    const vs = rows.map((r) => value(r, k));
    return vs.every(Number.isFinite) && new Set(vs).size > 1;
  });
}
function contrast(a: Candidate, b: Candidate, k: Feature) {
  const scale = { speed: 120, help: 4, security: 8, sidewalk: 150 };
  return Math.tanh((value(a, k)! - value(b, k)!) / scale[k]);
}
export function train(history: Sample[]) {
  const weights: Weights = { speed: 0.12, sidewalk: 0, help: 0, security: 0 };
  let count = 0;
  for (const sample of [...history].reverse()) {
    const { choice, score, reason, candidates: rows } = sample;
    if (
      !rows ||
      !Array.isArray(rows) ||
      rows.length < 2 ||
      rows.length > 3 ||
      !rows[choice - 1] ||
      !Number.isInteger(choice) ||
      !Number.isInteger(score) ||
      score < 1 ||
      score > 5 ||
      !rows.every(
        (r) =>
          r &&
          Number.isFinite(r.seconds) &&
          r.seconds > 0 &&
          features
            .slice(1)
            .every((k) => value(r, k) === null || Number.isFinite(value(r, k))),
      )
    )
      continue;
    const keys = differences(rows);
    if (!keys.length) continue;
    count++;
    const picked = rows[choice - 1],
      target = (score - 1) / 4;
    for (const other of rows) {
      if (other === picked) continue;
      const margin = keys.reduce(
        (s, k) => s + weights[k] * contrast(picked, other, k),
        0,
      );
      const error = target - 1 / (1 + Math.exp(-margin));
      for (const k of keys) {
        const gradient = error * contrast(picked, other, k);
        weights[k] = Math.max(
          0,
          Math.min(3, weights[k] + (0.65 * gradient) / (rows.length - 1)),
        );
      }
    }
    const need = correction[reasons.indexOf(reason)];
    if (need && keys.includes(need))
      weights[need] = Math.min(3, weights[need] + 0.35);
  }
  return { count, weights };
}
export type Model = ReturnType<typeof train>;
// The caller supplies only routes within the time limit, sorted fastest first.
export function personalize<T extends Candidate>(
  rows: T[],
  priority: Feature | "light",
  model: Model,
  enabled: boolean,
  context?: (r: T) => number,
) {
  const first = rows[0];
  const highest =
    priority === "light"
      ? null
      : Math.max(...rows.map((r) => value(r, priority) ?? -Infinity));
  const tied =
    priority === "light" || highest === -Infinity
      ? rows
      : rows.filter((r) => value(r, priority) === highest);
  const baseline = context
    ? tied.reduce((a, b) => (context(b) > context(a) ? b : a), tied[0] ?? first)
    : (tied[0] ?? first);
  const keys = differences(tied).filter((k) => model.weights[k] > 0);
  if (!enabled || model.count < threshold || !keys.length)
    return { pick: baseline, keys: [], baseline };
  const utility = (r: T) =>
    (context ? context(r) - context(baseline) : 0) +
    keys.reduce(
      (sum, k) => sum + model.weights[k] * contrast(r, baseline, k),
      0,
    );
  const pick = tied.reduce(
    (a, b) => (utility(b) > utility(a) ? b : a),
    baseline,
  );
  return {
    pick,
    keys: keys.sort((a, b) => model.weights[b] - model.weights[a]),
    baseline,
  };
}
