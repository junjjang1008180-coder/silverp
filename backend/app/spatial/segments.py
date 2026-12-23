from dataclasses import dataclass, asdict
from math import isfinite
from typing import Any

from pyproj import Geod
from shapely.geometry import LineString

EARTH = Geod(ellps='WGS84')
STEP_M = 50.0
EPS_M = 1e-6


@dataclass(frozen=True)
class SearchRadii:
    light: float = 30
    accident: float = 50
    report: float = 20

    def __post_init__(self):
        if any(not isfinite(v) or not 0 < v <= 500 for v in asdict(self).values()):
            raise ValueError('검색 반경은 0m 초과 500m 이하여야 합니다.')


def split_route(geometry: dict, route_id: str) -> list[dict]:
    if not isinstance(geometry, dict) or geometry.get('type') != 'LineString':
        raise ValueError('LineString이 필요합니다.')
    coords = geometry.get('coordinates')
    if not isinstance(coords, list) or not isinstance(route_id, str) or not route_id.strip():
        raise ValueError('경로 ID와 좌표 배열을 확인하세요.')
    points = []
    for p in coords:
        if (not isinstance(p, (list,tuple)) or len(p)!=2 or
                any(type(v) not in (float,int) for v in p) or
                not (-180<=p[0]<=180 and -90<=p[1]<=90)):
            raise ValueError('경도와 위도 순서 및 범위를 확인하세요.')
        if not points or tuple(p)!=points[-1]:
            points.append(tuple(p))
    if len(points)<2:
        raise ValueError('서로 다른 지점이 필요합니다.')

    # 각 원본 변의 측지선 위에서 절단점을 보간한다. 원본 꼭짓점은 그대로 둔다.
    result = []
    line = [points[0]]
    used = 0.0
    for a,b in zip(points, points[1:]):
        azimuth,_,distance = EARTH.inv(*a,*b)
        if distance<=EPS_M:
            continue
        if len(result)*STEP_M + used + distance > 100_000:
            raise ValueError('보행 경로는 100km 이하만 분석합니다.')
        offset = 0.0
        while used + distance - offset >= STEP_M - EPS_M:
            offset += STEP_M - used
            if abs(distance-offset)<=EPS_M:
                end = b
                offset = distance
            else:
                end = EARTH.fwd(*a,azimuth,offset)[:2]
            line.append(end)
            result.append(line)
            line = [end]
            used = 0.0
        if distance > offset:
            line.append(b)
            used += distance-offset
    if used>EPS_M:
        result.append(line)
    if not result:
        raise ValueError('길이가 0인 경로입니다.')
    return [_describe(line, f'{route_id}:{n}') for n,line in enumerate(result,1)]


def _describe(line, segment_id):
    length = EARTH.geometry_length(LineString(line))
    target = length/2
    for a,b in zip(line,line[1:]):
        angle,_,d = EARTH.inv(*a,*b)
        if target<=d+EPS_M:
            center = EARTH.fwd(*a,angle,target)[:2]
            break
        target -= d
    return dict(segment_id=segment_id, length_m=length, center=list(center),
                geometry={'type':'LineString','coordinates':[list(p) for p in line]})


async def analyze_segments(connection: Any, geometry: dict, route_id: str, *,
                           sample: bool=False, radii: SearchRadii=SearchRadii()):
    """서버 전용 psycopg 비동기 연결로 한 번에 분석한다. 요청 좌표를 저장하지 않는다."""
    from psycopg.types.json import Jsonb
    segments = split_route(geometry, route_id)
    cursor = await connection.execute(
        'select ongil_roads.analyze_segments(%s,%s,%s)',
        (Jsonb(segments), sample, Jsonb(asdict(radii))))
    return (await cursor.fetchone())[0]
