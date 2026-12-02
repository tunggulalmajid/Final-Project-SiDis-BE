const express = require('express');
const controller = require('../controllers/authController');
const { requireRole } = require('../middlewares/rbacMiddleware');

const router = express.Router();

router.post('/register', controller.register);
router.post('/login', controller.login);
router.get('/me', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.me);
router.post('/logout', requireRole('admin', 'puskesmas', 'kader', 'masyarakat'), controller.logout);

module.exports = router;
