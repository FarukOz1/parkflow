// Integration test of the full flow from the sequence diagram (Figure 4.1.4):
// plate at gate -> ENTERED, slot occupied -> PARKED, driver sees "My Vehicle",
// slot free -> CLOSED with a fee in history.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db/index.js';
import { seed, DEMO_USER } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

let server, base, token;
const device = { 'content-type': 'application/json', 'x-device-key': 'dev-device-key' };
const post = (path, body, headers = device) =>
  fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
const getJson = async (path) =>
  (await fetch(base + path, { headers: { authorization: `Bearer ${token}` } })).json();

before(async () => {
  const db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  const login = await post('/auth/login', { email: DEMO_USER.email, password: DEMO_USER.password },
    { 'content-type': 'application/json' });
  token = (await login.json()).token;
});
after(() => server.close());

test('login rejects a wrong password', async () => {
  const r = await post('/auth/login', { email: DEMO_USER.email, password: 'nope' }, { 'content-type': 'application/json' });
  assert.equal(r.status, 401);
});

test('events require the device key', async () => {
  const r = await post('/events/entry', { plate: '34ABC123' }, { 'content-type': 'application/json' });
  assert.equal(r.status, 401);
});

test('levels list free spaces per level', async () => {
  const levels = await getJson('/levels');
  assert.deepEqual(levels.map((l) => l.id), ['B1', 'B2']);
  assert.equal(levels[1].freeSpaces, 12);
});

test('end-to-end: enter, park, my vehicle, leave', async () => {
  const t0 = Date.now() - 2 * 60_000;

  const entry = await post('/events/entry', { plate: '34abc123', detectedAt: t0 });
  assert.equal(entry.status, 201);
  assert.equal((await entry.json()).session.state, 'ENTERED');

  // Another car enters well before ours -> must not steal the match.
  await post('/events/entry', { plate: '06 XY 4321', detectedAt: t0 - 10 * 60_000 });

  const occ = await post('/events/occupancy', { spaceId: 'B2-A3', status: 'occupied', confidence: 0.94, detectedAt: t0 + 70_000 });
  const matched = (await occ.json()).matched;
  assert.equal(matched.plate, '34 ABC 123');
  assert.equal(matched.state, 'PARKED');

  const { session } = await getJson('/sessions/active');
  assert.equal(session.space.code, 'A3');
  assert.equal(session.space.levelId, 'B2');
  assert.equal(session.estimatedFee, 70);                 // İSPARK: up to 2 h = ₺70
  assert.equal(session.feeBand, 'up to 2 h');
  assert.equal(session.nextFee, 90);
  assert.ok(session.parkedTime);
  assert.equal(session.tariff.bands.length, 5);

  const map = await getJson('/levels/B2/spaces');
  assert.equal(map.spaces.find((s) => s.id === 'B2-A3').status, 'occupied');

  await post('/events/occupancy', { spaceId: 'B2-A3', status: 'free', detectedAt: Date.now() });
  assert.equal((await getJson('/sessions/active')).session, null);
  const history = await getJson('/sessions/history');
  assert.equal(history[0].space, 'B2 · A3');
});

test('bad input is rejected', async () => {
  assert.equal((await post('/events/entry', { plate: 'HELLO' })).status, 422);
  assert.equal((await post('/events/occupancy', { spaceId: 'Z9', status: 'free' })).status, 404);
  assert.equal((await post('/events/occupancy', { spaceId: 'B2-A1', status: 'maybe' })).status, 422);
});
