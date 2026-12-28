import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { meters } from "../lib/walk";
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  CornerLeftDown,
  Flag,
  LocateFixed,
  MapPinOff,
  Watch,
  Share2,
  Pause,
  Navigation,
  TriangleAlert,
} from "lucide-react";
import {
  decodeLine,
  directions,
  encodeLine,
  type TurnCursor,
  type Fix,
  type Cue,
} from "../lib/bearings";
import type { Point } from "../lib/api-types";
import { blockedLocationMessage, locationBlockedByPage, readFix } from "../lib/locationFix";
import { rodi, turnHint } from "../lib/rodi";
import "./gps.css";

export function usePosition(line?: Point[]) {
  const [buzz, enable] = useState(false),
    [still, check] = useState(false);
  const anchor = useRef<{ point: Point; time: number } | null>(null);
  const resume = useCallback(() => {
    anchor.current = null;
    check(false);
  }, []);
  const [tracking, track] = useState(false),
    [hint, setHint] = useState<ReturnType<typeof turnHint>>(),
    [fix, setFix] = useState<Fix>(),
    [message, say] = useState("");
  const [cue, setCue] = useState<Cue>();
  const [issue, setIssue] = useState<"weak" | "denied" | "retry" | "resumed">();
  const [screenWarning, warn] = useState(false);
  const [offline, disconnected] = useState(false);
  const retry = useRef<() => void>(() => {});
  const cancel = useRef<() => void>(() => {});
  useEffect(() => {
    const sync = () => disconnected(!navigator.onLine);
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, []);
  const reset = useCallback(() => {
    resume();
    setFix(undefined);
    setCue(undefined);
    setIssue(undefined);
    setHint(undefined);
    warn(false);
  }, [resume]);
  function start() {
    reset();
    say("GPS 수신 중…");
    track(true);
  }
  function stop() {
    cancel.current();
    reset();
    track(false);
    say(tracking ? "안내를 종료했어요." : "");
  }
  useEffect(() => {
    if (!tracking || !line) return;
    const stages = new Map<number, number>();
    const cursor: TurnCursor = { passed: 0 };
    let ended = false, suspended = false, generation = 0;
    let watch: number | undefined, timer: number | undefined, greeting: number | undefined;
    let lock: WakeLockSentinel | undefined;
    let removePermissionListener: (() => void) | undefined;
    function clear() {
      generation++;
      removePermissionListener?.();
      removePermissionListener = undefined;
      cursor.passed = 0;
      window.clearTimeout(timer);
      window.clearTimeout(greeting);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      watch = undefined;
      void lock?.release().catch(() => {});
      lock = undefined;
    }
    function end() {
      ended = true;
      clear();
    }
    cancel.current = end;
    async function keepAwake(id: number) {
      try {
        const handle = await navigator.wakeLock.request("screen");
        if (generation !== id) return void handle.release().catch(() => {});
        lock = handle;
        handle.addEventListener("release", () => {
          if (id === generation) warn(true);
        });
      } catch {
        if (generation === id) warn(true);
      }
    }
    function listen(again: boolean) {
      if (ended || !line || document.hidden) return;
      const path = line;
      clear();
      const id = generation;
      suspended = false;
      reset();
      say("GPS 수신 중…");
      let returning = again;
      function fail(denied = false) {
        if (generation !== id) return;
        clear();
        setFix(undefined);
        setCue(undefined);
        setIssue(denied ? "denied" : "retry");
        if (!denied) return say("위치를 확인하지 못했어요. 안내 이어가기를 눌러 주세요.");
        if (locationBlockedByPage()) return say(blockedLocationMessage);
        say("주소창의 사이트 설정 → 위치 → 허용으로 바꿔 주세요. 휴대폰 설정에서도 브라우저의 위치 접근을 켜 주세요.");
        const waiting = generation;
        void navigator.permissions?.query({ name: 'geolocation' }).then(permission => {
          if (generation !== waiting || ended) return;
          const onChange = () => {
            if (permission.state === 'granted' && generation === waiting) listen(true);
          };
          permission.addEventListener('change', onChange);
          removePermissionListener = () => permission.removeEventListener('change', onChange);
        }).catch(() => { /* Manual retry remains available. */ });
      }
      function weak() {
        if (generation !== id) return;
        cursor.passed = 0;
        setFix(undefined);
        setCue(undefined);
        setIssue("weak");
        say("GPS 오차가 커요. 하늘이 보이는 곳에서 잠시 기다려 주세요.");
      }
      if (locationBlockedByPage()) return fail(true);
      void keepAwake(id);
      timer = window.setTimeout(fail, 15000);
      try {
        const token = navigator.geolocation.watchPosition(position => {
          if (generation !== id || document.hidden) return;
          const pos = readFix(position);
          if (!pos) return weak();
          const { timestamp } = position;
          const { point } = pos;
          const age = Math.abs(Date.now() - timestamp);
          window.clearTimeout(timer);
          if (!anchor.current || meters(anchor.current.point, point) > 22) {
            anchor.current = { point, time: timestamp };
            check(false);
          } else if (timestamp - anchor.current.time >= 180000) check(true);
          const next = directions(path, pos, cursor);
          setCue(next);
          setHint(turnHint(next, stages));
          setFix(pos);
          say("");
          if (next.kind === "arrived") {
            end();
            setIssue(undefined);
            track(false);
            return;
          }
          if (returning) {
            returning = false;
            setIssue("resumed");
            greeting = window.setTimeout(() => setIssue(v => v === "resumed" ? undefined : v), 1800);
          } else setIssue(v => v === "weak" ? undefined : v);
          timer = window.setTimeout(() => {
            if (generation !== id) return;
            weak();
            timer = window.setTimeout(fail, 15000);
          }, 15000 - age);
        }, e => {
          if (e.code === 2) weak();
          else fail(e.code === 1);
        }, { maximumAge: 0, enableHighAccuracy: true, timeout: 15000 });
        if (generation === id) watch = token;
        else navigator.geolocation.clearWatch(token);
      } catch { fail(); }
    }
    retry.current = () => listen(true);
    function hide() {
      if (ended || suspended) return;
      suspended = true;
      clear();
    }
    function visibility() {
      if (document.hidden) hide();
      else if (suspended) listen(true);
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", visibility);
    if (document.hidden) hide();
    else listen(false);
    return () => {
      end();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
    };
  }, [line, tracking, reset]);
  const canRetry = tracking && (issue === "retry" || issue === "denied");
  const speech = cue?.kind === "arrived" ? rodi.arrived : issue === "denied" ? rodi.denied
    : cue?.kind === "off" ? rodi.off : cue?.kind === "reverse" ? rodi.reverse
    : offline ? rodi.offline : issue === "resumed" ? rodi.resumed
    : issue === "weak" || issue === "retry" ? rodi.weak : cue ? hint?.text : undefined;
  const pattern =
    cue &&
    (["left", "right", "back"].includes(cue.kind) && cue.distance > 35
      ? "straight"
      : cue.kind);
  useEffect(() => {
    if (buzz && pattern && pattern !== "straight")
      navigator.vibrate?.(patterns[pattern]);
  }, [buzz, pattern]);
  return {
    tracking, speech, offline, canRetry, retry: () => retry.current(),
    screenWarning: tracking && !canRetry && screenWarning,
    worried: offline || cue?.kind === "off" || cue?.kind === "reverse" || canRetry || issue === "weak",
    hint: cue ? hint : undefined,
    fix,
    cue,
    message,
    start,
    stop,
    buzz,
    enable,
    still,
    resume,
  };
}
const patterns = {
  left: [100],
  right: [100, 120, 100],
  back: [100, 100, 100, 100, 100],
  off: [500, 200, 500],
  reverse: [500, 200, 500],
  arrived: [550],
};
type GPS = ReturnType<typeof usePosition>;
export const icons = {
  left: CornerUpLeft,
  right: CornerUpRight,
  back: CornerLeftDown,
  straight: ArrowUp,
  arrived: Flag,
  off: MapPinOff,
  reverse: TriangleAlert,
};
function Turn({ cue }: { cue: Cue }) {
  const ahead = (cue.kind === 'left' || cue.kind === 'right') && cue.distance > 30;
  const Icon = icons[ahead ? 'straight' : cue.kind];
  const warn = cue.kind === "off" || cue.kind === "reverse";
  return (
    <div role="status" className={"turnCue" + (warn ? " caution" : "")}>
      <Icon strokeWidth={2.6} />
      <div>
        <b>{ahead ? '직진' : cue.text}</b>
        <span>
          {ahead ? `약 ${cue.distance}m 후 ${cue.text}` : cue.kind === "off"
            ? `경로까지 약 ${cue.distance}m`
            : cue.kind === "reverse"
              ? "반대 방향 이동 감지"
              : cue.kind === "arrived"
                ? "GPS 종료"
                : cue.kind === "straight"
                  ? `약 ${cue.remaining}m 남음`
                  : `약 ${cue.distance}m 앞`}
        </span>
      </div>
    </div>
  );
}
function Face({ gps, exit }: { gps: GPS; exit?: () => void }) {
  return (
    <div className="watchView">
      <div className="watchDial">
        {gps.still && gps.tracking && gps.fix ? (
          <button onClick={gps.resume}>3분째 정지 중 · 괜찮아요</button>
        ) : gps.cue ? (
          <Turn cue={gps.cue} />
        ) : (
          <div className="watchWait">
            <Navigation />
            <b>{gps.message || "로디로드 · 도보 안내"}</b>
          </div>
        )}
        <Recovery gps={gps} />
        {gps.tracking ? (
          <button onClick={gps.stop}>
            <Pause size={14} />
            안내 종료
          </button>
        ) : (
          <button onClick={gps.start}>
            <LocateFixed size={15} />
            GPS 시작
          </button>
        )}
        {!gps.tracking && (
          <button
            disabled={typeof navigator.vibrate !== "function"}
            onClick={() => gps.enable(!gps.buzz)}
          >
            {typeof navigator.vibrate !== "function"
              ? "진동 미지원"
              : gps.buzz
                ? "진동 끄기"
                : "진동 켜기"}
          </button>
        )}
        {exit && (
          <button className="leaveWatch" onClick={exit}>
            지도 보기
          </button>
        )}
      </div>
    </div>
  );
}
export function WatchPage({ token }: { token: string }) {
  const line = useMemo(() => decodeLine(token), [token]);
  const gps = usePosition(line.length ? line : undefined);
  if (!line.length)
    return (
      <div className="watchView">
        <div className="watchDial">
          경로를 읽지 못했어요. 휴대폰에서 링크를 다시 보내 주세요.
        </div>
      </div>
    );
  return <Face gps={gps} />;
}
function Recovery({ gps }: { gps: GPS }) {
  if (gps.canRetry) return <button className="gpsRetry" onClick={gps.retry}>안내 이어가기</button>;
  return gps.screenWarning ? <p role="status">화면을 켜 두세요.</p> : null;
}
export function GuideStart({ gps, start, simulating }: { gps: GPS; start: () => void; simulating?: boolean }) {
  return (
    <div className="navigationStart">
      {gps.cue && <Turn cue={gps.cue} />}
      {gps.message && <p role="status">{gps.message}</p>}
      <Recovery gps={gps} />
      <div className="guideButtons">
        <button onClick={gps.tracking ? gps.stop : start}>
          {gps.tracking ? <Pause size={17} /> : <LocateFixed size={18} />}
          {gps.tracking ? gps.canRetry ? "안내 요청 취소" : "안내 종료" : "GPS 안내 시작"}
        </button>
      </div>
      {!gps.tracking && !gps.fix && <small>{simulating ? 'GPS를 시작하면 모의 이동을 종료하고 실제 위치를 확인해요.' : '걸음에 맞춰 안내하려면 위치 접근을 허용해 주세요.'}</small>}
    </div>
  );
}
export function GuideControls({ gps, line }: { gps: GPS; line: Point[] }) {
  const [dial, open] = useState(false),
    [copied, markCopied] = useState(false),
    [vibration, report] = useState(""),
    [msg, note] = useState("");
  async function copyForPhone() {
    try {
      const token = encodeLine(line);
      if (!decodeLine(token).length) {
        note("이 경로는 워치에서 읽기 어려워요. 짧은 구간으로 나눠 주세요.");
        return;
      }
      await navigator.clipboard.writeText(
        location.origin + location.pathname + "#watch=" + token,
      );
      markCopied(true);
      note("복사했어요. 아이폰 로디로드 앱에서 붙여넣고 워치로 보내세요.");
    } catch {
      note("복사 권한을 확인하거나 아래 경로 링크 공유에서 복사해 주세요.");
    }
  }
  async function send() {
    const url =
      location.origin + location.pathname + "#watch=" + encodeLine(line);
    try {
      if (navigator.share) {
        await navigator.share({ title: "로디로드 · 워치 길 안내", url });
        note("워치에서 링크를 열고 GPS 시작을 눌러 주세요.");
      } else {
        await navigator.clipboard.writeText(url);
        note("경로 링크를 복사했어요. 내 워치로 보내 주세요.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        note("링크를 복사했어요. 내 워치로 보내 주세요.");
      } catch {
        note("공유를 사용할 수 없어요. 휴대폰의 화살표 화면을 이용해 주세요.");
      }
    }
  }
  return (
    <div className="gpsPanel">
      {gps.still && gps.tracking && gps.fix && (
        <button className="sharePath" onClick={gps.resume}>
          3분간 이동이 적어요 · 괜찮아요
        </button>
      )}
      {gps.tracking && gps.fix && (
        <details>
          <summary>보호자에게 위치 문자 준비</summary>
          <p>
            현재 위치를 한 번만 넣어요. 문자 앱에서 받는 사람과 내용을 확인한 후
            직접 보내세요.
          </p>
          <a
            href={
              "sms:?body=" +
              encodeURIComponent(
                `귀가 중이에요. 연락 부탁해요. 현재 위치: https://maps.google.com/?q=${gps.fix.point[1]},${gps.fix.point[0]}`,
              )
            }
          >
            위치를 포함해 문자 앱 열기
          </a>
        </details>
      )}
      <details>
        <summary>워치와 화살표 안내</summary>
        <button className="sharePath" onClick={() => open(true)}>
          <Watch size={18} />
          화살표 화면
        </button>
      </details>
      {gps.fix && (
        <p>
          위치 오차 약 {Math.ceil(gps.fix.accuracy)}m
          {gps.cue && ["left", "right", "back"].includes(gps.cue.kind)
            ? ` · 남은 거리 ${gps.cue.remaining}m`
            : ""}
        </p>
      )}
      <details className="journeyBox">
        <summary>워치 진동 시험</summary>
        <label>
          <input
            type="checkbox"
            checked={gps.buzz}
            onChange={(e) => {
              const supported = typeof navigator.vibrate === "function";
              gps.enable(e.target.checked && supported);
              report(supported ? "" : "이 브라우저는 진동을 지원하지 않아요.");
            }}
          />
          이 기기에서 안내 진동 사용
        </label>
        <div className="row">
          {(["left", "right", "off", "arrived"] as const).map((k, i) => (
            <button
              key={k}
              onClick={() =>
                report(
                  navigator.vibrate?.(patterns[k])
                    ? "진동을 요청했어요. 기기에서 확인해 주세요."
                    : "진동을 사용할 수 없어요.",
                )
              }
            >
              {
                ["좌회전 1회", "우회전 2회", "이탈 길게 2회", "도착 길게 1회"][
                  i
                ]
              }
            </button>
          ))}
        </div>
        <p role="status">{vibration}</p>
      </details>
      <details>
        <summary>애플워치로 보내기 · 워치 링크</summary>
        <p>
          선택한 길의 출발·도착 도로와 경로가 링크에 포함돼요. 내 기기에만
          보내세요. 실시간 위치는 공유하지 않아요.
        </p>
        <button className="sharePath" onClick={copyForPhone}>
          <Watch size={17} />
          아이폰 로디로드 앱용 경로 복사
        </button>
        <p>
          아이폰과 애플워치에 로디로드 앱을 별도로 설치해야 해요. 아이폰 앱에서
          붙여넣고, 워치 앱을 연 뒤 전송하세요. 복사한 경로는 클립보드에 남을 수
          있어요.
        </p>
        <p role="status">{msg}</p>
        {copied && (
          <a className="sharePath openPhone" href="ongilwalk://import">
            설치한 아이폰 로디로드 앱 열기
          </a>
        )}
        <p>
          브라우저와 위치 권한을 지원하는 워치에서 링크를 열고 GPS를 시작하세요.
          워치 자체 위치로 계산하며 화면을 닫으면 멈춰요.
        </p>
        <button className="sharePath" onClick={send}>
          <Share2 size={16} />
          워치용 경로 링크 보내기
        </button>
      </details>
      <p>
        화면에 돌아오면 위치를 다시 확인해요. 화살표는 경로 모양으로 추정한 다음 방향이에요. 실제
        횡단보도와 통행 표지를 먼저 확인하세요.
      </p>
      {dial && <Face gps={gps} exit={() => open(false)} />}
    </div>
  );
}
