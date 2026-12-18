import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 5,
  duration: '15s',
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';
const TOKEN = __ENV.CLERK_TOKEN || '';

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, {
    'health status is 200': (r) => r.status === 200,
  });

  if (TOKEN) {
    const headers = { Authorization: `Bearer ${TOKEN}` };

    const analyticsRes = http.get(`${BASE_URL}/api/v1/analytics/summary?groupBy=service`, {
      headers,
    });
    check(analyticsRes, {
      'analytics status is 200': (r) => r.status === 200,
    });

    const anomaliesRes = http.get(`${BASE_URL}/api/v1/anomalies`, { headers });
    check(anomaliesRes, {
      'anomalies status is 200': (r) => r.status === 200,
    });
  }

  sleep(1);
}
