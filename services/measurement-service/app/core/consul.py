import httpx
from .config import settings

CONSUL_BASE = f"http://{settings.CONSUL_HOST}:{settings.CONSUL_PORT}"
SERVICE_ID = f"{settings.SERVICE_NAME}-{settings.INSTANCE_ID}"


def register_consul():
    payload = {
        "ID": SERVICE_ID,
        "Name": settings.SERVICE_NAME,
        "Address": settings.SERVICE_HOST,
        "Port": settings.PORT,
        "Meta": {"grpc_port": str(settings.GRPC_PORT), "instance_id": settings.INSTANCE_ID},
        "Check": {
            "HTTP": f"http://{settings.SERVICE_HOST}:{settings.PORT}/health",
            "Interval": "10s",
            "Timeout": "5s",
            "DeregisterCriticalServiceAfter": "1m",
        },
    }
    try:
        httpx.put(f"{CONSUL_BASE}/v1/agent/service/register", json=payload, timeout=3.0)
        print(f"[Consul] Registered {SERVICE_ID}")
    except Exception as exc:
        print(f"[Consul] Registration skipped/failed: {exc}")


def deregister_consul():
    try:
        httpx.put(f"{CONSUL_BASE}/v1/agent/service/deregister/{SERVICE_ID}", timeout=2.0)
    except Exception:
        pass


def discover_grpc_target(service_name: str, fallback: str) -> str:
    try:
        resp = httpx.get(f"{CONSUL_BASE}/v1/health/service/{service_name}?passing=true", timeout=1.5)
        data = resp.json()
        if isinstance(data, list) and len(data) > 0:
            svc = data[0]["Service"]
            grpc_port = svc.get("Meta", {}).get("grpc_port", "50051")
            return f"{svc['Address']}:{grpc_port}"
    except Exception:
        pass
    return fallback
