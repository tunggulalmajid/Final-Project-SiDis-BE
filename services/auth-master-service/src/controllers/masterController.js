const { z } = require('zod');
const masterService = require('../services/masterService');
const { sendSuccess } = require('../utils/response');

const puskesmasSchema = z.object({
  kode_puskesmas: z.string().min(2).max(20),
  nama_puskesmas: z.string().min(2).max(150),
  kecamatan: z.string().min(2).max(100),
  alamat: z.string().min(3),
  no_telepon: z.string().max(20).optional().nullable()
});

const posyanduSchema = z.object({
  puskesmas_uuid: z.string().uuid(),
  nama_posyandu: z.string().min(2).max(150),
  desa_kelurahan: z.string().min(2).max(100),
  rw: z.string().max(10).optional().nullable(),
  alamat: z.string().min(3),
  status_aktif: z.boolean().optional()
});

const userCreateSchema = z.object({
  nik: z.string().max(16).optional().nullable(),
  nama_lengkap: z.string().min(2).max(150),
  email: z.string().email(),
  no_hp: z.string().max(20).optional().nullable(),
  password: z.string().min(8),
  role: z.enum(['admin', 'puskesmas', 'kader', 'masyarakat']),
  puskesmas_uuid: z.string().uuid().optional().nullable(),
  posyandu_uuid: z.string().uuid().optional().nullable()
});

const balitaCreateSchema = z.object({
  orang_tua_uuid: z.string().uuid(),
  posyandu_uuid: z.string().uuid(),
  nik_balita: z.string().max(16).optional().nullable(),
  nama_balita: z.string().min(2).max(150),
  jenis_kelamin: z.enum(['L', 'P']),
  tanggal_lahir: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
  berat_lahir_kg: z.number().positive().optional().nullable(),
  panjang_lahir_cm: z.number().positive().optional().nullable(),
  anak_ke: z.number().int().positive().optional()
});

async function listKecamatan(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Daftar kecamatan Kabupaten Jember berhasil diambil.', await masterService.listKecamatan());
  } catch (err) {
    return next(err);
  }
}

async function listDesa(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Daftar desa/kelurahan Kabupaten Jember berhasil diambil.', await masterService.listDesa(req.query));
  } catch (err) {
    return next(err);
  }
}

async function listPuskesmas(req, res, next) {
  try {
    const result = await masterService.listPuskesmas(req.query);
    return sendSuccess(res, 200, 'Daftar Puskesmas berhasil diambil.', result.rows, result.meta);
  } catch (err) {
    return next(err);
  }
}

async function createPuskesmas(req, res, next) {
  try {
    const data = puskesmasSchema.parse(req.body);
    return sendSuccess(res, 201, 'Puskesmas berhasil ditambahkan.', await masterService.createPuskesmas(data));
  } catch (err) {
    return next(err);
  }
}

async function updatePuskesmas(req, res, next) {
  try {
    const data = puskesmasSchema.partial().parse(req.body);
    return sendSuccess(res, 200, 'Puskesmas berhasil diperbarui.', await masterService.updatePuskesmas(req.params.uuid, data));
  } catch (err) {
    return next(err);
  }
}

async function deletePuskesmas(req, res, next) {
  try {
    await masterService.deletePuskesmas(req.params.uuid);
    return sendSuccess(res, 200, 'Puskesmas berhasil dihapus.');
  } catch (err) {
    return next(err);
  }
}

async function listPosyandu(req, res, next) {
  try {
    const result = await masterService.listPosyandu(req.userContext, req.query);
    return sendSuccess(res, 200, 'Daftar Posyandu berhasil diambil.', result.rows, result.meta);
  } catch (err) {
    return next(err);
  }
}

async function createPosyandu(req, res, next) {
  try {
    const data = posyanduSchema.parse(req.body);
    return sendSuccess(res, 201, 'Posyandu berhasil ditambahkan.', await masterService.createPosyandu(data));
  } catch (err) {
    return next(err);
  }
}

async function updatePosyandu(req, res, next) {
  try {
    const data = posyanduSchema.partial().parse(req.body);
    return sendSuccess(res, 200, 'Posyandu berhasil diperbarui.', await masterService.updatePosyandu(req.params.uuid, data));
  } catch (err) {
    return next(err);
  }
}

async function deletePosyandu(req, res, next) {
  try {
    await masterService.deletePosyandu(req.params.uuid);
    return sendSuccess(res, 200, 'Posyandu berhasil dihapus.');
  } catch (err) {
    return next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const result = await masterService.listUsers(req.userContext, req.query);
    return sendSuccess(res, 200, 'Daftar pengguna berhasil diambil.', result.rows, result.meta);
  } catch (err) {
    return next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const data = userCreateSchema.parse(req.body);
    return sendSuccess(res, 201, 'Akun pengguna berhasil dibuat.', await masterService.createUser(data));
  } catch (err) {
    return next(err);
  }
}

async function listBalita(req, res, next) {
  try {
    const result = await masterService.listBalita(req.userContext, req.query);
    return sendSuccess(res, 200, 'Daftar balita berhasil diambil.', result.rows, result.meta);
  } catch (err) {
    return next(err);
  }
}

async function getBalita(req, res, next) {
  try {
    return sendSuccess(res, 200, 'Detail balita berhasil diambil.', await masterService.getBalita(req.userContext, req.params.uuid));
  } catch (err) {
    return next(err);
  }
}

async function createBalita(req, res, next) {
  try {
    const data = balitaCreateSchema.parse(req.body);
    return sendSuccess(res, 201, 'Profil balita berhasil didaftarkan.', await masterService.createBalita(req.userContext, data));
  } catch (err) {
    return next(err);
  }
}

async function updateBalita(req, res, next) {
  try {
    const data = balitaCreateSchema.partial().parse(req.body);
    return sendSuccess(res, 200, 'Profil balita berhasil diperbarui.', await masterService.updateBalita(req.userContext, req.params.uuid, data));
  } catch (err) {
    return next(err);
  }
}

async function deleteBalita(req, res, next) {
  try {
    await masterService.deleteBalita(req.userContext, req.params.uuid);
    return sendSuccess(res, 200, 'Profil balita berhasil dihapus.');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listKecamatan,
  listDesa,
  listPuskesmas,
  createPuskesmas,
  updatePuskesmas,
  deletePuskesmas,
  listPosyandu,
  createPosyandu,
  updatePosyandu,
  deletePosyandu,
  listUsers,
  createUser,
  listBalita,
  getBalita,
  createBalita,
  updateBalita,
  deleteBalita
};
