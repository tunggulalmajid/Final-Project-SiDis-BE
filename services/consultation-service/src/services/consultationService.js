const { v4: uuidv4 } = require('uuid');
const repo = require('../repositories/consultationRepo');
const { getBalitaDetail, getLatestMeasurement } = require('../grpc/grpcClients');
const { publishEvent } = require('../config/rabbitmq');
const { AppError } = require('../utils/response');

function generateTicketCode() {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = Date.now().toString().slice(-4);
  return `KSL-${ts}${rand}`;
}

function parsePagination(query = {}) {
  if (query.page === undefined && query.limit === undefined) return null;
  const page = Math.max(1, Number(query.page || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 10) || 10));
  return { page, limit };
}

async function listConsultations(userContext, query = {}) {
  const scope = {
    status: query.status || undefined,
    q: query.q?.trim() || undefined
  };
  if (userContext.role === 'masyarakat') scope.pengaju_id = userContext.userId;
  else if (userContext.role === 'kader') scope.posyandu_id = userContext.posyanduId;
  else if (userContext.role === 'puskesmas') scope.puskesmas_id = userContext.puskesmasId;
  return repo.findAllConsultations(scope, parsePagination(query));
}

async function getConsultationDetail(userContext, uuid) {
  const ticket = await repo.findConsultationByUuid(uuid);
  if (!ticket) throw new AppError(404, 'Tiket konsultasi tidak ditemukan.', 'NOT_FOUND');

  if (
    userContext.role === 'masyarakat' &&
    ticket.pengaju_id !== userContext.userId &&
    ticket.orang_tua_id !== userContext.userId
  ) {
    throw new AppError(403, 'Akses ditolak untuk tiket konsultasi ini.', 'FORBIDDEN');
  }
  if (userContext.role === 'kader' && ticket.posyandu_id !== userContext.posyanduId) {
    throw new AppError(403, 'Akses ditolak di luar Posyandu Anda.', 'FORBIDDEN');
  }
  if (userContext.role === 'puskesmas' && ticket.puskesmas_id !== userContext.puskesmasId) {
    throw new AppError(403, 'Akses ditolak di luar wilayah Puskesmas Anda.', 'FORBIDDEN');
  }
  return ticket;
}

async function createConsultation(userContext, payload) {
  const balita = await getBalitaDetail(payload.balita_uuid);

  if (userContext.role === 'masyarakat' && Number(balita.orang_tua_id) !== userContext.userId) {
    throw new AppError(403, 'Anda hanya dapat mengajukan konsultasi untuk anak Anda sendiri.', 'FORBIDDEN');
  }
  if (userContext.role === 'kader' && Number(balita.posyandu_id) !== userContext.posyanduId) {
    throw new AppError(403, 'Kader hanya dapat mengajukan rujukan untuk balita di Posyandu-nya.', 'FORBIDDEN');
  }

  const latestMeasure = await getLatestMeasurement(payload.balita_uuid);
  const pengukuranTerakhirId = latestMeasure?.found ? Number(latestMeasure.id) : null;

  const created = await repo.createConsultation({
    uuid: uuidv4(),
    kode_tiket: generateTicketCode(),
    balita_id: Number(balita.id),
    pengaju_id: userContext.userId,
    peran_pengaju: userContext.role,
    puskesmas_id: Number(balita.puskesmas_id),
    pengukuran_terakhir_id: pengukuranTerakhirId,
    keluhan_utama: payload.keluhan_utama
  });

  await publishEvent('consultation.submitted', {
    tiket_uuid: created.uuid,
    kode_tiket: created.kode_tiket,
    balita_nama: balita.nama_balita,
    puskesmas_id: Number(balita.puskesmas_id),
    puskesmas_uuid: balita.puskesmas_uuid
  });

  return created;
}

