from fastapi import Request
from fastapi.responses import JSONResponse
from dataclasses import dataclass


@dataclass
class UserContext:
    user_id: int | None
    user_uuid: str | None
    role: str | None
    puskesmas_id: int | None
    posyandu_id: int | None


class AppError(Exception):
    def __init__(self, status_code: int, message: str, code: str = "APP_ERROR", errors=None):
        self.status_code = status_code
        self.message = message
        self.code = code
        self.errors = errors
        super().__init__(message)


def envelope_success(message: str, data=None, status_code: int = 200, meta=None) -> JSONResponse:
    content = {"success": True, "message": message, "data": data, "errors": None}
    if meta is not None:
        content["meta"] = meta
    return JSONResponse(status_code=status_code, content=content)


def get_user_context(request: Request) -> UserContext:
    uid = request.headers.get("x-user-id")
    pk_id = request.headers.get("x-puskesmas-id")
    py_id = request.headers.get("x-posyandu-id")
    return UserContext(
        user_id=int(uid) if uid and uid.isdigit() else None,
        user_uuid=request.headers.get("x-user-uuid") or None,
        role=request.headers.get("x-user-role") or None,
        puskesmas_id=int(pk_id) if pk_id and pk_id.isdigit() else None,
        posyandu_id=int(py_id) if py_id and py_id.isdigit() else None,
    )
