// Runs against the Firebase Realtime Database emulator (npm test starts it) and a throwaway PostgreSQL database (TEST_DATABASE_URL), whose tables are erased.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

process.env.LGS_SKIP_ENV_FILE = '1';
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.ENCRYPTION_KEY = 'ab'.repeat(32);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';
assert.match(process.env.DATABASE_URL, /_test(\?|$)/, 'set TEST_DATABASE_URL to an empty PostgreSQL database whose name ends in _test');
assert.ok(process.env.FIREBASE_DATABASE_EMULATOR_HOST, 'run through "npm test" so the Firebase emulator is available');

const { connectDatabase, closeDatabase, query, Tenant, User } = await import('../server/models.js');
const { createApp } = await import('../server/app.js');
const { FirebaseStore } = await import('../server/stores/firebase.js');
const { hashPassword } = await import('../server/auth.js');
const { closeContext, getContext, openContexts } = await import('../server/tenancy.js');
const { parseReading } = await import('../server/telemetry.js');
const { checkSilence } = await import('../server/alerts.js');
const { insidePolygon } = await import('../server/util.js');
const { REPORTS } = await import('../shared/schema.js');

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const run = crypto.randomBytes(4).toString('hex');
const project = (n) => `farm-${n}-${run}`;
const cloud = (id) => ({
  projectId: id, databaseURL: `https://${id}-default-rtdb.firebaseio.com`,
  serviceAccount: { type: 'service_account', project_id: id, client_email: `sa@${id}.iam.gserviceaccount.com`, private_key: privateKey },
});

let base, server;
function client() {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const res = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body && JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
  };
}
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const rejected = (r, status) => assert.equal(r.status, status, JSON.stringify(r.body));
const inFirebase = async (id, path) => (await fetch(`http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/livestockGuardian/${path}.json?ns=${id}-default-rtdb`, { headers: { Authorization: 'Bearer owner' } })).json();

const a = client(), b = client(), anon = client();
const ids = {};

before(async () => {
  await connectDatabase(process.env.DATABASE_URL);
  await query('TRUNCATE tenants, users, sessions, device_keys, audit_logs CASCADE');
  server = http.createServer(createApp()).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  for (const ctx of await openContexts()) await closeContext(ctx.tenantId);
  await closeDatabase();
  server.close();
  setTimeout(() => process.exit(), 500).unref();
});

test('sensor values are validated', () => {
  const now = Date.now();
  const bad = parseReading({ bodyTemp: -127, heartRate: 0, lat: 0, lng: 0, battery: 88.4 }, now);
  assert.equal(bad.reading.bodyTemp, undefined);
  assert.equal(bad.reading.heartRate, undefined);
  assert.equal(bad.reading.lat, undefined);
  assert.equal(bad.reading.battery, 88);
  assert.deepEqual(bad.faults, ['body temperature reading invalid']);
  assert.equal(parseReading({ ts: Math.floor(now / 1000) - 60 }, now).reading.ts, (Math.floor(now / 1000) - 60) * 1000);
  assert.equal(parseReading({ ts: now + 9e6 }, now).reading.ts, now);
  assert.ok(parseReading({ ts: now - 9 * 864e5 }, now).error);
  const box = [{ lat: 0, lng: 0 }, { lat: 0, lng: 2 }, { lat: 2, lng: 2 }, { lat: 2, lng: 0 }];
  assert.ok(insidePolygon({ lat: 1, lng: 1 }, box));
  assert.ok(!insidePolygon({ lat: 3, lng: 1 }, box));
});

test('customers register and must connect a cloud first', async () => {
  rejected(await anon('GET', '/c/animals'), 401);
  rejected(await a('POST', '/auth/register', { name: 'A', farmName: 'Farm A', email: 'a@example.com', password: 'short' }), 400);
  ok(await a('POST', '/auth/register', { name: 'Asha', farmName: 'Farm A', email: 'a@example.com', password: 'password-a' }), 201);
  ok(await b('POST', '/auth/register', { name: 'Bala', farmName: 'Farm B', email: 'b@example.com', password: 'password-b' }), 201);
  rejected(await anon('POST', '/auth/register', { name: 'A', farmName: 'X', email: 'A@example.com', password: 'password-x' }), 409);
  rejected(await anon('POST', '/auth/login', { email: { $gt: '' }, password: 'password-a' }), 401);
  const r = await a('GET', '/c/animals');
  rejected(r, 409);
  assert.equal(r.body.code, 'CLOUD_REQUIRED');
});

