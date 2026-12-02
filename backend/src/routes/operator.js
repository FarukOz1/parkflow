// Operator / staff endpoints (FR10, use case diagram Figure 4.1.2):
// live occupancy, entry/exit records, and configuring levels, spaces and tariff.
import { Router } from 'express';
import { requireOperator } from '../services/auth.js';
import { runRetention } from '../services/privacy.js';
import { recordEntry } from '../services/entry.js';
import { decodeImage } from '../services/gateFeed.js';

const iso = (ms) => (ms ? new Date(ms).toISOString() : null);

export function operatorRouter(db, { notify, gate, readPlate }) {
  const router = Router();
  router.use(requireOperator(db));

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
      tariff: db.tariffs.forFacility(db.facilities.first().id),
    });
  });

  // Entry / exit records. ?state=CLOSED for finished sessions; default = vehicles inside.
  router.get('/sessions', (req, res) => {
    const state = req.query.state ? String(req.query.state).toUpperCase() : null;
    res.json(db.sessions.list({ state, limit: Math.min(Number(req.query.limit) || 100, 500) }).map((s) => ({
      id: s.id, state: s.state, plate: s.plate ?? '(anonymised)',
      space: s.space_code ? `${s.level_id} · ${s.space_code}` : null,
      entryTime: iso(s.entry_time), parkedTime: iso(s.parked_time), exitTime: iso(s.exit_time),
      estimatedFee: s.estimated_fee,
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
    const result = read.plate ? await recordEntry(db, notify, { plate: read.plate }) : { status: 'unreadable', plate: null };
    const item = gate.push({
      plate: result.plate, status: result.status, registered: result.registered ?? false,
      source: 'upload', ms: read.ms, image: read.image,
    });
    res.status(result.status === 'entered' ? 201 : 200).json({ ...item, sessionId: result.session?.id ?? null });
  });

  // Run the KVKK retention job on demand (it also runs every hour).
  router.post('/privacy/run', (_req, res) => res.json(runRetention(db)));

  return router;
}
