# 온길 A ↔ B 전달 규격 v0.1 (구현 전 초안)

B는 sample-request.json의 후보를 지도에 그리고 sample-response.json의 결과를 route_id로 연결한다. 배열 위치에 의존하지 않는다. 예시 좌표는 임의로 만든 도형으로 실제 도로, GPS 기록, 조사 결과가 아니다. 예시 화면에는 ‘가상 예시’를 표시한다.

## STEP 06 보행 선호도 (구현 완료)

- POST /api/v1/preferences/preview: 저장·로그인 없이 계산만 한다.
- POST /api/v1/preferences: 최초 등록 201. GET /api/v1/preferences/me: 최신 조회. PUT /api/v1/preferences/me: 전체 응답을 새 버전으로 저장한다. 세 요청은 로그인에서 받은 사용자 access_token을 Authorization: Bearer 헤더로 전달한다. 계정 ID와 관리 키는 보내지 않는다.
- 요청 예시: `{"avoid_dark":5,"prefer_light":5,"avoid_mixed":1,"prefer_sidewalk":1,"avoid_crossing":1,"avoid_damage":1,"max_detour_minutes":5}`. 순서대로 어두운 골목 회피, 밝은 길 선호, 보차혼용 불편, 분리 인도 선호, 사고 교차로 회피, 공사·파손 회피. 1~5 정수, 생략 또는 null은 무응답. 우회 0·3·5·10분 중 생략 시 3분. 수정 시 누락한 답변도 기본값으로 되돌린다.
- 응답: answers(원응답), weights(light, sidewalk, traffic, report), max_detour_minutes, origin(default/survey), model_used(false), version(저장한 경우만). 401 로그인 필요, 404 미등록, 409 중복 등록, 422 입력 오류, 503 연결 장애.

## STEP 09 귀가 기록과 개인 평가
개인 요청은 STEP 06과 같은 본인 로그인 헤더가 필요하다. 가상 기록은 가상 계정만 저장한다. 개인 평가는 공개 제보가 아니다.

1. 추천 요청의 `save_for_30_days`는 기본 false다. 동의한 경우만 true로 보내며 설문은 미리 등록하고 요청에서 `survey`를 생략한다. 저장 성공 시 `event_id`, `expires_at`이 추가된다. event_id가 없으면 완료·평가를 보내지 않는다.
2. POST /api/v1/trips/complete: `event_id`와 `chosen_candidate`를 보낸다. 제외되지 않은 실제 선택 경로의 `candidate_number`(1~3)를 사용한다. 화면 정렬 순번이 아니다.
3. POST /api/v1/feedback: 같은 `event_id`, `satisfaction`(정수 1~5), 선택 항목 `segment_seq`(선택한 경로의 1부터 시작하는 구간 순번), `reason`(TOO_DARK, NO_SIDEWALK, HEAVY_TRAFFIC, DANGEROUS_CROSSING, ROAD_DAMAGE, CONSTRUCTION, OTHER). 완료·평가는 각각 한 번이다. 응답의 changed는 선호도 변경 여부다. 최신 선호도의 origin에는 feedback도 가능하다.
4. GET /api/v1/preferences/history: `changes`는 최근 평가순이다. `before`, `after`는 조명·보행·교통·제보 순의 비중이다.
5. DELETE /api/v1/me/movement-history: 본인 추천·귀가·평가와 평가로 만든 비중을 모두 지우고 동의를 철회한다. 직접 등록한 설문은 유지한다. 응답은 deleted_events, consent다.

401 로그인 필요, 403 가상·실제 구분 불일치, 404 본인 기록 없음 또는 만료, 409 중복·완료 전 평가·선호도 버전 충돌, 422 후보·구간·입력 오류, 503 연결 장애. 만료 기준은 추천 저장 후 30일이며 정기 삭제는 아직 연결하지 않았다.

## STEP 08 구현 완료: POST /api/v1/recommend
로그인 없이 사용 가능하다. at은 시간대 포함 시각, survey는 STEP 06 설문이다. 둘 다 선택이다. 요청 설문 → 로그인한 본인의 최신 설문 → 기본 비중 순이다. 최상위 max_detour_minutes는 선택이며 설문보다 우선한다. 후보가 없으면 빈 배열로 보내며 추천 ID는 모두 null이다. 1개 또는 4개 이상은 422다.

출발·도착 허용 오차 각 15m, 거리 차이 허용은 3m와 5% 중 큰 값이다. 반환 거리는 선을 따라 계산한다. 통행금지와 심각도 90 이상인 승인·미해결 제보가 있는 경로부터 제외한다. 남은 경로 중 가장 빠른 시간을 기준으로 우회 한도를 적용한다. 전체 길이의 80% 이상이 분석되고 네 항목도 각각 80% 이상 관측돼야 추천 대상이다. 모두 조정 가능한 실험 기준이다.

