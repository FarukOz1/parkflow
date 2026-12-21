// Vehicle-to-space matching accuracy (objective O3, target >= 85%; Table 5.3.1
// "replay simulated entry and parking events, scripted scenarios with
// simultaneous entries").
//
//   npm run eval:matching                # three traffic levels
//   npm run eval:matching -- --cars 300 --gap 8 --noise 20 --seed 3
//
// Each car: entry at the gate -> drives to a random level (expected drive time
// from the level config + normal noise + time spent looking for a space) ->
// parks in a random free space -> leaves after 10-90 minutes. Events are sent
// to the real API in time order and the matched plate is compared with the truth.
//
//   npm run eval:matching -- --cameras space   # space cameras read the plate in the space
//
// With --cameras space every parking event also carries the plate the space
// camera read. Both cameras misread a plate with probability --ocr-error (default
// 0.05 = the measured synthetic rate of vision/eval_space_camera.py): one
// character is swapped for a look-alike (0/6, 3/5, U/V, ...). A link is correct
// when the visit opened for THIS car at the gate ends up in its space.
import { parseArgs } from 'node:util';
import { startServer, rng } from './harness.js';

const MIN = 60_000;

function scenario({ cars, gap, noise, search, seed, levels }) {
  const r = rng(seed);
  const events = [];
  const occupiedUntil = {};              // spaceId -> time it becomes free
  let t = Date.parse('2026-12-01T09:00:00Z');
  for (let i = 0; i < cars; i++) {
    t += Math.max(1000, Math.round(-Math.log(1 - r.next()) * gap * 1000)); // Poisson arrivals
    const level = r.pick(levels);
    const parkAt = t + Math.max(10_000, Math.round(r.normal(level.drive * 1000, noise * 1000) + r.next() * search * 1000));
    const free = level.spaces.filter((s) => (occupiedUntil[s] ?? 0) < parkAt);
    if (!free.length) continue;          // level full: this car is not counted
    const space = r.pick(free);
    const leaveAt = parkAt + r.int(10, 90) * MIN;
    occupiedUntil[space] = leaveAt;
    const plate = `${String(r.int(1, 81)).padStart(2, '0')} ${'ABCDEFGHJKLMNPRSTUVYZ'[i % 21]}${'KLMNPRS'[i % 7]} ${100 + i}`;
    events.push({ t, kind: 'entry', plate });
    events.push({ t: parkAt, kind: 'occupied', plate, space });
    events.push({ t: leaveAt, kind: 'free', plate, space });
  }
  return events.sort((a, b) => a.t - b.t || (a.kind === 'free' ? -1 : 1));
}

const LOOKALIKE = { 0: '6', 6: '0', 3: '5', 5: '3', 1: '4', 4: '1', 8: '6', U: 'V', V: 'U', O: 'D', D: 'O', C: 'O', I: 'J', S: 'B', B: 'S', M: 'N', N: 'M' };
function ocr(plate, r, rate) {
  if (r.next() >= rate) return plate;
  const chars = [...plate];
  const pos = chars.map((c, i) => (LOOKALIKE[c] ? i : -1)).filter((i) => i >= 0);
  if (!pos.length) return plate;
  const i = r.pick(pos);
  chars[i] = LOOKALIKE[chars[i]];
  return chars.join('');
}

async function run(opts) {
  const api = await startServer();
  try {
    const levelRows = await api.get('/levels');
    const levels = levelRows.map((l) => ({
      id: l.id,
      drive: api.db.levels.get(l.id).expected_drive_seconds,
      spaces: api.db.spaces.byLevel(l.id).map((s) => s.id),
    }));
    const events = scenario({ ...opts, levels });
    const counts = { parkings: 0, correctAuto: 0, askedRight: 0, askedWrong: 0, wrongAuto: 0, unmatched: 0 };
    const r = rng(opts.seed + 1000);
    const visitOf = {};                  // true plate -> session id opened at the gate
    for (const e of events) {
      if (e.kind === 'entry') {
        const res = await api.post('/events/entry', { plate: ocr(e.plate, r, opts.cameras === 'space' ? opts.ocrError : 0), detectedAt: e.t });
        visitOf[e.plate] = res.session?.id ?? null;
      } else if (e.kind === 'occupied' && opts.cameras === 'space') {
        counts.parkings++;
        const read = ocr(e.plate, r, opts.ocrError);
        const res = await api.post('/events/occupancy', { spaceId: e.space, status: 'occupied', plate: read, detectedAt: e.t });
        if (res.error) counts.unmatched++;
        else counts[res.sessionId === visitOf[e.plate] ? 'correctAuto' : 'wrongAuto']++;
      }
      else if (e.kind === 'free') await api.post('/events/occupancy', { spaceId: e.space, status: 'free', detectedAt: e.t });
      else {
        counts.parkings++;
        const res = await api.post('/events/occupancy', { spaceId: e.space, status: 'occupied', detectedAt: e.t });
        const m = res.matched;
        if (!m) counts.unmatched++;
        else if (m.state === 'PARKED') counts[m.plate === e.plate ? 'correctAuto' : 'wrongAuto']++;
        else counts[m.plate === e.plate ? 'askedRight' : 'askedWrong']++;
      }
    }
    const n = Math.max(1, counts.parkings);
    return {
      ...opts, ...counts,
      // "linked to the correct space" = right without asking + right after the one-tap confirmation
      accuracy: +((counts.correctAuto + counts.askedRight) / n).toFixed(3),
      fullyAutomatic: +(counts.correctAuto / n).toFixed(3),
      silentErrors: +(counts.wrongAuto / n).toFixed(3),
      meetsO3: (counts.correctAuto + counts.askedRight) / n >= 0.85,
    };
  } finally {
    api.close();
  }
}

const { values } = parseArgs({
  options: {
    cars: { type: 'string', default: '200' }, gap: { type: 'string' }, noise: { type: 'string', default: '15' },
    cameras: { type: 'string', default: 'time' }, 'ocr-error': { type: 'string', default: '0.05' },
    search: { type: 'string', default: '30' }, seed: { type: 'string', default: '1' },
  },
});
const base = { cars: +values.cars, noise: +values.noise, search: +values.search, seed: +values.seed,
  cameras: values.cameras, ocrError: +values['ocr-error'] };
console.log(values.cameras === 'space'
  ? `Space cameras read the plate in the space (OCR error ${values['ocr-error']} at the gate and in the space)`
  : 'Top-down cameras only: time-based matching');
const gaps = values.gap ? [{ name: 'custom', gap: +values.gap }]
  : [{ name: 'quiet', gap: 90 }, { name: 'normal', gap: 30 }, { name: 'rush hour', gap: 8 }];

const rows = [];
for (const g of gaps) rows.push({ traffic: g.name, ...(await run({ ...base, gap: g.gap })) });
console.table(rows.map((r) => ({
  traffic: r.traffic, 'avg gap (s)': r.gap, parkings: r.parkings, accuracy: r.accuracy,
  'no tap needed': r.fullyAutomatic, 'asked driver': r.askedRight + r.askedWrong, 'silent errors': r.wrongAuto,
  'O3 ≥ 85%': r.meetsO3 ? 'yes' : 'NO',
})));
