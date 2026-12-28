import { useEffect, useState } from "react";
import { Sun, Moon, ChevronDown } from "lucide-react";
import type { Point } from "../lib/api-types";
import { sunlight } from "../lib/departure";

const weather = {
  auto: "실제 예보",
  clear: "맑음",
  rain: "비",
  snow: "눈",
  wind: "강풍",
  heat: "더위",
};
type Mode = keyof typeof weather;
type Forecast = {
  hourly: {
    time: string[];
    temperature_2m: number[];
    wind_speed_10m: number[];
    precipitation: number[];
    snowfall: number[];
  };
  daily: { time: string[]; sunrise: string[]; sunset: string[] };
};
const localNow = () =>
  new Date(Date.now() + 32400000).toISOString().slice(0, 16);
const minute = (t: string) =>
  Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
const clock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function useDeparture(
  origin: Point,
  enabled: boolean,
  resetChoice: () => void,
) {
  const [now, tick] = useState(localNow),
    [custom, setCustom] = useState(""),
    [mode, setMode] = useState<Mode>("auto");
  function set(value: string) {
    if (custom !== value) resetChoice();
    setCustom(value);
  }
  function simulate(value: Mode) {
    if (mode !== value) resetChoice();
    setMode(value);
  }
  const [forecast, load] = useState<{ key: string; value: Forecast | null }>(),
    [attempt, retry] = useState(0);
  const lng = Number(origin[0].toFixed(2)),
    lat = Number(origin[1].toFixed(2));
  const key = `${lng},${lat},${now.slice(0, 13)},${attempt}`;
  useEffect(() => {
    const id = setInterval(() => tick(localNow()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 8500);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&hourly=temperature_2m,precipitation,snowfall,wind_speed_10m&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=7&wind_speed_unit=ms`;
    fetch(url, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (
          d.utc_offset_seconds !== 32400 ||
          ![
            "time",
            "temperature_2m",
            "precipitation",
            "snowfall",
            "wind_speed_10m",
          ].every((k) => Array.isArray(d.hourly?.[k])) ||
          !["time", "sunrise", "sunset"].every((k) =>
            Array.isArray(d.daily?.[k]),
          )
        )
          throw Error();
        if (active) load({ key, value: d });
      })
      .catch(() => {
        if (active) load({ key, value: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [lat, lng, key, enabled]);
  const at = custom || now,
    day = at.slice(0, 10),
    data = forecast?.key === key ? forecast.value : undefined;
  const j = data?.daily.time.indexOf(day) ?? -1;
  const rise = data?.daily.sunrise[j],
    down = data?.daily.sunset[j];
  const actual =
    rise?.startsWith(day) &&
    down?.startsWith(day) &&
    minute(rise) < minute(down);
  const [sunrise, sunset] = actual
    ? [minute(rise!), minute(down!)]
    : sunlight(day, lat, lng);
  const night = minute(at) < sunrise || minute(at) >= sunset;
  const h = data?.hourly,
    i = h?.time.indexOf(at.slice(0, 13) + ":00") ?? -1;
  let summary =
    data === undefined
      ? "예보 확인 중…"
      : data === null
        ? "예보 연결 실패 · 날씨 제외"
        : "예보 범위 밖 · 날씨 제외";
  let harsh = false;
  if (mode !== "auto") {
    harsh = mode !== "clear";
    summary = `가상 조건 · ${weather[mode]}`;
  } else if (h && i >= 0 && at >= now.slice(0, 13) + ":00") {
    const temp = h.temperature_2m[i],
      rain = h.precipitation[i],
      wind = h.wind_speed_10m[i],
      snow = h.snowfall[i];
    if ([temp, rain, wind, snow].every(Number.isFinite)) {
      const flags = [
        snow > 0 ? "눈" : rain > 0 ? "비" : "",
        wind >= 10 ? "강풍" : "",
        temp >= 30 ? "더위" : "",
      ].filter(Boolean);
      harsh = flags.length > 0;
      summary = `${temp}°C · ${flags.join("·") || "특이 예보 없음"}`;
    } else summary = "예보 누락 · 날씨 제외";
  }
  return {
    night,
    harsh,
    summary,
    mode,
    control: (
      <details className="departure">
        <summary>
          {night ? <Moon size={17} /> : <Sun size={17} />}
          <span>
            <b>
              {custom ? `${at.slice(5, 10)} ` : "지금 "}
              {at.slice(11)} · {night ? "밤" : "낮"}
            </b>
            <small>{summary}</small>
          </span>
          <ChevronDown size={16} />
        </summary>
        <label>
          출발 시각 · 한국 시간
          <input
            name="departure"
            autoComplete="off"
            type="datetime-local"
            value={at}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div>
          {["지금", "낮 12시", "밤 9시"].map((v, i) => (
            <button
              key={v}
              onClick={() =>
                set(i ? day + (i === 1 ? "T12:00" : "T21:00") : "")
              }
            >
              {v}
            </button>
          ))}
        </div>
        <label>
          출발지 날씨
          <select
            value={mode}
            onChange={(e) => simulate(e.target.value as Mode)}
          >
            {Object.entries(weather).map(([k, v]) => (
              <option value={k} key={k}>
                {k === "auto" ? v : `가상 조건 · ${v}`}
              </option>
            ))}
          </select>
        </label>
        <p>
          일출 {clock(sunrise)} · 일몰 {clock(sunset)} {actual ? "" : "(추정)"}
          <br />
          출발지 주변 정시 예보예요. 비·눈, 바람 10m/s 이상 또는 기온 30°C
          이상이면 소요 시간과 인도 표시를 더 중요하게 봐요. 침수·결빙은
          판단하지 않아요.
        </p>
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo 예보
        </a>{" "}
        {mode === "auto" && data === null && (
          <button onClick={() => retry((n) => n + 1)}>예보 다시 확인</button>
        )}
      </details>
    ),
  };
}
