"""Шаблоны организатора."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Template, User
from app.schemas.template import TemplateIn, TemplatePatch
from app.storage.client import delete_template_logos


def create(db: Session, owner: User, data: TemplateIn) -> Template:
    """Создаёт шаблон, если отступы оставляют место для логотипа."""
    if data.padding_left + data.padding_right >= data.width or (
        data.padding_top + data.padding_bottom >= data.height
    ):
        raise AppError(422, "padding_too_large", "Охранные отступы не должны занимать всю плашку")
    if data.background_color is None and data.output_format == "jpg":
        raise AppError(422, "transparent_jpg", "Прозрачный фон недоступен для формата JPG")
    template = Template(owner_id=owner.id, **data.model_dump())
    template.upload_formats = list(dict.fromkeys(data.upload_formats))
    db.add(template)
    db.commit()
    return template


def list_owned(db: Session, owner: User) -> list[Template]:
    """Шаблоны организатора, новые сверху."""
    query = select(Template).where(Template.owner_id == owner.id)
    return list(db.scalars(query.order_by(Template.created_at.desc())))


def get_by_id(db: Session, template_id: str) -> Template:
    """Шаблон по идентификатору или ошибка 404."""
    template = db.get(Template, template_id)
    if template is None:
        raise AppError(404, "template_not_found", "Шаблон не найден")
    return template


def get_owned(db: Session, owner: User, template_id: str) -> Template:
    """Шаблон организатора; чужой выглядит как несуществующий."""
    template = get_by_id(db, template_id)
    if template.owner_id != owner.id:
        raise AppError(404, "template_not_found", "Шаблон не найден")
    return template


def update(db: Session, template: Template, patch: TemplatePatch) -> Template:
    """Применяет переданные изменения шаблона."""
    for field, value in patch.model_dump(exclude_none=True).items():
        setattr(template, field, value)
    db.commit()
    return template


def delete(db: Session, template: Template) -> None:
    """Удаляет шаблон и все его файлы в хранилище."""
    delete_template_logos(template.id)
    db.delete(template)
    db.commit()
