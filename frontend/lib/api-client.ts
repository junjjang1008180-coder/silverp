import request from "./sample-request.json";
import response from "./sample-response.json";
import type {
  AnalyzeRequest,
  Analysis,
  Change,
  Feedback,
  History,
  Notice,
  Point,
  Preference,
  Recommendation,
  RecommendRequest,
  Route,
  Segment,
  Survey,
} from "./api-types";

export const sampleRequest = (): RecommendRequest =>
  structuredClone(request) as RecommendRequest;
export class OngilError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
type Config =
  | { mode: "sample" }
  | { mode: "server"; origin: string; getToken?: () => Promise<string | null> };

export function createOngil(config: Config) {
  async function send<T>(
    method: string,
    path: string,
    body?: unknown,
    auth: "required" | "optional" | "none" = "required",
  ): Promise<T> {
    if (config.mode === "sample")
      throw new OngilError(
        0,
        "SAMPLE_ONLY",
        "고정 예시에서는 조회와 저장을 사용할 수 없어요.",
      );
    const base = new URL(config.origin);
    if (
      base.username ||
      base.password ||
      base.pathname !== "/" ||
      base.search ||
      base.hash ||
      !(
        base.protocol === "https:" ||
        (base.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(base.hostname))
      )
    )
      throw new Error("로디로드 주소 설정을 확인해 주세요.");
    const token = auth === "none" ? null : await config.getToken?.();
    if (!token && auth === "required")
      throw new OngilError(401, "AUTH_REQUIRED", "먼저 로그인해 주세요.");
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 45000);
    try {
      const result = await fetch(base.origin + "/api/v1/" + path, {
        method,
        headers,
        body: JSON.stringify(body),
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
      });
      const data = await result.json().catch(() => null);
      if (!data || typeof data !== "object")
        throw new OngilError(
          result.status,
          "EMPTY",
          "응답이 비어 있어요. 잠시 후 다시 시도해 주세요.",
        );
      if (!result.ok)
        throw new OngilError(
          result.status,
          data.error?.code ?? "HTTP_ERROR",
          data.error?.message ?? "요청을 처리하지 못했어요.",
        );
      return data as T;
    } catch (e) {
      if (e instanceof OngilError) throw e;
      if (controller.signal.aborted)
        throw new OngilError(
          0,
          "TIMEOUT",
          "요청 시간이 초과됐어요. 다시 시도해 주세요.",
        );
      throw new OngilError(0, "NETWORK", "연결 상태를 확인해 주세요.");
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async recommend(input: RecommendRequest): Promise<Recommendation> {
      if (config.mode === "sample") {
        if (JSON.stringify(input) !== JSON.stringify(request))
          throw new OngilError(
            0,
            "SAMPLE_ONLY",
            "고정 예시 요청만 사용할 수 있어요.",
          );
        return structuredClone(response) as Recommendation;
      }
      const data = await send<Recommendation>(
        "POST",
        "recommend",
        input,
        input.save_for_30_days ? "required" : "optional",
      );
      if (
        data.is_sample !== input.is_sample ||
        !Array.isArray(data.routes) ||
        data.routes.length !== input.routes.length ||
        input.routes.some(
          (r) =>
            data.routes.filter((t) => r.route_id === t.route_id).length !== 1,
        ) ||
        Object.values(data.recommendations).some(
          (id) =>
            id !== null &&
            !data.routes.some(
              (r) =>
                r.route_id === id &&
                !r.excluded_reason &&
                !r.blocked &&
                !r.major_hazard,
            ),
        )
      )
        throw new OngilError(0, "MISMATCH", "후보와 응답이 일치하지 않아요.");
      return data;
    },
    analyze: (body: AnalyzeRequest) =>
      send<Analysis & { at: string; is_sample: boolean }>(
        "POST",
        "analyze-route",
        body,
        "none",
      ),
    preview: (body: Survey) =>
      send<Preference>("POST", "preferences/preview", body, "none"),
    register: (body: Survey) => send<Preference>("POST", "preferences", body),
    preferences: () => send<Preference>("GET", "preferences/me"),
    update: (body: Survey) => send<Preference>("PUT", "preferences/me", body),
    complete: (event_id: string, chosen_candidate: number) =>
      send<{ event_id: string; completed: true }>("POST", "trips/complete", {
        event_id,
        chosen_candidate,
      }),
    feedback: (body: Feedback) =>
      send<Change & { changed: boolean }>("POST", "feedback", body),
    history: () => send<History>("GET", "preferences/history"),
    erase: () =>
      send<{ deleted_events: number; consent: false }>(
        "DELETE",
        "me/movement-history",
      ),
  };
}

function validPoint(p: Point) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
function notice(s: Segment): Notice | null {
  const base = {
    segment_id: s.segment_id,
    coordinates: s.geometry.coordinates[0],
  };
  if (s.blocked)
    return {
      ...base,
      type: "CLOSED",
      level: "STOP",
      message: "통행금지 구간이에요",
    };
  if (s.color === "GRAY")
    return {
      ...base,
      type: "UNKNOWN",
      level: "INFO",
      message: "이 구간은 정보가 부족해요",
    };
  const topics = [
    ["light", "DARK", "조명이 부족할 수 있어요"],
    ["sidewalk", "SIDEWALK", "차량 통행에 주의하세요"],
    ["accident", "TRAFFIC", "사고 다발지역 근처예요"],
    ["report", "REPORT", "확인된 제보가 있어요"],
  ] as const;
  const [key, type, message] = topics.reduce((a, b) =>
    (s.factors[b[0]] ?? -1) > (s.factors[a[0]] ?? -1) ? b : a,
  );
  const risk = s.factors[key] ?? 0;
  if (s.color === "GREEN" && risk < 60) return null;
  const level = s.color === "RED" ? "WARNING" : "CAUTION";
  return risk >= 30
    ? { ...base, type, message, level }
    : { ...base, type: "CAUTION", level, message: "주변을 살펴주세요" };
}

export function guidance(route: Route) {
  const palette = {
    GREEN: "#178250",
    YELLOW: "#E6A400",
    RED: "#CC3333",
    GRAY: "#777E89",
  };
  const seen = new Set<string>(),
    notices: Notice[] = [];
  const features = route.segments.map((s, i) => {
    const expected =
      s.risk_score === null
        ? "GRAY"
        : s.risk_score < 30
          ? "GREEN"
          : s.risk_score < 60
            ? "YELLOW"
            : "RED";
    if (
      !s.segment_id ||
      seen.has(s.segment_id) ||
      s.geometry.type !== "LineString" ||
      s.geometry.coordinates.length < 2 ||
      !s.geometry.coordinates.every(validPoint) ||
      s.color !== expected ||
      (s.risk_score !== null &&
        (!Number.isFinite(s.risk_score) ||
          s.risk_score < 0 ||
          s.risk_score > 100))
    )
      throw new OngilError(0, "MISMATCH", "구간 자료를 확인해 주세요.");
    seen.add(s.segment_id);
    const n = notice(s);
    if (n) notices.push(n);
    return {
      type: "Feature" as const,
      geometry: s.geometry,
      properties: {
        route_id: route.route_id,
        segment_id: s.segment_id,
        segment_seq: i + 1,
        color: s.color,
        stroke: palette[s.color],
        blocked: s.blocked,
        reason: s.reason,
      },
    };
  });
  const canNavigate =
    features.length > 0 &&
    !route.blocked &&
    !route.major_hazard &&
    route.excluded_reason === null &&
    !route.segments.some((s) => s.blocked);
  return {
    map: { type: "FeatureCollection" as const, features },
    notices,
    canNavigate,
  };
}
