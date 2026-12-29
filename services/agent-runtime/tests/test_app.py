from pydantic import ValidationError

from agent_runtime.schemas import CatalogueProduct


def test_catalogue_product_rejects_unsafe_field_sizes_and_values():
    valid = {
        "id": "product-1",
        "name": "Blue Shirt",
        "slug": "blue-shirt",
        "category": "Fashion",
        "brand": "Demo",
        "description": "Cotton shirt",
        "price": 799,
        "stock": 3,
        "image": "",
        "images": [],
        "sizes": ["M", "L"],
    }
    assert CatalogueProduct(**valid).name == "Blue Shirt"

    for field, value in (
        ("name", "x" * 161),
        ("description", "x" * 1201),
        ("images", ["image"] * 11),
        ("sizes", ["size"] * 21),
        ("price", -1),
        ("stock", -1),
    ):
        invalid = {**valid, field: value}
        try:
            CatalogueProduct(**invalid)
            assert False, f"Expected {field} validation to fail"
        except ValidationError:
            pass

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

    class ReadyCatalogue:
        async def check_ready(self):
            return True

    client.app.state.catalogue_client = ReadyCatalogue()
    assert client.get("/health/live").json() == {"status": "alive"}
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["provider"] == "mock"
    assert ready.json()["catalogue"] == "ready"


def test_readiness_returns_503_when_catalogue_dependency_is_unavailable():
    client = make_client()

    class UnavailableCatalogue:
        async def check_ready(self):
            return False

    client.app.state.catalogue_client = UnavailableCatalogue()
    response = client.get("/health/ready")
    assert response.status_code == 503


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


def test_shopping_search_requires_service_token_and_returns_catalogue_data():
    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}

    unauthorized = client.post(
        "/internal/v1/shopping/search",
        json={"query": "blue shirt"},
    )
    assert unauthorized.status_code == 401

    class FakeCatalogue:
        async def search(self, query, limit):
            assert query == "blue shirt"
            assert limit == 5
            return {
                "query": query,
                "count": 1,
                "products": [{
                    "id": "product-1",
                    "name": "Blue Shirt",
                    "slug": "blue-shirt",
                    "category": "Fashion",
                    "brand": "Demo",
                    "description": "Cotton shirt",
                    "price": 799,
                    "stock": 3,
                    "image": "",
                    "images": [],
                    "sizes": ["M", "L"],
                }],
            }

    client.app.state.catalogue_client = FakeCatalogue()
    response = client.post(
        "/internal/v1/shopping/search",
        headers={**headers, "x-request-id": "123e4567-e89b-42d3-a456-426614174000"},
        json={"query": "blue shirt", "limit": 5},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 1
    assert body["products"][0]["id"] == "product-1"
    assert body["request_id"] == "123e4567-e89b-42d3-a456-426614174000"


def test_shopping_search_rejects_extra_fields_and_invalid_query():
    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}
    assert client.post(
        "/internal/v1/shopping/search",
        headers=headers,
        json={"query": "x"},
    ).status_code == 422
    assert client.post(
        "/internal/v1/shopping/search",
        headers=headers,
        json={"query": "shirt", "tenant_id": "attacker-selected"},
    ).status_code == 422


def test_shopping_recommendation_is_grounded_in_catalogue_records():
    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}

    class FakeCatalogue:
        async def search(self, query, limit):
            return {
                "query": query,
                "count": 1,
                "products": [{
                    "id": "product-7",
                    "name": "Blue Cotton Shirt",
                    "slug": "blue-cotton-shirt",
                    "category": "Fashion",
                    "brand": "Demo",
                    "description": "Cotton shirt",
                    "price": 799,
                    "stock": 4,
                    "image": "",
                    "images": [],
                    "sizes": ["M", "L"],
                }],
            }

    client.app.state.catalogue_client = FakeCatalogue()
    response = client.post(
        "/internal/v1/shopping/recommend",
        headers=headers,
        json={"query": "blue shirt", "limit": 6},
    )
    assert response.status_code == 200
    body = response.json()
    assert "Blue Cotton Shirt" in body["answer"]
    assert "₹799.00" in body["answer"]
    assert "4" in body["answer"]
    assert body["products"][0]["id"] == "product-7"


