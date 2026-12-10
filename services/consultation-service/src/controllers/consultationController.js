const { z } = require('zod');
const service = require('../services/consultationService');
const { sendSuccess } = require('../utils/response');

const createSchema = z.object({
  balita_uuid: z.string().uuid(),
  keluhan_utama: z.string().min(5)
});

const confirmSchema = z.object({
  version: z.number().int().positive(),
  jadwal_konsultasi: z.string().min(10),
  metode_konsultasi: z.enum(['daring', 'kunjungan_puskesmas']),
  catatan_konfirmasi: z.string().optional().nullable()
});

const followUpSchema = z.object({
  diagnosis_ringkas: z.string().min(3),
  rekomendasi_intervensi: z.string().min(3),
  pemberian_pmt_pemulihan: z.boolean(),
  perlu_rujukan_rs: z.boolean(),
  tanggal_tindak_lanjut: z.string().optional().nullable()
});

async function list(req, res, next) {
  try {
    const result = await service.listConsultations(req.userContext, req.query);
    return sendSuccess(res, 200, 'Daftar tiket konsultasi berhasil diambil.', result.rows, result.meta);
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Detail tiket konsultasi berhasil diambil.', await service.getConsultationDetail(req.userContext, req.params.uuid));
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const payload = createSchema.parse(req.body);
    return sendSuccess(res, 201, 'Tiket konsultasi berhasil diajukan.', await service.createConsultation(req.userContext, payload));
  } catch (err) {
    return next(err);
  }
}

async function confirm(req, res, next) {
  try {
    const payload = confirmSchema.parse(req.body);
    return sendSuccess(res, 200, 'Tiket konsultasi berhasil dikonfirmasi.', await service.confirmConsultation(req.userContext, req.params.uuid, payload));
  } catch (err) {
    return next(err);
  }
}

async function reject(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Tiket konsultasi ditolak.', await service.rejectConsultation(req.userContext, req.params.uuid, req.body?.catatan_konfirmasi));
  } catch (err) {
    return next(err);
  }
}

async function followUp(req, res, next) {
  try {
    const payload = followUpSchema.parse(req.body);
    return sendSuccess(res, 201, 'Tindak lanjut medis berhasil dicatat.', await service.recordFollowUp(req.userContext, req.params.uuid, payload));
  } catch (err) {
    return next(err);
  }
}

async function summaryReport(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Rekapitulasi data wilayah berhasil diambil.', await service.getSummaryReport(req.userContext, req.query));
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, confirm, reject, followUp, summaryReport };
