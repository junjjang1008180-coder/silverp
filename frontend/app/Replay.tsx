import { useEffect, useMemo, useRef, useState } from "react";
import { Mascot, Speech } from "./Mascot";
import { rodi, turnHint } from "../lib/rodi";
import { directions, type Fix } from "../lib/bearings";
import type { Point } from "../lib/api-types";
import { splitLine } from "../lib/sections";
import { nationalLimits, travelDistance } from "../lib/walk";
import { tags } from "./Compare";
import { icons } from "./GpsGuide";

export function Replay({
  line,
  edges,
  lamps,
  move,
}: {
  line: Point[];
  edges: Record<string, string[]>;
  lamps: (number | null)[] | 'unsupported' | null | undefined;
  move: (p?: Fix) => void;
}) {
  const [at, seek] = useState(-1),
    [playing, play] = useState(false);
  const { pieces, total } = useMemo(() => splitLine(line, nationalLimits.meters * 1.05 + 1), [line]);
  const fix = useMemo(() => {
    const value = total * (Math.max(at, 0) / 100);
    const piece = pieces.find((p) => value < p.end) ?? pieces.at(-1)!;
    const { a, b, start, end, edge, part } = piece;
    const t = (value - start) / (end - start);
    return {
      point: a.map((v, k) => v + (b[k] - v) * t) as Point,
      accuracy: 3,
      heading: null,
      a: line[edge],
      b: line[edge + 1],
      part,
    };
  }, [at, pieces, total, line]);
  const cue = useMemo(() => directions(line, fix), [line, fix]);
  const hint = turnHint(cue);
  useEffect(() => {
    if (!playing || at >= 100) return;
    // On longer paths a 1% step can skip the entire approach to a turn.
    const turning = cue.kind === 'left' || cue.kind === 'right';
    const target = cue.distance > 30 ? 24 : cue.distance > 10 ? 7 : null;
    const step = turning && target !== null ? Math.min(1, (cue.distance - target) * 100 / total) : 1;
    const timer = setTimeout(() => seek(Math.min(100, at + step)), 240);
    return () => clearTimeout(timer);
  }, [playing, at, cue.kind, cue.distance, total]);
  useEffect(() => {
    move(at < 0 ? undefined : fix);
  }, [move, fix, at]);
  useEffect(() => () => move(undefined), [move]);
  const Icon = icons[cue.kind],
    evidence = tags(edges, fix.a, fix.b);
  const panel = useRef<HTMLElement>(null);
  const active = at >= 0;
  const arrived = active && (cue.remaining === 0 || at >= 100);
  const speech = arrived ? rodi.arrived : !playing ? rodi.pause : hint.text;
  const count = Array.isArray(lamps) ? lamps[fix.part] : undefined;
  const lighting =
    lamps === 'unsupported' ? '야간 조명 분석 범위 밖' : lamps === null
      ? "야간 조명 자료 조회 실패"
      : lamps === undefined
        ? "야간 조명 자료 조회 중"
        : count == null
          ? "이 구간 야간 조명 자료 없음"
          : `이 구간 조명 ${count}개 (등록 기준)`;
  useEffect(() => {
    if (active) panel.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <section className="journeyBox replayPanel" ref={panel}>
      <div className="row">
        <button
          className="primary"
          onClick={() => {
            if (!active || arrived) {
              seek(0);
              play(true);
            } else {
              play(!playing);
            }
          }}
        >
          {at < 0
            ? "모의 이동 · 경로 재생"
            : arrived
              ? "다시 재생"
              : playing
                ? "일시 정지"
                : "이어서 재생"}
        </button>
        {at >= 0 ? (
          <button
            onClick={() => {
              seek(-1);
              play(false);
            }}
          >
            재생 종료
          </button>
        ) : (
          <span>워치 안내 미리보기</span>
        )}
      </div>
      {at >= 0 && (
        <>
          <div className="replaySpeech"><Speech text={speech} /></div>
          <div className="replayCue" data-turn={cue.kind} data-face={hint.face}>
            <Mascot pose={arrived ? "arrived" : playing ? "walk" : "look"} />
            <div className="dialSample">
              <Icon size={40} />
              <div>
                <b>
                  {cue.text}{" "}
                  {cue.kind !== "arrived" && cue.kind !== "straight"
                    ? cue.distance + "m"
                    : ""}
                </b>
                <br />
                모의 이동 · {travelDistance(cue.remaining)} 남음
              </div>
            </div>
          </div>
          <input
            aria-label="모의 이동 진행률"
            type="range"
            value={at}
            min={0}
            max={100}
            onChange={(e) => {
              seek(+e.target.value);
              play(false);
            }}
          />
          <p>
            {lighting}
            <br />
            {evidence.includes("sidewalk") ? "인도 표시 있음" : "인도 정보 없음"}
            {evidence.includes("crossing") ? " · 횡단 구간" : ""}
          </p>
        </>
      )}
    </section>
  );
}
