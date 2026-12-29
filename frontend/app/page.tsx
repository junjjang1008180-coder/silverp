"use client";
import { phoneDemo } from "../lib/trip";
import { RouteContext } from "./RouteContext";
import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Route as Logo,
  CircleDot,
  MapPin,
  Footprints,
} from "lucide-react";
import Explorer from "./Explorer";
import { Mascot, Speech } from "./Mascot";
import { rodi } from "../lib/rodi";
import { WatchPage } from "./GpsGuide";
import type { Place } from "../lib/national";
import { restorePlanner, reusablePoints, tabKey } from "../lib/planner";
import type {Pref} from './Compare';
import SurveyPanel, { Scale } from "./SurveyPanel";
import { Cards, SegmentMap } from "./SegmentMap";
import Navigation from "./Navigation";
import { guidance, OngilError, sampleRequest } from "../lib/api-client";
import {
  compare,
  client,
  light,
  nameOf,
  duration,
  checkAnalysis,
  type Source,
} from "../lib/trip";
import type {
  InputRoute,
  Recommendation,
  Survey,
  Reason,
  Rating,
  Analysis,
} from "../lib/api-types";
import { readRoutes } from "../lib/walk";
import "./journey.css";

const titles = [
  "오늘도 편안한 귀갓길",
  "어떤 길이 편한가요?",
  "어디로 갈까요?",
  "귀갓길 비교",
  "집으로 가는 길",
  "귀갓길은 어땠나요?",
];
const reasons = {
  TOO_DARK: "어두움",
  NO_SIDEWALK: "인도 없음",
  HEAVY_TRAFFIC: "교통량",
  DANGEROUS_CROSSING: "위험한 교차로",
  ROAD_DAMAGE: "도로 파손",
  CONSTRUCTION: "공사",
  OTHER: "기타",
};
const modes = {
  demo: "가상 시연",
  live: "전국 길찾기",
  file: "등록한 길",
  test: "연결 시험",
};
function Stops() {
  return (
    <div className="stops">
      <div>
        <CircleDot size={19} />
        <span>출발</span>로디 도서관
      </div>
      <div>
        <MapPin size={20} />
        <span>도착</span>우리 집
      </div>
    </div>
  );
}
function errorMessage(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "연결에 실패했어요. 잠시 후 다시 시도해 주세요.";
}