추가 필드: major_hazard(중대 위험), excluded_reason(제외 이유), suitability(후보 간 평균 비교값 ×100, 제외 또는 단독 후보면 null). method는 survey, survey_and_choice, only_eligible, none 중 하나다. 현재 학습 기록이 없어 설문을 사용한다. blocked와 major_hazard는 위험 색상과 별도로 표시한다. 경로 ID에는 영문, 숫자, 밑줄, 하이픈만 사용한다(1~64자).
JSON 본문에 is_sample(가상 자료 여부), max_detour_minutes(0, 3, 5, 10 중 하나), routes(같은 출발·도착점의 후보 2~3개)를 넣는다. 각 후보의 필수값:

|필드|규칙|
|---|---|
|route_id|요청 안에서 유일한 비어 있지 않은 문자열. 개인정보 사용 금지|
|geometry|GeoJSON LineString. WGS84 십진수 [경도, 위도] 쌍 2개 이상, 길이 양수. 경도 -180~180, 위도 -90~90. 지도 도구의 위·경도 변환은 표시 직전에만 한다.|
|distance_m|양수, 보행 거리(m)|
|duration_minutes|양수, 예상 시간(분), 소수 허용|

## 응답: 200
is_sample과 routes를 반환한다. recommendations의 FASTEST(최단 시간), LOWEST_RISK(최저 환경 지수), PERSONALIZED(개인화)는 각 route_id 또는 null이다. 한 후보가 여러 기준에서 선택될 수 있다. model_used는 학습 모델 사용 여부다. 추천이 없으면 해당 값은 null, reason에 이유를 넣는다. 확인된 중대 위험·통행금지는 추천에서 제외한다. 정보 부족을 저위험으로 간주하지 않는다.

각 결과는 route_id, distance_m, duration_minutes, extra_minutes(통행 가능한 최단 시간 대비 추가 분), risk_score(분석 가능한 길이로 가중평균, 전부 미분석이면 null), unanalyzed_m(미분석 거리), high_risk_m(적색 거리), blocked(통행금지), segments(진행 순서)를 담는다. 원래 경로 선은 요청에서 가져온다.

구간은 segment_id(응답 내 고유 문자열), geometry(같은 규칙의 LineString), length_m(통상 50m, 마지막은 잔여 거리), coverage(관측 가중치 합 0~1), risk_score(0~100 또는 null), color, reason(짧은 한국어 근거)을 담는다. 30 미만 GREEN, 30 이상 60 미만 YELLOW, 60 이상 RED, 충족률 부족 시 null과 GRAY. 색상과 함께 근거를 표시한다. 가상 수치는 화면 확인용이며 실제 산식이나 검증 결과가 아니다.

## 실패 응답
```json
{"error":{"code":"INVALID_ROUTE","message":"경도와 위도 순서 및 범위를 확인하세요.","field":null}}
```
422 INVALID_REQUEST(형식) 또는 INVALID_ROUTE(경로 검증), 401 AUTH_REQUIRED(본인 확인 필요), 503 DATA_UNAVAILABLE(자료 서비스 장애). field는 현재 null이다. 원본 위치나 인증값은 오류·로그에 포함하지 않는다. 정상 분석 후 적합 후보 없음은 오류가 아니라 200이다. 전체 목록은 error-codes.md 참고.

## 추후 합의
지도 제공처·워치 기종과 B의 실제 구현은 합의 전이다. STEP 10 변환 규칙과 인증·실행 방법은 integration-guide.md 참고.

## STEP 04 내부 구간 분석 결과
시연 지역은 광양읍으로 정했다. segment_id, geometry, center(경도·위도), length_m, streetlight_count, nearest_light_distance_m, accident_risk_count, sidewalk_status, verified_report_count, data_coverage를 사용한다. data_coverage는 light·sidewalk·accident·report별 조사 범위 확인 여부이며 점수용 coverage와 다르다. 한 조사 영역이 구간과 해당 검색 여유 폭을 모두 포함해야 true다. false여도 관측된 양수는 표시할 수 있으나 일부만 확인한 수치다. 미관측은 null, 조사 범위 내 관측 없음은 0이다. 인도 상태는 separated, mixed 또는 unknown이다.

## STEP 05 구현 완료 · POST /api/v1/analyze-route
한 경로만 보낸다. route_id는 영문·숫자·밑줄·하이픈 1~64자, 좌표는 최대 2,500쌍이고 최대 길이는 100km다. at은 시간대 포함 ISO 시각이며 생략하면 현재 시각이다. is_sample은 필수이며 실제 요청에 예시를 섞지 않는다.

```json
{"route_id":"demo-05","is_sample":true,"at":"2026-12-23T21:00:00+09:00","geometry":{"type":"LineString","coordinates":[[128,36],[128,36.0018]]}}
```

응답은 segments별 factors, coverage, risk_score, color, reason, blocked와 경로의 distance_m, analyzed_m, unanalyzed_m, high_risk_count, high_risk_m, low_light_m, coverage, risk_score, color, blocked를 제공한다. 자료 충족률 0.6 미만은 null·GRAY. 경로 점수는 분석한 길이만, 경로 충족률은 전체 길이로 가중한다. blocked가 true이면 색상보다 먼저 통행금지를 표시한다. false는 금지 관측이 없다는 뜻이다. 422 형식 오류, 503 공간 자료 연결 오류다.
