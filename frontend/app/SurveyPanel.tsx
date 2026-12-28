import type { Survey, Rating, Detour } from "../lib/api-types";
import { light, sidewalk, questions } from "../lib/trip";

export function Scale({
  value,
  label,
  change,
}: {
  value?: Rating | null;
  label: string;
  change: (v: Rating) => void;
}) {
  return (
    <fieldset className="scale">
      <legend>{label}</legend>
      <div className="row">
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={value === n}
            onClick={() => change(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
export default function SurveyPanel({
  survey,
  edit,
  logged,
  login,
  logout,
  load,
  save,
  status,
}: {
  survey: Survey;
  edit: (s: Survey) => void;
  logged: boolean;
  login: (f: FormData) => void;
  logout: () => void;
  load: () => void;
  save: () => void;
  status: string;
}) {
  return (
    <>
      <p className="note">
        1점은 전혀 중요하지 않음, 5점은 매우 중요함이에요. 예시를 고른 뒤 각
        점수를 조정해 보세요.
      </p>
      <div className="row">
        {[light, sidewalk].map((s, i) => (
          <button
            key={i}
            aria-pressed={Object.keys(questions).every(
              (k) => s[k as keyof Survey] === survey[k as keyof Survey],
            )}
            onClick={() =>
              edit({ ...s, max_detour_minutes: survey.max_detour_minutes })
            }
          >
            {i ? "인도 중시" : "조명 중시"}
          </button>
        ))}
      </div>
      {(Object.keys(questions) as (keyof typeof questions)[]).map((k) => (
        <Scale
          key={k}
          value={survey[k]}
          label={questions[k]}
          change={(v) => edit({ ...survey, [k]: v })}
        />
      ))}
      <fieldset className="scale">
        <legend>더 걸어도 괜찮은 시간</legend>
        <div className="row">
          {([0, 3, 5, 10] as Detour[]).map((n) => (
            <button
              key={n}
              aria-pressed={survey.max_detour_minutes === n}
              onClick={() => edit({ ...survey, max_detour_minutes: n })}
            >
              {n}분
            </button>
          ))}
        </div>
      </fieldset>
      {phoneDemo?<p className="note">휴대폰 체험판은 로그인 없이 사용해요. 설문과 평가는 저장하지 않아요.</p>:<details className="notice" open={logged || undefined}>
        <summary>내 설문 저장·불러오기</summary>
        {logged ? (
          <>
            <div className="row">
              <button onClick={load}>불러오기</button>
              <button onClick={save}>설문 저장</button>
            </div>
            <button className="toggle" onClick={logout}>
              로그아웃
            </button>
          </>
        ) : (
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              login(new FormData(e.currentTarget));
            }}
          >
            <p className="note">
              로디로드 계정이 없어도 비교할 수 있어요. 로그인은 현재 창에서만
              유지돼요.
            </p>
            <label>
              이메일
              <input
                required
                name="email"
                autoComplete="username"
                type="email"
              />
            </label>
            <label>
              비밀번호
              <input
                required
                type="password"
                autoComplete="current-password"
                name="password"
              />
            </label>
            <button className="locate">로그인</button>
          </form>
        )}
        <p role="status" className="note">
          {status}
        </p>
      </details>}
    </>
  );
}
import {phoneDemo} from '../lib/trip'
