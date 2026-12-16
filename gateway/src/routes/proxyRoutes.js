const { createProxyMiddleware } = require('http-proxy-middleware');
const { resolveServiceUrl } = require('../config/consulClient');

const FALLBACKS = {
  authMaster: process.env.AUTH_MASTER_URL || 'http://auth-master-service:3001',
  measurement: process.env.MEASUREMENT_URL || process.env.MEASUREMENT_LB_URL || 'http://measurement-service:3002',
  consultation: process.env.CONSULTATION_URL || 'http://consultation-service:3003',
  contentNotif: process.env.CONTENT_NOTIF_URL || 'http://content-notif-service:3004'
};

function makeProxy(serviceName, fallbackUrl, prefixes, useDirectFallback = false) {
  return createProxyMiddleware({
    target: fallbackUrl,
    changeOrigin: true,
    pathFilter: (pathname) =>
      prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)),
    router: async () => {
      if (useDirectFallback) return fallbackUrl;
      return resolveServiceUrl(serviceName, fallbackUrl);
    },
    on: {
      error: (err, req, res) => {
        console.error(`[Gateway Proxy Error] ${req.method} ${req.originalUrl}:`, err.message);
        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            message: 'Layanan tujuan sedang tidak tersedia.',
            data: null,
            errors: [{ code: 'BAD_GATEWAY', detail: err.message }]
          });
        }
      }
    }
  });
}

function registerProxyRoutes(app) {
  const authMasterProxy = makeProxy('auth-master-service', FALLBACKS.authMaster, [
    '/api/v1/auth',
    '/api/v1/master'
  ]);
  // Measurement traffic uses Consul Service Discovery + Round Robin LB (NFR-04)
  const measurementProxy = makeProxy(
    'measurement-service',
    FALLBACKS.measurement,
    ['/api/v1/schedules', '/api/v1/measurements', '/api/v1/nutrition']
  );
  const consultationProxy = makeProxy('consultation-service', FALLBACKS.consultation, [
    '/api/v1/consultations',
    '/api/v1/reports'
  ]);
  const contentNotifProxy = makeProxy('content-notif-service', FALLBACKS.contentNotif, [
    '/api/v1/articles',
    '/api/v1/notifications'
  ]);

  // Mount at root with pathFilter so Express does NOT strip /api/v1/* prefixes
  app.use(authMasterProxy);
  app.use(measurementProxy);
  app.use(consultationProxy);
  app.use(contentNotifProxy);
}

module.exports = registerProxyRoutes;
