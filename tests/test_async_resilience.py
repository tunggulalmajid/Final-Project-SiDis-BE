"""
NFR-03: Asynchronous Resilience & Idempotency Verification Script
Publishes a duplicate event_id twice to RabbitMQ exchange 'posyandu.events'
and verifies that content-notif-service only creates 1 notification.
"""
import json
import os
import time
import uuid
import pika
import requests

BASE_URL = os.getenv("GATEWAY_URL", "http://localhost:8000")
RMQ_HOST = os.getenv("RABBITMQ_HOST", "localhost")
RMQ_USER = os.getenv("RABBITMQ_USER", "posyandu_mq")
RMQ_PASS = os.getenv("RABBITMQ_PASSWORD", "posyandu_mq_secret")
EXCHANGE = os.getenv("RABBITMQ_EXCHANGE", "posyandu.events")


def main():
    r = requests.post(
        f"{BASE_URL}/api/v1/auth/login",
        json={"email": "ortu1@posyandu.id", "password": "Password123!"},
        timeout=5,
    )
    r.raise_for_status()
    login_data = r.json()["data"]
    token = login_data["access_token"]
    user_id = login_data["user"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    before = requests.get(f"{BASE_URL}/api/v1/notifications", headers=headers, timeout=5).json()["data"]["items"]
    before_count = len(before)

    duplicate_event_id = str(uuid.uuid4())
    payload = {
        "event_id": duplicate_event_id,
        "balita_uuid": str(uuid.uuid4()),
        "nama_balita": "Balita Uji Idempotency",
        "orang_tua_id": user_id,
        "pengukuran_uuid": str(uuid.uuid4()),
        "status_tb_u": "Pendek",
        "status_bb_tb": "Gizi Baik",
        "is_alert": True,
    }

    creds = pika.PlainCredentials(RMQ_USER, RMQ_PASS)
    conn = pika.BlockingConnection(pika.ConnectionParameters(host=RMQ_HOST, port=5672, credentials=creds))
    ch = conn.channel()
    ch.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)

    # Publish the exact same event_id TWICE
    for _ in range(2):
        ch.basic_publish(
            exchange=EXCHANGE,
            routing_key="measurement.recorded",
            body=json.dumps(payload),
            properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
        )
    conn.close()

    time.sleep(2)
    after = requests.get(f"{BASE_URL}/api/v1/notifications", headers=headers, timeout=5).json()["data"]["items"]
    after_count = len(after)

    print(f"[NFR-03 Idempotency Test] Before: {before_count}, After: {after_count}")
    assert after_count == before_count + 1, "Duplicate event_id must only produce 1 notification!"
    print("NFR-03 ASYNC IDEMPOTENCY TEST PASSED!")


if __name__ == "__main__":
    main()
