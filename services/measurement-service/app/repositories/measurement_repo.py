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
        elif type(v).__name__ == "Decimal":
            out[k] = float(v)
        elif type(v).__name__ == "timedelta":
            total_sec = int(v.total_seconds())
            h, rem = divmod(total_sec, 3600)
            m, s = divmod(rem, 60)
            out[k] = f"{h:02d}:{m:02d}:{s:02d}"
        else:
            out[k] = v
    return out


# ---------------- SCHEDULES (FR-04) ----------------
def find_posyandu_by_uuid(posyandu_uuid: str) -> dict | None:
    with db_cursor() as (cur, _):
        cur.execute(
            "SELECT id, uuid, puskesmas_id, nama_posyandu FROM posyandu WHERE uuid = %s AND deleted_at IS NULL LIMIT 1",
            (posyandu_uuid,),
        )
        return cur.fetchone()


def list_schedules(
    posyandu_id: int | None = None,
    puskesmas_id: int | None = None,
    posyandu_uuid: str | None = None,
    search: str | None = None,
    page: int | None = None,
    limit: int | None = None,
) -> tuple[list[dict], dict | None]:
    from_where = """
        FROM jadwal_posyandu j
        JOIN posyandu py ON py.id = j.posyandu_id
        WHERE 1=1
    """
    params = []
    if posyandu_id:
        from_where += " AND j.posyandu_id = %s"
        params.append(posyandu_id)
    if puskesmas_id:
        from_where += " AND py.puskesmas_id = %s"
        params.append(puskesmas_id)
    if posyandu_uuid:
        from_where += " AND py.uuid = %s"
        params.append(posyandu_uuid)
    if search:
        from_where += " AND (j.judul_kegiatan LIKE %s OR j.lokasi_detail LIKE %s)"
        like = f"%{search}%"
        params.extend([like, like])
    order_by = " ORDER BY j.tanggal_kegiatan DESC, j.waktu_mulai ASC"

    with db_cursor() as (cur, _):
        if page is None and limit is None:
            cur.execute(
                f"SELECT j.*, py.uuid AS posyandu_uuid, py.nama_posyandu, py.puskesmas_id {from_where} {order_by}",
                tuple(params),
            )
            return [_serialize_row(r) for r in cur.fetchall()], None

        p = max(1, page or 1)
        l = min(100, max(1, limit or 10))
        offset = (p - 1) * l
        cur.execute(f"SELECT COUNT(*) AS total {from_where}", tuple(params))
        total = int(cur.fetchone()["total"])
        cur.execute(
            f"SELECT j.*, py.uuid AS posyandu_uuid, py.nama_posyandu, py.puskesmas_id {from_where} {order_by} LIMIT %s OFFSET %s",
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


def find_schedule_by_uuid(uuid: str) -> dict | None:
    with db_cursor() as (cur, _):
        cur.execute(
            """SELECT j.*, py.uuid AS posyandu_uuid, py.nama_posyandu, py.puskesmas_id
               FROM jadwal_posyandu j JOIN posyandu py ON py.id = j.posyandu_id
               WHERE j.uuid = %s LIMIT 1""",
            (uuid,),
        )
        return _serialize_row(cur.fetchone())


def create_schedule(data: dict) -> dict:
    with db_cursor() as (cur, _):
        cur.execute(
            """INSERT INTO jadwal_posyandu
               (uuid, posyandu_id, dibuat_oleh_id, judul_kegiatan, tanggal_kegiatan,
                waktu_mulai, waktu_selesai, lokasi_detail, keterangan, status)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                data["uuid"],
                data["posyandu_id"],
                data["dibuat_oleh_id"],
                data["judul_kegiatan"],
                data["tanggal_kegiatan"],
                data["waktu_mulai"],
                data["waktu_selesai"],
                data.get("lokasi_detail"),
                data.get("keterangan"),
                data.get("status", "terjadwal"),
            ),
        )
    return find_schedule_by_uuid(data["uuid"])


def update_schedule(uuid: str, fields: dict) -> dict | None:
    if not fields:
        return find_schedule_by_uuid(uuid)
    allowed = [
        "judul_kegiatan",
        "tanggal_kegiatan",
        "waktu_mulai",
        "waktu_selesai",
        "lokasi_detail",
        "keterangan",
        "status",
    ]
    updates = []
    params = []
    for k in allowed:
        if k in fields and fields[k] is not None:
            updates.append(f"{k} = %s")
            params.append(fields[k])
    if not updates:
        return find_schedule_by_uuid(uuid)
    params.append(uuid)
    with db_cursor() as (cur, _):
        cur.execute(f"UPDATE jadwal_posyandu SET {', '.join(updates)} WHERE uuid = %s", tuple(params))
    return find_schedule_by_uuid(uuid)


# ---------------- MEASUREMENTS (FR-05, FR-07) ----------------
def create_measurement(data: dict) -> dict:
    with db_cursor() as (cur, _):
        cur.execute(
            """INSERT INTO pengukuran_balita
               (uuid, balita_id, posyandu_id, jadwal_id, kader_id, tanggal_ukur,
                usia_bulan, berat_badan_kg, tinggi_badan_cm, cara_ukur,
                z_score_bb_u, z_score_tb_u, z_score_bb_tb,
                status_gizi_bb_u, status_gizi_tb_u, status_gizi_bb_tb, catatan_kader)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                data["uuid"],
                data["balita_id"],
                data["posyandu_id"],
                data.get("jadwal_id"),
                data["kader_id"],
                data["tanggal_ukur"],
                data["usia_bulan"],
                data["berat_badan_kg"],
                data["tinggi_badan_cm"],
                data.get("cara_ukur", "berdiri"),
                data["z_score_bb_u"],
                data["z_score_tb_u"],
                data["z_score_bb_tb"],
                data["status_gizi_bb_u"],
                data["status_gizi_tb_u"],
                data["status_gizi_bb_tb"],
                data.get("catatan_kader"),
            ),
        )
    return find_measurement_by_uuid(data["uuid"])


