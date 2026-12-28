import test from 'node:test';
import assert from 'node:assert/strict';
import { createNetwork } from '../src/network.js';
import { DEMO_OPERATOR } from '../src/db/seed.js';

test('separate lots, access, floor routing and rerouting after occupancy changes', async (t) => {
  const server = createNetwork(':memory:').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  async function call(path, body, token) {
    return fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: body && JSON.stringify(body),
    });
  }
  const metro = '/sites/metro/api';
  const mall = '/sites/mall/api';
  const plan = async (site, query = '') => (await call(site + '/levels/guidance?' + query)).json();
  const token = (await (await call(metro + '/auth/login', DEMO_OPERATOR)).json()).token;
  assert.equal((await call(mall + '/operator/map', null, token)).status, 401);
  assert.equal((await call('/sites/unknown/api/levels')).status, 404);
  const before = await plan(mall);
  assert.deepEqual((await plan('/api')).levels, before.levels);
  const original = await plan(metro);
  assert.equal(original.route.distance, 3);
  assert.equal((await plan(metro, 'floor=B2')).route.from, 'east');
  assert.equal((await plan(mall, 'floor=B2&entrance=east')).route.steps.length, 3);
  assert.equal((await plan(mall, 'preference=lift')).route.walk, 3);
  assert.equal((await plan(metro, 'entrance=east')).route.side, 'left');
  const target = 'target=' + original.route.id;
  for (const level of original.levels) {
    for (const bay of level.spaces.filter((b) => b.status === 'free')) {
      const r = await call(metro + '/operator/manual/space', { spaceId: bay.id, status: 'occupied' }, token);
      assert.equal(r.status, 200);
    }
    const changed = await plan(metro, target);
    assert.ok(changed.rerouted);
    if (level.depth === 0) assert.equal(changed.route.level, 'B2');
    else assert.equal(changed.route, null);
  }
  assert.deepEqual((await plan(mall)).levels, before.levels);
  assert.equal((await (await call('/api/sites')).json())[1].free, 0);
});

test('3D navigation keeps special spaces separate and walking routes never switch cars', async (t) => {
  const server = createNetwork(':memory:').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const root = 'http://127.0.0.1:' + server.address().port;
  for (const file of ['', 'scene.js', 'three/three.module.js', 'three/three.core.js']) {
    const response = await fetch(root + '/parking3d/' + file);
    assert.equal(response.status, 200);
    await response.body.cancel();
  }
  for (const [site, lift, bay] of [
    ['mall', 'east', 'B2-A6'],
    ['metro', 'west', 'B2-A1'],
  ]) {
    const base = root + '/sites/' + site + '/api/';
    const plan = async (query) => (await fetch(base + 'levels/guidance?' + query)).json();
    const token = (
      await (
        await fetch(base + 'auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(DEMO_OPERATOR),
        })
      ).json()
    ).token;
    const set = async (status) => {
      const r = await fetch(base + 'operator/manual/space', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ spaceId: bay, status }),
      });
      assert.ok(r.ok);
    };
    assert.equal((await plan('kind=ev')).route.id, 'B2-B3');
    assert.equal((await plan('kind=accessible')).route.id, bay);
    assert.notEqual((await plan('target=' + bay)).route?.id, bay);
    assert.equal((await plan('mode=walk&target=' + bay)).route, null);
    await set('occupied');
    assert.equal((await plan('kind=accessible')).route, null);
    const walk = await plan('mode=walk&target=' + bay);
    assert.equal(walk.route.from, lift);
    assert.equal(walk.route.mode, 'walk');
    assert.equal(walk.route.distance, 3);
    assert.equal(walk.route.id, bay);
    assert.equal(JSON.stringify(walk).includes('plate'), false);
    await set('free');
    assert.equal((await plan('mode=walk&target=' + bay)).route, null);
  }
});
