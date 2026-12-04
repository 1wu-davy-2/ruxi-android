from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .deps import get_current_user
from .errors import api_error
from .migrations_runner import run_migrations
from .models import User
from .routers import admin, auth, keys, llm, model_prefs, sync, usage
from .routers.auth import public_user
from .seed import seed_test_user

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("ruxi.web")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """启动即迁移：与 Flyway 的 migrate-on-start 一致，迁移失败则不提供服务。"""
    if settings.auto_migrate:
        applied = await asyncio.to_thread(run_migrations)
        if applied:
            logger.info("数据库迁移已应用：%s", ", ".join(f"V{v}" for v in applied))
    else:
        logger.warning("AUTO_MIGRATE=false，跳过数据库迁移")

    if settings.seed_test_user:
        await asyncio.to_thread(seed_test_user)
    yield


app = FastAPI(
    title="入戏 API",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)

if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[item.strip() for item in settings.cors_origins.split(",") if item.strip()],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


@app.exception_handler(HTTPException)
async def handle_http_exception(request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    if isinstance(detail, dict) and "code" in detail:
        return JSONResponse(status_code=exc.status_code, content={"error": detail})
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": "HTTP_ERROR", "message": str(detail)}},
    )


@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "VALIDATION_ERROR", "message": "请求参数不合法"}},
    )


app.include_router(auth.router, prefix="/api")
app.include_router(keys.router, prefix="/api")
app.include_router(llm.router, prefix="/api")
app.include_router(model_prefs.router, prefix="/api")
app.include_router(usage.router, prefix="/api")
app.include_router(sync.router, prefix="/api")
app.include_router(admin.router, prefix="/api")


@app.get("/api/me")
def me(user: User = Depends(get_current_user)) -> dict:
    """前端约定的简写路径，与 /api/auth/me 等价。"""
    return {"user": public_user(user)}


@app.get("/api/health")
def health(db: Session = Depends(get_db)) -> dict:
    db.execute(text("SELECT 1"))
    return {"ok": True, "service": "ruxi-web"}


STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
REACT_DIR = STATIC_DIR / "app"

if REACT_DIR.is_dir():
    react_assets = REACT_DIR / "assets"
    if react_assets.is_dir():
        app.mount("/app/assets", StaticFiles(directory=react_assets), name="react-assets")

    @app.get("/app", include_in_schema=False)
    @app.get("/app/{full_path:path}", include_in_schema=False)
    async def react_spa(full_path: str = "") -> FileResponse:
        if full_path:
            candidate = (REACT_DIR / full_path).resolve()
            if candidate.is_file() and REACT_DIR.resolve() in candidate.parents:
                return FileResponse(candidate)
        return FileResponse(REACT_DIR / "index.html")

if STATIC_DIR.is_dir():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str) -> FileResponse:
        if full_path.startswith("api"):
            raise api_error(404, "NOT_FOUND", "接口不存在")
        if full_path:
            candidate = (STATIC_DIR / full_path).resolve()
            if candidate.is_file() and STATIC_DIR.resolve() in candidate.parents:
                return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
else:
    @app.get("/", include_in_schema=False)
    def root() -> dict:
        return {"service": "ruxi-web", "hint": "frontend is not built"}


logger.info("ruxi-web started, email_mode=%s", settings.email_mode)
