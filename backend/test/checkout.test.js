import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db/index.js';
import { seed, DEMO_OPERATOR, DEMO_USER } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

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
let base;
test('checkout binds one payment and a short-lived barrier grant to a visit', async (t) => {
  const db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.close();
    db.raw.close();
  });
  base = 'http://127.0.0.1:' + server.address().port + '/api';
  const login = async (body) => (await call('POST', '/auth/login', { body })).body.token;
  const token = await login(DEMO_USER),
    operator = await login(DEMO_OPERATOR);
  const { plate } = DEMO_USER;
  const manual = (path, body) => call('POST', '/operator/manual/' + path, { token: operator, body });
  const device = (path, body) => call('POST', '/checkout/device/' + path, { device: true, body });
  const active = async () => (await call('GET', '/sessions/active', { token })).body.session;
  await manual('entry', { plate });
  await manual('park', { plate, spaceId: 'B1-A3' });
  const { id: sessionId, estimatedFee: amount } = await active();
  assert.ok(amount > 0);
  db.barrierMode = true;
  await manual('space', { spaceId: 'B1-A3', status: 'free' });
  assert.equal((await active()).estimatedFee, amount);
  assert.equal((await manual('exit', { plate })).status, 409);
  db.barrierMode = false;
  const pay = (overrides = {}) =>
    call('POST', '/checkout/pay', {
      token,
      body: { sessionId, plate, amount, outcome: 'approve', ...overrides },
    });
  assert.equal((await call('POST', '/checkout/operator/open', { token, body: { plate } })).status, 403);
  assert.equal((await pay({ amount: 0 })).status, 409);
  assert.equal((await pay({ outcome: 'decline' })).body.status, 'declined');
  assert.equal((await device('open', { plate })).status, 409);
  const paid = (await pay()).body;
  assert.equal(paid.status, 'paid');
  assert.equal((await pay()).body.reference, paid.reference);
  assert.equal((await manual('exit', { plate })).status, 409);
  await manual('park', { plate, spaceId: 'B1-A3' });
  await manual('space', { spaceId: 'B1-A3', status: 'free' });
  assert.equal((await active()).space, null);
  assert.equal((await active()).estimatedFee, amount);
  const grant = (await device('open', { plate })).body;
  assert.ok(grant.ticket);
  assert.equal((await device('pass', { ...grant, plate: '34 XYZ 123' })).status, 409);
  db.checkout.authorize(sessionId, grant.ticket, Date.now() - 1);
  assert.equal((await device('pass', grant)).status, 409);
  const retry = (await device('open', { plate })).body;
  assert.notEqual(retry.ticket, grant.ticket);
  const result = await device('pass', retry);
  assert.equal(result.body.status, 'closed');
  assert.deepEqual(await device('pass', retry), result);
  assert.equal(await active(), null);
  assert.equal((await device('open', { plate })).status, 404);
});
