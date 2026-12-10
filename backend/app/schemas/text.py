"""Общие проверки строк в схемах."""

import re

from pydantic import AfterValidator

CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


def to_single_line(value: str) -> str:
    """Склеивает строку в одну: управляющие символы и лишние пробелы — в один пробел."""
    return " ".join(CONTROL_CHARS.sub(" ", value).split())


# Название попадает в тему письма и имя файла, где перевод строки ломает отправку.
SINGLE_LINE = AfterValidator(to_single_line)
