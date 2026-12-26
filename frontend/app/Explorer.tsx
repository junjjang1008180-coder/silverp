import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  ChevronRight,
  Footprints,
  LocateFixed,
  MapPinned,
  MapPin,
  Play,
  Search,
  SlidersHorizontal,
  X,
  Route,
  Navigation2,
  Info,
  ChevronDown,
  Wifi,
  Cctv,
} from "lucide-react";
import {
  school,
  facilityNames,
  findPlaces,
  inKorea,
  localSearch,
  paths,
  type Facility,
  type Place,
} from "../lib/national";
import {
  cities,
  initialTrip as defaultTrip,
  identicalPlace as samePlace,
} from "../lib/tripDefaults";
import type { InputRoute, Point } from "../lib/api-types";
import { lineDistance, meters } from "../lib/walk";
import { RouteContext } from "./RouteContext";
import Atlas from "./Atlas";
import { publicPoints, routeCounts, type Grid } from "../lib/publicPoints";
import { GuideControls, GuideStart, usePosition } from "./GpsGuide";
import "./explorer.css";
import {
  Conditions,
  Compare,
  recommend,
  useEvidence,
  time,
  tags,
  type Pref,
} from "./Compare";
import { Review, LearningPanel, useLearning } from "./Review";
import { Replay } from "./Replay";
import { Mascot, Speech } from "./Mascot";
import { rodi } from "../lib/rodi";
import { Environment, sections } from "./Environment";
import { Bookmarks } from "./Bookmarks";
import { useDeparture } from "./Departure";
import type { Fix } from "../lib/bearings";

