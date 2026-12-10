"""Ошибки приложения и единый формат ответа с ошибкой."""

from http import HTTPStatus
from typing import cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException


class AppError(Exception):
    """Ошибка, которую API отдаёт клиенту как есть: статус, код и текст."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        """Запоминает HTTP-статус, машинный код и текст для пользователя."""
        self.status_code = status_code
        self.code = code
        self.message = message


def error_response(
    status_code: int, code: str, message: str, details: list[dict[str, str]] | None = None
) -> JSONResponse:
    """JSON-ответ с кодом ошибки, текстом и деталями по полям."""
    body: dict[str, object] = {"code": code, "message": message}
    if details:
        body["details"] = details
    return JSONResponse(body, status_code=status_code)


# Starlette передаёт обработчику Exception, поэтому сужаем тип внутри.
def handle_app_error(_request: Request, exc: Exception) -> JSONResponse:
    """Превращает AppError в ответ."""
    error = cast("AppError", exc)
    return error_response(error.status_code, error.code, error.message)


def handle_http_error(_request: Request, exc: Exception) -> JSONResponse:
    """Отдаёт ошибки Starlette (404, 405 и другие) в общем формате."""
    error = cast("HTTPException", exc)
    status = HTTPStatus(error.status_code)
    return error_response(status, status.phrase.lower().replace(" ", "_"), str(error.detail))


def handle_validation_error(_request: Request, exc: Exception) -> JSONResponse:
    """Ошибки валидации запроса с перечнем неверных полей."""
    details: list[dict[str, str]] = [
        {"field": ".".join(str(part) for part in error["loc"]), "message": str(error["msg"])}
        for error in cast("RequestValidationError", exc).errors()
    ]
    return error_response(422, "validation_error", "Некорректные данные запроса", details)


def handle_unexpected_error(_request: Request, _exc: Exception) -> JSONResponse:
    """Любая непредвиденная ошибка как 500 без подробностей."""
    return error_response(500, "internal_error", "Внутренняя ошибка сервера")


def register_error_handlers(app: FastAPI) -> None:
    """Подключает обработчики ошибок к приложению."""
    app.add_exception_handler(AppError, handle_app_error)
    app.add_exception_handler(HTTPException, handle_http_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(Exception, handle_unexpected_error)
