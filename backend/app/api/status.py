from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel
from ..database.connection import database_state

router = APIRouter(tags=['로디로드 상태 확인'])


class Status(BaseModel):
    server: Literal['ok'] = 'ok'
    database: Literal['not_configured', 'not_checked', 'ready', 'unavailable']
    database_ready: bool = False


@router.get('/health', summary='서버가 응답하는지 확인')
def health() -> dict[str, str]:
    return {'status': 'ok'}


@router.get('/api/v1/status', summary='서버와 데이터베이스 준비 상태 확인')
async def status(request: Request) -> Status:
    state = await database_state(request.app.state.settings)
    return Status(database=state, database_ready=state == 'ready')
