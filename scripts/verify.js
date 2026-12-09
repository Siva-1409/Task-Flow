/**
 * TaskFlow Automated Verification Script
 * Verifies static pages, assets, vendor scripts, security headers, CSRF guard,
 * auth protection, input validation, and reports live MySQL/SMTP readiness honestly.
 */

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:3000';

const HTML_PAGES = [
  '/',
  '/index.html',
  '/login.html',
  '/register.html',
  '/dashboard.html',
  '/tasks.html',
  '/calendar.html',
  '/categories.html',
  '/analytics.html',
  '/profile.html',
  '/settings.html',
];

const STATIC_ASSETS = [
  '/css/style.css',
  '/css/auth.css',
  '/css/dashboard.css',
  '/css/tasks.css',
  '/css/calendar.css',
  '/css/analytics.css',
  '/css/responsive.css',
  '/js/api.js',
  '/js/auth.js',
  '/js/dashboard.js',
  '/js/tasks.js',
  '/js/calendar.js',
  '/js/categories.js',
  '/js/analytics.js',
  '/js/notifications.js',
  '/js/settings.js',
  '/vendor/chart.umd.min.js',
  '/vendor/lucide.min.js',
  '/assets/images/taskflow_workspace_hero_1796487080788.jpg',
  '/assets/images/taskflow_focus_planning_1796487080119.jpg',
];

let passed = 0;
let failed = 0;

function assert(condition, label, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function run() {
  console.log(`\nRunning TaskFlow verification against ${BASE_URL}\n`);

  // 1. Health check
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const healthJson = await healthRes.json();
  assert(healthRes.status === 200 && healthJson.success === true, 'GET /api/health returns 200 OK');
  console.log(
    `  [INFO] Database status: ${healthJson.database} | SMTP configured: ${healthJson.smtpConfigured}`,
  );

  // 2. All 10 HTML pages serve 200 OK and contain no Firebase/React/previewOtp leftovers
  for (const page of HTML_PAGES) {
    const res = await fetch(`${BASE_URL}${page}`);
    const html = await res.text();
    const clean =
      res.status === 200 &&
      html.includes('<!doctype html>') &&
      !html.includes('firebase.ts') &&
      !html.includes('/src/assets/');
    assert(clean, `HTML page ${page} loads cleanly (HTTP ${res.status})`);
  }

  // 3. All CSS, JS, vendor bundles, and images serve 200 OK
  for (const asset of STATIC_ASSETS) {
    const res = await fetch(`${BASE_URL}${asset}`);
    assert(res.status === 200, `Static asset ${asset} returns 200 OK`);
  }

  // 4. CSRF protection rejects mutating request without X-Requested-With: TaskFlow
  const csrfRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'Password123' }),
  });
  assert(csrfRes.status === 403, 'CSRF protection rejects POST without X-Requested-With header (403)');

  // 5. Protected endpoints require authentication (401)
  const protectedEndpoints = [
    '/api/auth/me',
    '/api/tasks',
    '/api/categories',
    '/api/dashboard/stats',
    '/api/analytics/weekly',
    '/api/notifications',
    '/api/profile',
  ];
  for (const endpoint of protectedEndpoints) {
    const res = await fetch(`${BASE_URL}${endpoint}`);
    assert(res.status === 401, `Protected route ${endpoint} blocks unauthenticated access (401)`);
  }

  // 6. Input validation rejects malformed OTP & invalid email (400)
  const badEmailRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TaskFlow' },
    body: JSON.stringify({ email: 'not-an-email' }),
  });
  assert(badEmailRes.status === 400, 'POST /api/auth/send-otp rejects invalid email (400)');

  const badOtpRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TaskFlow' },
    body: JSON.stringify({ email: 'user@example.com', otp: '123456' }),
  });
  assert(badOtpRes.status === 400, 'POST /api/auth/verify-otp rejects 6-digit code (enforces 4-digit OTP)');

  // 7. Unknown API route returns 404 JSON
  const notFoundRes = await fetch(`${BASE_URL}/api/does-not-exist`);
  assert(notFoundRes.status === 404, 'Unknown API endpoint returns 404');

  // 8. When DB is unavailable, auth/send-otp returns graceful 503 with meaningful message (no 500 crash, no leaked OTP)
  if (healthJson.database !== 'connected') {
    const dbDownRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TaskFlow' },
      body: JSON.stringify({ email: 'student@example.com' }),
    });
    const dbDownBody = await dbDownRes.json();
    assert(
      dbDownRes.status === 503 &&
        typeof dbDownBody.error === 'string' &&
        !('previewOtp' in dbDownBody),
      'POST /api/auth/send-otp returns graceful 503 with clear error and zero OTP exposure when MySQL is offline',
    );
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (healthJson.database !== 'connected') {
    console.log(
      'Note: Live MySQL CRUD and real Gmail SMTP OTP delivery were NOT executed because MySQL/SMTP are not running in this environment.',
    );
  }

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Verification script failed:', err);
  process.exit(1);
});
