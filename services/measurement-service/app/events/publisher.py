import json
import uuid
import pika
from ..core.config import settings


def publish_event(routing_key: str, payload: dict) -> None:
    """Publish durable event to RabbitMQ topic exchange posyandu.events."""
    event_body = {"event_id": str(uuid.uuid4()), **payload}
    credentials = pika.PlainCredentials(settings.RABBITMQ_USER, settings.RABBITMQ_PASSWORD)
    params = pika.ConnectionParameters(
        host=settings.RABBITMQ_HOST,
        port=settings.RABBITMQ_PORT,
        credentials=credentials,
        connection_attempts=3,
        retry_delay=1,
    )
    try:
        conn = pika.BlockingConnection(params)
        ch = conn.channel()
        ch.exchange_declare(exchange=settings.RABBITMQ_EXCHANGE, exchange_type="topic", durable=True)
        ch.basic_publish(
            exchange=settings.RABBITMQ_EXCHANGE,
            routing_key=routing_key,
            body=json.dumps(event_body),
            properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
        )
        conn.close()
    except Exception as exc:
        # NFR-03: Event failure must not block primary transaction
        print(f"[RabbitMQ Publish Warning] {routing_key}: {exc}")
