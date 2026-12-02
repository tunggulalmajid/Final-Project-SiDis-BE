const axios = require('axios');

const CONSUL_BASE = `http://${process.env.CONSUL_HOST || 'consul'}:${process.env.CONSUL_PORT || '8500'}`;
const SERVICE_NAME = process.env.SERVICE_NAME || 'consultation-service';
const SERVICE_HOST = process.env.SERVICE_HOST || 'consultation-service';
const SERVICE_PORT = Number(process.env.PORT || 3003);
const SERVICE_ID = `${SERVICE_NAME}-${process.env.HOSTNAME || '1'}`;

async function registerConsul() {
  const payload = {
    ID: SERVICE_ID,
    Name: SERVICE_NAME,
    Address: SERVICE_HOST,
    Port: SERVICE_PORT,
    Check: {
      HTTP: `http://${SERVICE_HOST}:${SERVICE_PORT}/health`,
      Interval: '10s',
      Timeout: '5s',
      DeregisterCriticalServiceAfter: '1m'
    }
  };
  try {
    await axios.put(`${CONSUL_BASE}/v1/agent/service/register`, payload, { timeout: 3000 });
    console.log(`[Consul] Registered ${SERVICE_ID}`);
  } catch (err) {
    console.warn(`[Consul] Registration failed: ${err.message}`);
  }
}

async function deregisterConsul() {
  try {
    await axios.put(`${CONSUL_BASE}/v1/agent/service/deregister/${SERVICE_ID}`, null, { timeout: 2000 });
  } catch (_) {}
}

async function discoverGrpcTarget(serviceName, fallback) {
  try {
    const res = await axios.get(`${CONSUL_BASE}/v1/health/service/${serviceName}?passing=true`, { timeout: 1500 });
    if (Array.isArray(res.data) && res.data.length > 0) {
      const svc = res.data[0].Service;
      const grpcPort = svc.Meta?.grpc_port || '50051';
      return `${svc.Address}:${grpcPort}`;
    }
  } catch (_) {}
  return fallback;
}

module.exports = { registerConsul, deregisterConsul, discoverGrpcTarget };
