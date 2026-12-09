const express = require('express');
const controller = require('../controllers/masterController');
const { requireRole } = require('../middlewares/rbacMiddleware');

const router = express.Router();

// Wilayah Kabupaten Jember (FR-02)
router.get('/regions/kecamatan', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.listKecamatan);
router.get('/regions/desa', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.listDesa);

// Puskesmas (FR-02)
router.get('/puskesmas', requireRole('admin', 'puskesmas', 'kader'), controller.listPuskesmas);
router.post('/puskesmas', requireRole('admin'), controller.createPuskesmas);
router.patch('/puskesmas/:uuid', requireRole('admin'), controller.updatePuskesmas);
router.delete('/puskesmas/:uuid', requireRole('admin'), controller.deletePuskesmas);

// Posyandu (FR-02 + Public read-only list for registration)
router.get('/posyandu', controller.listPosyandu);
router.post('/posyandu', requireRole('admin'), controller.createPosyandu);
router.patch('/posyandu/:uuid', requireRole('admin'), controller.updatePosyandu);
router.delete('/posyandu/:uuid', requireRole('admin'), controller.deletePosyandu);

// Users / Petugas (FR-02)
router.get('/users', requireRole('admin', 'kader'), controller.listUsers);
router.post('/users', requireRole('admin'), controller.createUser);

// Balita (FR-03)
router.get('/balita', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.listBalita);
router.get('/balita/:uuid', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.getBalita);
router.post('/balita', requireRole('admin', 'kader'), controller.createBalita);
router.patch('/balita/:uuid', requireRole('admin', 'kader'), controller.updateBalita);
router.delete('/balita/:uuid', requireRole('admin', 'kader'), controller.deleteBalita);

module.exports = router;
