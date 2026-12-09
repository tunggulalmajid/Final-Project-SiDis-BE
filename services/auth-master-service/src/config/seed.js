const bcrypt = require('bcryptjs');
const pool = require('./db');
const JEMBER_REGIONS = require('./jemberRegionsData');

async function ensureJemberRegionsSeeded() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS master_kecamatan (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        kode_kecamatan VARCHAR(10) NOT NULL,
        nama_kecamatan VARCHAR(100) NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_kecamatan_kode (kode_kecamatan),
        UNIQUE KEY uq_kecamatan_nama (nama_kecamatan)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS master_desa_kelurahan (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        kecamatan_id BIGINT UNSIGNED NOT NULL,
        kode_desa VARCHAR(15) NOT NULL,
        nama_desa_kelurahan VARCHAR(100) NOT NULL,
        tipe ENUM('Desa', 'Kelurahan') NOT NULL DEFAULT 'Desa',
        PRIMARY KEY (id),
        UNIQUE KEY uq_desa_kode (kode_desa),
        UNIQUE KEY uq_desa_kecamatan_nama (kecamatan_id, nama_desa_kelurahan),
        CONSTRAINT fk_desa_kecamatan FOREIGN KEY (kecamatan_id) REFERENCES master_kecamatan (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [cntRows] = await pool.query('SELECT COUNT(*) AS cnt FROM master_desa_kelurahan');
    if (cntRows[0].cnt >= 248) return;

    for (const kec of JEMBER_REGIONS) {
      await pool.query(
        'INSERT IGNORE INTO master_kecamatan (kode_kecamatan, nama_kecamatan) VALUES (?, ?)',
        [kec.kode, kec.nama]
      );
      const [kecRows] = await pool.query(
        'SELECT id FROM master_kecamatan WHERE kode_kecamatan = ? LIMIT 1',
        [kec.kode]
      );
      const kecId = kecRows[0]?.id;
      if (!kecId) continue;

      for (let i = 0; i < kec.desa.length; i += 1) {
        const d = kec.desa[i];
        const kodeDesa = `${kec.kode}${String(i + 1).padStart(4, '0')}`;
        await pool.query(
          'INSERT IGNORE INTO master_desa_kelurahan (kecamatan_id, kode_desa, nama_desa_kelurahan, tipe) VALUES (?, ?, ?, ?)',
          [kecId, kodeDesa, d.nama, d.tipe]
        );
      }
    }
    console.log('[Seed] Master wilayah Kabupaten Jember (31 Kecamatan, 248 Desa/Kelurahan) siap.');
  } catch (err) {
    console.warn('[Seed Jember Regions] Skipped or failed:', err.message);
  }
}

async function seedDemoData() {
  await ensureJemberRegionsSeeded();
  try {
    const [existing] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
    if (existing[0].cnt > 0) return;

    const passwordHash = await bcrypt.hash('Password123!', 12);

    await pool.query(
      `INSERT IGNORE INTO users (id, uuid, nik, nama_lengkap, email, no_hp, password_hash, role, puskesmas_id, posyandu_id, is_active)
       VALUES
         (1, '33333333-3333-4333-8333-333333333301', '3509000000000001', 'Administrator Sistem', 'admin@posyandu.id', '081100000001', ?, 'admin', NULL, NULL, TRUE),
         (2, '33333333-3333-4333-8333-333333333302', '3509000000000002', 'Bidan Dewi Sartika', 'puskesmas1@posyandu.id', '081100000002', ?, 'puskesmas', 1, NULL, TRUE),
         (3, '33333333-3333-4333-8333-333333333303', '3509000000000003', 'Kader Rina Wati', 'kader1@posyandu.id', '081100000003', ?, 'kader', NULL, 1, TRUE),
         (4, '33333333-3333-4333-8333-333333333304', '3509000000000004', 'Siti Aminah', 'ortu1@posyandu.id', '081100000004', ?, 'masyarakat', NULL, 1, TRUE)`,
      [passwordHash, passwordHash, passwordHash, passwordHash]
    );

    await pool.query(
      `INSERT IGNORE INTO balita (id, uuid, orang_tua_id, posyandu_id, nik_balita, nama_balita, jenis_kelamin, tanggal_lahir, berat_lahir_kg, panjang_lahir_cm, anak_ke)
       VALUES
         (1, '44444444-4444-4444-8444-444444444401', 4, 1, '3509000000001001', 'Ahmad Zaki', 'L', '2025-01-15', 3.20, 49.50, 1)`,
      []
    );

    await pool.query(
      `INSERT IGNORE INTO artikel_edukasi (id, uuid, penulis_id, judul, slug, kategori, ringkasan, konten, status_publikasi, published_at)
       VALUES
         (1, '55555555-5555-4555-8555-555555555501', 2, 'Panduan MPASI Gizi Seimbang untuk Mencegah Stunting', 'panduan-mpasi-gizi-seimbang', 'pencegahan_stunting', 'Tips menyusun menu MPASI kaya protein hewani untuk balita usia 6-24 bulan.', 'Pemberian Makanan Pendamping ASI (MPASI) yang tepat waktu, adekuat, aman, dan diberikan secara responsif sangat penting untuk mencegah stunting pada 1000 Hari Pertama Kehidupan.', 'published', NOW())`,
      []
    );

    console.log('[Seed] Initial demo users, balita, and article seeded.');
  } catch (err) {
    console.warn('[Seed] Skipped or failed:', err.message);
  }
}

module.exports = { seedDemoData };
