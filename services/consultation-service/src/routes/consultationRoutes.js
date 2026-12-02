const express = require('express');
const controller = require('../controllers/consultationController');
const { requireRole } = require('../middlewares/rbacMiddleware');

const router = express.Router();

router.get('/', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.list);
router.get('/:uuid', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.detail);
router.post('/', requireRole('masyarakat', 'kader'), controller.create);
router.patch('/:uuid/confirm', requireRole('puskesmas'), controller.confirm);
router.patch('/:uuid/reject', requireRole('puskesmas'), controller.reject);
router.post('/:uuid/follow-up', requireRole('puskesmas'), controller.followUp);

module.exports = router;
