# STEP 03 · 광양읍 공공자료 조사

선정 지역: [광양시 읍면동 안내](https://gwangyang.go.kr/menu.es?mid=a11306040600)의 전남광주통합특별시 광양시 광양읍. 구주소의 전라남도 표기도 검색 대상이다. 통계청 SGIS 원본을 보정한 참고 경계를 확보했다.

## 추가 조사 결과
- 2026-12-24 보충: [Geofabrik 한국](https://download.geofabrik.de/asia/south-korea.html) OSM 스냅샷 2026-12-23 21:21:27 UTC. [© OpenStreetMap 기여자, ODbL 1.0](https://www.openstreetmap.org/copyright). frontend/extract_context.py 상단 명령으로 위 참고 경계와 walk.json에서 context.json 생성. 가공 자료도 ODbL로 다운로드 제공. 시설은 경계 내 점 객체만, 사유·접근금지 제외. 편의점 19, 경찰 1, 소방 1, 운영 시간 전부 미기재. 건물 면·관계 객체 누락 가능. 선택 경로 선까지 최단 직선거리 100m 이내만 표시하며 도보 접근성과 무관하다. 감시시설 노드 59개는 방범용 확인 불가로 제외.
- 양 끝 좌표가 경계 안이며 그래프와 소수점 7자리까지 양방향 일치하는 선분만 사용. 그래프 고유 선분 14,177개 중 footway=sidewalk 386개, crossing 40개, lit=no 9개. 태그별 길이만 합산하며 공백은 미관측. 그래프 노드와 접하는 도로 1,697개 중 width 태그 미발견. 차로 수로 환산하지 않는다.
- [Open-Meteo 비상업용 조건](https://open-meteo.com/en/terms), CC BY 4.0. 사용자 좌표 대신 고정 지역의 모델 예보를 조회하며 한국 날짜·시각 검증 후 표시한다. 15분마다 갱신. 상업 전환 시 이용 조건 재검토. 실측 아님. 위험 지수와 야간 판정은 기존 기준 유지. 유동인구·범죄·빈집은 사용 가능한 구간별 자료 미확보.
- 경계 출처: 통계청 [SGIS](https://sgis.kostat.go.kr) 공공누리 제1유형 및 [vuski/admdongkor ver20261001](https://github.com/vuski/admdongkor/tree/master/ver20261001) [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 공개 GeoJSON에서 광양읍 1개만 추출했다. CRS84 경도·위도 순서, MultiPolygon 유효성, 구산리 공개 예시 지점 포함을 확인했다. 법적 경계나 원본 정밀도를 보증하지 않는다. 이 경계의 좌표계는 별도 가로등 자료의 좌표계 근거가 아니다.
- [광양시 CCTV 운영](https://gwangyang.go.kr/menu.es?mid=a11203040000) 무인증 공개 XLSX. 합계 제외 942행, 주소에 광양읍이 명시된 324행, 그중 목적이 정확히 방범인 138행·138대, 서로 다른 주소 문자열 107개. 주소는 설치 지점 수와 다를 수 있다. 게시 페이지 최종 수정 2024-10-29, 명부 기준일·재배포 조건 미확인. 좌표가 없어 집계만 남기며 원본은 배포하지 않는다.
- [광양시 보안등 API](https://www.data.go.kr/data/15076278/openapi.do): 무료·이용허락 제한 없음, 인증키와 위치명 필요, XML, 위경도 기준계 미확인. 2020-09-28 구산리 예시는 경계 확인에만 사용했다. 보안등과 가로등은 다른 자료다.
- [전국 교통사고 다발지역 CSV](https://www.data.go.kr/data/15029185/fileData.do): 무료·이용허락 제한 없음, 좌표계·행 기준일 미확인, 공개 파일 전송이 완료되지 않았다. 일반 사고 범주를 보행자 사고로 대체하지 않는다.
- [국토교통부 보차혼용통로 현황](https://www.data.go.kr/data/15147469/fileData.do): 2025-06-25 전국 도시계획 SHP. 공공누리 제4유형(출처표시·상업적 이용금지·변경금지), 인증·좌표계 미확인. 실제 보도 상태로 볼 수 없어 변환·반영하지 않았다.

## 공식 출처와 확보 범위

|기관·자료|범위·형식·기준일|좌표·이용·인증|확인 결과|
|---|---|---|---|
|[광양시 가로등 현황](https://www.data.go.kr/data/15124964/fileData.do)|시 전체, CP949 CSV, 2026-02-11|위도·경도, 원 좌표계 미명시. 이용허락 제한 없음, 무인증 다운로드|13,171행 수신. 주소·읍면동 열 없음. 점등·조도나 안전을 보장하지 않음|
|[행정안전부 전국 CCTV](https://www.data.go.kr/data/15013094/standard.do)|전국 CSV, 등록본 2026-04-22, 실제 행별 기준일 미확인|WGS84, 이용허락 제한 없음, [기관 파일](https://file.localdata.go.kr/file/cctv_info/info) 인증 여부 미확인|다운로드 403. 광양읍과 방범 설치목적 필터 필요. 설치만으로 안전 판정 불가|
|[한국도로교통공단 보행자 사고 다발지역](https://www.data.go.kr/data/15105289/openapi.do)|전국 JSON/XML 연계, 자료 기준일 미확인, 페이지 수정 2025-08-01|좌표계 미확인, 무료·이용허락 제한 없음, 개발 자동승인·운영 심의, 키 요건 미확인|최근 3년 중 사망·중상 보행 사고를 대상으로 한 집계. 개별 사고 전수가 아니며 원본 미확보|
|[지자체 전국보행자전용도로](https://www.data.go.kr/data/15025443/standard.do)|전국 JSON 2,337행, 행별 기준일, 페이지 수정 2026-09-18|시종점 위·경도, 좌표계 미확인. 무인증 조회, 포털 정책 외 세부 조건 미확인|광양시 표기 0행. 전용도로와 일반 인도는 다름. 일반도로의 인도와 보차혼용 여부는 미확인|
|[지자체 전국보안등](https://www.data.go.kr/data/15017320/standard.do)|전국 JSON 첫 10,000행만 검토, 행별 기준일|위·경도, 좌표계 미확인. 무인증 조회, 포털 정책 외 세부 조건 미확인|검토분 광양시 표기 0행. 전국 전체 결과가 아님|

## 실제 집계와 추가 자료
가로등 원본 13,171행 중 좌표 결측 1행, 중복 관리번호 20개에 해당하는 40행(둘 다 보류), 나머지 13,130행은 좌표계 미확인으로 분리. 승인 0행. 범위 밖 여부는 미측정이며 0건이 아니다. 광양시의 좌표계 확인 자료, 방범 CCTV 좌표, 보행자 사고 다발지역 원본, 인도 및 보차혼용 구간 선·면 자료와 기준일·좌표계가 필요하다. 확인 전에는 해당 항목을 미관측으로 유지한다.

광양시 문의 문안: “공공데이터포털 15124964 가로등 현황(2026-02-11)의 위도·경도 열은 WGS84(EPSG:4326)인가요? 다른 기준이라면 원본 좌표계 명칭과 EPSG 코드를 알려 주세요. 관리번호가 중복된 경우 각 시설을 구분할 수 있는 기준도 부탁드립니다.”

## 재현
backend 폴더에서 가상환경 활성화 후 실행한다. 내려받기는 포털의 현재 버전을 사용하므로 원본이 바뀌면 집계도 다시 확인한다.

```sh
python -m pip install -r requirements-data.txt
python -m scripts.fetch_gwangyang
python -m scripts.region_evidence --fetch
python -m scripts.gwangyang
python -m pytest -q
```

원본은 data/raw, 결과는 data/processed 아래 real과 sample로 나눈다. 입력 자료별로 features.geojson, quarantine.json(원본 레코드 순번·사유), report.json을 교체한다. 동일 출처·원본 키·샘플 여부에서 같은 ID가 생성된다. 실자료는 아직 Supabase에 적재하지 않았다. 이후 검수본만 source, source_key, is_sample을 기준으로 갱신한다.

표준 필드: id, category, latitude, longitude, source, source_key, source_date, severity, data_quality, is_sample, approved. 선·면은 점으로 축약하지 않고 WGS84 geometry를 유지하며 대표 위·경도는 비워 둔다. 확인된 원 좌표계와 WGS84 경계 도형을 prepare에 전달한다. 가상 시험은 파일별 변환, 투영좌표 변환, 누락·중복·범위 외 분리, 점·선·면 유지 및 재실행 일치를 확인한다. 실제 광양읍 자료 품질 검증과는 별개다.
