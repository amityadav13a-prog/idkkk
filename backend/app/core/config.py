"""Validated environment-based application settings.

Secrets are read strictly from environment variables (or a local gitignored .env file)
and are never exposed through API responses or logs.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for the ClaimSaathi FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application metadata
    app_name: str = "ClaimSaathi API"
    app_env: Literal["development", "testing", "production"] = "development"
    app_version: str = "1.0.0"
    api_v1_prefix: str = "/api/v1"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    # Server networking (local defaults)
    backend_host: str = "127.0.0.1"
    backend_port: int = Field(default=8000, ge=1, le=65535)

    # CORS origins (comma-separated string in .env)
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Local authentication token signing secret (never hardcode in prod)
    session_secret: SecretStr | None = None
    session_ttl_hours: int = Field(default=24, ge=1, le=168)
    # Disabled by default for clean deploy: visitors must register or sign in.
    allow_demo_login: bool = False

    # Local SQLite database path (works offline A-Z; Supabase migration ready)
    database_path: str = "./claimsaathi.db"

    # AI provider configuration (no hardcoded keys or model identifiers)
    ai_primary_provider: Literal["gemini", "groq"] = "gemini"
    gemini_api_key: SecretStr | None = None
    gemini_model: str = ""
    groq_api_key: SecretStr | None = None
    groq_model: str = ""

    # Agent execution guardrails
    agent_max_steps: int = Field(default=12, ge=1, le=50)
    agent_max_retries: int = Field(default=2, ge=0, le=5)

    # Optional Supabase PostgreSQL & private Storage (schema draft ready)
    supabase_url: str = ""
    supabase_anon_key: SecretStr | None = None
    supabase_service_role_key: SecretStr | None = None

    # Local document storage
    max_upload_size_mb: int = Field(default=10, ge=1, le=50)
    upload_storage_dir: str = "./uploads"

    # Weather corroboration provider (open_meteo or none)
    weather_provider: str = "open_meteo"
    weather_api_key: SecretStr | None = None

    @field_validator("api_v1_prefix")
    @classmethod
    def normalize_prefix(cls, value: str) -> str:
        prefix = value.strip()
        if not prefix.startswith("/"):
            prefix = f"/{prefix}"
        return prefix.rstrip("/") or "/api/v1"

    @field_validator("cors_origins")
    @classmethod
    def reject_empty_cors(cls, value: str) -> str:
        return value.strip()

    @property
    def cors_origin_list(self) -> list[str]:
        if not self.cors_origins:
            return []
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_configured(self) -> bool:
        has_key = bool(self.gemini_api_key and self.gemini_api_key.get_secret_value().strip())
        return has_key and bool(self.gemini_model.strip())

    @property
    def gemini_key_present(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.get_secret_value().strip())

    @property
    def groq_configured(self) -> bool:
        has_key = bool(self.groq_api_key and self.groq_api_key.get_secret_value().strip())
        return has_key and bool(self.groq_model.strip())

    @property
    def supabase_configured(self) -> bool:
        has_url = bool(self.supabase_url.strip())
        has_anon = bool(
            self.supabase_anon_key and self.supabase_anon_key.get_secret_value().strip()
        )
        has_service = bool(
            self.supabase_service_role_key
            and self.supabase_service_role_key.get_secret_value().strip()
        )
        return has_url and (has_anon or has_service)

    @property
    def upload_path(self) -> Path:
        return Path(self.upload_storage_dir)

    @property
    def db_path(self) -> Path:
        return Path(self.database_path)

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
