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
                return (
                    isinstance(payload, dict)
                    and payload.get("status") == "healthy"
                    and payload.get("database") == "connected"
                )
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

            # Do not stringify arbitrary objects: that could expose nested/private data
            # or turn malformed values into apparently valid public fields.
            candidate = {
                "id": str(item.get("_id", "")),
                "name": item.get("name", ""),
                "slug": item.get("slug", ""),
                "category": item.get("category", ""),
                "brand": item.get("brand", ""),
                "description": item.get("description", ""),
                "price": item.get("price"),
                "stock": item.get("stock"),
                "image": item.get("image", ""),
                "images": item.get("images", []),
                "sizes": item.get("sizes", []),
            }
            try:
                products.append(CatalogueProduct.model_validate(candidate).model_dump())
            except ValidationError:
                # Skip malformed public records rather than failing the whole shopping response.
                continue

        returned_query = payload.get("query", query)
        if not isinstance(returned_query, str):
            returned_query = query

        return {
            "query": returned_query[:80],
            "count": len(products),
            "products": products,
        }
