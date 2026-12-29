import { useState, useEffect, useMemo, useRef } from "react";
import { Sparkles, LampWallUp } from "lucide-react";
import type { LightResult } from "../server/streetlights";
import type { InputRoute, Point } from "../lib/api-types";
import { corridorDistance, meters, supportsAnalysis, travelDistance } from "../lib/walk";
import { routeCounts, type Grid } from "../lib/publicPoints";
import type { Facility } from "../lib/national";
import "./compare.css";
import { personalize, threshold, type Model } from "../lib/learning";
import { useDeparture } from "./Departure";
import { rankContext } from "../lib/departure";
import { rodi } from "../lib/rodi";

export const labels = {
  sidewalk: "인도 표시",
  speed: "빠른 길",
  help: "도움 시설",
  light: "밝은 길",
  security: "생활방범 CCTV",
};
export type Pref = { priority: keyof typeof labels; minutes: number };
type Edges = Record<string, string[]>;
export function tags(edges: Edges, a: Point, b: Point) {
  return (
    edges[
      [a, b]
        .map((p) => p.map((n) => n.toFixed(7)).join(","))
        .sort()
        .join("|")
    ] ?? []
  );
}
const pages = process.env.NEXT_PUBLIC_PAGES === 'yes';
async function ask(payload: {mode:string; text?:string}) {
  if (pages) {
    if (payload.mode === 'explain') return {focus:'time'};
    const {interpretWords} = await import('../server/coach');
    const text = payload.text?.trim() || '';
    const {matches, direct, minutes, capped, unsupported} = interpretWords(text);
    if (unsupported) return {priority:null, minutes, capped, unsupported};
    if (direct) return {priority:matches[0],minutes,capped};
    if (/^(최대\s*)?\d+\s*분(까지)?(\s*우회)?$/.test(text)) return {priority:null,minutes,capped};
    throw Error('직접 선택해 주세요.');
  }
  const r = await fetch("/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(28500),
  });
  if (!r.ok) throw Error();
  return r.json();
}
type Controls = { pref: Pref; update: (p: Pref) => void };
export function Conditions({
  text, type,
  pref,
  update,
  onFeedback,
  effect,
}: {
  effect: string;
  pref: Pref;
  update: Controls["update"];
  text: string;
  type: (text: string) => void;
  onFeedback: (state: "error" | "success" | "offline" | "unsupported" | null) => void;
}) {
  const [unsupported, offer] = useState(false),
    [info, note] = useState(""),
    [busy, wait] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  function clearFeedback() {
    offer(false);
    onFeedback(null);
    note("");
  }
  async function read() {
    if (busy) return;
    if (!text.trim()) { note('원하는 조건을 입력하거나 아래에서 직접 골라 주세요.'); return; }
    wait(true);
    clearFeedback();
    try {
      if (!navigator.onLine) throw new TypeError();
      const d = await ask({ mode: "interpret", text });
      if (!active.current) return;
      offer(!!d.unsupported);
      if (d.unsupported && d.minutes == null) {
        onFeedback("unsupported");
        note(
          "아직 지원하지 않는 조건이에요. 기존 설정을 유지했어요. 우선 조건을 직접 골라 주세요.",
        );
        return;
      }
      if (
        (!d.priority && d.minutes == null) ||
        (d.priority != null && !Object.hasOwn(labels, d.priority)) ||
        (d.minutes != null &&
          (!Number.isInteger(d.minutes) || d.minutes < 0 || d.minutes > 10))
      )
        throw Error();
      const next: Pref = {
        priority: d.priority ?? pref.priority,
        minutes: d.minutes ?? pref.minutes,
      };
      update(next);
      onFeedback("success");
      const priority = `${labels[next.priority]} 우선`;
      const limit = next.minutes
        ? `${next.minutes}분으로`
        : "0분(우회 없이)으로";
      const result =
        d.priority == null
          ? `우회 시간만 ${limit} 바꿨어요. 우선 조건은 직접 골라 주세요.`
          : d.minutes == null
            ? `${priority}으로 바꿨어요. 우회 시간은 ${next.minutes ? `최대 +${next.minutes}분` : "0분"}으로 유지했어요.`
            : `${priority} · ${next.minutes ? `최대 +${next.minutes}분으로 바꿨어요.` : "우회하지 않도록 바꿨어요."}`;
      note(
        [
          d.unsupported ? "아직 지원하지 않는 조건이에요." : "",
          result,
          d.capped ? "최대 10분까지 가능해서 10분으로 맞췄어요." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      if (!active.current) return;
      if (!navigator.onLine || error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError")) {
        onFeedback("offline");
        note("인터넷 연결을 확인한 뒤 다시 시도해 주세요. 기존 설정은 유지했어요.");
        return;
      }
      onFeedback("error");
      note(
        "조건을 해석하지 못해 기존 설정을 유지했어요. 아래에서 직접 골라 주세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="criteria">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void read();
        }}
      >
        <input
          name="preference"
          autoComplete="off"
          aria-label="원하는 귀갓길"
          maxLength={150}
          value={text}
          disabled={busy}
          onChange={(e) => {
            type(e.target.value);
            clearFeedback();
          }}
          placeholder="3분 돌아가도 인도로 걷고 싶어…"
        />
        <button disabled={busy}>
          <Sparkles size={15} />
          {busy ? "읽는 중…" : pages ? '조건 적용' : "AI 적용"}
        </button>
      </form>
      {pages ? <p>여기서는 밝은 길, 인도, 우회 시간 등 정해진 표현을 읽어요. <a href="https://ongil-walk-test-app.baze.cloud/" target="_blank" rel="noreferrer">AI 지원 버전 열기</a></p> : text && !info && <p>AI에 이 문장만 보내요. 주소나 이름은 빼 주세요.</p>}
      {busy && <p role="status">조건을 확인하고 있어요. 끝나면 다시 바꿀 수 있어요.</p>}
      {info && <p role="status">{info}</p>}
      {unsupported && <div className="supportedChoices">{Object.entries(labels).map(([key,label]) =>
        <button key={key} onClick={() => { clearFeedback(); update({...pref,priority:key as Pref['priority']}); note(`${label} 우선으로 바꿨어요.`); }}>{label}</button>)}</div>}
      <div>
        <select
          aria-label="우선 조건"
          disabled={busy}
          value={pref.priority}
          onChange={(e) => {
            clearFeedback();
            update({ ...pref, priority: e.target.value as Pref["priority"] });
          }}
        >
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v} 우선
            </option>
          ))}
        </select>
        <select
          aria-label="허용 우회 시간"
          disabled={busy}
          value={pref.minutes}
          onChange={(e) => {
            clearFeedback();
            update({ ...pref, minutes: +e.target.value });
          }}
        >
          {Array.from({ length: 11 }, (_, i) => (
            <option key={i} value={i}>
              {i ? `최대 +${i}분` : "우회 없이"}
            </option>
          ))}
        </select>
      </div>
      <p className="effect" role="status">{effect}</p>
    </div>
  );
}
export function useEvidence(
  routes: InputRoute[],
  items: Facility[],
  grid?: Grid | null,
) {
  const [edges, load] = useState<Edges>({});
  const [lighting, showLights] = useState<{
    routes: InputRoute[];
    results: (LightResult | undefined)[] | null;
  }>();
  const [attempt, retry] = useState(0);
  const detailed = useMemo(() => routes.map(supportsAnalysis), [routes]);
  useEffect(() => {
    const supported = routes.filter((_, i) => detailed[i]);
    if (!supported.length) return;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 15000);
    let active = true;
    const request = {
      method: "POST",
      signal: abort.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        supported.map((r) => ({
          line: r.geometry.coordinates,
          distance: r.distance_m,
        })),
      ),
    };
    (pages ? import('../lib/pagesData').then(m=>m.localLights(request.body,abort.signal)) : fetch('/streetlights', request))
      .then(async (response) => {
        if (!response.ok) throw Error();
        const results = await response.json();
        if (!Array.isArray(results) || results.length !== supported.length)
          throw Error();
        if (active) {
          let next = 0;
          showLights({ routes, results: detailed.map(ok => ok ? results[next++] : undefined) });
        }
      })
      .catch(() => {
        if (active) showLights({ routes, results: null });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      abort.abort();
    };
  }, [routes, detailed, attempt]);
  useEffect(() => {
    fetch("./context.json")
      .then((r) => r.json())
      .then((d) => load(d.edges ?? {}))
      .catch(() => {});
  }, []);
  const surroundings = useMemo(() => routes.map(({ geometry }) => {
    const distance = corridorDistance(geometry.coordinates, 100);
    return items.filter(([, x, y]) => distance([x, y]) <= 100);
  }), [routes, items]);
  const counts = useMemo(() => routes.map(r =>
    grid ? routeCounts(grid, r.geometry.coordinates) : null), [routes, grid]);
  const rows = useMemo(
    () =>
      routes.map((r, i) => {
        const line = r.geometry.coordinates;
        let sidewalk = 0,
          completeSidewalk = detailed[i];
        for (let j = 1; detailed[i] && j < line.length; j++)
          if (tags(edges, line[j - 1], line[j]).includes("sidewalk"))
            sidewalk += meters(line[j - 1], line[j]);
          else if (meters(line[j - 1], line[j]) > 0) completeSidewalk = false;
        return {
          i,
          detailed: detailed[i],
          seconds: r.duration_minutes * 60,
          d: Math.round(r.distance_m),
          sidewalk: Math.round(sidewalk) || null,
          completeSidewalk,
          help: items.length ? surroundings[i].length : null,
          security: grid?.base ? counts[i]?.security ?? null : null,
        };
      }),
    [routes, detailed, items.length, surroundings, counts, grid, edges],
  );
  const results = lighting?.routes === routes ? lighting.results : undefined;
  const measured = rows.map((r, i) => ({
    ...r,
    lamp: results?.[i],
    light: results?.[i]?.coverage === "full" ? results[i].density : null,
  }));
  return {
    rows: measured,
    surroundings,
    counts,
    edges,
    lightError: results === null,
    retryLights: () => {
      showLights(undefined);
      retry((n) => n + 1);
    },
  };
}
type Row = ReturnType<typeof useEvidence>["rows"][number];
const density = (value: number) =>
  value > 0 && value < 0.005 ? "0.01 미만" : value.toFixed(2);
