import os
import socket


def _default_service_host() -> str:
    try:
        return socket.gethostbyname(socket.gethostname())
    except OSError:
        return "measurement-service"


class Settings:
    PORT: int = int(os.getenv("PORT", "3002"))
    GRPC_PORT: int = int(os.getenv("GRPC_PORT", "50052"))
    INSTANCE_ID: str = os.getenv("INSTANCE_ID", os.getenv("HOSTNAME", "measurement-service-1"))
    SERVICE_NAME: str = os.getenv("SERVICE_NAME", "measurement-service")
    SERVICE_HOST: str = os.getenv("SERVICE_HOST") or _default_service_host()

    MYSQL_HOST: str = os.getenv("MYSQL_HOST", "mysql")
    MYSQL_PORT: int = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_DATABASE: str = os.getenv("MYSQL_DATABASE", "db_posyandu")
    MYSQL_USER: str = os.getenv("MYSQL_USER", "posyandu_app")
    MYSQL_PASSWORD: str = os.getenv("MYSQL_PASSWORD", "posyandu_app_secret")

    REDIS_HOST: str = os.getenv("REDIS_HOST", "redis")
    REDIS_PORT: int = int(os.getenv("REDIS_PORT", "6379"))

    RABBITMQ_HOST: str = os.getenv("RABBITMQ_HOST", "rabbitmq")
    RABBITMQ_PORT: int = int(os.getenv("RABBITMQ_PORT", "5672"))
    RABBITMQ_USER: str = os.getenv("RABBITMQ_USER", "posyandu_mq")
    RABBITMQ_PASSWORD: str = os.getenv("RABBITMQ_PASSWORD", "posyandu_mq_secret")
    RABBITMQ_EXCHANGE: str = os.getenv("RABBITMQ_EXCHANGE", "posyandu.events")

    CONSUL_HOST: str = os.getenv("CONSUL_HOST", "consul")
    CONSUL_PORT: int = int(os.getenv("CONSUL_PORT", "8500"))
    AUTH_MASTER_GRPC_TARGET: str = os.getenv("AUTH_MASTER_GRPC_TARGET", "auth-master-service:50051")


settings = Settings()
