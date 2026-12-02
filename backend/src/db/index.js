// Data access layer (report §4.3, WP5 Plan B).
// Every SQL statement lives here, so the rest of the backend never talks to the
// database directly. If the team later chooses Firebase instead of SQL, only this
// file has to be rewritten with the same function names.
import { DatabaseSync } from 'node:sqlite';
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

  const one = (q, ...p) => sql.prepare(q).get(...p) ?? null;
  const all = (q, ...p) => sql.prepare(q).all(...p);
  const run = (q, ...p) => sql.prepare(q).run(...p);

  const db = {
    raw: sql,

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
      forFacility: (facilityId) => one('SELECT * FROM tariffs WHERE facility_id = ? ORDER BY id LIMIT 1', facilityId),
      update: (facilityId, { firstHourFee, hourlyFee }) =>
        run('UPDATE tariffs SET first_hour_fee = ?, hourly_fee = ? WHERE facility_id = ?', firstHourFee, hourlyFee, facilityId),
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

    sessions: {
      get: (id) => one('SELECT * FROM parking_sessions WHERE id = ?', id),
      openForVehicle: (vehicleId) =>
        one("SELECT * FROM parking_sessions WHERE vehicle_id = ? AND state != 'CLOSED'", vehicleId),
      create: ({ facilityId, vehicleId, entryTime }) => {
        const { lastInsertRowid } = run(
          "INSERT INTO parking_sessions (facility_id, vehicle_id, entry_time, state) VALUES (?, ?, ?, 'ENTERED')",
          facilityId, vehicleId, entryTime);
        return one('SELECT * FROM parking_sessions WHERE id = ?', lastInsertRowid);
      },
      // Sessions that entered but are not yet linked to a space, inside a time window.
      waitingForSpace: (from, to) => all(`
        SELECT ps.*, v.plate, v.user_id FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id
        WHERE ps.state = 'ENTERED' AND ps.entry_time BETWEEN ? AND ?
        ORDER BY ps.entry_time`, from, to),
      park: (id, spaceId, state, at) =>
        run('UPDATE parking_sessions SET space_id = ?, state = ?, parked_time = ? WHERE id = ?', spaceId, state, at, id),
      confirm: (id, spaceId) =>
        run("UPDATE parking_sessions SET space_id = ?, state = 'PARKED' WHERE id = ?", spaceId, id),
      openBySpace: (spaceId) => one(`
        SELECT ps.*, v.user_id FROM parking_sessions ps LEFT JOIN vehicles v ON v.id = ps.vehicle_id
        WHERE ps.space_id = ? AND ps.state IN ('PARKED', 'UNCONFIRMED')`, spaceId),
      close: (id, at, fee) =>
        run("UPDATE parking_sessions SET state = 'CLOSED', exit_time = ?, estimated_fee = ? WHERE id = ?", at, fee, id),
      activeForUser: (userId) => one(`
        SELECT ps.*, v.plate, s.code AS space_code, s.zone, s.level_id, l.name AS level_name
        FROM parking_sessions ps
        JOIN vehicles v ON v.id = ps.vehicle_id
        LEFT JOIN spaces s ON s.id = ps.space_id
        LEFT JOIN levels l ON l.id = s.level_id
        WHERE v.user_id = ? AND ps.state != 'CLOSED'
        ORDER BY ps.entry_time DESC LIMIT 1`, userId),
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
               v.plate, s.code AS space_code, s.level_id
        FROM parking_sessions ps
        LEFT JOIN vehicles v ON v.id = ps.vehicle_id
        LEFT JOIN spaces s ON s.id = ps.space_id
        WHERE (? IS NULL AND ps.state != 'CLOSED') OR ps.state = ?
        ORDER BY ps.entry_time DESC LIMIT ?`, state ?? null, state ?? null, limit),
      countByState: () => all('SELECT state, COUNT(*) AS n FROM parking_sessions GROUP BY state'),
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
        }
        return ids.length;
      },
      // Unregistered vehicles with no open session are not needed any more.
      deleteOrphanVehicles: () => run(`
        DELETE FROM vehicles WHERE user_id IS NULL AND id NOT IN
          (SELECT vehicle_id FROM parking_sessions WHERE vehicle_id IS NOT NULL)`).changes,
    },
  };
  return db;
}
