from typing import Any

import httpx
from pydantic import ValidationError

from .config import Settings
from .schemas import CatalogueProduct


class CatalogueError(RuntimeError):
    """Raised when the commerce catalogue cannot be queried safely."""


class CatalogueClient:
    def __init__(self, settings: Settings):
        self.settings = settings

    async def check_ready(self) -> bool:
        url = f"{self.settings.karvio_api_base_url.rstrip('/')}/api/v1/health"
        try:
            async with httpx.AsyncClient(timeout=self.settings.catalogue_timeout_seconds) as client:
                response = await client.get(url)
                if response.status_code != 200:
                    return False
                payload = response.json()
                return isinstance(payload, dict) and payload.get("status") == "healthy" and payload.get("database") == "connected"
        except (httpx.HTTPError, ValueError):
            return False

    async def search(self, query: str, limit: int) -> dict[str, Any]:
        url = f"{self.settings.karvio_api_base_url.rstrip('/')}/api/v1/products/search"
        try:
            async with httpx.AsyncClient(timeout=self.settings.catalogue_timeout_seconds) as client:
                response = await client.get(url, params={"q": query, "limit": limit})
                response.raise_for_status()
                payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise CatalogueError("KARVIO catalogue is temporarily unavailable.") from exc

        if not isinstance(payload, dict) or payload.get("success") is not True:
            raise CatalogueError("KARVIO catalogue returned an invalid response.")

        raw_products = payload.get("products")
        if not isinstance(raw_products, list):
            raise CatalogueError("KARVIO catalogue returned an invalid product list.")

        products = []
        for item in raw_products[:limit]:
            if not isinstance(item, dict):
                continue
            # Explicit allowlist: only public catalogue fields are passed to the model/UI.
            candidate = {
                "id": str(item.get("_id", "")),
                "name": str(item.get("name", "")),
                "slug": str(item.get("slug", "")),
                "category": str(item.get("category", "")),
                "brand": str(item.get("brand", "")),
                "description": str(item.get("description", "")),
                "price": item.get("price"),
                "stock": item.get("stock"),
                "image": str(item.get("image", "")),
                "images": item.get("images", []) if isinstance(item.get("images", []), list) else [],
                "sizes": item.get("sizes", []) if isinstance(item.get("sizes", []), list) else [],
            }
            try:
                products.append(CatalogueProduct.model_validate(candidate).model_dump())
            except ValidationError:
                # Skip malformed public records rather than failing the whole shopping response.
                continue

        return {
            "query": str(payload.get("query", query))[:80],
            "count": len(products),
            "products": products,
        }
