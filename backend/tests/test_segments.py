from math import nan
import pytest
from shapely.geometry import LineString
from app.spatial.segments import EARTH, split_route, SearchRadii


def line(points):
    return {'type':'LineString', 'coordinates':points}


def walk(steps):
    points = [(127,37)]
    for bearing,distance in steps:
        points.append(points[-1] if distance==0 else EARTH.fwd(*points[-1],bearing,distance)[:2])
    return points


@pytest.mark.parametrize('steps,expected',[
    ([(0,23)],[23]), ([(90,50)],[50]), ([(0,100)],[50,50]),
    ([(90,130)],[50,50,30]), ([(0,20),(90,40),(0,70)],[50,50,30]),
    ([(0,20),(0,0),(90,30),(0,50)],[50,50]),
])
def test_distance(steps,expected):
    points=walk(steps)
    parts=split_route(line(points),'demo')
    assert [p['length_m'] for p in parts]==pytest.approx(expected,abs=1e-6)
    before=EARTH.geometry_length(LineString(points))
    error=abs(before-sum(p['length_m'] for p in parts))
    print(steps,'error_m',error)
    assert error<1e-6
    paths=[p['geometry']['coordinates'] for p in parts]
    assert all(a[-1]==b[0] for a,b in zip(paths,paths[1:]))
    assert all(list(p) in sum(paths,[]) for p in points)
    if steps[0]==(0,20):
        mid=EARTH.fwd(*points[1],90,5)[:2]
        assert EARTH.inv(*mid,*parts[0]['center'])[2]<1e-5


@pytest.mark.parametrize('coords',[[],[[127,37]],[[127,37],[127,37]],[[37,127],[38,128]],
    [[127,37],[nan,38]],[[127,37],[128,None]],[[127,37],[127,37,0]],[[127,37],[181,37]]])
def test_bad_input(coords):
    with pytest.raises(ValueError):
        split_route(line(coords),'invalid')


def test_invalid_radius():
    with pytest.raises(ValueError):
        SearchRadii(light=-1)
