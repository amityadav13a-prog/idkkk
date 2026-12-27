"""ClaimSaathi FastAPI application entry point."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.db import init_db
from app.core.logging import configure_logging
from app.services.demo_seed import seed_demo_data

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize SQLite schema, private upload dir, and synthetic demo workspace."""
    settings = get_settings()
    configure_logging(settings.log_level)
    init_db(settings.db_path)
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    if settings.allow_demo_login:
        seed_demo_data(settings.db_path, settings.upload_path)
    logger.info(
        "Started %s v%s (env=%s, gemini_configured=%s, demo_enabled=%s, local_only=True)",
        settings.app_name,
        settings.app_version,
        settings.app_env,
        settings.gemini_configured,
        settings.allow_demo_login,
    )
    yield
    logger.info("Shutting down %s", settings.app_name)


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = settings_override or get_settings()
    if settings_override is not None:
        init_db(settings.db_path)
        settings.upload_path.mkdir(parents=True, exist_ok=True)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Autonomous Multi-Agent AI system for agricultural insurance claim preparation "
            "and management. Local development build."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    if settings_override is not None:
        app.dependency_overrides[get_settings] = lambda: settings_override

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error while processing request", exc_info=exc)
        detail = "Internal server error." if settings.is_production else str(exc)
        return JSONResponse(status_code=500, content={"detail": detail})

    @app.get("/", tags=["Root"], summary="Service overview")
    def root() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "health": f"{settings.api_v1_prefix}/health",
            "docs": "/docs",
        }

    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
