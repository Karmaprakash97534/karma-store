"""Small, deterministic KARVIO product recommender.

The service ranks only products supplied by a trusted caller. It does not read
production databases, change inventory, or make purchase decisions.
"""
from typing import Any
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="KARVIO Recommendation API", version="0.1.0")


class Product(BaseModel):
    id: str
    title: str
    category: str = ""
    price: float = Field(ge=0)
    rating: float = Field(default=0, ge=0, le=5)
    in_stock: bool = True


class RecommendationRequest(BaseModel):
    products: list[Product] = Field(default_factory=list, max_length=200)
    preferred_categories: list[str] = Field(default_factory=list, max_length=20)
    max_price: float | None = Field(default=None, gt=0)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "karvio-recommendation"}


@app.post("/recommend")
def recommend(request: RecommendationRequest) -> dict[str, Any]:
    preferences = {item.strip().casefold() for item in request.preferred_categories if item.strip()}
    ranked: list[tuple[float, Product]] = []
    for product in request.products:
        if not product.in_stock:
            continue
        if request.max_price is not None and product.price > request.max_price:
            continue
        score = product.rating / 5.0
        if product.category.casefold() in preferences:
            score += 1.0
        ranked.append((score, product))

    ranked.sort(key=lambda item: (-item[0], item[1].price, item[1].id))
    return {
        "count": len(ranked),
        "recommendations": [
            {"product": product.model_dump(), "score": round(score, 3)}
            for score, product in ranked[:20]
        ],
    }
