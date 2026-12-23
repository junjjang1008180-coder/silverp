from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.api.analysis import DEMO
from app.config import Settings
from app.main import create_app
from app.services.risk import color, evaluate, factors, weighted
from app.spatial.segments import SearchRadii

NIGHT=datetime.fromisoformat(DEMO['at'])
R=SearchRadii()


def part(**kwargs):
    return dict({'length_m':50,'streetlight_count':3,'nearest_light_distance_m':0,
                 'data_coverage':dict.fromkeys(['accident','light','sidewalk','report'],True),
                 'sidewalk_status':'separated','blocked':False,'events':[]},**kwargs)


@pytest.mark.parametrize('score,expected',[(0,'GREEN'),(29.99,'GREEN'),(30,'YELLOW'),(59.99,'YELLOW'),(60,'RED'),(100,'RED'),(None,'GRAY')])
def test_threshold(score,expected):
    value,coverage=weighted(dict.fromkeys(['light','sidewalk','accident','report'],score))
    assert value==score and color(value)==expected
    assert coverage==(0 if score is None else 1)


def test_missing():
    assert weighted({'light':100,'accident':0})==(None,.55)
    assert weighted({'light':100,'sidewalk':0})==(53.85,.65)
    assert weighted({'light':None,'sidewalk':0,'report':0,'accident':0})==(0,.65)
    blank=part(length_m=7,data_coverage=dict.fromkeys(['light','sidewalk','accident','report'],False),blocked=True)
    result=evaluate([part(),part(length_m=25,streetlight_count=0,nearest_light_distance_m=None,sidewalk_status='absent'),blank],NIGHT,R)
    assert (result['risk_score'],result['unanalyzed_m'],result['high_risk_m'],result['low_light_m'])==(21.67,7,25,25)
    assert result['blocked'] and result['segments'][-1]['color']=='GRAY'
    assert evaluate([blank],NIGHT,R)['risk_score'] is None


def test_time_and_reports():
    event=dict(category='report',approved=True,resolved=False,severity=80,source_date='2026-12-16')
    assert factors(part(events=[event]),NIGHT,R)['report']==40
    assert factors(part(events=[dict(event,resolved=True),dict(event,approved=False)]),NIGHT,R)['report']==0
    assert factors(part(events=[dict(event,category='accident',distance_m=25,source_date='2026-12-23')]),NIGHT,R)['accident']==50
    dark=part(streetlight_count=0,nearest_light_distance_m=None)
    assert factors(dark,NIGHT,R)['light']==100
    assert factors(dark,NIGHT.replace(hour=12),R)['light']==25


def test_request_no_data_service():
    config=Settings(_env_file=None,supabase_service_role_key=None)
    with TestClient(create_app(config)) as client:
        path='/api/v1/analyze-route'
        assert client.post(path,json=DEMO).status_code==503
        assert client.post(path,json=dict(DEMO,geometry={'type':'LineString','coordinates':[[37,127],[36,128]]})).status_code==422
