const path = require('path');
const fs = require('fs');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const repo = require('../repositories/authMasterRepo');

function resolveProtoPath() {
  const candidates = [
    path.resolve(__dirname, '../../proto/posyandu.proto'),
    path.resolve(__dirname, '../../../../proto/posyandu.proto')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function getBalitaDetail(call, callback) {
  try {
    const { balita_uuid } = call.request;
    const balita = await repo.findBalitaByUuid(balita_uuid);
    if (!balita) {
      return callback({
        code: grpc.status.NOT_FOUND,
        message: `Balita dengan UUID ${balita_uuid} tidak ditemukan`
      });
    }

    return callback(null, {
      id: Number(balita.id),
      balita_uuid: balita.uuid,
      nama_balita: balita.nama_balita,
      jenis_kelamin: balita.jenis_kelamin,
      tanggal_lahir: String(balita.tanggal_lahir),
      posyandu_id: Number(balita.posyandu_id),
      posyandu_uuid: balita.posyandu_uuid,
      puskesmas_id: Number(balita.puskesmas_id),
      puskesmas_uuid: balita.puskesmas_uuid,
      orang_tua_id: Number(balita.orang_tua_id),
      orang_tua_uuid: balita.orang_tua_uuid
    });
  } catch (err) {
    return callback({ code: grpc.status.INTERNAL, message: err.message });
  }
}

async function getUsersByScope(call, callback) {
  try {
    const { role, puskesmas_id, posyandu_id } = call.request;
    const filters = {};
    if (role) filters.role = role;
    if (puskesmas_id && Number(puskesmas_id) > 0) filters.puskesmas_id = Number(puskesmas_id);
    if (posyandu_id && Number(posyandu_id) > 0) filters.posyandu_id = Number(posyandu_id);

    const { rows } = await repo.findAllUsers(filters);
    return callback(null, {
      users: rows.map((u) => ({
        id: Number(u.id),
        uuid: u.uuid,
        nama_lengkap: u.nama_lengkap,
        role: u.role
      }))
    });
  } catch (err) {
    return callback({ code: grpc.status.INTERNAL, message: err.message });
  }
}

function startGrpcServer() {
  const protoPath = resolveProtoPath();
  const packageDef = protoLoader.loadSync(protoPath, {
    keepCase: true,
    longs: Number,
    enums: String,
    defaults: true,
    oneofs: true
  });
  const proto = grpc.loadPackageDefinition(packageDef).posyandu.rpc;

  const server = new grpc.Server();
  server.addService(proto.MasterDataService.service, {
    GetBalitaDetail: getBalitaDetail,
    GetUsersByScope: getUsersByScope
  });

  const grpcPort = process.env.GRPC_PORT || '50051';
  server.bindAsync(`0.0.0.0:${grpcPort}`, grpc.ServerCredentials.createInsecure(), (err, port) => {
    if (err) {
      console.error('[gRPC MasterDataService] Bind error:', err);
      return;
    }
    console.log(`[gRPC MasterDataService] Listening on port ${port}`);
  });

  return server;
}

module.exports = { startGrpcServer };
