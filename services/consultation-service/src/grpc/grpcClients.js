const path = require('path');
const fs = require('fs');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const { discoverGrpcTarget } = require('../config/consul');
const { AppError } = require('../utils/response');

function resolveProtoPath() {
  const candidates = [
    path.resolve(__dirname, '../../proto/posyandu.proto'),
    path.resolve(__dirname, '../../../../proto/posyandu.proto')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

const packageDef = protoLoader.loadSync(resolveProtoPath(), {
  keepCase: true,
  longs: Number,
  enums: String,
  defaults: true,
  oneofs: true
});
const proto = grpc.loadPackageDefinition(packageDef).posyandu.rpc;

async function getBalitaDetail(balitaUuid) {
  const target = await discoverGrpcTarget(
    'auth-master-service',
    process.env.AUTH_MASTER_GRPC_TARGET || 'auth-master-service:50051'
  );
  const client = new proto.MasterDataService(target, grpc.credentials.createInsecure());
  return new Promise((resolve, reject) => {
    client.GetBalitaDetail({ balita_uuid: balitaUuid }, { deadline: Date.now() + 5000 }, (err, resp) => {
      client.close();
      if (err) {
        if (err.code === grpc.status.NOT_FOUND) {
          return reject(new AppError(404, `Balita ${balitaUuid} tidak ditemukan.`, 'BALITA_NOT_FOUND'));
        }
        return reject(new AppError(502, `Gagal memanggil auth-master-service gRPC: ${err.message}`, 'GRPC_ERROR'));
      }
      return resolve(resp);
    });
  });
}

async function getLatestMeasurement(balitaUuid) {
  const target = await discoverGrpcTarget(
    'measurement-service',
    process.env.MEASUREMENT_GRPC_TARGET || 'measurement-service-1:50052'
  );
  const client = new proto.MeasurementLookupService(target, grpc.credentials.createInsecure());
  return new Promise((resolve, reject) => {
    client.GetLatestMeasurement({ balita_uuid: balitaUuid }, { deadline: Date.now() + 5000 }, (err, resp) => {
      client.close();
      if (err) {
        return reject(new AppError(502, `Gagal memanggil measurement-service gRPC: ${err.message}`, 'GRPC_ERROR'));
      }
      return resolve(resp);
    });
  });
}

module.exports = { getBalitaDetail, getLatestMeasurement };
