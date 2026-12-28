// Operator / staff endpoints (FR10, use case diagram Figure 4.1.2):
// live occupancy, entry/exit records, and configuring levels, spaces and tariff.
import { camerasFromLayout } from '../services/vision.js';
import { Router } from 'express';
import { requireOperator } from '../services/auth.js';
import { runRetention } from '../services/privacy.js';
import { recordEntry } from '../services/entry.js';
import { decodeImage } from '../services/gateFeed.js';
import { normalizePlate } from '../services/plate.js';
import { exitByPlate, freeSpace, occupyUnknown, parkByPlate } from '../services/parking.js';
import { applyResult } from '../services/spaceCamera.js';
import { estimateFee, ISPARK_BANDS, publicTariff, validBands } from '../services/fee.js';

const iso = (ms) => (ms ? new Date(ms).toISOString() : null);

export function operatorRouter(db, { notify, gate, readPlate, vision, spaceFeed }) {
  const router = Router();
  router.use(requireOperator(db));

  router.get('/management', (req, res) => {
    const days = Number(req.query.days ?? 1);
    if (![1, 7, 30].includes(days)) return res.status(422).json({ error: 'invalid period' });
    const now = Date.now();
    const hour = 3600000;
    const day = 24 * hour;
    const start = Math.floor((now + 3 * hour) / day) * day - 3 * hour - (days - 1) * day;
    const interval = days === 1 ? hour : day;
    const stats = db.sessions.managementStats(start, now, interval);
    const buckets = Array.from({ length: days === 1 ? 24 : days }, (_, index) => ({
      at: start + interval * index, entries: 0, exits: 0, fees: 0, stays: 0, parkedMs: 0,
    }));
    for (const row of stats.entries) buckets[row.bucket].entries = row.n;
    for (const { bucket, n, ...totals } of stats.exits) Object.assign(buckets[bucket], totals, { exits: n });

    const cameras = camerasFromLayout(db.layout()).map(({ id }) => {
      const frame = spaceFeed.live.get(id);
      return { id, at: frame?.capturedAt ?? null, live: !!frame && now - frame.capturedAt < 15000,
        review: frame?.bays.filter(b => b.applied.status === 'review').length ?? 0 };
    });
    const gateFrame = gate.live();
    cameras.unshift({ id: 'cam-entry', live: !!gateFrame, at: gate.lastFrameAt?.() ?? null, review: 0 });
    res.set('Cache-Control', 'no-store').json({
      now, buckets, cameras, levels: mapView(db,req.app.locals.site),
      states: Object.fromEntries(db.sessions.countByState().map(row => [row.state, row.n])),
    });
  });

  router.get('/overview', (_req, res) => {
    const levels = db.levels.listWithCounts();
    const states = Object.fromEntries(db.sessions.countByState().map((r) => [r.state, r.n]));
    const total = levels.reduce((n, l) => n + l.total_spaces, 0);
    const free = levels.reduce((n, l) => n + (l.free_spaces ?? 0), 0);
    res.json({
      totalSpaces: total,
      freeSpaces: free,
      occupancyRate: total ? Math.round(((total - free) / total) * 100) / 100 : 0,
      sessions: { entered: states.ENTERED ?? 0, parked: states.PARKED ?? 0, unconfirmed: states.UNCONFIRMED ?? 0 },
      levels: levels.map((l) => ({
        id: l.id, name: l.name, totalSpaces: l.total_spaces, freeSpaces: l.free_spaces ?? 0,
        expectedDriveSeconds: l.expected_drive_seconds,
      })),
      tariff: { ...db.tariffs.forFacility(db.facilities.first().id), ...publicTariff(db.tariffs.forFacility(db.facilities.first().id)) },
    });
  });

  // Entry / exit records. ?state=CLOSED for finished sessions; default = vehicles inside.
  router.get('/sessions', (req, res) => {
    const state = req.query.state ? String(req.query.state).toUpperCase() : null;
    const tariff = db.tariffs.forFacility(db.facilities.first().id);
    const now = Date.now();
    res.json(db.sessions.list({ state, limit: Math.min(Number(req.query.limit) || 100, 500) }).map((s) => ({
      id: s.id, state: s.state, plate: s.plate ?? '(anonymised)',
      space: s.space_code ? `${s.level_id} · ${s.space_code}` : null,
      entryTime: iso(s.entry_time), parkedTime: iso(s.parked_time), exitTime: iso(s.exit_time),
      durationMinutes: s.parked_time == null ? null : Math.max(0,Math.floor(((s.exit_time??now)-s.parked_time)/60000)),
      paymentStatus: s.payment_status, passedAt: s.passed_at,
      gateOpen: !s.passed_at && s.valid_until > now,
      estimatedFee: s.payment_status === 'paid' ? s.amount_minor / 100 : s.exit_time != null ? s.estimated_fee
        : s.parked_time != null && s.space_id ? estimateFee(s.parked_time, now, tariff) : null,
      source: s.entry_source, matchedBy: s.match_method,
    })));
  });

  router.get('/events', (req, res) => {
    res.json(db.events.recent(Math.min(Number(req.query.limit) || 50, 500)).map((e) => ({
      id: e.id, spaceId: e.space_id, level: e.level_id, code: e.code, status: e.status,
      confidence: e.confidence, detectedAt: iso(e.detected_at),
    })));
  });

  // Layout configuration (NFR6: new levels / spaces without code changes).
  router.put('/levels/:id', (req, res) => {
    const { name, sortOrder = 0, expectedDriveSeconds = 60 } = req.body ?? {};
    if (!name) return res.status(422).json({ error: 'name is required' });
    db.levels.upsert({ id: req.params.id, facilityId: db.facilities.first().id, name, sortOrder, expectedDriveSeconds });
    res.json(db.levels.get(req.params.id));
  });

  router.put('/spaces/:id', (req, res) => {
    const { levelId, code, zone, cameraId, polygon } = req.body ?? {};
    if (!db.levels.get(levelId)) return res.status(422).json({ error: 'unknown level' });
    if (!code || !zone) return res.status(422).json({ error: 'code and zone are required' });
    if (polygon && !(Array.isArray(polygon) && polygon.length >= 3 && polygon.every((p) => p.length === 2))) {
      return res.status(422).json({ error: 'polygon must be [[x,y], [x,y], [x,y], ...]' });
    }
    db.spaces.upsert({ id: req.params.id, levelId, code, zone, cameraId, polygon });
    res.json(db.spaces.get(req.params.id));
  });

  router.delete('/spaces/:id', (req, res) => {
    if (!db.spaces.get(req.params.id)) return res.status(404).json({ error: 'space not found' });
    if (db.spaces.hasHistory(req.params.id)) {
      return res.status(409).json({ error: 'space has recorded events or sessions; keep it for history' });
    }
    db.spaces.remove(req.params.id);
    res.status(204).end();
  });

  router.put('/tariff', (req, res) => {
    const facilityId0 = db.facilities.first().id;
    if (req.body?.bands !== undefined) {     // band tariff, e.g. İSPARK
      const bands = req.body.bands === 'ispark' ? ISPARK_BANDS : req.body.bands;
      if (!validBands(bands)) {
        return res.status(422).json({ error: 'bands must be [{upToMinutes, fee}, ...] with rising limits and fees, last upToMinutes = 1440' });
      }
      db.tariffs.setBands(facilityId0, bands);
      return res.json(db.tariffs.forFacility(facilityId0));
    }
    const firstHourFee = Number(req.body?.firstHourFee);
    const hourlyFee = Number(req.body?.hourlyFee);
    if (!(firstHourFee >= 0 && hourlyFee >= 0)) return res.status(422).json({ error: 'fees must be numbers >= 0' });
    const facilityId = db.facilities.first().id;
    db.tariffs.update(facilityId, { firstHourFee, hourlyFee });
    res.json(db.tariffs.forFacility(facilityId));
  });

  // Entry camera card: last gate snapshots (memory only, see gateFeed.js).
  router.get('/gate', (_req, res) => res.json(gate.list()));
  router.get('/gate/live', (_req, res) => res.json(gate.live()));

  // Demo / manual entry: the operator uploads a photo, the plate is read and the
  // vehicle enters exactly as if the gate camera had seen it.
  router.post('/entry-photo', async (req, res, next) => {
    const buffer = decodeImage(req.body?.image);
    if (!buffer) return res.status(422).json({ error: 'image must be a base64 JPG, PNG or WEBP' });
    let read;
    try {
      read = await readPlate(buffer);
    } catch (e) {
      if (e.status === 422) return res.status(422).json({ error: e.message });
      return next(e);
    }
    const result = read.plate ? await recordEntry(db, notify, { plate: read.plate, source: 'upload' }) : { status: 'unreadable', plate: null };
    const item = gate.push({
      plate: result.plate, status: result.status, registered: result.registered ?? false,
      source: 'upload', ms: read.ms, image: read.image,
    });
    res.status(result.status === 'entered' ? 201 : 200).json({ ...item, sessionId: result.session?.id ?? null });
  });

  // --- Space cameras ------------------------------------------------------------
  // Every space with its plate: "where is which car" for the operator map.
  router.get('/map', (req, res) => res.json(mapView(db,req.app.locals.site)));

  router.get('/space-feed', (_req, res) => {
    const recent = spaceFeed.list();
    const missing = [...spaceFeed.live.values()].filter(frame => !recent.includes(frame));
    res.json([...recent, ...missing].map(frame => frame.source === 'live'
      ? { ...frame, live: Date.now() - frame.capturedAt < 15000 } : frame));
  });

  // Any photo (space camera frame or an outside image): the vision module finds the
  // space signs and the plates, the results are applied like camera events. Plates
  // without a readable space come back as "unassigned"; the operator assigns them
  // with /manual/park. ?apply=false only shows what was found.
  router.post('/space-photo', async (req, res, next) => {
    const image = decodeImage(req.body?.image);
    if (!image) return res.status(422).json({ error: 'image must be a base64 JPG, PNG or WEBP' });
    let result;
    try {
      result = await vision.analyze(image.toString('base64'), req.body?.cameraId || null);
    } catch (e) {
      if (e.status === 422) return res.status(422).json({ error: e.message });
      return next(e);
    }
    const apply = req.body?.apply !== false;
    const bays = apply ? await applyResult(db, notify, result, { source: 'upload' }) : result.bays;
    const unassigned = result.unassigned.map((u) => ({ ...u, insideAlready: isInside(db, u.plate) }));
    const item = spaceFeed.push({ source: 'upload', image: result.image, ms: result.ms, bays, unassigned, signs: result.signs });
    if (apply) {
      db.actions.insert({ userId: req.userId, action: 'photo', detail: `${result.bays.length} spaces, ${result.unassigned.length} unassigned plates` });
    }
    res.json(item);
  });

  // --- Manual system (camera broken, unreadable plate, corrections) -------------
  const manual = (action, fn) => async (req, res, next) => {
    try {
      const out = await fn(req.body ?? {}, req);
      if (out.httpStatus) return res.status(out.httpStatus).json({ error: out.error });
      db.actions.insert({ userId: req.userId, action, plate: out.plate ?? null, spaceId: out.spaceId ?? null, detail: out.status });
      res.json(out);
    } catch (e) { next(e); }
  };

  router.post('/manual/entry', manual('entry', async ({ plate }) => {
    const r = await recordEntry(db, notify, { plate, source: 'manual' });
    if (r.status === 'invalid') return { httpStatus: 422, error: 'plate does not match the Turkish format (e.g. 34 ABC 123)' };
    gate.push({ plate: r.plate, status: r.status, registered: r.registered, source: 'manual', ms: null, image: null });
    return { status: r.status, plate: r.plate, sessionId: r.session?.id ?? null, registered: r.registered };
  }));

  router.post('/manual/park', manual('park', async ({ plate, spaceId }) => {
    if (!normalizePlate(plate)) return { httpStatus: 422, error: 'plate does not match the Turkish format (e.g. 34 ABC 123)' };
    if (!db.spaces.get(spaceId)) return { httpStatus: 422, error: 'unknown space' };
    return parkByPlate(db, notify, { spaceId, plate, source: 'manual' });
  }));

  router.post('/manual/exit', manual('exit', async ({ plate }) => {
    const r = await exitByPlate(db, notify, { plate });
    if (r.status === 'invalid') return { httpStatus: 422, error: 'plate does not match the Turkish format (e.g. 34 ABC 123)' };
    if (r.status === 'use-gate') return { httpStatus: 409, error: 'Use the exit barrier for this visit.' };
    if (r.status === 'not-inside') return { httpStatus: 404, error: `${r.plate} is not inside the car park` };
    return r;
  }));

  router.post('/manual/space', manual('space-status', async ({ spaceId, status, expected }) => {
    if (expected) {
      const current = db.spaces.get(spaceId);
      const session = db.sessions.openBySpace(spaceId);
      if (current?.status !== expected.status || iso(current?.status_changed_at) !== expected.since ||
          (session?.id ?? null) !== expected.sessionId) {
        return { httpStatus: 409, error: 'space changed since last refresh' };
      }
    }
    if (!db.spaces.get(spaceId)) return { httpStatus: 422, error: 'unknown space' };
    if (status === 'free') return freeSpace(db, notify, { spaceId });
    if (status === 'occupied') return occupyUnknown(db, notify, { spaceId });
    return { httpStatus: 422, error: 'status must be free|occupied' };
  }));

  router.get('/actions', (req, res) => {
    res.json(db.actions.recent(Math.min(Number(req.query.limit) || 30, 200)).map((a) => ({
      id: a.id, action: a.action, plate: a.plate, spaceId: a.space_id, detail: a.detail, by: a.user_name,
      at: iso(a.created_at),
    })));
  });

  // Read-only look into the database (tables, row counts, latest rows).
  router.get('/db', (_req, res) => res.json(db.inspect()));

  // Run the KVKK retention job on demand (it also runs every hour).
  router.post('/privacy/run', (_req, res) => res.json(runRetention(db)));

  return router;
}

const isInside = (db, plate) => db.sessions.openWithPlates().some((s) => s.plate === plate);

export function mapView(db,site) {
  const levels = db.levels.listWithCounts();
  const layout = db.layout();
  return levels.map((l) => ({
    id: l.id, name: l.name, totalSpaces: l.total_spaces, freeSpaces: l.free_spaces ?? 0,
    spaces: layout.filter((s) => s.level_id === l.id).map((s) => ({
      id: s.id, code: s.code, zone: s.zone, kind:site?.dedicated?.[s.id]??'standard', status: s.status, plate: s.plate ?? null,
      sessionId: s.session_id ?? null, state: s.session_state ?? null, matchedBy: s.match_method ?? null,
      since: iso(s.status_changed_at),
    })),
  }));
}
