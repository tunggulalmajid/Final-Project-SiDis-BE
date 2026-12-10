import uuid
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
import pymysql

from ..core.responses import AppError, UserContext, envelope_success, get_user_context
from ..core.redis_lock import acquire_measure_lock, release_measure_lock
from ..grpc_clients.master_client import get_balita_detail
from ..services.nutrition_calculator import calculate_nutrition_status
from ..repositories import measurement_repo
from ..events.publisher import publish_event

router = APIRouter()


class ScheduleCreate(BaseModel):
    posyandu_uuid: str
    judul_kegiatan: str = Field(min_length=3, max_length=150)
    tanggal_kegiatan: date
    waktu_mulai: str
    waktu_selesai: str
    lokasi_detail: Optional[str] = None
    keterangan: Optional[str] = None
    status: str = "terjadwal"


class ScheduleUpdate(BaseModel):
    judul_kegiatan: Optional[str] = None
    tanggal_kegiatan: Optional[date] = None
    waktu_mulai: Optional[str] = None
    waktu_selesai: Optional[str] = None
    lokasi_detail: Optional[str] = None
    keterangan: Optional[str] = None
    status: Optional[str] = None


class MeasurementCreate(BaseModel):
    balita_uuid: str
    jadwal_uuid: Optional[str] = None
    tanggal_ukur: date
    berat_badan_kg: float = Field(gt=0, le=60)
    tinggi_badan_cm: float = Field(gt=20, le=150)
    cara_ukur: str = Field(default="berdiri", pattern="^(berdiri|telentang)$")
    catatan_kader: Optional[str] = None


class NutritionCalcRequest(BaseModel):
    balita_uuid: Optional[str] = None
    jenis_kelamin: str = Field(pattern="^(L|P)$")
    tanggal_lahir: date
    tanggal_simulasi: Optional[date] = None
    berat_badan_kg: float = Field(gt=0, le=60)
    tinggi_badan_cm: float = Field(gt=20, le=150)
    simpan_riwayat: bool = True


def _require_roles(ctx: UserContext, allowed: tuple[str, ...]):
    if not ctx.role:
        raise AppError(401, "Autentikasi diperlukan.", "UNAUTHORIZED")
    if ctx.role not in allowed:
        raise AppError(403, "Anda tidak memiliki hak akses untuk fitur ini.", "FORBIDDEN")


# ---------------- FR-04: SCHEDULES ----------------
@router.get("/api/v1/schedules")
def list_schedules(
    posyandu_uuid: Optional[str] = None,
    q: Optional[str] = None,
    page: Optional[int] = None,
    limit: Optional[int] = None,
    ctx: UserContext = Depends(get_user_context),
):
    _require_roles(ctx, ("admin", "puskesmas", "kader", "masyarakat"))
    posyandu_id = ctx.posyandu_id if ctx.role in ("kader", "masyarakat") else None
    puskesmas_id = ctx.puskesmas_id if ctx.role == "puskesmas" else None
    rows, meta = measurement_repo.list_schedules(
        posyandu_id=posyandu_id,
        puskesmas_id=puskesmas_id,
        posyandu_uuid=posyandu_uuid or None,
        search=q.strip() if q else None,
        page=page,
        limit=limit,
    )
    return envelope_success("Daftar jadwal Posyandu berhasil diambil.", rows, meta=meta)


@router.post("/api/v1/schedules")
def create_schedule(payload: ScheduleCreate, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("kader", "puskesmas", "admin"))
    py = measurement_repo.find_posyandu_by_uuid(payload.posyandu_uuid)
    if not py:
        raise AppError(404, "Unit Posyandu tidak ditemukan.", "POSYANDU_NOT_FOUND")
    if ctx.role == "kader" and py["id"] != ctx.posyandu_id:
        raise AppError(403, "Kader hanya dapat membuat jadwal di Posyandu tempat bertugas.", "FORBIDDEN")
    if ctx.role == "puskesmas" and py["puskesmas_id"] != ctx.puskesmas_id:
        raise AppError(403, "Puskesmas hanya dapat membuat jadwal untuk Posyandu binaannya.", "FORBIDDEN")

    created = measurement_repo.create_schedule(
        {
            "uuid": str(uuid.uuid4()),
            "posyandu_id": py["id"],
            "dibuat_oleh_id": ctx.user_id,
            "judul_kegiatan": payload.judul_kegiatan,
            "tanggal_kegiatan": payload.tanggal_kegiatan.isoformat(),
            "waktu_mulai": payload.waktu_mulai,
            "waktu_selesai": payload.waktu_selesai,
            "lokasi_detail": payload.lokasi_detail,
            "keterangan": payload.keterangan,
            "status": payload.status,
        }
    )

    publish_event(
        "schedule.published",
        {
            "jadwal_uuid": created["uuid"],
            "posyandu_id": py["id"],
            "posyandu_uuid": py["uuid"],
            "nama_posyandu": py["nama_posyandu"],
            "judul_kegiatan": created["judul_kegiatan"],
            "tanggal_kegiatan": str(created["tanggal_kegiatan"]),
        },
    )
    return envelope_success("Jadwal Posyandu berhasil dibuat.", created, status_code=201)


