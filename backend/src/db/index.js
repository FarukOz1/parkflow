// Data access layer (report §4.3, WP5 Plan B).
// Every SQL statement lives here, so the rest of the backend never talks to the
// database directly. If the team later chooses Firebase instead of SQL, only this
// file has to be rewritten with the same function names.
import { DatabaseSync } from 'node:sqlite';
import { ISPARK_BANDS } from '../services/fee.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export function createDb(file = process.env.DB_FILE ?? join(here, '../../parkflow.db')) {
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA foreign_keys = ON;');
  sql.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
  const userCols = sql.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('role')) {
    throw new Error(`Database ${file} was created by an older version. Run "npm run seed" to recreate it.`);
  }
  // Small migrations: columns added after the first version (data is kept).
  const sessionCols = sql.prepare('PRAGMA table_info(parking_sessions)').all().map((c) => c.name);
  if (!sessionCols.includes('entry_source')) sql.exec("ALTER TABLE parking_sessions ADD COLUMN entry_source TEXT NOT NULL DEFAULT 'gate'");
  if (!sessionCols.includes('match_method')) sql.exec('ALTER TABLE parking_sessions ADD COLUMN match_method TEXT');
  const tariffCols = sql.prepare('PRAGMA table_info(tariffs)').all().map((c) => c.name);
  if (!tariffCols.includes('bands')) {   // older database: switch it to the İSPARK band tariff
    sql.exec('ALTER TABLE tariffs ADD COLUMN bands TEXT');
    sql.prepare('UPDATE tariffs SET bands = ?').run(JSON.stringify(ISPARK_BANDS));
  }
  const withBands = (t) => (t ? { ...t, bands: t.bands ? JSON.parse(t.bands) : null } : null);

  const one = (q, ...p) => sql.prepare(q).get(...p) ?? null;
  const all = (q, ...p) => sql.prepare(q).all(...p);
  const run = (q, ...p) => sql.prepare(q).run(...p);

  const db = {
    raw: sql,
    barrierMode: process.env.NODE_ENV !== 'production' && process.env.PARKFLOW_EXIT_MODE === 'barrier',

    transaction(fn) {
      sql.exec('BEGIN');
      try {
        const result = fn();
        sql.exec('COMMIT');
        return result;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },

    facilities: {
      first: () => one('SELECT * FROM facilities ORDER BY id LIMIT 1'),
    },

    tariffs: {
      forFacility: (facilityId) => withBands(one('SELECT * FROM tariffs WHERE facility_id = ? ORDER BY id LIMIT 1', facilityId)),
      // old style: first hour + every started hour (bands switched off)
      update: (facilityId, { firstHourFee, hourlyFee }) =>
        run('UPDATE tariffs SET first_hour_fee = ?, hourly_fee = ?, bands = NULL WHERE facility_id = ?', firstHourFee, hourlyFee, facilityId),
      setBands: (facilityId, bands) =>
        run('UPDATE tariffs SET bands = ? WHERE facility_id = ?', JSON.stringify(bands), facilityId),
    },

    levels: {
      listWithCounts: () => all(`
        SELECT l.id, l.name, l.sort_order, l.expected_drive_seconds,
               COUNT(s.id) AS total_spaces,
               SUM(CASE WHEN s.status = 'free' THEN 1 ELSE 0 END) AS free_spaces
        FROM levels l LEFT JOIN spaces s ON s.level_id = l.id
        GROUP BY l.id ORDER BY l.sort_order`),
      get: (id) => one('SELECT * FROM levels WHERE id = ?', id),
      upsert: ({ id, facilityId, name, sortOrder, expectedDriveSeconds }) => run(`
        INSERT INTO levels (id, facility_id, name, sort_order, expected_drive_seconds) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order,
          expected_drive_seconds = excluded.expected_drive_seconds`,
      id, facilityId, name, sortOrder, expectedDriveSeconds),
    },

    spaces: {
      get: (id) => one('SELECT * FROM spaces WHERE id = ?', id),
      byLevel: (levelId) => all('SELECT * FROM spaces WHERE level_id = ? ORDER BY zone, code', levelId),
      updateStatus: (id, status, at) =>
        run('UPDATE spaces SET status = ?, status_changed_at = ? WHERE id = ?', status, at, id),
      upsert: ({ id, levelId, code, zone, cameraId, polygon }) => run(`
        INSERT INTO spaces (id, level_id, code, zone, camera_id, polygon, status_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET code = excluded.code, zone = excluded.zone,
          camera_id = excluded.camera_id, polygon = excluded.polygon`,
      id, levelId, code, zone, cameraId ?? null, polygon ? JSON.stringify(polygon) : null, Date.now()),
      remove: (id) => run('DELETE FROM spaces WHERE id = ?', id),
      hasHistory: (id) => !!one(`SELECT 1 FROM parking_sessions WHERE space_id = ? UNION ALL
                                  SELECT 1 FROM occupancy_events WHERE space_id = ? LIMIT 1`, id, id),
    },

    events: {
      insert: ({ spaceId, status, confidence, detectedAt }) =>
        run('INSERT INTO occupancy_events (space_id, status, confidence, detected_at) VALUES (?, ?, ?, ?)',
          spaceId, status, confidence ?? null, detectedAt),
      recent: (limit = 50) => all(`
        SELECT e.*, s.code, s.level_id FROM occupancy_events e JOIN spaces s ON s.id = e.space_id
        ORDER BY e.detected_at DESC, e.id DESC LIMIT ?`, limit),
    },

    entryEvents: {
      insert: ({ sessionId, plate, confidence, detectedAt }) =>
        run('INSERT INTO entry_events (session_id, plate, confidence, detected_at) VALUES (?, ?, ?, ?)',
          sessionId, plate, confidence ?? null, detectedAt),
    },

    users: {
      byEmail: (email) => one('SELECT * FROM users WHERE email = ?', email),
      get: (id) => one('SELECT id, email, name, role, push_token FROM users WHERE id = ?', id),
      insert: (email, name, passwordHash, role = 'driver') =>
        run('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)', email, name, passwordHash, role),
      setPushToken: (id, token) => run('UPDATE users SET push_token = ? WHERE id = ?', token, id),
    },

    vehicles: {
      byPlate: (plate) => one('SELECT * FROM vehicles WHERE plate = ?', plate),
      forUser: (userId) => all('SELECT id, plate FROM vehicles WHERE user_id = ? ORDER BY id', userId),
      findOrCreate(plate) {
        const existing = this.byPlate(plate);
        if (existing) return existing;
        const { lastInsertRowid } = run('INSERT INTO vehicles (plate) VALUES (?)', plate);
        return one('SELECT * FROM vehicles WHERE id = ?', lastInsertRowid);
      },
      // Link a plate to a user. Returns false if the plate belongs to someone else.
      claim(plate, userId) {
        const v = this.findOrCreate(plate);
        if (v.user_id && v.user_id !== userId) return false;
        run('UPDATE vehicles SET user_id = ? WHERE id = ?', userId, v.id);
        return true;
      },
      release: (plate, userId) => run('UPDATE vehicles SET user_id = NULL WHERE plate = ? AND user_id = ?', plate, userId),
    },

    checkout: {
      get: id => one('SELECT * FROM checkout WHERE session_id = ?', id),
      byTicket: ticket => one(`SELECT c.*, v.plate FROM checkout c
        JOIN parking_sessions ps ON ps.id=c.session_id JOIN vehicles v ON v.id=ps.vehicle_id
        WHERE c.gate_ticket=?`, ticket),
      record(id, payment) {
        run(`INSERT INTO checkout(session_id, provider, reference, amount_minor, currency, status, attempted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(session_id) DO UPDATE SET provider=excluded.provider, reference=excluded.reference,
          amount_minor=excluded.amount_minor, currency=excluded.currency, status=excluded.status,
          attempted_at=excluded.attempted_at WHERE checkout.status='declined'`,
          id, payment.provider, payment.reference, payment.amountMinor, payment.currency,
          payment.status, payment.at);
      },
      authorize: (id, ticket, expires) => run(
        'UPDATE checkout SET gate_ticket=?, valid_until=? WHERE session_id=?', ticket, expires, id),
      passed: (id, now) => run('UPDATE checkout SET passed_at=? WHERE session_id=?', now, id),
    },

    sessions: {
      // Istanbul uses UTC+3 throughout the reporting window.
      managementStats(start, end, interval) {
        const entries = all(`
          SELECT CAST((entry_time - ?) / ? AS INTEGER) AS bucket, COUNT(*) AS n
          FROM parking_sessions WHERE entry_time BETWEEN ? AND ? GROUP BY bucket`,
          start, interval, start, end);
        const exits = all(`
          SELECT CAST((exit_time - ?) / ? AS INTEGER) AS bucket, COUNT(*) AS n,
                 COALESCE(SUM(estimated_fee), 0) AS fees,
                 COALESCE(SUM(exit_time - parked_time), 0) AS parkedMs, COUNT(parked_time) AS stays
          FROM parking_sessions WHERE exit_time BETWEEN ? AND ? GROUP BY bucket`,
          start, interval, start, end);
        return { entries, exits };
      },
      get: (id) => one('SELECT * FROM parking_sessions WHERE id = ?', id),
      openForVehicle: (vehicleId) =>
        one("SELECT * FROM parking_sessions WHERE vehicle_id = ? AND state != 'CLOSED'", vehicleId),
      create: ({ facilityId, vehicleId, entryTime, source = 'gate' }) => {
        const { lastInsertRowid } = run(
          "INSERT INTO parking_sessions (facility_id, vehicle_id, entry_time, state, entry_source) VALUES (?, ?, ?, 'ENTERED', ?)",
          facilityId, vehicleId, entryTime, source);
        return one('SELECT * FROM parking_sessions WHERE id = ?', lastInsertRowid);
      },
      // Sessions that entered but are not yet linked to a space, inside a time window.
      waitingForSpace: (from, to) => all(`
        SELECT ps.*, v.plate, v.user_id FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id
        WHERE ps.state = 'ENTERED' AND ps.entry_time BETWEEN ? AND ?
        ORDER BY ps.entry_time`, from, to),
      park: (id, spaceId, state, at, method = 'time') =>
        // parked_time is kept if already set: moving / correcting the space must not restart the fee clock
        run('UPDATE parking_sessions SET space_id = ?, state = ?, parked_time = COALESCE(parked_time, ?), match_method = ? WHERE id = ?',
          spaceId, state, at, method, id),
      confirm: (id, spaceId) =>
        run("UPDATE parking_sessions SET space_id = ?, state = 'PARKED', match_method = 'driver' WHERE id = ?", spaceId, id),
      // A space camera showed that another car is in this space: the earlier
      // (time-based) match was wrong, the session waits for its real space again.
      leaveBay: id => run('UPDATE parking_sessions SET space_id=NULL WHERE id=?', id),
      unpark: (id) =>
        run("UPDATE parking_sessions SET space_id = NULL, state = 'ENTERED', parked_time = NULL, match_method = NULL WHERE id = ?", id),
      setVehicle: (id, vehicleId) => run('UPDATE parking_sessions SET vehicle_id = ? WHERE id = ?', vehicleId, id),
      // All vehicles inside (any open state) with their plates, for the plate cross-check.
      openWithPlates: () => all(`
        SELECT ps.*, v.plate, v.user_id FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id
        WHERE ps.state != 'CLOSED'`),
      openBySpace: (spaceId) => one(`
        SELECT ps.*, v.user_id FROM parking_sessions ps LEFT JOIN vehicles v ON v.id = ps.vehicle_id
        WHERE ps.space_id = ? AND ps.state IN ('PARKED', 'UNCONFIRMED')`, spaceId),
      close: (id, at, fee) =>
        run("UPDATE parking_sessions SET state = 'CLOSED', exit_time = ?, estimated_fee = ? WHERE id = ?", at, fee, id),
      activeForUser: (userId, uploadedPlate = null) => one(`
        SELECT ps.*, v.plate, s.code AS space_code, s.zone, s.level_id, l.name AS level_name
        FROM parking_sessions ps
        JOIN vehicles v ON v.id = ps.vehicle_id
        LEFT JOIN spaces s ON s.id = ps.space_id
        LEFT JOIN levels l ON l.id = s.level_id
        WHERE ps.state != 'CLOSED'
          AND (v.user_id = ? OR (v.user_id IS NULL AND ps.entry_source = 'upload' AND v.plate = ?))
          AND (? IS NULL OR v.plate = ?)
        ORDER BY ps.entry_time DESC LIMIT 1`, userId, uploadedPlate, uploadedPlate, uploadedPlate),
      historyForUser: (userId, limit = 20) => all(`
        SELECT ps.*, v.plate, s.code AS space_code, s.level_id, l.name AS level_name
        FROM parking_sessions ps
        JOIN vehicles v ON v.id = ps.vehicle_id
        LEFT JOIN spaces s ON s.id = ps.space_id
        LEFT JOIN levels l ON l.id = s.level_id
        WHERE v.user_id = ? AND ps.state = 'CLOSED'
        ORDER BY ps.entry_time DESC LIMIT ?`, userId, limit),
      // Operator view. Plates are visible to authorised staff only (NFR4).
      list: ({ state, limit = 100 }) => all(`
        SELECT ps.id, ps.state, ps.entry_time, ps.parked_time, ps.exit_time, ps.estimated_fee, ps.space_id,
               ps.entry_source, ps.match_method, pay.status AS payment_status, pay.amount_minor, pay.passed_at, pay.valid_until,
               v.plate, s.code AS space_code, s.level_id
        FROM parking_sessions ps
        LEFT JOIN checkout pay ON pay.session_id = ps.id
        LEFT JOIN vehicles v ON v.id = ps.vehicle_id
        LEFT JOIN spaces s ON s.id = ps.space_id
        WHERE (? IS NULL AND ps.state != 'CLOSED') OR ps.state = ?
        ORDER BY ps.entry_time DESC LIMIT ?`, state ?? null, state ?? null, limit),
      countByState: () => all('SELECT state, COUNT(*) AS n FROM parking_sessions GROUP BY state'),
    },

    spaceReads: {
      insert: ({ spaceId, sessionId, plateRead, plate, source, confidence, detectedAt }) =>
        run(`INSERT INTO space_reads (space_id, session_id, plate_read, plate, source, confidence, detected_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`, spaceId, sessionId ?? null, plateRead ?? null, plate ?? null, source,
        confidence ?? null, detectedAt),
      recent: (limit = 30) => all('SELECT * FROM space_reads ORDER BY detected_at DESC, id DESC LIMIT ?', limit),
    },

    actions: {
      insert: ({ userId, action, plate, spaceId, detail }) =>
        run('INSERT INTO operator_actions (user_id, action, plate, space_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          userId ?? null, action, plate ?? null, spaceId ?? null, detail ?? null, Date.now()),
      recent: (limit = 30) => all(`
        SELECT a.*, u.name AS user_name FROM operator_actions a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC, a.id DESC LIMIT ?`, limit),
    },

    // Every space with the car in it (operator map and the simulation).
    layout: () => all(`
      SELECT s.id, s.level_id, s.code, s.zone, s.status, s.status_changed_at,
             ps.id AS session_id, ps.state AS session_state, ps.match_method, v.plate
      FROM spaces s
      LEFT JOIN parking_sessions ps ON ps.space_id = s.id AND ps.state IN ('PARKED', 'UNCONFIRMED')
      LEFT JOIN vehicles v ON v.id = ps.vehicle_id
      JOIN levels l ON l.id = s.level_id
      ORDER BY l.sort_order, s.zone, s.code`),

    // Read-only look into the database for the demo ("where is our data?").
    // Secrets (password hashes, push tokens) are never returned.
    inspect(limit = 8) {
      const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .map((t) => t.name);
      const hidden = { checkout: ['gate_ticket'], users: ['password_hash', 'push_token'] };
      return tables.map((name) => {
        const cols = all(`PRAGMA table_info(${name})`).map((c) => c.name).filter((c) => !(hidden[name] ?? []).includes(c));
        const order = cols.includes('id') ? 'ORDER BY id DESC' : '';
        return {
          name,
          columns: cols,
          count: one(`SELECT COUNT(*) AS n FROM ${name}`).n,
          rows: all(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM ${name} ${order} LIMIT ?`, limit),
        };
      });
    },

    // Demo reset: empty every table (the caller seeds again).
    wipe() {
      sql.exec('PRAGMA foreign_keys = OFF');
      for (const t of ['checkout', 'operator_actions', 'space_reads', 'entry_events', 'occupancy_events', 'parking_sessions',
        'vehicles', 'users', 'spaces', 'cameras', 'levels', 'tariffs', 'facilities']) sql.exec(`DELETE FROM ${t}`);
      sql.exec('PRAGMA foreign_keys = ON');
    },

    // KVKK retention (report §6 "Privacy", WP7). See services/privacy.js.
    privacy: {
      anonymiseClosedBefore(cutoff, { registeredToo }) {
        const ids = all(`
          SELECT ps.id FROM parking_sessions ps LEFT JOIN vehicles v ON v.id = ps.vehicle_id
          WHERE ps.state = 'CLOSED' AND ps.anonymised = 0 AND ps.exit_time <= ?
            AND (? = 1 OR v.user_id IS NULL)`, cutoff, registeredToo ? 1 : 0).map((r) => r.id);
        for (const id of ids) {
          run('UPDATE parking_sessions SET vehicle_id = NULL, anonymised = 1 WHERE id = ?', id);
          run('UPDATE entry_events SET plate = NULL WHERE session_id = ?', id);
          run('UPDATE space_reads SET plate = NULL, plate_read = NULL WHERE session_id = ?', id);
        }
        return ids.length;
      },
      // Operator log: plates are kept as long as registered history (HISTORY_DAYS).
      anonymiseActionsBefore: (cutoff) =>
        run('UPDATE operator_actions SET plate = NULL WHERE plate IS NOT NULL AND created_at <= ?', cutoff).changes,
      // Unregistered vehicles with no open session are not needed any more.
      deleteOrphanVehicles: () => run(`
        DELETE FROM vehicles WHERE user_id IS NULL AND id NOT IN
          (SELECT vehicle_id FROM parking_sessions WHERE vehicle_id IS NOT NULL)`).changes,
    },
  };
  return db;
}
