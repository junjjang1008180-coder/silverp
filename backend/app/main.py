from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from pathlib import Path
import fastapi_offline

from .api.status import router
from .api.analysis import router as analysis_router
from .api.preferences import router as preference_router
from .api.recommend import router as recommendation_router
from .api.trips import router as trips_router
from .config import Settings


def error(status: int, code: str, message: str, headers=None):
    return JSONResponse({'error': {'code': code, 'message': message, 'field': None}},
                        status_code=status, headers=headers)


def create_app(settings: Settings) -> FastAPI:
    from fastapi.middleware.cors import CORSMiddleware

    app = FastAPI(title='온길 API', version='0.9.0', docs_url=None, redoc_url=None,
                  description='같은 두 길에 조명 중시와 인도 중시 설문을 적용해 추천 결과를 비교해 보세요.')
    app.state.settings = settings
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                       allow_methods=['GET','POST','PUT','DELETE'], allow_headers=['Authorization', 'Content-Type'])
    app.include_router(recommendation_router)
    app.include_router(trips_router)
    app.include_router(preference_router)
    app.include_router(analysis_router)
    app.include_router(router)
    assets = Path(fastapi_offline.__file__).parent / 'static'
    app.mount('/swagger', StaticFiles(directory=assets), name='swagger')

    @app.get('/', include_in_schema=False)
    async def home():
        return RedirectResponse('/docs')

    @app.get('/docs', include_in_schema=False)
    async def docs():
        return get_swagger_ui_html(
            openapi_url='/openapi.json', title='온길 API 문서',
            swagger_js_url='/swagger/swagger-ui-bundle.js',
            swagger_css_url='/swagger/swagger-ui.css',
            swagger_favicon_url='/swagger/favicon.png',
            swagger_ui_parameters={'validatorUrl': None, 'defaultModelsExpandDepth': -1},
        )

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException):
        codes = {404: ('NOT_FOUND', '요청한 주소를 찾지 못했어요.'),
                 405: ('METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식이에요.')}
        code, message = codes.get(exc.status_code, ('HTTP_ERROR', '요청을 처리하지 못했어요.'))
        return error(exc.status_code, code, message, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError):
        return error(422, 'INVALID_REQUEST', '입력 형식을 확인해 주세요.')

    @app.middleware('http')
    async def handle_failure(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            # 원본 예외에는 요청 좌표나 인증 정보가 포함될 수 있다.
            return error(500, 'INTERNAL_ERROR', '잠시 후 다시 시도해 주세요.')

    return app


app = create_app(Settings())
