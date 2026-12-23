from dataclasses import asdict
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt

from .analysis import failure
from .preferences import Token
from ..services.recommend import candidate
from ..services.risk_config import NIGHT_START,NIGHT_END

router=APIRouter(prefix='/api/v1',tags=['귀가 기록과 개인 평가'])


class Event(BaseModel):
    model_config=ConfigDict(extra='forbid')
    event_id:UUID


class Complete(Event):
    chosen_candidate:StrictInt=Field(ge=1,le=3,title='실제로 선택한 후보 번호')


class Feedback(Event):
    satisfaction:StrictInt=Field(ge=1,le=5,title='만족도')
    segment_seq:StrictInt|None=Field(None,ge=1,title='불편한 구간 순번 (1부터)')
    reason:Literal['TOO_DARK','NO_SIDEWALK','HEAVY_TRAFFIC','DANGEROUS_CROSSING','ROAD_DAMAGE','CONSTRUCTION','OTHER']|None=None


async def trip(request,response,token,action,data):
    response.headers['Cache-Control']='no-store'
    auth=failure(401,'AUTH_REQUIRED','로그인 후 이용해 주세요.')
    unavailable=failure(503,'DATA_UNAVAILABLE','기록을 처리하지 못했어요. 다시 시도해 주세요.')
    if not token or not token.credentials.isascii():
        return auth
    cfg=request.app.state.settings
    if not cfg.supabase_service_role_key or not cfg.supabase_anon_key or not cfg.supabase_url.startswith('https://'):
        return unavailable
    key=cfg.supabase_service_role_key.get_secret_value()
    try:
        async with httpx.AsyncClient(base_url=cfg.supabase_url,timeout=10,trust_env=False) as client:
            identity=await client.get('/auth/v1/user',headers={'apikey':cfg.supabase_anon_key.get_secret_value(),
                                                              'Authorization':'Bearer '+token.credentials})
            if identity.status_code in (400,401,403):
                return auth
            identity.raise_for_status()
            result=await client.post('/rest/v1/rpc/ongil_trip',headers={'apikey':key,'Authorization':'Bearer '+key},
                                     json={'who':str(UUID(identity.json()['id'])),'action':action,'payload':data})
            if result.is_success:
                return result.json()
            code=result.json().get('code')
            errors={'PT403':('SAMPLE_ONLY','시연용 기록과 실제 계정의 기록은 섞을 수 없어요.'),
                    'PT404':('NOT_FOUND','본인의 유효한 기록을 찾지 못했어요.'),
                    'PT409':('CONFLICT','이미 처리했거나 이전 단계가 완료되지 않았어요.'),
                    'PT422':('INVALID_CHOICE','선택할 수 있는 후보와 구간 번호를 확인해 주세요.')}
            if code in errors:
                return failure(result.status_code,*errors[code])
    except (httpx.HTTPError,ValueError,KeyError):
        pass
    return unavailable


def record_data(result,prefs,when,sample):
    hour=when.astimezone(ZoneInfo('Asia/Seoul')).hour
    choices=[]
    for n,r in enumerate(result['routes'],1):
        if r['excluded_reason']:
            continue
        info=asdict(candidate(r,n))
        info['segments']=[[s['length_m'],s['risk_score'],s['coverage']] for s in r['segments']]
        choices.append(info)
    return dict(version=prefs['version'],night=hour>=NIGHT_START or hour<NIGHT_END,
                sample=sample,choices=choices,model_weight=result['model_weight'],model_version=result['model_version'])


@router.post('/trips/complete',summary='실제 선택한 경로로 귀가 완료')
async def complete(body:Complete,request:Request,response:Response,token:Token):
    return await trip(request,response,token,'complete',body.model_dump(mode='json'))


@router.post('/feedback',summary='귀가 후 개인 평가 남기기',description='공개 제보가 아니에요. 같은 귀가 기록에는 한 번만 평가할 수 있어요.')
async def feedback(body:Feedback,request:Request,response:Response,token:Token):
    return await trip(request,response,token,'feedback',body.model_dump(mode='json'))


@router.get('/preferences/history',summary='내 평가와 선호도 변화 조회')
async def history(request:Request,response:Response,token:Token):
    return await trip(request,response,token,'history',{})


@router.delete('/me/movement-history',summary='내 이동 기록과 평가로 바뀐 선호도 삭제',description='추천 이력과 귀가 기록, 평가, 그로부터 만들어진 선호도를 지우고 기록 동의를 철회해요. 직접 입력한 설문은 남아요.')
async def erase(request:Request,response:Response,token:Token):
    return await trip(request,response,token,'erase',{})
