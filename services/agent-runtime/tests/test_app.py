from fastapi.testclient import TestClient

from agent_runtime.app import create_app
from agent_runtime.config import Settings


def make_client(**overrides):
    values = {
        "app_env": "test",
        "agent_provider": "mock",
        "agent_model": "test-model",
        "agent_service_token": "test-service-token-with-more-than-32-chars",
        "agent_max_input_chars": 30,
    }
    values.update(overrides)
    return TestClient(create_app(Settings(**values)))


def test_health_endpoints_do_not_require_service_auth():
    client = make_client()
    assert client.get("/health/live").json() == {"status": "alive"}
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["provider"] == "mock"


def test_generate_requires_service_token():
    client = make_client()
    response = client.post("/internal/v1/generate", json={"message": "hello"})
    assert response.status_code == 401


def test_generate_returns_deterministic_mock_response():
    client = make_client()
    response = client.post(
        "/internal/v1/generate",
        headers={"Authorization": "Bearer test-service-token-with-more-than-32-chars"},
        json={"message": "Find a blue shirt"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "mock"
    assert body["model"] == "test-model"
    assert "No model was called" in body["output"]
    assert body["request_id"]


def test_generate_rejects_invalid_or_oversized_input():
    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}
    assert client.post("/internal/v1/generate", headers=headers, json={"message": ""}).status_code == 422
    assert client.post("/internal/v1/generate", headers=headers, json={"message": "x" * 31}).status_code == 413
    assert client.post("/internal/v1/generate", headers=headers, json={"message": "ok", "role": "admin"}).status_code == 422


def test_production_requires_strong_service_token():
    settings = Settings(app_env="production", agent_service_token="short")
    try:
        settings.validate_runtime_security()
        assert False, "Expected production token validation to fail"
    except ValueError as error:
        assert "AGENT_SERVICE_TOKEN" in str(error)
