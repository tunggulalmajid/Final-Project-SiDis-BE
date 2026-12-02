const { AppError } = require('../utils/response');

function extractUserContext(req, res, next) {
  req.userContext = {
    userId: req.headers['x-user-id'] ? Number(req.headers['x-user-id']) : null,
    userUuid: req.headers['x-user-uuid'] || null,
    role: req.headers['x-user-role'] || null,
    puskesmasId: req.headers['x-puskesmas-id'] ? Number(req.headers['x-puskesmas-id']) : null,
    posyanduId: req.headers['x-posyandu-id'] ? Number(req.headers['x-posyandu-id']) : null
  };
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const role = req.userContext?.role;
    if (!role) {
      return next(new AppError(401, 'Autentikasi diperlukan.', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(role)) {
      return next(new AppError(403, 'Anda tidak memiliki hak akses untuk fitur ini.', 'FORBIDDEN'));
    }
    return next();
  };
}

function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      data: null,
      errors: err.errors || [{ code: err.code, detail: err.message }]
    });
  }

  if (err && err.name === 'ZodError') {
    return res.status(422).json({
      success: false,
      message: 'Validasi input gagal.',
      data: null,
      errors: err.errors.map((e) => ({
        code: 'VALIDATION_ERROR',
        field: e.path.join('.'),
        detail: e.message
      }))
    });
  }

  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      success: false,
      message: 'Data duplikat terdeteksi (email, NIK, atau kode sudah terdaftar).',
      data: null,
      errors: [{ code: 'CONFLICT', detail: err.message }]
    });
  }

  console.error('[auth-master-service Error]', err);
  return res.status(500).json({
    success: false,
    message: 'Terjadi kesalahan internal pada auth-master-service.',
    data: null,
    errors: [{ code: 'INTERNAL_ERROR', detail: err.message }]
  });
}

module.exports = { extractUserContext, requireRole, errorHandler };
