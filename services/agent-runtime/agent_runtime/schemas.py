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
    id: str
    name: str
    slug: str
    category: str
    brand: str
    description: str
    price: int | float | None
    stock: int | None
    image: str
    images: list[str]
    sizes: list[str]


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
