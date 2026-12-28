// Online nearest-neighbour regression on real changes in free spaces.
// A training example can only enter the model once its outcome has arrived.
const minute = 60_000;
const day = 1440;
export const horizons = [15, 30, 60];

const localMinutes = (at) => (Math.floor(at / minute) + 180) % day;
const weekend = (at) => [0, 6].includes(new Date(at + 180 * minute).getUTCDay());
const localDay = (at) => Math.floor((at + 180 * minute) / (day * minute));
const clip = (n, cap) => Math.max(0, Math.min(n, cap));

export function openThrough(hours, at, minutes) {
  if (/^24\s*saat$/i.test(hours)) return true;
  const match = /^(\d{1,2}):(\d\d)\s*-\s*(\d{1,2}):(\d\d)$/.exec(hours);
  if (!match) return null;
  const [, h, m, endH, endM] = match.map(Number);
  if (h > 23 || endH > 24 || m > 59 || endM > 59 || (endH === 24 && endM)) return null;
  const start = h * 60 + m,
    end = endH * 60 + endM;
  if (start === end) return null;
  const elapsed = (localMinutes(at) - start + day) % day;
  return elapsed + minutes < (end > start ? end - start : day + end - start);
}

// Fit each horizon separately. Until a site has multiple days of outcomes,
// allow one vote per comparable facility, rather than many overlapping windows.
export function predict(park, at, examples, minutes) {
  const local =
    examples.local.get(park.id)?.filter((e) => e.cap === park.capacity && e.type === park.type) ?? [];
  const personal = local.length >= 12 && new Set(local.map((e) => localDay(e.at))).size >= 3;
  const pool = personal ? local : (examples.city.get(park.type) ?? []);
  const rated = [];
  const tod = localMinutes(at),
    isWeekend = weekend(at);
  for (const e of pool) {
    if (e.id === park.id && e.cap !== park.capacity) continue;
    const ratio = park.capacity / e.cap;
    if (!personal && (ratio > 5 || ratio < 0.2)) continue;
    const delta = Math.abs(tod - localMinutes(e.at));
    const distance =
      6 * Math.abs(park.free / park.capacity - e.free / e.cap) +
      0.38 * Math.abs(Math.log(ratio)) +
      0.65 * Math.abs(Math.log1p(park.free) - Math.log1p(e.free)) +
      Math.min(delta, day - delta) / 100 +
      (isWeekend !== weekend(e.at) ? 0.85 : 0) +
      (park.trend != null && e.trend != null ? 3 * Math.abs(park.trend - e.trend) : 0);
    rated.push({ e, distance });
  }
  rated.sort((a, b) => a.distance - b.distance);
  const used = new Set(),
    daily = new Set();
  let weight = 0,
    total = 0,
    available = 0;
  for (const { e, distance } of rated) {
    const key = personal ? e.at : e.id;
    if (used.has(key)) continue;
    used.add(key);
    daily.add(localDay(e.at));
    const w = 1 / (0.25 + distance) ** 2;
    const change = (e.after - e.free) * Math.sqrt(park.capacity / e.cap);
    total += w * clip(park.free + change, park.capacity);
    available += w * Number(e.after > 0);
    weight += w;
    if (used.size === 24) break;
  }
  if (used.size < 8) return null;
  return {
    free: Math.round(total / weight),
    basis: personal ? 'site' : 'city',
    samples: used.size,
    trainedMinutes: minutes,
    // Only a historical frequency, not a calibrated guarantee.
    chance: personal && daily.size >= 7 && used.size === 24 ? Math.round((100 * available) / weight) : null,
  };
}

export function groupExamples(rows, at) {
  const local = new Map(),
    city = new Map();
  function add(map, key, row) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  for (const row of rows) {
    if (row.at >= at || row.end > at) continue;
    add(local, row.id, row);
    if (at - row.end <= 60 * minute) add(city, row.type, row);
  }
  return { local, city };
}

export function forecastsFor(park, at, sets) {
  const out = {};
  let prior;
  for (const minutes of horizons) {
    const open = openThrough(park.hours, at, minutes);
    if (open !== true) {
      out[minutes] = { reason: open === false ? 'closed' : 'hours' };
      continue;
    }
    let estimate = predict(park, at, sets[minutes], minutes);
    if (estimate) prior = estimate;
    else if (prior) {
      // Early preview only. Never claim a measured probability from a shorter interval.
      const change = ((prior.free - park.free) * minutes) / prior.trainedMinutes;
      estimate = {
        ...prior,
        free: clip(Math.round(park.free + change), park.capacity),
        basis: 'projection',
        chance: null,
      };
    }
    out[minutes] = estimate ?? { reason: 'learning' };
  }
  return out;
}
