from datetime import datetime,timezone
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.api.recommend import demo
from app.services.recommend import rank,major_hazard
from app.services.preferences import Survey,calculate

PATH='/api/v1/recommend'
NOW=datetime.now(timezone.utc)


def item(name,minutes,**changes):
    return dict(dict(route_id=name,duration_minutes=minutes,blocked=False,major_hazard=False,
                     analyzed_m=100,distance_m=100,risk_score=20,high_risk_m=0,
                     segments=[dict(length_m=100,risk_score=20,factors=dict(light=20,sidewalk=20,accident=20,report=20))]),**changes)


def test_exclusion_before_detour():
    routes=[item('one',1,blocked=True),item('two',5,major_hazard=True),item('three',6)]
    out=rank(routes,calculate(Survey(max_detour_minutes=0)),NOW)
    assert set(out['recommendations'].values())=={'three'} and routes[2]['extra_minutes']==0
    assert not out['model_used']
    out=rank([item('a',1),item('b',5)],calculate(Survey()),NOW)
    assert out['routes'][1]['excluded_reason']=='우회 시간 초과'


def test_insufficient_and_blocked():
    for routes in ([],[item('a',1,risk_score=None),item('b',2,analyzed_m=60)],
                   [item('a',1,blocked=True),item('b',2,major_hazard=True)]):
        result=rank(routes,calculate(Survey()),NOW)
        assert set(result['recommendations'].values())=={None} and result['reason']
    event=dict(approved=True,resolved=False,category='report',severity=90)
    assert major_hazard([{'events':[event]}])
    assert not major_hazard([{'events':[dict(event,resolved=True),dict(event,approved=False)]}])


@pytest.mark.parametrize('mode',['id','point','distance','one','time','detour'])
def test_invalid_candidates(mode):
    payload=demo('light');r=payload['routes'][1]
    if mode=='id':r['route_id']='east'
    if mode=='point':
        for p in r['geometry']['coordinates']:p[0]+=.01
    if mode=='distance':r['distance_m']=800
    if mode=='one':payload['routes'].pop()
    if mode=='time':r['duration_minutes']=0
    if mode=='detour':payload['max_detour_minutes']=7
    with TestClient(app) as client:
        assert client.post(PATH,json=payload).status_code==422