function go(n: number) {
  window.location.hash = String(n);
}
export default function Home() {
  const [watchToken, setWatchToken] = useState<string | null>();
  const [plan] = useState(restorePlanner);
  const [pref, update] = useState<Pref>(plan.pref);
  const [drafts, write] = useState(plan.drafts);
  const [sentence, typeSentence] = useState(plan.sentence);
  const [step, setStep] = useState(0),
    [source, mode] = useState<Source>("live"),
    [survey, edit] = useState<Survey>(light);
  const [token, auth] = useState(""),
    [saved, stamp] = useState(""),
    [status, note] = useState(""),
    [consent, permit] = useState(false);
  const [points, setPoints] = useState<(Place | null)[]>(plan.points),
    [file, setFile] = useState<File | null>(null);
  const [routes, setRoutes] = useState<InputRoute[]>([]),
    [result, setResult] = useState<Recommendation>(),
    [index, select] = useState(0),
    [analysis, inspect] = useState<Analysis>();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [ended, end] = useState(false),
    [completed, complete] = useState(false),
    [done, finish] = useState("");
  const [rating, rate] = useState<Rating>(),
    [reason, why] = useState<Reason | "">(""),
    [segment, which] = useState("");
  const serial = useRef(0),
    locked = useRef(false);
  const sample = source === "demo" || source === "test",
    api = client(token),
    hasSaved = !!token && saved === JSON.stringify(survey),
    record = hasSaved && consent && source !== "demo";
  const selected = result?.routes.find(
      (r) => r.route_id === routes[index]?.route_id,
    ),
    event = result?.event_id;
  const allowed =
    !!selected &&
    !!result?.recommendations.PERSONALIZED &&
    guidance(selected).canNavigate &&
    !analysis?.blocked;
  useEffect(() => {
    try { sessionStorage.setItem(tabKey, JSON.stringify({points:reusablePoints(points),drafts,sentence,pref})); }
    catch { /* Storage may be unavailable; the open tab still works. */ }
  }, [points,drafts,sentence,pref]);
  function reset() {

    setFile(null);
    mode("live");
    setResult(undefined);
    setRoutes([]);
    permit(false);
    end(false);
    complete(false);
    finish("");
    rate(undefined);
    why("");
    which("");
    inspect(undefined);
    select(0);
  }
  useEffect(() => {
    function sync(event?: HashChangeEvent) {
      serial.current++;
      locked.current = false;
      wait(false);
      fail("");
      const watch = location.hash.startsWith("#watch=");
      setWatchToken(watch ? location.hash.slice(7) : null);
      if (watch) return;
      const n = Number(location.hash.slice(1));
      if (n === 2 && history.state?.walkPlanner) mode('live');
      // Returning from results keeps this tab's trip; a fresh visit starts clean.
      if (!n && !event?.oldURL.endsWith('#3')) reset();
      if (n === 1 || n === 2) {
        setRoutes([]);
        setResult(undefined);
        inspect(undefined);
        end(false);
        complete(false);
        finish("");
        permit(false);
        setFile(null);
      }
      setStep(Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0);
      window.scrollTo(0, 0);
    }
    const invalidate = () => {
      serial.current++;
    };
    if(/^#[345]$/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);
    sync();
    window.addEventListener("hashchange", sync);
    return () => {
      invalidate();
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  async function run(fn: (valid: () => boolean) => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    const id = ++serial.current;
    const valid = () => serial.current === id;
    wait(true);
    fail("");
    try {
      await fn(valid);
    } catch (e) {
      if (valid()) fail(errorMessage(e));
    } finally {
      if (valid()) {
        locked.current = false;
        wait(false);
      }
    }
  }
  function account(action: "load" | "save" | "login", form?: FormData) {
    run(async (valid) => {
      note("");
      if (action === "login") {
        const response = await fetch("/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(form!)),
          cache: "no-store",
        });
        const data = await response.json();
        if (!data.access_token) throw Error(data.error || "로그인이 필요해요.");
        if (valid()) {
          auth(data.access_token);
          note("로그인했어요. 기존 설문을 불러오거나 현재 답변을 저장하세요.");
        }
        return;
      }
      let existing = true;
      try {
        const p = await api.preferences();
        if (!valid()) return;
        if (action === "load") {
          const next = {
            ...p.answers,
            max_detour_minutes: p.max_detour_minutes,
          };
          edit(next);
          stamp(JSON.stringify(next));
          note("내 설문을 불러왔어요.");
          return;
        }
      } catch (e) {
        if (!(e instanceof OngilError && e.status === 404 && action === "save"))
          throw e;
        existing = false;
      }
      if (!valid()) return;
      const p = await (existing ? api.update(survey) : api.register(survey));
      if (!p.answers) throw Error("저장 결과를 확인할 수 없어요.");
      if (valid()) {
        stamp(JSON.stringify(survey));
        note("내 설문을 저장했어요.");
      }
    });
  }
  function search() {
    run(async (valid) => {
      let candidates: InputRoute[];
      if (source === "file") {
        if (!file || file.size > 2_000_000)
          throw Error("2MB 이하의 현장 확인 경로 파일을 선택해 주세요.");
        candidates = readRoutes(await file.text());
      } else candidates = sampleRequest().routes;
      if (!valid()) return;
      const preview = sample
        ? await compare(api, source, candidates, survey, record)
        : undefined;
      if (!valid()) return;
      setRoutes(candidates);
      setResult(preview);
      select(
        Math.max(
          0,
          candidates.findIndex(
            (r) => r.route_id === preview?.recommendations.PERSONALIZED,
          ),
        ),
      );
      inspect(undefined);
      end(false);
      complete(false);
      finish("");
      rate(undefined);
      why("");
      which("");
      go(3);
    });
  }
  function requestComparison() {
    run(async (valid) => {
      const data = await compare(api, source, routes, survey, record);
      if (!valid()) return;
      setResult(data);
      inspect(undefined);
      select(
        Math.max(
          0,
          routes.findIndex(
            (r) => r.route_id === data.recommendations.PERSONALIZED,
          ),
        ),
      );
    });
  }
  function check() {
    run(async (valid) => {
      const { geometry, route_id } = routes[index];
      const data = await api.analyze({
        geometry,
        route_id,
        is_sample: sample,
        at: result?.at ?? (sample ? sampleRequest().at : undefined),
      });
      if (!valid()) return;
      if (data.is_sample !== sample)
        throw Error("분석 자료의 종류가 일치하지 않아요.");
      checkAnalysis(data, route_id);
      inspect(data);
    });
  }
  function arrive() {
    end(true);
    run(async (valid) => {
      if (event && selected) {
        const answer = await api.complete(event, selected.candidate_number);
        if (!answer.completed || answer.event_id !== event)
          throw Error("귀가 완료 응답을 확인해 주세요.");
      }
      if (valid()) {
        complete(true);
        go(5);
      }
    });
  }
  function feedback() {
    run(async (valid) => {
      if (!rating) return;
      if (event) {
        const answer = await api.feedback({
          event_id: event,
          satisfaction: rating,
          reason: reason || null,
          segment_seq: segment ? Number(segment) : null,
        });
        if (answer.event_id !== event)
          throw Error("평가 결과를 확인해 주세요.");
        if (valid()) finish("개인 평가를 저장했어요.");
      } else if (valid()) finish("평가를 마쳤어요. 저장된 기록은 없어요.");
    });
  }
  const home = () => {
    reset();
    go(0);
  };
  const invalid =
    step >= 3 &&
    (!routes.length ||
      (step >= 4 && !allowed) ||
      (step === 5 && !completed) ||
      (completed && step < 5) ||
      (ended && step === 3));
  const back = () => {
    if (step === 1 || step >= 5 || ended) home();
    else go(step - 1);
  };
  const title = invalid
    ? "경로를 다시 선택해 주세요"
    : step === 5 && done
      ? "귀가를 마쳤어요"
      : titles[step];
  const action =
    step === 0
      ? "귀갓길 찾기"
      : step === 1
        ? source === "demo"
          ? "가상 경로 선택으로"
          : "지도 검색으로"
        : step === 2
          ? sample
            ? "시연 경로 비교하기"
            : "도보 후보 찾기"
          : step === 3
            ? result
              ? "이 길로 안내 시작"
              : phoneDemo
                ? "다른 경로 찾기"
                : "환경 분석과 맞춤 추천"
            : step === 4
              ? ended
                ? "귀가 완료 재시도"
                : "귀가 완료"
              : done
                ? "홈으로"
                : event
                  ? "개인 평가 저장"
                  : "평가 마치기";
  const next = () => {
    if (invalid || done) home();
    else if (step === 0) {
      reset();
      go(1);
    } else if (step === 1) go(2);
    else if (step === 2) search();
    else if (step === 3) {
      if (result) go(4);
      else if (phoneDemo) go(2);
      else requestComparison();
    } else if (step === 4) arrive();
    else feedback();
  };
  if (watchToken === undefined) return null;
  if (watchToken !== null)
    return <WatchPage key={watchToken} token={watchToken} />;
  if (
    step === 0 ||
    (source === "live" && (step === 2 || (step === 3 && !result && !invalid)))
  )
    return (
      <Explorer
        key={step === 3 ? 'comparison':'planning'} pref={pref} update={update}
        drafts={drafts} write={write} sentence={sentence} typeSentence={typeSentence}
        stops={points}
        change={(next) => {
          setPoints(next);
          if (step !== 3) setRoutes([]);
        }}
        routes={step === 3 ? routes : []}
        index={index}
        choose={(i) => {
          select(i);
          inspect(undefined);
          fail("");
        }}
        show={(list) => {
          mode("live");
          setRoutes(list);
          select(0);
          inspect(undefined);
          setResult(undefined);
          go(3);
        }}
        edit={() => {
          go(2);
          fail("");
        }}
        demo={() => {
          history.replaceState({...history.state, walkPlanner:true}, '');
          mode("demo");
          go(1);
        }}
        busy={busy}
        error={error}
        extras={
          !phoneDemo &&
          routes.length > 0 && (
            <>
              {hasSaved && (
                <label className="tick">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => permit(e.target.checked)}
                  />
                  후보 수치·선택·평가 30일 보관에 동의해요. 자동 삭제는 준비
                  중이에요.
                </label>
              )}
              <button className="locate" onClick={check}>
                선택한 길 구간 분석
              </button>
              {analysis && (
                <p className="minor">
                  환경 지수 {analysis.risk_score ?? "정보 부족"} ·{" "}
                  {analysis.segments.length}개 구간
                </p>
              )}
              {routes.length > 1 && (
                <button className="find" onClick={requestComparison}>
                  환경 분석과 맞춤 추천
                </button>
              )}
            </>
          )
        }
      />
    );
  return (
    <main className="journey">
      <header>
        {step > 0 && (
          <button
            className="back"
            disabled={busy}
            aria-label="이전 화면"
            onClick={back}
          >
            <ArrowLeft />
          </button>
        )}
        <strong>
          <Logo size={28} strokeWidth={2.8} />
          로디로드
        </strong>
        <small>{sample ? "시연 데이터" : modes[source]}</small>
      </header>
      {step > 0 && (
        <div className="progress" aria-label={`${step}단계, 총 5단계`}>
          <i style={{ width: `${step * 20}%` }} />
        </div>
      )}
      <div className="inner">
        <section>
          <h1 aria-live="polite">{title}
            {step === 5 && selected && !done && !invalid && <><Speech text={rodi.review}/><Mascot pose="arrived" /></>}
          </h1>
          <div inert={busy}>
            {invalid ? (
              <p>새로 열면 위치와 이동 상태가 초기화돼요.</p>
            ) : (
              <>
                {step === 1 && (
                  <SurveyPanel
                    survey={survey}
                    edit={(s) => {
                      edit(s);
                      note("");
                      permit(false);
                    }}
                    logged={!!token}
                    login={(f) => account("login", f)}
                    logout={() => {
                      auth("");
                      stamp("");
                      note("");
                      edit(light);
                      reset();
                    }}
                    load={() => account("load")}
                    save={() => account("save")}
                    status={status}
                  />
                )}
                {step === 2 && (
                  <>
                    <div className="row modes">
                      {(Object.keys(modes) as Source[])
                        .filter(
                          (s) => !phoneDemo || s === "demo" || s === "live",
                        )
                        .map((s) => (
                          <button
                            key={s}
                            aria-pressed={source === s}
                            onClick={() => {
                              mode(s);
                              fail("");
                              permit(false);
                              setFile(null);
                            }}
                          >
                            {modes[s]}
                          </button>
                        ))}
                    </div>
                    {sample ? (
                      <>
                        <p className="note">
                          {source === "demo"
                            ? "가상 도로 두 개에 내 설문을 적용해요. 실제 길 안내나 기록 저장은 하지 않아요."
                            : "같은 가상 후보를 로디로드 분석 서비스에 보내요. 시연용 계정만 저장할 수 있어요."}
                        </p>
                        <Stops />
                      </>
                    ) : (
                      <div className="fields">
                        <p className="note">
                          팀이 현장에서 확인한 도보 경로 2~3개를 불러오세요.
                          파일은 이 창에서만 읽어요.
                        </p>
                        <label>
                          사전 등록 시연 · GeoJSON
                          <input
                            type="file"
                            accept=".geojson,.json"
                            onChange={(e) =>
                              setFile(e.target.files?.[0] ?? null)
                            }
                          />
                        </label>
                        <p className="note">
                          FeatureCollection 안에 LineString과 [경도, 위도]
                          좌표를 넣고, properties에 route_id, distance_m(미터),
                          duration_minutes(분)를 지정하세요.
                        </p>
                      </div>
                    )}
                    {!phoneDemo &&
                      source !== "demo" &&
                      (hasSaved ? (
                        <label className="tick">
                          <input
                            type="checkbox"
                            checked={consent}
                            onChange={(e) => permit(e.target.checked)}
                          />
                          저장한 선호도로 추천받고 후보 수치·선택·개인 평가를
                          30일간 보관하는 데 동의해요. 자동 삭제는 아직 준비
                          중이에요.
                        </label>
                      ) : (
                        <p className="note">
                          기록을 남기려면 이전 화면에서 로그인하고 내 설문을
                          저장해 주세요.
                        </p>
                      ))}
                  </>
                )}
                {step === 3 && (
                  <>
                    <p className="note">
                      {result
                        ? `${result.model_used ? "설문과 AI 학습" : result.method === "only_eligible" ? "조건 충족 경로" : "설문 기반"} · ${result.reason.replaceAll("east", "동쪽").replaceAll("west", "서쪽")}`
                        : sample
                          ? "가상 도로의 점선을 누르거나 아래에서 경로를 선택하세요."
                          : phoneDemo
                            ? "거리와 시간을 비교해 보세요."
                            : "선택한 도로 후보를 로디로드에 보내 환경을 분석할 수 있어요. 위치 추적 원본은 전송하지 않아요."}
                    </p>
                    <SegmentMap
                      key={`${index}-${analysis?.route_id ?? ""}`}
                      routes={routes}
                      index={index}
                      segments={analysis?.segments ?? selected?.segments}
                      sample={sample}
                      choose={(i) => {
                        if (!locked.current) {
                          select(i);
                          inspect(undefined);
                          fail("");
                        }
                      }}
                    />
                    <Cards
                      result={result}
                      routes={routes}
                      index={index}
                      choose={(i) => {
                        select(i);
                        inspect(undefined);
                        fail("");
                      }}
                    />
                    {source === "live" &&
                      routes[index].route_id.startsWith("walk_") && (
                        <RouteContext
                          line={routes[index].geometry.coordinates}
                        />
                      )}
                    {!phoneDemo && !result && source !== "demo" && (
                      <button className="locate" onClick={check}>
                        선택한 길 구간 분석
                      </button>
                    )}
                    {result && !allowed && (
                      <div className="info">
                        추천할 수 없는 길이에요. 다른 길이나 조건을 선택해
                        주세요.
                      </div>
                    )}
                    <p className="note">
                      환경 지수는 100점에 가까울수록 주의 요소가 많아요. 사고
                      확률이나 안전 보장을 뜻하지 않아요.
                    </p>
                  </>
                )}
                {step === 4 && selected && (
                  <>
                    <h2>
                      <Footprints />
                      {nameOf(selected)} · {duration(selected.duration_minutes)}
                    </h2>
                    {sample && <Stops />}
                    {ended ? (
                      <p>위치 안내를 종료했어요.</p>
                    ) : (
                      <Navigation route={selected} sample={sample} />
                    )}
                  </>
                )}
                {step === 5 &&
                  selected &&
                  (done ? (
                    <p role="status">{done}</p>
                  ) : (
                    <>
                      <p className="note">
                        {nameOf(selected)} ·{" "}
                        {event
                          ? "내 평가로만 저장하며 공개 제보로 보내지 않아요."
                          : "기록 저장을 선택하지 않아 평가는 저장되지 않아요."}
                      </p>
                      <Scale
                        value={rating}
                        label="만족도 · 1점 매우 불만족 ~ 5점 매우 만족"
                        change={rate}
                      />
                      <div className="fields">
                        <label>
                          불편했던 구간
                          <select
                            value={segment}
                            onChange={(e) => which(e.target.value)}
                          >
                            <option value="">선택 안 함</option>
                            {selected.segments.map((s, i) => (
                              <option key={s.segment_id} value={i + 1}>
                                {i + 1}구간 · {s.reason}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          불편한 이유
                          <select
                            value={reason}
                            onChange={(e) => why(e.target.value as Reason | "")}
                          >
                            <option value="">선택 안 함</option>
                            {Object.entries(reasons).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <button className="toggle" onClick={home}>
                        평가 건너뛰기
                      </button>
                    </>
                  ))}
              </>
            )}
          </div>
          <footer>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button
              className="primary"
              onClick={next}
              disabled={
                busy ||
                (!invalid &&
                  ((step === 3 && !!result && !allowed) ||
                    (step === 5 && !rating && !done)))
              }
            >
              {busy ? "처리 중…" : invalid ? "홈으로" : action}
              <ArrowRight size={21} />
            </button>
          </footer>
        </section>
      </div>
    </main>
  );
}
