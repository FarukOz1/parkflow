import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { normalizeParks, createIspark } from '../src/services/ispark.js';
import { cityRouter } from '../src/routes/city.js';

const park = {
  parkID: 12,
  parkName: 'Test Otoparkı',
  lat: '41.04',
  lng: '28.99',
  capacity: 40,
  emptyCapacity: 6,
  district: 'ŞİŞLİ',
  isOpen: 1,
  parkType: 'AÇIK OTOPARK',
};
const result = (rows) => ({ ok: true, json: async () => rows });

test('İSPARK inventory excludes invalid coordinates and preserves unknown, closed and full states', () => {
  const data = normalizeParks([
    null,
    park,
    { ...park, parkID: 13, lat: '' },
    { ...park, parkID: 14, lng: '2' },
    { ...park, parkID: 15, emptyCapacity: 0 },
    { ...park, parkID: 16, isOpen: 0 },
    { ...park, parkID: 17, emptyCapacity: 55, isOpen: null },
    { ...park, parkID: 18, emptyCapacity: '' },
    park,
  ]);
  assert.deepEqual(
    data.map((p) => [p.id, p.free, p.open]),
    [
      [12, 6, true],
      [15, 0, true],
      [16, 6, false],
      [17, null, null],
      [18, null, true],
    ],
  );
  assert.equal(data[0].lat, 41.04);
  assert.throws(() => normalizeParks([]));
});

test('shared feed caches for one minute, marks stale data and stops serving it after 15 minutes', async () => {
  let time = 0,
    requests = 0;
  const source = createIspark(
    async () => {
      requests++;
      return result(requests === 1 ? [park] : []);
    },
    () => time,
  );
  const [a, b] = await Promise.all([source.list(), source.list()]);
  assert.deepEqual(a, b);
  assert.equal((await source.list()).stale, false);
  assert.equal(requests, 1);
  time = 60001;
  const old = await source.list();
  assert.equal(old.stale, true);
  assert.equal(old.fetchedAt, a.fetchedAt);
  await source.list();
  assert.equal(requests, 2);
  time = 901000;
  await assert.rejects(source.list());
});

test('public routes only request details for known facilities and reject mismatched responses', async (t) => {
  const urls = [];
  const source = createIspark(async (url) => {
    urls.push(url);
    if (url.endsWith('/Park')) return result([park, { ...park, parkID: 15 }]);
    return result([
      {
        parkID: 12,
        address: 'Şişli',
        tariff: '0-1 Saat : 110,00;Tam Gün : 370,00;',
        updateDate: '26.12.2026 12:30:00',
      },
    ]);
  });
  const app = express();
  app.use(cityRouter(source));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path) => fetch(base + '/api/city/parks' + path);
  assert.equal((await fetch(base + '/city/')).status, 200);
  assert.equal((await get('')).status, 200);
  for (const path of ['/1e2', '/999', '/-1']) assert.equal((await get(path)).status, 404);
  assert.equal(urls.length, 1);
  const data = await (await get('/12')).json();
  assert.deepEqual(data.tariff, ['0-1 Saat : 110,00', 'Tam Gün : 370,00']);
  assert.equal(data.address, 'Şişli');
  await get('/12');
  assert.equal(urls.length, 2);
  assert.equal((await get('/15')).status, 503);
});
