from functools import lru_cache
from typing import Literal

from pydantic import Field, HttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "staging", "production"] = "development"
    agent_provider: Literal["mock", "ollama"] = "mock"
    agent_model: str = Field(default="llama3.2", min_length=1, max_length=100)
    ollama_base_url: str = "http://127.0.0.1:11434"
    karvio_api_base_url: str = "http://127.0.0.1:5000"
    catalogue_timeout_seconds: float = Field(default=5.0, gt=0, le=30)
    ollama_timeout_seconds: float = Field(default=20.0, gt=0, le=120)
    agent_service_token: str = ""
    agent_max_input_chars: int = Field(default=4000, ge=1, le=20000)
    agent_max_output_tokens: int = Field(default=512, ge=1, le=2048)

    def validate_runtime_security(self) -> None:
        if self.app_env in {"staging", "production"} and len(self.agent_service_token) < 32:
            raise ValueError(
                "AGENT_SERVICE_TOKEN must contain at least 32 characters outside development/test."
            )
        if self.agent_provider == "ollama" and not self.ollama_base_url.startswith(("http://", "https://")):
            raise ValueError("OLLAMA_BASE_URL must be an HTTP(S) URL.")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.validate_runtime_security()
    return settings
