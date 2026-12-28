import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { cityRouter } from '../src/routes/city.js';
import { createCityGeo, places, walks } from '../src/services/cityGeo.js';
import { validPlan, candidates, rank, tariffFor, recommend } from '../src/services/recommendations.js';

const at = Date.parse('2026-12-26T09:00Z');
const plan = { lat: 41.03783, lng: 28.98502, hours: 2, horizon: 30, mode: 'balanced' };
const park = {
  id: 12,
  lat: 41.038,
  lng: 28.986,
  open: true,
  capacity: 100,
  free: 41,
  hours: '24 Saat',
  forecast: { 30: { free: 5, basis: 'city' } },
};
const data = {
  stale: false,
  fetchedAt: new Date(at).toISOString(),
  forecast: { issuedAt: new Date(at).toISOString() },
  parks: [park],
};
const tariff = [
  '0-1 Saat : 220,00',
  '1-2 Saat : 300,50',
  '2-4 Saat : 400,00',
  '4-8 Saat : 500,00',
  'Tam Gün : 1.060,00 TL',
];

test('tariff intervals are totals with inclusive upper bounds, and ambiguous tariffs stay unknown', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 8, 12].map((h) => tariffFor(tariff, h)),
    [220, 300.5, 400, 400, 500, 1060],
  );
  assert.equal(tariffFor(['0-1 Saat : 0,00'], 1), 0);
  assert.equal(tariffFor(['0-2 Saat : 12', '1-3 Saat : 50'], 2), null);
  assert.equal(tariffFor(['0-2 Saat : 12', '3-4 Saat : 50'], 3), null);
  assert.equal(tariffFor(['Abonman : 500,00'], 2), null);
  assert.equal(tariffFor(['0-2 Saat : 20'], 4), null);
  assert.equal(tariffFor([], 1), null);
});

test('only available facilities open through departure qualify, using exactly the selected horizon', () => {
  const parks = [
    park,
    { ...park, id: 2, open: false },
    { ...park, id: 3, hours: '09:00-14:15' },
    { ...park, id: 4, hours: '' },
    { ...park, id: 5, forecast: {} },
    { ...park, id: 6, forecast: { 30: { free: 0 } } },
    { ...park, id: 7, lng: 29.09 },
    { ...park, id: 8, capacity: 2 },
  ];
  const options = candidates({ ...data, parks }, plan, at);
  assert.deepEqual(
    options.map((p) => [p.id, p.free]),
    [[12, 5]],
  );
  assert.equal(candidates(data, { ...plan, horizon: 0 }, at)[0].free, 41);
  assert.deepEqual(candidates({ ...data, stale: true }, plan, at), []);
  assert.deepEqual(candidates({ ...data, forecast: null }, plan, at), []);
  assert.deepEqual(candidates(data, { ...plan, horizon: 15 }, at), []);
});

test('preferences produce distinct rankings without equating missing prices to free parking', () => {
  const options = [
    { id: 1, minutes: 2, free: 1, price: 500, capacity: 100 },
    { id: 2, minutes: 25, free: 6, price: 10, capacity: 100 },
    { id: 3, minutes: 23, free: 80, price: null, capacity: 100 },
    { id: 4, minutes: 6, free: 30, price: 40, capacity: 100 },
  ];
  for (const [mode, id] of Object.entries({ balanced: 4, space: 3, walk: 1, price: 2 })) {
    const list = rank(options, mode);
    assert.equal(list[0].id, id);
    assert.equal(list.length, 3);
  }
  assert.ok(!rank(options, 'price').some((p) => p.id === 3));
  assert.deepEqual(rank([], 'price'), []);
  assert.equal(
    rank(
      options.map((p) => ({ ...p, price: null })),
      'price',
    ).length,
    3,
  );
});

