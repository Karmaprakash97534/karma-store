import asyncio

from agent_runtime import catalogue as catalogue_module
from agent_runtime.catalogue import CatalogueClient
from agent_runtime.config import Settings


def _product(product_id: str, name: str = "Blue Shirt") -> dict:
    return {
        "_id": product_id,
        "name": name,
        "slug": product_id,
        "category": "Fashion",
        "brand": "Demo",
        "description": "Cotton shirt",
        "price": 799,
        "stock": 3,
        "image": "",
        "images": [],
        "sizes": ["M", "L"],
    }


def test_search_skips_malformed_records_and_collects_requested_valid_products(monkeypatch):
    captured = {}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "success": True,
                "query": "blue shirt",
                "products": [
                    _product("bad-1", name=["not", "a", "string"]),
                    _product("good-1"),
                    None,
                    _product("good-2"),
                    _product("good-3"),
                ],
            }

    class FakeAsyncClient:
        def __init__(self, timeout):
            captured["timeout"] = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, traceback):
            return False

        async def get(self, url, params):
            captured["url"] = url
            captured["params"] = params
            return FakeResponse()

    monkeypatch.setattr(catalogue_module.httpx, "AsyncClient", FakeAsyncClient)
    client = CatalogueClient(Settings(karvio_api_base_url="http://catalogue.test"))

    result = asyncio.run(client.search("blue shirt", limit=2))

    assert captured["params"] == {"q": "blue shirt", "limit": 10}
    assert result["count"] == 2
    assert [product["id"] for product in result["products"]] == ["good-1", "good-2"]


def test_search_caps_catalogue_scan_window(monkeypatch):
    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"success": True, "query": "shirt", "products": []}

    class FakeAsyncClient:
        def __init__(self, timeout):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, traceback):
            return False

        async def get(self, url, params):
            captured["params"] = params
            return FakeResponse()

    monkeypatch.setattr(catalogue_module.httpx, "AsyncClient", FakeAsyncClient)
    client = CatalogueClient(Settings(karvio_api_base_url="http://catalogue.test"))

    result = asyncio.run(client.search("shirt", limit=20))

    assert captured["params"]["limit"] == 100
    assert result["count"] == 0
