// Space cameras (plate + space), the manual system, the simulation API and the
// database view. The Python vision module is replaced by a fake that "reads"
// exactly what the fake camera "drew"; one test at the end uses the real one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createDb } from '../src/db/index.js';
import { seed, DEMO_OPERATOR, DEMO_USER } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { createNotifier } from '../src/services/notify.js';
import { createGateFeed } from '../src/services/gateFeed.js';
import { createVision } from '../src/services/vision.js';
import { editDistance, resolvePlate } from '../src/services/parking.js';
import { guestPlate } from '../src/services/spaceCamera.js';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const unb64 = (s) => JSON.parse(Buffer.from(s, 'base64').toString());
const misread = new Map();   // true plate -> what the fake OCR reads instead

const SPACES = (cam) => {
  const [, level, zone] = cam.split('-');
  return [1, 2, 3, 4, 5, 6].map((i) => `${level}-${zone}${i}`);
};
const fakeVision = {
  renderGate: async (plate) => ({ image: b64({ gate: plate }) }),
  renderCamera: async (cameraId, cars) => ({ image: b64({ cameraId, cars }) }),
  readPlate: async (image) => {
    const { gate: p } = unb64(image);
    return { plate: misread.get(p) ?? p, ms: 5, image: 'QUJD' };
  },
  analyze: async (image) => {
    const o = unb64(image);
    if (o.photo) return { bays: o.bays ?? [], unassigned: o.unassigned ?? [], signs: (o.bays ?? []).length, ms: 7, image: 'QUJD' };
    return {
      bays: SPACES(o.cameraId).map((s) => ({
        space: s, status: o.cars[s] ? 'occupied' : 'free',
        plate: o.cars[s] ? (misread.get(o.cars[s]) ?? o.cars[s]) : null, confidence: 0.95,
      })),
      unassigned: [], signs: 6, ms: 7, image: 'QUJD',
    };
  },
};

let db, server, base, opToken, driverToken;
const pushes = [];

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
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed };
}
const space = (id) => db.spaces.get(id);
const sessionOf = (plate) => db.sessions.openWithPlates().find((s) => s.plate === plate);

