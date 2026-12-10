const pool = require('../config/db');

async function paginatedQuery(baseSelect, fromWhere, orderBy, params, pagination) {
  if (!pagination) {
    const [rows] = await pool.query(`${baseSelect} ${fromWhere} ${orderBy}`, params);
    return { rows, meta: null };
  }
  const { page, limit } = pagination;
  const offset = (page - 1) * limit;
  const [[countRow]] = await pool.query(`SELECT COUNT(*) AS total ${fromWhere}`, params);
  const total = Number(countRow?.total || 0);
  const [rows] = await pool.query(`${baseSelect} ${fromWhere} ${orderBy} LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    offset
  ]);
  return {
    rows,
    meta: {
      page,
      limit,
      total,
      total_pages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

// ---------------- PUSKESMAS ----------------
async function findAllPuskesmas(filters = {}, pagination = null) {
  let fromWhere = 'FROM puskesmas WHERE deleted_at IS NULL';
  const params = [];
  if (filters.q) {
    fromWhere += ' AND (nama_puskesmas LIKE ? OR kode_puskesmas LIKE ? OR kecamatan LIKE ?)';
    const like = `%${filters.q}%`;
    params.push(like, like, like);
  }
  return paginatedQuery(
    'SELECT id, uuid, kode_puskesmas, nama_puskesmas, kecamatan, alamat, no_telepon, created_at, updated_at',
    fromWhere,
    'ORDER BY nama_puskesmas ASC',
    params,
    pagination
  );
}

async function findPuskesmasByUuid(uuid) {
  const [rows] = await pool.query(
    'SELECT * FROM puskesmas WHERE uuid = ? AND deleted_at IS NULL LIMIT 1',
    [uuid]
  );
  return rows[0] || null;
}

async function createPuskesmas(data) {
  const [res] = await pool.query(
    'INSERT INTO puskesmas (uuid, kode_puskesmas, nama_puskesmas, kecamatan, alamat, no_telepon) VALUES (?, ?, ?, ?, ?, ?)',
    [data.uuid, data.kode_puskesmas, data.nama_puskesmas, data.kecamatan, data.alamat, data.no_telepon || null]
  );
  return findPuskesmasByUuid(data.uuid);
}

async function updatePuskesmas(uuid, data) {
  await pool.query(
    'UPDATE puskesmas SET kode_puskesmas = COALESCE(?, kode_puskesmas), nama_puskesmas = COALESCE(?, nama_puskesmas), kecamatan = COALESCE(?, kecamatan), alamat = COALESCE(?, alamat), no_telepon = COALESCE(?, no_telepon) WHERE uuid = ? AND deleted_at IS NULL',
    [data.kode_puskesmas ?? null, data.nama_puskesmas ?? null, data.kecamatan ?? null, data.alamat ?? null, data.no_telepon ?? null, uuid]
  );
  return findPuskesmasByUuid(uuid);
}

async function softDeletePuskesmas(uuid) {
  const [res] = await pool.query(
    'UPDATE puskesmas SET deleted_at = NOW() WHERE uuid = ? AND deleted_at IS NULL',
    [uuid]
  );
  return res.affectedRows > 0;
}

// ---------------- POSYANDU ----------------
async function findAllPosyandu(filters = {}, pagination = null) {
  let fromWhere = `
    FROM posyandu p
    JOIN puskesmas pk ON pk.id = p.puskesmas_id
    WHERE p.deleted_at IS NULL AND pk.deleted_at IS NULL
  `;
  const params = [];
  if (filters.puskesmas_id) {
    fromWhere += ' AND p.puskesmas_id = ?';
    params.push(filters.puskesmas_id);
  }
  if (filters.puskesmas_uuid) {
    fromWhere += ' AND pk.uuid = ?';
    params.push(filters.puskesmas_uuid);
  }
  if (filters.q) {
    fromWhere += ' AND (p.nama_posyandu LIKE ? OR p.desa_kelurahan LIKE ?)';
    const like = `%${filters.q}%`;
    params.push(like, like);
  }
  return paginatedQuery(
    `SELECT p.id, p.uuid, p.puskesmas_id, pk.uuid AS puskesmas_uuid, pk.nama_puskesmas,
            p.nama_posyandu, p.desa_kelurahan, p.rw, p.alamat, p.status_aktif, p.created_at`,
    fromWhere,
    'ORDER BY p.nama_posyandu ASC',
    params,
    pagination
  );
}

async function findPosyanduByUuid(uuid) {
  const [rows] = await pool.query(
    `SELECT p.*, pk.uuid AS puskesmas_uuid, pk.nama_puskesmas
     FROM posyandu p JOIN puskesmas pk ON pk.id = p.puskesmas_id
     WHERE p.uuid = ? AND p.deleted_at IS NULL LIMIT 1`,
    [uuid]
  );
  return rows[0] || null;
}

async function createPosyandu(data) {
  await pool.query(
    'INSERT INTO posyandu (uuid, puskesmas_id, nama_posyandu, desa_kelurahan, rw, alamat, status_aktif) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [data.uuid, data.puskesmas_id, data.nama_posyandu, data.desa_kelurahan, data.rw || null, data.alamat, data.status_aktif ?? true]
  );
  return findPosyanduByUuid(data.uuid);
}

async function updatePosyandu(uuid, data) {
  await pool.query(
    'UPDATE posyandu SET puskesmas_id = COALESCE(?, puskesmas_id), nama_posyandu = COALESCE(?, nama_posyandu), desa_kelurahan = COALESCE(?, desa_kelurahan), rw = COALESCE(?, rw), alamat = COALESCE(?, alamat), status_aktif = COALESCE(?, status_aktif) WHERE uuid = ? AND deleted_at IS NULL',
    [data.puskesmas_id ?? null, data.nama_posyandu ?? null, data.desa_kelurahan ?? null, data.rw ?? null, data.alamat ?? null, data.status_aktif ?? null, uuid]
  );
  return findPosyanduByUuid(uuid);
}

async function softDeletePosyandu(uuid) {
  const [res] = await pool.query(
    'UPDATE posyandu SET deleted_at = NOW() WHERE uuid = ? AND deleted_at IS NULL',
    [uuid]
  );
  return res.affectedRows > 0;
}

// ---------------- USERS ----------------
async function findUserByEmail(email) {
  const [rows] = await pool.query(
    `SELECT u.*, pk.uuid AS puskesmas_uuid, py.uuid AS posyandu_uuid
     FROM users u
     LEFT JOIN puskesmas pk ON pk.id = u.puskesmas_id
     LEFT JOIN posyandu py ON py.id = u.posyandu_id
     WHERE u.email = ? AND u.deleted_at IS NULL LIMIT 1`,
    [email]
  );
  return rows[0] || null;
}

async function findUserByUuid(uuid) {
  const [rows] = await pool.query(
    `SELECT u.id, u.uuid, u.nik, u.nama_lengkap, u.email, u.no_hp, u.role,
            u.puskesmas_id, pk.uuid AS puskesmas_uuid, pk.nama_puskesmas,
            u.posyandu_id, py.uuid AS posyandu_uuid, py.nama_posyandu,
            u.is_active, u.last_login_at, u.created_at
     FROM users u
     LEFT JOIN puskesmas pk ON pk.id = u.puskesmas_id
     LEFT JOIN posyandu py ON py.id = u.posyandu_id
     WHERE u.uuid = ? AND u.deleted_at IS NULL LIMIT 1`,
    [uuid]
  );
  return rows[0] || null;
}

async function findUserByUuidWithHash(uuid) {
  const [rows] = await pool.query(
    'SELECT id, uuid, password_hash FROM users WHERE uuid = ? AND deleted_at IS NULL LIMIT 1',
    [uuid]
  );
  return rows[0] || null;
}

async function findUserByEmailExcludingUuid(email, excludeUuid) {
  const [rows] = await pool.query(
    'SELECT id FROM users WHERE email = ? AND uuid <> ? AND deleted_at IS NULL LIMIT 1',
    [email, excludeUuid]
  );
  return rows[0] || null;
}

async function findUserByNikExcludingUuid(nik, excludeUuid) {
  const [rows] = await pool.query(
    'SELECT id FROM users WHERE nik = ? AND uuid <> ? AND deleted_at IS NULL LIMIT 1',
    [nik, excludeUuid]
  );
  return rows[0] || null;
}

async function updateUserProfile(uuid, data) {
  await pool.query(
    `UPDATE users SET
       nama_lengkap = COALESCE(?, nama_lengkap),
       email = COALESCE(?, email),
       no_hp = ?,
       nik = ?
     WHERE uuid = ? AND deleted_at IS NULL`,
    [
      data.nama_lengkap ?? null,
      data.email ?? null,
      data.no_hp ?? null,
      data.nik ?? null,
      uuid
    ]
  );
  return findUserByUuid(uuid);
}

async function updateUserPasswordHash(uuid, passwordHash) {
  const [res] = await pool.query(
    'UPDATE users SET password_hash = ? WHERE uuid = ? AND deleted_at IS NULL',
    [passwordHash, uuid]
  );
  return res.affectedRows > 0;
}

async function findAllUsers(filters = {}, pagination = null) {
  let fromWhere = `
    FROM users u
    LEFT JOIN puskesmas pk ON pk.id = u.puskesmas_id
    LEFT JOIN posyandu py ON py.id = u.posyandu_id
    WHERE u.deleted_at IS NULL
  `;
  const params = [];
  if (filters.role) {
    fromWhere += ' AND u.role = ?';
    params.push(filters.role);
  }
  if (filters.puskesmas_id) {
    fromWhere += ' AND u.puskesmas_id = ?';
    params.push(filters.puskesmas_id);
  }
  if (filters.posyandu_id) {
    fromWhere += ' AND u.posyandu_id = ?';
    params.push(filters.posyandu_id);
  }
  if (filters.q) {
    fromWhere += ' AND (u.nama_lengkap LIKE ? OR u.email LIKE ?)';
    const like = `%${filters.q}%`;
    params.push(like, like);
  }
  return paginatedQuery(
    `SELECT u.id, u.uuid, u.nik, u.nama_lengkap, u.email, u.no_hp, u.role,
            u.puskesmas_id, pk.uuid AS puskesmas_uuid, pk.nama_puskesmas,
            u.posyandu_id, py.uuid AS posyandu_uuid, py.nama_posyandu,
            u.is_active, u.created_at`,
    fromWhere,
    'ORDER BY u.created_at DESC',
    params,
    pagination
  );
}

async function createUser(data) {
  await pool.query(
    'INSERT INTO users (uuid, nik, nama_lengkap, email, no_hp, password_hash, role, puskesmas_id, posyandu_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      data.uuid,
      data.nik || null,
      data.nama_lengkap,
      data.email,
      data.no_hp || null,
      data.password_hash,
      data.role,
      data.puskesmas_id || null,
      data.posyandu_id || null,
      data.is_active ?? true
    ]
  );
  return findUserByUuid(data.uuid);
}

async function updateLastLogin(userId) {
  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [userId]);
}

// ---------------- BALITA ----------------
async function findAllBalita(scope = {}, pagination = null) {
  let fromWhere = `
    FROM balita b
    JOIN users u ON u.id = b.orang_tua_id
    JOIN posyandu py ON py.id = b.posyandu_id
    JOIN puskesmas pk ON pk.id = py.puskesmas_id
    WHERE b.deleted_at IS NULL
  `;
  const params = [];
  if (scope.orang_tua_id) {
    fromWhere += ' AND b.orang_tua_id = ?';
    params.push(scope.orang_tua_id);
  }
  if (scope.posyandu_id) {
    fromWhere += ' AND b.posyandu_id = ?';
    params.push(scope.posyandu_id);
  }
  if (scope.puskesmas_id) {
    fromWhere += ' AND py.puskesmas_id = ?';
    params.push(scope.puskesmas_id);
  }
  if (scope.q) {
    fromWhere += ' AND (b.nama_balita LIKE ? OR u.nama_lengkap LIKE ?)';
    const like = `%${scope.q}%`;
    params.push(like, like);
  }
  return paginatedQuery(
    `SELECT b.id, b.uuid, b.orang_tua_id, u.uuid AS orang_tua_uuid, u.nama_lengkap AS nama_orang_tua,
            b.posyandu_id, py.uuid AS posyandu_uuid, py.nama_posyandu,
            py.puskesmas_id, pk.uuid AS puskesmas_uuid,
            b.nik_balita, b.nama_balita, b.jenis_kelamin, b.tanggal_lahir,
            b.berat_lahir_kg, b.panjang_lahir_cm, b.anak_ke, b.created_at`,
    fromWhere,
    'ORDER BY b.nama_balita ASC',
    params,
    pagination
  );
}

async function findBalitaByUuid(uuid) {
  const [rows] = await pool.query(
    `SELECT b.*, u.uuid AS orang_tua_uuid, u.nama_lengkap AS nama_orang_tua,
            py.uuid AS posyandu_uuid, py.nama_posyandu, py.puskesmas_id, pk.uuid AS puskesmas_uuid
     FROM balita b
     JOIN users u ON u.id = b.orang_tua_id
     JOIN posyandu py ON py.id = b.posyandu_id
     JOIN puskesmas pk ON pk.id = py.puskesmas_id
     WHERE b.uuid = ? AND b.deleted_at IS NULL LIMIT 1`,
    [uuid]
  );
  return rows[0] || null;
}

async function createBalita(data) {
  await pool.query(
    'INSERT INTO balita (uuid, orang_tua_id, posyandu_id, nik_balita, nama_balita, jenis_kelamin, tanggal_lahir, berat_lahir_kg, panjang_lahir_cm, anak_ke) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      data.uuid,
      data.orang_tua_id,
      data.posyandu_id,
      data.nik_balita || null,
      data.nama_balita,
      data.jenis_kelamin,
      data.tanggal_lahir,
      data.berat_lahir_kg ?? null,
      data.panjang_lahir_cm ?? null,
      data.anak_ke ?? 1
    ]
  );
  return findBalitaByUuid(data.uuid);
}

async function updateBalita(uuid, data) {
  await pool.query(
    `UPDATE balita SET
       orang_tua_id = COALESCE(?, orang_tua_id),
       posyandu_id = COALESCE(?, posyandu_id),
       nik_balita = COALESCE(?, nik_balita),
       nama_balita = COALESCE(?, nama_balita),
       jenis_kelamin = COALESCE(?, jenis_kelamin),
       tanggal_lahir = COALESCE(?, tanggal_lahir),
       berat_lahir_kg = COALESCE(?, berat_lahir_kg),
       panjang_lahir_cm = COALESCE(?, panjang_lahir_cm),
       anak_ke = COALESCE(?, anak_ke)
     WHERE uuid = ? AND deleted_at IS NULL`,
    [
      data.orang_tua_id ?? null,
      data.posyandu_id ?? null,
      data.nik_balita ?? null,
      data.nama_balita ?? null,
      data.jenis_kelamin ?? null,
      data.tanggal_lahir ?? null,
      data.berat_lahir_kg ?? null,
      data.panjang_lahir_cm ?? null,
      data.anak_ke ?? null,
      uuid
    ]
  );
  return findBalitaByUuid(uuid);
}

async function softDeleteBalita(uuid) {
  const [res] = await pool.query(
    'UPDATE balita SET deleted_at = NOW() WHERE uuid = ? AND deleted_at IS NULL',
    [uuid]
  );
  return res.affectedRows > 0;
}

// ---------------- WILAYAH KABUPATEN JEMBER ----------------
async function findAllKecamatan() {
  const [rows] = await pool.query(
    'SELECT id, kode_kecamatan, nama_kecamatan FROM master_kecamatan ORDER BY nama_kecamatan ASC'
  );
  return rows;
}

async function findKecamatanByName(namaKecamatan) {
  const [rows] = await pool.query(
    'SELECT id, kode_kecamatan, nama_kecamatan FROM master_kecamatan WHERE LOWER(nama_kecamatan) = LOWER(?) LIMIT 1',
    [String(namaKecamatan || '').trim()]
  );
  return rows[0] || null;
}

async function findDesaByKecamatan(filters = {}) {
  let sql = `
    SELECT d.id, d.kecamatan_id, k.kode_kecamatan, k.nama_kecamatan,
           d.kode_desa, d.nama_desa_kelurahan, d.tipe
    FROM master_desa_kelurahan d
    JOIN master_kecamatan k ON k.id = d.kecamatan_id
    WHERE 1=1
  `;
  const params = [];
  if (filters.kecamatan_id) {
    sql += ' AND d.kecamatan_id = ?';
    params.push(Number(filters.kecamatan_id));
  }
  if (filters.kecamatan) {
    sql += ' AND LOWER(k.nama_kecamatan) = LOWER(?)';
    params.push(String(filters.kecamatan).trim());
  }
  sql += ' ORDER BY d.nama_desa_kelurahan ASC';
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function findDesaByNameAndKecamatan(namaDesa, namaKecamatan) {
  const [rows] = await pool.query(
    `SELECT d.id, d.kode_desa, d.nama_desa_kelurahan, d.tipe, k.nama_kecamatan
     FROM master_desa_kelurahan d
     JOIN master_kecamatan k ON k.id = d.kecamatan_id
     WHERE LOWER(d.nama_desa_kelurahan) = LOWER(?) AND LOWER(k.nama_kecamatan) = LOWER(?)
     LIMIT 1`,
    [String(namaDesa || '').trim(), String(namaKecamatan || '').trim()]
  );
  return rows[0] || null;
}

module.exports = {
  findAllPuskesmas,
  findPuskesmasByUuid,
  createPuskesmas,
  updatePuskesmas,
  softDeletePuskesmas,
  findAllPosyandu,
  findPosyanduByUuid,
  createPosyandu,
  updatePosyandu,
  softDeletePosyandu,
  findUserByEmail,
  findUserByUuid,
  findUserByUuidWithHash,
  findUserByEmailExcludingUuid,
  findUserByNikExcludingUuid,
  updateUserProfile,
  updateUserPasswordHash,
  findAllUsers,
  createUser,
  updateLastLogin,
  findAllBalita,
  findBalitaByUuid,
  createBalita,
  updateBalita,
  softDeleteBalita,
  findAllKecamatan,
  findKecamatanByName,
  findDesaByKecamatan,
  findDesaByNameAndKecamatan
};
