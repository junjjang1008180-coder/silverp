# 온길 서버 · 맥북 실행 안내

Python 3.11 이상이 필요하다. 터미널에서 프로젝트 폴더로 이동한 뒤 실행한다. `python3 --version`이 3.11 미만이면 먼저 [Python 공식 설치 파일](https://www.python.org/downloads/macos/)로 업데이트한다.

```sh
cd backend
python3 --version
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n .env.example .env
python -m pytest -q
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --no-access-log
```

브라우저에서 `http://127.0.0.1:8000/docs`를 열고 GET 항목 → Try it out → Execute를 누른다. 종료는 Control+C. 다시 시작할 때는 backend 안에서 가상환경 활성화와 마지막 실행 명령만 반복한다.

- `/health`: 서버가 응답하면 status가 ok다.
- `/api/v1/status`: SUPABASE_URL과 SUPABASE_ANON_KEY로 공개 자료에 0행 조회가 성공하면 ready, 실패하면 unavailable이다. 미설정은 not_configured, DATABASE_URL만 있는 경우 not_checked다.
- `.env`의 CORS_ORIGINS에는 B가 사용하는 웹 주소를 JSON 배열로 입력한다. 경로나 끝 슬래시는 제외하고 설정 변경 후 재시작한다. GET, POST, PUT, DELETE를 허용한다.
- `.env`는 공유하지 않는다. 실제 좌표나 인증 정보는 주소·로그·테스트에 넣지 않는다. data/raw와 processed는 개인 작업용이며 data/sample에는 가상 자료만 둔다.

STEP 01 검증 환경: Linux Python 3.11.2. 테스트 5개 PASS, 문서 화면 두 요청 PASS. 맥북 실기와 실제 DB는 NOT TESTED.

## STEP 02 · 공용 도로 자료 검증
서울 ongil-test에서 두 마이그레이션 적용, 도로 갱신 및 개인 자료 격리와 삭제 검증 PASS. 테스트는 가상 행만 넣고 마지막에 롤백한다. 전국 부하는 미측정이다.

기존 ongil-test에는 재설치할 필요가 없다. 맥북에서는 해당 프로젝트의 Connect 및 API Keys 메뉴에서 프로젝트 URL과 공개 키(anon 또는 publishable)를 확인해 backend/.env의 SUPABASE_URL과 SUPABASE_ANON_KEY에 각각 설정한다. 관리 토큰·비밀 키는 사용하지 않는다. .env.local이 있으면 .env보다 우선한다. 서버 실행 후 상태를 확인한다.

별도 환경 재현 시에만 Supabase에서 새 빈 프로젝트를 서울에 만들고 연결된 CLI로 아래 명령을 프로젝트 루트에서 실행한다. PROJECT_REF를 새 프로젝트 식별자로 바꾼다. 기존 DB 초기화는 금지한다.

```sh
supabase link --project-ref PROJECT_REF
supabase db push --dry-run
supabase db push
supabase db query --linked -f backend/tests/road_cache.sql
python3 backend/scripts/check_privacy.py
```

가상 사용자 테스트는 실제 로그인 대신 DB의 로그인 역할과 사용자 식별자를 전환한다. 동의 기간보다 긴 신규 기록을 거절하고 철회 시 추천과 하위 기록을 지운다. 만료 기록의 정기 삭제 작업과 실제 회원 로그인은 아직 없다. 제보 원본은 본인 전용이며 승인 후 비식별 공개 사본 생성은 추후 구현한다.

향후 전처리 시 자료 변경과 같은 트랜잭션에서 `ongil_roads.invalidate`에 변경 전·후 도형, 영향 반경(m), 샘플 여부를 전달한다. 조회는 `ongil_roads.lookup`으로 버전이 일치하는 결과만 가져온다. 계산 시작 당시의 revision을 저장하고 반환되지 않은 구간은 위험 0으로 처리하지 않는다. 실제 전처리 및 재계산 작업은 STEP 03~05에서 연결한다.

## STEP 04 · 50m 구간과 관측값

backend에서 실행한다. 마지막 명령은 전용 테스트 DB에 연결된 CLI와 3번째 마이그레이션이 필요하다. 실제 좌표를 입력하지 않는다.

```sh
python -m pip install -r requirements-data.txt
python -m pytest -qs
python -m scripts.check_segments
```

WGS84 측지선 길이를 누적하고 50m마다 분할한다. 중심점도 경로를 따라 절반 길이에서 구한다. 보행 경로 길이 상한은 100km다. SearchRadii의 기본 반경은 조명 30m, 사고 50m, 승인·미해결 제보 20m다. 가장 가까운 조명도 탐색 반경 안에서만 반환한다. 도로 겹침은 동일 선형만 검출하며 평행한 도로와 한 점에서만 교차하는 도로를 제외한다.

분할 전후 절대 길이 차이(m): 23m·50m 직선 0, 100m 직선 2.60e-10, 130m 직선 2.02e-11, 130m 굴곡 8.35e-10, 중복점 포함 100m 0. 계산 오차이며 실제 위치 정밀도를 의미하지 않는다. 자동 테스트 25개 PASS.

연결된 테스트 DB의 SQL 검증 PASS. 가상 구간 전체 거리, 반경, 승인 상태, 해소 제보 제외, 샘플 분리, 경계 양쪽 도로 방향과 교차 제외, 자료 유무를 확인했다. 롤백 후 도로·시설·조사 범위는 각각 0행이었다. 실제 광양읍 경로, 서버 psycopg 연결, 전국 부하는 NOT TESTED.

## STEP 09 · 귀가 완료와 개인 평가
ongil-test에 여섯 번째 마이그레이션까지 적용했다. 별도 테스트 환경은 STEP 08 가상 자료도 필요하다. backend에서 가상환경을 활성화하고 `python -m pip install -r requirements-data.txt`, `python -m pytest -q`를 실행한다. 통합 시험은 같은 테스트 프로젝트 설정으로 `python -m uvicorn app.main:app --port 5173 --no-access-log`를 실행한 뒤 다른 터미널의 backend에서 `python -m scripts.check_trips`를 실행한다. 임시 계정 두 개를 만들고 시험 후 정리한다. 실서비스에서 실행하지 않는다.

PASS: 자동 시험 57개와 별도 통합 시험. 미동의 저장 방지, 계정 격리, 중복 완료·평가와 잘못된 구간 거절, 이력, 삭제와 설문 복원. 가상 만족도 1점·TOO_DARK로 조명 비중 약 26.75% → 30.75%, east → west → 삭제 후 east. 불편 항목에 (5−만족도)%p를 더하되 다른 항목은 5% 이상 유지한다. 기타·사유 생략은 변경하지 않는다. 학습 모델이 아닌 개인별 규칙이다.

추천 저장 시부터 30일 만료다. 귀가 기록 처리 시 본인 만료분을 정리한다. NOT TESTED: 장기간 미접속 시 정기 삭제(미연결), 실제 이용자 효과. 요청 순서는 shared/api-spec.md 참고.

## STEP 10 · B용 연결 시험
shared/integration-guide.md와 HANDOFF.md를 먼저 읽는다. 프로젝트 루트에서 Node 24, npm, uv로 아래 명령을 실행한다. 임시 폴더에만 시험 도구를 설치한다. 전용 시험은 고정 가상 계정으로만 동작하며 원격 저장소를 사용하지 않는다.

```sh
CHECK=$(mktemp -d)
npm install --prefix "$CHECK" @electric-sql/pglite'@0.6.4' @electric-sql/pglite-postgis'@0.3.4' typescript'@5.9.3'
"$CHECK/node_modules/.bin/tsc" shared/api-client.ts --resolveJsonModule --strict --esModuleInterop --target ES2022 --module commonjs --outDir "$CHECK/out"
NODE_PATH="$CHECK/node_modules" uv run --no-project --with-requirements backend/requirements.txt node backend/scripts/check_bridge.cjs "$CHECK/out/api-client.js"
```

현재 원격 상태와 검증 범위는 DEVELOPMENT_LOG.md가 이전 단계의 연결 기록보다 우선한다.

## STEP 08 · 후보 추천
새 테스트 환경에서만 프로젝트 루트에서 `supabase db query --linked -f backend/data/sample/recommend.sql`로 추천용 합성 자료를 넣는다. 현재 연결된 테스트 환경에는 적용했다. 미리보기의 개인 맞춤 추천 POST에서 Try it out → 예시 선택 → Execute로 확인한다. B에게 전달할 실제 예시 요청·응답과 기준은 shared에 있다.

자동 테스트 57개 PASS. 동일 가상 후보에서 조명 중시 west, 인도 중시 east, 가장 빠른 경로 east, 환경 지수 최저 west를 확인했다. 우회 0분은 east, 실자료 미확보·빈 후보는 추천 없음이다. 실제 광양읍 시연 및 실사용 학습 모델은 미검증이다.

## STEP 06 · 보행 선호도
미리보기에서 보행 선호도 첫 번째 POST → Try it out → Examples에서 유형 선택 → Execute. 저장하지 않는 비교용이다. 별도 테스트 환경을 만들면 다섯 번째 마이그레이션도 적용한다. 로그인한 사용자의 개인 요청 규격은 shared/api-spec.md에 있다. 별도 회원가입 화면은 B의 작업이다.

기본 비중은 조명 35%, 보행 30%, 교통 20%, 제보 15%다. 누락 답변은 각 기본 비중의 10배로 대체한다. 주제별 평균을 합계 1로 맞춘 뒤 설문 75%, 기본 25%를 혼합한다. 각 비중을 최소 5%로 두고 합계 1을 유지한다. 모든 문항을 생략하면 기본 비중을 그대로 사용한다. 이 결과는 학습 모델의 예측이 아니다.

검증: 자동 테스트 46개 PASS. 미리보기에서 각 주제만 5점, 다른 주제는 1점으로 실행하여 조명 중시 55.625%, 인도 중시 54.375%, 교통 중시 51.875%를 확인했다. 임시 로그인 계정 둘로 최초 등록, 중복 거절, 재조회, 수정 후 2번째 버전 및 다른 계정 결과 불변을 확인하고 테스트 계정을 정리했다. 실제 사용자 선호도와 경로 선택 관계는 아직 측정하지 않았다.

## STEP 05 · 환경 위험 지수
서울 테스트 환경은 설정을 마쳤다. 별도 테스트 환경 재현 시 네 번째 마이그레이션까지 적용하고 루트에서 `supabase db query --linked -f backend/data/sample/risk.sql`로 가상 자료를 넣는다. 서버의 `.env`에만 해당 테스트 프로젝트의 SUPABASE_SERVICE_ROLE_KEY를 설정한다. 프론트엔드나 B에게 전달하지 않는다. 이 키는 서버 전용 RPC 요청에만 쓰며 관리 연결 토큰과 다르다.

문서의 POST → Try it out → Execute로 실행한다. 2026-12-23 밤 9시 예시 기준 구간 0·38.19·94·미분석, 분석 150m, 미분석 49.726m, 평균 44.06, 통행금지 true다. is_sample=false로 변경하면 현재는 실제 승인 자료가 없어 4구간 모두 GRAY다. 두 요청을 브라우저에서 검증했다. 자동 테스트 35개 PASS.

가중치와 반감기, 시간대, 임계값은 app/services/risk_config.py의 실험값이다. 관측된 항목만 가중치를 다시 나눠 평균을 내며 60% 미만이면 계산하지 않는다. low_light_m은 조명 항목 지수가 60 이상인 구간의 합이다. 미분석 구간은 0점이 아니다. 실제 밝기나 사고율을 추정한 결과가 아니며 실측 비교는 진행하지 않았다.
