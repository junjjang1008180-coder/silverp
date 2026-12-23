from typing import Annotated
import httpx
from fastapi import APIRouter, Body, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .analysis import failure
from ..services.preferences import EXAMPLES, Survey, calculate
from ..services.preference_config import QUESTIONS

router=APIRouter(prefix='/api/v1/preferences',tags=['보행 선호도'])
Token=Annotated[HTTPAuthorizationCredentials|None,Depends(HTTPBearer(auto_error=False))]
Answers=Annotated[Survey,Body(openapi_examples=EXAMPLES)]
ORDER=[name for fields in QUESTIONS.values() for name in fields]


@router.post('/preview',summary='저장 없이 설문 결과 비교',description='각 문항은 1~5점이에요. 높을수록 중요해요. 생략한 문항에는 기본값을 적용해요. 우회는 0·3·5·10분 중 선택해요.')
def preview(survey:Answers,response:Response):
    response.headers['Cache-Control']='no-store'
    return calculate(survey)


async def personal(request, response, token, survey=None):
    response.headers['Cache-Control']='no-store'
    auth_error=failure(401,'AUTH_REQUIRED','로그인 후 다시 시도해 주세요.')
    missing=failure(404,'NO_PREFERENCES','먼저 선호도를 등록해 주세요.')
    unavailable=failure(503,'DATA_UNAVAILABLE','선호도에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
    if not token or not token.credentials.isascii():
        return auth_error
    cfg=request.app.state.settings
    base=cfg.supabase_url.rstrip('/')
    if not cfg.supabase_anon_key or not base.startswith('https://'):
        return unavailable
    headers={'apikey':cfg.supabase_anon_key.get_secret_value(),'Authorization':'Bearer '+token.credentials}
    try:
        async with httpx.AsyncClient(base_url=base,headers=headers,timeout=8,trust_env=False) as client:
            account=await client.get('/auth/v1/user')
            if account.status_code in (400,401,403):
                return auth_error
            account.raise_for_status()
            if not account.json().get('id'):
                return auth_error
            if survey is None:
                # 로그인 토큰의 본인 행만 RLS에서 허용한다. 별도 사용자 ID를 받지 않는다.
                result=await client.get('/rest/v1/user_preferences',params={
                    'select':'version,light,sidewalk,traffic,report,detour_minutes,origin,answers',
                    'order':'version.desc','limit':1})
                result.raise_for_status()
                rows=result.json()
                if not rows:
                    return missing
                row=rows[0]
                return dict(version=row['version'],weights={k:row[k] for k in QUESTIONS},
                            answers=dict(zip(ORDER,row['answers'] or [None]*6)),
                            max_detour_minutes=row['detour_minutes'],origin=row['origin'],model_used=False)
            data=calculate(survey)
            result=await client.post('/rest/v1/rpc/ongil_save_survey',json={
                'initial':request.method=='POST','scores':[data['answers'][q] for q in ORDER],
                'detour':data['max_detour_minutes'],'weights':[data['weights'][k] for k in QUESTIONS]})
            if result.status_code==409:
                return failure(409,'ALREADY_EXISTS','이미 등록했어요. 수정 기능을 사용해 주세요.')
            if result.status_code==404 and result.json().get('code')=='PT404':
                return missing
            result.raise_for_status()
            return dict(**data,version=result.json())
    except (httpx.HTTPError,ValueError,KeyError):
        return unavailable


@router.post('',summary='내 선호도 처음 등록',status_code=201)
async def create(request:Request,response:Response,token:Token,survey:Answers):
    return await personal(request,response,token,survey)


@router.get('/me',summary='내 최신 선호도 조회')
async def read(request:Request,response:Response,token:Token):
    return await personal(request,response,token)


@router.put('/me',summary='내 설문 전체 수정',description='응답 전체를 새 버전으로 저장해요. 생략한 항목은 기본값으로 돌아가요.')
async def update(request:Request,response:Response,token:Token,survey:Answers):
    return await personal(request,response,token,survey)
