-- ============================================================================
-- Schema: db_posyandu (Based on docs/ERD.md - 12 Tables)
-- Engine: MySQL 8.0 (InnoDB, utf8mb4_unicode_ci)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS db_posyandu
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE db_posyandu;

-- 1. puskesmas (Owned by: auth-master-service)
CREATE TABLE IF NOT EXISTS puskesmas (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  kode_puskesmas VARCHAR(20) NOT NULL,
  nama_puskesmas VARCHAR(150) NOT NULL,
  kecamatan VARCHAR(100) NOT NULL,
  alamat TEXT NOT NULL,
  no_telepon VARCHAR(20) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_puskesmas_uuid (uuid),
  UNIQUE KEY uq_puskesmas_kode (kode_puskesmas),
  KEY idx_puskesmas_kecamatan (kecamatan)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. posyandu (Owned by: auth-master-service)
CREATE TABLE IF NOT EXISTS posyandu (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  puskesmas_id BIGINT UNSIGNED NOT NULL,
  nama_posyandu VARCHAR(150) NOT NULL,
  desa_kelurahan VARCHAR(100) NOT NULL,
  rw VARCHAR(10) NULL,
  alamat TEXT NOT NULL,
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_posyandu_uuid (uuid),
  KEY idx_posyandu_desa (desa_kelurahan),
  CONSTRAINT fk_posyandu_puskesmas FOREIGN KEY (puskesmas_id) REFERENCES puskesmas (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. users (Owned by: auth-master-service)
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  nik VARCHAR(16) NULL,
  nama_lengkap VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL,
  no_hp VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'puskesmas', 'kader', 'masyarakat') NOT NULL,
  puskesmas_id BIGINT UNSIGNED NULL,
  posyandu_id BIGINT UNSIGNED NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_uuid (uuid),
  UNIQUE KEY uq_users_nik (nik),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role),
  CONSTRAINT fk_users_puskesmas FOREIGN KEY (puskesmas_id) REFERENCES puskesmas (id),
  CONSTRAINT fk_users_posyandu FOREIGN KEY (posyandu_id) REFERENCES posyandu (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. balita (Owned by: auth-master-service)
CREATE TABLE IF NOT EXISTS balita (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  orang_tua_id BIGINT UNSIGNED NOT NULL,
  posyandu_id BIGINT UNSIGNED NOT NULL,
  nik_balita VARCHAR(16) NULL,
  nama_balita VARCHAR(150) NOT NULL,
  jenis_kelamin ENUM('L', 'P') NOT NULL,
  tanggal_lahir DATE NOT NULL,
  berat_lahir_kg DECIMAL(4,2) NULL,
  panjang_lahir_cm DECIMAL(5,2) NULL,
  anak_ke TINYINT UNSIGNED NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_balita_uuid (uuid),
  UNIQUE KEY uq_balita_nik (nik_balita),
  KEY idx_balita_tgl_lahir (tanggal_lahir),
  CONSTRAINT fk_balita_orang_tua FOREIGN KEY (orang_tua_id) REFERENCES users (id),
  CONSTRAINT fk_balita_posyandu FOREIGN KEY (posyandu_id) REFERENCES posyandu (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. jadwal_posyandu (Owned by: measurement-service)
CREATE TABLE IF NOT EXISTS jadwal_posyandu (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  posyandu_id BIGINT UNSIGNED NOT NULL,
  dibuat_oleh_id BIGINT UNSIGNED NOT NULL,
  judul_kegiatan VARCHAR(150) NOT NULL,
  tanggal_kegiatan DATE NOT NULL,
  waktu_mulai TIME NOT NULL,
  waktu_selesai TIME NOT NULL,
  lokasi_detail VARCHAR(255) NULL,
  keterangan TEXT NULL,
  status ENUM('terjadwal', 'berlangsung', 'selesai', 'dibatalkan') NOT NULL DEFAULT 'terjadwal',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_jadwal_uuid (uuid),
  KEY idx_jadwal_tanggal (tanggal_kegiatan, status),
  CONSTRAINT fk_jadwal_posyandu FOREIGN KEY (posyandu_id) REFERENCES posyandu (id),
  CONSTRAINT fk_jadwal_dibuat_oleh FOREIGN KEY (dibuat_oleh_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. pengukuran_balita (Owned by: measurement-service)
CREATE TABLE IF NOT EXISTS pengukuran_balita (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  balita_id BIGINT UNSIGNED NOT NULL,
  posyandu_id BIGINT UNSIGNED NOT NULL,
  jadwal_id BIGINT UNSIGNED NULL,
  kader_id BIGINT UNSIGNED NOT NULL,
  tanggal_ukur DATE NOT NULL,
  usia_bulan SMALLINT UNSIGNED NOT NULL,
  berat_badan_kg DECIMAL(5,2) NOT NULL,
  tinggi_badan_cm DECIMAL(5,2) NOT NULL,
  cara_ukur ENUM('berdiri', 'telentang') NOT NULL DEFAULT 'berdiri',
  z_score_bb_u DECIMAL(5,2) NULL,
  z_score_tb_u DECIMAL(5,2) NULL,
  z_score_bb_tb DECIMAL(5,2) NULL,
  status_gizi_bb_u VARCHAR(50) NULL,
  status_gizi_tb_u VARCHAR(50) NULL,
  status_gizi_bb_tb VARCHAR(50) NULL,
  catatan_kader TEXT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pengukuran_uuid (uuid),
  UNIQUE KEY uq_balita_tanggal (balita_id, tanggal_ukur),
  KEY idx_ukur_status_stunting (status_gizi_tb_u, tanggal_ukur),
  CONSTRAINT fk_ukur_balita FOREIGN KEY (balita_id) REFERENCES balita (id),
  CONSTRAINT fk_ukur_posyandu FOREIGN KEY (posyandu_id) REFERENCES posyandu (id),
  CONSTRAINT fk_ukur_jadwal FOREIGN KEY (jadwal_id) REFERENCES jadwal_posyandu (id),
  CONSTRAINT fk_ukur_kader FOREIGN KEY (kader_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. riwayat_simulasi_gizi (Owned by: measurement-service)
CREATE TABLE IF NOT EXISTS riwayat_simulasi_gizi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  balita_id BIGINT UNSIGNED NULL,
  jenis_kelamin ENUM('L', 'P') NOT NULL,
  tanggal_lahir DATE NOT NULL,
  tanggal_simulasi DATE NOT NULL,
  usia_bulan SMALLINT UNSIGNED NOT NULL,
  berat_badan_kg DECIMAL(5,2) NOT NULL,
  tinggi_badan_cm DECIMAL(5,2) NOT NULL,
  hasil_status_bb_u VARCHAR(50) NOT NULL,
  hasil_status_tb_u VARCHAR(50) NOT NULL,
  hasil_status_bb_tb VARCHAR(50) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_simulasi_uuid (uuid),
  CONSTRAINT fk_simulasi_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_simulasi_balita FOREIGN KEY (balita_id) REFERENCES balita (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. konsultasi_tumbuh_kembang (Owned by: consultation-service)
CREATE TABLE IF NOT EXISTS konsultasi_tumbuh_kembang (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  kode_tiket VARCHAR(30) NOT NULL,
  balita_id BIGINT UNSIGNED NOT NULL,
  pengaju_id BIGINT UNSIGNED NOT NULL,
  peran_pengaju ENUM('masyarakat', 'kader') NOT NULL,
  puskesmas_id BIGINT UNSIGNED NOT NULL,
  pengukuran_terakhir_id BIGINT UNSIGNED NULL,
  keluhan_utama TEXT NOT NULL,
  status_tiket ENUM('menunggu_konfirmasi', 'dikonfirmasi', 'selesai', 'ditolak') NOT NULL DEFAULT 'menunggu_konfirmasi',
  petugas_puskesmas_id BIGINT UNSIGNED NULL,
  jadwal_konsultasi DATETIME NULL,
  metode_konsultasi ENUM('daring', 'kunjungan_puskesmas') NULL,
  catatan_konfirmasi TEXT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_konsul_uuid (uuid),
  UNIQUE KEY uq_konsul_kode_tiket (kode_tiket),
  KEY idx_konsul_status_puskesmas (puskesmas_id, status_tiket),
  CONSTRAINT fk_konsul_balita FOREIGN KEY (balita_id) REFERENCES balita (id),
  CONSTRAINT fk_konsul_pengaju FOREIGN KEY (pengaju_id) REFERENCES users (id),
  CONSTRAINT fk_konsul_puskesmas FOREIGN KEY (puskesmas_id) REFERENCES puskesmas (id),
  CONSTRAINT fk_konsul_ukur FOREIGN KEY (pengukuran_terakhir_id) REFERENCES pengukuran_balita (id),
  CONSTRAINT fk_konsul_petugas FOREIGN KEY (petugas_puskesmas_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. tindak_lanjut_medis (Owned by: consultation-service)
CREATE TABLE IF NOT EXISTS tindak_lanjut_medis (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  konsultasi_id BIGINT UNSIGNED NOT NULL,
  petugas_puskesmas_id BIGINT UNSIGNED NOT NULL,
  diagnosis_ringkas TEXT NOT NULL,
  rekomendasi_intervensi TEXT NOT NULL,
  pemberian_pmt_pemulihan BOOLEAN NOT NULL,
  perlu_rujukan_rs BOOLEAN NOT NULL,
  tanggal_tindak_lanjut DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tl_uuid (uuid),
  UNIQUE KEY uq_tl_konsultasi (konsultasi_id),
  CONSTRAINT fk_tl_konsultasi FOREIGN KEY (konsultasi_id) REFERENCES konsultasi_tumbuh_kembang (id),
  CONSTRAINT fk_tl_petugas FOREIGN KEY (petugas_puskesmas_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. artikel_edukasi (Owned by: content-notif-service)
CREATE TABLE IF NOT EXISTS artikel_edukasi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  penulis_id BIGINT UNSIGNED NOT NULL,
  judul VARCHAR(200) NOT NULL,
  slug VARCHAR(220) NOT NULL,
  kategori ENUM('gizi_balita', 'pencegahan_stunting', 'imunisasi', 'tumbuh_kembang', 'kesehatan_ibu') NOT NULL,
  ringkasan VARCHAR(500) NULL,
  konten LONGTEXT NOT NULL,
  thumbnail_url VARCHAR(255) NULL,
  status_publikasi ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
  published_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_artikel_uuid (uuid),
  UNIQUE KEY uq_artikel_slug (slug),
  KEY idx_artikel_status_kategori (status_publikasi, kategori),
  CONSTRAINT fk_artikel_penulis FOREIGN KEY (penulis_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. notifikasi (Owned by: content-notif-service)
CREATE TABLE IF NOT EXISTS notifikasi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid CHAR(36) NOT NULL,
  penerima_id BIGINT UNSIGNED NOT NULL,
  judul VARCHAR(150) NOT NULL,
  pesan TEXT NOT NULL,
  tipe_notifikasi ENUM('jadwal_posyandu', 'status_konsultasi', 'tindak_lanjut', 'peringatan_gizi') NOT NULL,
  referensi_uuid CHAR(36) NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notif_uuid (uuid),
  KEY idx_notif_user_unread (penerima_id, is_read, created_at),
  CONSTRAINT fk_notif_penerima FOREIGN KEY (penerima_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. processed_events (Owned by: content-notif-service)
CREATE TABLE IF NOT EXISTS processed_events (
  event_id CHAR(36) NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  consumer_service VARCHAR(100) NOT NULL,
  processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. master_kecamatan (Owned by: auth-master-service - Wilayah Kabupaten Jember)
CREATE TABLE IF NOT EXISTS master_kecamatan (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kode_kecamatan VARCHAR(10) NOT NULL,
  nama_kecamatan VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_kecamatan_kode (kode_kecamatan),
  UNIQUE KEY uq_kecamatan_nama (nama_kecamatan)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. master_desa_kelurahan (Owned by: auth-master-service - Wilayah Kabupaten Jember)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
