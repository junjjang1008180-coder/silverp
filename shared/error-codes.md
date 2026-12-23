# 오류 처리
서버 형식은 `{error:{code,message,field}}`이며 field는 현재 null이다. 클라이언트는 OngilError의 status, code, message를 제공한다. 원본 요청, 응답 전문, 인증 헤더는 로그에 남기지 않는다.

|상태|코드|화면 처리|
|---|---|---|
|200|추천 ID가 null|reason 표시. 경로 안내 중지|
|401|AUTH_REQUIRED|다시 로그인|
|403|SAMPLE_ONLY|가상 계정과 실제 요청 구분 확인|
|404|NO_PREFERENCES, NOT_FOUND|설문 등록 또는 만료·삭제된 기록 확인. 잘못된 주소도 확인|
|405|METHOD_NOT_ALLOWED|메서드 확인|
|409|ALREADY_EXISTS, CONFLICT|설문은 PUT 사용. 완료·평가 중복, 순서와 최신 선호도 확인|
|422|INVALID_REQUEST, INVALID_ROUTE, INVALID_CHOICE, SAVED_SURVEY_REQUIRED|형식, 좌표 순서·길이, 후보·구간 번호 확인. 기록 시 survey 생략|
|500, 503|INTERNAL_ERROR, DATA_UNAVAILABLE|결과를 표시하지 않고 재시도 안내. 저장은 처리 여부 확인 후 재시도|
|기타|HTTP_ERROR|요청 처리 실패 표시|
|0 (클라이언트)|NETWORK, MISMATCH, SAMPLE_ONLY|연결·시간 초과, 후보/구간 불일치, 고정 예시 모드 제한. 안내 중단|
