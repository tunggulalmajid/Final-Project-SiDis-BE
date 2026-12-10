const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const repo = require('../repositories/authMasterRepo');
const { AppError } = require('../utils/response');

const BCRYPT_ROUNDS = 12;

function parsePagination(query = {}) {
  if (query.page === undefined && query.limit === undefined) return null;
  const page = Math.max(1, Number(query.page || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 10) || 10));
  return { page, limit };
}

// ---------------- WILAYAH KABUPATEN JEMBER ----------------
async function listKecamatan() {
  return repo.findAllKecamatan();
}

async function listDesa(query) {
  return repo.findDesaByKecamatan({
    kecamatan_id: query.kecamatan_id,
    kecamatan: query.kecamatan
  });
}

// ---------------- PUSKESMAS ----------------
async function listPuskesmas(query = {}) {
  const filters = { q: query.q?.trim() || undefined };
  return repo.findAllPuskesmas(filters, parsePagination(query));
}

async function createPuskesmas(payload) {
  const kec = await repo.findKecamatanByName(payload.kecamatan);
  if (!kec) {
    throw new AppError(422, `Kecamatan '${payload.kecamatan}' tidak valid untuk Kabupaten Jember.`, 'INVALID_KECAMATAN');
  }
  return repo.createPuskesmas({ uuid: uuidv4(), ...payload, kecamatan: kec.nama_kecamatan });
}

async function updatePuskesmas(uuid, payload) {
  const existing = await repo.findPuskesmasByUuid(uuid);
  if (!existing) throw new AppError(404, 'Puskesmas tidak ditemukan.', 'NOT_FOUND');

  let normalizedKecamatan = payload.kecamatan;
  if (payload.kecamatan) {
    const kec = await repo.findKecamatanByName(payload.kecamatan);
    if (!kec) {
      throw new AppError(422, `Kecamatan '${payload.kecamatan}' tidak valid untuk Kabupaten Jember.`, 'INVALID_KECAMATAN');
    }
    normalizedKecamatan = kec.nama_kecamatan;
  }
  return repo.updatePuskesmas(uuid, { ...payload, kecamatan: normalizedKecamatan });
}

async function deletePuskesmas(uuid) {
  const deleted = await repo.softDeletePuskesmas(uuid);
  if (!deleted) throw new AppError(404, 'Puskesmas tidak ditemukan.', 'NOT_FOUND');
}

// ---------------- POSYANDU ----------------
async function listPosyandu(userContext, query) {
  const filters = {
    puskesmas_uuid: query.puskesmas_uuid || undefined,
    q: query.q?.trim() || undefined
  };
  if (userContext.role === 'puskesmas') {
    filters.puskesmas_id = userContext.puskesmasId;
  }
  return repo.findAllPosyandu(filters, parsePagination(query));
}

async function createPosyandu(payload) {
  const pk = await repo.findPuskesmasByUuid(payload.puskesmas_uuid);
  if (!pk) throw new AppError(404, 'Puskesmas pembina tidak ditemukan.', 'PUSKESMAS_NOT_FOUND');

  const desa = await repo.findDesaByNameAndKecamatan(payload.desa_kelurahan, pk.kecamatan);
  if (!desa) {
    throw new AppError(
      422,
      `Desa/Kelurahan '${payload.desa_kelurahan}' tidak terdaftar di Kecamatan ${pk.kecamatan}, Kabupaten Jember.`,
      'INVALID_DESA'
    );
  }

  return repo.createPosyandu({
    uuid: uuidv4(),
    puskesmas_id: pk.id,
    nama_posyandu: payload.nama_posyandu,
    desa_kelurahan: desa.nama_desa_kelurahan,
    rw: payload.rw,
    alamat: payload.alamat,
    status_aktif: payload.status_aktif ?? true
  });
}

async function updatePosyandu(uuid, payload) {
  const existing = await repo.findPosyanduByUuid(uuid);
  if (!existing) throw new AppError(404, 'Posyandu tidak ditemukan.', 'NOT_FOUND');

  let puskesmasId = existing.puskesmas_id;
  let targetKecamatan;
  if (payload.puskesmas_uuid) {
    const pk = await repo.findPuskesmasByUuid(payload.puskesmas_uuid);
    if (!pk) throw new AppError(404, 'Puskesmas pembina tidak ditemukan.', 'PUSKESMAS_NOT_FOUND');
    puskesmasId = pk.id;
    targetKecamatan = pk.kecamatan;
  } else {
    const pk = await repo.findPuskesmasByUuid(existing.puskesmas_uuid);
    targetKecamatan = pk?.kecamatan;
  }

  let normalizedDesa = payload.desa_kelurahan;
  if (payload.desa_kelurahan || payload.puskesmas_uuid) {
    const desaName = payload.desa_kelurahan || existing.desa_kelurahan;
    const desa = await repo.findDesaByNameAndKecamatan(desaName, targetKecamatan);
    if (!desa) {
      throw new AppError(
        422,
        `Desa/Kelurahan '${desaName}' tidak terdaftar di Kecamatan ${targetKecamatan}, Kabupaten Jember.`,
        'INVALID_DESA'
      );
    }
    normalizedDesa = desa.nama_desa_kelurahan;
  }

  return repo.updatePosyandu(uuid, {
    ...payload,
    puskesmas_id: payload.puskesmas_uuid ? puskesmasId : undefined,
    desa_kelurahan: normalizedDesa
  });
}

async function deletePosyandu(uuid) {
  const deleted = await repo.softDeletePosyandu(uuid);
  if (!deleted) throw new AppError(404, 'Posyandu tidak ditemukan.', 'NOT_FOUND');
}

