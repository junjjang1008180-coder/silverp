import { useState, useMemo, useEffect } from "react";
import {
  train,
  threshold,
  reasons,
  snapshot,
  features,
  type Candidate,
  type Sample,
} from "../lib/learning";
import { labels, time, type Pref } from "./Compare";
const key = "ongil-ratings-v1";
const optKey = "ongil-personalize-v1";
type Rating = Sample & {
  pref: Pref;
  sec: number;
  distance: number;
};
export function readRatings(): Rating[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data)
      ? data.filter(
          (r) =>
            r?.pref &&
            Object.hasOwn(labels, r.pref.priority) &&
            Number.isFinite(r.sec) &&
            typeof r.reason === "string",
        )
      : [];
  } catch {
    return [];
  }
}
function opted() {
  try {
    return localStorage.getItem(optKey) === "yes";
  } catch {
    return false;
  }
}
export function useLearning() {
  const [list, change] = useState(readRatings),
    [enabled, set] = useState(opted),
    [warning, warn] = useState("");
  const model = useMemo(() => train(list), [list]);
  useEffect(() => {
    function sync() {
      change(readRatings());
      set(opted());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function toggle(next: boolean) {
    try {
      if (next) localStorage.setItem(optKey, "yes");
      else localStorage.removeItem(optKey);
      set(next);
      warn("");
    } catch {
      warn("브라우저의 저장 권한을 확인해 주세요.");
    }
  }
  return { list, change, enabled, model, toggle, warning };
}
type Learning = ReturnType<typeof useLearning>;
export function LearningPanel({ learning }: { learning: Learning }) {
  const {
    model: { weights, count },
    enabled,
    toggle,
    warning,
  } = learning;
  const sum = features.reduce((s, k) => s + weights[k], 0);
  return (
    <section className="learnBox" aria-label="자동 학습 설정">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
        />
        내 선택으로 학습하기
      </label>
      <p role="status">
        {warning ||
          (!enabled
            ? `학습 꺼짐 · ${count}건 보관 중`
            : count < threshold
              ? `비교 가능한 평가 ${count}건 · ${threshold - count}건 더 저장하면 시작해요.`
              : `개인화 사용 중 · 평가 ${count}건 반영`)}
      </p>
      {enabled && count < threshold && (
        <div className="learnTicks" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} data-full={i < count} />
          ))}
        </div>
      )}
      {enabled && count >= threshold && sum > 0 && (
        <div className="weightList">
          {features.map((k) => (
            <div key={k}>
              <span>{labels[k]}</span>
              <meter
                min={0}
                max={sum}
                value={weights[k]}
                aria-label={labels[k]}
              />
              <b>{Math.round((weights[k] * 100) / sum)}%</b>
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>학습과 삭제 방법</summary>
        <p>
          켠 뒤 저장하는 평가에만 후보별 예상 시간·인도 표시·주변 시설 수를 함께
          남겨요. 선택한 길과 다른 길의 차이를 만족도와 불편한 이유에 따라
          반영해요. 100m당 조명 수는 ‘밝은 길’ 우선 조건에만 사용하고 자동 학습에는
          넣지 않아요.
        </p>
        <p>
          3건은 시연용 시작 기준이에요. 비중은 선호도이며 안전 점수나 정확도가
          아니에요. 끄면 반영과 수집이 멈추고, 귀가 기록에서 평가를 모두
          삭제하면 학습도 초기화돼요.
        </p>
      </details>
    </section>
  );
}
type Props = {
  learning: Learning;
  rows?: Candidate[];
  update: (p: Pref) => void;
  trip?: Pick<Rating, "sec" | "distance" | "choice" | "pref">;
};
export function Review({ learning, rows, update, trip }: Props) {
  const { list, change, enabled } = learning;
  const [score, rate] = useState(4),
    [reason, pick] = useState(reasons[0]),
    [save, agree] = useState(false),
    [msg, note] = useState(""),
    [done, finish] = useState(false);
  const last = list[0];
  function store(next: Rating[]) {
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      change(next);
      return true;
    } catch {
      note("브라우저 저장 설정을 확인해 주세요.");
      return false;
    }
  }
  function submit() {
    if (!trip) return;
    const candidates = enabled && opted() && rows ? snapshot(rows) : undefined;
    if (
      save &&
      !store([{ ...trip, score, reason, candidates }, ...readRatings()])
    )
      return;
    finish(true);
    note(
      `${trip.choice}번 길 · 예상 ${time(trip.sec)} · ${trip.distance}m · ${score}점 · ${reason}. ${save ? "이 기기에 저장했어요." : "저장하지 않았어요."}`,
    );
  }
  return (
    <details className="journeyBox">
      <summary>
        {trip ? "귀가 완료 · 평가하기" : "내 귀가 기록"} ({list.length}건)
      </summary>
      {trip && !done && (
        <>
          <label>
            만족도
            <select value={score} onChange={(e) => rate(+e.target.value)}>
              {[5, 4, 3, 2, 1].map((i) => (
                <option key={i} value={i}>
                  {i}점
                </option>
              ))}
            </select>
          </label>
          <label>
            걸어 보니 어땠나요?
            <select value={reason} onChange={(e) => pick(e.target.value)}>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={save}
              onChange={(e) => agree(e.target.checked)}
            />
            이 브라우저에 조건과 평가 요약 저장에 동의해요.
          </label>
          <p>
            {enabled
              ? "학습용 후보 수치도 함께 저장해요. "
              : "자동 학습은 꺼져 있어요. "}
            주소와 이동 궤적은 남기지 않아요. 같은 브라우저를 쓰는 사람은 기록을
            볼 수 있어요.
          </p>
          <button className="primary" onClick={submit}>
            {save ? "평가 저장" : "저장 없이 귀가 요약 보기"}
          </button>
        </>
      )}
      <p role="status">{msg}</p>
      {last ? (
        <>
          <p>최근 평가를 바탕으로 직접 조건을 바꿀 수도 있어요.</p>
          {(() => {
            const priority = (
              [
                last.pref.priority,
                "sidewalk",
                "light",
                "help",
                "speed",
              ] as const
            )[Math.max(0, reasons.indexOf(last.reason))];
            return (
              <button
                onClick={() => {
                  update({ ...last.pref, priority });
                  note(
                    `${labels[last.pref.priority]} → ${labels[priority]} 우선 · 최대 ${last.pref.minutes}분 우회로 적용했어요.`,
                  );
                }}
              >
                {labels[priority]} 우선 적용
              </button>
            );
          })()}
          {list.map((r, i) => (
            <p key={i}>
              {r.choice}번 길 · {r.distance}m · 예상 {time(r.sec)}
              <br />
              {labels[r.pref.priority]} 우선 · +{r.pref.minutes}분 · {r.score}점
              · {r.reason}
            </p>
          ))}
          <button
            onClick={() => {
              if (
                window.confirm(
                  `이 브라우저에 저장한 평가 ${list.length}건을 모두 삭제할까요?`,
                ) &&
                store([])
              ) {
                learning.toggle(false);
                finish(false);
                agree(false);
                note("평가와 학습 기록을 모두 삭제했어요.");
              }
            }}
          >
            평가 전체 삭제 · 학습 초기화
          </button>
        </>
      ) : (
        <p>이 브라우저에 저장된 평가가 없어요.</p>
      )}
    </details>
  );
}
