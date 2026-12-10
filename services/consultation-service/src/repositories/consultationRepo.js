const pool = require('../config/db');

async function findAllConsultations(scope = {}, pagination = null) {
  let fromWhere = `
    FROM konsultasi_tumbuh_kembang k
    JOIN balita b ON b.id = k.balita_id
    JOIN posyandu py ON py.id = b.posyandu_id
    JOIN puskesmas pk ON pk.id = k.puskesmas_id
    JOIN users u ON u.id = k.pengaju_id
    LEFT JOIN pengukuran_balita pb ON pb.id = k.pengukuran_terakhir_id
    WHERE 1=1
  `;
  const params = [];
  if (scope.pengaju_id) {
    fromWhere += ' AND (k.pengaju_id = ? OR b.orang_tua_id = ?)';
    params.push(scope.pengaju_id, scope.pengaju_id);
  }
  if (scope.posyandu_id) {
    fromWhere += ' AND b.posyandu_id = ?';
    params.push(scope.posyandu_id);
  }
  if (scope.puskesmas_id) {
    fromWhere += ' AND k.puskesmas_id = ?';
    params.push(scope.puskesmas_id);
  }
  if (scope.status) {
    fromWhere += ' AND k.status_tiket = ?';
    params.push(scope.status);
  }
  if (scope.q) {
    fromWhere += ' AND (k.kode_tiket LIKE ? OR b.nama_balita LIKE ?)';
    const like = `%${scope.q}%`;
    params.push(like, like);
  }

  const baseSelect = `
    SELECT k.*, b.uuid AS balita_uuid, b.nama_balita, b.jenis_kelamin, b.tanggal_lahir,
           u.uuid AS pengaju_uuid, u.nama_lengkap AS nama_pengaju,
           pk.uuid AS puskesmas_uuid, pk.nama_puskesmas,
           py.uuid AS posyandu_uuid, py.nama_posyandu,
           pb.uuid AS pengukuran_terakhir_uuid, pb.berat_badan_kg, pb.tinggi_badan_cm,
           pb.status_gizi_bb_u, pb.status_gizi_tb_u, pb.status_gizi_bb_tb
  `;
  const orderBy = ' ORDER BY k.created_at DESC';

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

async function findConsultationByUuid(uuid) {
  const [rows] = await pool.query(
    `SELECT k.*, b.uuid AS balita_uuid, b.nama_balita, b.orang_tua_id, b.posyandu_id,
            u.uuid AS pengaju_uuid, u.nama_lengkap AS nama_pengaju,
            pk.uuid AS puskesmas_uuid, pk.nama_puskesmas,
            pb.uuid AS pengukuran_terakhir_uuid, pb.tanggal_ukur, pb.usia_bulan,
            pb.berat_badan_kg, pb.tinggi_badan_cm,
            pb.status_gizi_bb_u, pb.status_gizi_tb_u, pb.status_gizi_bb_tb
     FROM konsultasi_tumbuh_kembang k
     JOIN balita b ON b.id = k.balita_id
     JOIN puskesmas pk ON pk.id = k.puskesmas_id
     JOIN users u ON u.id = k.pengaju_id
     LEFT JOIN pengukuran_balita pb ON pb.id = k.pengukuran_terakhir_id
     WHERE k.uuid = ? LIMIT 1`,
    [uuid]
  );
  if (!rows[0]) return null;

  const [followUps] = await pool.query(
    'SELECT * FROM tindak_lanjut_medis WHERE konsultasi_id = ? LIMIT 1',
    [rows[0].id]
  );
  return { ...rows[0], tindak_lanjut: followUps[0] || null };
}

async function createConsultation(data) {
  await pool.query(
    `INSERT INTO konsultasi_tumbuh_kembang
     (uuid, kode_tiket, balita_id, pengaju_id, peran_pengaju, puskesmas_id, pengukuran_terakhir_id, keluhan_utama, status_tiket)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_konfirmasi')`,
    [
      data.uuid,
      data.kode_tiket,
      data.balita_id,
      data.pengaju_id,
      data.peran_pengaju,
      data.puskesmas_id,
      data.pengukuran_terakhir_id || null,
      data.keluhan_utama
    ]
  );
  return findConsultationByUuid(data.uuid);
}

async function confirmConsultationOptimistic(uuid, expectedVersion, data) {
  const [res] = await pool.query(
    `UPDATE konsultasi_tumbuh_kembang
     SET status_tiket = 'dikonfirmasi',
         petugas_puskesmas_id = ?,
         jadwal_konsultasi = ?,
         metode_konsultasi = ?,
         catatan_konfirmasi = ?,
         version = version + 1
     WHERE uuid = ? AND version = ? AND status_tiket = 'menunggu_konfirmasi'`,
    [
      data.petugas_puskesmas_id,
      data.jadwal_konsultasi,
      data.metode_konsultasi,
      data.catatan_konfirmasi || null,
      uuid,
      expectedVersion
    ]
  );
  return res.affectedRows > 0;
}

async function rejectConsultation(uuid, petugasId, catatan) {
  const [res] = await pool.query(
    `UPDATE konsultasi_tumbuh_kembang
     SET status_tiket = 'ditolak',
         petugas_puskesmas_id = ?,
         catatan_konfirmasi = ?,
         version = version + 1
     WHERE uuid = ? AND status_tiket = 'menunggu_konfirmasi'`,
    [petugasId, catatan || 'Tiket konsultasi ditolak.', uuid]
  );
  return res.affectedRows > 0;
}

async function createFollowUpAndComplete(konsultasiId, data) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO tindak_lanjut_medis
       (uuid, konsultasi_id, petugas_puskesmas_id, diagnosis_ringkas, rekomendasi_intervensi,
        pemberian_pmt_pemulihan, perlu_rujukan_rs, tanggal_tindak_lanjut)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.uuid,
        konsultasiId,
        data.petugas_puskesmas_id,
        data.diagnosis_ringkas,
        data.rekomendasi_intervensi,
        data.pemberian_pmt_pemulihan,
        data.perlu_rujukan_rs,
        data.tanggal_tindak_lanjut
      ]
    );
    await conn.query(
      `UPDATE konsultasi_tumbuh_kembang SET status_tiket = 'selesai', version = version + 1 WHERE id = ?`,
      [konsultasiId]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.close();
  }
}

