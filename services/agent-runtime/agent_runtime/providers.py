from typing import Protocol

import httpx

from .config import Settings


class ProviderError(RuntimeError):
    """Raised when an upstream model provider cannot complete a request."""


class ModelProvider(Protocol):
    name: str
    async def generate(self, message: str) -> str: ...


class MockProvider:
    name = "mock"

    async def generate(self, message: str) -> str:
        # Deliberately deterministic; this is a connectivity/test stub, not an agent.
        return f"Mock provider received {len(message)} characters. No model was called."


class OllamaProvider:
    name = "ollama"

    def __init__(self, settings: Settings):
        self.settings = settings

    async def generate(self, message: str) -> str:
        url = f"{self.settings.ollama_base_url.rstrip('/')}/api/chat"
        payload = {
            "model": self.settings.agent_model,
            "messages": [{"role": "user", "content": message}],
            "stream": False,
            "options": {"num_predict": self.settings.agent_max_output_tokens},
        }
        try:
            async with httpx.AsyncClient(timeout=self.settings.ollama_timeout_seconds) as client:
                response = await client.post(url, json=payload)
                response.raise_for_status()
                data = response.json()
            content = data.get("message", {}).get("content")
            if not isinstance(content, str) or not content.strip():
                raise ProviderError("Model provider returned an empty response.")
            return content[:12000]
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError("Model provider is temporarily unavailable.") from exc


def build_provider(settings: Settings) -> ModelProvider:
    if settings.agent_provider == "ollama":
        return OllamaProvider(settings)
    return MockProvider()
