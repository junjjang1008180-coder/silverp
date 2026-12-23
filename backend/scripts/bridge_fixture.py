"""STEP 10 전용. 외부 통신 없이 고정 가상 계정과 메모리 SQL만 사용한다."""
import json
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app


def exchange(value):
    print(json.dumps(value),flush=True)
    return json.loads(input())


def transport(request):
    assert request.url.host=='fixture.invalid'
    result=exchange({'path':request.url.path,'body':json.loads(request.content or b'{}')})
    return httpx.Response(result['status'],json=result['data'])


if __name__=='__main__':
    original=httpx.AsyncClient
    settings=Settings(_env_file=None,supabase_url='https://fixture.invalid',
                      supabase_anon_key='fixture',supabase_service_role_key='fixture')
    with TestClient(create_app(settings)) as client, patch.object(httpx,'AsyncClient',
            lambda **kw: original(transport=httpx.MockTransport(transport),**kw)):
        req=exchange({'ready':True})
        while req:
            headers={'Authorization':'Bearer fixture'} if req['signed'] else {}
            res=client.request(req['method'],req['path'],json=req.get('body'),headers=headers)
            req=exchange({'status':res.status_code,'data':res.json()})
