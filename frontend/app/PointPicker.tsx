import { useEffect, useRef, useState, useEffectEvent } from "react";
import type { Map, LayerGroup } from "leaflet";
import { LocateFixed } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { fromGeo, toGeo, type Geo } from "./coordinates";
import places from "../lib/places.json";

type Props = {
  points: (Geo | null)[];
  setPoints: (value: (Geo | null)[]) => void;
};
const names = ["출발", "도착"];
function Matches({
  items,
  onSelect,
}: {
  items: [string, number[]][];
  onSelect: (point: Geo) => void;
}) {
  return items.map(([name, p]) => (
    <button className="segment" key={name} onClick={() => onSelect(p as Geo)}>
      {name}
    </button>
  ));
}
export default function PointPicker({ points, setPoints }: Props) {
  const [query, search] = useState("");
  const matches = Object.entries(places)
    .filter(([name]) =>
      name.replaceAll(" ", "").includes(query.replaceAll(" ", "")),
    )
    .slice(0, 6);
  const place = (p: Geo | null) =>
    Object.entries(places).find(([, v]) => v === p)?.[0] ??
    (p ? "지도 지정" : "선택");
  const el = useRef<HTMLDivElement>(null),
    request = useRef(0);
  const [active, select] = useState(points[0] ? 1 : 0),
    [busy, wait] = useState(false),
    [message, say] = useState("지도에서 출발지와 도착지를 차례로 눌러주세요.");
  const [failed, fail] = useState(false),
    [manual, open] = useState(false);
  const [view, ready] = useState<{
    L: typeof import("leaflet");
    map: Map;
    markers: LayerGroup;
  }>();
  function cancel() {
    request.current++;
    wait(false);
  }
  function mark(point: Geo, index: number, center = true) {
    cancel();
    search("");
    if (center) view?.map.setView(fromGeo(point), 16, { animate: false });
    setPoints(points.map((p, i) => (i === index ? point : p)));
    select(1 - index);
    say(
      `${names[index]}지를 지정했어요. ${points[1 - index] ? "두 지점을 확인해 주세요." : names[1 - index] + "지를 지정해 주세요."}`,
    );
  }
  const pick = useEffectEvent((point: Geo) => mark(point, active, false));
  const initial = useEffectEvent(
    () => points[0] ?? points[1] ?? ([127.584, 34.974] as Geo),
  );
  useEffect(() => {
    const invalidate = () => {
      request.current++;
    };
    let stopped = false,
      map: Map | undefined;
    const timer = setTimeout(() => {
      if (!stopped) fail(true);
    }, 12000);
    import("leaflet")
      .then((L) => {
        if (stopped || !el.current) return;
        map = L.map(el.current, {
          zoomAnimation: false,
          zoomControl: false,
          attributionControl: false,
        }).setView(fromGeo(initial()), 15);
        L.control.attribution({ prefix: false }).addTo(map);
        L.control
          .zoom({ zoomInTitle: "확대", zoomOutTitle: "축소" })
          .addTo(map);
        const tiles = L.tileLayer(
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            maxZoom: 19,
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          },
        );
        tiles.on("tileerror", () => {
          if (!stopped) fail(true);
        });
        tiles.on("tileload", () => clearTimeout(timer));
        tiles.addTo(map);
        map.on("click", (e) => pick(toGeo(e.latlng.wrap())));
        ready({ L, map, markers: L.layerGroup().addTo(map) });
      })
      .catch(() => {
        if (!stopped) fail(true);
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
      invalidate();
      map?.remove();
    };
  }, []);
  useEffect(() => {
    if (!view) return;
    const { markers, L } = view;
    markers.clearLayers();
    points.forEach((point, i) => {
      if (point)
        L.marker(fromGeo(point), {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: `pin p${i}`,
            html: names[i],
            iconSize: [44, 44],
            iconAnchor: [22, 44],
          }),
        }).addTo(markers);
    });
  }, [points, view]);
  function locate() {
    const id = ++request.current;
    function error(code: number) {
      if (id !== request.current) return;
      cancel();
      open(true);
      say(
        (code === 1
          ? "위치 권한이 거부됐어요."
          : code === 3
            ? "위치 요청 시간이 초과됐어요."
            : "현재 위치를 확인할 수 없어요.") + " 지점을 직접 지정해 주세요.",
      );
    }
    wait(true);
    say("현재 위치를 확인하고 있어요…");
    try {
      if (!navigator.geolocation) return error(2);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (id === request.current)
            mark(toGeo({ lat: coords.latitude, lng: coords.longitude }), 0);
        },
        (e) => error(e.code),
        { timeout: 8000, maximumAge: 0 },
      );
    } catch {
      error(2);
    }
  }
  return (
    <div className="picker">
      <div className="tabs">
        {names.map((name, i) => (
          <button
            key={name}
            aria-pressed={active === i}
            onClick={() => {
              cancel();
              select(i);
              say(name + "지를 직접 지정해 주세요.");
            }}
          >
            {name} · {place(points[i])}
          </button>
        ))}
      </div>
      <label className="placeField">
        {names[active]}지 검색
        <input
          autoComplete="off"
          name="place"
          placeholder="광양읍 장소 이름 입력…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {query.trim() ? (
        matches.length ? (
          <Matches items={matches} onSelect={(p) => mark(p, active)} />
        ) : (
          <p role="status">
            검색 결과가 없어요. 다른 이름으로 다시 검색하거나 지도를 눌러주세요.
          </p>
        )
      ) : (
        <div className="row">
          <button onClick={() => mark(places.광양읍사무소 as Geo, active)}>
            광양읍사무소
          </button>
          <button onClick={() => mark(places.광양희망도서관 as Geo, active)}>
            광양희망도서관
          </button>
        </div>
      )}
      <button
        className="toggle"
        onClick={() => {
          cancel();
          setPoints([points[1], points[0]]);
          say("출발지와 도착지를 바꿨어요.");
        }}
      >
        출발·도착 바꾸기
      </button>
      <div
        className="mapbox"
        hidden={failed}
        ref={el}
        aria-label="출발지와 도착지 선택 지도"
      />
      {failed && (
        <p role="alert">
          지도를 불러오지 못했어요. 아래에 좌표를 직접 입력해 주세요.
        </p>
      )}
      <button className="locate" disabled={busy} onClick={locate}>
        <LocateFixed size={19} />
        현재 위치를 출발지로
      </button>
      <p role="status">
        {failed && message.startsWith("지도에서")
          ? "출발지와 도착지를 차례로 지정해 주세요."
          : message}
      </p>
      {!failed && (
        <button
          className="toggle"
          aria-expanded={manual}
          onClick={() => open(!manual)}
        >
          좌표로 직접 지정{manual ? " 닫기" : ""}
        </button>
      )}
      {(failed || manual) && (
        <form
          key={active}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const lat = String(data.get("lat")).trim(),
              lng = String(data.get("lng")).trim();
            try {
              if (!lat || !lng) throw new Error();
              mark(toGeo({ lat: Number(lat), lng: Number(lng) }), active);
            } catch {
              say("위도는 -90~90, 경도는 -180~180 사이 숫자로 입력해 주세요.");
            }
          }}
        >
          <label>
            위도
            <input required name="lat" inputMode="decimal" autoComplete="off" />
          </label>
          <label>
            경도
            <input required name="lng" inputMode="decimal" autoComplete="off" />
          </label>
          <button>{names[active]}지 지정</button>
        </form>
      )}
    </div>
  );
}
