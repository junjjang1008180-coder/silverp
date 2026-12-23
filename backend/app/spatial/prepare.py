"""공공 시설 자료 전용. 실제 사용자 경로를 입력하지 않는다."""
import io
import json
from collections import Counter
from datetime import date
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

import pandas as pd
from pyproj import Transformer
from pyproj.exceptions import ProjError
from shapely.geometry import Point, box, mapping, shape
from shapely import transform
from shapely.errors import ShapelyError


def rows(path: Path):
    ext = path.suffix.lower()
    if ext == '.xlsx':
        return pd.read_excel(path, dtype=str, keep_default_na=False).to_dict('records')
    raw = path.read_bytes()
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('cp949')
    if ext == '.csv':
        return pd.read_csv(io.StringIO(text), dtype=str, keep_default_na=False).to_dict('records')
    if ext not in ('.geojson', '.json'):
        raise ValueError('지원하지 않는 파일 형식')
    obj = json.loads(text)
    if isinstance(obj, list):
        return obj
    if obj.get('type') == 'FeatureCollection':
        declared = obj.get('crs')
        if isinstance(declared,dict):
            declared = declared.get('properties',{}).get('name','unknown')
        return [{'crs':declared, **(f.get('properties') or {}), 'geometry': f.get('geometry')} for f in obj['features']]
    return obj['records']


def prepare(path, output, *, source, source_date, category, crs, boundary,
            key='id', x='longitude', y='latitude', sample=False):
    date.fromisoformat(source_date)
    if not source or category not in {'light','cctv','accident','sidewalk','mixed','closure'}:
        raise ValueError('출처와 자료 유형을 확인하세요.')
    data = rows(Path(path))
    def identifier(r):
        return str(r.get(key) if r.get(key) is not None else '').strip()
    counts = Counter(map(identifier, data))
    try:
        convert = Transformer.from_crs(crs, 'EPSG:4326', always_xy=True) if crs else None
    except ProjError:
        convert = None
    accepted, rejected = [], []
    korea = box(124, 32, 132, 40)  # 입력 오류 탐지용. 읍 경계 판정에 쓰지 않는다.
    for i, row in enumerate(data, 1):
        uid = identifier(row)
        def reject(why):
            rejected.append({'record': i, 'reason': why})
        if not uid or ('geometry' not in row and any(not str(row.get(k,'')).strip() or row.get(k) is None for k in (x,y))) or ('geometry' in row and not row['geometry']):
            reject('missing')
            continue
        if counts[uid] > 1:
            reject('duplicate_key')  # 상충하는 관리번호는 첫 행도 보류한다.
            continue
        if not convert or (row.get('crs') and str(row['crs']) != str(crs)):
            reject('unknown_crs')
            continue
        try:
            geom = shape(row['geometry']) if 'geometry' in row else Point(float(row[x]),float(row[y]))
            geom = transform(geom, convert.transform, interleaved=False)
            if geom.is_empty or not geom.is_valid or geom.geom_type == 'GeometryCollection':
                reject('invalid_geometry')
                continue
            if not korea.covers(geom):
                reject('out_of_range')
                continue
            if boundary is None:
                reject('unknown_boundary')
                continue
            if not boundary.intersects(geom):
                reject('outside_region')
                continue
            severity = None if row.get('severity') in (None,'') else int(str(row['severity']))
            quality = None if row.get('data_quality') in (None,'') else float(row['data_quality'])
            if (severity is not None and not 0<=severity<=100) or (quality is not None and not 0<=quality<=1):
                reject('invalid_attributes')
                continue
        except (ValueError, TypeError, KeyError, IndexError, ProjError, ShapelyError, AttributeError):
            reject('invalid_geometry_or_value')
            continue
        point = geom.geom_type == 'Point'
        props = dict(id=str(uuid5(NAMESPACE_URL,json.dumps([source,uid,sample]))),
                     category=category, latitude=geom.y if point else None,
                     longitude=geom.x if point else None, source=source, source_key=uid,
                     source_date=source_date, severity=severity, data_quality=quality,
                     is_sample=sample, approved=False)
        accepted.append(dict(type='Feature',geometry=mapping(geom),properties=props))
    report = dict(input=len(data),accepted=len(accepted),rejected=len(rejected),
                  reasons=dict(Counter(r['reason'] for r in rejected)))
    dest = Path(output)/('sample' if sample else 'real')/str(uuid5(NAMESPACE_URL,source))
    dest.mkdir(parents=True,exist_ok=True)
    for name, obj in [('features.geojson',dict(type='FeatureCollection',features=accepted)),
                      ('quarantine.json',rejected),('report.json',report)]:
        tmp = dest/(name+'.tmp')
        tmp.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False),encoding='utf-8')
        tmp.replace(dest/name)
    return report