def test_shopping_recommendation_handles_no_catalogue_matches():
    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}

    class EmptyCatalogue:
        async def search(self, query, limit):
            return {"query": query, "count": 0, "products": []}

    client.app.state.catalogue_client = EmptyCatalogue()
    response = client.post(
        "/internal/v1/shopping/recommend",
        headers=headers,
        json={"query": "rare item"},
    )
    assert response.status_code == 200
    assert response.json()["count"] == 0
    assert "No published catalogue products" in response.json()["answer"]


def test_shopping_recommendation_uses_model_only_to_rank_catalogue_ids():
    import json

    client = make_client()
    headers = {"Authorization": "Bearer test-service-token-with-more-than-32-chars"}

    class FakeCatalogue:
        async def search(self, query, limit):
            return {
                "query": query,
                "count": 2,
                "products": [
                    {"id": "p-1", "name": "Basic Tee", "slug": "basic-tee",
                     "category": "Fashion", "brand": "A", "description": "Tee",
                     "price": 499, "stock": 2, "image": "", "images": [], "sizes": []},
                    {"id": "p-2", "name": "Blue Cotton Shirt", "slug": "blue-shirt",
                     "category": "Fashion", "brand": "B", "description": "Cotton shirt",
                     "price": 799, "stock": 4, "image": "", "images": [], "sizes": []},
                ],
            }

    class FakeRanker:
        name = "test-ranker"

        async def generate(self, prompt):
            return json.dumps({"product_ids": ["p-2", "p-1"]})

    client.app.state.catalogue_client = FakeCatalogue()
    client.app.state.provider = FakeRanker()
    response = client.post(
        "/internal/v1/shopping/recommend",
        headers=headers,
        json={"query": "blue cotton shirt"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["ranking_source"] == "model_ranked"
    assert [item["id"] for item in body["products"]] == ["p-2", "p-1"]
    assert "Blue Cotton Shirt" in body["answer"]



def test_catalogue_product_limits_match_commerce_product_schema():
    from agent_runtime.schemas import CatalogueProduct

    valid = {
        "id": "product-1",
        "name": "Blue Shirt",
        "slug": "blue-shirt",
        "category": "Fashion",
        "brand": "Demo",
        "description": "Cotton shirt",
        "price": 799,
        "stock": 3,
        "image": "",
        "images": [f"https://cdn.example/{index}.jpg" for index in range(12)],
        "sizes": [f"Size-{index}" for index in range(30)],
    }
    product = CatalogueProduct.model_validate(valid)
    assert len(product.images) == 12
    assert len(product.sizes) == 30


def test_catalogue_product_rejects_nested_types_and_boolean_numeric_values():
    from pydantic import ValidationError
    from agent_runtime.schemas import CatalogueProduct

    valid = {
        "id": "product-1",
        "name": "Blue Shirt",
        "slug": "blue-shirt",
        "category": "Fashion",
        "brand": "Demo",
        "description": "Cotton shirt",
        "price": 799,
        "stock": 3,
        "image": "",
        "images": [],
        "sizes": ["M"],
    }
    for field, value in (
        ("name", {"private": "unexpected"}),
        ("brand", ["not", "a", "string"]),
        ("image", {"url": "https://example.test/image.jpg"}),
        ("images", [{"url": "https://example.test/image.jpg"}]),
        ("sizes", [{"size": "M"}]),
        ("price", True),
        ("stock", True),
    ):
        try:
            CatalogueProduct.model_validate({**valid, field: value})
            assert False, f"Expected {field} validation to fail"
        except ValidationError:
            pass
