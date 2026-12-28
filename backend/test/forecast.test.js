import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openThrough, groupExamples, predict } from '../src/services/forecast.js';
import { createForecastStore } from '../src/services/forecastStore.js';

const epoch = Date.parse('2026-01-01T09:00Z');
const minute = 60000;
const park = { id: 1, type: 'AÇIK OTOPARK', capacity: 80, hours: '24 Saat', open: true, free: 50 };
function setup(t, file = ':memory:') {
  let clock = epoch;
  let store = createForecastStore(file, () => clock);
  t.after(() => store.close());
  function frame(offset, free, extra = {}) {
    clock = epoch + offset * minute;
    return {
      fetchedAt: new Date(clock).toISOString(),
      stale: false,
      parks: Array.from({ length: 10 }, (_, i) => ({ ...park, id: i + 1, free, ...extra })),
    };
  }
  return {
    frame,
    capture: (...args) => store.capture(...args),
    read: (data) => store.attach(data),
    reopen() {
      store.close();
      store = createForecastStore(file, () => clock);
    },
  };
}

test('forecast learns from completed changes only and scores the issued estimate out of sample', (t) => {
  const { frame, read, capture } = setup(t);
  const initial = frame(0, 50);
  assert.ok(capture(initial));
  assert.equal(read(initial).parks[0].forecast[15].reason, 'learning');
  assert.equal(capture(frame(1, 70)), false);
  const current = frame(15, 44);
  capture(current);
  const forecast = read(current).parks[0].forecast;
  assert.equal(forecast[15].basis, 'city');
  assert.equal(forecast[15].free, 38);
  assert.equal(forecast[15].chance, null);
  assert.equal(forecast[30].basis, 'projection');
  assert.equal(forecast[30].free, 32);
  assert.deepEqual(read(current).forecast.metrics, {});
  const later = frame(30, 39);
  capture(later);
  assert.deepEqual(read(later).forecast.metrics[15], { n: 10, mae: 1, baseline: 5 });
  assert.equal(read(later).parks[0].forecast[30].basis, 'city');
  const hour = frame(60, 29);
  capture(hour);
  assert.equal(read(hour).parks[0].forecast[60].basis, 'city');
  assert.equal(read(hour).forecast.metrics[30].n, 10);
  const expired = frame(60 + 8, 29);
  assert.equal(read(expired).forecast, null);
});

test('stale, inconsistent, missing and closed readings never create forecasts or scores', (t) => {
  const { frame, capture, read } = setup(t);
  for (const amend of [{ free: null }, { free: 99 }, { open: false }, { open: null }, { capacity: null }]) {
    assert.equal(capture(frame(0, 50, amend)), false);
  }
  assert.equal(capture({ ...frame(0, 50), stale: true }), false);
  capture(frame(0, 50));
  const data = frame(15, 45);
  capture(data);
  assert.equal(read({ ...data, stale: true }).forecast, null);
  assert.equal(read(frame(15, 45, { capacity: 90 })).parks[0].forecast, undefined);
  const changed = frame(30, 36, { capacity: 90 });
  capture(changed);
  assert.deepEqual(read(changed).forecast.metrics, {});
  // Other facilities still provide valid transitions, even though this site's old score is invalid.
  assert.equal(read(changed).parks[0].forecast[15].basis, 'city');
});

test('a 17 minute gap cannot act as a 15 minute observation', (t) => {
  const { frame, capture, read } = setup(t);
  capture(frame(30, 36, { capacity: 90 }));
  const late = frame(47, 29, { capacity: 90 });
  capture(late);
  assert.equal(read(late).parks[0].forecast[15].reason, 'learning');
});

test('forecast and observation history survive restart without double counting', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'parkflow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { frame, capture, read, reopen } = setup(t, join(dir, 'test.db'));
  capture(frame(0, 41), { historyOnly: true });
  const data = frame(15, 40);
  capture(data);
  const saved = read(data);
  reopen();
  assert.equal(capture(data), false);
  assert.deepEqual(read(data), saved);
  const later = frame(30, 33);
  capture(later);
  assert.equal(read(later).forecast.metrics[15].n, 10);
});

test('Istanbul hours handle overnight operation, closure at arrival and ambiguous schedules', (t) => {
  const at = Date.parse('2026-01-01T20:45Z');
  assert.equal(openThrough('18:00-01:00', at, 60), true);
  assert.equal(openThrough('08:00-24:00', at, 15), false);
  assert.equal(openThrough('18:00-01:00', at + 30 * minute, 30), true);
  assert.equal(openThrough('invalid', at, 15), null);
  const { frame, capture, read } = setup(t);
  capture(frame(0, 41));
  const data = frame(15, 40, { hours: '08:00-12:45' });
  capture(data);
  const result = read(data).parks[0].forecast;
  assert.equal(result[15].free, 39);
  assert.equal(result[30].reason, 'closed');
  assert.equal(result[60].reason, 'closed');
});

test('personal model uses historical neighbours, excludes future data and bounds capacity', () => {
  const history = Array.from({ length: 24 }, (_, i) => {
    const at = epoch - (i + 1) * 1440 * minute;
    return { at, end: at + 15 * minute, id: 1, cap: 80, type: park.type, free: 15, after: 0 };
  });
  const future = { ...history[0], at: epoch - minute, end: epoch + 14 * minute, after: 70 };
  const groups = groupExamples([...history, future], epoch);
  assert.equal(groups.local.get(1).length, 24);
  const estimate = predict({ ...park, free: 3 }, epoch, groups, 15);
  assert.equal(estimate.basis, 'site');
  assert.equal(estimate.chance, 0);
  assert.equal(estimate.free, 0);
  const growing = groupExamples(
    history.map((e) => ({ ...e, after: 79 })),
    epoch,
  );
  assert.equal(predict(park, epoch, growing, 15).free, 80);
  assert.equal(predict({ ...park, id: 2 }, epoch, groups, 15), null);
});

test('background collection shares the city feed and preserves the live count', async (t) => {
  const { startForecasts } = await import('../src/services/forecastCollector.js');
  const dir = mkdtempSync(join(tmpdir(), 'parkflow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'forecast.db');
  const now = Date.now();
  const parks = Array.from({ length: 12 }, (_, i) => ({ ...park, id: i + 1 }));
  const previous = createForecastStore(file);
  previous.capture({ parks, fetchedAt: new Date(now - 15 * minute).toISOString() }, { historyOnly: true });
  previous.close();
  const data = { parks: parks.map((p) => ({ ...p, free: 46 })), fetchedAt: new Date(now).toISOString() };
  const collector = startForecasts({ list: async () => data }, file);
  t.after(() => collector.close());
  const result = await collector.attach(data);
  assert.equal(result.parks[0].free, 46);
  assert.equal(result.parks[0].forecast[15].free, 42);
  assert.equal(data.parks[0].forecast, undefined);
});
