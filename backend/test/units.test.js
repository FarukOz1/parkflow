// Unit tests for the functions named in the report's testing plan (§5.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateFee, feeDetails, ISPARK_BANDS, validBands } from '../src/services/fee.js';
import { normalizePlate } from '../src/services/plate.js';
import { pickSession } from '../src/services/matcher.js';
import { issueToken, readToken } from '../src/services/auth.js';

const tariff = { first_hour_fee: 60, hourly_fee: 40 };
const MIN = 60_000;

test('fee: first hour, then each started hour', () => {
  assert.equal(estimateFee(0, 10 * MIN, tariff), 60);
  assert.equal(estimateFee(0, 60 * MIN, tariff), 60);
  assert.equal(estimateFee(0, 61 * MIN, tariff), 100);
  assert.equal(estimateFee(0, 180 * MIN, tariff), 140);
  assert.equal(estimateFee(0, 0, tariff), 60);
});

test('fee: İSPARK bands (up to 2 h 70, 2-4 h 90, 4-8 h 110, 8-12 h 140, full day 200)', () => {
  const t = { bands: ISPARK_BANDS, currency: 'TRY' };
  const H = 60 * MIN;
  assert.equal(estimateFee(0, 0, t), 70);
  assert.equal(estimateFee(0, 119 * MIN, t), 70);
  assert.equal(estimateFee(0, 2 * H, t), 90);
  assert.equal(estimateFee(0, 3.5 * H, t), 90);
  assert.equal(estimateFee(0, 4 * H, t), 110);
  assert.equal(estimateFee(0, 9 * H, t), 140);
  assert.equal(estimateFee(0, 12 * H, t), 200);
  assert.equal(estimateFee(0, 23.9 * H, t), 200);
  assert.equal(estimateFee(0, 24 * H, t), 270);      // one full day + a new day's first band
  assert.equal(estimateFee(0, 30 * H, t), 310);      // 200 + 6 h (110)
  assert.equal(estimateFee(0, 48 * H, t), 470);
  const d = feeDetails(0, 90 * MIN, t);
  assert.deepEqual([d.fee, d.band, d.nextFee, d.nextAt], [70, 'up to 2 h', 90, 2 * H]);
  const late = feeDetails(0, 13 * H, t);
  assert.deepEqual([late.fee, late.band, late.nextFee, late.nextAt], [200, 'Full day', 270, 24 * H]);
  assert.ok(validBands(ISPARK_BANDS));
  assert.ok(!validBands([{ upToMinutes: 120, fee: 70 }]));                                   // must end at a full day
  assert.ok(!validBands([{ upToMinutes: 240, fee: 90 }, { upToMinutes: 120, fee: 70 }, { upToMinutes: 1440, fee: 200 }]));
});

test('plate: normalises valid Turkish plates', () => {
  assert.equal(normalizePlate('34abc123'), '34 ABC 123');
  assert.equal(normalizePlate(' 06-A-1234 '), '06 A 1234');
  assert.equal(normalizePlate('O6 AB 12'), '06 AB 12');   // O -> 0 in province code
  assert.equal(normalizePlate('3S ABC 12'), '35 ABC 12'); // S -> 5
});

test('plate: rejects invalid plates', () => {
  assert.equal(normalizePlate('99 ABC 123'), null);  // no province 99
  assert.equal(normalizePlate('00 ABC 123'), null);
  assert.equal(normalizePlate('34 ABCD 12'), null);
  assert.equal(normalizePlate(''), null);
  assert.equal(normalizePlate(undefined), null);
});

test('matcher: picks the session whose drive time fits best', () => {
  const now = 1_000_000;
  const candidates = [
    { id: 1, entry_time: now - 5 * MIN },   // entered 5 min ago
    { id: 2, entry_time: now - 70_000 },     // entered 70 s ago -> fits 70 s drive
  ];
  const r = pickSession(candidates, now, 70_000);
  assert.equal(r.session.id, 2);
  assert.equal(r.confirmed, true);
});

test('matcher: near-simultaneous entries are UNCONFIRMED', () => {
  const now = 1_000_000;
  const r = pickSession([{ id: 1, entry_time: now - 65_000 }, { id: 2, entry_time: now - 75_000 }], now, 70_000);
  assert.equal(r.confirmed, false);
});

test('matcher: ignores sessions that entered after the event and handles none', () => {
  assert.equal(pickSession([{ id: 1, entry_time: 2000 }], 1000, 0), null);
  assert.equal(pickSession([], 1000, 0), null);
});

test('auth: token round-trip, tamper and expiry', () => {
  const t = issueToken(7, 0);
  assert.equal(readToken(t, 1000), 7);
  assert.equal(readToken(t + 'x', 1000), null);
  assert.equal(readToken('garbage', 1000), null);
  assert.equal(readToken(t, 8 * 24 * 3_600_000), null);
});
