from dataclasses import asdict
from datetime import datetime, timezone
from typing import Literal

import httpx
from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, StrictFloat

from ..services.risk import evaluate
from ..spatial.segments import split_route, SearchRadii

router=APIRouter(tags=['경로 환경 분석'])
DEMO = {'route_id':'demo-05','is_sample':True,'at':'2026-12-23T21:00:00+09:00',
        'geometry':{'type':'LineString','coordinates':[[128,36],[128,36.0018]]}}


class Geometry(BaseModel):
    model_config=ConfigDict(extra='forbid')
    type: Literal['LineString']
    coordinates: list[tuple[StrictFloat,StrictFloat]] = Field(min_length=2,max_length=2500)


class AnalyzeRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',json_schema_extra={'example':DEMO})
    route_id: str = Field(pattern=r'^[a-zA-Z0-9_-]{1,64}$')
    geometry: Geometry
    is_sample: StrictBool
    at: AwareDatetime | None = None


def failure(status,code,message):
    return JSONResponse({'error':{'code':code,'message':message,'field':None}},status_code=status,
                        headers={'Cache-Control':'no-store'})


@router.post('/api/v1/analyze-route',summary='50m 구간별 환경 위험 지수 계산',
             description='예시는 가상 시설을 사용해요. is_sample을 false로 바꾸면 실제 승인 자료만 조회해요. 회색은 자료 부족이며 통행금지는 점수와 별도예요.')
async def analyze(payload:AnalyzeRequest, request:Request, response:Response):
    response.headers['Cache-Control']='no-store'
    radii=SearchRadii()
    try:
        parts=split_route(payload.geometry.model_dump(),payload.route_id)
    except ValueError:
        return failure(422,'INVALID_ROUTE','경도·위도 순서와 경로 길이를 확인해 주세요.')
    measured=await observations(request.app.state.settings,parts,payload.is_sample,radii)
    if isinstance(measured,JSONResponse):
        return measured
    when=payload.at or datetime.now(timezone.utc)
    return dict(route_id=payload.route_id,is_sample=payload.is_sample,at=when,
                **evaluate(measured,when,radii))


async def observations(settings,parts,sample,radii):
    key=settings.supabase_service_role_key
    base=settings.supabase_url.rstrip('/')
    if not key or not key.get_secret_value() or not base.startswith('https://'):
        return failure(503,'DATA_UNAVAILABLE','공간 자료 연결 설정을 확인해 주세요.')
    try:
        token=key.get_secret_value()
        async with httpx.AsyncClient(timeout=12,trust_env=False) as client:
            result=await client.post(base+'/rest/v1/rpc/ongil_risk_inputs',
                headers={'apikey':token,'Authorization':'Bearer '+token},
                json={'parts':parts,'sample':sample,'radii':asdict(radii)})
            result.raise_for_status()
            measured=result.json()
            if not isinstance(measured,list) or len(measured)!=len(parts):
                raise ValueError
    except (httpx.HTTPError,httpx.InvalidURL,ValueError):
        return failure(503,'DATA_UNAVAILABLE','공간 자료를 조회하지 못했어요. 잠시 후 다시 시도해 주세요.')
    return measured
