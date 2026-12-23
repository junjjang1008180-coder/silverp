import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.preferences import EXAMPLES, Survey, calculate
from app.services.preference_config import DEFAULT, MIN_WEIGHT

PATH='/api/v1/preferences'


@pytest.mark.parametrize('key',['light','sidewalk','traffic'])
def test_survey(key):
    result=calculate(Survey(**EXAMPLES[key]['value']))
    w=result['weights']
    assert max(w,key=w.get)==key
    assert sum(w.values())==pytest.approx(1) and min(w.values())>=MIN_WEIGHT
    assert not result['model_used'] and result['origin']=='survey'


def test_defaults_and_pair_mean():
    assert calculate(Survey())['weights']==DEFAULT
    assert calculate(Survey(avoid_dark=5,prefer_light=1))['weights']==calculate(Survey(avoid_dark=3,prefer_light=3))['weights']
    assert calculate(Survey(avoid_crossing=5))['weights']['traffic']>DEFAULT['traffic']
    assert calculate(Survey(max_detour_minutes=0))['max_detour_minutes']==0


@pytest.mark.parametrize('bad',[{'avoid_dark':0},{'prefer_light':6},{'avoid_mixed':True},
    {'avoid_damage':2.1},{'max_detour_minutes':4},{'user_id':'other'}])
def test_reject_input(bad):
    with TestClient(app) as client:
        assert client.post(PATH+'/preview',json=bad).status_code==422


def test_preview_and_private_routes():
    with TestClient(app) as client:
        assert client.post(PATH+'/preview',json={}).json()['weights']==DEFAULT
        assert client.get(PATH+'/me').status_code==401
        assert client.put(PATH+'/me',json={}).status_code==401
        assert client.post(PATH,json={}).status_code==401