async function confirmConsultation(userContext, uuid, payload) {
  const ticket = await repo.findConsultationByUuid(uuid);
  if (!ticket) throw new AppError(404, 'Tiket konsultasi tidak ditemukan.', 'NOT_FOUND');

  if (userContext.role === 'puskesmas' && ticket.puskesmas_id !== userContext.puskesmasId) {
    throw new AppError(403, 'Akses ditolak di luar wilayah Puskesmas Anda.', 'FORBIDDEN');
  }

  if (ticket.status_tiket !== 'menunggu_konfirmasi') {
    throw new AppError(
      409,
      `Tiket sudah diproses dengan status '${ticket.status_tiket}'.`,
      'CONFLICT_STATUS'
    );
  }

  const formattedSchedule = payload.jadwal_konsultasi.replace('T', ' ').replace('Z', '').slice(0, 19);

  // NFR-02: Optimistic Locking via version column
  const updated = await repo.confirmConsultationOptimistic(uuid, payload.version, {
    petugas_puskesmas_id: userContext.userId,
    jadwal_konsultasi: formattedSchedule,
    metode_konsultasi: payload.metode_konsultasi,
    catatan_konfirmasi: payload.catatan_konfirmasi
  });

  if (!updated) {
    throw new AppError(
      409,
      'Konflik versi (Optimistic Locking): Tiket telah dikonfirmasi atau diubah oleh petugas lain.',
      'OPTIMISTIC_LOCK_CONFLICT'
    );
  }

  const fresh = await repo.findConsultationByUuid(uuid);

  await publishEvent('consultation.confirmed', {
    tiket_uuid: fresh.uuid,
    kode_tiket: fresh.kode_tiket,
    pengaju_id: fresh.pengaju_id,
    pengaju_uuid: fresh.pengaju_uuid,
    jadwal: payload.jadwal_konsultasi,
    metode: payload.metode_konsultasi
  });

  return fresh;
}

async function rejectConsultation(userContext, uuid, catatan) {
  const ticket = await repo.findConsultationByUuid(uuid);
  if (!ticket) throw new AppError(404, 'Tiket konsultasi tidak ditemukan.', 'NOT_FOUND');

  if (userContext.role === 'puskesmas' && ticket.puskesmas_id !== userContext.puskesmasId) {
    throw new AppError(403, 'Akses ditolak.', 'FORBIDDEN');
  }

  const ok = await repo.rejectConsultation(uuid, userContext.userId, catatan);
  if (!ok) {
    throw new AppError(409, 'Tiket sudah diproses sebelumnya.', 'CONFLICT_STATUS');
  }

  return repo.findConsultationByUuid(uuid);
}

async function recordFollowUp(userContext, uuid, payload) {
  const ticket = await repo.findConsultationByUuid(uuid);
  if (!ticket) throw new AppError(404, 'Tiket konsultasi tidak ditemukan.', 'NOT_FOUND');

  if (userContext.role === 'puskesmas' && ticket.puskesmas_id !== userContext.puskesmasId) {
    throw new AppError(403, 'Akses ditolak.', 'FORBIDDEN');
  }

  if (ticket.status_tiket !== 'dikonfirmasi') {
    throw new AppError(
      409,
      `Tindak lanjut medis hanya dapat dicatat untuk tiket berstatus 'dikonfirmasi'.`,
      'INVALID_STATE_TRANSITION'
    );
  }

  const tgl = (payload.tanggal_tindak_lanjut || new Date().toISOString())
    .replace('T', ' ')
    .replace('Z', '')
    .slice(0, 19);

  await repo.createFollowUpAndComplete(ticket.id, {
    uuid: uuidv4(),
    petugas_puskesmas_id: userContext.userId,
    diagnosis_ringkas: payload.diagnosis_ringkas,
    rekomendasi_intervensi: payload.rekomendasi_intervensi,
    pemberian_pmt_pemulihan: payload.pemberian_pmt_pemulihan,
    perlu_rujukan_rs: payload.perlu_rujukan_rs,
    tanggal_tindak_lanjut: tgl
  });

  const fresh = await repo.findConsultationByUuid(uuid);

  await publishEvent('consultation.completed', {
    tiket_uuid: fresh.uuid,
    kode_tiket: fresh.kode_tiket,
    pengaju_id: fresh.pengaju_id,
    pengaju_uuid: fresh.pengaju_uuid,
    orang_tua_id: fresh.orang_tua_id,
    diagnosis_ringkas: payload.diagnosis_ringkas
  });

  return fresh;
}

async function getSummaryReport(userContext, query) {
  const puskesmasId = userContext.role === 'puskesmas' ? userContext.puskesmasId : null;
  return repo.getRegionalSummary({
    puskesmasId,
    posyanduUuid: query.posyandu_uuid || null,
    startDate: query.start_date || null,
    endDate: query.end_date || null
  });
}

module.exports = {
  listConsultations,
  getConsultationDetail,
  createConsultation,
  confirmConsultation,
  rejectConsultation,
  recordFollowUp,
  getSummaryReport
};
