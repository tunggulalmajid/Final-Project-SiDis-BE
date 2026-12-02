import threading
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .core.config import settings
from .core.consul import register_consul, deregister_consul
from .core.db import get_connection
from .core.responses import AppError
from .consumers.event_consumer import start_consumer_thread
from .api.routes import router

_stop_event = threading.Event()


@asynccontextmanager
async def lifespan(app: FastAPI):
    register_consul()
    start_consumer_thread(_stop_event)
    yield
    _stop_event.set()
    deregister_consul()


app = FastAPI(title="content-notif-service", version="1.0.0", lifespan=lifespan)


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "message": exc.message,
            "data": None,
            "errors": exc.errors or [{"code": exc.code, "detail": exc.message}],
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "message": "Validasi input gagal.",
            "data": None,
            "errors": [{"code": "VALIDATION_ERROR", "detail": str(e)} for e in exc.errors()],
        },
    )


@app.get("/health")
def health():
    try:
        conn = get_connection()
        conn.close()
        return {
            "success": True,
            "message": "content-notif-service healthy",
            "data": {"service": settings.SERVICE_NAME},
            "errors": None,
        }
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={
                "success": False,
                "message": "Database unhealthy",
                "data": None,
                "errors": [{"code": "DB_UNHEALTHY", "detail": str(exc)}],
            },
        )


app.include_router(router)