test('each customer connects a separate Firebase project', async () => {
  const good = cloud(project('a'));
  rejected(await a('POST', '/cloud/connect', { ...good, projectId: 'another-project' }), 400);
  rejected(await a('POST', '/cloud/connect', { ...good, databaseURL: 'https://evil.example.com' }), 400);
  rejected(await a('POST', '/cloud/connect', { ...good, databaseURL: 'http://127.0.0.1:27017' }), 400);
  rejected(await a('POST', '/cloud/connect', { ...good, serviceAccount: '{}' }), 400);
  ok(await a('POST', '/cloud/connect', good));
  rejected(await b('POST', '/cloud/connect', good), 409);
  ok(await b('POST', '/cloud/connect', cloud(project('b'))));

  const stored = await Tenant.findOne({ name: 'Farm A' });
  assert.ok(!JSON.stringify(stored).includes('PRIVATE KEY'), 'the private key must be encrypted in the main database');
  const shown = ok(await a('GET', '/cloud'));
  assert.equal(shown.projectId, project('a'));
  assert.ok(!JSON.stringify(shown).includes('credential'));

  const rulesOpen = FirebaseStore.prototype.rulesOpen;
  FirebaseStore.prototype.rulesOpen = async () => { throw new Error('Rules inspection unavailable'); };
  try {
    const status = ok(await a('GET', '/cloud'));
    assert.equal(status.reachable, true);
    assert.equal(status.rulesOpen, null);
  } finally {
    FirebaseStore.prototype.rulesOpen = rulesOpen;
  }
});

test('cattle records are validated and stored only in the owner\'s Firebase', async () => {
  ids.farm = ok(await a('POST', '/c/farms', { name: 'North' }), 201).id;
  rejected(await a('POST', '/c/animals', { tag: 'C-1', type: 'Cow', gender: 'Female' }), 400);
  ids.cow = ok(await a('POST', '/c/animals', { tag: 'C-1', name: 'Lakshmi', type: 'Cow', gender: 'Female', farmId: ids.farm, injected: 'x' }), 201).id;
  rejected(await a('POST', '/c/animals', { tag: 'c-1', type: 'Cow', gender: 'Female', farmId: ids.farm }), 409);
  rejected(await a('POST', '/c/animals', { tag: 'C-9', type: 'Dragon', gender: 'Female', farmId: ids.farm }), 400);

  const raw = await inFirebase(project('a'), `animals/${ids.cow}`);
  assert.equal(raw.tag, 'C-1');
  assert.equal(raw.injected, undefined);
  assert.equal(await inFirebase(project('b'), 'animals'), null);

  assert.equal(ok(await b('GET', '/c/animals')).total, 0);
  rejected(await b('GET', `/c/animals/${ids.cow}`), 404);
  rejected(await b('PUT', `/c/animals/${ids.cow}`, { name: 'stolen' }), 404);
  rejected(await b('DELETE', `/c/animals/${ids.cow}`), 404);
  rejected(await b('GET', `/animals/${ids.cow}/history`), 404);
});

