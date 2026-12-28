import test from 'node:test';
import assert from 'node:assert/strict';
import { createNetwork } from '../src/network.js';
import { DEMO_OPERATOR, DEMO_USER } from '../src/db/seed.js';

test('the Expo operator API does not expose a separate management website', async (t) => {
  const server = createNetwork(':memory:').listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const page = await fetch('http://127.0.0.1:' + server.address().port + '/management/');
  assert.equal(page.status, 404);
});

test('management scopes visitors, estimates and conflicting changes to the selected lot', async (t) => {
  const server = createNetwork(':memory:').listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/sites/';
  const request = (path, token, body, site = 'metro') =>
    fetch(base + site + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: body && JSON.stringify(body),
    });
  const login = async (user) => (await (await request('auth/login', null, user)).json()).token;
  const operator = await login(DEMO_OPERATOR);
  const driver = await login(DEMO_USER);
  const path = 'operator/management';
  assert.equal((await request(path, driver)).status, 403);
  assert.equal((await request(path, operator, null, 'mall')).status, 401);
  assert.equal((await request(path + '?days=2', operator)).status, 422);
  const initial = await (await request(path, operator)).json();
  assert.equal(initial.buckets.length, 24);
  const bay = initial.levels[0].spaces.find((b) => b.status === 'free');
  const plate = '34 PG 9000';
  await request('operator/manual/entry', operator, { plate });
  await request('operator/manual/park', operator, { plate, spaceId: bay.id });
  const stale = await request('operator/manual/space', operator, {
    spaceId: bay.id,
    status: 'free',
    expected: { status: bay.status, since: bay.since, sessionId: null },
  });
  assert.equal(stale.status, 409);
  await request('operator/manual/exit', operator, { plate });
  for (const days of [1, 7, 30]) {
    const { buckets } = await (await request(path + '?days=' + days, operator)).json();
    assert.equal(buckets.length, days === 1 ? 24 : days);
    for (const [field, expected] of Object.entries({ entries: 1, exits: 1, fees: 70, stays: 1 })) {
      assert.equal(
        buckets.reduce((total, row) => total + row[field], 0),
        expected,
      );
    }
  }
});
