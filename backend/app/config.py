from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=tuple(Path(__file__).resolve().parents[1] / f for f in ('.env', '.env.local')),
        env_file_encoding='utf-8', extra='ignore', hide_input_in_errors=True,
    )
    cors_origins: list[str] = ['http://localhost:3000', 'http://127.0.0.1:3000']
    database_url: SecretStr | None = None
    supabase_url: str = ''
    supabase_anon_key: SecretStr | None = None
    supabase_service_role_key: SecretStr | None = None

    @field_validator('cors_origins')
    @classmethod
    def exact_origins(cls, origins: list[str]) -> list[str]:
        from urllib.parse import urlsplit
        for origin in origins:
            url = urlsplit(origin)
            if (url.scheme not in ('http', 'https') or not url.hostname or '*' in origin
                    or url.username is not None or url.path or url.query or url.fragment):
                raise ValueError('허용할 웹 주소만 입력하세요.')
        return origins
