const { createProxyMiddleware } = require('http-proxy-middleware');
const { resolveServiceUrl } = require('../config/consulClient');

const FALLBACKS = {
  authMaster: process.env.AUTH_MASTER_URL || 'http://auth-master-service:3001',
  measurementLb: process.env.MEASUREMENT_LB_URL || 'http://nginx-lb:80',
  consultation: process.env.CONSULTATION_URL || 'http://consultation-service:3003',
  contentNotif: process.env.CONTENT_NOTIF_URL || 'http://content-notif-service:3004'
};

function makeProxy(serviceName, fallbackUrl, useDirectFallback = false) {
  return createProxyMiddleware({
    target: fallbackUrl,
    changeOrigin: true,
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
  const authMasterProxy = makeProxy('auth-master-service', FALLBACKS.authMaster);
  // Measurement traffic routes through Nginx Load Balancer (NFR-04)
  const measurementProxy = makeProxy('measurement-service', FALLBACKS.measurementLb, true);
  const consultationProxy = makeProxy('consultation-service', FALLBACKS.consultation);
  const contentNotifProxy = makeProxy('content-notif-service', FALLBACKS.contentNotif);

  app.use('/api/v1/auth', authMasterProxy);
  app.use('/api/v1/master', authMasterProxy);

  app.use('/api/v1/schedules', measurementProxy);
  app.use('/api/v1/measurements', measurementProxy);
  app.use('/api/v1/nutrition', measurementProxy);

  app.use('/api/v1/consultations', consultationProxy);
  app.use('/api/v1/reports', consultationProxy);

  app.use('/api/v1/articles', contentNotifProxy);
  app.use('/api/v1/notifications', contentNotifProxy);
}

module.exports = registerProxyRoutes;
