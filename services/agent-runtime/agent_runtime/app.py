import hmac
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status

from .catalogue import CatalogueClient, CatalogueError
from .config import Settings, get_settings
from .providers import ProviderError, build_provider
from .ranking import rank_catalogue_products
from .schemas import GenerateRequest, GenerateResponse, ShoppingSearchRequest, ShoppingSearchResponse, ShoppingRecommendationResponse, SupportRequest, SupportResponse
from .support import answer_support_question


def _request_id(value: str | None) -> str:
    try:
        return str(UUID(value)) if value else str(uuid4())
    except (ValueError, TypeError, AttributeError):
        return str(uuid4())


def create_app(settings: Settings | None = None) -> FastAPI:
    runtime_settings = settings or get_settings()
    runtime_settings.validate_runtime_security()
    provider = build_provider(runtime_settings)

    app = FastAPI(
        title="KARVIO Agent Runtime",
        version="0.1.0",
        docs_url="/docs" if runtime_settings.app_env in {"development", "test"} else None,
        redoc_url=None,
    )
    app.state.settings = runtime_settings
    app.state.provider = provider
    app.state.catalogue_client = CatalogueClient(runtime_settings)

    async def require_service_token(
        authorization: str | None = Header(default=None),
    ) -> None:
        # Local development can run without a token. Staging/production are
        # rejected at Settings validation unless a strong token is configured.
        if runtime_settings.app_env in {"development", "test"} and not runtime_settings.agent_service_token:
            return
        expected = f"Bearer {runtime_settings.agent_service_token}"
        if not authorization or not hmac.compare_digest(authorization, expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Service authentication required.",
            )

    @app.get("/health/live")
    async def liveness():
        return {"status": "alive"}

    @app.get("/health/ready")
    async def readiness():
        catalogue_ready = await app.state.catalogue_client.check_ready()
        if not catalogue_ready:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="KARVIO catalogue dependency is not ready.",
            )
        return {
            "status": "ready",
            "provider": runtime_settings.agent_provider,
            "model": runtime_settings.agent_model,
            "catalogue": "ready",
        }

    @app.post(
        "/internal/v1/shopping/search",
        response_model=ShoppingSearchResponse,
        dependencies=[Depends(require_service_token)],
    )
    async def shopping_search(
        payload: ShoppingSearchRequest,
        x_request_id: str | None = Header(default=None),
    ):
        request_id = _request_id(x_request_id)
        try:
            result = await app.state.catalogue_client.search(payload.query, payload.limit)
        except CatalogueError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        return ShoppingSearchResponse(
            request_id=request_id,
            query=result["query"],
            count=result["count"],
            products=result["products"],
        )

    @app.post(
        "/internal/v1/shopping/recommend",
        response_model=ShoppingRecommendationResponse,
        dependencies=[Depends(require_service_token)],
    )
    async def shopping_recommend(
        payload: ShoppingSearchRequest,
        x_request_id: str | None = Header(default=None),
    ):
        request_id = _request_id(x_request_id)
        try:
            result = await app.state.catalogue_client.search(payload.query, payload.limit)
        except CatalogueError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc

        products, ranking_source = await rank_catalogue_products(
            app.state.provider, payload.query, result["products"]
        )
        if not products:
            answer = f'No published catalogue products matched "{payload.query}". Try a different product name, brand or category.'
        else:
            shown = products[:3]
            details = []
            for product in shown:
                price = product.get("price")
                price_text = f'₹{price:,.2f}' if isinstance(price, (int, float)) else "price unavailable"
                stock = product.get("stock")
                stock_text = f"{stock} available" if isinstance(stock, int) and stock > 0 else "stock not available"
                details.append(f'{product["name"]} ({price_text}; {stock_text})')
            answer = (
                f'I found {len(products)} published catalogue match(es) for "{payload.query}". '
                f'Top matches: ' + "; ".join(details) +
                ". Product details, prices and stock shown below are from the KARVIO catalogue."
            )

        return ShoppingRecommendationResponse(
            request_id=request_id,
            query=result["query"],
            answer=answer,
            ranking_source=ranking_source,
            count=result["count"],
            products=products,
        )

    @app.post(
        "/internal/v1/support/answer",
        response_model=SupportResponse,
        dependencies=[Depends(require_service_token)],
    )
    async def support_answer(
        payload: SupportRequest,
        x_request_id: str | None = Header(default=None),
    ):
        request_id = _request_id(x_request_id)
        reply = answer_support_question(payload.message)
        return SupportResponse(
            request_id=request_id,
            intent=reply.intent,
            answer=reply.answer,
            escalation_required=reply.escalation_required,
            source=reply.source,
        )

    @app.post(
        "/internal/v1/generate",
        response_model=GenerateResponse,
        dependencies=[Depends(require_service_token)],
    )
    async def generate(
        payload: GenerateRequest,
        x_request_id: str | None = Header(default=None),
    ):
        if len(payload.message) > runtime_settings.agent_max_input_chars:
            raise HTTPException(status_code=413, detail="Message exceeds the configured input limit.")
        request_id = _request_id(x_request_id)
        try:
            output = await provider.generate(payload.message)
        except ProviderError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        return GenerateResponse(
            provider=provider.name,
            model=runtime_settings.agent_model,
            output=output,
            request_id=request_id,
        )

    return app


app = create_app()
