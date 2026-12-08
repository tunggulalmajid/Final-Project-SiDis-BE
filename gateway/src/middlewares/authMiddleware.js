const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'posyandu_super_secret_jwt_key_change_in_production_2026';

const SPOOFABLE_HEADERS = [
  'x-user-id',
  'x-user-uuid',
  'x-user-role',
  'x-puskesmas-id',
  'x-posyandu-id'
];

function stripSpoofedHeaders(req) {
  for (const header of SPOOFABLE_HEADERS) {
    delete req.headers[header];
  }
}

function injectUserHeaders(req, decoded) {
  req.headers['x-user-id'] = String(decoded.user_id || '');
  req.headers['x-user-uuid'] = String(decoded.user_uuid || '');
  req.headers['x-user-role'] = String(decoded.role || '');
  req.headers['x-puskesmas-id'] = decoded.puskesmas_id ? String(decoded.puskesmas_id) : '';
  req.headers['x-posyandu-id'] = decoded.posyandu_id ? String(decoded.posyandu_id) : '';
}

function isPublicRoute(req) {
  const path = req.path;
  if (path === '/health' || path.startsWith('/api-docs')) return true;
  if (req.method === 'POST' && (path === '/api/v1/auth/login' || path === '/api/v1/auth/register')) {
    return true;
  }
  return false;
}

function isOptionalAuthRoute(req) {
  if (req.method === 'GET' && req.path.startsWith('/api/v1/articles')) return true;
  if (req.method === 'GET' && req.path === '/api/v1/master/posyandu') return true;
  if (req.method === 'POST' && req.path === '/api/v1/nutrition/calculate') return true;
  return false;
}

function authMiddleware(req, res, next) {
  // Always remove client-supplied internal RBAC headers to prevent spoofing
  stripSpoofedHeaders(req);

  if (isPublicRoute(req)) {
    return next();
  }

  const authHeader = req.headers.authorization || '';
  const hasBearer = authHeader.startsWith('Bearer ');

  if (!hasBearer) {
    if (isOptionalAuthRoute(req)) {
      return next();
    }
    return res.status(401).json({
      success: false,
      message: 'Autentikasi diperlukan. Token Bearer tidak ditemukan.',
      data: null,
      errors: [{ code: 'UNAUTHORIZED', detail: 'Missing Bearer token' }]
    });
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    injectUserHeaders(req, decoded);
    return next();
  } catch (err) {
    if (isOptionalAuthRoute(req)) {
      return next();
    }
    return res.status(401).json({
      success: false,
      message: 'Token tidak valid atau telah kedaluwarsa.',
      data: null,
      errors: [{ code: 'INVALID_TOKEN', detail: err.message }]
    });
  }
}

module.exports = authMiddleware;
