const express = require('express');
const morgan = require('morgan');
const { extractUserContext, errorHandler } = require('./middlewares/rbacMiddleware');
const consultationRoutes = require('./routes/consultationRoutes');
const reportRoutes = require('./routes/reportRoutes');
const { registerConsul, deregisterConsul } = require('./config/consul');
const pool = require('./config/db');

const app = express();
const PORT = Number(process.env.PORT || 3003);

app.use(express.json());
app.use(morgan('combined'));
app.use(extractUserContext);

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      success: true,
      message: 'consultation-service healthy',
      data: { service: 'consultation-service' },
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

app.use('/api/v1/consultations', consultationRoutes);
app.use('/api/v1/reports', reportRoutes);

app.use(errorHandler);

const server = app.listen(PORT, async () => {
  console.log(`[consultation-service] HTTP listening on port ${PORT}`);
  await registerConsul();
});

async function shutdown() {
  await deregisterConsul();
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
