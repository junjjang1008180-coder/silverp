# 온길 · 개발자 B 작업 기록
12월 26일 자동 학습 추가. 비교 가능한 동의 평가 3건부터 경로별 특성 차이와 만족도에 따른 쌍별 학습을 적용한다. 웹에서 워치 경로 복사 후 아이폰 앱 열기 지원. 전용 앱은 Mac 설치 필요.
대회판 AI 비교와 재생, 워치 시험, 보호자 문자 준비, 개인 평가와 학교 지도 연결. 1번 11분 20초, 3번 12분 9초. 시간은 표시값 기준으로 비교한다. 3번 인도 태그 165m, 1번은 미관측이다.
사용자 제공 CCTV·무료 와이파이 CSV를 지도와 경로별 참고 정보로 연결했다. 서울 두 후보 집계가 원본과 일치하고 광양읍 자체 도로 후보도 표시되는 것을 확인했다. 공개판은 재게시 전이다.
전국 후보에서 GPS 시작·종료와 현재점, 화면 전환, 워치 링크를 추가했다. 모의 GPS로 경로 이탈·오차·도착·권한 거부와 215px 지도 미요청 확인. 실기기 전송과 위치 수신은 미검증이다.
전국 길찾기를 첫 화면으로 전환했다. OpenFreeMap 지도, Photon 검색, OSRM 도보, 광양읍 자체 도로망과 별도 가상 시연을 사용한다. 동행 기능이나 문구가 기존 앱에 없음을 확인했다. 첨부 링크 조사와 시험 한계는 docs/NATIONAL.md 참조. 공개판 재게시 전.

## 공동 규칙
- B는 Windows에서 Next.js·TypeScript 모바일 웹, 지도·위치 권한, 도보 후보 생성, 이동 중 안내·워치 연동을 맡는다. A는 Mac에서 분석·추천·저장·본인 확인을 맡는다.
- 매번 `git status -sb`로 `frontend` 브랜치와 기존 변경을 확인한다. main이나 기본 브랜치에 직접 쓰지 않는다. `frontend/` 안에서만 수정한다. `backend/`와 `shared/`는 읽기 전용이다. 기존 파일·잠금 파일을 보존하고 충돌하면 먼저 알린다.
- A와 합의한 최신 명세가 우선이다. `../shared/api-spec.md`, `../shared/integration-guide.md`, 타입과 예시, `../HANDOFF.md`를 대조한다. 변경은 A에게 제안한다. 가상 예시는 ‘시연 데이터’로 표시하고 실제 오류를 예시 성공으로 바꾸지 않는다.
- UTF-8과 LF, 정확한 대소문자의 상대 경로를 사용한다. PowerShell·macOS 양쪽에서 쓸 수 있는 npm 스크립트를 사용한다. 인증값과 개인 좌표를 저장소·로그에 남기지 않는다. GPS 원본은 저장·전송하지 않는다.
- 한 번에 한 단계만 진행한다. 완료한 단계는 건너뛰고 결과 보고와 명시적 승인 후 다음 단계로 간다. 실제 실행과 미검증을 구분한다. GitHub 반영이나 배포는 따로 확인한다.

## 첫 실행 방법
모바일 홈은 `/`, `/docs`는 A의 API 문서다. Windows PowerShell과 macOS 터미널에서 저장소 루트 기준으로 다음을 먼저 확인한다.

```sh
git status -sb
git branch -a
node -v
npm -v
```

`frontend`는 현재 작업 환경에만 있다. 다른 기기에서는 원격에 올라간 뒤 `git fetch origin`과 `git switch frontend`로 전환하고 변경 상태를 확인한다. 같은 이름의 작업이 이미 있으면 덮어쓰지 않는다.

잠금 파일을 유지하고 다음을 실행한다.

```sh
cd frontend
npm ci
npm run dev
```

터미널에 표시되는 주소로 열고 별도 터미널의 frontend 폴더에서 `npm run typecheck`와 `npm run build`를 확인한다. 아이폰은 접근 가능한 HTTPS 주소가 발급된 후 Safari로 직접 확인한다.

