"""Проверка, что загруженный файл действительно PNG."""

import io
import struct
import zlib
from collections.abc import Iterator

from PIL import Image

from app.errors import AppError

SIGNATURE = b"\x89PNG\r\n\x1a\n"
CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
PALETTE = 3
IHDR_LENGTH = 13
INFLATE_BLOCK = 1024 * 1024

TRUNCATED = "файл обрезан"
BAD_CHECKSUM = "контрольная сумма куска не совпала"
TRAILING_DATA = "лишние данные после конца файла"
NO_SIGNATURE = "нет сигнатуры PNG"
NO_HEADER = "нет заголовка IHDR"
BAD_HEADER = "неверный заголовок"
NO_PALETTE = "нет палитры PLTE"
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


def check(data: bytes, size: tuple[int, int]) -> None:
    """Проверяет PNG целиком; размер сверяет до распаковки пикселей."""
    if not data.startswith(SIGNATURE):
        raise invalid(NO_SIGNATURE)

    chunks = iter_chunks(data)
    kind, body = next(chunks)
    if kind != b"IHDR" or len(body) != IHDR_LENGTH:
        raise invalid(NO_HEADER)
    header = struct.unpack(">IIBBBBB", body)
    # Размер из заголовка задаёт лимит распаковки, поэтому чужой размер отсекаем сразу.
    if header[:2] != size:
        raise wrong_size(size, header[:2])

    rest = list(chunks)
    if header[3] == PALETTE and b"PLTE" not in (name for name, _ in rest):
        raise invalid(NO_PALETTE)
    check_pixels(header, b"".join(chunk for name, chunk in rest if name == b"IDAT"))
    check_decodes(data)


def wrong_size(expected: tuple[int, ...], actual: tuple[int, ...]) -> AppError:
    """Ошибка 422, если размер PNG не совпал с размером плашки."""
    return AppError(
        422,
        "wrong_size",
        f"Размер плашки должен быть {expected[0]}×{expected[1]} px, "
        f"получено {actual[0]}×{actual[1]} px",
    )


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
    """Сверяет объём пикселей с заголовком, распаковывая с лимитом против zip-бомбы."""
    expected, limit, interlaced = pixel_limits(header)
    size = inflated_size(compressed, limit)
    if size > limit or (not interlaced and size != expected):
        raise invalid(BROKEN_OR_CUT_PIXELS)


def inflated_size(compressed: bytes, limit: int) -> int:
    """Размер распакованных данных: распаковывает кусками и не держит их в памяти."""
    inflater = zlib.decompressobj()
    size = 0
    pending = compressed
    try:
        while size <= limit and not inflater.eof:
            block = inflater.decompress(pending, INFLATE_BLOCK)
            pending = inflater.unconsumed_tail
            if not block and not pending:
                break
            size += len(block)
    except zlib.error as error:
        raise invalid(BROKEN_PIXELS) from error
    if not inflater.eof or inflater.unused_data:
        raise invalid(BROKEN_OR_CUT_PIXELS)
    return size


def check_decodes(data: bytes) -> None:
    """Открывает PNG через Pillow: файл, который нельзя прочитать, сломал бы выдачу и ZIP."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
    except (OSError, SyntaxError, ValueError) as error:
        raise invalid(BROKEN_PIXELS) from error
