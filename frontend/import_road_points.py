"""Build the public road overlay from a local snapshot (see docs/NATIONAL.md).

uv run --no-project --with osmium --with shapely --with pyproj --with pyshp python frontend/import_road_points.py SNAPSHOT
"""
import csv
import io
import json
import math
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import osmium
import shapefile
import shapely
from pyproj import CRS, Transformer
from shapely.geometry import shape

PUBLIC = Path(__file__).parent / 'public'
PEDESTRIAN = '보행 신호'
JEONNAM = '전남광주통합특별시'
GWANGJU = {JEONNAM + district for district in ('동구', '서구', '남구', '북구', '광산구')}


class Districts:
    """Reject coordinates outside their declared municipality, not just outside a KR box."""
    def __init__(self, path):
        data = json.loads(path.read_text(encoding='utf-8-sig'))
        assert 'CRS84' in data['crs']['properties']['name']
        features = data['features']
        self.names = [(f['properties']['sidonm'] + f['properties']['sggnm']).replace(' ', '') for f in features]
        self.shapes = np.array([shape(f['geometry']) for f in features])
        shapely.prepare(self.shapes)
        self.tree = shapely.STRtree(self.shapes)

    def check(self, points):
        if not points:
            return {}
        keys = list(points)
        seq = shapely.points(np.array(keys) / 1_000_000)
        i, j = self.tree.query(seq)
        ok = shapely.intersects(self.shapes[j], seq[i])
        return {keys[a]: self.names[b] for a, b in zip(i[ok], j[ok])}


def coordinate(x, y):
    try:
        x, y = float(x), float(y)
        if 124 < x < 132 and 33 < y < 38.7:
            return round(x * 1e6), round(y * 1e6)
    except (TypeError, ValueError):
        pass
    return None


def original_cctv():
    group = json.loads((PUBLIC / 'public-points.json').read_text(encoding='utf8'))['cctv']
    for key, triples in group['cells'].items():
        x, y = divmod(int(key), 10000)
        assert len(triples) % 3 == 0
        for k in range(0, len(triples), 3):
            yield x * 10000 + triples[k], y * 10000 + triples[k + 1]


