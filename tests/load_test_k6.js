import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

// NFR-04: Verify Round Robin Load Balancing across measurement-service replicas
const instanceCounter = new Counter('measurement_instance_hits');

export const options = {
  vus: 10,
  iterations: 60,
};

const BASE_URL = __ENV.GATEWAY_URL || 'http://localhost:8000';

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({
      email: 'kader1@posyandu.id',
      password: 'Password123!',
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  const body = JSON.parse(loginRes.body);
  return { token: body.data.access_token };
}

export default function (data) {
  const res = http.post(
    `${BASE_URL}/api/v1/nutrition/calculate`,
    JSON.stringify({
      jenis_kelamin: 'L',
      tanggal_lahir: '2025-06-15',
      tanggal_simulasi: '2026-12-02',
      berat_badan_kg: 10.5,
      tinggi_badan_cm: 81.0,
      simpan_riwayat: false,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.token}`,
      },
    }
  );

  check(res, {
    'status is 200': (r) => r.status === 200,
    'has X-Instance-ID': (r) => Boolean(r.headers['X-Instance-Id'] || r.headers['X-Instance-ID']),
  });

  const instanceId = res.headers['X-Instance-Id'] || res.headers['X-Instance-ID'] || 'unknown';
  instanceCounter.add(1, { instance: instanceId });
  console.log(`[LB] VU=${__VU} iter=${__ITER} instance=${instanceId} status=${res.status}`);
}
