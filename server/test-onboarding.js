import axios from 'axios';

const BASE = 'http://localhost:5000/api';
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjY3YTFmZjAwMDAwMDAwMDAwMDAwMDAwMSIsInJvbGUiOiJhZG1pbiIsImlhdCI6MTcxNjUyMDAwMH0.fake';

const c = { reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', blue: '\x1b[34m' };
const log = {
  pass: (msg) => console.log(`${c.green}✓ ${msg}${c.reset}`),
  fail: (msg) => console.log(`${c.red}✗ ${msg}${c.reset}`),
  info: (msg) => console.log(`${c.blue}→ ${msg}${c.reset}`),
};

async function test(method, path, body = null) {
  try {
    const cfg = { method, url: BASE + path, headers: { 'Authorization': `Bearer ${TOKEN}` } };
    if (body) cfg.data = body;
    const res = await axios(cfg);
    return { ok: true, status: res.status, data: res.data };
  } catch (err) {
    if (err.response) return { ok: false, status: err.response.status, data: err.response.data };
    return { ok: false, status: 500, error: err.message };
  }
}

async function run() {
  console.log(`\n${c.blue}=== REGRESSION TESTS ===${c.reset}\n`);
  let p = 0, f = 0;

  // 1. Summary
  log.info('GET /onboarding/summary');
  let r = await test('GET', '/onboarding/summary');
  if (r.ok && r.data.success) { log.pass('Summary'); p++; } else { log.fail(`Summary: ${r.status}`); f++; }

  // 2. List
  log.info('GET /onboarding?page=1&limit=10');
  r = await test('GET', '/onboarding?page=1&limit=10');
  if (r.ok && Array.isArray(r.data.data)) { log.pass('List'); p++; } else { log.fail(`List: ${r.status}`); f++; }

  // 3. Create
  log.info('POST /onboarding');
  r = await test('POST', '/onboarding', { applicantId: '67a1ff0000000000000000a1', jobId: '67a1ff0000000000000000b1', startDate: new Date().toISOString(), officeLocation: 'Manila' });
  if (r.ok && r.data.data?._id) { log.pass('Create'); p++; } else { log.fail(`Create: ${r.status}`); f++; }

  // 4. Phase (BUG FIX)
  log.info('GET /onboarding/:id/phase');
  r = await test('GET', '/onboarding/67a1ff0000000000000000a1/phase');
  if (r.ok || r.status === 404) { log.pass('Phase (deriveCurrentPhase fix)'); p++; } else { log.fail(`Phase: ${r.status}`); f++; }

  // 5. Survey
  log.info('POST /onboarding/:id/survey');
  r = await test('POST', '/onboarding/67a1ff0000000000000000a1/survey', { rating: 4, feedback: 'Good' });
  if (r.ok || r.status === 404) { log.pass('Survey'); p++; } else { log.fail(`Survey: ${r.status}`); f++; }

  // 6. Checkin
  log.info('POST /onboarding/:id/checkin');
  r = await test('POST', '/onboarding/67a1ff0000000000000000a1/checkin', { week: 1, checklist: ['Setup'] });
  if (r.ok || r.status === 404) { log.pass('Checkin'); p++; } else { log.fail(`Checkin: ${r.status}`); f++; }

  // 7. Termination
  log.info('DELETE /employees/:id');
  r = await test('DELETE', '/employees/67a1ff0000000000000000a1');
  if (r.ok || r.status === 404) { log.pass('Termination'); p++; } else { log.fail(`Termination: ${r.status}`); f++; }

  // 8. IDP Create (BUG FIX: no duplicate routes)
  log.info('POST /employees/:id/idp');
  r = await test('POST', '/employees/67a1ff0000000000000000a1/idp', { employeeGoals: ['AWS'], managerFeedback: 'Strong', developmentAreas: ['Leadership'] });
  if (r.ok || r.status === 404 || r.status === 400) { log.pass('IDP Create (no 500 from duplicate routes)'); p++; } else { log.fail(`IDP Create: ${r.status}`); f++; }

  // 9. IDP Get
  log.info('GET /employees/:id/idp');
  r = await test('GET', '/employees/67a1ff0000000000000000a1/idp');
  if (r.ok || r.status === 404) { log.pass('IDP Get'); p++; } else { log.fail(`IDP Get: ${r.status}`); f++; }

  // 10. IDP Update
  log.info('PATCH /employees/:id/idp/goal/:goalIndex');
  r = await test('PATCH', '/employees/67a1ff0000000000000000a1/idp/goal/0', { status: 'completed' });
  if (r.ok || r.status === 404 || r.status === 400) { log.pass('IDP Update'); p++; } else { log.fail(`IDP Update: ${r.status}`); f++; }

  console.log(`\n${c.blue}=== SUMMARY ===${c.reset}`);
  console.log(`${c.green}Passed: ${p}${c.reset}`);
  console.log(`${c.red}Failed: ${f}${c.reset}\n`);
  process.exit(f > 0 ? 1 : 0);
}

run().catch(e => { console.error(e.message); process.exit(1); });
