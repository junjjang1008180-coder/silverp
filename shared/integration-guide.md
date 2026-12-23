# STEP 10 · B 연결 안내

## 먼저 확인할 차이
첫 규격과 실행 중인 0.9.0 OpenAPI의 12개 업무 경로를 대조했다. 추천의 자물쇠 표시는 로그인 필수가 아니다. 원격 저장을 요청할 때만 필수다. 우회 한도는 생략 가능하고 후보 0개도 정상 응답이다. 형식 오류는 INVALID_REQUEST, 좌표·길이 검증 오류는 INVALID_ROUTE다. 추천 결과의 ID와 완료 요청의 숫자 후보 번호는 다르다. OpenAPI에 성공 본문과 일부 실패 상태가 생략돼 있으므로 api-types.ts와 error-codes.md를 함께 본다.

기존 서버 응답을 유지한다. 지도와 워치 정보는 클라이언트가 같은 구간에서 변환한다. 별도 알림 주소는 없다. 지도 제공처, 로그인 화면, GPS 접근 감지, 진동·알림 재발송 간격은 B가 정한다. 실제 B 소스와의 차이는 아직 미확인이다.

## Next.js에서 시작하기
shared 폴더를 통째로 복사한다. TypeScript의 resolveJsonModule을 켜고 클라이언트 컴포넌트의 버튼 처리 함수에서 아래처럼 호출한다. getToken은 현재 로그인된 사용자의 access_token 또는 null을 반환하는 비동기 함수다. 토큰을 환경 변수나 파일에 넣지 않는다.

```ts
import {createOngil, guidance, sampleRequest} from './shared/api-client'

export async function compare(getToken:()=>Promise<string|null>){
  const api = process.env.NEXT_PUBLIC_ONGIL_MODE === 'server'
    ? createOngil({mode:'server',origin:process.env.NEXT_PUBLIC_ONGIL_ORIGIN!,getToken})
    : createOngil({mode:'sample'})
  const result = await api.recommend(sampleRequest())
  const selected = result.routes.find(r=>r.route_id===result.recommendations.PERSONALIZED)
  return {result, view:selected ? guidance(selected) : null}
}
```

기본 sample은 고정 요청·응답만 읽고 외부 통신과 저장을 하지 않는다. 화면에 ‘가상 예시’를 표시한다. 조명 중시 예시의 최단 시간은 east, 최저 지수와 맞춤은 west다. 서버 모드는 NEXT_PUBLIC_ONGIL_MODE=server, NEXT_PUBLIC_ONGIL_ORIGIN에 A가 제공한 HTTPS 기본 주소만 넣고 다시 시작한다. 로컬 개발은 http://localhost:5173 가능. A의 CORS_ORIGINS에 B의 정확한 웹 주소를 등록한다. 서버 모드에서도 sampleRequest()는 가상 경로다. 실제 요청은 B가 만든 후보와 is_sample:false를 별도로 보낸다. 실패하면 샘플로 대체하지 않는다.

## 표시와 알림
view가 null이면 result.reason을 표시한다. view.map은 GeoJSON FeatureCollection이다. properties.stroke를 선 색으로, reason을 설명으로 사용한다. [경도, 위도] 순서를 유지한다. 통행금지와 중대 위험은 색상보다 우선한다. canNavigate=false면 안내를 시작하지 않는다. 선택한 길 하나의 notices만 사용한다. coordinates는 해당 구간 시작점이며 위험 시설의 위치가 아니다. STOP은 통행금지, INFO는 자료 부족, WARNING은 빨강, CAUTION은 노랑 또는 개별 항목 60 이상이다. 위험 항목이 여러 개면 가장 높은 항목을 사용한다. 접근 판단은 B가 현재 경로 진행 방향과 구간을 기준으로 수행하고 같은 안내는 한 번만 울린다. 경로 변경 시 이전 알림을 해제한다. 계정·인증값·이동 좌표는 기록하지 않는다.

## 호출 순서
모든 아래 주소에는 /api/v1을 붙인다. 본인 요청은 사용자 Bearer 인증이 필요하다. 성공은 최초 등록만 201, 나머지는 200이다.

|메서드·주소|인증|입력 → 결과|
|---|---|---|
|GET /status|없음|없음 → server, database, database_ready. 별도 GET /health는 접두사 없이 status만 반환|
|POST /analyze-route|없음|AnalyzeRequest → Analysis와 at, is_sample|
|POST /recommend|저장 시 필수|RecommendRequest → Recommendation|
|POST /preferences/preview|없음|Survey → Preference, 미저장|
|POST /preferences|본인|Survey → Preference와 version|
|GET /preferences/me|본인|없음 → 최신 Preference|
|PUT /preferences/me|본인|전체 Survey → 새 Preference|
|POST /trips/complete|본인|event_id, chosen_candidate → completed, event_id|
|POST /feedback|본인|Feedback → Change와 changed|
|GET /preferences/history|본인|없음 → History|
|DELETE /me/movement-history|본인|없음 → deleted_events, consent|

설문을 register로 최초 등록한 후 본인이 동의한 경우에만 서버 모드에서 아래 순서로 진행한다. 시연용 저장은 시연 계정에서만 가능하다. 다음 예시는 서로 다른 사용자 행동 시점이다. 자동으로 완료·평가를 제출하지 않는다.

```ts
const {survey, ...demo} = sampleRequest()
const result = await api.recommend({...demo,save_for_30_days:true})
const chosen = result.routes.find(r=>r.route_id===actualChosenId)
if(result.event_id && chosen && guidance(chosen).canNavigate){
  // 귀가 완료를 누른 시점
  await api.complete(result.event_id,chosen.candidate_number)
  // 본인이 평가를 작성해 제출한 시점의 예시
  await api.feedback({event_id:result.event_id,satisfaction:1,reason:'TOO_DARK',segment_seq:2})
}
```

실제 선택한 경로의 구간 번호만 보낸다. 자동 재전송하지 않는다. 전체 오류는 error-codes.md 참고. 이력은 history(), 기록 삭제는 본인 확인 후 erase()다. B에게 관리자 키는 필요하지 않다.
