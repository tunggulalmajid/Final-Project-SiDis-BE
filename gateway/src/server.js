const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const authMiddleware = require('./middlewares/authMiddleware');
const registerProxyRoutes = require('./routes/proxyRoutes');
const setupSwagger = require('./docs/swagger');
const { registerService, deregisterService } = require('./config/consulClient');

const app = express();
const PORT = Number(process.env.PORT || 8000);

app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
  : [];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true
  })
);
app.use(morgan('combined'));

app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API Gateway is healthy',
    data: { service: 'api-gateway', timestamp: new Date().toISOString() },
    errors: null
  });
});

// Unified OpenAPI 3.0 Swagger UI
setupSwagger(app);

// JWT verification + RBAC header injection before proxying
app.use(authMiddleware);

// Proxy routes to microservices
registerProxyRoutes(app);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint tidak ditemukan pada API Gateway.',
    data: null,
    errors: [{ code: 'NOT_FOUND', path: req.originalUrl }]
  });
});

const server = app.listen(PORT, async () => {
  console.log(`[api-gateway] Listening on port ${PORT}`);
  await registerService();
});

async function shutdown() {
  await deregisterService();
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