test('geocoder limits results to Istanbul and deduplicates coordinates', () => {
  const feature = {
    properties: { countrycode: 'TR', state: 'İstanbul', name: 'Taksim', city: 'Beyoğlu' },
    geometry: { type: 'Point', coordinates: [plan.lng, plan.lat] },
  };
  const rows = places({
    features: [
      feature,
      feature,
      { ...feature, properties: { ...feature.properties, state: 'Kocaeli' } },
      { ...feature, geometry: { type: 'Point', coordinates: [32, 39] } },
    ],
  });
  assert.deepEqual(rows, [{ label: 'Taksim, Beyoğlu', lat: plan.lat, lng: plan.lng }]);
});

test('walking matrix rejects unavailable, implausibly snapped or over-30-minute routes, and caches requests', async () => {
  const matrix = {
    code: 'Ok',
    distances: [[100], [null], [100], [1500]],
    durations: [[85], [null], [60], [1801]],
    destinations: [{ distance: 2 }],
    sources: [{ distance: 1 }, { distance: 0 }, { distance: 121 }, { distance: 0 }],
  };
  const parks = [park, park, park, park];
  assert.deepEqual(walks(matrix, parks), [{ ...park, meters: 100, minutes: 2 }]);
  let calls = 0;
  const geo = createCityGeo(async () => {
    calls++;
    return { ok: true, json: async () => matrix };
  });
  await Promise.all([geo.route(plan, parks), geo.route(plan, parks)]);
  assert.equal(calls, 1);
  assert.throws(() => walks({}, parks));
});

test('old data, missing forecasts and missing routes do not generate recommendations', async () => {
  const source = {
    detail: async () => {
      throw Error('No tariff');
    },
  };
  const geo = { route: async () => [] };
  assert.equal((await recommend(data, plan, source, geo, at + 180000)).reason, 'stale');
  assert.equal((await recommend({ ...data, forecast: null }, plan, source, geo, at)).reason, 'forecast');
  assert.equal((await recommend(data, plan, source, geo, at)).reason, 'walk');
  geo.route = async (_, list) => list.map((p) => ({ ...p, minutes: 5, meters: 350 }));
  for (const detail of [source.detail, async () => ({ tariff, stale: true })]) {
    const result = await recommend(data, plan, { detail }, geo, at);
    assert.equal(result.items[0].price, null);
    assert.equal(result.priced, 0);
  }
});

test('city API validates input before provider calls and returns at most three ranked options', async (t) => {
  let searches = 0;
  const source = {
    list: async () => ({
      ...data,
      fetchedAt: new Date().toISOString(),
      parks: Array.from({ length: 20 }, (_, id) => ({ ...park, id: id + 1 })),
    }),
    detail: async () => ({ tariff }),
  };
  const geo = {
    search: async (q) => {
      searches++;
      return [{ label: q, lat: 41, lng: 29 }];
    },
    route: async (_, list) => {
      assert.equal(list.length, 16);
      return list.map((p) => ({ ...p, minutes: p.id, meters: p.id * 60 }));
    },
  };
  const app = express();
  app.use(cityRouter(source, null, geo));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const post = (endpoint, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/city/' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await post('places', { q: '  ' })).status, 400);
  assert.equal(searches, 0);
  assert.equal((await post('places', { q: 'Taksim' })).status, 200);
  for (const invalid of [{ lat: null }, { lng: 33 }, { horizon: 5 }, { hours: 0 }, { mode: 'unknown' }]) {
    assert.equal(validPlan({ ...plan, ...invalid }), false);
    assert.equal((await post('recommendations', { ...plan, ...invalid })).status, 400);
  }
  const response = await post('recommendations', plan);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const result = await response.json();
  assert.equal(result.compared, 8);
  assert.deepEqual(
    result.items.map((p) => p.id),
    [1, 2, 3],
  );
  assert.equal(result.items[0].price, 300.5);
  geo.route = async () => {
    throw Error('offline');
  };
  assert.equal((await post('recommendations', plan)).status, 503);
});
