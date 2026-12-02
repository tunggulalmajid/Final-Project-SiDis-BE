import uuid
import redis
from .config import settings

_redis_client = None


def get_redis():
    global _redis_client
    if _redis_client is None:
        _redis_client = redis.Redis(
            host=settings.REDIS_HOST,
            port=settings.REDIS_PORT,
            decode_responses=True,
            socket_connect_timeout=3,
        )
    return _redis_client


_RELEASE_LUA = """
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
"""


def acquire_measure_lock(balita_uuid: str, tanggal_ukur: str, ttl_seconds: int = 10) -> str | None:
    """Acquire Redis distributed lock: SET lock:measure:{uuid}:{date} <token> NX EX 10."""
    key = f"lock:measure:{balita_uuid}:{tanggal_ukur}"
    token = str(uuid.uuid4())
    acquired = get_redis().set(key, token, nx=True, ex=ttl_seconds)
    return token if acquired else None


def release_measure_lock(balita_uuid: str, tanggal_ukur: str, token: str) -> None:
    key = f"lock:measure:{balita_uuid}:{tanggal_ukur}"
    try:
        get_redis().eval(_RELEASE_LUA, 1, key, token)
    except Exception:
        pass
