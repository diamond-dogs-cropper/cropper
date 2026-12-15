"""Проверка загруженного PNG: структура, размер, пиксели и защита от zip-бомбы."""

import io
import struct
import zlib

import pytest
from PIL import Image

from app.errors import AppError
from app.services import png
from tests.helpers import HEIGHT, WIDTH, png_bytes

SIZE = (WIDTH, HEIGHT)
RGBA = 6
PALETTE = 3


def chunk(kind: bytes, body: bytes) -> bytes:
    """Кусок PNG с длиной и контрольной суммой."""
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def header(
    size: tuple[int, int] = SIZE, *, color: int = RGBA, compression: int = 0, interlace: int = 0
) -> bytes:
    """Кусок IHDR с заданными полями."""
    body = struct.pack(">IIBBBBB", *size, 8, color, compression, 0, interlace)
    return chunk(b"IHDR", body)


def rows(width: int = WIDTH, height: int = HEIGHT, channels: int = 4) -> bytes:
    """Несжатые строки пикселей: байт фильтра и сами пиксели."""
    return (b"\x00" + b"\x7f" * width * channels) * height


def build(*chunks: bytes) -> bytes:
    """PNG из сигнатуры и кусков."""
    return png.SIGNATURE + b"".join(chunks)


def valid(pixels: bytes | None = None, *, head: bytes | None = None) -> bytes:
    """Правильный PNG, в котором можно подменить заголовок или сжатые пиксели."""
    data = zlib.compress(rows()) if pixels is None else pixels
    return build(head or header(), chunk(b"IDAT", data), chunk(b"IEND", b""))


def reason(data: bytes) -> str:
    """Текст ошибки проверки PNG."""
    with pytest.raises(AppError) as error:
        png.check(data, SIZE)
    assert error.value.status_code == 422
    return error.value.message


def test_accepts_pillow_png() -> None:
    """PNG, сохранённый Pillow, проходит проверку."""
    png.check(png_bytes(), SIZE)


def test_accepts_handmade_png() -> None:
    """Собранный вручную PNG тоже проходит."""
    png.check(valid(), SIZE)


def test_accepts_interlaced_png() -> None:
    """PNG с чересстрочной развёрткой проходит."""
    buffer = io.BytesIO()
    Image.new("RGB", SIZE, (1, 2, 3)).save(buffer, "PNG", interlace=1)

    png.check(buffer.getvalue(), SIZE)


def test_accepts_palette_png() -> None:
    """PNG с палитрой проходит, если палитра есть."""
    buffer = io.BytesIO()
    Image.new("P", SIZE, 1).save(buffer, "PNG")

    png.check(buffer.getvalue(), SIZE)


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"GIF89a", png.NO_SIGNATURE),
        (png.SIGNATURE + b"\x00\x00", png.TRUNCATED),
        (png.SIGNATURE + struct.pack(">I", 100) + b"IHDR" + b"\x00" * 10, png.TRUNCATED),
        (build(header()[:-1] + b"\x00"), png.BAD_CHECKSUM),
        (valid() + b"junk", png.TRAILING_DATA),
        (build(chunk(b"tEXt", b"x"), chunk(b"IEND", b"")), png.NO_HEADER),
        (build(chunk(b"IHDR", b"\x00" * 12), chunk(b"IEND", b"")), png.NO_HEADER),
        (build(header(), chunk(b"IDAT", zlib.compress(rows()))), png.TRUNCATED),
    ],
)
def test_rejects_broken_structure(data: bytes, message: str) -> None:
    """Сломанная структура файла отклоняется с причиной."""
    assert reason(data) == f"Некорректный PNG: {message}"


def test_rejects_wrong_size() -> None:
    """Размер сверяется по заголовку, до распаковки пикселей."""
    data = valid(b"not even zlib", head=header((WIDTH, WIDTH)))

    with pytest.raises(AppError) as error:
        png.check(data, SIZE)

    assert error.value.code == "wrong_size"


@pytest.mark.parametrize(
    "head",
    [header(color=5), header(compression=1), header(interlace=2)],
)
def test_rejects_bad_header(head: bytes) -> None:
    """Неизвестный тип цвета, сжатия или развёртки отклоняется."""
    assert reason(valid(head=head)) == f"Некорректный PNG: {png.BAD_HEADER}"


def test_rejects_palette_without_plte() -> None:
    """PNG с палитрой без куска PLTE отклоняется."""
    data = valid(zlib.compress(rows(channels=1)), head=header(color=PALETTE))

    assert reason(data) == f"Некорректный PNG: {png.NO_PALETTE}"


@pytest.mark.parametrize(
    ("pixels", "message"),
    [
        (b"not zlib at all", png.BROKEN_PIXELS),
        (zlib.compress(rows())[:-10], png.BROKEN_OR_CUT_PIXELS),
        (zlib.compress(rows()) + b"tail", png.BROKEN_OR_CUT_PIXELS),
        (zlib.compress(rows(height=HEIGHT - 1)), png.BROKEN_OR_CUT_PIXELS),
        (zlib.compress(rows(height=HEIGHT + 1)), png.BROKEN_OR_CUT_PIXELS),
        (zlib.compress(b"\x00" * 50_000_000), png.BROKEN_OR_CUT_PIXELS),
        (zlib.compress(rows().replace(b"\x00\x7f", b"\x09\x7f")), png.BROKEN_PIXELS),
    ],
)
def test_rejects_broken_pixels(pixels: bytes, message: str) -> None:
    """Повреждённые, обрезанные, лишние и раздутые пиксели отклоняются."""
    assert reason(valid(pixels)) == f"Некорректный PNG: {message}"


def test_wrong_size_message() -> None:
    """Текст ошибки размера называет ожидаемый и полученный размер."""
    error = png.wrong_size((100, 50), (10, 5))

    assert error.message == "Размер плашки должен быть 100×50 px, получено 10×5 px"
