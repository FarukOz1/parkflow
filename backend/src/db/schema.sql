-- ParkFlow database schema (report Figure 4.1.5).
-- Times are stored as epoch milliseconds.

CREATE TABLE IF NOT EXISTS facilities (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tariffs (
  id              INTEGER PRIMARY KEY,
  facility_id     INTEGER NOT NULL REFERENCES facilities(id),
  first_hour_fee  REAL NOT NULL,
  hourly_fee      REAL NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'TRY',
  bands           TEXT                                -- JSON [{"upToMinutes":120,"fee":70}, ...]; NULL = first hour + hourly
);

CREATE TABLE IF NOT EXISTS levels (
  id                      TEXT PRIMARY KEY,           -- e.g. 'B2'
  facility_id             INTEGER NOT NULL REFERENCES facilities(id),
  name                    TEXT NOT NULL,
  sort_order              INTEGER NOT NULL DEFAULT 0,
  expected_drive_seconds  INTEGER NOT NULL DEFAULT 60 -- gate -> level, used by the matcher
);

CREATE TABLE IF NOT EXISTS cameras (
  id         TEXT PRIMARY KEY,
  level_id   TEXT REFERENCES levels(id),
  kind       TEXT NOT NULL CHECK (kind IN ('entry', 'slot')),
  source     TEXT                                         -- RTSP url or recorded video path
);

CREATE TABLE IF NOT EXISTS spaces (
  id                 TEXT PRIMARY KEY,                -- e.g. 'B2-A3'
  level_id           TEXT NOT NULL REFERENCES levels(id),
  code               TEXT NOT NULL,                   -- e.g. 'A3'
  zone               TEXT NOT NULL,                   -- e.g. 'A'
  camera_id          TEXT REFERENCES cameras(id),
  polygon            TEXT,                            -- JSON [[x,y],...] in the camera image
  status             TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'occupied')),
  status_changed_at  INTEGER
);

CREATE TABLE IF NOT EXISTS occupancy_events (
  id           INTEGER PRIMARY KEY,
  space_id     TEXT NOT NULL REFERENCES spaces(id),
  status       TEXT NOT NULL,
  confidence   REAL,
  detected_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'driver' CHECK (role IN ('driver', 'operator')),
  push_token     TEXT                                 -- Expo push token of the driver's phone
);

CREATE TABLE IF NOT EXISTS vehicles (
  id       INTEGER PRIMARY KEY,
  plate    TEXT NOT NULL UNIQUE,                      -- normalised, e.g. '34 ABC 123'
  user_id  INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS parking_sessions (
  id             INTEGER PRIMARY KEY,
  facility_id    INTEGER NOT NULL REFERENCES facilities(id),
  vehicle_id     INTEGER REFERENCES vehicles(id),     -- NULL after KVKK anonymisation
  space_id       TEXT REFERENCES spaces(id),
  entry_time     INTEGER NOT NULL,
  parked_time    INTEGER,
  exit_time      INTEGER,
  estimated_fee  REAL,
  state          TEXT NOT NULL CHECK (state IN ('ENTERED', 'PARKED', 'UNCONFIRMED', 'CLOSED')),
  anonymised     INTEGER NOT NULL DEFAULT 0,
  entry_source   TEXT NOT NULL DEFAULT 'gate',        -- gate | upload | manual | space-camera | simulation
  match_method   TEXT                                 -- how the space was found: plate | time | driver | manual
);

-- Entry gate records (plate reads) for the operator's entry/exit log.
CREATE TABLE IF NOT EXISTS entry_events (
  id           INTEGER PRIMARY KEY,
  session_id   INTEGER REFERENCES parking_sessions(id),
  plate        TEXT,                                  -- NULL after KVKK anonymisation
  confidence   REAL,
  detected_at  INTEGER NOT NULL
);

-- Space cameras: "plate X was seen in space Y" (one row per read that changed something).
CREATE TABLE IF NOT EXISTS space_reads (
  id           INTEGER PRIMARY KEY,
  space_id     TEXT NOT NULL REFERENCES spaces(id),
  session_id   INTEGER REFERENCES parking_sessions(id),
  plate_read   TEXT,                                  -- what the camera read (NULL after KVKK anonymisation)
  plate        TEXT,                                  -- plate after cross-check with the gate (may differ by 1 char)
  source       TEXT NOT NULL,                         -- space-camera | upload | manual | simulation
  confidence   REAL,
  detected_at  INTEGER NOT NULL
);

-- Manual system: everything an operator does by hand is logged (who, what, when).
CREATE TABLE IF NOT EXISTS operator_actions (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,                          -- entry | park | exit | space-status | photo-assign
  plate       TEXT,
  space_id    TEXT,
  detail      TEXT,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_state ON parking_sessions(state);
CREATE INDEX IF NOT EXISTS idx_events_space ON occupancy_events(space_id, detected_at);
CREATE INDEX IF NOT EXISTS idx_space_reads_space ON space_reads(space_id, detected_at);

CREATE TABLE IF NOT EXISTS checkout (
  session_id INTEGER PRIMARY KEY REFERENCES parking_sessions(id),
  provider TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('declined','paid')),
  attempted_at INTEGER NOT NULL,
  gate_ticket TEXT UNIQUE,
  valid_until INTEGER,
  passed_at INTEGER
);
