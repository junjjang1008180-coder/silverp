import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def isolate_supabase(monkeypatch):
    for key in ('SUPABASE_URL', 'SUPABASE_ANON_KEY'):
        monkeypatch.delenv(key, raising=False)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.setenv('CORS_ORIGINS', '["https://demo.example"]')
    with TestClient(create_app(Settings(_env_file=None))) as c:
        yield c


def test_without_database(client):
    assert client.get('/health').json() == {'status': 'ok'}
    response = client.get('/api/v1/status')
    assert response.status_code == 200
    assert response.json() == {'server': 'ok', 'database': 'not_configured', 'database_ready': False}


@pytest.mark.parametrize('value,state', [(' ', 'not_configured'), ('dummy-setting', 'not_checked')])
def test_url_is_not_readiness(monkeypatch, value, state):
    monkeypatch.setenv('DATABASE_URL', value)
    with TestClient(create_app(Settings(_env_file=None))) as c:
        assert c.get('/api/v1/status').json() == {
            'server': 'ok', 'database': state, 'database_ready': False}


def test_cors(client):
    for origin, allowed in [('https://demo.example', True), ('https://other.example', False)]:
        res = client.options('/health', headers={'Origin': origin, 'Access-Control-Request-Method': 'GET'})
        assert res.status_code == (200 if allowed else 400)
        assert res.headers.get('access-control-allow-origin') == (origin if allowed else None)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins=['*'])


def test_errors_do_not_echo_input(client, caplog):
    @client.app.get('/test-error')
    def fail(value: int):
        raise RuntimeError('private-marker')

    for path, code in [('/missing', 404), ('/test-error?value=abc', 422), ('/test-error?value=1', 500)]:
        res = client.get(path)
        assert res.status_code == code
        assert set(res.json()['error']) == {'code', 'message', 'field'}
        assert 'private-marker' not in res.text and 'abc' not in res.text
    assert 'private-marker' not in caplog.text
    assert client.post('/health').status_code == 405


def test_database_failure(monkeypatch):
    import httpx

    async def offline(*args, **kwargs):
        raise httpx.ConnectTimeout('not reachable')

    monkeypatch.setattr(httpx.AsyncClient, 'get', offline)
    settings = Settings(_env_file=None, supabase_url='https://example.invalid', supabase_anon_key='test')
    with TestClient(create_app(settings)) as c:
        assert c.get('/api/v1/status').json() == {'server': 'ok', 'database': 'unavailable', 'database_ready': False}
