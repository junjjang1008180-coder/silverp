from typing import Annotated
from uuid import UUID

import httpx
from fastapi import Depends, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

Token = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


def failure(status: int, code: str, message: str, headers=None):
    return JSONResponse({'error': {'code': code, 'message': message, 'field': None}},
                        status_code=status, headers={**(headers or {}), 'Cache-Control': 'no-store'})


async def verified_user(request: Request, client: httpx.AsyncClient, token: HTTPAuthorizationCredentials):
    # 같은 요청의 설문 조회와 기록 저장 사이에서만 검증 결과를 재사용한다.
    if hasattr(request.state, 'verified_user_id'):
        return request.state.verified_user_id
    key = request.app.state.settings.supabase_anon_key.get_secret_value()
    result = await client.get('/auth/v1/user', headers={
        'apikey': key, 'Authorization': 'Bearer ' + token.credentials,
    })
    if result.status_code in (400, 401, 403):
        return None
    result.raise_for_status()
    uid = result.json().get('id')
    if not uid:
        return None
    request.state.verified_user_id = str(UUID(uid))
    return request.state.verified_user_id
