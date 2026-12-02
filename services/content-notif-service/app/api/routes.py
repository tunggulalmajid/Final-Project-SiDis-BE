import re
import uuid
from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..core.responses import AppError, UserContext, envelope_success, get_user_context
from ..repositories import content_notif_repo

router = APIRouter()


class ArticleCreate(BaseModel):
    judul: str = Field(min_length=3, max_length=200)
    kategori: str = Field(pattern="^(gizi_balita|pencegahan_stunting|imunisasi|tumbuh_kembang|kesehatan_ibu)$")
    ringkasan: Optional[str] = Field(default=None, max_length=500)
    konten: str = Field(min_length=10)
    thumbnail_url: Optional[str] = None
    status_publikasi: str = Field(default="draft", pattern="^(draft|published|archived)$")


class ArticleUpdate(BaseModel):
    judul: Optional[str] = Field(default=None, min_length=3, max_length=200)
    kategori: Optional[str] = Field(default=None, pattern="^(gizi_balita|pencegahan_stunting|imunisasi|tumbuh_kembang|kesehatan_ibu)$")
    ringkasan: Optional[str] = Field(default=None, max_length=500)
    konten: Optional[str] = None
    thumbnail_url: Optional[str] = None
    status_publikasi: Optional[str] = Field(default=None, pattern="^(draft|published|archived)$")


def _slugify(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return f"{base}-{uuid.uuid4().hex[:6]}"


def _require_roles(ctx: UserContext, allowed: tuple[str, ...]):
    if not ctx.role:
        raise AppError(401, "Autentikasi diperlukan.", "UNAUTHORIZED")
    if ctx.role not in allowed:
        raise AppError(403, "Anda tidak memiliki hak akses untuk fitur ini.", "FORBIDDEN")


# ---------------- FR-10 & FR-11: ARTICLES ----------------
@router.get("/api/v1/articles")
def list_articles(
    kategori: Optional[str] = None,
    q: Optional[str] = None,
    ctx: UserContext = Depends(get_user_context),
):
    only_published = ctx.role not in ("admin", "puskesmas")
    rows = content_notif_repo.list_articles(only_published=only_published, kategori=kategori, search=q)
    return envelope_success("Daftar artikel edukasi berhasil diambil.", rows)


@router.get("/api/v1/articles/{slug_or_uuid}")
def get_article(slug_or_uuid: str, ctx: UserContext = Depends(get_user_context)):
    only_published = ctx.role not in ("admin", "puskesmas")
    article = content_notif_repo.find_article_by_slug_or_uuid(slug_or_uuid, only_published=only_published)
    if not article:
        raise AppError(404, "Artikel edukasi tidak ditemukan.", "ARTICLE_NOT_FOUND")
    return envelope_success("Detail artikel edukasi berhasil diambil.", article)


@router.post("/api/v1/articles")
def create_article(payload: ArticleCreate, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas"))
    created = content_notif_repo.create_article(
        {
            "uuid": str(uuid.uuid4()),
            "penulis_id": ctx.user_id,
            "judul": payload.judul,
            "slug": _slugify(payload.judul),
            "kategori": payload.kategori,
            "ringkasan": payload.ringkasan,
            "konten": payload.konten,
            "thumbnail_url": payload.thumbnail_url,
            "status_publikasi": payload.status_publikasi,
        }
    )
    return envelope_success("Artikel edukasi berhasil dibuat.", created, status_code=201)


@router.patch("/api/v1/articles/{slug_or_uuid}")
def update_article(slug_or_uuid: str, payload: ArticleUpdate, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas"))
    updated = content_notif_repo.update_article(slug_or_uuid, payload.model_dump(exclude_none=True))
    if not updated:
        raise AppError(404, "Artikel edukasi tidak ditemukan.", "ARTICLE_NOT_FOUND")
    return envelope_success("Artikel edukasi berhasil diperbarui.", updated)


@router.delete("/api/v1/articles/{slug_or_uuid}")
def delete_article(slug_or_uuid: str, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas"))
    deleted = content_notif_repo.soft_delete_article(slug_or_uuid)
    if not deleted:
        raise AppError(404, "Artikel edukasi tidak ditemukan.", "ARTICLE_NOT_FOUND")
    return envelope_success("Artikel edukasi berhasil dihapus.")


# ---------------- FR-12: NOTIFICATIONS ----------------
@router.get("/api/v1/notifications")
def list_notifications(ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas", "kader", "masyarakat"))
    data = content_notif_repo.list_notifications(ctx.user_id)
    return envelope_success("Daftar notifikasi berhasil diambil.", data)


@router.patch("/api/v1/notifications/read-all")
def read_all_notifications(ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas", "kader", "masyarakat"))
    count = content_notif_repo.mark_all_notifications_read(ctx.user_id)
    return envelope_success("Seluruh notifikasi ditandai sudah dibaca.", {"updated_count": count})


@router.patch("/api/v1/notifications/{notif_uuid}/read")
def read_notification(notif_uuid: str, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("admin", "puskesmas", "kader", "masyarakat"))
    ok = content_notif_repo.mark_notification_read(notif_uuid, ctx.user_id)
    if not ok:
        raise AppError(404, "Notifikasi tidak ditemukan.", "NOT_FOUND")
    return envelope_success("Notifikasi ditandai sudah dibaca.")
