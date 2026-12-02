import grpc
from ..core.config import settings
from ..core.consul import discover_grpc_target
from ..core.responses import AppError
from ..generated import posyandu_pb2, posyandu_pb2_grpc


def get_balita_detail(balita_uuid: str) -> dict:
    target = discover_grpc_target("auth-master-service", settings.AUTH_MASTER_GRPC_TARGET)
    try:
        with grpc.insecure_channel(target) as channel:
            stub = posyandu_pb2_grpc.MasterDataServiceStub(channel)
            resp = stub.GetBalitaDetail(
                posyandu_pb2.BalitaRequest(balita_uuid=balita_uuid),
                timeout=5.0,
            )
            return {
                "id": resp.id,
                "balita_uuid": resp.balita_uuid,
                "nama_balita": resp.nama_balita,
                "jenis_kelamin": resp.jenis_kelamin,
                "tanggal_lahir": resp.tanggal_lahir,
                "posyandu_id": resp.posyandu_id,
                "posyandu_uuid": resp.posyandu_uuid,
                "puskesmas_id": resp.puskesmas_id,
                "puskesmas_uuid": resp.puskesmas_uuid,
                "orang_tua_id": resp.orang_tua_id,
                "orang_tua_uuid": resp.orang_tua_uuid,
            }
    except grpc.RpcError as err:
        if err.code() == grpc.StatusCode.NOT_FOUND:
            raise AppError(404, f"Balita {balita_uuid} tidak ditemukan.", "BALITA_NOT_FOUND")
        raise AppError(502, f"Gagal menghubungi auth-master-service (gRPC): {err.details()}", "GRPC_ERROR")
