from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Body, Request, Response
from fastapi.responses import JSONResponse
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt, field_validator

from .analysis import Geometry, failure, observations
from .preferences import Token, personal
from .trips import record_data,trip
from ..services.preferences import Survey, calculate, EXAMPLES
from ..services.recommend import rank, major_hazard
from ..services.risk import evaluate
from ..spatial.segments import split_route, EARTH, SearchRadii

router=APIRouter(tags=['개인 맞춤 추천'])


class Route(BaseModel):
    model_config=ConfigDict(extra='forbid')
    route_id:str=Field(pattern=r'^[a-zA-Z0-9_-]{1,64}$')
    geometry:Geometry
    distance_m:StrictFloat=Field(gt=0,le=100000)
    duration_minutes:StrictFloat=Field(gt=0,le=1440)


class RequestBody(BaseModel):
    model_config=ConfigDict(extra='forbid')
    routes:list[Route]=Field(max_length=3)
    is_sample:StrictBool
    at:AwareDatetime|None=None
    survey:Survey|None=None
    save_for_30_days:StrictBool=Field(False,description='로그인 후 저장한 선호도로 요청하며, 후보 수치와 귀가 평가를 30일간 저장하는 데 동의해요.')
    max_detour_minutes:StrictInt|None=None

    @field_validator('max_detour_minutes')
    @classmethod
    def validate_time(cls,v):
        return v if v is None else Survey.check_minutes(v)


def demo(kind):
    routes=[]
    for name,x,minutes in [('east',129.00056,3.3),('west',128.99944,3.8)]:
        routes.append(dict(route_id=name,geometry=dict(type='LineString',coordinates=[
            [129,36],[x,36],[x,36.00135],[129,36.00135]]),distance_m=251,duration_minutes=minutes))
    return dict(is_sample=True,at='2026-12-23T21:00:00+09:00',routes=routes,survey=EXAMPLES[kind]['value'])


CASES={k:{'summary':EXAMPLES[k]['summary'],'value':demo(k)} for k in ('light','sidewalk')}
CASES['unknown']={'summary':'실제 자료 부족 확인','value':dict(demo('light'),is_sample=False)}


def validate_routes(routes):
    if len(routes)==1 or len({r.route_id for r in routes})!=len(routes):
        raise ValueError('서로 다른 경로 ID로 후보 2~3개를 보내 주세요.')
    groups=[]
    for route in routes:
        parts=split_route(route.geometry.model_dump(),route.route_id)
        length=sum(p['length_m'] for p in parts)
        if abs(route.distance_m-length)>max(3,length*.05):
            raise ValueError('요청 거리와 경로 선의 길이가 달라요.')
        for other in routes[:len(groups)]:
            if any(EARTH.inv(*route.geometry.coordinates[i],*other.geometry.coordinates[i])[2]>15 for i in (0,-1)):
                raise ValueError('출발지와 도착점이 같은 후보를 보내 주세요.')
        groups.append(parts)
    return groups


@router.post('/api/v1/recommend',summary='최단 시간·최저 위험·개인 맞춤 경로 비교',
             description='로그인 없이 조명 중시와 인도 중시 예시를 비교해 보세요. 설문을 생략하면 로그인한 사용자의 저장값 또는 기본값을 사용해요.')
async def recommend(payload:Annotated[RequestBody,Body(openapi_examples=CASES)],request:Request,response:Response,token:Token):
    response.headers['Cache-Control']='no-store'
    if payload.save_for_30_days:
        if not token:
            return failure(401,'AUTH_REQUIRED','기록을 저장하려면 로그인해 주세요.')
        if payload.survey is not None:
            return failure(422,'SAVED_SURVEY_REQUIRED','저장할 때는 설문을 먼저 등록한 뒤 요청에서 survey를 빼 주세요.')
    try:
        groups=validate_routes(payload.routes)
    except ValueError as exc:
        return failure(422,'INVALID_ROUTE',str(exc))
    if token and payload.survey is None:
        prefs=await personal(request,response,token)
        if isinstance(prefs,JSONResponse):
            if prefs.status_code!=404 or payload.save_for_30_days:
                return prefs
            prefs=calculate(Survey())
    else:
        prefs=calculate(payload.survey or Survey())
    if payload.max_detour_minutes is not None:
        prefs['max_detour_minutes']=payload.max_detour_minutes
    when=payload.at or datetime.now(timezone.utc)
    routes=[]
    if groups:
        radii=SearchRadii()
        data=await observations(request.app.state.settings,[p for group in groups for p in group],payload.is_sample,radii)
        if isinstance(data,JSONResponse):
            return data
        start=0
        for route,group in zip(payload.routes,groups):
            measured=data[start:start+len(group)]
            start+=len(group)
            routes.append(dict(route_id=route.route_id,duration_minutes=route.duration_minutes,
                               major_hazard=major_hazard(measured),**evaluate(measured,when,radii)))
    result=dict(is_sample=payload.is_sample,at=when,preference_origin=prefs['origin'],
                **rank(routes,prefs,when))
    for number,r in enumerate(routes,1):
        r['candidate_number']=number
    if payload.save_for_30_days and result['recommendations']['PERSONALIZED']:
        saved=await trip(request,response,token,'record',record_data(result,prefs,when,payload.is_sample))
        if isinstance(saved,JSONResponse):
            return saved
        result.update(saved)
    return result
