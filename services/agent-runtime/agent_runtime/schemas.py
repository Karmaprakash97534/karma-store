from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=4000)


class GenerateResponse(BaseModel):
    provider: str
    model: str
    output: str
    request_id: str


class ShoppingSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    query: str = Field(min_length=2, max_length=80)
    limit: int = Field(default=8, ge=1, le=20)


class CatalogueProduct(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=160)
    slug: str = Field(min_length=1, max_length=180)
    category: str = Field(max_length=80)
    brand: str = Field(max_length=80)
    description: str = Field(max_length=1200)
    price: int | float | None = Field(default=None, ge=0, allow_inf_nan=False)
    stock: int | None = Field(default=None, ge=0)
    image: str = Field(max_length=2048)
    images: list[Annotated[str, Field(max_length=2048)]] = Field(max_length=10)
    sizes: list[Annotated[str, Field(max_length=32)]] = Field(max_length=20)


class ShoppingSearchResponse(BaseModel):
    request_id: str
    query: str
    count: int
    products: list[CatalogueProduct]


class ShoppingRecommendationResponse(BaseModel):
    request_id: str
    query: str
    answer: str
    ranking_source: str
    count: int
    products: list[CatalogueProduct]
