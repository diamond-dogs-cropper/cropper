"""Перевод готового PNG в формат шаблона."""

import io

from PIL import Image

from app.services import images
from tests.helpers import png_bytes

TRANSPARENT = (0, 0, 0, 0)


def open_image(data: bytes) -> Image.Image:
    """Картинка из байтов."""
    return Image.open(io.BytesIO(data))


def test_png_is_returned_as_is() -> None:
    """PNG отдаётся без перекодирования."""
    data = png_bytes()

    assert images.convert(data, "png", None) is data


def test_jpg_uses_background() -> None:
    """Прозрачные места JPG заливаются цветом фона."""
    result = open_image(images.convert(png_bytes(color=TRANSPARENT), "jpg", "#00FF00"))

    assert result.format == "JPEG"
    red, green, blue = result.getpixel((5, 5))  # type: ignore[misc]
    assert (red < 10, green > 245, blue < 10) == (True, True, True)


def test_jpg_without_background_is_white() -> None:
    """Без цвета фона под JPG подкладывается белый."""
    result = open_image(images.convert(png_bytes(color=TRANSPARENT), "jpg", None))

    assert min(result.getpixel((5, 5))) > 245  # type: ignore[arg-type]


def test_webp_keeps_transparency() -> None:
    """WebP сохраняет прозрачность."""
    result = open_image(images.convert(png_bytes(color=TRANSPARENT), "webp", "#00FF00"))

    assert result.format == "WEBP"
    assert result.getpixel((5, 5))[3] == 0  # type: ignore[index]


def test_media_types() -> None:
    """У каждого формата выдачи есть MIME-тип."""
    assert images.MEDIA_TYPES == {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
