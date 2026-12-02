import json
import threading
import time
import uuid
import grpc
import pika

from ..core.config import settings
from ..core.consul import discover_grpc_target
from ..generated import posyandu_pb2, posyandu_pb2_grpc
from ..repositories import content_notif_repo

QUEUE_NAME = "posyandu.notifications"
ROUTING_KEYS = [
    "measurement.recorded",
    "schedule.published",
    "consultation.submitted",
    "consultation.confirmed",
    "consultation.completed",
]


def _fetch_users_by_scope(role: str, puskesmas_id: int = 0, posyandu_id: int = 0) -> list[int]:
    target = discover_grpc_target("auth-master-service", settings.AUTH_MASTER_GRPC_TARGET)
    try:
        with grpc.insecure_channel(target) as channel:
            stub = posyandu_pb2_grpc.MasterDataServiceStub(channel)
            resp = stub.GetUsersByScope(
                posyandu_pb2.UserScopeRequest(
                    role=role,
                    puskesmas_id=puskesmas_id,
                    posyandu_id=posyandu_id,
                ),
                timeout=5.0,
            )
            return [int(u.id) for u in resp.users]
    except Exception as exc:
        print(f"[Consumer gRPC Warning] GetUsersByScope failed: {exc}")
        return []


def _build_notifications(routing_key: str, payload: dict) -> list[dict]:
    items = []
    if routing_key == "measurement.recorded" and payload.get("is_alert"):
        orang_tua_id = payload.get("orang_tua_id")
        if orang_tua_id:
            items.append(
                {
                    "uuid": str(uuid.uuid4()),
                    "penerima_id": int(orang_tua_id),
                    "judul": f"Peringatan Risiko Gizi: {payload.get('nama_balita', 'Balita')}",
                    "pesan": (
                        f"Hasil pengukuran terbaru menunjukkan status TB/U '{payload.get('status_tb_u')}' "
                        f"dan BB/TB '{payload.get('status_bb_tb')}'. Segera konsultasikan dengan Puskesmas."
                    ),
                    "tipe_notifikasi": "peringatan_gizi",
                    "referensi_uuid": payload.get("pengukuran_uuid"),
                }
            )

    elif routing_key == "schedule.published":
        posyandu_id = int(payload.get("posyandu_id") or 0)
        parent_ids = _fetch_users_by_scope(role="masyarakat", posyandu_id=posyandu_id)
        for uid in parent_ids:
            items.append(
                {
                    "uuid": str(uuid.uuid4()),
                    "penerima_id": uid,
                    "judul": f"Jadwal Posyandu Baru: {payload.get('nama_posyandu', '')}",
                    "pesan": f"{payload.get('judul_kegiatan')} pada tanggal {payload.get('tanggal_kegiatan')}.",
                    "tipe_notifikasi": "jadwal_posyandu",
                    "referensi_uuid": payload.get("jadwal_uuid"),
                }
            )

    elif routing_key == "consultation.submitted":
        puskesmas_id = int(payload.get("puskesmas_id") or 0)
        officer_ids = _fetch_users_by_scope(role="puskesmas", puskesmas_id=puskesmas_id)
        for uid in officer_ids:
            items.append(
                {
                    "uuid": str(uuid.uuid4()),
                    "penerima_id": uid,
                    "judul": f"Tiket Konsultasi Baru ({payload.get('kode_tiket')})",
                    "pesan": f"Pengajuan konsultasi baru untuk balita {payload.get('balita_nama', '')} menunggu konfirmasi.",
                    "tipe_notifikasi": "status_konsultasi",
                    "referensi_uuid": payload.get("tiket_uuid"),
                }
            )

    elif routing_key == "consultation.confirmed":
        pengaju_id = payload.get("pengaju_id")
        if pengaju_id:
            items.append(
                {
                    "uuid": str(uuid.uuid4()),
                    "penerima_id": int(pengaju_id),
                    "judul": f"Konsultasi Dikonfirmasi ({payload.get('kode_tiket')})",
                    "pesan": f"Jadwal konsultasi ({payload.get('metode')}) ditetapkan pada {payload.get('jadwal')}.",
                    "tipe_notifikasi": "status_konsultasi",
                    "referensi_uuid": payload.get("tiket_uuid"),
                }
            )

    elif routing_key == "consultation.completed":
        recipients = set()
        if payload.get("pengaju_id"):
            recipients.add(int(payload["pengaju_id"]))
        if payload.get("orang_tua_id"):
            recipients.add(int(payload["orang_tua_id"]))
        for uid in recipients:
            items.append(
                {
                    "uuid": str(uuid.uuid4()),
                    "penerima_id": uid,
                    "judul": f"Hasil Tindak Lanjut Medis ({payload.get('kode_tiket')})",
                    "pesan": f"Diagnosis ringkas: {payload.get('diagnosis_ringkas', '')}",
                    "tipe_notifikasi": "tindak_lanjut",
                    "referensi_uuid": payload.get("tiket_uuid"),
                }
            )

    return items


def _on_message(ch, method, properties, body):
    try:
        payload = json.loads(body.decode("utf-8"))
        event_id = payload.get("event_id")
        if not event_id:
            ch.basic_ack(delivery_tag=method.delivery_tag)
            return

        notifications = _build_notifications(method.routing_key, payload)
        processed = content_notif_repo.process_event_idempotently(
            event_id=event_id,
            event_type=method.routing_key,
            notifications_to_insert=notifications,
        )
        if not processed:
            print(f"[Consumer] Duplicate event skipped: {event_id}")
        else:
            print(f"[Consumer] Processed {method.routing_key} ({event_id}) -> {len(notifications)} notifications")

        ch.basic_ack(delivery_tag=method.delivery_tag)
    except Exception as exc:
        print(f"[Consumer Error] {exc}")
        ch.basic_nack(delivery_tag=method.delivery_tag, requeue=True)


def start_consumer_thread(stop_event: threading.Event):
    def _run():
        while not stop_event.is_set():
            try:
                credentials = pika.PlainCredentials(settings.RABBITMQ_USER, settings.RABBITMQ_PASSWORD)
                params = pika.ConnectionParameters(
                    host=settings.RABBITMQ_HOST,
                    port=settings.RABBITMQ_PORT,
                    credentials=credentials,
                    heartbeat=60,
                )
                conn = pika.BlockingConnection(params)
                ch = conn.channel()
                ch.exchange_declare(exchange=settings.RABBITMQ_EXCHANGE, exchange_type="topic", durable=True)
                ch.queue_declare(queue=QUEUE_NAME, durable=True)
                for rk in ROUTING_KEYS:
                    ch.queue_bind(exchange=settings.RABBITMQ_EXCHANGE, queue=QUEUE_NAME, routing_key=rk)

                ch.basic_qos(prefetch_count=10)
                ch.basic_consume(queue=QUEUE_NAME, on_message_callback=_on_message, auto_ack=False)
                print("[RabbitMQ Consumer] Listening for events on queue:", QUEUE_NAME)

                while not stop_event.is_set():
                    conn.process_data_events(time_limit=1)

                conn.close()
            except Exception as exc:
                print(f"[RabbitMQ Consumer Reconnect] {exc}")
                time.sleep(3)

    t = threading.Thread(target=_run, daemon=True)
    t.start()
    return t