## 진행 순서
00 공동 규칙 → 01 모바일 골격 → 02 지도·위치 권한 → 03 워치 가능성 → 04 A와 규격 확인 → 05 도보 후보 → 06 구간 지도 → 07 설문 → 08 추천 비교 → 09 이동 알림 → 10 귀가 평가 → 11 통합·배포 → 12 검증·출품. 팀 목표는 12월 28일 통합, 30일 자료 완성, 31일 접수 확인이다. 공식 마감은 별도 확인한다.

## 2026-12-24 · B STEP 00
- 변경 파일: `frontend/WORK.md` 신규. 앱 기능 변경 없음.
- PASS: `git ls-remote --symref origin HEAD 'refs/heads/*'`, `git branch -avv`, `gh pr view 1`로 `junjjang1008180-coder/silverp` 확인. 기본 브랜치는 `feat/ongil-step10`, 최적화 PR #1은 열려 있다. 변경 없는 `perf/ongil-step10`의 `0d5e635`에서 `git switch -c frontend` 실행 후 브랜치를 재확인했다. 원격 frontend는 없었다. 두 A 브랜치 사이 shared·frontend 차이는 없었다.
- PASS: 기존 문서와 프로젝트·잠금 파일 유무 확인. Linux Node.js 24.21.0 / npm 11.19.0. `/health` 정상, `/openapi.json` 0.9.0, 작업 12개 확인.
- FAIL: `/api/v1/status`의 database_ready가 false이고 database는 unavailable이다. 실제 저장·분석 연결은 보류한다. STEP 01은 시연 데이터로 진행할 수 있다.
- NOT TESTED: Windows·macOS 실행, 모바일 앱 빌드, HTTPS·아이폰·워치, 원격 저장. 실제 기기에서는 위 첫 실행 절차를 따르고 워치는 STEP 03에서 기종과 페어링 상태부터 확인한다.
- A에게 요청: 테스트 환경 복구 후 상태, 연결 주소·허용 웹 주소, 시연 계정 사용 방법 및 PR #1 병합 여부를 공유해 주세요. 병합 전 B의 변경만 비교하려면 기준 브랜치는 `perf/ongil-step10`이다.
- GitHub 반영: 로컬 작업만 진행. 다음은 승인 후 STEP 01. 제안 커밋: `docs: 온길 B 작업 규칙과 첫 실행 절차 정리`.

## 2026-12-24 · B STEP 01
- 변경: app의 layout.tsx, page.tsx, Night.tsx, style.css, package.json과 잠금 파일, next.config.mjs, tsconfig.json, .gitignore, WORK.md, AGENTS.md. 홈 → 선호도 → 시연 목적지 검색 → 비교 → 안내 → 평가. 공유 예시를 반올림해 표시한다. 선택은 화면 이동 중에만 유지한다.
- PASS: Linux npm install, npm run typecheck, npm run build. 데스크톱과 모바일 홈 확인. 360×740에서 전체 흐름, 뒤로 가기 후 선호 유지, 검색 실패와 재검색, 동쪽 길 선택, 4점 평가와 홈 복귀, 가로 넘침 없음, 버튼과 입력 영역 44px 이상 확인. /health 연결 정상.
- NOT TESTED: Windows·macOS, 아이폰 하단 여백 실기기, 실제 지도·위치·저장. 공개 HTTPS 미발급. 공유하려면 별도 승인 후 Next.js 지원 환경에 frontend를 올리고 발급된 주소를 Safari로 연다.
- 미리보기는 내부 A 8787, B 5173. 루트의 자동 시작 설정은 A 전용이라 환경 재구성 시 포트 재배치 필요. A에게 요청: 통합 시작 방식 합의. 규격 변경 없음.
- 로컬만 변경. 제안 커밋/PR: 온길 B 모바일 시연 6화면과 반응형 동선 추가. STEP 02 승인 대기.

