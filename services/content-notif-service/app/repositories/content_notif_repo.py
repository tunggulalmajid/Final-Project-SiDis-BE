from ..core.db import db_cursor


def _serialize_row(row: dict | None) -> dict | None:
    if not row:
        return None
    out = {}
    for k, v in row.items():
        if hasattr(v, "isoformat"):
            out[k] = v.isoformat()
        elif isinstance(v, (bytes, bytearray)):
            out[k] = v.decode()
        else:
            out[k] = v
    return out


# ---------------- ARTICLES (FR-10, FR-11) ----------------
def list_articles(
    only_published: bool = True,
    kategori: str | None = None,
    search: str | None = None,
    page: int | None = None,
    limit: int | None = None,
) -> tuple[list[dict], dict | None]:
    from_where = """
        FROM artikel_edukasi a
        JOIN users u ON u.id = a.penulis_id
        WHERE a.deleted_at IS NULL
    """
    params = []
    if only_published:
        from_where += " AND a.status_publikasi = 'published'"
    if kategori:
        from_where += " AND a.kategori = %s"
        params.append(kategori)
    if search:
        from_where += " AND (a.judul LIKE %s OR a.ringkasan LIKE %s)"
        like = f"%{search}%"
        params.extend([like, like])

    base_select = """
        SELECT a.id, a.uuid, a.penulis_id, u.nama_lengkap AS nama_penulis,
               a.judul, a.slug, a.kategori, a.ringkasan, a.thumbnail_url,
               a.status_publikasi, a.published_at, a.created_at, a.updated_at
    """
    order_by = " ORDER BY COALESCE(a.published_at, a.created_at) DESC"

    with db_cursor() as (cur, _):
        if page is None and limit is None:
            cur.execute(f"{base_select} {from_where} {order_by}", tuple(params))
            return [_serialize_row(r) for r in cur.fetchall()], None

        p = max(1, page or 1)
        l = min(100, max(1, limit or 10))
        offset = (p - 1) * l
        cur.execute(f"SELECT COUNT(*) AS total {from_where}", tuple(params))
        total = int(cur.fetchone()["total"])
        cur.execute(
            f"{base_select} {from_where} {order_by} LIMIT %s OFFSET %s",
            tuple([*params, l, offset]),
        )
        rows = [_serialize_row(r) for r in cur.fetchall()]
        meta = {
            "page": p,
            "limit": l,
            "total": total,
            "total_pages": max(1, (total + l - 1) // l),
        }
        return rows, meta


def find_article_by_slug_or_uuid(slug_or_uuid: str, only_published: bool = True) -> dict | None:
    sql = """
        SELECT a.*, u.nama_lengkap AS nama_penulis
        FROM artikel_edukasi a
        JOIN users u ON u.id = a.penulis_id
        WHERE (a.slug = %s OR a.uuid = %s) AND a.deleted_at IS NULL
    """
    if only_published:
        sql += " AND a.status_publikasi = 'published'"
    sql += " LIMIT 1"
    with db_cursor() as (cur, _):
        cur.execute(sql, (slug_or_uuid, slug_or_uuid))
        return _serialize_row(cur.fetchone())


def create_article(data: dict) -> dict:
    with db_cursor() as (cur, _):
        cur.execute(
            """INSERT INTO artikel_edukasi
               (uuid, penulis_id, judul, slug, kategori, ringkasan, konten, thumbnail_url, status_publikasi, published_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, IF(%s = 'published', NOW(), NULL))""",
            (
                data["uuid"],
                data["penulis_id"],
                data["judul"],
                data["slug"],
                data["kategori"],
                data.get("ringkasan"),
                data["konten"],
                data.get("thumbnail_url"),
                data["status_publikasi"],
                data["status_publikasi"],
            ),
        )
    return find_article_by_slug_or_uuid(data["uuid"], only_published=False)


def update_article(slug_or_uuid: str, fields: dict) -> dict | None:
    existing = find_article_by_slug_or_uuid(slug_or_uuid, only_published=False)
    if not existing:
        return None
    allowed = ["judul", "kategori", "ringkasan", "konten", "thumbnail_url", "status_publikasi"]
    updates = []
    params = []
    for k in allowed:
        if k in fields and fields[k] is not None:
            updates.append(f"{k} = %s")
            params.append(fields[k])
    if fields.get("status_publikasi") == "published" and not existing.get("published_at"):
        updates.append("published_at = NOW()")
    if updates:
        params.append(existing["uuid"])
        with db_cursor() as (cur, _):
            cur.execute(f"UPDATE artikel_edukasi SET {', '.join(updates)} WHERE uuid = %s", tuple(params))
    return find_article_by_slug_or_uuid(existing["uuid"], only_published=False)


def soft_delete_article(slug_or_uuid: str) -> bool:
    with db_cursor() as (cur, _):
        cur.execute(
            "UPDATE artikel_edukasi SET deleted_at = NOW() WHERE (uuid = %s OR slug = %s) AND deleted_at IS NULL",
            (slug_or_uuid, slug_or_uuid),
        )
        return cur.rowcount > 0


# ---------------- NOTIFICATIONS (FR-12) ----------------
def list_notifications(user_id: int) -> dict:
    with db_cursor() as (cur, _):
        cur.execute(
            "SELECT * FROM notifikasi WHERE penerima_id = %s ORDER BY created_at DESC LIMIT 50",
            (user_id,),
        )
        items = [_serialize_row(r) for r in cur.fetchall()]
        cur.execute(
            "SELECT COUNT(*) AS unread_count FROM notifikasi WHERE penerima_id = %s AND is_read = FALSE",
            (user_id,),
        )
        unread = cur.fetchone()["unread_count"]
        return {"unread_count": int(unread), "items": items}


def mark_notification_read(uuid: str, user_id: int) -> bool:
    with db_cursor() as (cur, _):
        cur.execute(
            "UPDATE notifikasi SET is_read = TRUE, read_at = NOW() WHERE uuid = %s AND penerima_id = %s",
            (uuid, user_id),
        )
        return cur.rowcount > 0


def mark_all_notifications_read(user_id: int) -> int:
    with db_cursor() as (cur, _):
        cur.execute(
            "UPDATE notifikasi SET is_read = TRUE, read_at = NOW() WHERE penerima_id = %s AND is_read = FALSE",
            (user_id,),
        )
        return cur.rowcount


def process_event_idempotently(event_id: str, event_type: str, notifications_to_insert: list[dict]) -> bool:
    """
    NFR-03: Check processed_events and insert notifications atomically in one transaction.
    Returns True if processed now, False if already processed (duplicate).
    """
    with db_cursor() as (cur, _):
        cur.execute("SELECT event_id FROM processed_events WHERE event_id = %s LIMIT 1", (event_id,))
        if cur.fetchone():
            return False

        cur.execute(
            "INSERT INTO processed_events (event_id, event_type, consumer_service) VALUES (%s, %s, %s)",
            (event_id, event_type, "content-notif-service"),
        )

        for n in notifications_to_insert:
            cur.execute(
                """INSERT INTO notifikasi (uuid, penerima_id, judul, pesan, tipe_notifikasi, referensi_uuid, is_read)
                   VALUES (%s, %s, %s, %s, %s, %s, FALSE)""",
                (
                    n["uuid"],
                    n["penerima_id"],
                    n["judul"],
                    n["pesan"],
                    n["tipe_notifikasi"],
                    n.get("referensi_uuid"),
                ),
            )
        return True
