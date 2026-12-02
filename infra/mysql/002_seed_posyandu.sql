-- ============================================================================
-- Seed Data: Master Puskesmas, Posyandu, & Artikel Edukasi (Idempotent)
-- Demo users & balita are seeded idempotently by auth-master-service on boot
-- using bcryptjs (cost 12) for password 'Password123!'.
-- ============================================================================

USE db_posyandu;

INSERT IGNORE INTO puskesmas (id, uuid, kode_puskesmas, nama_puskesmas, kecamatan, alamat, no_telepon)
VALUES
  (1, '11111111-1111-4111-8111-111111111111', 'PKM-JBR-01', 'Puskesmas Sumbersari', 'Sumbersari', 'Jl. Letjen Panjaitan No. 10, Jember', '0331-334455');

INSERT IGNORE INTO posyandu (id, uuid, puskesmas_id, nama_posyandu, desa_kelurahan, rw, alamat, status_aktif)
VALUES
  (1, '22222222-2222-4222-8222-222222222221', 1, 'Posyandu Melati 01', 'Kebonsari', '04', 'Jl. Karimata Gang IV No. 2, Kebonsari', TRUE),
  (2, '22222222-2222-4222-8222-222222222222', 1, 'Posyandu Mawar 02', 'Tegalgede', '02', 'Jl. Danau Toba No. 15, Tegalgede', TRUE);
