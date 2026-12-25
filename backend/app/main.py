import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError

from app.api.routes import admin, auth, booking, customer, documents, driver, safety, ws
from app.core.config import settings
from app.core.database import Base, SessionLocal, check_db_connection, engine
from app.services.schedule_notifier import schedule_reminder_loop
from app.services.seed import seed_initial_data
from app.services.ws_manager import ws_manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Never seed fake demo users in production!
        include_demo = settings.SEED_DEMO_DATA and not settings.is_production
        seed_initial_data(db, include_demo_users=include_demo)
    finally:
        db.close()
    reminder_task = asyncio.create_task(schedule_reminder_loop())
    try:
        yield
    finally:
        reminder_task.cancel()
        try:
            await reminder_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "GoTaungoo Transportation Booking API — Supporting Taxi, Motorcycle Taxi, "
        "and Three-Wheeler bookings across Taungoo with Smart Auto-Reassign Matching, "
        "Role-based JWT Auth, WebSocket Real-time Notifications, and Transactional Locks."
    ),
    docs_url="/docs" if settings.ENABLE_DOCS else None,
    redoc_url="/redoc" if settings.ENABLE_DOCS else None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=(
        r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$"
        if not settings.is_production
        else None
    ),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if settings.FORCE_HTTPS_HEADERS or settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_: Request, exc: RequestValidationError):
    errors = []
    for err in exc.errors():
        loc = " -> ".join(str(x) for x in err.get("loc", []))
        errors.append(f"{loc}: {err.get('msg')}")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": "; ".join(errors) or "Validation error", "errors": exc.errors()},
    )


@app.exception_handler(IntegrityError)
async def integrity_exception_handler(_: Request, __: IntegrityError):
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": "A database constraint conflict occurred (e.g., duplicate record)."},
    )


@app.get("/api/health", tags=["Health"])
def health_check():
    db_ok = check_db_connection()
    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "database": "connected" if db_ok else "disconnected",
        "ws_active_users": ws_manager.active_user_count(),
    }


app.include_router(auth.router, prefix="/api")
app.include_router(customer.router, prefix="/api")
app.include_router(booking.router, prefix="/api")
app.include_router(driver.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(safety.router, prefix="/api")
app.include_router(documents.router, prefix="/api")
app.include_router(ws.router, prefix="/api")

# Public photos only (profile avatars & vehicle photos). Private docs are served via /api/documents/{filename}.
uploads_path = Path(__file__).resolve().parents[1] / "uploads"
uploads_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_path)), name="uploads")
