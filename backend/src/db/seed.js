// Creates the demo car park. Levels and spaces come from the vision module's
// config files (vision/config/spaces_*.json), so adding a level is a config
// change, not a code change (NFR6).
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { hashPassword } from '../services/auth.js';
import { ISPARK_BANDS } from '../services/fee.js';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = join(here, '../../../vision/config');

export const DEMO_USER = { email: 'demo@parkflow.app', password: 'parkflow123', name: 'Demo Driver', plate: '34 ABC 123' };
export const DEMO_OPERATOR = { email: 'operator@parkflow.app', password: 'operator123', name: 'Car Park Staff' };

export function seed(db, { configDir = CONFIG_DIR, randomOccupancy = true, name = 'ParkFlow Demo AVM' } = {}) {
  const sql = db.raw;
  sql.exec('BEGIN');
  try {
    sql.prepare("INSERT INTO facilities (id, name) VALUES (1, ?)").run(name);
    // İSPARK band tariff (services/fee.js); first_hour/hourly only used if the bands are switched off
    sql.prepare('INSERT INTO tariffs (facility_id, first_hour_fee, hourly_fee, currency, bands) VALUES (1, 70, 20, ?, ?)')
      .run('TRY', JSON.stringify(ISPARK_BANDS));

    const files = readdirSync(configDir).filter((f) => /^spaces_.+\.json$/.test(f)).sort();
    files.forEach((file, order) => {
      const cfg = JSON.parse(readFileSync(join(configDir, file), 'utf8'));
      sql.prepare('INSERT INTO levels (id, facility_id, name, sort_order, expected_drive_seconds) VALUES (?, 1, ?, ?, ?)')
        .run(cfg.level, cfg.levelName, order, cfg.expectedDriveSeconds ?? 60);
      sql.prepare("INSERT INTO cameras (id, level_id, kind, source) VALUES (?, ?, 'slot', ?)")
        .run(cfg.camera, cfg.level, cfg.source ?? null);
      cfg.spaces.forEach((s, i) => {
        // A deterministic "already busy" car park so the demo map is not empty.
        const occupied = randomOccupancy && (i * 7 + order * 3) % 5 < 2;
        sql.prepare('INSERT INTO spaces (id, level_id, code, zone, camera_id, polygon, status, status_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(s.id, cfg.level, s.code, s.zone, cfg.camera, JSON.stringify(s.polygon), occupied ? 'occupied' : 'free', Date.now());
      });
    });
    sql.prepare("INSERT INTO cameras (id, level_id, kind, source) VALUES ('cam-entry', NULL, 'entry', 'videos/entry.mp4')").run();
    // Space cameras: one per row of spaces, reads the space sign + the plate (vision/space_camera.py)
    const rows = sql.prepare('SELECT DISTINCT level_id, zone FROM spaces ORDER BY level_id, zone').all();
    for (const r of rows) {
      sql.prepare("INSERT INTO cameras (id, level_id, kind, source) VALUES (?, ?, 'slot', 'space camera: sign + plate')")
        .run(`cam-${r.level_id}-${r.zone}`, r.level_id);
    }

    const { lastInsertRowid: userId } = db.users.insert(DEMO_USER.email, DEMO_USER.name, hashPassword(DEMO_USER.password));
    sql.prepare('INSERT INTO vehicles (plate, user_id) VALUES (?, ?)').run(DEMO_USER.plate, userId);
    db.users.insert(DEMO_OPERATOR.email, DEMO_OPERATOR.name, hashPassword(DEMO_OPERATOR.password), 'operator');
    sql.exec('COMMIT');
  } catch (err) {
    sql.exec('ROLLBACK');
    throw err;
  }
}

// `npm run seed` -> wipe and recreate the database file.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rmSync } = await import('node:fs');
  const { createDb } = await import('./index.js');
  const file = process.env.DB_FILE ?? join(here, '../../parkflow.db');
  rmSync(file, { force: true });
  seed(createDb(file));
  console.log(`Seeded ${file}.\n  driver:   ${DEMO_USER.email} / ${DEMO_USER.password}\n  operator: ${DEMO_OPERATOR.email} / ${DEMO_OPERATOR.password}`);
}
