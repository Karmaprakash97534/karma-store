from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictFloat, StrictInt, StrictStr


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
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    id: Annotated[StrictStr, Field(min_length=1, max_length=128)]
    name: Annotated[StrictStr, Field(min_length=1, max_length=160)]
    slug: Annotated[StrictStr, Field(min_length=1, max_length=180)]
    category: Annotated[StrictStr, Field(max_length=80)]
    brand: Annotated[StrictStr, Field(max_length=80)]
    description: Annotated[StrictStr, Field(max_length=1200)]
    price: StrictInt | StrictFloat | None = Field(default=None, ge=0, allow_inf_nan=False)
    stock: StrictInt | None = Field(default=None, ge=0)
    image: Annotated[StrictStr, Field(max_length=2048)]
    images: list[Annotated[StrictStr, Field(max_length=2048)]] = Field(max_length=12)
    sizes: list[Annotated[StrictStr, Field(max_length=20)]] = Field(max_length=30)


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


class SupportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(min_length=3, max_length=1000)


class SupportResponse(BaseModel):
    request_id: str
    intent: str
    answer: str
    escalation_required: bool
    source: str