const empty: InputRoute[] = [];
const nampoTrip: Place[] = [
  defaultTrip.from,
  {
    name: "남포역",
    area: "부산광역시 중구 구덕로 지하 12",
    point: [129.0349473, 35.0979243],
  },
];
type Props = {
  pref: Pref;
  update: (p: Pref) => void;
  stops: (Place | null)[];
  change: (s: (Place | null)[]) => void;
  routes: InputRoute[];
  index: number;
  choose: (n: number) => void;
  show: (r: InputRoute[]) => void;
  edit: () => void;
  demo: () => void;
  settings: () => void;
  extras: ReactNode;
  busy: boolean;
  error: string;
};
export default function Explorer({
  pref,
  update: changePref,
  stops,
  change,
  routes,
  index: parentIndex,
  choose,
  show,
  edit,
  demo,
  settings,
  extras,
  busy,
  error,
}: Props) {
  const [active, focus] = useState(-1),
    [drafts, write] = useState<(string | null)[]>([null, null]),
    [found, list] = useState<Place[]>([]),
    [status, note] = useState("");
  const [stations, loadStations] = useState<Place[]>([]),
    [items, loadItems] = useState<Facility[]>([]),
    [layerError, missing] = useState(false);
  const [waiting, wait] = useState(false),
    [locating, locateBusy] = useState(false),
    [small, collapse] = useState(false);
  const [example, preview] = useState<InputRoute[]>(empty);
  const [grid, setGrid] = useState<Grid | null>();
  const [simulation, move] = useState<Fix>();
  const [placeFailed, setPlaceFailed] = useState(false);
  const [aiFeedback, setAI] = useState<"error" | "success" | "offline" | null>(null);
  const failed = placeFailed || aiFeedback === "error" || aiFeedback === "offline";
  const aiLine = aiFeedback === "offline" ? rodi.offline : aiFeedback === "error" ? rodi.aiError : aiFeedback === "success" ? rodi.aiSuccess : undefined;
  const learning = useLearning();
  const [audit, toggleAudit] = useState(false);
  const { rows, edges, lightError, retryLights } = useEvidence(
    routes,
    items,
    grid,
  );
  const id = useRef(0),
    inputs = useRef<(HTMLInputElement | null)[]>([]),
    panel = useRef<HTMLDivElement>(null);
  const query = drafts[active] ?? "";
  const pending = drafts.some((v) => v !== null);
  const isExample =
    !!stops[0] &&
    !!stops[1] &&
    samePlace(stops[0], defaultTrip.from) &&
    samePlace(stops[1], defaultTrip.to);
  const showing = routes.length > 0;
  const [manual, pin] = useState<{ routes: InputRoute[]; i: number } | null>(
    null,
  );
  const departure = useDeparture(
    stops[0]?.point ??
      routes[0]?.geometry.coordinates[0] ??
      defaultTrip.from.point,
    showing,
    resetChoice,
  );
  const ranking = showing
    ? recommend(rows, pref, learning.model, learning.enabled, departure)
    : null;
  const index = manual?.routes === routes ? manual.i : (ranking?.mine.i ?? 0);
  const route = routes[index];
  const resultLine = recommendationLine();
  function recommendationLine() {
    if (!ranking) return;
    if (aiLine) return aiLine;
    if (index !== ranking.mine.i) return rodi.picked;
    if (ranking.delta > 0) return rodi.longer(time(ranking.delta));
    return ranking.reason.includes("정보가 부족") ? rodi.missing : rodi.fastest;
  }
  const nampoComparison =
    ranking &&
    index === ranking.mine.i &&
    pref.priority === "security" &&
    ranking.delta > 0 &&
    ranking.fast.security != null &&
    ranking.mine.security != null &&
    nampoTrip.every(
      (place, i) => stops[i] && meters(stops[i]!.point, place.point) < 1,
    )
      ? `${time(ranking.delta)} 더 걸으면 생활방범 CCTV ${ranking.fast.security}곳 → ${ranking.mine.security}곳`
      : null;
  useEffect(() => {
    if (showing && index !== parentIndex) choose(index);
  }, [showing, index, parentIndex, choose]);
  const visible = showing ? routes : isExample ? example : empty;
  const gps = usePosition(route?.geometry.coordinates);
  const [paint, showPaint] = useState(false);
  const lamps = rows[index]?.lamp;
  const parts = useMemo(
    () => (route ? sections(route.geometry.coordinates, edges, lamps) : []),
    [route, edges, lamps],
  );
  const schoolCourse =
    showing && stops.every((s, i) => s && meters(s.point, school[i].point) < 2);
  const survey = useMemo(() => {
    if (!schoolCourse || !audit) return [];
    const line = route.geometry.coordinates;
    return line.slice(1).map((b, i) => ({
      pair: [line[i], b],
      observed: tags(edges, line[i], b).includes("sidewalk"),
    }));
  }, [route, schoolCourse, edges, audit]);
  const counts = useMemo(
    () =>
      grid && route ? routeCounts(grid, route.geometry.coordinates) : null,
    [route, grid],
  );
  function resetChoice() {
    pin(null);
    if (gps.tracking || gps.fix) gps.stop();
  }
  function update(next: Pref) {
    if (next.priority !== pref.priority || next.minutes !== pref.minutes)
      resetChoice();
    changePref(next);
  }
  function startGuide() {
    pin({ routes, i: index });
    gps.start();
  }
  function selectRoute(i: number) {
    if (!showing) return;
    setAI(null);
    pin({ routes, i });
    if (i !== index) {
      gps.stop();
      choose(i);
    }
  }
  useEffect(() => {
    publicPoints()
      .then(setGrid)
      .catch(() => setGrid(null));
    fetch("/stations.json")
      .then((r) => r.json())
      .then((d) =>
        loadStations(
          d.items.map(
            ([name, x, y, area]: [string, number, number, string]) => ({
              name,
              area,
              point: [x, y],
            }),
          ),
        ),
      )
      .catch(() => {});
    fetch("/facilities.json")
      .then((r) => r.json())
      .then((d) =>
        loadItems(
          d.items.sort(
            (a: Facility, b: Facility) =>
              Number(a[0] === "store") - Number(b[0] === "store"),
          ),
        ),
      )
      .catch(() => missing(true));
    paths(defaultTrip.from.point, defaultTrip.to.point, true)
      .then(preview)
      .catch(() => {});
    const cleanup = () => {
      id.current++;
    };
    return cleanup;
  }, []);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [showing, active, status, error]);
  const local = useMemo(() => localSearch(query, stations), [query, stations]);
  const hits = [
    ...local.filter((p) => p.name === query.trim()),
    ...found,
    ...local,
  ]
    .filter((p, i, list) => list.findIndex((s) => samePlace(p, s)) === i)
    .slice(0, 8);
  const nearby = useMemo(() => {
    if (!route) return [];
    const points = route.geometry.coordinates,
      x = points.map((p) => p[0]),
      y = points.map((p) => p[1]);
    const west = Math.min(...x) - 0.002,
      east = Math.max(...x) + 0.002,
      south = Math.min(...y) - 0.002,
      north = Math.max(...y) + 0.002;
    return items.filter(
      ([, x, y]) =>
        x >= west &&
        x <= east &&
        y >= south &&
        y <= north &&
        lineDistance([x, y], points) <= 100,
    );
  }, [items, route]);
  function cancel() {
    setPlaceFailed(false);
    setAI(null);
    id.current++;
    note("");
    wait(false);
    locateBusy(false);
    list([]);
  }
  function close() {
    cancel();
    focus(-1);
  }
  function enter(i: number) {
    cancel();
    focus(i);
    collapse(false);
  }
  function set(
    next: (Place | null)[],
    draft: (string | null)[] = [null, null],
  ) {
    write(draft);
    close();
    if (showing) edit();
    change(next);
    choose(0);
    collapse(false);
  }
  function mark(p: Place, i: number) {
    if (!inKorea(p.point)) {
      note("대한민국 내 지점을 선택해 주세요.");
      return;
    }
    const next = stops.slice();
    next[i] = p;
    set(
      next,
      drafts.map((v, j) => (i === j ? null : v)),
    );
    if (!next[1 - i]) focus(1 - i);
  }
  function pick(point: Point) {
    if (busy || waiting) return;
    if (showing) {
      note("경로를 수정하려면 뒤로 가기를 눌러 주세요.");
      return;
    }
    const i = active >= 0 ? active : stops[0] ? 1 : 0;
    mark({ name: "지도 지정 · " + (i ? "도착지" : "출발지"), point }, i);
  }
  function locate() {
    if (busy) return;
    cancel();
    collapse(false);
    locateBusy(true);
    const token = id.current;
    note("현재 위치를 확인하고 있어요…");
    const deny = () => {
      if (token === id.current) {
        locateBusy(false);
        note("위치 권한을 확인하거나 지도에서 출발지를 선택해 주세요.");
      }
    };
    if (!navigator.geolocation) return deny();
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => {
        if (token === id.current) {
          locateBusy(false);
          if (
            !Number.isFinite(coords.accuracy) ||
            coords.accuracy > 60 ||
            Math.abs(Date.now() - timestamp) > 15000
          ) {
            note(
              "위치 오차가 커요. 신호를 확인하거나 지도에서 직접 선택해 주세요.",
            );
            return;
          }
          mark(
            { name: "현재 위치", point: [coords.longitude, coords.latitude] },
            0,
          );
        }
      },
      deny,
      { timeout: 12000, enableHighAccuracy: true, maximumAge: 0 },
    );
  }
  async function lookup() {
    if (!query.trim() || waiting) return;
    cancel();
    const token = id.current;
    wait(true);
    note("전국에서 찾고 있어요…");
    try {
      const matches = await findPlaces(query.trim(), AbortSignal.timeout(9000));
      if (token !== id.current) return;
      list(matches);
      setPlaceFailed(!matches.length && !local.length);
      note(
        matches.length || local.length
          ? ""
          : "검색 결과가 없어요. 다른 이름이나 지도에서 선택해 주세요.",
      );
    } catch {
      if (token === id.current) {
        setPlaceFailed(!local.length);
        note(
          "전국 검색에 연결되지 않았어요. 아래 목록이나 지도를 이용해 주세요.",
        );
      }
    } finally {
      if (token === id.current) wait(false);
    }
  }
  async function search(pair = stops) {
    if (waiting || busy) return;
    if (pair === stops && pending) return;
    const [a, b] = pair;
    if (!a || !b) {
      inputs.current[a ? 1 : 0]?.focus();
      return;
    }
    close();
    const token = id.current;
    wait(true);
    try {
      const options = await paths(a.point, b.point);
      if (token === id.current) {
        if (pair !== stops) change(pair);
        show(options);
        panel.current?.scrollTo(0, 0);
        collapse(false);
      }
    } catch (e) {
      if (token === id.current)
        note(
          e instanceof Error && e.name === "Error"
            ? e.message
            : "도보 길찾기 연결을 확인한 뒤 다시 시도해 주세요.",
        );
    } finally {
      if (token === id.current) wait(false);
    }
  }
  function region(i: number) {
    const c = cities[i];
    set([c.from, c.to]);
    panel.current?.scrollTo(0, 0);
  }
  return (
    <main className="explorer">
      <header className="bar">
        <button
          className="brand"
          onClick={() => region(0)}
          aria-label="로디로드 홈"
        >
          <span>
            <Route size={23} strokeWidth={2.6} />
          </span>
          로디로드
        </button>
        <nav>
          <button
            aria-current="page"
            onClick={() => {
              close();
              if (showing) edit();
              collapse(false);
            }}
          >
            <MapPinned />
            길찾기
          </button>
          <button onClick={demo}>
            <Play />
            가상 체험
          </button>
        </nav>
        <button className="prefs" aria-label="내 선호 설정" onClick={settings}>
          <SlidersHorizontal />내 선호 설정
        </button>
      </header>
      <div className="workspace">
        <Atlas
          sections={paint ? parts : undefined}
          survey={survey}
          grid={grid ?? undefined}
          fix={gps.tracking || gps.fix ? gps.fix : simulation}
          simulated={!!simulation && !gps.fix && !gps.tracking}
          stops={stops}
          routes={visible}
          index={
            showing
              ? index
              : visible.reduce(
                  (best, r, i) =>
                    r.duration_minutes < visible[best].duration_minutes
                      ? i
                      : best,
                  0,
                )
          }
          select={selectRoute}
          pick={pick}
          locate={locate}
          items={items}
          locating={locating}
          active={active}
        />
        <aside className={"sheet" + (small ? " reduced" : "")}>
          <button
            className="handle"
            aria-label={small ? "검색창 펼치기" : "검색창 접기"}
            aria-expanded={!small}
            onClick={() => collapse(!small)}
          >
            <ChevronDown size={18} />
          </button>
          <div className="sheetBody" ref={panel} inert={busy}>
            {(status || error || layerError || grid === null) && (
              <div className="alertBox" role="status">
                {status || error || "시설 자료를 불러오지 못했어요."}
              </div>
            )}
            {showing ? (
              <>
                <div className="routeLead" aria-live="polite" data-face={gps.tracking ? gps.hint?.face ?? 'right' : undefined}>
                  {!simulation && (
                    <Mascot
                      pose={
                        gps.worried && gps.cue?.kind !== "arrived"
                          ? "worried"
                          : gps.cue?.kind === "arrived"
                            ? "arrived"
                            : failed
                              ? "worried"
                              : gps.tracking
                                ? "walk"
                                : "ready"
                      }
                    />
                  )}
                  <h1>
                    {index === ranking!.mine.i ? "추천 길" : "직접 선택한 길"} ·{" "}
                    {index + 1}번
                  </h1>
                  {!simulation && <Speech text={gps.speech ?? (gps.tracking ? undefined : resultLine)} />}
                  <p>
                    {index === ranking!.mine.i
                      ? ranking!.reason
                      : `내 조건 추천은 ${ranking!.mine.i + 1}번 길이에요.`}
                  </p>
                  {nampoComparison && (
                    <p className="nampoComparison">{nampoComparison}</p>
                  )}
                  <b>
                    {time(rows[index].seconds)} ·{" "}
                    {rows[index].d.toLocaleString("ko-KR")}m
                  </b>
                </div>
                <GuideStart gps={gps} start={startGuide} />
                {gps.cue?.kind === "off" && gps.fix && (
                  <button
                    className="find"
                    onClick={() => {
                      const pair = [
                        { name: "현재 위치", point: gps.fix!.point },
                        stops[1],
                      ];
                      gps.stop();
                      void search(pair);
                    }}
                  >
                    현재 위치에서 다시 찾기
                  </button>
                )}
                <h3>선택한 길 · {index + 1}번</h3>
                {routes.map((r, i) => (
                  <button
                    key={r.route_id}
                    className="pathCard"
                    aria-pressed={i === index}
                    onClick={() => selectRoute(i)}
                  >
                    <Footprints size={20} />
                    <b>{time(r.duration_minutes * 60)}</b>
                    {Math.round(r.distance_m).toLocaleString("ko-KR")}m
                    <span>
                      {i + 1}번
                      {r.duration_minutes ===
                      Math.min(...routes.map((r) => r.duration_minutes))
                        ? " · 가장 빠름"
                        : ""}
                    </span>
                  </button>
                ))}
                <button
                  className="modify"
                  onClick={() => {
                    gps.stop();
                    close();
                    edit();
                    panel.current?.scrollTo(0, 0);
                  }}
                >
                  <ArrowLeft size={18} />
                  경로 수정
                </button>

                <p className="tripNames resultNames">
                  {stops[0]?.name} → {stops[1]?.name}
                </p>
                <Conditions pref={pref} update={update} onFeedback={setAI} />
                <Compare
                  departure={departure}
                  ranking={ranking!}
                  mapControls={
                    <Environment
                      key={index}
                      index={index}
                      parts={parts}
                      lights={lamps}
                      active={paint}
                      toggle={() => {
                        toggleAudit(false);
                        showPaint(!paint);
                      }}
                    />
                  }
                  lightError={lightError}
                  retryLights={retryLights}
                  rows={rows}
                  pref={pref}
                  select={selectRoute}
                  index={index}
                  samples={learning.list.length}
                  enabled={learning.enabled}
                  model={learning.model}
                />
                {!gps.tracking && !gps.fix && (
                  <Replay
                    key={index}
                    line={route.geometry.coordinates}
                    edges={edges}
                    lamps={lightError ? null : lamps?.parts}
                    move={move}
                  />
                )}
                <GuideControls
                  key={route.route_id}
                  gps={{ ...gps, start: startGuide }}
                  line={route.geometry.coordinates}
                />
                <LearningPanel learning={learning} />
                <Review
                  learning={learning}
                  rows={rows}
                  update={update}
                  trip={{
                    pref,
                    choice: index + 1,
                    sec: rows[index].seconds,
                    distance: rows[index].d,
                  }}
                />
                {schoolCourse && (
                  <section className="journeyBox">
                    <button
                      aria-pressed={audit}
                      onClick={() => {
                        showPaint(false);
                        toggleAudit(!audit);
                      }}
                    >
                      {audit ? "개선 지도 닫기" : "학교 주변 개선 지도 보기"}
                    </button>
                    {audit && (
                      <p>
                        주황 점선은 인도 정보가 비어 현장 확인이 필요한 구간(약{" "}
                        {Math.round(
                          survey
                            .filter((x) => !x.observed)
                            .reduce(
                              (v, x) => v + meters(x.pair[0], x.pair[1]),
                              0,
                            ),
                        )}
                        m), 청록 실선은 인도 표시가 있는 구간이에요. 학교 앞
                        보행 공간과 조명을 먼저 확인해 주세요. 지도 자료
                        기준이며 실제 시설 부족을 뜻하지 않아요. 개인 평가는
                        표시하지 않아요.
                      </p>
                    )}
                  </section>
                )}
                <div className="publicSummary" aria-live="polite">
                  <h3>선택한 길 주변 100m</h3>
                  {counts ? (
                    <>
                      <div>
                        <span>
                          <Cctv size={18} /> CCTV <b>{counts.cctv}곳</b>
                        </span>
                        <span>
                          <Wifi size={18} /> 무료 와이파이{" "}
                          <b>{counts.wifi}곳</b>
                        </span>
                      </div>
                      <p>
                        생활방범 목적 포함 {counts.security}곳 · 같은 좌표는 한
                        곳으로 집계해요. 등록 지점 기준이며 작동·접속 여부는
                        미확인이에요.
                      </p>
                    </>
                  ) : (
                    <p>
                      {grid === null
                        ? "CCTV와 와이파이 자료를 불러오지 못했어요."
                        : "주변 지점을 확인하고 있어요…"}
                    </p>
                  )}
                </div>
                <p className="minor">
                  가까운 도로부터의 예상 시간이에요. 실제 통행 여부는 현장에서
                  확인해 주세요.
                </p>
                {route.route_id.startsWith("walk_") ? (
                  <RouteContext line={route.geometry.coordinates} />
                ) : (
                  <div className="localInfo">
                    <h3>주변 도움 시설</h3>
                    {nearby.length ? (
                      (Object.keys(facilityNames) as Facility[0][]).map((k) => {
                        const n = nearby.filter((p) => p[0] === k).length;
                        return n ? (
                          <p key={k}>
                            {facilityNames[k]} {n}곳
                          </p>
                        ) : null;
                      })
                    ) : (
                      <p>등록된 주변 시설 정보가 없어요.</p>
                    )}
                    <p className="minor">
                      경로에서 직선거리 기준이에요. 영업과 접근 여부는
                      미확인이에요. 환경 위험 지수는 정보 부족으로 표시하지
                      않아요.
                    </p>
                  </div>
                )}
                {extras}
              </>
            ) : (
              <>
                <h1 className="planningTitle">
                  <Mascot
                    pose={
                      error || failed || gps.offline
                        ? "worried"
                        : waiting || locating
                          ? "walk"
                          : active >= 0
                            ? "look"
                            : "welcome"
                    }
                  />
                  어디로 갈까요?
                  {isExample && active < 0 && (
                    <span className="sampleTag">{defaultTrip.name} 예시</span>
                  )}
                  <Speech text={gps.offline ? rodi.offline : placeFailed ? rodi.noPlace : aiLine ?? (active >= 0 ? rodi.search : waiting ? rodi.routing : rodi.welcome)} />
                </h1>
                <div className="places">
                  {[0, 1].map((i) => (
                    <form
                      key={i}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void lookup();
                      }}
                      className={"place " + (active === i ? "current" : "")}
                    >
                      <i />
                      <input
                        aria-label={i ? "도착지 검색" : "출발지 검색"}
                        autoComplete="off"
                        maxLength={100}
                        ref={(el) => {
                          inputs.current[i] = el;
                        }}
                        value={
                          drafts[i] ??
                          (active === i ? "" : stops[i]?.name || "")
                        }
                        placeholder={i ? "도착지 검색" : "출발지 검색"}
                        onFocus={() => {
                          if (active !== i) enter(i);
                        }}
                        onChange={(e) => {
                          cancel();
                          focus(i);
                          const value = e.target.value;
                          write(drafts.map((v, j) => (i === j ? value : v)));
                          if (stops[i])
                            change(stops.map((p, j) => (i === j ? null : p)));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            close();
                            e.currentTarget.blur();
                          }
                        }}
                      />
                      {active === i && query.trim() ? (
                        <button aria-label="전국 검색">
                          <Search size={18} />
                        </button>
                      ) : active === i ? (
                        <button
                          type="button"
                          aria-label="검색 닫기"
                          onClick={close}
                        >
                          <X size={17} />
                        </button>
                      ) : null}
                    </form>
                  ))}
                  <button
                    className="swap"
                    aria-label="출발지와 도착지 바꾸기"
                    onClick={() =>
                      set([stops[1], stops[0]], [drafts[1], drafts[0]])
                    }
                  >
                    <ArrowDownUp size={19} />
                  </button>
                </div>
                {active >= 0 ? (
                  <div className="matches">
                    {query.trim() && (
                      <button
                        className="worldSearch"
                        onClick={lookup}
                        disabled={waiting}
                      >
                        <Search size={17} />‘{query}’ 전국 주소·장소 검색
                      </button>
                    )}
                    {hits.map(({ name, point, area }, j) => (
                      <button
                        key={j}
                        onClick={() =>
                          mark(
                            {
                              name:
                                area &&
                                hits.filter((p) => p.name === name).length > 1
                                  ? `${name} · ${area}`
                                  : name,
                              point,
                              area,
                            },
                            active,
                          )
                        }
                      >
                        <MapPin size={17} />
                        <span>
                          {name}
                          <em>{area}</em>
                        </span>
                      </button>
                    ))}
                    <button onClick={locate}>
                      <LocateFixed size={17} />
                      현재 위치를 출발지로
                    </button>
                    <button
                      onClick={() => {
                        const val = stops.slice();
                        val[active] = null;
                        set(
                          val,
                          drafts.map((v, j) => (active === j ? null : v)),
                        );
                      }}
                    >
                      <X size={17} />
                      선택한 지점 지우기
                    </button>
                    <details>
                      <summary>좌표로 직접 지정</summary>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const d = new FormData(e.currentTarget);
                          mark(
                            {
                              name: "직접 지정",
                              point: [
                                Number(d.get("lng")),
                                Number(d.get("lat")),
                              ],
                            },
                            active,
                          );
                        }}
                      >
                        <input
                          aria-label="위도"
                          name="lat"
                          placeholder="위도"
                          required
                        />
                        <input
                          aria-label="경도"
                          name="lng"
                          placeholder="경도"
                          required
                        />
                        <button>지정</button>
                      </form>
                    </details>
                    <button onClick={close}>검색 닫기</button>
                  </div>
                ) : (
                  <>
                    {pending && (
                      <p className="minor" role="status">
                        검색 결과에서 장소를 선택해 주세요
                      </p>
                    )}
                    <Conditions
                      pref={pref}
                      update={update}
                      onFeedback={setAI}
                    />
                    <button
                      className="find"
                      onClick={() => search()}
                      disabled={waiting || locating || pending}
                    >
                      <Footprints size={20} />
                      {waiting ? "경로 찾는 중…" : "도보 길찾기"}
                    </button>
                    <div className="options">
                      <button onClick={locate}>
                        <LocateFixed size={16} />
                        현재 위치
                      </button>
                      <button onClick={() => set([null, null])}>
                        <X size={16} />
                        초기화
                      </button>
                    </div>
                    <Bookmarks
                      key={JSON.stringify(stops)}
                      stops={stops}
                      mark={mark}
                      search={(pair) => {
                        set(pair);
                        void search(pair);
                      }}
                    />
                    <button
                      className="schoolTrip"
                      disabled={waiting}
                      onClick={() => {
                        update({ priority: "security", minutes: 2 });
                        set(nampoTrip);
                        void search(nampoTrip);
                      }}
                    >
                      <span>
                        <b>조금 더 걸으면 뭐가 달라질까?</b>
                        {nampoTrip[0].name} → {nampoTrip[1].name}
                      </span>
                      <Play size={19} />
                    </button>
                    <LearningPanel learning={learning} />
                    <div className="regions">
                      <h3>지역별 예시 코스</h3>
                      {cities.map((city, i) => (
                        <button
                          className="city"
                          key={city.name}
                          onClick={() => region(i)}
                        >
                          <span className={"scenic scene" + i}>
                            <Scene n={i} />
                          </span>
                          <span>
                            <b>{city.name}</b>
                            <em>
                              {city.from.name} → {city.to.name}
                            </em>
                          </span>
                          <ChevronRight size={17} />
                        </button>
                      ))}
                      <button
                        className="city"
                        disabled={waiting}
                        onClick={() => {
                          set(school);
                          void search(school);
                        }}
                      >
                        <span className="scenic scene2">
                          <Scene n={2} />
                        </span>
                        <span>
                          <b>광양 학교길</b>
                          <em>
                            {school[0].name} → {school[1].name}
                          </em>
                        </span>
                        <ChevronRight size={17} />
                      </button>
                    </div>
                    <Review learning={learning} update={update} />
                    <button className="tryDemo" onClick={demo}>
                      <Navigation2 size={21} />
                      <span>
                        로디랑 걸어보기
                        <em>가상 경로로 추천과 알림을 확인해요</em>
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  </>
                )}
              </>
            )}
            <details className="credits">
              <summary>
                <Info size={15} />
                지도 및 자료 안내
              </summary>
              <p>
                부산 기본 코스는 미리 조회한 예시예요. 검색어는 Photon, 도보
                길찾기의 두 지점은 OSRM에 전달돼요. 광양읍 자체 도로망을 쓸 때는
                길찾기 지점을 보내지 않아요. 로디로드는 검색 기록을 따로 저장하지
                않아요.
              </p>
              <p>
                시설은 확대하면 일부가 표시돼요. 운영 여부와 안전을 보장하지
                않아요. 보안등은 자료가 있는 8개 시군구에서 경로 양쪽 30m 이내
                수량으로 집계해요. 범죄주의구간은 미연결이에요.
              </p>
              <p>
                CCTV와 무료 와이파이는 제공받은 전국 축소 자료의 등록 좌표예요.
                지도에서는 겹친 지점을 일부 생략하고, 경로 집계에는 필터와
                관계없이 직선거리 100m 안의 지점을 모두 포함해요. 자료 기준일은
                미확인이며 위험 점수에 반영하지 않아요.
              </p>
              <a href="https://photon.komoot.io/">Photon</a> ·{" "}
              <a href="https://routing.openstreetmap.de/about.html">
                OSRM / FOSSGIS
              </a>{" "}
              · <a href="https://www.openstreetmap.org/fixthemap">지도 수정</a>
              <br />
              <a href="https://www.openstreetmap.org/copyright">
                © OpenStreetMap 기여자 · ODbL
              </a>{" "}
              ·{" "}
              <a href="/facilities.json" download>
                시설
              </a>{" "}
              ·{" "}
              <a href="/stations.json" download>
                역 정보
              </a>{" "}
              (2026-12-23 UTC)
              <br />
              서울 예시 지도 · OpenFreeMap (2026-12-20){" "}
              <a href="/central-13970.pbf" download>
                서쪽
              </a>{" "}
              ·{" "}
              <a href="/central-13971.pbf" download>
                동쪽
              </a>
            </details>
          </div>
        </aside>
      </div>
    </main>
  );
}

