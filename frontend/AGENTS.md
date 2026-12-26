## 이 앱
보안등은 서버에서만 합산한다. 경로별 수량과 100m당 수량 및 자료 범위만 웹으로 보내고 미관측·부분·조회 실패를 구별한다. 밝기 점수는 조도와 다르다.
학습 동의와 평가 저장 동의를 분리했다. 비교 가능 평가 3건부터 브라우저에서 시간·인도·시설 선호를 학습하며 GPS를 저장하지 않는다. 아이폰 앱과 브라우저에 동일한 워치 경로 링크를 쓴다.
대회판 Compare는 조건과 지도 근거, Replay는 모의 이동, Review는 동의한 브라우저 평가를 처리한다. 워치 진동과 문자 발송은 실기기 확인 필요.
import_public_points.py가 첨부 CSV 두 개에서 좌표와 시설 분류만 추출한다. public-points.json은 지도 필터 및 모든 실제 후보 100m 주변 집계용이다.
일반 도보 경로의 GPS는 GpsGuide와 bearings에서 처리한다. 워치 링크에는 선택한 도로 선만 담는다. 워치 브라우저가 자체 위치를 읽으며 지도는 열지 않는다.
전국 지도는 Explorer와 Atlas가 담당한다. 전국 시설은 extract_national.py로 생성한다. 광양읍 자체 도로 후보에만 RouteContext의 지역 예보와 태그를 붙인다. 동행은 제공하지 않는다.
온길 B는 frontend 브랜치에서 frontend 안만 수정한다. WORK.md를 먼저 읽고 단계별 승인을 받는다.
STEP 01은 홈, 선호 선택, 예시 목적지 검색, 두 경로 비교, 이동 안내, 귀가 평가 시연이다.
STEP 02는 Leaflet과 OpenStreetMap, 버튼 위치 요청, 지도 및 수동 지점 지정이다. 경로 비교는 여전히 시연 전용이다.
STEP 03은 휴대폰 화면 안내와 시험 알림을 분리했다. 사용자는 아이폰, 워치 없음. 브라우저 한 건 등록만 확인했다. 실기기 수신 미검증.
사용자가 B STEP 04~12 일괄 작업과 마지막 통합 시험을 승인했다. 외부 게시·대회 제출은 별도다.
광양읍 검색은 공개 도로망에서 후보를 계산한다. 가상 시연은 A의 설문 계산 및 가상 구간 두 개, 연결 시험은 A의 추천 호출, 등록한 길은 현장 확인 GeoJSON을 쓴다.
개인 설문, 선택, 평가 저장은 기존 A 계약만 사용한다. 임시 계정과 로컬 통합은 통과했고 원격 자료는 연결 불가다. WORK.md와 DEMO.md를 참고한다.
ongil-test 재개 후 가상 두 설문에 대한 원격 추천을 확인했다. 실제 계정 저장은 미검증이다.
아이폰·삼성폰 공용 테스트판은 루트의 게시 설정에서 모바일 화면을 재사용한다. 가상 추천은 기기 내 계산, 광양읍 후보 비교와 모의 이동을 제공하며 로그인, 개인 저장과 실시간 분석은 개발판 전용이다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
