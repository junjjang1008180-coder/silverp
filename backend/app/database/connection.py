import httpx

from ..config import Settings


async def database_state(settings: Settings) -> str:
    base = settings.supabase_url.strip().rstrip('/')
    key = settings.supabase_anon_key
    if not base and not key:
        direct = settings.database_url
        return 'not_checked' if direct and direct.get_secret_value().strip() else 'not_configured'
    if not base.startswith('https://') or not key or not key.get_secret_value().strip():
        return 'not_configured'
    try:
        async with httpx.AsyncClient(timeout=4, trust_env=False) as client:
            result = await client.get(
                f'{base}/rest/v1/safety_points', params={'select': 'id', 'limit': 0},
                headers={'apikey': key.get_secret_value()},
            )
            if result.is_success and result.json() == []:
                return 'ready'
    except (httpx.HTTPError, httpx.InvalidURL, ValueError):
        pass
    return 'unavailable'
