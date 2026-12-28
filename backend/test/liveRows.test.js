import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db/index.js';
import { seed } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

test('live row validates repeated observations, isolates cameras and rejects stale frames', async t => {
  const db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  let bays = [];
  const vision = { analyze: async () => ({ bays, image: 'QUJD', ms: 5 }) };
  const server = createApp(db, { vision }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.close(); db.raw.close(); });
  let clock = Date.now();
  function send(cameraId = 'cam-B1-A', capturedAt = ++clock, key = 'dev-device-key') {
    return fetch('http://127.0.0.1:' + server.address().port + '/api/events/row-frame', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-device-key': key },
      body: JSON.stringify({ cameraId, capturedAt, image: 'QUJD' }),
    });
  }
  const car = (space, plate) => ({ space, plate, confidence: .95, status: 'occupied' });
  const first = car('B1-A1', '34 PG 9000');
  const second = car('B1-A2', '34 PG 9001');
  bays = [first, second, car('B2-A1', '06 AB 123')];
  assert.equal((await send('cam-B1-A', clock, 'invalid')).status, 401);
  assert.equal((await send('unknown')).status, 404);
  assert.equal((await send()).status, 200);
  assert.equal((await send('cam-B1-A', clock)).status, 409);
  assert.equal(db.sessions.openWithPlates().length, 0);
  await send();
  assert.equal(db.sessions.openWithPlates().length, 2);
  assert.equal(db.spaces.get('B2-A1').status, 'free');
  bays = [first, car('B1-A3', first.plate)];
  await send();
  await send();
  assert.equal(db.spaces.get('B1-A3').status, 'free');
  bays = [{ space: first.space, plate: null, status: 'free', confidence: .99, signRead: false }];
  for (let i = 0; i < 3; i++) await send();
  assert.equal(db.spaces.get(first.space).status, 'occupied');
  bays[0].signRead = true;
  await send();
  await send();
  assert.equal(db.spaces.get(first.space).status, 'occupied');
  await send();
  assert.equal(db.spaces.get(first.space).status, 'free');
  assert.equal(db.sessions.openWithPlates().length, 1);
});