def find_measurement_by_uuid(uuid: str) -> dict | None:
    with db_cursor() as (cur, _):
        cur.execute("SELECT * FROM pengukuran_balita WHERE uuid = %s AND deleted_at IS NULL LIMIT 1", (uuid,))
        return _serialize_row(cur.fetchone())


def find_latest_measurement_by_balita_uuid(balita_uuid: str) -> dict | None:
    with db_cursor() as (cur, _):
        cur.execute(
            """SELECT p.* FROM pengukuran_balita p
               JOIN balita b ON b.id = p.balita_id
               WHERE b.uuid = %s AND p.deleted_at IS NULL
               ORDER BY p.tanggal_ukur DESC, p.id DESC LIMIT 1""",
            (balita_uuid,),
        )
        return _serialize_row(cur.fetchone())


def get_kms_history(balita_id: int) -> list[dict]:
    with db_cursor() as (cur, _):
        cur.execute(
            """SELECT uuid, tanggal_ukur, usia_bulan, berat_badan_kg, tinggi_badan_cm,
                      cara_ukur, z_score_bb_u, z_score_tb_u, z_score_bb_tb,
                      status_gizi_bb_u, status_gizi_tb_u, status_gizi_bb_tb, catatan_kader, created_at
               FROM pengukuran_balita
               WHERE balita_id = %s AND deleted_at IS NULL
               ORDER BY tanggal_ukur ASC, id ASC""",
            (balita_id,),
        )
        return [_serialize_row(r) for r in cur.fetchall()]


# ---------------- SIMULATIONS (FR-06 Self-Assessment) ----------------
def find_balita_id_by_uuid(balita_uuid: str) -> int | None:
    with db_cursor() as (cur, _):
        cur.execute("SELECT id FROM balita WHERE uuid = %s AND deleted_at IS NULL LIMIT 1", (balita_uuid,))
        row = cur.fetchone()
        return row["id"] if row else None


def save_simulation(data: dict) -> dict:
    with db_cursor() as (cur, _):
        cur.execute(
            """INSERT INTO riwayat_simulasi_gizi
               (uuid, user_id, balita_id, jenis_kelamin, tanggal_lahir, tanggal_simulasi,
                usia_bulan, berat_badan_kg, tinggi_badan_cm,
                hasil_status_bb_u, hasil_status_tb_u, hasil_status_bb_tb)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                data["uuid"],
                data["user_id"],
                data.get("balita_id"),
                data["jenis_kelamin"],
                data["tanggal_lahir"],
                data["tanggal_simulasi"],
                data["usia_bulan"],
                data["berat_badan_kg"],
                data["tinggi_badan_cm"],
                data["hasil_status_bb_u"],
                data["hasil_status_tb_u"],
                data["hasil_status_bb_tb"],
            ),
        )
        cur.execute("SELECT * FROM riwayat_simulasi_gizi WHERE uuid = %s LIMIT 1", (data["uuid"],))
        return _serialize_row(cur.fetchone())


def list_simulations_by_user(
    user_id: int,
    page: int | None = None,
    limit: int | None = None,
) -> tuple[list[dict], dict | None]:
    base_select = "SELECT r.*, b.nama_balita"
    from_where = "FROM riwayat_simulasi_gizi r LEFT JOIN balita b ON b.id = r.balita_id WHERE r.user_id = %s"
    order_by = "ORDER BY r.created_at DESC"

    with db_cursor() as (cur, _):
        if page is None and limit is None:
            cur.execute(f"{base_select} {from_where} {order_by} LIMIT 50", (user_id,))
            return [_serialize_row(r) for r in cur.fetchall()], None

        p = max(1, page or 1)
        l = min(100, max(1, limit or 10))
        offset = (p - 1) * l
        cur.execute(f"SELECT COUNT(*) AS total {from_where}", (user_id,))
        total = int(cur.fetchone()["total"])
        cur.execute(f"{base_select} {from_where} {order_by} LIMIT %s OFFSET %s", (user_id, l, offset))
        rows = [_serialize_row(r) for r in cur.fetchall()]
        meta = {
            "page": p,
            "limit": l,
            "total": total,
            "total_pages": max(1, (total + l - 1) // l),
        }
        return rows, meta
