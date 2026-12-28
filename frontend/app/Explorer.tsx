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
  schoolName,
  nearbySpellings,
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
  Conditions, labels,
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
import { blockedLocationMessage, locationBlockedByPage, locateOnce } from "../lib/locationFix";

import { PreferencePicker } from './PreferencePicker';
import { initialPref, welcomeKey } from '../lib/planner';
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
  drafts: (string | null)[];
  write: (drafts: (string | null)[]) => void;
  sentence: string;
  typeSentence: (text: string) => void;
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
  drafts, write, sentence, typeSentence,
  extras,
  busy,
  error,
}: Props) {
  const [active, focus] = useState(-1), [status, note] = useState("");
  const [picker, openPicker] = useState<'first'|'settings'|null>(() => {
    if (typeof history !== 'undefined' && history.state?.plannerSettings) return 'settings';
    try { return localStorage.getItem(welcomeKey) || sessionStorage.getItem(welcomeKey) ? null : 'first'; }
    catch { return null; }
  });
  const [preferenceNotice, announce] = useState('');
  const [formVersion, resetForm] = useState(0);
  useEffect(() => {
    const sync = () => openPicker(history.state?.plannerSettings ? 'settings' : null);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate',sync);
  }, []);
  function finishPicker(next?: Pref) {
    if (picker === 'first') {
      try { localStorage.setItem(welcomeKey,'seen'); } catch { try { sessionStorage.setItem(welcomeKey,'seen'); } catch {} }
    }
    if (next) {
      resetForm(n => n + 1);
      setAI(null);
      if (active >= 0) close();
      update(next);
      const summary = (v: Pref) => `${labels[v.priority]} 우선 · ${v.minutes ? `최대 +${v.minutes}분` : '우회 없이'}`;
      announce(picker === 'first' ? summary(next) : `적용했어요: ${summary(pref)} → ${summary(next)}`);
      panel.current?.scrollTo(0,0);
    }
    openPicker(null);
    if (picker === 'settings' && history.state?.plannerSettings) history.back();
  }
  const [stations, loadStations] = useState<Place[]>([]),
    [items, loadItems] = useState<Facility[]>([]),
    [layerError, missing] = useState(false);
  const [waiting, wait] = useState(false),
    [locating, locateBusy] = useState(false),
    [small, collapse] = useState(false);
  const [example, preview] = useState<InputRoute[]>(empty);
  const [grid, setGrid] = useState<Grid | null>();
  const [simulation, move] = useState<Fix>();
  const [originFix, setOriginFix] = useState<Fix>();
  const [locationLine, setLocationLine] = useState<string>();
  const [manualOrigin, setManualOrigin] = useState(false);
  const cancelLocation = useRef<(() => void) | undefined>(undefined);
  const [placeFailed, setPlaceFailed] = useState(false);
  const [aiFeedback, setAI] = useState<"error" | "success" | "offline" | "unsupported" | null>(null);
  const failed = placeFailed || aiFeedback === "error" || aiFeedback === "offline";
  const aiLine = aiFeedback === "unsupported" ? rodi.unsupported : aiFeedback === "offline" ? rodi.offline : aiFeedback === "error" ? rodi.aiError : aiFeedback === "success" ? rodi.aiSuccess : undefined;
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
  const [choice,setChoice] = useState<{i:number; name:string; matches:Place[]; next:(Place|null)[]; pending:(string|null)[]; suggestion?:boolean}>();
  const [invalid,setInvalid] = useState(-1);
  const [estimate,setEstimate] = useState<Fix>();
  const [pinPoint,setPin] = useState<Point>();
  const preserveFocus = useRef(false);
  const isExample =
    !!stops[0] &&
    !!stops[1] &&
    samePlace(stops[0], defaultTrip.from) &&
    samePlace(stops[1], defaultTrip.to);
  const showing = routes.length > 0;
  useEffect(() => {
    if (showing) return;
    const frame = requestAnimationFrame(() => {
      try {
        const action = sessionStorage.getItem('ongil.originPrompt');
        if (!action) return;
        sessionStorage.removeItem('ongil.originPrompt');
        if (action === 'address') inputs.current[0]?.focus();
        else { focus(0); note('지도에서 출발할 곳을 눌러 주세요.'); }
      } catch { /* Optional handoff between screens. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [showing]);
  const origin = !showing && originFix?.point === stops[0]?.point ? originFix : undefined;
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
  const navigating = gps.tracking || gps.cue?.kind === 'arrived';
  const offRoute = gps.cue?.kind === 'off';
  useEffect(() => {
    if (navigating || gps.canRetry) {
      panel.current?.scrollTo(0,0);
      if (offRoute || gps.canRetry || !gps.tracking) {
        const frame = requestAnimationFrame(() => collapse(false));
        return () => cancelAnimationFrame(frame);
      }
    }
  }, [navigating, gps.canRetry, gps.tracking, offRoute]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = panel.current?.closest<HTMLElement>('.explorer');
    if (!viewport || !root) return;
    const resize = () => {
      if (viewport.scale !== 1) return;
      root.style.setProperty('--available', `${viewport.height}px`);
      root.classList.toggle('shortView', viewport.height < 580);
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);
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
    announce('');
    changePref(next);
  }
  function startGuide() {
    if (gps.tracking || waiting) return;
    panel.current?.scrollTo(0,0);
    announce('');
    // A pending one-shot fix must never replace an active navigation session.
    cancel();
    pin({ routes, i: index });
    gps.start();
  }
  function selectRoute(i: number) {
    if (!showing) return;
    collapse(false);
    panel.current?.scrollTo(0,0);
    cancel();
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
    fetch("./stations.json")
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
    fetch("./facilities.json")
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
      cancelLocation.current?.();
    };
    return cleanup;
  }, []);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [showing, active, status, error]);
  const local = useMemo(() => localSearch(query, stations), [query, stations]);
  const hits = [
    ...local.filter((p) => p.name === query.trim()),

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
    cancelLocation.current?.();
    cancelLocation.current = undefined;
    setLocationLine(undefined);
    setManualOrigin(false);
    setPlaceFailed(false);
    setAI(null);
    id.current++;
    note("");
    wait(false);
    locateBusy(false);
    setChoice(undefined);
    setInvalid(-1);
    setEstimate(undefined);
    setPin(undefined);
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
    if (estimate) { setPin(point); return; }
    if (showing) {
      note("다른 지점을 고르려면 ‘경로 수정’을 눌러 주세요.");
      return;
    }
    const i = manualOrigin || locating ? 0 : active >= 0 ? active : stops[0] ? 1 : 0;
    mark({ name: "지도 지정 · " + (i ? "도착지" : "출발지"), point }, i);
  }
  function applyOrigin(fix: Fix, adjusted = false) {
    const name = adjusted ? '지도에서 확인한 위치' : '현재 위치';
    setOriginFix(adjusted ? undefined : fix);
    set([{name, point:fix.point},stops[1]], [null,drafts[1]]);
    announce(adjusted ? '확인한 위치를 출발지로 설정했어요.' : `현재 위치를 출발지로 설정했어요. 오차 약 ${Math.ceil(fix.accuracy)}m`);
  }
  function locate() {
    if (busy) return;
    if (gps.tracking) {
      panel.current?.scrollTo(0,0);
      collapse(false);
      if (gps.canRetry) gps.retry();
      return;
    }
    if (locating) return cancel();
    close();
    announce('');
    collapse(false);
    panel.current?.scrollTo(0,0);
    locateBusy(true);
    const token = id.current;
    note('출발지를 지정하려면 위치 접근을 허용해 주세요. 최대 10초 동안 확인해요.');
    cancelLocation.current = locateOnce(fix => {
      if (token !== id.current) return;
      locateBusy(false);
      if (fix.accuracy <= 60) return applyOrigin(fix);
      note('');
      setLocationLine(undefined);
      setEstimate(fix);
      setPin(fix.point);
      panel.current?.scrollTo(0,0);
    }, kind => {
      if (token !== id.current) return;
      locateBusy(kind === 'weak');
      setManualOrigin(kind !== 'weak');
      setLocationLine(kind === 'denied' ? rodi.denied : kind === 'weak' ? rodi.weak : undefined);
      note({
        weak: '더 정확한 위치를 찾고 있어요. 최대 10초 기다려 주세요.',
        timeout: '정확한 위치를 찾지 못했어요. 출발지를 직접 선택해 주세요.',
        denied: locationBlockedByPage() ? blockedLocationMessage : '브라우저 주소창의 사이트 설정 → 위치 → 허용으로 바꾼 뒤 다시 시도해 주세요.',
        unsupported: '이 브라우저에서 위치를 확인할 수 없어요. 출발지를 직접 선택해 주세요.',
        outside: '국내 위치만 사용할 수 있어요. 출발지를 직접 선택해 주세요.',
      }[kind]);
    });
  }
  function requestOrigin(address: boolean) {
    enter(0);
    if (showing) {
      try { sessionStorage.setItem('ongil.originPrompt',address ? 'address' : 'map'); } catch { /* Open the editor anyway. */ }
      edit(); return;
    }
    if (address) inputs.current[0]?.focus();
    else note('지도에서 출발할 곳을 눌러 주세요.');
  }
  function promptField(i: number, message: string, noMatch = false) {
    focus(i);
    preserveFocus.current = true;
    inputs.current[i]?.focus({preventScroll:true});
    preserveFocus.current = false;
    setInvalid(i);
    setPlaceFailed(noMatch);
    note(message);
    panel.current?.scrollTo(0,0);
  }
  async function search(pair = stops, text = pair === stops ? drafts : [null,null]) {
    if (waiting || busy) return;
    if (estimate) { note('먼저 핀 위치를 확인하거나 취소해 주세요.'); return; }
    if (locating) { note('현재 위치를 찾고 있어요. 잠시 기다리거나 위치 확인을 취소해 주세요.'); return; }
    if (!navigator.onLine) { panel.current?.scrollTo(0,0); return; }
    const next = pair.slice();
    const pending = text.slice();
    close();
    announce('');
    const token = id.current;
    for (const i of [0,1]) {
      if (!next[i] && !pending[i]?.trim()) {
        promptField(i, i ? '도착지를 입력해 주세요.' : '출발지를 입력해 주세요.');
        return;
      }
    }
    inputs.current.forEach(input => input?.blur());
    wait(true);
    try {
      for (const i of [0,1]) {
        const name = pending[i]?.trim();
        if (!name) continue;
        note(`${i ? '도착지' : '출발지'} ‘${name}’ 검색 중…`);
        let matches: Place[] = localSearch(name, stations);
        if (!matches.length) {
          const suggest = () => {
            const alternatives = nearbySpellings(name, stations);
            if (!alternatives.length) return false;
            setChoice({i, name, matches: alternatives, next, pending, suggestion: true});
            note('');
            return true;
          };
          try { matches = await findPlaces(name, AbortSignal.timeout(9000)); }
          catch {
            if (token === id.current && !suggest()) promptField(i,'장소 검색에 연결되지 않았어요. 연결을 확인하거나 지도에서 골라 주세요.');
            return;
          }
          if (token === id.current && !matches.length && suggest()) return;
        }
        if (token !== id.current) return;
        if (!matches.length) {
          promptField(i, '검색 결과가 없어요. 다른 이름이나 지도에서 선택해 주세요.', true);
          return;
        }
        const normalize = (s:string) => s.replace(/\s/g,'').toLowerCase();
        const schools = matches.filter(p => normalize(p.name) === schoolName(name));
        const exact = schools.length ? schools : matches.filter(p => normalize(p.name) === normalize(name));
        if (exact.length !== 1 && matches.length > 1) {
          setChoice({i, name, matches, next, pending});
          note('');
          panel.current?.scrollTo(0,0);
          return;
        }
        next[i] = exact[0] ?? matches[0];
        pending[i] = null;
        change(next.slice());
        write(pending.slice());
      }
      const [a,b] = next;
      if (!a || !b) return;
      if (meters(a.point,b.point) < 15) {
        promptField(1,'출발지와 도착지가 같거나 너무 가까워요. 다른 도착지를 입력해 주세요.');
        return;
      }
      note('도보 경로를 찾고 있어요…');
      const options = await paths(a.point, b.point);
      if (token === id.current) {
        note('');
        change(next);
        write([null,null]);
        show(options);
        panel.current?.scrollTo(0, 0);
        collapse(false);
      }
    } catch (e) {
      if (token === id.current) note(e instanceof Error && e.name === 'Error' && /[가-힣]/.test(e.message) ? e.message : '도보 경로를 찾지 못했어요. 연결을 확인하거나 가까운 도로로 지점을 옮겨 주세요.');
    } finally {
      if (token === id.current) wait(false);
    }
  }
  function resolve(place: Place) {
    if (!choice) return;
    const next = choice.next.slice(), pending = choice.pending.slice();
    next[choice.i] = place;
    pending[choice.i] = null;
    change(next); write(pending);
    void search(next,pending);
  }
  function region(i: number) {
    const c = cities[i];
    set([c.from, { ...c.to }]);
    panel.current?.scrollTo(0, 0);
  }
  return (
    <main className="explorer" data-guiding={navigating}>
      <button className="skipMap" onClick={() => {collapse(false);requestAnimationFrame(() => (showing ? panel.current?.querySelector<HTMLButtonElement>('.navigationStart button') : inputs.current[0])?.focus());}}>지도 건너뛰기</button>
      {picker && <PreferencePicker first={picker === 'first'} pref={pref} finish={finishPicker}/>}
      <header className="bar">
        <button
          className="brand"
          onClick={() => {
            close();
            if (showing) edit();
            collapse(false);
            panel.current?.scrollTo(0, 0);
          }}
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
              panel.current?.scrollTo(0,0);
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
        <button className="prefs" aria-label="내 선호 설정" onClick={() => {
          history.pushState({plannerSettings:true},'');
          openPicker('settings');
        }}>
          <SlidersHorizontal />내 선호 설정
        </button>
      </header>
      <div className="workspace">
        <Atlas
          sections={paint ? parts : undefined}
          survey={survey}
          grid={grid ?? undefined}
          fix={estimate ? undefined : gps.tracking || gps.fix ? gps.fix : simulation ?? origin}
          estimate={estimate} pin={pinPoint}
          tracking={gps.tracking}
          canRetry={gps.canRetry}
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
          active={manualOrigin || locating ? 0 : active}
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
          <div className="sheetBody" ref={panel} inert={busy}
            onClickCapture={event => {
              // A second tap can land on a new action when the sheet changes.
              if (event.detail > 1 && (event.target as Element).closest('button')) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}>
            {gps.offline && <div className="alertBox" role="alert">인터넷 연결이 끊겼어요. 연결 후 다시 시도해 주세요.</div>}
            {preferenceNotice && <div className="preferenceNotice" role="status">{preferenceNotice}<button aria-label="적용 안내 닫기" onClick={() => announce('')}><X size={16}/></button></div>}
            {(!waiting || showing) && (status || error || layerError || grid === null) && (
              <div className="alertBox" id="plannerStatus" role="status">
                {status || error || "시설 자료를 불러오지 못했어요."}
              </div>
            )}
            {estimate && pinPoint && <section className="pinCheck">
              <h2>{rodi.confirmPin}</h2>
              <p>오차 약 {Math.ceil(estimate.accuracy)}m예요. 핀을 끌거나 지도를 눌러 출발지를 맞춰 주세요.</p>
              <div><button onClick={cancel}>취소</button><button onClick={() => applyOrigin({...estimate,point:pinPoint},true)}>여기서 출발</button></div>
            </section>}
            {manualOrigin && <div className="locationFallback"><button onClick={locate}>다시 시도</button><button onClick={() => requestOrigin(true)}>주소 검색</button><button onClick={() => requestOrigin(false)}>지도에서 선택</button></div>}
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
                    {navigating ? (gps.cue?.kind === 'arrived' ? '목적지 도착' : gps.canRetry ? 'GPS 안내 대기' : gps.fix ? 'GPS 안내 중' : '위치 확인 중') : simulation ? '모의 이동 중' : `${index === ranking!.mine.i ? '추천 경로' : '선택한 경로'} · ${index + 1}번`}
                  </h1>
                  {!simulation && <Speech text={locationLine ?? gps.speech ?? (gps.tracking ? undefined : resultLine)} />}
                  {!navigating && <><b className="journeyTime">{time(rows[index].seconds)} <span>· {rows[index].d.toLocaleString('ko-KR')}m</span></b>
                  <p className="chosenPlaces">{stops[0]?.name} → {stops[1]?.name}</p></>}
                </div>
                <GuideStart gps={gps} start={startGuide} simulating={!!simulation} />
                {!navigating && <div className="whyRoute"><p>
                    {index === ranking!.mine.i
                      ? ranking!.reason
                      : `내 조건 추천은 ${ranking!.mine.i + 1}번 길이에요.`}
                  </p>
                  {nampoComparison && (
                    <p className="nampoComparison">{nampoComparison}</p>
                  )}
                </div>}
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
                {routes.length > 1 && routes.map((r, i) => (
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
                      {i === index ? '✓ ' : ''}{i + 1}번{i === ranking!.mine.i ? ' · 추천' : ''}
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

                <details className="moreWalk"><summary>길찾기 조건과 경로별 상세 분석</summary>
                <Conditions key={`criteria-${formVersion}`} text={sentence} type={typeSentence} pref={pref} update={update} onFeedback={setAI} />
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
                </details>
                {!gps.tracking && !gps.fix && (
                  <Replay
                    key={`replay-${index}`}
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
                <details className="moreWalk"><summary>자동 학습 설정</summary><LearningPanel learning={learning} /></details>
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
                <details className="moreWalk"><summary>주변 시설과 조사 자료</summary>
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
                {extras}</details>
              </>
            ) : (
              <>
                <h1 className="planningTitle">
                  <Mascot
                    pose={
                      error || failed || gps.offline || locationLine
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
                  <Speech text={choice ? '목록에서 장소를 골라 줘!' : locationLine ?? (gps.offline ? rodi.offline : placeFailed ? rodi.noPlace : aiLine ?? (waiting ? rodi.routing : invalid >= 0 ? (invalid ? '도착지를 확인해 줘!' : '출발지를 확인해 줘!') : active >= 0 ? rodi.search : rodi.welcome))} />
                </h1>
                {choice && <section className="placeChoices" role="group" aria-label="장소 선택" aria-live="polite">
                  <h2>{choice.suggestion ? `‘${choice.name}’ 대신 이곳을 찾으셨나요?` : rodi.which(choice.name)}</h2>
                  {choice.matches.map((place,i) => <button key={i} onClick={() => resolve(place)}>
                    <MapPin size={21}/><span>{place.name}<small>{place.area}</small></span><ChevronRight size={19}/>
                  </button>)}
                  <button onClick={() => {enter(choice.i); inputs.current[choice.i]?.focus();}}>다시 입력하기</button>
                </section>}
                <div className="places">
                  {[0, 1].map((i) => (
                    <form
                      key={i}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void search();
                      }}
                      className={"place " + (active === i ? "current" : "") + (invalid === i ? " needsInput" : "")}
                    >
                      <i /><label className="fieldName" htmlFor={`stop-${i}`}>{i ? '도착' : '출발'}</label>
                      <input
                        id={`stop-${i}`}
                        readOnly={waiting}
                        aria-label={i ? "도착지 검색" : "출발지 검색"}
                        name={i ? 'destination' : 'origin'}
                        aria-describedby={invalid === i ? 'plannerStatus' : undefined}
                        autoComplete="off"
                        maxLength={100}
                        ref={(el) => {
                          inputs.current[i] = el;
                        }}
                        value={
                          drafts[i] ??
                          (stops[i]?.name || "")
                        }
                        placeholder={i ? "도착지 검색…" : "출발지 검색…"}
                        aria-invalid={invalid === i}
                        enterKeyHint="search"
                        onFocus={(e) => {
                          if (preserveFocus.current || waiting) return;
                          if (active !== i) enter(i);
                          if (stops[i]) e.currentTarget.select();
                        }}
                        onChange={(e) => {
                          cancel();
                          focus(i);
                          const value = e.target.value;
                          write(drafts.map((v, j) => (i === j ? value || null : v)));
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
                        <button aria-label="입력한 장소로 도보 길찾기">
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
                <button className="find" onClick={() => void search()} disabled={waiting || locating} aria-busy={waiting}>
                  <Footprints size={20} />{waiting ? '경로 찾는 중…' : locating ? '위치 확인 중…' : '도보 길찾기'}
                </button>
                {waiting && <div className="searchProgress" role="status">{status}</div>}
                    <div className="options">
                      <button onClick={locate}>
                        <LocateFixed size={16} />
                        {locating ? '위치 확인 취소' : '현재 위치에서 출발'}
                      </button>
                      <button onClick={() => {set([null, null]); update(initialPref); typeSentence(''); resetForm(n=>n+1); setOriginFix(undefined); announce('길찾기 입력과 조건을 초기화했어요.'); panel.current?.scrollTo(0,0);}}>
                        <X size={16} />
                        초기화
                      </button>
                    </div>
                {active >= 0 && (
                  <div className="matches">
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
                )}
                  <>
                    <details className="moreWalk"><summary><SlidersHorizontal size={18}/>{process.env.NEXT_PUBLIC_PAGES !== 'yes' && 'AI · '}길찾기 조건 <small>{labels[pref.priority]} 우선</small></summary>
                    <Conditions key={`criteria-${formVersion}`} text={sentence} type={typeSentence} pref={pref} update={update} onFeedback={setAI} /></details>
                    <Bookmarks
                      key={JSON.stringify(stops)}
                      stops={stops}
                      mark={mark}
                      search={(pair) => {
                        set(pair);
                        void search(pair);
                      }}
                    />
                    <Review learning={learning} update={update} />
                    <details className="moreWalk"><summary>자동 학습 설정</summary><LearningPanel learning={learning} /></details>
                    <details className="moreWalk"><summary>예시 코스와 가상 체험</summary>
                    <button
                      className="schoolTrip"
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
                    <button className="tryDemo" onClick={demo}>
                      <Navigation2 size={21} />
                      <span>
                        로디랑 걸어보기
                        <em>가상 경로로 추천과 알림을 확인해요</em>
                      </span>
                      <ChevronRight size={18} />
                    </button></details>
                  </>
              </>
            )}
            <details className="credits">
              <summary>
                <Info size={15} />
                지도 및 자료 안내
              </summary>
              <p>
                부산역에서 초량역까지는 미리 조회한 예시예요. 외부 장소 검색어는 Photon, 도보
                길찾기의 두 지점은 OSRM에 전달돼요. 광양읍 자체 도로망을 쓸 때는
                길찾기 지점을 보내지 않아요. 길찾기 입력과 조건은 이 탭에서만 유지돼요.
                초기화를 누르면 즐겨찾기와 평가 기록은 남고 길찾기 입력과 조건만 지워져요.
              </p>
              <p>
                시설은 확대하면 일부가 표시돼요. 운영 여부와 안전을 보장하지
                않아요. 야간 조명은 자료가 있는 8개 시군구에서 경로 양쪽 30m 안에 등록된 조명만 세요. 범죄주의구간은 미연결이에요.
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
              <a href="./facilities.json" download>
                시설
              </a>{" "}
              ·{" "}
              <a href="./stations.json" download>
                역 정보
              </a>{" "}
              (2026-12-23 UTC)
              <br />
              서울 예시 지도 · OpenFreeMap (2026-12-20){" "}
              <a href="./central-13970.pbf" download>
                서쪽
              </a>{" "}
              ·{" "}
              <a href="./central-13971.pbf" download>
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
