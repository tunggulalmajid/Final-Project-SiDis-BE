const axios = require('axios');

const CONSUL_HOST = process.env.CONSUL_HOST || 'consul';
const CONSUL_PORT = process.env.CONSUL_PORT || '8500';
const CONSUL_BASE = `http://${CONSUL_HOST}:${CONSUL_PORT}`;

const SERVICE_ID = `${process.env.SERVICE_NAME || 'api-gateway'}-${process.env.HOSTNAME || '1'}`;
const cache = new Map();
const CACHE_TTL_MS = 5000;

function pickRoundRobin(entry) {
  const url = entry.urls[entry.nextIdx % entry.urls.length];
  entry.nextIdx = (entry.nextIdx + 1) % entry.urls.length;
  return url;
}

async function registerService() {
  const payload = {
    ID: SERVICE_ID,
    Name: process.env.SERVICE_NAME || 'api-gateway',
    Address: process.env.SERVICE_HOST || 'api-gateway',
    Port: Number(process.env.PORT || 8000),
    Check: {
      HTTP: `http://${process.env.SERVICE_HOST || 'api-gateway'}:${process.env.PORT || 8000}/health`,
      Interval: '10s',
      Timeout: '5s',
      DeregisterCriticalServiceAfter: '1m'
    }
  };

  try {
    await axios.put(`${CONSUL_BASE}/v1/agent/service/register`, payload, { timeout: 3000 });
    console.log(`[Consul] Registered ${SERVICE_ID}`);
  } catch (err) {
    console.warn(`[Consul] Registration skipped/failed: ${err.message}`);
  }
}

async function deregisterService() {
  try {
    await axios.put(`${CONSUL_BASE}/v1/agent/service/deregister/${SERVICE_ID}`, null, { timeout: 2000 });
    console.log(`[Consul] Deregistered ${SERVICE_ID}`);
  } catch (err) {
    console.warn(`[Consul] Deregistration failed: ${err.message}`);
  }
}

async function resolveServiceUrl(serviceName, fallbackUrl) {
  const now = Date.now();
  const cached = cache.get(serviceName);
  if (cached && now - cached.timestamp < CACHE_TTL_MS && cached.urls.length > 0) {
    return pickRoundRobin(cached);
  }

  try {
    const res = await axios.get(`${CONSUL_BASE}/v1/health/service/${serviceName}?passing=true`, { timeout: 1500 });
    if (Array.isArray(res.data) && res.data.length > 0) {
      const urls = res.data
        .map((item) => `http://${item.Service.Address}:${item.Service.Port}`)
        .sort();
      const entry = {
        urls,
        nextIdx: cached ? cached.nextIdx % urls.length : 0,
        timestamp: now
      };
      cache.set(serviceName, entry);
      return pickRoundRobin(entry);
    }
  } catch (err) {
    // Fallback to static service URL if Consul is unreachable
  }

  return fallbackUrl;
}

module.exports = {
  registerService,
  deregisterService,
  resolveServiceUrl
};
