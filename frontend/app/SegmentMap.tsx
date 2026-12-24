import { useEffect, useState, useRef, useEffectEvent } from "react";
import type { InputRoute, Segment, Recommendation } from "../lib/api-types";
import { duration, nameOf } from "../lib/trip";
import { fromGeo } from "./coordinates";
import "leaflet/dist/leaflet.css";
const colors = {
  GREEN: "#14754b",
  YELLOW: "#cc8500",
  RED: "#d83b45",
  GRAY: "#66748c",
};
const labels = {
  GREEN: "상대적 저위험",
  YELLOW: "주의",
  RED: "높은 주의",
  GRAY: "정보 부족",
};
const title = (s: Segment) => (s.blocked ? "통행금지" : labels[s.color]);
export function SegmentMap({
  routes,
  index,
  segments,
  choose,
  sample,
}: {
  routes: InputRoute[];
  index: number;
  segments?: Segment[];
  choose: (i: number) => void;
  sample: boolean;
}) {
  const box = useRef<HTMLDivElement>(null),
    [focus, setFocus] = useState(0),
    [failed, fail] = useState(false);
  const select = useEffectEvent(choose);
  useEffect(() => {
    let disposed = false,
      map: import("leaflet").Map | undefined;
    import("leaflet")
      .then((L) => {
        if (!box.current || disposed) return;
        const m = (map = L.map(box.current, {
          attributionControl: false,
          scrollWheelZoom: false,
        }));
        L.control.attribution({ prefix: false }).addTo(m);
        if (!sample)
          L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          })
            .on("tileerror", () => {
              if (!disposed) fail(true);
            })
            .addTo(m);
        const lines = routes.map((r) => r.geometry.coordinates.map(fromGeo));
        m.fitBounds(L.latLngBounds(lines.flat()), {
          padding: [32, 32],
          maxZoom: 18,
        });
        lines.forEach((line, i) => {
          if (i !== index)
            L.polyline(line, { weight: 7, color: "#7486ac", dashArray: "7 8" })
              .on("click", () => select(i))
              .addTo(m);
        });
        const line = lines[index];
        L.polyline(line, {
          color: segments ? "#fff" : "#3154be",
          weight: 11,
        }).addTo(m);
        segments?.forEach((s, i) =>
          L.polyline(s.geometry.coordinates.map(fromGeo), {
            color: s.blocked ? "#25212f" : colors[s.color],
            weight: 8,
          })
            .on("click", () => setFocus(i))
            .addTo(m),
        );
        [line[0], line.at(-1)!].forEach((p, i) =>
          L.circleMarker(p, {
            radius: 7,
            color: "white",
            fillOpacity: 1,
            fillColor: "#172746",
          })
            .bindTooltip(i ? "도착" : "출발", {
              permanent: true,
              direction: "right",
            })
            .addTo(m),
        );
      })
      .catch(() => {
        if (!disposed) fail(true);
      });
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [routes, index, segments, sample]);
  const s = segments?.[focus] ?? segments?.[0];
  return (
    <>
      <div
        ref={box}
        className="mapbox diagram"
        aria-label="선택한 경로의 구간 지도"
      />
      {failed && (
        <p role="alert">배경 지도를 열 수 없어요. 목록을 확인해 주세요.</p>
      )}
      <div className="legend">
        {Object.entries(labels).map(([k, v]) => (
          <span key={k}>
            <i style={{ background: colors[k as keyof typeof colors] }} />
            {v}
          </span>
        ))}
      </div>
      {s && (
        <>
          <div className="info" aria-live="polite">
            <b>
              {focus + 1}구간 · {title(s)}
            </b>
            <br />
            {s.reason || "추가 근거 없음"}
            <br />
            {+s.length_m.toFixed(1)}m · 충족률 {Math.round(s.coverage * 100)}% ·
            지수 {s.risk_score ?? "정보 부족"}
          </div>
          <details className="notice">
            <summary>구간별 근거 {segments!.length}개</summary>
            {segments!.map((seg, i) => (
              <button
                className="segment"
                key={seg.segment_id}
                aria-pressed={i === focus}
                onClick={() => setFocus(i)}
              >
                {i + 1}. {title(seg)} · {seg.reason} ·{" "}
                {+seg.length_m.toFixed(1)}m · 충족률{" "}
                {Math.round(seg.coverage * 100)}%
              </button>
            ))}
          </details>
        </>
      )}
    </>
  );
}
export function Cards({
  result,
  routes,
  index,
  choose,
}: {
  result?: Recommendation;
  routes: InputRoute[];
  index: number;
  choose: (i: number) => void;
}) {
  const tags = {
    FASTEST: "가장 빠름",
    LOWEST_RISK: "환경 지수 최저",
    PERSONALIZED: "내 맞춤",
  };
  return (
    <>
      {routes.map((r, i) => {
        const t = result?.routes.find((a) => a.route_id === r.route_id);
        return (
          <button
            key={r.route_id}
            className="choice routecard"
            aria-pressed={index === i}
            onClick={() => choose(i)}
          >
            <span>
              <b>
                {t ? nameOf(t) : `도보 ${i + 1}`} ·{" "}
                {duration(r.duration_minutes)}
              </b>{" "}
              {Math.round(r.distance_m)}m
              <em>
                추가{" "}
                {t?.extra_minutes != null
                  ? duration(t.extra_minutes)
                  : t
                    ? "미확인"
                    : duration(
                        r.duration_minutes -
                          Math.min(
                            ...routes.map((path) => path.duration_minutes),
                          ),
                      )}{" "}
                · 환경 지수 {t?.risk_score ?? "정보 부족"}
              </em>
              {t?.excluded_reason && <em>추천 제외 · {t.excluded_reason}</em>}
              {result &&
                (Object.keys(tags) as (keyof typeof tags)[]).map(
                  (k) =>
                    result.recommendations[k] === r.route_id && (
                      <small key={k}>{tags[k]}</small>
                    ),
                )}
            </span>
          </button>
        );
      })}
    </>
  );
}
