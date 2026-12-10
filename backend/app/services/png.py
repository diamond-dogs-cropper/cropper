"""Проверка, что загруженный файл действительно PNG."""

import struct
import zlib
from collections.abc import Iterator

from app.errors import AppError

SIGNATURE = b"\x89PNG\r\n\x1a\n"
CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
IHDR_LENGTH = 13

TRUNCATED = "файл обрезан"
BAD_CHECKSUM = "контрольная сумма куска не совпала"
TRAILING_DATA = "лишние данные после конца файла"
NO_SIGNATURE = "нет сигнатуры PNG"
NO_HEADER = "нет заголовка IHDR"
BAD_HEADER = "неверный заголовок"
BROKEN_PIXELS = "данные изображения повреждены"
BROKEN_OR_CUT_PIXELS = "данные изображения повреждены или обрезаны"


def invalid(reason: str) -> AppError:
    """Ошибка 422 с причиной, почему файл не PNG."""
    return AppError(422, "invalid_png", f"Некорректный PNG: {reason}")


def iter_chunks(data: bytes) -> Iterator[tuple[bytes, bytes]]:
    """Перебирает куски PNG и сверяет их контрольные суммы."""
    position = len(SIGNATURE)
    while True:
        if position + 12 > len(data):
            raise invalid(TRUNCATED)
        length, kind = struct.unpack(">I4s", data[position : position + 8])
        end = position + 8 + length
        if end + 4 > len(data):
            raise invalid(TRUNCATED)
        body = data[position + 8 : end]
        if struct.unpack(">I", data[end : end + 4])[0] != zlib.crc32(kind + body):
            raise invalid(BAD_CHECKSUM)
        position = end + 4
        yield kind, body
        if kind == b"IEND":
            break

    if position != len(data):
        raise invalid(TRAILING_DATA)


def read_size(data: bytes) -> tuple[int, int]:
    """Проверяет PNG целиком и возвращает его ширину и высоту."""
    if not data.startswith(SIGNATURE):
        raise invalid(NO_SIGNATURE)

    chunks = iter_chunks(data)
    kind, body = next(chunks)
    if kind != b"IHDR" or len(body) != IHDR_LENGTH:
        raise invalid(NO_HEADER)
    header = struct.unpack(">IIBBBBB", body)
    compressed = b"".join(chunk for name, chunk in chunks if name == b"IDAT")
    check_pixels(header, compressed)
    return header[0], header[1]


def pixel_limits(header: tuple[int, ...]) -> tuple[int, int, bool]:
    """Сколько байт пикселей ожидать по заголовку и сколько допустимо распаковать."""
    width, height, depth, color, compression, filtering, interlace = header
    if not (width and height and color in CHANNELS and compression == 0 and filtering == 0):
        raise invalid(BAD_HEADER)
    if interlace not in (0, 1):
        raise invalid(BAD_HEADER)

    row_bytes = (width * CHANNELS[color] * depth + 7) // 8
    expected = height * (row_bytes + 1)
    limit = 2 * height * (width * 8 + 1) if interlace else expected
    return expected, limit, bool(interlace)


def check_pixels(header: tuple[int, ...], compressed: bytes) -> None:
    """Распаковывает данные пикселей с лимитом, чтобы не попасться на zip-бомбу."""
    expected, limit, interlaced = pixel_limits(header)

    inflater = zlib.decompressobj()
    try:
        raw = inflater.decompress(compressed, limit + 1)
    except zlib.error as error:
        raise invalid(BROKEN_PIXELS) from error
    unfinished = not inflater.eof or inflater.unconsumed_tail or inflater.unused_data
    if unfinished or len(raw) > limit or (not interlaced and len(raw) != expected):
        raise invalid(BROKEN_OR_CUT_PIXELS)
