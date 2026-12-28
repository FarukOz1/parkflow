import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { forecastsFor, groupExamples, horizons } from './forecast.js';

const minute = 60000,
  tick = 5 * minute,
  day = 288,
  tolerance = 90000;
const defaultPath =
  process.env.FORECAST_DB ||
  (process.env.DB_FILE === ':memory:'
    ? ':memory:'
    : fileURLToPath(new URL('../../forecast.db', import.meta.url)));
function valid(p) {
  return (
    p.open === true &&
    Number.isSafeInteger(p.capacity) &&
    p.capacity > 0 &&
    Number.isSafeInteger(p.free) &&
    p.free >= 0 &&
    p.free <= p.capacity &&
    !!p.type
  );
}

// Bound the training set to recent outcomes and the same time of day ±90 minutes.
function trainingSlots(slot) {
  const slots = Array.from({ length: 24 }, (_, i) => slot - i - 1);
  for (let d = 1; d <= 28; d++) {
    for (let i = -18; i <= 18; i += 3) slots.push(slot - d * day + i);
  }
  return slots;
}

export function createForecastStore(file = defaultPath, now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec(`
 CREATE TABLE IF NOT EXISTS samples (
 slot INTEGER, id INTEGER, at INTEGER, type TEXT, cap INTEGER, free INTEGER, trend REAL,
 PRIMARY KEY(slot,id)) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS predictions (
 slot INTEGER, id INTEGER, horizon INTEGER, at INTEGER, cap INTEGER,
 base INTEGER, expected INTEGER, basis TEXT, actual INTEGER,
 PRIMARY KEY(slot,id,horizon)) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS latest (key INTEGER PRIMARY KEY, data TEXT);
 `);
  const add = db.prepare('INSERT INTO samples VALUES (?,?,?,?,?,?,?)');
  const issue = db.prepare('INSERT INTO predictions VALUES (?,?,?,?,?,?,?,?,NULL)');
  const evaluate = db.prepare(`UPDATE predictions AS p SET actual=s.free FROM samples AS s
 WHERE s.slot=? AND p.slot=? AND p.horizon=? AND p.id=s.id AND p.cap=s.cap
 AND abs(s.at-p.at-p.horizon*60000)<=?`);
  const errors = db.prepare(`SELECT horizon,count(*) AS n,round(avg(abs(expected-actual)),2) AS mae,
 round(avg(abs(base-actual)),2) AS baseline FROM predictions WHERE actual IS NOT NULL GROUP BY horizon`);
  const slots = trainingSlots(0);
  const pairs = db.prepare(`SELECT a.id,a.type,a.at,a.cap,a.free,a.trend,b.at AS "end",b.free AS after
 FROM samples a JOIN samples b ON b.slot=a.slot+? AND b.id=a.id AND b.cap=a.cap AND b.type=a.type
 WHERE abs(b.at-a.at-?)<=? AND a.slot IN (${slots.map(() => '?').join(',')})`);
  let latest = JSON.parse(db.prepare('SELECT data FROM latest WHERE key=1').get()?.data ?? 'null');
  let last = db.prepare('SELECT max(slot) AS slot FROM samples').get().slot;

  function capture(data, { historyOnly = false } = {}) {
    const at = Date.parse(data.fetchedAt);
    const slot = Math.round(at / tick);
    if (
      data.stale ||
      !Number.isFinite(at) ||
      at > now() ||
      (!historyOnly && now() - at > minute * 2) ||
      (last != null && slot <= last)
    )
      return false;
    const parks = data.parks.filter(valid);
    if (!parks.length) return false;
    const previous = new Map(
      db
        .prepare('SELECT * FROM samples WHERE slot=?')
        .all(slot - 3)
        .map((p) => [p.id, p]),
    );
    db.exec('BEGIN IMMEDIATE');
    try {
      const inputs = parks.map((p) => {
        const prev = previous.get(p.id);
        const trend =
          prev?.cap === p.capacity &&
          prev.type === p.type &&
          Math.abs(at - prev.at - 15 * minute) <= tolerance
            ? (p.free - prev.free) / p.capacity
            : null;
        add.run(slot, p.id, at, p.type, p.capacity, p.free, trend);
        return { ...p, trend };
      });
      db.prepare('DELETE FROM samples WHERE slot<?').run(slot - 29 * day);
      db.prepare('DELETE FROM predictions WHERE slot<?').run(slot - 7 * day);
      const sets = {},
        estimates = {};
      if (!historyOnly) {
        const starts = trainingSlots(slot);
        for (const h of horizons) {
          evaluate.run(slot, slot - h / 5, h, tolerance);
          sets[h] = groupExamples(pairs.all(h / 5, h * minute, tolerance, ...starts), at);
        }
        for (const p of inputs) {
          const values = forecastsFor(p, at, sets);
          estimates[p.id] = { capacity: p.capacity, hours: p.hours, type: p.type, values };
          for (const h of horizons) {
            const f = values[h];
            if (f.free != null) issue.run(slot, p.id, h, at, p.capacity, p.free, f.free, f.basis);
          }
        }
      }
      const metrics = {};
      for (const { horizon, ...metric } of errors.all()) metrics[horizon] = metric;
      const since = db.prepare('SELECT at FROM samples ORDER BY slot LIMIT 1').get().at;
      const snapshot = {
        meta: { issuedAt: data.fetchedAt, since: new Date(since).toISOString(), metrics },
        estimates,
      };
      db.prepare('INSERT OR REPLACE INTO latest VALUES (1,?)').run(JSON.stringify(snapshot));
      db.exec('COMMIT');
      latest = snapshot;
      last = slot;
      return true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return {
    capture,
    attach: (data) => attachForecast(data, latest, now),
    snapshot: () => latest,
    close: () => db.close(),
  };
}

export function attachForecast(data, latest, now = Date.now) {
  const at = Date.parse(latest?.meta.issuedAt);
  if (
    data.stale ||
    !Number.isFinite(at) ||
    now() < at ||
    now() - at > 7 * minute ||
    at > Date.parse(data.fetchedAt)
  )
    return { ...data, forecast: null };
  return {
    ...data,
    forecast: latest.meta,
    parks: data.parks.map((p) => {
      const item = latest.estimates[p.id];
      if (!valid(p) || item?.capacity !== p.capacity || item.hours !== p.hours || item.type !== p.type)
        return p;
      return { ...p, forecast: item.values };
    }),
  };
}
