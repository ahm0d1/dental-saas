import http from 'k6/http';
import { check, sleep } from 'k6';
import { API } from './config.js';
import { loginAll, authHeaders } from './lib/auth.js';

const RANGES = ['this_month', 'last_month', 'last_3_months', 'last_6_months', 'last_12_months'];

const ENDPOINTS = [
  { name: 'dash_financial',      path: '/dashboard/financial-analytics', range: false },
  { name: 'dash_income_expense', path: '/dashboard/income-expense',      range: true },
  { name: 'dash_patients',       path: '/dashboard/patients',            range: true },
  { name: 'dash_cashflow',       path: '/dashboard/cashflow',            range: true },
  { name: 'dash_expense_break',  path: '/dashboard/expense-breakdown',   range: true },
  { name: 'dash_invoice_status', path: '/dashboard/invoice-status',      range: true },
  { name: 'dash_refund_break',   path: '/dashboard/refund-breakdown',    range: true },
];

const PEAK = parseInt(__ENV.PEAK || '50', 10);   // أقصى VUs
const STEP = Math.max(1, Math.floor(PEAK / 4));
const HOLD = __ENV.HOLD || '1m';

const thresholds = {
  http_req_failed: ['rate<0.02'],
  checks: ['rate>0.98'],
};
for (const e of ENDPOINTS) {
  thresholds[`http_req_duration{name:${e.name}}`] = ['p(95)<3000'];
}
// tag range عشان يتفصل في الـ summary
for (const r of RANGES) {
  thresholds[`http_req_duration{range:${r}}`] = ['p(95)<5000'];
}

export const options = {
  scenarios: {
    dashboard: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: STEP },
        { duration: HOLD,  target: STEP },
        { duration: '30s', target: STEP * 2 },
        { duration: HOLD,  target: STEP * 2 },
        { duration: '30s', target: STEP * 3 },
        { duration: HOLD,  target: STEP * 3 },
        { duration: '30s', target: PEAK },
        { duration: HOLD,  target: PEAK },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds,
};

export function setup() {
  return loginAll();
}

export default function (tokens) {
  const token = __VU % 10 < 7 ? tokens.owner : tokens.receptionist;

  for (const e of ENDPOINTS) {
    const range = e.range ? RANGES[Math.floor(Math.random() * RANGES.length)] : 'none';
    const url = e.range ? `${API}${e.path}?range=${range}` : `${API}${e.path}`;

    const res = http.get(url, {
      ...authHeaders(token),
      tags: { name: e.name, range },
    });

    check(res, {
      [`${e.name} 200`]: (r) => r.status === 200,
      [`${e.name} success`]: (r) => {
        try { return r.json('status') === 'success'; } catch (_) { return false; }
      },
    });

    sleep(1 + Math.random() * 2);
  }
}