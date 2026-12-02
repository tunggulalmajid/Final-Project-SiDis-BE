const express = require('express');
const controller = require('../controllers/consultationController');
const { requireRole } = require('../middlewares/rbacMiddleware');

const router = express.Router();

router.get('/summary', requireRole('puskesmas', 'admin'), controller.summaryReport);

module.exports = router;
