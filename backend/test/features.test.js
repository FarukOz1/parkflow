// Registration, push notifications, operator API (FR10) and KVKK retention (NFR4).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db/index.js';
import { seed, DEMO_OPERATOR, DEMO_USER } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { createNotifier } from '../src/services/notify.js';
import { runRetention } from '../src/services/privacy.js';

let db, server, base;
const pushes = [];
const json = { 'content-type': 'application/json' };
const device = { ...json, 'x-device-key': 'dev-device-key' };

async function call(method, path, { body, token, headers = json } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const login = async (email, password) => (await call('POST', '/auth/login', { body: { email, password } })).body.token;

before(async () => {
  db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  const notify = createNotifier(db, { send: async (m) => pushes.push(m), log: () => {} });
  server = createApp(db, { notify }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

test('register: validates input and links the plate', async () => {
  assert.equal((await call('POST', '/auth/register', { body: { email: 'x', name: 'Ali', password: 'longenough', plate: '06 AB 123' } })).status, 422);
  assert.equal((await call('POST', '/auth/register', { body: { email: 'a@b.co', name: 'Ali', password: 'short', plate: '06 AB 123' } })).status, 422);
  assert.equal((await call('POST', '/auth/register', { body: { email: 'a@b.co', name: 'Ali', password: 'longenough', plate: 'nope' } })).status, 422);
  // demo plate already belongs to the demo user
  assert.equal((await call('POST', '/auth/register', { body: { email: 'a@b.co', name: 'Ali', password: 'longenough', plate: '34 ABC 123' } })).status, 409);

  const r = await call('POST', '/auth/register', { body: { email: 'Ali@Example.com', name: 'Ali Yaşar', password: 'longenough', plate: '06ab123' } });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'driver');
  const me = await call('GET', '/me', { token: r.body.token });
  assert.equal(me.body.email, 'ali@example.com');
  assert.deepEqual(me.body.vehicles.map((v) => v.plate), ['06 AB 123']);
  assert.equal((await call('POST', '/auth/register', { body: { email: 'ali@example.com', name: 'Ali', password: 'longenough', plate: '06 AC 1' } })).status, 422);
  assert.equal((await call('POST', '/auth/register', { body: { email: 'ali@example.com', name: 'Ali', password: 'longenough', plate: '06 AC 12' } })).status, 409);
});

test('push: token is stored and notifications are sent on entry and parking', async () => {
  const token = await login(DEMO_USER.email, DEMO_USER.password);
  assert.equal((await call('POST', '/me/push-token', { token, body: { token: 'not-a-token' } })).status, 422);
  assert.equal((await call('POST', '/me/push-token', { token, body: { token: 'ExponentPushToken[abc123]' } })).status, 200);

  const t0 = Date.now() - 70_000;
  await call('POST', '/events/entry', { headers: device, body: { plate: '34 ABC 123', detectedAt: t0 } });
  await call('POST', '/events/occupancy', { headers: device, body: { spaceId: 'B2-A1', status: 'occupied', detectedAt: t0 + 70_000 } });
  assert.deepEqual(pushes.map((p) => p.title), ['Welcome to ParkFlow', 'Parking confirmed']);
  assert.equal(pushes[1].to, 'ExponentPushToken[abc123]');
  assert.match(pushes[1].body, /A1 \(B2\)/);
});

test('occupancy: repeating the same status does not re-match or close', async () => {
  const r = await call('POST', '/events/occupancy', { headers: device, body: { spaceId: 'B2-A1', status: 'occupied' } });
  assert.deepEqual(r.body, { unchanged: true });
});

test('operator: drivers are refused, staff see overview and records', async () => {
  const driver = await login(DEMO_USER.email, DEMO_USER.password);
  assert.equal((await call('GET', '/operator/overview', { token: driver })).status, 403);
  assert.equal((await call('GET', '/operator/overview')).status, 401);

  const op = await login(DEMO_OPERATOR.email, DEMO_OPERATOR.password);
  const o = (await call('GET', '/operator/overview', { token: op })).body;
  assert.equal(o.totalSpaces, 24);
  assert.equal(o.freeSpaces, 23);
  assert.equal(o.sessions.parked, 1);

  const inside = (await call('GET', '/operator/sessions', { token: op })).body;
  assert.equal(inside[0].plate, '34 ABC 123');
  assert.equal(inside[0].space, 'B2 · A1');
  assert.equal((await call('GET', '/operator/events', { token: op })).body[0].code, 'A1');
});

test('operator: configure levels, spaces and tariff without code changes', async () => {
  const op = await login(DEMO_OPERATOR.email, DEMO_OPERATOR.password);
  assert.equal((await call('PUT', '/operator/levels/B3', { token: op, body: { name: 'Floor B3', sortOrder: 2, expectedDriveSeconds: 95 } })).status, 200);
  const poly = [[0, 0], [10, 0], [10, 20], [0, 20]];
  assert.equal((await call('PUT', '/operator/spaces/B3-A1', { token: op, body: { levelId: 'B3', code: 'A1', zone: 'A', polygon: poly } })).status, 200);
  assert.equal((await call('PUT', '/operator/spaces/B3-A2', { token: op, body: { levelId: 'B9', code: 'A2', zone: 'A' } })).status, 422);
  assert.equal((await call('PUT', '/operator/spaces/B3-A2', { token: op, body: { levelId: 'B3', code: 'A2', zone: 'A', polygon: [[1, 2]] } })).status, 422);

  const levels = (await call('GET', '/levels')).body;
  assert.deepEqual(levels.find((l) => l.id === 'B3'), { id: 'B3', name: 'Floor B3', totalSpaces: 1, freeSpaces: 1 });

  assert.equal((await call('DELETE', '/operator/spaces/B2-A1', { token: op })).status, 409); // has history
  assert.equal((await call('DELETE', '/operator/spaces/B3-A1', { token: op })).status, 204);

  const t = await call('PUT', '/operator/tariff', { token: op, body: { firstHourFee: 75, hourlyFee: 50 } });
  assert.equal(t.body.first_hour_fee, 75);
  assert.equal((await call('PUT', '/operator/tariff', { token: op, body: { firstHourFee: -1, hourlyFee: 50 } })).status, 422);
});

test('KVKK: unregistered plates are anonymised at exit, registered history kept', async () => {
  const t0 = Date.now() - 3 * 3_600_000;
  // an unregistered car parks and leaves
  await call('POST', '/events/entry', { headers: device, body: { plate: '35 KVK 66', detectedAt: t0 } });
  await call('POST', '/events/occupancy', { headers: device, body: { spaceId: 'B1-B1', status: 'occupied', detectedAt: t0 + 40_000 } });
  await call('POST', '/events/occupancy', { headers: device, body: { spaceId: 'B1-B1', status: 'free', detectedAt: t0 + 3_600_000 } });
  // the demo (registered) car leaves too
  await call('POST', '/events/occupancy', { headers: device, body: { spaceId: 'B2-A1', status: 'free', detectedAt: Date.now() - 60_000 } });

  const r = runRetention(db, Date.now(), { unregisteredGraceMs: 0, historyMs: 90 * 86_400_000 });
  assert.equal(r.anonymisedSessions, 1);
  assert.equal(r.vehiclesDeleted, 1);
  assert.equal(db.vehicles.byPlate('35 KVK 66'), null);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM entry_events WHERE plate = '35 KVK 66'").get().n, 0);

  const op = await login(DEMO_OPERATOR.email, DEMO_OPERATOR.password);
  const closed = (await call('GET', '/operator/sessions?state=CLOSED', { token: op })).body;
  assert.ok(closed.some((s) => s.plate === '(anonymised)' && s.space === 'B1 · B1' && s.estimatedFee === 75));

  // the registered driver still sees their own history ...
  const driver = await login(DEMO_USER.email, DEMO_USER.password);
  assert.equal((await call('GET', '/sessions/history', { token: driver })).body.length, 1);
  // ... until the history period is over
  runRetention(db, Date.now() + 91 * 86_400_000);
  assert.equal((await call('GET', '/sessions/history', { token: driver })).body.length, 0);
  assert.notEqual(db.vehicles.byPlate('34 ABC 123'), null); // the account's plate itself stays
});