// ---------------- USERS ----------------
async function listUsers(userContext, query) {
  const filters = {
    role: query.role || undefined,
    q: query.q?.trim() || undefined
  };
  if (userContext.role === 'kader') {
    filters.posyandu_id = userContext.posyanduId;
    filters.role = 'masyarakat';
  }
  return repo.findAllUsers(filters, parsePagination(query));
}

async function createUser(payload) {
  let puskesmasId = null;
  let posyanduId = null;

  if (payload.puskesmas_uuid) {
    const pk = await repo.findPuskesmasByUuid(payload.puskesmas_uuid);
    if (!pk) throw new AppError(404, 'Puskesmas tidak ditemukan.', 'PUSKESMAS_NOT_FOUND');
    puskesmasId = pk.id;
  }
  if (payload.posyandu_uuid) {
    const py = await repo.findPosyanduByUuid(payload.posyandu_uuid);
    if (!py) throw new AppError(404, 'Posyandu tidak ditemukan.', 'POSYANDU_NOT_FOUND');
    posyanduId = py.id;
  }

  const passwordHash = await bcrypt.hash(payload.password, BCRYPT_ROUNDS);
  return repo.createUser({
    uuid: uuidv4(),
    nik: payload.nik,
    nama_lengkap: payload.nama_lengkap,
    email: payload.email,
    no_hp: payload.no_hp,
    password_hash: passwordHash,
    role: payload.role,
    puskesmas_id: puskesmasId,
    posyandu_id: posyanduId,
    is_active: true
  });
}

// ---------------- BALITA ----------------
async function listBalita(userContext, query = {}) {
  const scope = { q: query.q?.trim() || undefined };
  if (userContext.role === 'masyarakat') scope.orang_tua_id = userContext.userId;
  else if (userContext.role === 'kader') scope.posyandu_id = userContext.posyanduId;
  else if (userContext.role === 'puskesmas') scope.puskesmas_id = userContext.puskesmasId;
  return repo.findAllBalita(scope, parsePagination(query));
}

async function getBalita(userContext, uuid) {
  const balita = await repo.findBalitaByUuid(uuid);
  if (!balita) throw new AppError(404, 'Data balita tidak ditemukan.', 'BALITA_NOT_FOUND');

  if (userContext.role === 'masyarakat' && balita.orang_tua_id !== userContext.userId) {
    throw new AppError(403, 'Akses ditolak untuk data balita ini.', 'FORBIDDEN');
  }
  if (userContext.role === 'kader' && balita.posyandu_id !== userContext.posyanduId) {
    throw new AppError(403, 'Akses ditolak di luar wilayah Posyandu Anda.', 'FORBIDDEN');
  }
  if (userContext.role === 'puskesmas' && balita.puskesmas_id !== userContext.puskesmasId) {
    throw new AppError(403, 'Akses ditolak di luar wilayah Puskesmas Anda.', 'FORBIDDEN');
  }
  return balita;
}

async function createBalita(userContext, payload) {
  const parent = await repo.findUserByUuid(payload.orang_tua_uuid);
  if (!parent) throw new AppError(404, 'Akun orang tua/wali tidak ditemukan.', 'PARENT_NOT_FOUND');

  const posyandu = await repo.findPosyanduByUuid(payload.posyandu_uuid);
  if (!posyandu) throw new AppError(404, 'Unit Posyandu tidak ditemukan.', 'POSYANDU_NOT_FOUND');

  if (userContext.role === 'kader' && posyandu.id !== userContext.posyanduId) {
    throw new AppError(403, 'Kader hanya dapat mendaftarkan balita pada Posyandu tempat bertugas.', 'FORBIDDEN');
  }

  return repo.createBalita({
    uuid: uuidv4(),
    orang_tua_id: parent.id,
    posyandu_id: posyandu.id,
    nik_balita: payload.nik_balita,
    nama_balita: payload.nama_balita,
    jenis_kelamin: payload.jenis_kelamin,
    tanggal_lahir: payload.tanggal_lahir,
    berat_lahir_kg: payload.berat_lahir_kg,
    panjang_lahir_cm: payload.panjang_lahir_cm,
    anak_ke: payload.anak_ke
  });
}

async function updateBalita(userContext, uuid, payload) {
  const existing = await repo.findBalitaByUuid(uuid);
  if (!existing) throw new AppError(404, 'Data balita tidak ditemukan.', 'BALITA_NOT_FOUND');

  if (userContext.role === 'kader' && existing.posyandu_id !== userContext.posyanduId) {
    throw new AppError(403, 'Kader hanya dapat memperbarui data balita di Posyandu tempat bertugas.', 'FORBIDDEN');
  }

  let orangTuaId;
  if (payload.orang_tua_uuid) {
    const parent = await repo.findUserByUuid(payload.orang_tua_uuid);
    if (!parent) throw new AppError(404, 'Akun orang tua tidak ditemukan.', 'PARENT_NOT_FOUND');
    orangTuaId = parent.id;
  }

  let posyanduId;
  if (payload.posyandu_uuid) {
    const py = await repo.findPosyanduByUuid(payload.posyandu_uuid);
    if (!py) throw new AppError(404, 'Posyandu tidak ditemukan.', 'POSYANDU_NOT_FOUND');
    posyanduId = py.id;
  }

  return repo.updateBalita(uuid, { ...payload, orang_tua_id: orangTuaId, posyandu_id: posyanduId });
}

async function deleteBalita(userContext, uuid) {
  const existing = await repo.findBalitaByUuid(uuid);
  if (!existing) throw new AppError(404, 'Data balita tidak ditemukan.', 'BALITA_NOT_FOUND');
  if (userContext.role === 'kader' && existing.posyandu_id !== userContext.posyanduId) {
    throw new AppError(403, 'Akses ditolak.', 'FORBIDDEN');
  }
  await repo.softDeleteBalita(uuid);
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