@router.patch("/api/v1/schedules/{schedule_uuid}")
def update_schedule(schedule_uuid: str, payload: ScheduleUpdate, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("kader", "puskesmas", "admin"))
    existing = measurement_repo.find_schedule_by_uuid(schedule_uuid)
    if not existing:
        raise AppError(404, "Jadwal Posyandu tidak ditemukan.", "NOT_FOUND")
    if ctx.role == "kader" and existing["posyandu_id"] != ctx.posyandu_id:
        raise AppError(403, "Akses ditolak.", "FORBIDDEN")
    if ctx.role == "puskesmas" and existing["puskesmas_id"] != ctx.puskesmas_id:
        raise AppError(403, "Akses ditolak.", "FORBIDDEN")

    fields = payload.model_dump(exclude_none=True)
    if "tanggal_kegiatan" in fields:
        fields["tanggal_kegiatan"] = fields["tanggal_kegiatan"].isoformat()
    updated = measurement_repo.update_schedule(schedule_uuid, fields)
    return envelope_success("Jadwal Posyandu berhasil diperbarui.", updated)


# ---------------- FR-05 & FR-06: MEASUREMENTS ----------------
@router.post("/api/v1/measurements")
def record_measurement(payload: MeasurementCreate, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("kader", "admin"))
    tanggal_str = payload.tanggal_ukur.isoformat()

    # NFR-02: Redis Distributed Lock
    lock_token = acquire_measure_lock(payload.balita_uuid, tanggal_str, ttl_seconds=10)
    if not lock_token:
        raise AppError(
            409,
            "Pengukuran untuk balita dan tanggal ini sedang diproses oleh petugas lain.",
            "CONCURRENT_MEASUREMENT_LOCK",
        )

    try:
        balita = get_balita_detail(payload.balita_uuid)
        if ctx.role == "kader" and balita["posyandu_id"] != ctx.posyandu_id:
            raise AppError(403, "Kader hanya dapat mencatat pengukuran balita di Posyandu tempat bertugas.", "FORBIDDEN")

        jadwal_id = None
        if payload.jadwal_uuid:
            sched = measurement_repo.find_schedule_by_uuid(payload.jadwal_uuid)
            if not sched:
                raise AppError(404, "Jadwal Posyandu tidak ditemukan.", "SCHEDULE_NOT_FOUND")
            jadwal_id = sched["id"]

        birth_date = date.fromisoformat(balita["tanggal_lahir"])
        calc = calculate_nutrition_status(
            jenis_kelamin=balita["jenis_kelamin"],
            tanggal_lahir=birth_date,
            tanggal_ukur=payload.tanggal_ukur,
            berat_badan_kg=payload.berat_badan_kg,
            tinggi_badan_cm=payload.tinggi_badan_cm,
        )

        try:
            saved = measurement_repo.create_measurement(
                {
                    "uuid": str(uuid.uuid4()),
                    "balita_id": balita["id"],
                    "posyandu_id": balita["posyandu_id"],
                    "jadwal_id": jadwal_id,
                    "kader_id": ctx.user_id,
                    "tanggal_ukur": tanggal_str,
                    "usia_bulan": calc["usia_bulan"],
                    "berat_badan_kg": payload.berat_badan_kg,
                    "tinggi_badan_cm": payload.tinggi_badan_cm,
                    "cara_ukur": payload.cara_ukur,
                    "z_score_bb_u": calc["z_score_bb_u"],
                    "z_score_tb_u": calc["z_score_tb_u"],
                    "z_score_bb_tb": calc["z_score_bb_tb"],
                    "status_gizi_bb_u": calc["status_gizi_bb_u"],
                    "status_gizi_tb_u": calc["status_gizi_tb_u"],
                    "status_gizi_bb_tb": calc["status_gizi_bb_tb"],
                    "catatan_kader": payload.catatan_kader,
                }
            )
        except pymysql.err.IntegrityError:
            raise AppError(
                409,
                "Pengukuran resmi untuk balita ini pada tanggal yang sama sudah tercatat.",
                "DUPLICATE_MEASUREMENT",
            )

        publish_event(
            "measurement.recorded",
            {
                "balita_uuid": balita["balita_uuid"],
                "nama_balita": balita["nama_balita"],
                "orang_tua_id": balita["orang_tua_id"],
                "orang_tua_uuid": balita["orang_tua_uuid"],
                "pengukuran_uuid": saved["uuid"],
                "status_tb_u": calc["status_gizi_tb_u"],
                "status_bb_tb": calc["status_gizi_bb_tb"],
                "is_alert": calc["is_alert"],
            },
        )

        return envelope_success("Pengukuran balita dan kalkulasi status gizi berhasil disimpan.", saved, status_code=201)
    finally:
        release_measure_lock(payload.balita_uuid, tanggal_str, lock_token)