test('gateway readings reach the right customer and raise one alert', async () => {
  ids.gateway = ok(await a('POST', '/c/gateways', { name: 'GW1', farmId: ids.farm }), 201).id;
  const { key } = ok(await a('POST', `/gateways/${ids.gateway}/key`), 201);
  ids.key = key;
  const send = (readings) => anon('POST', '/ingest', { readings }, { 'x-device-key': key });
  rejected(await anon('POST', '/ingest', { readings: [] }, { 'x-device-key': 'lgs_wrong' }), 401);
  ok(await send([])); // heartbeat

  const first = ok(await send([{ node: 'LG-001', bodyTemp: 38.6, heartRate: 62, battery: 90, lat: 10.5, lng: 77.1, ts: Date.now() - 60000 }]));
  assert.equal(first.results[0].stored, false); // discovered, not fitted yet
  const sensor = ok(await a('GET', '/c/sensors')).rows[0];
  assert.equal(sensor.nodeId, 'LG-001');
  ok(await a('PUT', `/c/sensors/${sensor.id}`, { animalId: ids.cow }));
  ids.sensor = sensor.id;

  const t = Date.now() - 5000;
  ok(await send([{ node: 'LG-001', bodyTemp: 40.4, heartRate: 70, ts: t }]));
  assert.equal(ok(await a('GET', '/c/alerts')).total, 0, 'a single spike must not alert');
  ok(await send([{ node: 'LG-001', bodyTemp: 40.6, heartRate: 70, ts: t + 1000 }, { node: 'LG-001', bodyTemp: 40.5, heartRate: 70, ts: t + 2000 }]));
  const alerts = ok(await a('GET', '/c/alerts')).rows;
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].type, 'High body temperature');
  assert.equal(alerts[0].priority, 'High');

  ok(await send([{ node: 'LG-001', bodyTemp: 40.5, ts: t + 2000 }])); // retry of the same reading
  assert.equal(Object.keys(await inFirebase(project('a'), `readings/${ids.cow}`)).length, 3);
  assert.ok(ok(await a('GET', `/animals/${ids.cow}/history?hours=1`)).length >= 1);
  assert.equal(await inFirebase(project('b'), 'readings'), null);
  assert.equal(ok(await b('GET', '/c/alerts')).total, 0);

  ok(await a('POST', `/alerts/${alerts[0].id}/acknowledge`));
  ok(await a('POST', `/alerts/${alerts[0].id}/resolve`, { note: 'Treated' }));
  rejected(await a('POST', `/alerts/${alerts[0].id}/resolve`), 409);
  rejected(await a('POST', '/c/alerts', { message: 'fake' }), 405);
  ids.send = send;
});

test('geofence, missing cattle and recovery', async () => {
  const box = [{ lat: 10, lng: 77 }, { lat: 10, lng: 78 }, { lat: 11, lng: 78 }, { lat: 11, lng: 77 }];
  ok(await a('POST', '/c/geofences', { name: 'Fence', farmId: ids.farm, kind: 'Farm boundary', points: box }), 201);
  rejected(await a('POST', '/c/geofences', { name: 'Bad', farmId: ids.farm, kind: 'Zone 1', points: box.slice(0, 2) }), 400);
  for (let i = 0; i < 2; i++) { await new Promise((r) => setTimeout(r, 5)); ok(await ids.send([{ node: 'LG-001', bodyTemp: 38.5, lat: 12, lng: 77.5 }])); }
  const types = async () => ok(await a('GET', '/c/alerts')).rows.filter((x) => x.status !== 'Resolved').map((x) => x.type);
  assert.deepEqual(await types(), ['Outside boundary']);

  const ctx = await getContext(await Tenant.findOne({ name: 'Farm A' }));
  await ctx.store.patch('sensors', ids.sensor, { lastSeenAt: Date.now() - 3 * 3600e3, outsideSince: null });
  await checkSilence(ctx);
  assert.deepEqual((await types()).sort(), ['Device offline', 'Missing cattle', 'Outside boundary']);
  assert.equal(ok(await a('GET', '/dashboard')).counts.missing, 1);
  ok(await ids.send([{ node: 'LG-001', bodyTemp: 38.5, lat: 10.5, lng: 77.5 }]));
  assert.equal(ok(await a('GET', '/dashboard')).counts.missing, 0);
  assert.deepEqual(await types(), ['Outside boundary']); // stays for a person to review
});

