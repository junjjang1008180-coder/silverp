"""backend에서 python -m scripts.gwangyang 실행. 공식 확인 전에는 좌표계·경계를 추정하지 않는다."""
import json
from pathlib import Path
from app.spatial.prepare import prepare, rows
from shapely.geometry import shape

raw = Path('data/raw')
boundary_file = Path('data/processed/real/gwangyang-eup.geojson')
boundary = shape(json.loads(boundary_file.read_text())['features'][0]['geometry']) if boundary_file.exists() else None
lamps = rows(raw/'light.csv')
assert {r['데이터기준일'] for r in lamps} == {'2026-02-11'}, '기준일을 다시 확인하세요.'
print(prepare(raw/'light.csv','data/processed',source='https://www.data.go.kr/data/15124964/fileData.do',
              source_date='2026-02-11',category='light',crs=None,boundary=boundary,
              key='관리번호',x='경도',y='위도'))
for pk in ('15025443','15017320'):
    path = raw/f'{pk}.json'
    if path.exists():
        records = rows(path)
        print(pk, '검토 행',len(records),'광양시 표기',sum('광양시' in json.dumps(r,ensure_ascii=False) for r in records))