# ---------------- FR-06: SELF-ASSESSMENT CALCULATOR ----------------
@router.post("/api/v1/nutrition/calculate")
def simulate_nutrition(payload: NutritionCalcRequest, ctx: UserContext = Depends(get_user_context)):
    sim_date = payload.tanggal_simulasi or date.today()
    calc = calculate_nutrition_status(
        jenis_kelamin=payload.jenis_kelamin,
        tanggal_lahir=payload.tanggal_lahir,
        tanggal_ukur=sim_date,
        berat_badan_kg=payload.berat_badan_kg,
        tinggi_badan_cm=payload.tinggi_badan_cm,
    )

    saved = None
    if payload.simpan_riwayat and ctx.user_id:
        balita_id = None
        if payload.balita_uuid:
            balita_id = measurement_repo.find_balita_id_by_uuid(payload.balita_uuid)
        saved = measurement_repo.save_simulation(
            {
                "uuid": str(uuid.uuid4()),
                "user_id": ctx.user_id,
                "balita_id": balita_id,
                "jenis_kelamin": payload.jenis_kelamin,
                "tanggal_lahir": payload.tanggal_lahir.isoformat(),
                "tanggal_simulasi": sim_date.isoformat(),
                "usia_bulan": calc["usia_bulan"],
                "berat_badan_kg": payload.berat_badan_kg,
                "tinggi_badan_cm": payload.tinggi_badan_cm,
                "hasil_status_bb_u": calc["status_gizi_bb_u"],
                "hasil_status_tb_u": calc["status_gizi_tb_u"],
                "hasil_status_bb_tb": calc["status_gizi_bb_tb"],
            }
        )

    return envelope_success(
        "Kalkulasi status gizi mandiri berhasil.",
        {"kalkulasi": calc, "riwayat": saved},
    )


@router.get("/api/v1/nutrition/simulations")
def list_simulations(
    page: Optional[int] = None,
    limit: Optional[int] = None,
    ctx: UserContext = Depends(get_user_context),
):
    _require_roles(ctx, ("masyarakat", "kader", "puskesmas", "admin"))
    rows, meta = measurement_repo.list_simulations_by_user(ctx.user_id, page=page, limit=limit)
    return envelope_success("Riwayat simulasi gizi berhasil diambil.", rows, meta=meta)


# ---------------- FR-07: KMS DIGITAL ----------------
@router.get("/api/v1/measurements/balita/{balita_uuid}/kms")
def get_kms_digital(balita_uuid: str, ctx: UserContext = Depends(get_user_context)):
    _require_roles(ctx, ("masyarakat", "kader", "puskesmas", "admin"))
    balita = get_balita_detail(balita_uuid)

    if ctx.role == "masyarakat" and balita["orang_tua_id"] != ctx.user_id:
        raise AppError(403, "Masyarakat hanya dapat melihat KMS anak yang tertaut dengan akunnya.", "FORBIDDEN")
    if ctx.role == "kader" and balita["posyandu_id"] != ctx.posyandu_id:
        raise AppError(403, "Akses ditolak di luar wilayah Posyandu Anda.", "FORBIDDEN")
    if ctx.role == "puskesmas" and balita["puskesmas_id"] != ctx.puskesmas_id:
        raise AppError(403, "Akses ditolak di luar wilayah Puskesmas Anda.", "FORBIDDEN")

    history = measurement_repo.get_kms_history(balita["id"])
    return envelope_success(
        "Data KMS digital berhasil diambil.",
        {"balita": balita, "riwayat_pengukuran": history},
    )
