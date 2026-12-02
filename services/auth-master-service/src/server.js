const express = require('express');
const morgan = require('morgan');
const { extractUserContext, errorHandler } = require('./middlewares/rbacMiddleware');
const authRoutes = require('./routes/authRoutes');
const masterRoutes = require('./routes/masterRoutes');
const { startGrpcServer } = require('./grpc/masterGrpcServer');
const { registerConsul, deregisterConsul } = require('./config/consul');
const { seedDemoData } = require('./config/seed');
const pool = require('./config/db');

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(express.json());
app.use(morgan('combined'));
app.use(extractUserContext);

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      success: true,
      message: 'auth-master-service healthy',
      data: { service: 'auth-master-service' },
      errors: null
    });
  } catch (err) {
    return res.status(503).json({
      success: false,
      message: 'Database connection failed',
      data: null,
      errors: [{ code: 'DB_UNHEALTHY', detail: err.message }]
    });
  }
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/master', masterRoutes);

app.use(errorHandler);

const grpcServer = startGrpcServer();

const httpServer = app.listen(PORT, async () => {
  console.log(`[auth-master-service] HTTP listening on port ${PORT}`);
  await seedDemoData();
  await registerConsul();
});

async function shutdown() {
  await deregisterConsul();
  grpcServer.tryShutdown(() => {});
  httpServer.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
