from concurrent import futures
import grpc
from ..core.config import settings
from ..repositories import measurement_repo
from ..generated import posyandu_pb2, posyandu_pb2_grpc


class MeasurementLookupServicer(posyandu_pb2_grpc.MeasurementLookupServiceServicer):
    def GetLatestMeasurement(self, request, context):
        row = measurement_repo.find_latest_measurement_by_balita_uuid(request.balita_uuid)
        if not row:
            return posyandu_pb2.MeasurementResponse(found=False)

        return posyandu_pb2.MeasurementResponse(
            found=True,
            id=int(row["id"]),
            pengukuran_uuid=str(row["uuid"]),
            tanggal_ukur=str(row["tanggal_ukur"]),
            usia_bulan=int(row["usia_bulan"]),
            berat_badan_kg=float(row["berat_badan_kg"]),
            tinggi_badan_cm=float(row["tinggi_badan_cm"]),
            status_gizi_bb_u=str(row.get("status_gizi_bb_u") or ""),
            status_gizi_tb_u=str(row.get("status_gizi_tb_u") or ""),
            status_gizi_bb_tb=str(row.get("status_gizi_bb_tb") or ""),
        )


def start_grpc_server():
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=5))
    posyandu_pb2_grpc.add_MeasurementLookupServiceServicer_to_server(MeasurementLookupServicer(), server)
    server.add_insecure_port(f"0.0.0.0:{settings.GRPC_PORT}")
    server.start()
    print(f"[gRPC MeasurementLookupService] Listening on port {settings.GRPC_PORT}")
    return server