test('stock, milk and vaccination rules', async () => {
  const item = ok(await a('POST', '/c/inventory', { name: 'Straw', category: 'Hay and fodder', quantity: 100, unit: 'kg', reorderLevel: 20, unitCost: 5 }), 201);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  rejected(await a('POST', '/c/stockMovements', { date: today, itemId: item.id, direction: 'Stock out', quantity: 101 }), 400);
  const moves = await Promise.all(Array.from({ length: 5 }, () => a('POST', '/c/stockMovements', { date: today, itemId: item.id, direction: 'Stock out', quantity: 17 })));
  moves.forEach((m) => ok(m, 201));
  let now = ok(await a('GET', `/c/inventory/${item.id}`));
  assert.equal(now.quantity, 15, 'parallel movements must not lose updates');
  assert.ok(now.low);
  ok(await a('DELETE', `/c/stockMovements/${moves[0].body.id}`));
  now = ok(await a('GET', `/c/inventory/${item.id}`));
  assert.equal(now.quantity, 32);
  ok(await a('PUT', `/c/inventory/${item.id}`, { quantity: 9999 }));
  assert.equal(ok(await a('GET', `/c/inventory/${item.id}`)).quantity, 32, 'stock changes only through movements');

  ok(await a('POST', '/c/milk', { date: today, animalId: ids.cow, morning: 6.5 }), 201);
  rejected(await a('POST', '/c/milk', { date: today, animalId: ids.cow, evening: 5 }), 409);
  rejected(await a('POST', '/c/milk', { date: '2999-01-01', animalId: ids.cow, morning: 5 }), 400);

  const v = ok(await a('POST', '/c/vaccinations', { animalId: ids.cow, name: 'FMD', dueDate: today, repeatDays: 180 }), 201);
  ok(await a('PUT', `/c/vaccinations/${v.id}`, { status: 'Given' }));
  ok(await a('PUT', `/c/vaccinations/${v.id}`, { batchNo: 'B1' }));
  assert.equal(ok(await a('GET', '/c/vaccinations?f_status=Due')).total, 1, 'the next dose is scheduled once');
  rejected(await a('DELETE', `/c/farms/${ids.farm}`), 409);
});

test('bulk import reports bad rows and keeps good ones', async () => {
  const r = ok(await a('POST', '/animals/import', { rows: [
    { 'Cattle ID': 'C-100', 'Animal type': 'cow', Gender: 'female', Farm: 'north', Breed: 'Gir' },
    { 'Cattle ID': 'C-100', 'Animal type': 'Cow', Gender: 'Female', Farm: 'North' },
    { 'Cattle ID': 'C-101', 'Animal type': 'Cow', Gender: 'Female', Farm: 'Nowhere' },
  ] }));
  assert.equal(r.created, 1);
  assert.deepEqual(r.errors.map((e) => e.row), [3, 4]);
});

test('every report works', async () => {
  for (const type of Object.keys(REPORTS)) {
    const r = ok(await a('GET', `/reports/${type}?from=2020-01-01&to=2099-01-01`));
    assert.ok(r.columns.length && Array.isArray(r.rows), type);
  }
  assert.ok(ok(await a('GET', '/reports/sensor?from=2020-01-01&to=2099-01-01')).rows.length);
});

test('roles limit what staff can do', async () => {
  const staff = async (role) => {
    const u = ok(await a('POST', '/users', { name: role, email: `${role}@example.com`, role }), 201);
    const c = client();
    ok(await c('POST', '/auth/login', { email: `${role}@example.com`, password: u.temporaryPassword }));
    return c;
  };
  rejected(await a('POST', '/users', { name: 'x', email: 'x@example.com', role: 'superadmin' }), 400);
  const employee = await staff('employee'), vet = await staff('vet');
  ok(await employee('GET', '/c/animals'));
  rejected(await employee('DELETE', `/c/animals/${ids.cow}`), 403);
  rejected(await employee('GET', '/c/employees'), 403);
  rejected(await employee('GET', '/cloud'), 403);
  rejected(await employee('GET', '/users'), 403);
  rejected(await employee('GET', '/reports/milk?from=2020-01-01&to=2099-01-01'), 403);
  rejected(await a('POST', '/settings/review'), 403);
  assert.equal(ok(await vet('POST', '/settings/review')).review.by, 'vet');
  const s = ok(await a('GET', '/settings'));
  rejected(await vet('PUT', '/settings', { thresholds: s.thresholds }), 403);
  assert.equal(ok(await a('PUT', '/settings', { thresholds: { ...s.thresholds, bodyTempHigh: 39.8 } })).review, null);
});

test('platform administrator manages accounts but cannot open farm data', async () => {
  await User.create({ name: 'Root', email: 'root@example.com', role: 'superadmin', passwordHash: await hashPassword('password-root') });
  const root = client();
  ok(await root('POST', '/auth/login', { email: 'root@example.com', password: 'password-root' }));
  const list = ok(await root('GET', '/platform/tenants'));
  assert.equal(list.length, 2);
  rejected(await root('GET', '/c/animals'), 403);
  rejected(await root('GET', '/dashboard'), 403);
  rejected(await a('GET', '/platform/tenants'), 403);
  const farmA = list.find((t) => t.name === 'Farm A');
  ok(await root('PATCH', `/platform/tenants/${farmA.id}`, { suspended: true }));
  rejected(await a('GET', '/c/animals'), 401);
  rejected(await ids.send([]), 403);
  ok(await root('PATCH', `/platform/tenants/${farmA.id}`, { suspended: false }));
  // Store was closed on suspend, so this also proves data is reloaded from Firebase.
  assert.equal(ok(await a('GET', '/c/animals')).total, 2);
});