class PriorSites:
    """3 m guard against a second source marking the same site with a rounded pin."""
    def __init__(self):
        self.tiles = defaultdict(list)

    def add(self, keys):
        for x, y in keys:
            self.tiles[(x // 40, y // 40)].append((x, y))

    def nearby(self, x, y):
        dx = .111195 * math.cos(math.radians(y / 1e6))
        for i in range(x // 40 - 1, x // 40 + 2):
            for j in range(y // 40 - 1, y // 40 + 2):
                for a, b in self.tiles.get((i, j), ()):
                    if math.hypot((x - a) * dx, (y - b) * .111195) <= 3:
                        return True
        return False


class Layer:
    def __init__(self, districts, original=()):
        self.districts = districts
        self.prior = PriorSites()
        self.prior.add(original)
        self.points = defaultdict(set)

    def ingest(self, source, rows):
        batch, stats = defaultdict(set), Counter()
        for x, y, area, label in rows:
            stats['입력'] += 1
            key = coordinate(x, y)
            if key is None:
                stats['좌표제외'] += 1
            else:
                batch[key].add((area.replace(' ', ''), label))
        locations = self.districts.check(batch)
        new = []
        for key, entries in batch.items():
            district = locations.get(key)
            labels = {label for area, label in entries if district and (
                district in GWANGJU if area == '광주광역시' else district.startswith(area)
            )}
            if not labels:
                stats['지역불일치'] += 1
                continue
            if key not in self.points:
                if self.prior.nearby(*key):
                    stats['기존인접'] += 1
                    continue
                new.append(key)
            self.points[key].update(labels | {source})
        # Keep distinct pins within the same source (e.g. opposite sides of a crossing).
        self.prior.add(new)
        print(source, dict(stats), '고유', len(batch), '신규', len(new), flush=True)
        return len(new)

    def export(self):
        labels, cells = {}, defaultdict(list)
        for (x, y), tags in sorted(self.points.items()):
            title = ' · '.join(sorted(tags - {''}))
            i = labels.setdefault(title, len(labels))
            cells[(x // 10000) * 10000 + y // 10000].extend((x % 10000, y % 10000, i))
        assert self.points and all(labels)
        return dict(labels=list(labels), cells=cells, count=len(self.points))


def csv_rows(path):
    raw = path.read_bytes()
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('cp949')
    rows = csv.DictReader(io.StringIO(text))
    rows.fieldnames = [k.strip() for k in rows.fieldnames]
    yield from rows


def standard(rows, crossings):
    for row in rows:
        if crossings and row.get('TFCLGHT_YN') != 'Y':
            continue
        city = row['CTPRVN_NM'].replace('전라남도', JEONNAM)
        if city != '세종특별자치시':
            city += row['SIGNGU_NM']
        # No inferred meanings for numeric TFCLGHT_SE codes.
        yield row['LONGITUDE'], row['LATITUDE'], city, PEDESTRIAN if crossings else ''


def seoul_signals(folder):
    # Check control points against the Seoul open dataset that declares EPSG:5186.
    poles = {r['부착대관리번호']: (r['X좌표'], r['Y좌표']) for r in csv_rows(folder / 'seoul-posts.csv')}
    project = Transformer.from_crs(5186, 4326, always_xy=True)
    matched = total = 0
    for r in csv_rows(folder / '15113147.csv'):
        x, y = float(r['X좌표']), float(r['Y좌표'])
        if r['관리번호'] in poles:
            a, b = map(float, poles[r['관리번호']])
            total += 1
            matched += math.hypot(x-a, y-b) <= 5
        yield *project.transform(x, y), '서울특별시' + r['시군구명'], signal_type(r['신호등종류'])
    assert total > 10000 and matched / total > .8, '서울 좌표계 재검토 필요'
    print('서울 기준 자료 5m 이내', matched, '/', total)


def signal_type(value):
    if value == '보행등':
        return PEDESTRIAN
    if '경보' in value:
        return '경보등'
    return '차량 신호' if value == '차량등' else ''


def local_signals(folder, pk):
    for row in csv_rows(folder / f'{pk}.csv'):
        if pk == 3072152:
            if row['신호등존재유무'].strip() != '유':
                continue
            city = '부산광역시' + row['행정구역(구)']
            label = PEDESTRIAN
        elif pk == 15040277:
            city = '충청북도청주시' + row['구명']
            label = signal_type(row['구분'])
        else:
            city = '대전광역시' + row['주소'].split()[0]
            label = signal_type(row['신호등 종류'])
        yield row['경도'], row['위도'], city, label


def busan_signals(path):
    with zipfile.ZipFile(path) as archive:
        def read(ext):
            return archive.read(next(n for n in archive.namelist() if n.endswith('.' + ext)))
        # The file declares WGS 84 in longitude, latitude axis order.
        assert CRS.from_wkt(read('prj').decode()).equals(CRS.from_epsg(4326), ignore_axis_order=True)
        with shapefile.Reader(shp=io.BytesIO(read('shp')), dbf=io.BytesIO(read('dbf')), encoding='cp949') as data:
            for item in data.iterShapeRecords():
                assert item.shape.shapeType == shapefile.POINT
                yield *item.shape.points[0], '부산광역시' + item.record['sigungu'], ''


def local_cameras(folder, pk, area):
    for row in csv_rows(folder / f'{pk}.csv'):
        if pk == 15157933:  # Source X is latitude, Y longitude. Both are explicitly WGS.
            x, y = row['Y좌표(WSG)'], row['X좌표(WSG)']
        else:
            x, y = row['경도'], row['위도']
        purpose = row.get('설치목적구분') or row.get('장비종류') or row.get('용도') or ''
        yield x, y, area + row.get('구군', ''), purpose.strip()


def osm_rows(path):
    signals, cameras = [], []
    tags = osmium.filter.TagFilter(('highway', 'traffic_signals'), ('crossing', 'traffic_signals'),
                                   ('crossing:signals', 'yes'), ('man_made', 'surveillance'))
    for n in osmium.FileProcessor(str(path), osmium.osm.NODE).with_filter(tags):
        t = n.tags
        if t.get('access') in ('no', 'private') or t.get('indoor') == 'yes':
            continue
        x, y = n.location.lon, n.location.lat
        if t.get('man_made') == 'surveillance':
            if (t.get('surveillance:type') == 'camera' and t.get('surveillance') == 'public'
                    and t.get('surveillance:zone') not in ('building', 'indoor', 'private')):
                cameras.append((x, y, '', '공공장소'))
            continue
        crossing = t.get('crossing')
        if t.get('traffic_signals') == 'no' or crossing == 'uncontrolled':
            continue
        pedestrian = (t.get('crossing:signals') == 'yes' or crossing == 'traffic_signals')
        if pedestrian and (t.get('crossing:signals') == 'no' or crossing == 'no'):
            continue
        if t.get('highway') in ('crossing', 'traffic_signals'):
            signals.append((x, y, '', PEDESTRIAN if pedestrian else ''))
    return signals, cameras


def build(folder):
    districts = Districts(folder / 'boundary.geojson')
    base = list(original_cctv())
    assert len(set(base)) == len(base) and all(124e6 < x < 132e6 and 33e6 < y < 38.7e6 for x, y in base)
    print('기존 CCTV', len(base), '행정경계 내부', len(districts.check(base)))
    cctv = Layer(districts, base)
    signals, traffic = Layer(districts), Layer(districts)
    sources = []

    def register(pk, name, date, kind, count, form='fileData'):
        sources.append(dict(name=name, date=date, kind=kind, added=count,
                            url=f'https://www.data.go.kr/data/{pk}/{form}.do'))

    for pk, name, date, rows in [
        (15113147, '서울특별시 신호등(T-GIS) · 공공누리 제1유형', '2026-11-10', seoul_signals(folder)),
        (15040277, '청주시 신호등', '2026-09-26', local_signals(folder, 15040277)),
        (3072152, '부산광역시 신호등 설치 횡단보도', '2025-04-23', local_signals(folder, 3072152)),
        (15084253, '부산광역시 신호등', '2024-06-05', busan_signals(folder / '15084253.zip')),
        (15077621, '대전광역시 신호등', '2021-03-03', local_signals(folder, 15077621)),
    ]:
        register(pk, name, date, 'signal', signals.ingest(name.split()[0], rows))

    for pk, name, layer, kind, size in [
        (15028201, '전국횡단보도표준데이터', signals, 'signal', 50000),
        (15028198, '전국신호등표준데이터', signals, 'signal', 50000),
        (15028200, '전국무인교통단속카메라표준데이터', traffic, 'traffic', 44933),
    ]:
        rows = json.loads((folder / f'{pk}.json').read_text(encoding='utf8'))
        assert len(rows) == size, '포털 내려받기 건수 확인 필요'
        dates = [row['REFERENCE_DATE'] for row in rows]
        added = layer.ingest(name.removesuffix('표준데이터'), standard(rows, pk == 15028201))
        register(pk, name, f'{min(dates)} ~ {max(dates)}', kind, added, 'standard')

    for pk, area, date in [
        (15120165, '경상남도 거제시', '2026-11-02'), (15143299, '경상남도 진주시', '2026-09-16'),
        (3037683, '세종특별자치시', '2026-09-05'), (15084631, '광주광역시', '2026-06-30'),
        (15157933, '서울특별시 영등포구', '2026-04-03'), (15143459, '서울특별시 은평구', '2026-01-01'),
        (15082060, '부산광역시', '2025-12-29'), (15092265, '부산광역시 부산진구', '2025-11-10'),
        (15111802, '경상남도 남해군', '2023-01-10'), (15099745, '경상북도 김천시', '2022-04-07'),
    ]:
        added = cctv.ingest(area, local_cameras(folder, pk, area))
        register(pk, area + ' CCTV', date, 'cctv', added)

    osm = folder / 'south-korea.osm.pbf'
    date = osmium.io.Reader(str(osm)).header().get('osmosis_replication_timestamp')[:10]
    lights, cameras = osm_rows(osm)
    for layer, kind, rows in [(signals, 'signal', lights), (cctv, 'cctv', cameras)]:
        sources.append(dict(name='© OpenStreetMap 기여자 · Geofabrik', date=date, kind=kind,
                            added=layer.ingest('OpenStreetMap', rows), url='https://download.geofabrik.de/asia/south-korea.html'))
    output = dict(sources=sources, license='© OpenStreetMap contributors, ODbL 1.0; data.go.kr (서울시 T-GIS 공공누리 제1유형)',
                  cctv=cctv.export(), signal=signals.export(), traffic=traffic.export())
    for key, layer in [('signal', signals), ('cctv', cctv), ('traffic', traffic)]:
        assert len(layer.points) == sum(s['added'] for s in sources if s['kind'] == key)
        print(key, len(layer.points), '보행 신호', sum(PEDESTRIAN in s for s in layer.points.values()),
              '생활방범', sum('생활방범' in s for s in layer.points.values()))
    (PUBLIC / 'road-points.json').write_text(json.dumps(output, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
