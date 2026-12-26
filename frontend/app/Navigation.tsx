import { useEffect, useState } from "react";
import type { Route } from "../lib/api-types";
import { guidance } from "../lib/api-client";
import { near } from "../lib/walk";
import PhoneGuide from "./PhoneGuide";

export default function Navigation({
  route,
  sample,
}: {
  route: Route;
  sample: boolean;
}) {
  const [running, start] = useState(false),
    [consent, agree] = useState(false),
    [message, say] = useState(""),
    [alerts, show] = useState<string[]>([]);
  useEffect(() => {
    if (!running) return;
    let active = true,
      id: number | undefined,
      timer: number | undefined;
    const seen = new Set<string>(),
      warnings = guidance(route).notices;
    const segments = route.segments.filter((s) =>
      warnings.some((n) => n.segment_id === s.segment_id),
    );
    function stop() {
      if (!active) return;
      active = false;
      if (id !== undefined) navigator.geolocation.clearWatch(id);
      clearInterval(timer);
    }
    function leave() {
      stop();
      start(false);
      say("위치 확인을 멈췄어요.");
    }
    function update(point: [number, number]) {
      const detected = near(segments, point, seen);
      if (detected.length)
        show((prev) => [
          ...detected.map(
            (s) =>
              `${route.segments.indexOf(s) + 1}구간 · ${s.reason || warnings.find((n) => n.segment_id === s.segment_id)?.message}`,
          ),
          ...prev,
        ]);
    }
    if (sample) {
      let i = 0;
      timer = window.setInterval(() => {
        if (!active) return;
        const s = route.segments[i++];
        if (!s) {
          stop();
          start(false);
          say("모의 이동이 끝났어요.");
          return;
        }
        say(`모의 이동 · ${i}/${route.segments.length}구간`);
        update(s.center);
      }, 1000);
    } else if (consent) {
      const error = () => {
        if (active) {
          leave();
          say("위치를 확인할 수 없어요. 권한과 신호를 확인해 주세요.");
        }
      };
      try {
        id = navigator.geolocation.watchPosition(
          (p) => {
            if (!active) return;
            const { accuracy, longitude, latitude } = p.coords;
            if (
              !Number.isFinite(accuracy) ||
              accuracy > 30 ||
              Math.abs(Date.now() - p.timestamp) > 15000
            ) {
              say("위치 오차가 크거나 오래됐어요. 접근 판단을 보류해요.");
              return;
            }
            say("위치 확인 중 · 주의 구간 50m 이내에서 알려드려요.");
            update([longitude, latitude]);
          },
          error,
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        );
      } catch {
        error();
      }
    }
    const visibility = () => {
      if (document.hidden) leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stop();
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [route, running, consent, sample]);
  return (
    <>
      <p className="note">
        {sample
          ? "실제 위치를 사용하지 않는 모의 이동이에요."
          : "화면이 열려 있을 때만 안내해요. 위치 원본은 저장하거나 전송하지 않아요."}
      </p>
      {!sample && (
        <label className="tick">
          <input
            type="checkbox"
            disabled={running}
            checked={consent}
            onChange={(e) => agree(e.target.checked)}
          />
          이동 중 위치 확인에 동의해요
        </label>
      )}
      <button
        className="locate"
        disabled={!sample && !consent}
        onClick={() => {
          if (!running) show([]);
          say(running ? "안내를 멈췄어요." : "이동을 시작해요.");
          start(!running);
        }}
      >
        {running ? "안내 멈추기" : sample ? "모의 이동 시작" : "위치 안내 시작"}
      </button>
      <p className="note" role="status">
        {message}
      </p>
      <div aria-live="polite">
        {alerts.map((a) => (
          <div key={a} className="info">
            {a}
          </div>
        ))}
      </div>
      <PhoneGuide
        dim={`${Math.round(route.low_light_m)}m`}
        distance={Math.round(route.distance_m)}
      />
    </>
  );
}
