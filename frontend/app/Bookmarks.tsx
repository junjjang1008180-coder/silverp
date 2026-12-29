import { useState, useEffect } from "react";
import { Star, ChevronDown } from "lucide-react";
import { deviceLocation, inKorea, type Place } from "../lib/national";
import type { Point } from "../lib/api-types";

type Entry = { name: string; points: Point[] };
const key = "ongil.bookmarks.v1";
export function Bookmarks({
  stops,
  mark,
  search,
}: {
  stops: (Place | null)[];
  mark: (p: Place, i: number) => void;
  search: (pair: Place[]) => void;
}) {
  const [entries, load] = useState<Entry[]>([]),
    [message, note] = useState(""),
    [edit, setEdit] = useState<number | null>(null),
    [name, type] = useState(""),
    [remove, confirm] = useState<number | null>(null),
    [ready, enable] = useState(false);
  useEffect(() => {
    function read() {
      try {
        const data = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (
          !Array.isArray(data) ||
          !data.every(
            (e) =>
              typeof e.name === "string" &&
              Array.isArray(e.points) &&
              [1, 2].includes(e.points.length) &&
              e.points.every(
                (p: Point) =>
                  Array.isArray(p) &&
                  p.length === 2 &&
                  p.every(Number.isFinite) &&
                  inKorea(p),
              ),
          )
        )
          throw Error();
        load(data);
        enable(true);
        setEdit(null);
        confirm(null);
        note("");
      } catch {
        enable(false);
        note("즐겨찾기를 읽지 못했어요. 브라우저 저장 설정을 확인해 주세요.");
      }
    }
    read();
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === key) read();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function save(next: Entry[], text: string) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      load(next);
      note(text);
      setEdit(null);
      confirm(null);
    } catch {
      note("저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
    }
  }
  function start(i: number, value: string) {
    setEdit(i);
    type(value.slice(0, 50));
    note("");
    confirm(null);
  }
  const options = [[stops[0]], [stops[1]], stops];
  return (
    <details className="bookmarks">
      <summary>
        <Star size={17} />
        즐겨찾기 {entries.length > 0 && `· ${entries.length}`}
        <ChevronDown size={16} />
      </summary>
      <p>
        이 브라우저에만 이름과 지점 좌표를 저장해요. 같은 브라우저를 쓰는 사람도
        볼 수 있어요.
      </p>
      {ready && stops.some(deviceLocation) && <p>현재 위치는 저장하지 않아요. 저장할 지점을 검색하거나 지도에서 골라 주세요.</p>}
      {ready && stops.some(p => !p) && <p>저장할 장소를 먼저 선택해 주세요. 코스는 출발지와 도착지가 모두 필요해요.</p>}
      {ready && (
        <div>
          {["출발지 저장", "도착지 저장", "코스 저장"].map((label, i) => (
            <button
              key={i}
              disabled={options[i].some((p) => !p || deviceLocation(p))}
              onClick={() =>
                start(-1 - i, options[i].map((p) => p?.name).join(" → "))
              }
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {edit !== null && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const title = name.trim();
            if (!title) {
              note("이름을 입력해 주세요.");
              return;
            }
            const next = entries.slice();
            if (edit < 0) {
              const places = options[-1 - edit];
              if (places.some((p) => !p || deviceLocation(p))) return;
              next.unshift({
                name: title,
                points: places.map((p) => p!.point),
              });
            } else next[edit] = { ...entries[edit], name: title };
            save(next, edit < 0 ? "저장했어요." : "이름을 변경했어요.");
          }}
        >
          <label>
            즐겨찾기 이름
            <input
              name="bookmark"
              autoComplete="off"
              maxLength={50}
              required
              value={name}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <button className="primary">저장</button>{" "}
          <button type="button" onClick={() => setEdit(null)}>
            취소
          </button>
        </form>
      )}
      <span role="status">{message}</span>
      {entries.map(({ name, points }, i) => (
        <article key={i}>
          <b>{name}</b>
          {remove === i ? (
            <>
              <p>이 즐겨찾기를 삭제할까요?</p>
              <div>
                <button
                  onClick={() =>
                    save(
                      entries.filter((_, j) => j !== i),
                      "삭제했어요.",
                    )
                  }
                >
                  삭제하기
                </button>
                <button onClick={() => confirm(null)}>취소</button>
              </div>
            </>
          ) : (
            <div>
              {points.length === 2 ? (
                <button
                  className="primary"
                  onClick={() =>
                    search(
                      points.map((point, j) => ({
                        point,
                        name: j ? "코스 도착지" : name + " 출발지",
                      })),
                    )
                  }
                >
                  코스 길찾기
                </button>
              ) : (
                ["출발", "도착"].map((label, j) => (
                  <button
                    key={j}
                    onClick={() => mark({ name, point: points[0] }, j)}
                  >
                    {label}
                  </button>
                ))
              )}
              <button onClick={() => start(i, name)}>이름 변경</button>
              <button
                onClick={() => {
                  confirm(i);
                  setEdit(null);
                  note("");
                }}
              >
                삭제
              </button>
            </div>
          )}
        </article>
      ))}
    </details>
  );
}