before(async () => {
  db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  const notify = createNotifier(db, { send: async (m) => pushes.push(m), log: () => {} });
  db.users.setPushToken(db.users.byEmail(DEMO_USER.email).id, 'ExponentPushToken[test]');
  server = createApp(db, { notify, gate: createGateFeed(5), vision: fakeVision }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  opToken = (await call('POST', '/auth/login', { body: DEMO_OPERATOR })).body.token;
  driverToken = (await call('POST', '/auth/login', { body: DEMO_USER })).body.token;
});
after(() => server.close());

test('plate cross-check: one character off links to the car inside, two candidates do not', () => {
  assert.equal(editDistance('34ABC123', '34ABC128'), 1);
  assert.equal(editDistance('34ABC123', '34AB123'), 1);
  const inside = [{ id: 1, plate: '09 DP 6317' }, { id: 2, plate: '34 ABC 123' }];
  assert.deepEqual(resolvePlate(inside, '34 ABC 123'), { session: inside[1], corrected: false });
  assert.deepEqual(resolvePlate(inside, '69 DP 6317'), { session: inside[0], corrected: true });
  assert.equal(resolvePlate(inside, '06 KL 4821').session, null);
  assert.equal(resolvePlate([...inside, { id: 3, plate: '34 ABC 128' }], '34 ABC 120').session, null);
  assert.match(guestPlate('B2-A1'), /^\d\d [A-Z]{2} \d{4}$/);
});

test('space camera event with plate: direct link, PARKED, driver told the space', async () => {
  await call('POST', '/events/entry', { device: true, body: { plate: DEMO_USER.plate } });
  const r = await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-A3', status: 'occupied', plate: '34abc123' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.matched.method, 'plate');
  assert.equal(r.body.plate, DEMO_USER.plate);
  assert.equal(space('B2-A3').status, 'occupied');
  const active = (await call('GET', '/sessions/active', { token: driverToken })).body.session;
  assert.equal(active.space.id, 'B2-A3');
  assert.equal(active.state, 'PARKED');
  assert.ok(pushes.some((p) => /is parked at A3/.test(p.body)));
  // the space read is stored in the database
  assert.equal(db.spaceReads.recent(1)[0].space_id, 'B2-A3');
  // camera repeats itself: nothing changes
  const again = await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-A3', status: 'occupied', plate: '34 ABC 123' } });
  assert.equal(again.body.status, 'unchanged');
});

test('plate corrects a wrong time-based match and unparks the other car', async () => {
  // two cars at the gate, a top-down camera (no plate) sees B1-A1 occupied -> time guess
  await call('POST', '/events/entry', { device: true, body: { plate: '06 KL 4821', detectedAt: Date.now() - 40_000 } });
  await call('POST', '/events/entry', { device: true, body: { plate: '35 A 1234', detectedAt: Date.now() - 39_000 } });
  await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B1-A1', status: 'occupied' } });
  const guessed = db.sessions.openBySpace('B1-A1');
  assert.ok(guessed);
  // the space camera reads the real plate in B1-A1: the other car
  const real = ['06 KL 4821', '35 A 1234'].find((p) => sessionOf(p).id !== guessed.id);
  const r = await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B1-A1', status: 'occupied', plate: real } });
  assert.equal(r.body.status, 'parked');
  assert.equal(r.body.replacedSessionId, guessed.id);
  assert.equal(db.sessions.openBySpace('B1-A1').id, sessionOf(real).id);
  assert.equal(db.sessions.get(guessed.id).state, 'ENTERED');   // waits for its real space
});

test('gate misread of a registered plate: the space camera gives the visit back to the driver', async () => {
  // demo car left; it comes back and the gate reads 34 ABC 128 instead of 34 ABC 123
  await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-A3', status: 'free' } });
  const g = await call('POST', '/events/entry', { device: true, body: { plate: '34 ABC 128' } });
  assert.equal((await call('GET', '/sessions/active', { token: driverToken })).body.session, null);
  const r = await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-A2', status: 'occupied', plate: DEMO_USER.plate } });
  assert.equal(r.body.corrected, true);
  assert.equal(r.body.sessionId, g.body.session.id);
  assert.equal(r.body.plate, DEMO_USER.plate);
  const active = (await call('GET', '/sessions/active', { token: driverToken })).body.session;
  assert.equal(active.space.id, 'B2-A2');
  await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-A2', status: 'free' } });
});

test('operator photo: spaces + plates applied, sign-less plate returned as unassigned', async () => {
  const image = b64({ photo: true,
    bays: [{ space: 'B1-B2', status: 'occupied', plate: '41 EAM 30', confidence: 0.95 },
      { space: 'B1-B3', status: 'free', plate: null, confidence: 0.9 },
      { space: 'Z9-Q1', status: 'occupied', plate: '01 A 1111', confidence: 0.9 }],
    unassigned: [{ plate: '16 BB 777' }] });
  const r = await call('POST', '/operator/space-photo', { token: opToken, body: { image } });
  assert.equal(r.status, 200);
  const byId = Object.fromEntries(r.body.bays.map((b) => [b.space, b]));
  assert.equal(byId['B1-B2'].applied.status, 'parked');
  assert.equal(byId['B1-B2'].applied.createdSession, true);           // never seen at the gate
  assert.equal(byId['Z9-Q1'].applied.status, 'unknown-space');
  assert.deepEqual(r.body.unassigned, [{ plate: '16 BB 777', insideAlready: false }]);
  assert.equal(sessionOf('41 EAM 30').space_id, 'B1-B2');
  assert.equal(sessionOf('41 EAM 30').entry_source, 'upload');
  const feed = (await call('GET', '/operator/space-feed', { token: opToken })).body;
  assert.equal(feed[0].source, 'upload');
  // drivers cannot use it
  assert.equal((await call('POST', '/operator/space-photo', { token: driverToken, body: { image } })).status, 403);
});

test('manual system: entry, park, move, space status, exit, all logged', async () => {
  const e = await call('POST', '/operator/manual/entry', { token: opToken, body: { plate: '16 BB 777' } });
  assert.equal(e.body.status, 'entered');
  assert.equal((await call('POST', '/operator/manual/entry', { token: opToken, body: { plate: 'hello' } })).status, 422);
  const p = await call('POST', '/operator/manual/park', { token: opToken, body: { plate: '16 BB 777', spaceId: 'B2-B5' } });
  assert.equal(p.body.status, 'parked');
  assert.equal(db.sessions.get(p.body.sessionId).match_method, 'manual');
  // wrong space corrected by hand: the car "moves", the old space becomes free
  const m = await call('POST', '/operator/manual/park', { token: opToken, body: { plate: '16 BB 777', spaceId: 'B2-B6' } });
  assert.equal(m.body.movedFrom, 'B2-B5');
  assert.equal(space('B2-B5').status, 'free');
  assert.equal(space('B2-B6').status, 'occupied');
  assert.equal(db.sessions.get(m.body.sessionId).parked_time, db.sessions.get(p.body.sessionId).parked_time);  // fee clock not restarted
  // a space set by hand (sensor broken)
  const s = await call('POST', '/operator/manual/space', { token: opToken, body: { spaceId: 'B1-A6', status: 'occupied' } });
  assert.equal(s.status, 200);
  assert.equal(space('B1-A6').status, 'occupied');
  const x = await call('POST', '/operator/manual/exit', { token: opToken, body: { plate: '16 BB 777' } });
  assert.equal(x.body.status, 'exited');
  assert.equal(space('B2-B6').status, 'free');
  assert.ok(x.body.estimatedFee >= 0);
  assert.equal((await call('POST', '/operator/manual/exit', { token: opToken, body: { plate: '16 BB 777' } })).status, 404);
  const log = (await call('GET', '/operator/actions', { token: opToken })).body;
  assert.deepEqual(log.slice(0, 4).map((a) => a.action), ['exit', 'space-status', 'park', 'park']);
  assert.equal(log[0].by, DEMO_OPERATOR.name);
  // map shows which plate is where
  const map = (await call('GET', '/operator/map', { token: opToken })).body;
  const b1a1 = map.find((l) => l.id === 'B1').spaces.find((x2) => x2.id === 'B1-A1');
  assert.match(b1a1.plate, /^(06 KL 4821|35 A 1234)$/);
  assert.equal(b1a1.matchedBy, 'plate');
});

test('simulation: gate misread is fixed by the space camera, leave closes with fee', async () => {
  misread.set('09 DP 6317', '69 DP 6317');            // gate OCR gets one digit wrong
  const g = await call('POST', '/sim/gate', { device: true, body: { plate: '09 DP 6317' } });
  assert.equal(g.status, 200);
  assert.equal(g.body.correct, false);
  assert.equal(g.body.status, 'entered');
  misread.delete('09 DP 6317');                       // the space camera reads it right
  const p = await call('POST', '/sim/park', { device: true, body: { plate: '09 DP 6317', spaceId: 'B1-A2' } });
  assert.equal(p.status, 200);
  assert.equal(p.body.correct, true);
  assert.equal(p.body.applied.status, 'parked');
  assert.equal(p.body.applied.corrected, true);       // linked to the gate session "69 DP 6317"
  assert.equal(p.body.applied.sessionId, g.body.sessionId);
  assert.equal((await call('POST', '/sim/park', { device: true, body: { plate: '06 A 1111', spaceId: 'B1-A2' } })).status, 409);
  const l = await call('POST', '/sim/leave', { device: true, body: { spaceId: 'B1-A2' } });
  assert.equal(l.body.status, 'free');
  assert.equal(l.body.applied.closed.sessionId, g.body.sessionId);
  const st = (await call('GET', '/sim/state', { device: true })).body;
  assert.equal(st.cameras.length, 4);
  assert.ok(st.levels.every((lv) => lv.spaces.length === 12));
  assert.equal((await call('GET', '/sim/state')).status, 401);   // device key needed
});

test('fee clock starts when the car parks, not at the gate; tariff can be changed', async () => {
  const H = 3_600_000;
  const entered = Date.now() - 5 * H;                                  // entered 5 h ago ...
  await call('POST', '/events/entry', { device: true, body: { plate: DEMO_USER.plate, detectedAt: entered } });
  let s = (await call('GET', '/sessions/active', { token: driverToken })).body.session;
  assert.equal(s.estimatedFee, null);                                  // not parked yet: no fee
  assert.equal(s.durationMinutes, 0);
  await call('POST', '/events/occupancy', { device: true,                // ... but parked 3 h ago
    body: { spaceId: 'B2-B1', status: 'occupied', plate: DEMO_USER.plate, detectedAt: Date.now() - 3 * H } });
  s = (await call('GET', '/sessions/active', { token: driverToken })).body.session;
  assert.equal(s.estimatedFee, 90);                                    // 2-4 h band, not 4-8 h
  assert.equal(s.feeBand, '2-4 h');
  assert.equal(s.nextFee, 110);
  assert.ok(Math.abs(Date.parse(s.nextFeeAt) - (Date.parse(s.parkedTime) + 4 * H)) < 1000);
  const out = await call('POST', '/events/occupancy', { device: true, body: { spaceId: 'B2-B1', status: 'free' } });
  assert.equal(out.body.closed.estimatedFee, 90);
  assert.equal((await call('GET', '/levels/tariff')).body.bands[4].label, 'Full day');
  const bad = await call('PUT', '/operator/tariff', { token: opToken, body: { bands: [{ upToMinutes: 60, fee: 10 }] } });
  assert.equal(bad.status, 422);
  const ok = await call('PUT', '/operator/tariff', { token: opToken, body: { bands: 'ispark' } });
  assert.equal(ok.body.bands[0].fee, 70);
});

test('database view hides secrets; reset brings the demo back', async () => {
  const tables = (await call('GET', '/operator/db', { token: opToken })).body;
  const names = tables.map((t) => t.name);
  for (const t of ['parking_sessions', 'space_reads', 'operator_actions', 'vehicles', 'users']) assert.ok(names.includes(t), t);
  const users = tables.find((t) => t.name === 'users');
  assert.ok(!users.columns.includes('password_hash'));
  assert.ok(!JSON.stringify(users.rows).includes('scrypt') && !JSON.stringify(tables).includes('ExponentPushToken'));
  const r = await call('POST', '/sim/reset', { device: true, body: { busy: false } });
  assert.equal(r.status, 200);
  assert.equal(db.sessions.openWithPlates().length, 0);
  assert.ok((await call('POST', '/auth/login', { body: DEMO_OPERATOR })).body.token);
});

const havePython = spawnSync('python3', ['-c', 'import cv2, pytesseract'], { stdio: 'ignore' }).status === 0
  && spawnSync('tesseract', ['--version'], { stdio: 'ignore' }).status === 0;

test('real vision module: rendered space camera frame -> space + plate', { skip: !havePython && 'needs python3 + OpenCV + Tesseract' }, async () => {
  const vision = createVision({ python: 'python3' });
  try {
    const frame = await vision.renderCamera('cam-B2-A', { 'B2-A4': '34 ABC 123' }, 1);
    const r = await vision.analyze(frame.image, 'cam-B2-A');
    const bay = r.bays.find((b) => b.space === 'B2-A4');
    assert.equal(bay.plate, '34 ABC 123');
    assert.equal(r.bays.find((b) => b.space === 'B2-A1').status, 'free');
    await assert.rejects(vision.analyze('bm90LWFuLWltYWdl'), (e) => e.status === 422);
  } finally {
    vision.stop();
  }
});
