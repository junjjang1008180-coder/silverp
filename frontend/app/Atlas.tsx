import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  LocateFixed,
  Layers,
  Plus,
  Minus,
  Maximize,
  Store,
  Shield,
  Flame,
  Cctv,
  Camera,
  Wifi,
} from "lucide-react";
import type { Map as LeafMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { detailMap } from "../lib/detailMap";
import {
  facilityNames,
  inKorea,
  type Place,
  type Facility,
} from "../lib/national";
import type { Point, InputRoute } from "../lib/api-types";
import { fromGeo, toGeo } from "./coordinates";
import type { Fix } from "../lib/bearings";
import type { Part } from "./Environment";
import { time } from "./Compare";
import { inBounds, thin, type Grid, type PublicPoint } from "../lib/publicPoints";

const signalPath = 'M9 2h6a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3ZM11 7h2M11 12h2M11 17h2';
export function SignalIcon({size}: {size: number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={signalPath} /></svg>;
}
const icons = {
  signal: SignalIcon,
  cctv: Cctv,
  traffic: Camera,
  wifi: Wifi,
  store: Store,
  police: Shield,
  fire_station: Flame,
};
const titles = { ...facilityNames, cctv: "CCTV", wifi: "무료 와이파이", signal: "신호등", traffic: "무인교통단속 카메라" };
type Layer = keyof typeof icons;
const symbols = {
  signal: signalPath,
  cctv: "M3 5h17l-3 9H6L3 5ZM18 11l3 1 1-4-3-1M11 14v4H4M4 15v6",
  traffic: "M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  wifi: "M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20v-1",
  store:
    "M3 9l2-5h14l2 5q0 5-4.5 2-4.5 3-9 0Q3 14 3 9ZM5 13v7h14v-7M10 20v-5h4v5",
  police: "M12 3 4 6v6q0 6 8 9 8-3 8-9V6ZM9 12l2 2 4-4",
  fire_station: "M12 2C12 9 5 9 5 15a7 7 0 0014 0q0-4-3-7l-1 4q0-6-3-10Z",
};
type Props = {
  sections?: Part[];
  grid?: Grid;
  fix?: Fix;
  estimate?: Fix;
  pin?: Point;
  tracking: boolean;
  canRetry: boolean;
  simulated?: boolean;
  survey: { pair: Point[]; observed: boolean }[];
  stops: (Place | null)[];
  routes: InputRoute[];
  index: number;
  select: (n: number) => void;
  pick: (p: Point) => void;
  ask?: Point;
  answer: (stop: number | null) => void;
  locate: () => void;
  items: Facility[];
  locating: boolean;
  active: number;
};
export default function Atlas({
  sections,
  grid,
  fix, estimate, pin,
  tracking,
  canRetry,
  simulated,
  survey,
  stops,
  routes,
  index,
  select,
  pick,
  ask,
  answer,
  locate,
  items,
  locating,
  active,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, set] = useState<{ L: typeof import("leaflet"); map: LeafMap }>();
  const [layers, toggle] = useState<Layer[]>([]);
  const [expanded, expand] = useState(false);
  const [zoomOut, setZoomOut] = useState(false);
  const [thinned, setThinned] = useState(false);
  const pins = useRef(new Map<string, Marker>());
  const [failed, fail] = useState(false);
  const click = useEffectEvent(pick),
    choose = useEffectEvent(select),
    reply = useEffectEvent(answer);
  const fit = useCallback(() => {
    if (!view) return;
    const { map, L } = view;
    if (estimate) {
      map.fitBounds(L.latLng(fromGeo(estimate.point)).toBounds(estimate.accuracy * 2),
        { paddingTopLeft:[38,77], paddingBottomRight:[62,26], animate:false, maxZoom:17 });
      return;
    }
    const points = routes.length
      ? routes.flatMap((r) => r.geometry.coordinates.map(fromGeo))
      : stops.flatMap((s) => (s ? [fromGeo(s.point)] : []));
    if (points.length > 1) {
      const height = map.getSize().y;
      map.fitBounds(L.latLngBounds(points), {
        paddingTopLeft: [47, Math.min(105, Math.max(55, height * 0.23))],
        paddingBottomRight: [67, Math.min(66, height * 0.21)],
        maxZoom: 17,
        animate: false,
      });
    } else if (points.length) map.setView(points[0], 16, { animate: false });
    else map.setView([34.974, 127.584], 15, { animate: false });
  }, [view, routes, stops, estimate]);
  const refit = useEffectEvent(() => {
    if (tracking && fix && view) view.map.panTo(fromGeo(fix.point), { animate: false });
    else fit();
  });
  useEffect(() => {
    let map: LeafMap | undefined,
      observer: ResizeObserver | undefined,
      off = false;
    const shown = pins.current;
    import("leaflet")
      .then((L) => {
        if (off || !box.current) return;
        map = L.map(box.current, {
          zoomControl: false,
          zoomSnap: 0.25,
          minZoom: 4,
          maxZoom: 20,
          attributionControl: false,
          maxBounds: [
            [30, 120],
            [42, 136],
          ],
        });
        L.control
          .attribution({ prefix: false, position: "bottomleft" })
          .addTo(map);
        detailMap(L, map, () => {
          if (!off) fail(true);
        });
        map.on("click", (e) => {
          const p = toGeo(e.latlng);
          if (inKorea(p)) click(p);
        });
        set({ L, map });
        observer = new ResizeObserver(() => {
          requestAnimationFrame(() => {
            if (off) return;
            map?.invalidateSize();
            if (map?.getZoom()) refit();
          });
        });
        observer.observe(box.current);
      })
      .catch(() => fail(true));
    return () => {
      off = true;
      observer?.disconnect();
      map?.remove();
      shown.clear();
    };
  }, []);
  useEffect(() => {
    fit();
  }, [fit]);
  useEffect(() => {
    if (!view) return;
    const { L, map } = view,
      shown = pins.current;
    const render = () => {
      const zoom = map.getZoom();
      const next = new Map<string, Facility | PublicPoint>();
      let hidden = false;
      setZoomOut(zoom < 13);
      if (zoom >= 13 && layers.length) {
        const gap = zoom < 15 ? 44 : zoom < 17 ? 36 : zoom < 18 ? 28 : 0;
        // Look one gap past the edge so panning never changes the choice.
        const pixels = map.getPixelBounds(), edge = L.point(gap + 30, gap + 30);
        const bounds = L.latLngBounds(
          map.unproject(pixels.min!.subtract(edge)), map.unproject(pixels.max!.add(edge)));
        const nearby = [
          ...items.filter(([kind, x, y]) => layers.includes(kind) && bounds.contains([y, x])),
          ...(grid ? inBounds(grid, bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth(), layers) : []),
        ];
        const chosen = thin(nearby, (x, y) => map.project([y, x], zoom), gap);
        hidden = chosen.length < nearby.length;
        for (const point of chosen) next.set(point.slice(0, 3).join(), point);
      }
      setThinned(hidden);
      for (const [key, marker] of shown) if (!next.has(key)) {
        marker.remove();
        shown.delete(key);
      }
      for (const [key, [kind, x, y, name]] of next) {
        if (shown.has(key)) continue;
        const label = document.createElement("span");
        const title =
          kind === "cctv" || kind === "wifi" || kind === "signal"
            ? `${titles[kind]} · ${name}`
            : kind === 'traffic' ? titles.traffic : name || titles[kind];
        label.textContent =
          title +
            (kind === "wifi" ? " · 접속 가능 여부 미확인" : " · 작동·운영 여부 미확인");
        const marker = L.marker([y, x], {
          title,
          alt: title,
          zIndexOffset: -500,
          riseOnHover: true,
          icon: L.divIcon({
            className: `poi ${kind}`,
            iconSize: [27, 27],
            html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${symbols[kind]}"/></svg>`,
          }),
        })
          .bindPopup(label)
          .addTo(map);
        marker.getElement()?.setAttribute('aria-label', title);
        shown.set(key, marker);
      }
    };
    render();
    map.on("moveend", render);
    return () => {
      map.off("moveend", render);
    };
  }, [view, items, layers, grid]);
  useEffect(() => {
    if (!view) return;
    const { L, map } = view,
      group = L.layerGroup().addTo(map);
    const current = routes[index];
    routes.forEach((r, i) => {
      if (i !== index)
        L.polyline(r.geometry.coordinates.map(fromGeo), {
          color: "#71839e",
          weight: 6,
          dashArray: "8 9",
          opacity: 0.86,
          bubblingMouseEvents: false,
        })
          .on("click", () => choose(i))
          .addTo(group);
    });
    if (current) {
      const line = current.geometry.coordinates.map(fromGeo);
      L.polyline(line, {
        weight: 12,
        color: "white",
        interactive: false,
      }).addTo(group);
      L.polyline(line, {
        weight: 7,
        color: "#00886d",
        interactive: false,
      }).addTo(group);
      L.marker(line[Math.floor(line.length * 0.5)], {
        interactive: false,
        keyboard: false,
        zIndexOffset: 550,
        icon: L.divIcon({
          className: "timePin",
          html: `도보 ${time(current.duration_minutes * 60)}`,
          iconSize: [current.duration_minutes >= 60 ? 150 : 119, 34],
          iconAnchor: [current.duration_minutes >= 60 ? 75 : 59, 45],
        }),
      }).addTo(group);
    }
    stops.forEach((s, i) => {
      if (!s) return;
      L.marker(fromGeo(s.point), {
        interactive: false,
        keyboard: false,
        zIndexOffset: 1100,
        icon: L.divIcon({
          className: `endPin end${i}`,
          html: `<div><span>${i ? "도착" : "출발"}</span></div>`,
          iconSize: [46, 46],
          iconAnchor: [23, 51],
        }),
      }).addTo(group);
    });
    return () => {
      group.remove();
    };
  }, [view, stops, routes, index]);
  useEffect(() => {
    if (!view || !survey.length) return;
    const { L, map } = view,
      group = L.layerGroup().addTo(map);
    for (const { pair, observed } of survey)
      L.polyline(pair.map(fromGeo), {
        color: observed ? "#007963" : "#ffae42",
        weight: 6,
        dashArray: observed ? undefined : "7 6",
        interactive: false,
      }).addTo(group);
    return () => {
      group.remove();
    };
  }, [view, survey, index, routes, stops]);
  useEffect(() => {
    if (!view || !sections) return;
    const { L, map } = view,
      group = L.layerGroup().addTo(map);
    for (const part of sections) {
      const path = part.line.map(fromGeo);
      L.polyline(path, {
        color: part.color,
        weight: 8,
        interactive: false,
      }).addTo(group);
      L.polyline(path, {
        weight: 20,
        opacity: 0,
        bubblingMouseEvents: false,
        className: "walkSection",
      })
        .bindPopup(`<b>출발 후 ${part.range}</b><br>${part.description}`, {
          autoPanPaddingTopLeft: [20, 85],
        })
        .addTo(group);
    }
    return () => {
      group.remove();
    };
  }, [view, sections, routes, index, stops]);
  useEffect(() => {
    if (!view || !estimate || !pin) return;
    const {L,map} = view;
    const group = L.layerGroup().addTo(map);
    L.circle(fromGeo(estimate.point), {radius:estimate.accuracy, color:'#1468ee',weight:2,
      dashArray:'6 4',fillOpacity:.12,interactive:false}).addTo(group);
    const marker = L.marker(fromGeo(pin), {draggable:true, autoPan:true, zIndexOffset:3500,
      title:'추정 위치 · 끌어서 이동', icon:L.divIcon({className:'estimatePin',iconSize:[32,40],iconAnchor:[16,40],
        html:'<svg width="32" height="40" viewBox="0 0 32 40"><path fill="#006d60" stroke="white" stroke-width="2" d="M16 38Q1 22 1 16a15 15 0 1 1 30 0Q31 22 16 38Z"/><circle cx="16" cy="16" r="6" fill="white"/></svg>'})}).addTo(group);
    marker.on('dragend', () => { const point=toGeo(marker.getLatLng()); if(inKorea(point)) click(point); else marker.setLatLng(fromGeo(pin)); });
    return () => { group.remove(); };
  }, [view,estimate,pin]);
  useEffect(() => {
    if (!view || !ask) return;
    const { L, map } = view;
    const box = document.createElement('div');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '누른 지점으로 바꾸기');
    const text = document.createElement('p');
    text.textContent = '여기로 바꿀까요?';
    box.append(text);
    ['출발지로', '도착지로'].forEach((label, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = () => reply(i);
      box.append(button);
    });
    let open = true;
    const popup = L.popup({ className: 'askPlace', autoPanPaddingTopLeft: [20, 130], autoPanPaddingBottomRight: [70, 20] })
      .setLatLng(fromGeo(ask))
      .setContent(box)
      .on('remove', () => {
        if (open) reply(null);
      })
      .openOn(map);
    return () => {
      open = false;
      popup.remove();
    };
  }, [view, ask]);
  const centered = useRef(false);
  useEffect(() => {
    if (!tracking) centered.current = false;
    if (!view || !fix) return;
    const { map, L } = view,
      at = fromGeo(fix.point);
    const marker = L.layerGroup().addTo(map);
    L.circle(at, {
      radius: fix.accuracy,
      interactive: false,
      color: "#1663d6",
      weight: 1,
      fillOpacity: 0.14,
    }).addTo(marker);
    L.marker(at, {
      title: simulated ? "모의 이동" : "내 위치",
      alt: simulated ? "모의 이동" : "내 위치",
      interactive: false,
      keyboard: false,
      zIndexOffset: 3000,
      icon: L.divIcon({ className: "liveDot", iconSize: [19, 19] }),
    }).addTo(marker);
    if (tracking && !centered.current) {
      centered.current = true;
      map.setView(at, Math.max(map.getZoom(), 17), { animate: false });
    } else if ((tracking || simulated) && !map.getBounds().pad(-0.25).contains(at))
      map.panTo(at, { animate: false });
    return () => {
      marker.remove();
    };
  }, [view, fix, simulated, tracking]);
  return (
    <div className="atlas">
      <div className="canvasMap" ref={box} aria-label="전국 도보 지도" />
      <button className="layerMenu" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <Layers size={18}/>주변 시설{layers.length ? ` ${layers.length}` : ''}
      </button>
      {expanded && <div className="layers" role="group" aria-label="지도에 표시할 시설">
        {(Object.keys(icons) as Layer[]).map((k) => {
          const Icon = icons[k];
          return (
            <button
              key={k}
              className={k}
              aria-label={titles[k]}
              aria-pressed={layers.includes(k)}
              onClick={() =>
                toggle(
                  layers.includes(k)
                    ? layers.filter((v) => v !== k)
                    : [...layers, k],
                )
              }
            >
              <Icon size={16} aria-hidden="true" />
              {k === "wifi"
                 ? "와이파이"
                 : k === 'traffic'
                   ? '교통단속'
                 : k === "police"
                  ? "경찰"
                  : k === "fire_station"
                    ? "소방"
                    : titles[k]}
            </button>
          );
        })}
        {zoomOut && layers.length > 0 && <p role="status">지도를 확대하면 시설이 보여요.</p>}
        {thinned && !zoomOut && <p role="status">가까운 시설은 일부만 보여요. 확대하면 모두 보여요.</p>}
      </div>}
      <div className="tools">
        <button
          aria-label={canRetry ? 'GPS 위치 다시 확인' : tracking ? (fix ? '내 위치로 지도 이동' : 'GPS 수신 상태 보기') : locating ? '현재 위치 확인 취소' : '현재 위치를 출발지로'}
          onClick={() => {
            if (!tracking || !fix) locate();
            else if (fix) view?.map.setView(fromGeo(fix.point), 17, {animate: false});
          }}
        >
          <LocateFixed size={21} />
        </button>
        <button aria-label="경로 전체 보기" onClick={() => fit()}>
          <Maximize size={18} />
        </button>
        <div>
          <button aria-label="확대" onClick={() => view?.map.zoomIn()}>
            <Plus size={21} />
          </button>
          <button aria-label="축소" onClick={() => view?.map.zoomOut()}>
            <Minus size={21} />
          </button>
        </div>
      </div>
      {failed ? (
        <div className="mapHint">일부 지도 정보를 불러오지 못했어요.</div>
      ) : (
        !estimate && active >= 0 && (
          <div className="mapHint">
            지도에서 {active ? "도착" : "출발"} 지점을 누르세요
          </div>
        )
      )}
    </div>
  );
}