// ---------------- FR-13: REGIONAL SUMMARY ----------------
async function getRegionalSummary({ puskesmasId, posyanduUuid, startDate, endDate }) {
  const whereMaster = ['py.deleted_at IS NULL', 'pk.deleted_at IS NULL'];
  const masterParams = [];
  if (puskesmasId) {
    whereMaster.push('py.puskesmas_id = ?');
    masterParams.push(puskesmasId);
  }
  if (posyanduUuid) {
    whereMaster.push('py.uuid = ?');
    masterParams.push(posyanduUuid);
  }

  const [balitaAgg] = await pool.query(
    `SELECT COUNT(b.id) AS total_balita
     FROM balita b
     JOIN posyandu py ON py.id = b.posyandu_id
     JOIN puskesmas pk ON pk.id = py.puskesmas_id
     WHERE b.deleted_at IS NULL AND ${whereMaster.join(' AND ')}`,
    masterParams
  );

  const measureConditions = ['p.deleted_at IS NULL', ...whereMaster];
  const measureParams = [...masterParams];
  if (startDate) {
    measureConditions.push('p.tanggal_ukur >= ?');
    measureParams.push(startDate);
  }
  if (endDate) {
    measureConditions.push('p.tanggal_ukur <= ?');
    measureParams.push(endDate);
  }

  const [measureAgg] = await pool.query(
    `SELECT
       COUNT(p.id) AS total_pengukuran,
       COUNT(DISTINCT p.balita_id) AS balita_ditimbang,
       SUM(CASE WHEN p.status_gizi_tb_u = 'Normal' THEN 1 ELSE 0 END) AS tb_u_normal,
       SUM(CASE WHEN p.status_gizi_tb_u = 'Pendek' THEN 1 ELSE 0 END) AS tb_u_pendek,
       SUM(CASE WHEN p.status_gizi_tb_u = 'Sangat Pendek' THEN 1 ELSE 0 END) AS tb_u_sangat_pendek,
       SUM(CASE WHEN p.status_gizi_bb_tb IN ('Gizi Kurang', 'Gizi Buruk') THEN 1 ELSE 0 END) AS wasting_kasus
     FROM pengukuran_balita p
     JOIN posyandu py ON py.id = p.posyandu_id
     JOIN puskesmas pk ON pk.id = py.puskesmas_id
     WHERE ${measureConditions.join(' AND ')}`,
    measureParams
  );

  const consultConditions = [...whereMaster];
  const consultParams = [...masterParams];
  if (startDate) {
    consultConditions.push('DATE(k.created_at) >= ?');
    consultParams.push(startDate);
  }
  if (endDate) {
    consultConditions.push('DATE(k.created_at) <= ?');
    consultParams.push(endDate);
  }

  const [consultAgg] = await pool.query(
    `SELECT
       COUNT(k.id) AS total_konsultasi,
       SUM(CASE WHEN k.status_tiket = 'menunggu_konfirmasi' THEN 1 ELSE 0 END) AS menunggu_konfirmasi,
       SUM(CASE WHEN k.status_tiket = 'dikonfirmasi' THEN 1 ELSE 0 END) AS dikonfirmasi,
       SUM(CASE WHEN k.status_tiket = 'selesai' THEN 1 ELSE 0 END) AS selesai,
       SUM(CASE WHEN k.status_tiket = 'ditolak' THEN 1 ELSE 0 END) AS ditolak
     FROM konsultasi_tumbuh_kembang k
     JOIN balita b ON b.id = k.balita_id
     JOIN posyandu py ON py.id = b.posyandu_id
     JOIN puskesmas pk ON pk.id = py.puskesmas_id
     WHERE ${consultConditions.join(' AND ')}`,
    consultParams
  );

  const [perPosyandu] = await pool.query(
    `SELECT py.uuid AS posyandu_uuid, py.nama_posyandu, py.desa_kelurahan, pk.nama_puskesmas,
            COUNT(DISTINCT b.id) AS total_balita,
            COUNT(DISTINCT p.balita_id) AS balita_ditimbang,
            SUM(CASE WHEN p.status_gizi_tb_u IN ('Pendek', 'Sangat Pendek') THEN 1 ELSE 0 END) AS indikasi_stunting
     FROM posyandu py
     JOIN puskesmas pk ON pk.id = py.puskesmas_id
     LEFT JOIN balita b ON b.posyandu_id = py.id AND b.deleted_at IS NULL
     LEFT JOIN pengukuran_balita p ON p.balita_id = b.id AND p.deleted_at IS NULL
     WHERE ${whereMaster.join(' AND ')}
     GROUP BY py.id, py.uuid, py.nama_posyandu, py.desa_kelurahan, pk.nama_puskesmas
     ORDER BY py.nama_posyandu ASC`,
    masterParams
  );

  return {
    ringkasan: {
      total_balita: Number(balitaAgg[0]?.total_balita || 0),
      total_pengukuran: Number(measureAgg[0]?.total_pengukuran || 0),
      balita_ditimbang: Number(measureAgg[0]?.balita_ditimbang || 0),
      distribusi_tb_u: {
        normal: Number(measureAgg[0]?.tb_u_normal || 0),
        pendek: Number(measureAgg[0]?.tb_u_pendek || 0),
        sangat_pendek: Number(measureAgg[0]?.tb_u_sangat_pendek || 0)
      },
      wasting_kasus: Number(measureAgg[0]?.wasting_kasus || 0),
      konsultasi: {
        total: Number(consultAgg[0]?.total_konsultasi || 0),
        menunggu_konfirmasi: Number(consultAgg[0]?.menunggu_konfirmasi || 0),
        dikonfirmasi: Number(consultAgg[0]?.dikonfirmasi || 0),
        selesai: Number(consultAgg[0]?.selesai || 0),
        ditolak: Number(consultAgg[0]?.ditolak || 0)
      }
    },
    per_posyandu: perPosyandu
  };
}

module.exports = {
  findAllConsultations,
  findConsultationByUuid,
  createConsultation,
  confirmConsultationOptimistic,
  rejectConsultation,
  createFollowUpAndComplete,
  getRegionalSummary
};
