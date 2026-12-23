"""광양읍 참고 경계와 시청 CCTV 명부 집계. 개인 위치와 무관한 공개 자료 전용."""
import json
import re
from pathlib import Path
from urllib.parse import quote, urljoin
from urllib.request import urlopen

import pandas as pd
from shapely.geometry import shape, Point

RAW = Path('data/raw')
OUT = Path('data/processed/real')
REGION = '전남광주통합특별시 광양시 광양읍'
BOUNDARY = 'https://raw.githubusercontent.com/vuski/admdongkor/master/ver20261001/HangJeongDong_ver20261001.geojson'
CITY = 'https://gwangyang.go.kr/menu.es?mid=a11203040000'


def download():
    RAW.mkdir(parents=True, exist_ok=True)
    with urlopen(BOUNDARY, timeout=60) as remote:
        (RAW/'emd.geojson').write_bytes(remote.read())
    with urlopen(CITY, timeout=30) as page:
        link = re.search(r'href="(/kor/files/영상정보처리기기 설치대수.xlsx)"',page.read().decode())
    if not link:
        raise ValueError('시청의 첨부 파일 버전을 확인하세요.')
    with urlopen(urljoin(CITY,quote(link[1])), timeout=30) as remote:
        (RAW/'city.xlsx').write_bytes(remote.read())


def select_boundary(data):
    if data.get('crs',{}).get('properties',{}).get('name') != 'urn:ogc:def:crs:OGC:1.3:CRS84':
        raise ValueError('경계 좌표계 확인 필요')
    feature, = [f for f in data['features'] if f['properties']['adm_nm']==REGION]
    geometry = shape(feature['geometry'])
    if geometry.geom_type not in ('MultiPolygon','Polygon') or geometry.is_empty or not geometry.is_valid:
        raise ValueError('유효한 읍면 경계가 필요합니다.')
    # 시청 보안등 API의 구산리 공개 예시로 축 순서만 교차 점검한다.
    if not geometry.covers(Point(127.582741,34.990359)):
        raise ValueError('참고 지점이 경계 밖입니다.')
    return dict(type='FeatureCollection',features=[feature],
                attribution='통계청 SGIS (공공누리 제1유형), vuski/admdongkor ver20261001 (CC BY 4.0), 광양읍만 추출',
                source='https://github.com/vuski/admdongkor',license='https://creativecommons.org/licenses/by/4.0/')


def summarize(df):
    records = df[df['구분']!='계']
    # '광양읍덕례리'처럼 띄어쓰기가 생략된 표기도 센다.
    local = records[records['주소'].str.contains(r'(?:^|\s)광양읍(?:\s|[가-힣]+리\s|$)',na=False)]
    security = local[local['목적'].str.strip()=='방범']
    counts = pd.to_numeric(security['운영\n대수'],errors='raise')
    if counts.isna().any() or (counts<0).any() or (counts%1!=0).any():
        raise ValueError('운영 대수 검토 필요')
    return dict(city_rows=len(records),local_rows=len(local),security_rows=len(security),
                cameras=int(counts.sum()),address_strings=int(security['주소'].nunique()),
                source=CITY,source_date=None,spatially_usable=False)


if __name__=='__main__':
    import sys
    if '--fetch' in sys.argv:
        download()
    OUT.mkdir(parents=True,exist_ok=True)
    boundary = select_boundary(json.loads((RAW/'emd.geojson').read_text()))
    result = summarize(pd.read_excel(RAW/'city.xlsx',sheet_name='설치현황'))
    for name, value in [('gwangyang-eup.geojson',boundary),('cctv-summary.json',result)]:
        (OUT/name).write_text(json.dumps(value,ensure_ascii=False,allow_nan=False),encoding='utf-8')
    print(boundary['features'][0]['properties']['adm_nm'],result)