function Lighting({
  rows,
  failed,
  retry,
}: {
  rows: Row[];
  failed: boolean;
  retry: () => void;
}) {
  const partial = rows.some((r) => r.lamp?.coverage === "partial");
  return (
    <section className="lighting" aria-label="경로별 야간 조명 점수">
      <div className="lampTitle">
        <LampWallUp size={19} aria-hidden="true" />
        <b>야간 조명 점수</b>
        <span>100m당 개수</span>
      </div>
      <div aria-live="polite">
        {rows.some(r => !r.detailed) && <p>
          {rows.filter(r => !r.detailed).map(r => `${r.i + 1}번`).join('·')} 길은 야간 조명 분석 범위를 넘어요. 100km 이내의 짧은 구간으로 나눠서 확인해 주세요.
        </p>}
        {!rows.some(r => r.detailed) ? null : failed ? (
          <p>
            야간 조명 정보를 불러오지 못했어요. <button onClick={retry}>다시 조회</button>
          </p>
        ) : !rows.some(r => r.lamp) ? (
          <p>경로 양쪽 30m를 확인하고 있어요…</p>
        ) : (
          rows.map(
            ({ lamp, i }) =>
              lamp && (
                <div className="lampRow" key={i}>
                  <span>{i + 1}번 길</span>
                  {lamp.coverage === "none" ? (
                    <span className="noLamp">데이터 없음</span>
                  ) : (
                    <>
                      <span>
                        {lamp.coverage === "partial"
                          ? "확인된 조명"
                          : "조명"}{" "}
                        {lamp.count?.toLocaleString("ko-KR")}개
                      </span>
                      <strong>
                        {lamp.density === null
                          ? "데이터 없음"
                          : `${density(lamp.density)}개`}
                      </strong>
                    </>
                  )}
                  {lamp.coverage === "partial" && lamp.density !== null && (
                    <small>일부 구간 데이터 없음 · 참고값</small>
                  )}
                </div>
              ),
          )
        )}
      </div>
      {partial &&
        rows.some(
          (r) => r.lamp?.coverage === "partial" && r.lamp.density === null,
        ) && <p>일부 구간 데이터 없음 · 전체 야간 조명 점수를 계산할 수 없어요.</p>}
      <details>
        <summary>계산 기준과 자료 범위</summary>
        <p>
          야간 조명 점수는 공공데이터에 등록된 보안등 수를 기준으로 해요.
          경로 양쪽 30m 안에 있는 조명 수를 경로 길이(m)로 나누고 100을 곱해요.
          전체 경로에서는 같은 조명을 한 번만 세요. 구간별 개수는 겹쳐 셀 수 있어 합계와 다를 수 있어요.
          실제 밝기나 조명이 켜져 있는지는 알 수 없어요.
        </p>
        <p>
          서울 중구·용산구·송파구, 부산 동구·기장군, 동해시·무주군·이천시의 제공
          자료예요. 자료 지역의 0개는 등록된 조명이 경로 주변에 없다는
          뜻이에요.
        </p>
        {partial && (
          <p>
            경계에 걸친 길은 확인된 개수를 전체 경로 길이로 나눈 참고값이에요.
            등록된 조명이 없으면 점수를 매기지 않아요. 일부 구간만 확인된 길은
            야간 조명 순위에서 제외해요.
          </p>
        )}
        <p>
          자료 범위는{" "}
          <a href="https://sgis.kostat.go.kr" target="_blank" rel="noreferrer">
            통계청 통계지리정보서비스(SGIS)
          </a>{" "}
          공공누리 제1유형 행정동 경계를{" "}
          <a
            href="https://github.com/vuski/admdongkor"
            target="_blank"
            rel="noreferrer"
          >
            vuski/admdongkor
          </a>
          가 가공한 자료(
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY 4.0
          </a>
          )를 시군구 단위로 합쳐 추정해요.
        </p>
      </details>
    </section>
  );
}
const fmt = (v: number | null, u: string) => (v === null ? "정보 없음" : v + u);
export function time(sec: number) {
  const s = Math.round(sec);
  if (s >= 3600) {
    const minutes = Math.round(s / 60);
    return `${Math.floor(minutes / 60)}시간` + (minutes % 60 ? ` ${minutes % 60}분` : '');
  }
  return (
    (s >= 60 ? Math.floor(s / 60) + "분 " : "") +
      (s % 60 ? (s % 60) + "초" : "") || "0초"
  );
}
// What the chosen condition will do, before any route exists.
export function describe({ priority, minutes }: Pref) {
  if (priority === "speed") return "길을 찾으면 가장 빨리 도착하는 길을 추천해요. 빠른 길 우선에서는 우회 시간을 쓰지 않아요.";
  if (!minutes) return `우회 없이를 고르면 가장 빠른 길만 추천해요. ${labels[priority]} 조건을 반영하려면 우회 시간을 늘려 주세요.`;
  const best = {
    sidewalk: "인도 표시가 가장 긴 길",
    help: "100m 안에 편의점·경찰·소방 시설이 가장 많은 길",
    security: "100m 안에 생활방범 CCTV가 가장 많은 길",
    light: "100m당 등록된 조명이 가장 많은 길",
  }[priority];
  return `길을 찾으면 가장 빠른 길보다 최대 ${minutes}분 더 걸리는 길까지 비교해서, ${best}을 추천해요.`;
}
// The chosen condition's value for one candidate, shown on its card.
export function criterion(r: Row, { priority, minutes }: Pref, fastest: number, pending: boolean) {
  const extra = r.seconds - fastest;
  const value =
    priority === "speed"
      ? ""
      : priority === "sidewalk"
        ? r.sidewalk === null ? "인도 정보 없음" : `인도 표시 ${r.sidewalk.toLocaleString("ko-KR")}m`
        : priority === "help"
          ? r.help === null ? "도움 시설 자료 없음" : `도움 시설 ${r.help}곳`
          : priority === "security"
            ? r.security === null ? "CCTV 자료 없음" : `생활방범 CCTV ${r.security}곳`
            : r.light !== null
              ? `조명 100m당 ${density(r.light)}개`
              : pending && r.detailed ? "조명 확인 중" : r.lamp?.coverage === "partial" ? "조명 자료 일부" : "조명 자료 없음";
  const late = Math.round(extra) > 0
    ? `+${time(extra)}${priority !== "speed" && extra > minutes * 60 ? " · 허용 시간 초과" : ""}`
    : "";
  return [value, late].filter(Boolean).join(" · ");
}
export function recommend(
  rows: Row[],
  pref: Pref,
  model: Model,
  enabled: boolean,
  departure: ReturnType<typeof useDeparture>,
) {
  const sorted = [...rows].sort((a, b) => a.seconds - b.seconds),
    fast = sorted[0];
  const allowed = sorted.filter(
    (r) => r.seconds - fast.seconds <= pref.minutes * 60,
  );
  const { night, harsh } = departure;
  const maxLight = Math.max(...allowed.map((r) => r.light ?? -Infinity));
  const eligible =
    pref.priority === "light" && Number.isFinite(maxLight)
      ? allowed.filter((r) => r.light === maxLight)
      : allowed;
  const common = rankContext(sorted, night, harsh);
  const specific = rankContext(eligible, night, harsh);
  const env = common.best,
    {
      pick: mine,
      keys,
      baseline,
    } = personalize(eligible, pref.priority, model, enabled, specific.score),
    delta = Math.round(mine.seconds) - Math.round(fast.seconds);
  const priority = pref.priority;
  const measure = (r: Row) => (priority === "speed" ? null : r[priority]);
  const amount =
    measure(mine) === null
      ? null
      : priority === "light"
        ? `100m당 등록된 조명이 ${density(mine.light!)}개로`
        : priority === "sidewalk"
          ? `인도 표시가 ${mine.sidewalk!.toLocaleString("ko-KR")}m로`
          : `${priority === "help" ? "도움 시설이" : "생활방범 CCTV가"} ${measure(mine)}곳으로`;
  // Say a tie is a tie: "0곳으로 가장 많아요" reads as if the setting did something.
  const same = allowed.length > 1 && amount !== null && allowed.every((r) => measure(r) === measure(mine));
  const reason =
    rows.length === 1
      ? "찾을 수 있는 도보 경로가 하나예요."
      : priority === "speed"
        ? "가장 빨리 도착하는 길이에요."
        : allowed.length === 1
          ? pref.minutes
            ? `다른 길은 ${time(sorted[1].seconds - fast.seconds)} 이상 더 걸려서 최대 +${pref.minutes}분 안에 들지 않아요.`
            : "우회 없이 가는 조건이라 가장 빠른 길만 추천해요."
          : same
            ? `비교한 길 ${allowed.length}개 모두 ${amount} 같아요. ${mine === fast ? "그중 가장 빠른 길이에요." : "시간대와 확인된 주변 정보로 골랐어요."}`
            : amount
              ? `${amount} 가장 ${priority === "sidewalk" ? "길어요" : "많아요"}.`
              : mine === fast
                ? `${priority === "sidewalk" ? "인도" : priority === "light" ? "야간 조명" : labels[priority]} 정보가 부족해 가장 빠른 길을 추천해요.`
                : keys.length && baseline !== mine
                  ? "이전에 평가한 길의 선호를 반영했어요."
                  : "시간대와 확인된 주변 정보를 반영했어요.";
  return { fast, allowed, common, env, mine, keys, baseline, delta, reason };
}
export function Compare({
  departure,
  ranking,
  mapControls,
  rows,
  pref,
  select,
  index,
  samples,
  lightError,
  retryLights,
  enabled,
  model,
}: {
  rows: Row[];
  pref: Pref;
  mapControls: React.ReactNode;
  departure: ReturnType<typeof useDeparture>;
  ranking: ReturnType<typeof recommend>;
  select: (i: number) => void;
  index: number;
  samples: number;
  lightError: boolean;
  retryLights: () => void;
  enabled: boolean;
  model: Model;
}) {
  const [result, set] = useState({ id: "", text: "" });
  const { night, harsh, summary, control } = departure;
  const { fast, common, env, mine, keys, baseline, delta } = ranking;
  const data = {
      mode: "explain",
      ...pref,
      pick: mine.i,
      rows: rows.map((r) => [
        Math.round(r.seconds),
        r.d,
        r.sidewalk,
        r.security,
        r.help,
        r.light === null ? null : Number(r.light.toFixed(2)),
      ]),
    },
    id = JSON.stringify([data, night, summary]);
  async function explain() {
    if (result.id === id && result.text === "비교 중…") return;
    set({ id, text: "비교 중…" });
    try {
      // Long walks exceed the numeric range of the short-trip explanation service.
      const { focus } = rows.every(r => r.detailed) ? await ask(data) : { focus: 'time' };
      // The model can select a trade-off, never supply figures or prose.
      const say = rodi.explain;
      const key = pref.priority;
      const cameras = mine !== fast && fast.security != null && mine.security != null
        ? say.cameras(fast.security, mine.security) : '';
      const metric = key === 'speed' ? say.speed(time(mine.seconds))
        : key === 'light' ? (mine.light == null ? null : say.light(density(mine.light)))
        : key === 'security' && cameras ? cameras
        : mine[key] == null ? null : say[key](mine[key]);
      const reason = rows.length === 1 ? rodi.only : ranking.allowed.length === 1 ? rodi.limit
        : metric ? say.choice(mine.i + 1, metric) : mine === fast ? rodi.missing : rodi.context;
      const detail = focus === 'help' && key !== 'help' && mine.help != null && fast.help != null && mine.help < fast.help
        ? say.compare(labels.help, `${fast.help}곳`, `${mine.help}곳`)
        : delta > 0 ? say.extra(time(delta)) : key !== 'speed' && mine === fast && metric && ranking.allowed.length > 1 ? rodi.fastest : '';
      set({ id, text: [reason, key !== 'security' ? cameras : '', detail].filter(Boolean).join(' ') });
    } catch {
      set({ id, text: "AI 연결이 어려워요. 위의 수치로 직접 비교해 주세요." });
    }
  }
  const topShowsReason = mine.i === index;
  const missing = [
    !common.light && !(pref.priority === "light" && lightError) && "야간 조명",
    !common.sidewalk && "인도",
  ].filter(Boolean);
  return (
    <section className="compareBox">
      {control}
      <details className="recommendDetails">
        <summary>추천 기준 자세히 보기</summary>
        <strong>
          {rows.length === 1
            ? "찾은 길은 하나예요"
            : delta > 0
              ? `${time(delta)} 더 걸으면?`
              : mine === fast
                ? "내 조건도 가장 빠른 길과 같아요"
                : "예상 시간이 같은 길이에요"}
        </strong>
        {!topShowsReason && <p>{ranking.reason}</p>}
        {pref.priority === "sidewalk" &&
          mine.sidewalk !== null &&
          !mine.completeSidewalk && <p>인도가 일부 구간에만 표시돼 있어요.</p>}
        {pref.priority === "light" && lightError && (
          <p>야간 조명 정보를 불러오지 못해 점수에 반영하지 않았어요.</p>
        )}
        <p className="ctxWhy" aria-live="polite">
          {night
            ? "밤 · 등록된 조명이 많고 조명이 등록되지 않은 구간이 짧은 길"
            : "낮 · 인도 표시가 긴 길"}
          을 우선 비교해요.{" "}
          {harsh ? "날씨 때문에 짧은 시간과 인도 표시의 비중을 높였어요. " : ""}
          {missing.length > 0 &&
            `${missing.join("·")} 정보가 부족해 비교에서 뺐어요.`}
        </p>
        {enabled && (
          <p className="learnReason" role="status">
            {model.count < threshold
              ? `학습 준비 · ${model.count}/${threshold}건. 지금은 직접 고른 조건을 사용해요.`
              : keys.length
                ? `학습 ${model.count}건 · ${keys.map((k) => labels[k]).join("·")} 선호를 반영해 ${mine.i + 1}번 길을 추천해요. ${baseline === mine ? "기본 추천과 같아요." : `기본 추천은 ${baseline.i + 1}번 길이에요.`}`
                : `학습 ${model.count}건 · 우회 한도와 우선 조건을 적용한 뒤 학습으로 구분할 후보가 없어요.`}
          </p>
        )}
        {rows.length > 1 && (
          <div className="picks">
            {["가장 빠른 길", "환경 기준", "내 조건"].map((name, k) => {
              const r = [fast, env, mine][k];
              return (
                <button
                  key={name}
                  aria-pressed={r.i === index}
                  onClick={() => select(r.i)}
                >
                  {name}
                  <b>{r.i + 1}번 길</b>
                  {time(r.seconds)}
                </button>
              );
            })}
          </div>
        )}
        {mine !== fast && (
          <p>
            빠른 길 → 내 조건
            <br />
            거리 {travelDistance(fast.d)} → {travelDistance(mine.d)} · 인도 {fmt(fast.sidewalk, "m")} →{" "}
            {fmt(mine.sidewalk, "m")}
            <br />
            생활방범 CCTV {fmt(fast.security, "곳")} →{" "}
            {fmt(mine.security, "곳")} · 도움 시설 {fmt(fast.help, "곳")} →{" "}
            {fmt(mine.help, "곳")}
          </p>
        )}
        <p>
          환경 기준은 모든 길을 비교해요. 내 조건은 우회 한도와 직접 고른 항목이
          먼저예요. 정보가 없어도 실제로 인도가 있을 수 있어요.
        </p>
      </details>
      {mapControls}
      <details className="scores">
        <summary>야간 조명 분석표와 계산 기준</summary>
        <Lighting rows={rows} failed={lightError} retry={retryLights} />
      </details>
      <details>
        <summary>대회 비교표 · 내 평가 {samples}건</summary>
        <table>
          <thead>
            <tr>
              <th>경로</th>
              <th>거리</th>
              <th>인도</th>
              <th>방범</th>
              <th>도움</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.i}>
                <th>{r.i + 1}번</th>
                <td>{travelDistance(r.d)}</td>
                <td>{fmt(r.sidewalk, "m")}</td>
                <td>{fmt(r.security, "곳")}</td>
                <td>{fmt(r.help, "곳")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          방범은 생활방범 CCTV, 도움은 편의점·경찰·소방의 100m 내 등록
          지점이에요. 조도·사고 자료 부족으로 안전 등급은 없어요. 이 브라우저
          평가만 집계하며 자동 학습에 동의하고 저장한 비교 가능 평가만 학습해요.
        </p>
      </details>
      <button
        className="askWhy"
        aria-busy={result.id === id && result.text === "비교 중…"}
        onClick={explain}
      >
        <Sparkles size={15} /> 로디에게 추천 이유 듣기
      </button>
      {result.id === id && <p role="status">{result.text}</p>}
    </section>
  );
}