test('platform administrator maintains customer logins', async () => {
  const root = client(), c = client();
  ok(await root('POST', '/auth/login', { email: 'root@example.com', password: 'password-root' }));
  rejected(await a('POST', '/platform/tenants', { farmName: 'X', name: 'X', email: 'x@example.com' }), 403);
  rejected(await root('POST', '/platform/tenants', { farmName: 'X', name: 'X', email: 'A@example.com' }), 409);
  assert.equal(ok(await root('GET', '/platform/tenants')).length, 2, 'a refused customer leaves nothing behind');
  const made = ok(await root('POST', '/platform/tenants', { farmName: 'Farm C', name: 'Chitra', email: 'C@example.com' }), 201);
  const me = ok(await c('POST', '/auth/login', { email: 'c@example.com', password: made.temporaryPassword }));
  assert.equal(me.role, 'owner');
  assert.equal(me.mustChangePassword, true);
  rejected(await a('PATCH', `/platform/tenants/${made.id}/login`, { resetPassword: true }), 403);
  rejected(await root('PATCH', `/platform/tenants/${made.id}/login`, { name: 'Chitra', email: 'a@example.com' }), 409);
  ok(await root('PATCH', `/platform/tenants/${made.id}/login`, { name: 'Chitra', email: 'chitra@example.com' }));
  rejected(await c('GET', '/auth/me'), 401);
  const reset = ok(await root('PATCH', `/platform/tenants/${made.id}/login`, { resetPassword: true }));
  rejected(await c('POST', '/auth/login', { email: 'chitra@example.com', password: made.temporaryPassword }), 401);
  ok(await c('POST', '/auth/login', { email: 'chitra@example.com', password: reset.temporaryPassword }));
  ok(await c('POST', '/auth/password', { current: reset.temporaryPassword, password: 'password-c' }));
  assert.equal(ok(await c('GET', '/auth/me')).mustChangePassword, false);
  assert.equal(ok(await c('GET', '/auth/sessions')).length, 1);
  assert.equal(ok(await c('PATCH', '/auth/me', { name: 'Chitra K' })).name, 'Chitra K');
});

test('photos, rules and disconnecting', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  ok(await a('PUT', `/animals/${ids.cow}/photo`, { image: png }));
  ok(await a('GET', `/animals/${ids.cow}/photo`));
  rejected(await a('PUT', `/animals/${ids.cow}/photo`, { image: 'data:text/html;base64,AAAA' }), 400);
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
  await fetch(`http://${host}/.settings/rules.json?ns=${project('a')}-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: '{"rules":{".read":true /* test mode */,".write":false}}' });
  assert.equal(ok(await a('GET', '/cloud')).rulesOpen, true);
  ok(await a('POST', '/cloud/lock-rules'));
  assert.equal(ok(await a('GET', '/cloud')).rulesOpen, false);
  ok(await a('DELETE', `/c/animals/${ids.cow}`));
  assert.equal(await inFirebase(project('a'), `readings/${ids.cow}`), null);
  assert.equal(await inFirebase(project('a'), `photos/${ids.cow}`), null);
  rejected(await a('DELETE', '/cloud', { confirm: 'wrong' }), 400);
  ok(await a('DELETE', '/cloud', { confirm: project('a') }));
  rejected(await ids.send([]), 401);
  assert.ok(await inFirebase(project('a'), 'animals'), 'data stays in the customer\'s Firebase');
});

test('demo farm works and refuses real devices', async () => {
  ok(await a('POST', '/cloud/demo'));
  const d = ok(await a('GET', '/dashboard'));
  assert.equal(d.counts.total, 60);
  assert.ok(d.herd.length >= 20);
  const g = ok(await a('GET', '/c/gateways')).rows[0];
  rejected(await a('POST', `/gateways/${g.id}/key`), 409);
  assert.ok(ok(await a('GET', '/live')).every((x) => x.sensor.last.sim));
  for (const type of Object.keys(REPORTS)) ok(await a('GET', `/reports/${type}?from=2020-01-01&to=2099-01-01`));
});
