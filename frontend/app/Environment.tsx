import { useState } from "react";
import { Layers } from "lucide-react";
import { splitLine } from "../lib/sections";
import type { Point } from "../lib/api-types";
import type { LightResult } from "../server/streetlights";
import { tags } from "./Compare";
import "./journeyExtras.css";

const legend = [
  ["#007b68", "인도·보안등"],
  ["#3977cb", "보안등만 표시"],
  ["#cf6816", "보안등 0개"],
  ["#727986", "둘 다 정보 없음"],
  ["#8260b0", "인도만 표시"],
];
export type Part = {
  line: Point[];
  color: string;
  range: string;
  description: string;
};
export function sections(
  line: Point[],
  edges: Record<string, string[]>,
  lights?: LightResult,
) {
  const { pieces } = splitLine(line);
  const result: { line: Point[]; side: number; end: number }[] = [];
  for (const p of pieces) {
    const item = (result[p.part] ??= { line: [p.a], side: 0, end: 0 });
    item.line.push(p.b);
    item.end = p.end;
    if (tags(edges, line[p.edge], line[p.edge + 1]).includes("sidewalk"))
      item.side += p.end - p.start;
  }
  return result.map(({ line, side, end }, i) => {
    const n = lights?.parts[i];
    const color =
      legend[
        n == null ? (side > 0 ? 4 : 3) : n === 0 ? 2 : side > 0 ? 0 : 1
      ][0];
    const description = `${n == null ? "보안등 정보 없음" : `보안등 ${n}개`} · ${side > 0 ? `인도 표시 약 ${Math.max(1, Math.round(side))}m` : "인도 정보 없음"}`;
    return { line, color, description, range: `${i * 50}~${Math.round(end)}m` };
  });
}
export function Environment({
  parts,
  lights,
  active,
  toggle,
  index,
}: {
  parts: Part[];
  lights?: LightResult;
  active: boolean;
  toggle: () => void;
  index: number;
}) {
  const [pos, set] = useState(0);
  const part = parts[pos] ?? parts[0];
  const gap = lights?.count ? lights.gap : null;
  return (
    <section className="envSections">
      <button aria-pressed={active} onClick={toggle}>
        <Layers size={17} />
        {index + 1}번 길 · 50m 환경 지도 {active ? "끄기" : "켜기"}
      </button>
      {lights && (
        <p>
          등록된 보안등이 없는 최장 구간 ·{" "}
          <b>{gap ? `약 ${gap.length}m` : "데이터 없음"}</b>
          {gap && lights.coverage === "partial" ? " (확인 구간만)" : ""}
        </p>
      )}
      {active && part && (
        <>
          <div className="routeScale" aria-hidden="true">
            {parts.map((s, i) => (
              <i key={i} style={{ background: s.color }} />
            ))}
          </div>
          <div className="sectionKey">
            {legend.map(([color, text]) => (
              <span key={text}>
                <i style={{ background: color }} />
                {text}
              </span>
            ))}
          </div>
          <label>
            구간 확인
            <select value={pos} onChange={(e) => set(+e.target.value)}>
              {parts.map((s, i) => (
                <option value={i} key={i}>
                  {s.range}
                </option>
              ))}
            </select>
          </label>
          <p aria-live="polite">{part.description}</p>
          {gap && gap.length > 0 && (
            <p>
              가장 긴 구간은 출발 후 약 {gap.start}~{gap.start + gap.length}
              m예요.
            </p>
          )}
          <p>
            지도에서 선을 눌러 확인해요. 30m 안의 같은 보안등이 이웃 구간에도
            표시될 수 있어요. 정보가 없어도 실제 시설은 있을 수 있어요. 색은
            실제 밝기나 위험 등급을 뜻하지 않아요.
          </p>
        </>
      )}
    </section>
  );
}