function Scene({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 80 62" aria-hidden="true">
      <rect
        width="80"
        height="62"
        fill={["#cce8ff", "#bfe3f7", "#ffe8b9"][n]}
      />
      <circle cx="59" cy="15" r="7" fill={n === 2 ? "#ffac70" : "#fff9cd"} />
      {n === 0 ? (
        <>
          <path
            fill="#86a3c0"
            d="M0 50V31H9V20H18V39H56V30H64V19H74V33H80V62H0Z"
          />
          <path
            stroke="#405579"
            strokeWidth="2"
            d="M39 4v27m-3-1h6l2-13H34Z"
            fill="#63849c"
          />
          <path fill="#5b8f83" d="M0 55Q38 4 80 55V62H0" />
          <path fill="#42776b" d="M0 43Q23 38 47 56L80 45V62H0Z" />
        </>
      ) : n === 1 ? (
        <>
          <path fill="#72a9bf" d="M0 32L20 20 32 32 69 19 80 29V62H0" />
          <path fill="#409ad2" d="M0 38H80V62H0Z" />
          <path
            stroke="white"
            strokeWidth="2"
            fill="none"
            d="M0 35H80M19 46V13Q40 48 62 13V46M19 13L0 32M62 13L80 32M10 51h24m16 4h16"
          />
        </>
      ) : (
        <>
          <path fill="#87b4a4" d="M0 29L18 11 46 34 68 19 80 27V62H0" />
          <path fill="#5c9585" d="M0 42L38 20 80 41V62H0" />
          <path fill="#adce70" d="M0 36Q30 47 80 34V62H0" />
          <path fill="#f8efc7" d="M47 39Q20 47 36 62H58Q31 49 47 39" />
          <path stroke="#805b48" strokeWidth="3" d="M19 34v15" />
          <circle cx="19" cy="29" r="11" fill="#ffbcaf" />
          <circle cx="11" cy="32" r="7" fill="#ffcebf" />
        </>
      )}
    </svg>
  );
}
