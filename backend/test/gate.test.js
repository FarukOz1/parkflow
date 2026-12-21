// Entry camera card: gate snapshots and the operator's photo upload.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db/index.js';
import { seed, DEMO_OPERATOR, DEMO_USER } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { createNotifier } from '../src/services/notify.js';
import { createGateFeed } from '../src/services/gateFeed.js';

let db, server, base, opToken;
const pushes = [];
const PNG = Buffer.from('fake-image-bytes').toString('base64');
// stand-in for the Python reader: "plate:<text>" bytes -> that plate
const readPlate = async (buf) => {
  const text = buf.toString();
  return { plate: text.startsWith('plate:') ? text.slice(6) : null, ms: 42, image: 'QUJD' };
};

async function call(method, path, { body, token, device } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(device ? { 'x-device-key': 'dev-device-key' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const img = (s) => Buffer.from(s).toString('base64');

before(async () => {
  db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  const notify = createNotifier(db, { send: async (m) => pushes.push(m), log: () => {} });
  db.users.setPushToken(db.users.byEmail(DEMO_USER.email).id, 'ExponentPushToken[test]');
  server = createApp(db, { notify, gate: createGateFeed(3), readPlate }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  opToken = (await call('POST', '/auth/login', { body: DEMO_OPERATOR })).body.token;
});
after(() => server.close());

test('photo upload: plate read -> session opened, driver greeted, shown in feed', async () => {
  const r = await call('POST', '/operator/entry-photo', { token: opToken, body: { image: `data:image/jpeg;base64,${img('plate:' + DEMO_USER.plate)}` } });
  assert.equal(r.status, 201);
  assert.equal(r.body.plate, DEMO_USER.plate);
  assert.equal(r.body.status, 'entered');
  assert.equal(r.body.registered, true);
  assert.ok(r.body.sessionId);
  assert.ok(pushes.some((p) => p.title === 'Welcome to ParkFlow'));
  const feed = (await call('GET', '/operator/gate', { token: opToken })).body;
  assert.equal(feed[0].plate, DEMO_USER.plate);
  assert.equal(feed[0].source, 'upload');
});

test('photo upload: same car again is a duplicate, unreadable photo still listed', async () => {
  const dup = await call('POST', '/operator/entry-photo', { token: opToken, body: { image: img('plate:' + DEMO_USER.plate) } });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.status, 'duplicate');
  const none = await call('POST', '/operator/entry-photo', { token: opToken, body: { image: PNG } });
  assert.equal(none.body.status, 'unreadable');
  assert.equal(none.body.plate, null);
  assert.equal((await call('POST', '/operator/entry-photo', { token: opToken, body: { image: '***' } })).status, 422);
});

test('gate camera snapshot appears in the feed; feed keeps only the latest few (KVKK)', async () => {
  const r = await call('POST', '/events/entry', { device: true, body: { plate: '06 TST 42', image: img('jpeg'), ms: 70 } });
  assert.equal(r.status, 201);
  const feed = (await call('GET', '/operator/gate', { token: opToken })).body;
  assert.equal(feed.length, 3);
  assert.equal(feed[0].source, 'camera');
  assert.equal(feed[0].image, img('jpeg'));
  assert.equal(feed[0].registered, false);
});

test('gate endpoints are operator-only', async () => {
  const driver = (await call('POST', '/auth/login', { body: DEMO_USER })).body.token;
  assert.equal((await call('GET', '/operator/gate', { token: driver })).status, 403);
  assert.equal((await call('POST', '/operator/entry-photo', { token: driver, body: { image: PNG } })).status, 403);
});

test('driver scans own plate: result shown, nothing saved until confirmed', async () => {
  const reg = await call('POST', '/auth/register', { body: { email: 'scan@test.co', name: 'Scan', password: 'longenough', plate: '06 AB 123' } });
  const token = reg.body.token;
  const scan = await call('POST', '/me/plate-scan', { token, body: { image: img('plate:35 XYZ 77') } });
  assert.equal(scan.status, 200);
  assert.equal(scan.body.plate, '35 XYZ 77');
  assert.equal(scan.body.ownedByOther, false);
  assert.equal((await call('GET', '/me', { token })).body.vehicles[0].plate, '06 AB 123');   // unchanged
  const mine = await call('POST', '/me/plate-scan', { token, body: { image: img('plate:06 AB 123') } });
  assert.equal(mine.body.alreadyMine, true);
  const taken = await call('POST', '/me/plate-scan', { token, body: { image: img('plate:' + DEMO_USER.plate) } });
  assert.equal(taken.body.ownedByOther, true);
  assert.equal((await call('POST', '/me/plate-scan', { token, body: { image: img('nothing') } })).body.plate, null);
});

test('driver changes plate: old plate released, other owners and cars inside protected', async () => {
  const token = (await call('POST', '/auth/login', { body: { email: 'scan@test.co', password: 'longenough' } })).body.token;
  const r = await call('PUT', '/me/plate', { token, body: { plate: '35 xyz 77' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.vehicles.map((v) => v.plate), ['35 XYZ 77']);
  assert.equal(db.vehicles.byPlate('06 AB 123').user_id, null);
  assert.equal((await call('PUT', '/me/plate', { token, body: { plate: DEMO_USER.plate } })).status, 409);
  assert.equal((await call('PUT', '/me/plate', { token, body: { plate: 'nope' } })).status, 422);
  // demo driver's car is inside (entered in an earlier test) -> cannot change now
  const demo = (await call('POST', '/auth/login', { body: DEMO_USER })).body.token;
  assert.equal((await call('PUT', '/me/plate', { token: demo, body: { plate: '34 NEW 01' } })).status, 409);
});

test('live gate camera preview: newest frame only, operator-only, expires', async () => {
  assert.equal((await call('GET', '/operator/gate/live', { token: opToken })).body, null);
  assert.equal((await call('POST', '/events/gate-frame', { body: { image: img('f1') } })).status, 401);
  assert.equal((await call('POST', '/events/gate-frame', { device: true, body: { image: img('f1') } })).status, 204);
  await call('POST', '/events/gate-frame', { device: true, body: { image: img('f2') } });
  const live = (await call('GET', '/operator/gate/live', { token: opToken })).body;
  assert.equal(live.image, img('f2'));
  const driver = (await call('POST', '/auth/login', { body: DEMO_USER })).body.token;
  assert.equal((await call('GET', '/operator/gate/live', { token: driver })).status, 403);
});

test('demo lookup follows an uploaded entry through parking and exit without changing ownership', async () => {
  const token = (await call('POST', '/auth/login', { body: DEMO_USER })).body.token;
  const lookup = (plate, auth = token) => call('POST', '/sessions/lookup', { token: auth, body: { plate } });
  const plate = '34 PG 9000';
  const entry = await call('POST', '/operator/entry-photo', { token: opToken, body: { image: img('plate:' + plate) } });
  assert.equal(entry.status, 201);
  assert.equal((await lookup(plate, opToken)).status, 403);
  assert.equal((await lookup('82 PG 9000')).status, 422);
  assert.equal((await lookup('34 PG 9001')).body.session, null);
  const waiting = (await lookup('34pg9000')).body.session;
  assert.equal(waiting.id, entry.body.sessionId);
  assert.equal(waiting.estimatedFee, null);
  assert.equal(waiting.space, null);
  await call('POST', '/operator/manual/park', { token: opToken, body: { plate, spaceId: 'B2-A3' } });
  const parked = (await lookup(plate)).body.session;
  assert.equal(parked.id, waiting.id);
  assert.equal(parked.space.id, 'B2-A3');
  assert.equal(parked.estimatedFee, 70);
  const inside = (await call('GET', '/operator/sessions', { token: opToken })).body;
  assert.equal(inside.find(v => v.id === parked.id).estimatedFee, parked.estimatedFee);
  assert.equal(db.vehicles.byPlate(plate).user_id, null);
  assert.equal((await call('GET', '/me', { token })).body.vehicles[0].plate, DEMO_USER.plate);
  await call('POST', '/operator/manual/exit', { token: opToken, body: { plate } });
  assert.equal((await lookup(plate)).body.session, null);

  const other = '06 ZA 321';
  await call('POST', '/operator/entry-photo', { token: opToken, body: { image: img('plate:' + other) } });
  db.vehicles.claim(other, db.users.byEmail(DEMO_OPERATOR.email).id);
  assert.equal((await lookup(other)).body.session, null);
});