## 2026-12-24 · B STEP 02
- 변경: app/PointPicker.tsx, app/coordinates.ts, coordinates.test.mjs, app/page.tsx, app/style.css, package.json 및 잠금 파일, WORK.md, AGENTS.md.
- [Leaflet 공식 안내](https://leafletjs.com/examples/quick-start/)를 참고해 안정판 1.9.4와 OpenStreetMap 표준 타일을 사용한다. 카카오 키와 도메인 등록은 필요 없다. 공개 전 [타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/)을 재확인한다. 지도 제공처에는 보는 영역의 타일 요청이 간다. GPS 좌표는 앱 메모리에만 두고 홈으로 돌아가면 비운다. 실제 경로 생성은 아직 없다.
- PASS: Node 24에서 npm test 2개(GeoJSON 경도 우선 왕복·비정상 범위 거부), npm run typecheck, npm run build. 실제 지도 로드, 360px 가로 넘침 없음, 최초 위치 요청 0회, 가상 권한 거절·시간 초과·허용, 지도 클릭, 지도 모듈 로딩 차단 후 직접 입력과 범위 검증을 확인했다.
- NOT TESTED: 아이폰 실기기, 실제 GPS 정확도와 권한 창. HTTPS 주소 발급 후 공공 도서관 앞 등 공개 장소에서 Safari로 열고 귀갓길 찾기 → 지도 검색으로 이동한다. 버튼 전 권한 창이 없는지 확인한다. 현재 위치를 출발지로 → 허용 후 출발 표시와 주변 지형을 대조하고 지도를 눌러 도착을 지정한다. Safari 웹사이트 설정에서 위치를 거부한 뒤 다시 열어 직접 두 지점 지정과 좌표 입력을 확인한다. 설정은 원래대로 복원하고 좌표·화면을 기록하지 않는다.
- A에게 요청: GeoJSON [경도, 위도] 유지. 변경 요청 없음. 로컬만 반영. 제안 커밋/PR: 지도 지점 선택과 위치 권한 실패 대응 및 변환 검증. STEP 03 미승인.

## 2026-12-24 · B STEP 03
- 사용자 환경: 아이폰, iOS 버전 미확인, 워치 없음. 페어링과 실기기 수신을 성공으로 판정하지 않는다.
- 변경: app/PhoneGuide.tsx, page.tsx, style.css, manifest.ts, apple-icon.png, public/notice-worker.js, WORK.md, AGENTS.md. 휴대폰 화면 안내는 워치·알림 권한과 독립적이다. 시연 수치만 사용한다. 시험은 사용자가 누를 때만 현재 브라우저에서 한 건을 요청한다. 서버 푸시·백그라운드 위치 감지·워치 직접 진동은 구현하지 않았다.
- [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/): iOS 16.4 이상 홈 화면 웹앱의 Web Push는 사용자 동작과 권한이 필요하다. [Apple 지원](https://support.apple.com/ko-kr/108369): 잠금이 풀린 아이폰에서는 대개 아이폰으로만 간다. 워치 전달은 페어링, 잠금 및 알림 설정에 따르며 웹에서 수신을 판정할 수 없다.
- PASS: 타입 검사, 빌드, 데스크톱·360px 화면, Chromium에서 시험 알림 등록 목록 1건, 재클릭 차단, 초기 수신 체크 없음과 수동 변경, 권한 거절 모의 후 귀가 평가 진입. NOT TESTED: 아이폰의 직접 표시 지원·실수신, 워치 전달과 진동. 미리보기 안에서는 권한이 제한될 수 있다.
- A 인계: 워치 확보 후 기종과 OS, 페어링 확인. 직접 진동이 필요하면 Mac의 Xcode에서 watchOS 대상과 서명 설정, 비식별 안내 이벤트 전달 규격 합의, [WatchKit 햅틱](https://developer.apple.com/documentation/watchkit/wkinterfacedevice/play(_:)) 구현 및 포그라운드·잠금·백그라운드 제약, 중복 방지, 실기기 결과를 확인한다. 일반 미러링과 별도로 기록한다.
- 로컬만 변경. 제안 커밋/PR: 휴대폰 안내와 알림 한 건 시험 분리. STEP 04 미승인.

### 기기별 수신 확인표 (시험마다 복사, 위치·인증값 제외)
- [ ] iOS 버전 ___ / 워치 기종·버전 ___ / 페어링 ___ / 집중 모드 ___ / 잠금 상태 ___
- [ ] 공개 HTTPS 주소를 Safari에서 홈 화면에 추가하고 아이콘으로 실행했다.
- [ ] 이동 안내 → 기기 알림 시험 → 테스트 알림 1건 요청을 누르고 허용 여부를 확인했다.
- [ ] 아이폰 실제 수신: 예 / 아니요 / 미시험. 시각 ___, 중복 ___
- [ ] 워치 실제 수신: 예 / 아니요 / 미시험. 진동 ___, 시각 ___ (현재 워치 없음)
- [ ] 워치 미러링 별도 시험은 아이폰을 잠근 뒤 착용·잠금 해제된 워치로 지연 또는 원격 알림이 올 때 확인한다. 현재 즉시 시험만으로 미러링 실패를 단정하지 않는다.
- [ ] 권한 거부 시에도 화면 안내와 귀가 완료가 가능했다.

## 2026-12-24 · B STEP 04~12 일괄 승인 및 실행
사용자가 이번 묶음은 중간 승인 없이 구현 후 통합 시험하도록 승인했다. 브랜치 frontend. backend와 shared 변경 없음. GitHub 반영, 게시, 팀 제출은 하지 않았다.

- 04: lib/api-client.ts, api-types.ts와 sample-request/response.json은 A의 최신 사본. 응답 누락·시간 초과 구분 추가. lib/walk.ts, trip.ts가 좌표·단위·후보 중복·첫끝점·구간·추천 유효성을 검사한다. 0.9.0 경로 대조 완료.
- 05: app/PointPicker.tsx, lib/places.json, public/walk.json, lib/walk.ts. 광양읍 중심부 공개 장소 125개와 도로 노드 13,436개, 연결 14,177개. [Geofabrik 한국](https://download.geofabrik.de/asia/south-korea.html) 261223에서 도보 금지·사유지 등 태그를 필터링한 파생 자료는 [ODbL 1.0](https://www.openstreetmap.org/copyright)으로 동일 조건 제공한다. 보행 허용 누락, 공사·횡단 가능 여부 등 현장 검증 전이다. 120m 이내 노드로 맞추고 기존 길에 비용을 추가하여 대안을 찾는다. 12% 미만 새 길과 최단 1.8배 초과를 제외한다. 임의 직선 연결 없음.
- 외부 보행: lib/provider.ts, app/pedestrian/route.ts. [FOSSGIS 조건](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/)에 따라 비상업 소규모 단일 인스턴스 시험용, 1초당 최대 한 건, 앱 식별과 공개 운영자 연락처가 필요하다. NEXT_PUBLIC_ROUTING_CONTACT에 공개용 이메일이 지정된 경우에만 선택 가능하다. 원본 GPS 대신 선택한 도로 노드 2개를 보낸다. Valhalla pedestrian, alternates=2, polyline6 실제 응답 변환 시험 1,732/1,792/1,856m PASS. 운영자 설정 없는 미리보기는 지역 도로망 방식이다. 외부 장애 시 자동 대체하지 않는다.
- 사전 등록은 현장 확인 FeatureCollection 2~3개, 각 Feature의 geometry는 LineString, properties는 익명 route_id·distance_m·duration_minutes. 올린 파일은 2MB 이하, 별도 저장 없음. 팀 현장 확인 파일 미제공.
- 06~08: app/page.tsx, app/SegmentMap.tsx, app/SurveyPanel.tsx, app/journey.css, app/session/route.ts. 여섯 설문과 우회 시간, 본인 저장, 구간 색과 근거 및 목록, 경로별 기준 병합. 가상 시연은 A의 preview 비중을 두 예시 구간에 적용하며 학습 반영 없음. 연결 시험은 합성 전용 추천 요청이다. 실제 후보와 등록 파일은 is_sample=false다.
- 09~10: app/Navigation.tsx, PhoneGuide.tsx, page.tsx. 동의·시작 후에만 watchPosition, 구간선 50m 이내 한 번, 정확도 30m 초과 또는 15초 경과 시 보류. 화면 이탈·숨김·완료 시 정지. 완료는 event_id와 candidate_number, 평가는 같은 사건과 1부터 시작하는 구간 순번·7개 사유·만족도다. 공개 제보는 없다.
- 11~12: eslint.config.mjs, package.json과 잠금 파일, .gitignore, walk.test.mjs, WORK.md, AGENTS.md, DEMO.md. Node 24에서 frontend 이동 후 npm ci, npm run dev. A를 내부 8787에서 실행하거나 ONGIL_API_ORIGIN 지정. 로그인은 A와 동일한 프로젝트의 ONGIL_AUTH_URL과 ONGIL_AUTH_ANON_KEY를 실행 환경에만 설정한다. 관리 키와 인증값을 파일에 넣지 않는다. 미리보기 복원 시 루트 시작은 A만 실행하므로 B를 별도로 시작한다.
- PASS: npm test 5개, npm run lint, npm run build, npm run typecheck. 빌드 중 생성 파일과 충돌한 타입 검사는 빌드 종료 후 별도 실행해 통과. 360px 전체 동선, 데스크톱, 설문 비교·0분·뒤로 가기·검색 재시도·방향 교체, 파일·빈 응답·회색·타임아웃·늦은 응답 무시, GPS 모의 정지·재진입·종료와 평가 생략. 브라우저 → A의 로컬 테스트 환경(임시 계정, 메모리 PostGIS)에서 등록·수정·조회·저장 추천·완료 각 단계 및 평가 503 재시도·이중 클릭 후 한 건 재조회. 외부 본인 인증은 모의 처리했다.
- FAIL: 원격 자료 연결 불가. 실제 후보의 분석과 추천에서 503 발생, 가상 성공으로 전환하지 않음. NOT TESTED: 실제 계정·로그인 만료, 현장 조사, 다른 출처 간 접근, HTTPS 실기기·워치, 자동 삭제, 외부 공개 주소 및 접수. A에게 요청: 테스트 환경 복구, 조사 범위·자료 승인, 만료 정리, 계정과 허용 주소 및 배포 환경 확인. 시연과 기기별 표는 DEMO.md.
- 제안 커밋: feat(frontend): 온길 도보 후보와 설문 기반 비교, 구간 안내 및 귀가 평가 연결. PR 본문: perf/ongil-step10을 기준으로 frontend만 포함. 광양읍 공개 도로망 검색과 합성 비교 분리, 동의한 개인 평가와 알림 실패 처리 추가. 자동 시험·로컬 통합 PASS, 원격 자료와 실기기 검증 대기. 게시·제출 별도.

## 2026-12-24 · 연결과 GitHub 반영 준비
온길 로그인 주소와 공개용 키를 현재 환경에만 연결했다. 다른 컴퓨터에서는 위 설정이 필요하다. PASS: 미리보기 로그인 입력 검사, npm test 5개와 타입 검사. FAIL: ongil-test 중지 상태이며 무료 활성 프로젝트 2개 한도로 재개 거절(403). 다른 프로젝트 상태는 변경하지 않았다. NOT TESTED: 실제 로그인과 원격 저장. 재개 후 상태와 로그인·설문 저장·조회를 다시 확인한다. GitHub 비교 기준은 PR #1의 perf/ongil-step10이다.

## 휴대폰 테스트판 게시 준비
ongil-test 복구 후 개발판에서 두 설문의 원격 추천 확인. 모바일 공유용 빌드는 별도 정적 화면으로 가상 설문 계산과 공개 도로망 조회, 모의 이동, 기기 권한 시험만 제공한다. 로그인과 원격 분석은 포함하지 않는다. 모바일 360·390 너비의 브라우저 모의 시험, 빌드, 링크와 비밀값 점검 PASS. 실제 Safari, 삼성 인터넷과 기기 알림 수신은 NOT TESTED. 배포 대상 ongil-walk-test. GitHub 반영은 이전 PR 이후 별도 진행하지 않았다.

## 단계별 기록 양식
2026-12-24 광양읍 비교 보강. 읍내지구대→읍사무소 3개 경로에서 경찰 1곳 및 편의점 미등록/2/1, 시설 링크와 예보 실패 대체 표시 확인. 현장 및 기기 미검증. 점수·계약 변경 없음.

- 날짜·단계·작업 범위:
- 변경 파일:
- 실제 실행한 검사와 결과(PASS / FAIL):
- 미검증 항목(NOT TESTED)과 직접 확인 방법:
- 미해결 문제·A에게 요청할 사항:
- 로컬 변경·GitHub 반영 여부·제안 커밋 및 PR 설명:
- 다음 단계·승인 여부:
