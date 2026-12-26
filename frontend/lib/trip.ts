import { createOngil, guidance, sampleRequest } from "./api-client";
import type {
  Recommendation,
  Preference,
  Route,
  InputRoute,
  Survey,
  Analysis,
  Segment,
} from "./api-types";
import { checkRoutes, validPoint } from "./walk";
export const questions = {
  avoid_dark: "어두운 골목을 피하고 싶어요",
  prefer_light: "가로등이 밝은 길이 좋아요",
  avoid_mixed: "차와 함께 걷는 길이 불편해요",
  prefer_sidewalk: "차도와 분리된 인도가 좋아요",
  avoid_crossing: "사고가 잦은 교차로를 피하고 싶어요",
  avoid_damage: "공사 중이거나 파손된 길을 피하고 싶어요",
};
export const light = sampleRequest().survey!;
export const sidewalk: Survey = {
  ...light,
  avoid_dark: 1,
  prefer_light: 1,
  avoid_mixed: 5,
  prefer_sidewalk: 5,
};
export type Source = "demo" | "live" | "file" | "test";
export const phoneDemo=process.env.NEXT_PUBLIC_PHONE_DEMO==='yes';
// 공개 체험판은 입력을 외부로 전송하지 않고 A의 설문 비중만 계산한다.
export function phonePreference(s:Survey):Preference{
  const baseline=[.35,.30,.20,.15];
  const scores=[((s.avoid_dark??3.5)+(s.prefer_light??3.5))/2,((s.avoid_mixed??3)+(s.prefer_sidewalk??3))/2,s.avoid_crossing??2,s.avoid_damage??1.5];
  const sum=scores.reduce((a,b)=>a+b,0);
  const excess=scores.map((score,i)=>Math.max(0,baseline[i]*.25+score/sum*.75-.05));
  const total=excess.reduce((a,b)=>a+b,0);
  const values=excess.map(v=>+(.05+.8*v/total).toFixed(6));
  values[values.indexOf(Math.max(...values))]+=1-values.reduce((a,b)=>a+b,0);
  const [light,sidewalk,traffic,report]=values;
  const {max_detour_minutes=3,...answers}=s;
  return {weights:{light,sidewalk,traffic,report},answers:answers as Preference['answers'],max_detour_minutes,origin:'survey',model_used:false};
}
export const client = (token: string) =>
  createOngil({
    mode: "server",
    get origin() {
      return window.location.origin;
    },
    getToken: async () => token || null,
  });
export function checkAnalysis(data: Analysis, id: string) {
  if (
    !data ||
    data.route_id !== id ||
    !Array.isArray(data.segments) ||
    !data.segments.length ||
    data.segments.some(
      (s) =>
        !s?.geometry?.coordinates?.every(validPoint) ||
        !Number.isFinite(s.length_m) ||
        s.length_m <= 0 ||
        !Number.isFinite(s.coverage) ||
        s.coverage < 0 ||
        s.coverage > 1 ||
        !s.factors ||
        typeof s.reason !== "string" ||
        typeof s.blocked !== "boolean" ||
        (s.coverage < 0.6 && s.risk_score !== null),
    )
  )
    throw Error("구간 정보가 비어 있거나 올바르지 않아요.");
  guidance(data as Route);
}
// A의 고정된 두 합성 경로만 사용. 실시간 관측값이나 학습 모델을 대체하지 않는다.
async function simulate(pref: Preference) {
  const result = await createOngil({ mode: "sample" }).recommend(
    sampleRequest(),
  );
  const [east, west] = result.routes;
  result.max_detour_minutes = pref.max_detour_minutes;
  if (pref.max_detour_minutes === 0) {
    west.excluded_reason = "우회 시간 초과";
    west.suitability = east.suitability = null;
    result.recommendations.LOWEST_RISK = result.recommendations.PERSONALIZED =
      "east";
    result.method = "only_eligible";
    result.reason = "추가 시간 0분 조건을 만족하는 동쪽 길만 추천해요.";
    return result;
  }
  const { light, sidewalk, traffic, report } = pref.weights;
  const weights = [light, sidewalk, traffic, report];
  const keys: (keyof Segment["factors"])[] = [
    "light",
    "sidewalk",
    "accident",
    "report",
  ];
  const risks = (r: Route) =>
    keys.map(
      (k) =>
        r.segments.reduce((total, s) => total + s.length_m * s.factors[k]!, 0) /
        r.distance_m,
    );
  const cost = (r: Route) =>
    risks(r).reduce(
      (t, v, i) => t + (v * weights[i]) / 20,
      r.duration_minutes / 4,
    );
  east.suitability = 100 / (1 + Math.exp(cost(east) - cost(west)));
  west.suitability = 100 - east.suitability;
  const [pick, other] =
    east.suitability >= west.suitability ? [east, west] : [west, east];
  result.recommendations.PERSONALIZED = pick.route_id;
  const changes = risks(other).map((v, i) => v - risks(pick)[i]);
  const impact = changes.map((v, i) => v * weights[i]);
  const k = impact.indexOf(Math.max(...impact));
  result.reason = `${pick === east ? "동쪽 길은 30초 덜" : "서쪽 길은 30초 더"} 걸리고, ${["조명 부족", "보행 공간", "교통", "제보"][k]} 위험 지수가 ${changes[k].toFixed(2)}점 낮아요.`;
  return result;
}
export async function compare(
  api: ReturnType<typeof client>,
  source: Source,
  routes: InputRoute[],
  survey: Survey,
  save: boolean,
): Promise<Recommendation> {
  checkRoutes(routes);
  const sample = source === "test" || source === "demo";
  const input = {
    routes,
    is_sample: sample,
    at: sample ? sampleRequest().at : new Date().toISOString(),
    ...(save ? { save_for_30_days: true } : { survey }),
  };
  const result =
    source === "demo"
      ? await simulate(phoneDemo?phonePreference(survey):await api.preview(survey))
      : await api.recommend(input);
  if (
    !result.routes.length ||
    !result.recommendations ||
    typeof result.reason !== "string" ||
    !["FASTEST", "LOWEST_RISK", "PERSONALIZED"].every(
      (k) => k in result.recommendations,
    )
  )
    throw Error("추천 결과를 다시 확인해 주세요.");
  for (const candidate of routes) {
    const route = result.routes.find((r) => r.route_id === candidate.route_id)!;
    checkAnalysis(route, candidate.route_id);
    if (
      !Number.isInteger(route.candidate_number) ||
      route.candidate_number < 1 ||
      route.candidate_number > 3 ||
      !Number.isFinite(route.duration_minutes) ||
      !Number.isFinite(route.distance_m) ||
      (route.risk_score !== null && !Number.isFinite(route.risk_score))
    )
      throw Error("경로 정보가 올바르지 않아요.");
  }
  if (save && result.recommendations.PERSONALIZED && !result.event_id)
    throw Error("저장 여부를 확인할 수 없어요. 기록을 확인해 주세요.");
  return result;
}
export function nameOf(r: Route) {
  return r.route_id === "west"
    ? "서쪽 길"
    : r.route_id === "east"
      ? "동쪽 길"
      : `도보 ${r.candidate_number}`;
}
export function duration(m: number) {
  const s = Math.round(m * 60);
  return `${s >= 60 ? Math.floor(s / 60) + "분 " : ""}${s % 60 || !s ? (s % 60) + "초" : ""}`.trim();
}
