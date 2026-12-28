// Car park simulation (the /sim page). Plays the role of the cameras:
//
//  gate   : draws the car at the entry barrier -> the REAL plate reader reads it -> entry
//  park   : draws the space camera frame with the car in its bay -> the REAL space
//           analysis reads the space sign and the plate -> the car is linked to the space
//  leave  : draws the frame without the car -> the space is seen free -> exit + fee
//
// Only the camera images are simulated; reading them and everything after is the
// same code that runs for real cameras. Protected with the device key, like cameras.
import { Router } from 'express';
import { requireDevice } from '../services/auth.js';
import { recordEntry } from '../services/entry.js';
import { normalizePlate } from '../services/plate.js';
import { applyResult, guestPlate } from '../services/spaceCamera.js';
import { cameraIdFor, camerasFromLayout } from '../services/vision.js';
import { seed } from '../db/seed.js';
import { mapView } from './operator.js';

export function simRouter(db, { notify, gate, vision, spaceFeed }) {
  const router = Router();
  router.use(requireDevice);

  const seedNo = () => Math.floor(Math.random() * 1e6);

  // What a space camera would see now: parked cars with their plates; occupied
  // spaces whose car the system does not know get a fixed made-up plate.
  function carsFor(cameraId, extra = {}, without = null) {
    const cars = {};
    for (const s of db.layout()) {
      if (cameraIdFor(s) !== cameraId || s.id === without) continue;
      if (s.plate) cars[s.id] = s.plate;
      else if (s.status === 'occupied') cars[s.id] = guestPlate(s.id);
    }
    return { ...cars, ...extra };
  }

  async function shoot(spaceId, cars, source = 'simulation') {
    const space = db.spaces.get(spaceId);
    const cameraId = cameraIdFor(space);
    const frame = await vision.renderCamera(cameraId, cars, seedNo());
    const result = await vision.analyze(frame.image, cameraId);
    const bays = await applyResult(db, notify, result, { source, only: spaceId });
    const item = spaceFeed.push({ source, cameraId, image: result.image, ms: result.ms, bays, unassigned: result.unassigned, signs: result.signs });
    return { item, bay: bays.find((b) => b.space === spaceId) ?? null };
  }

  router.get('/state', (_req, res) => {
    const layout = db.layout();
    res.json({
      levels: mapView(db),
      cameras: camerasFromLayout(layout),
      inside: db.sessions.list({ limit: 200 }).map((s) => ({
        id: s.id, plate: s.plate, state: s.state, spaceId: s.space_id, source: s.entry_source, matchedBy: s.match_method,
      })),
      gate: gate.list().slice(0, 4).map(({ image, ...rest }) => rest),
    });
  });

  router.post('/gate', async (req, res, next) => {
    const plate = normalizePlate(req.body?.plate);
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format' });
    try {
      const frame = await vision.renderGate(plate, seedNo());
      const read = await vision.readPlate(frame.image);
      const r = read.plate
        ? await recordEntry(db, notify, { plate: read.plate, source: 'simulation' })
        : { status: 'unreadable', plate: null };
      gate.push({ plate: r.plate, status: r.status, registered: r.registered ?? false, source: 'simulation', ms: read.ms, image: read.image });
      res.json({ truePlate: plate, readPlate: read.plate, correct: read.plate === plate, status: r.status,
        sessionId: r.session?.id ?? null, ms: read.ms, image: read.image });
    } catch (e) { next(e); }
  });

  router.post('/park', async (req, res, next) => {
    const plate = normalizePlate(req.body?.plate);
    const space = db.spaces.get(req.body?.spaceId);
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format' });
    if (!space) return res.status(422).json({ error: 'unknown space' });
    if (space.status === 'occupied') return res.status(409).json({ error: `${space.id} is occupied` });
    try {
      const { item, bay } = await shoot(space.id, carsFor(cameraIdFor(space), { [space.id]: plate }));
      res.json({ truePlate: plate, spaceId: space.id, readPlate: bay?.plate ?? null, correct: bay?.plate === plate,
        applied: bay?.applied ?? null, cameraId: item.cameraId, ms: item.ms, image: item.image });
    } catch (e) { next(e); }
  });

  router.post('/leave', async (req, res, next) => {
    const space = db.spaces.get(req.body?.spaceId);
    if (!space) return res.status(422).json({ error: 'unknown space' });
    try {
      const { item, bay } = await shoot(space.id, carsFor(cameraIdFor(space), {}, space.id));
      res.json({ spaceId: space.id, status: bay?.status ?? null, applied: bay?.applied ?? null,
        cameraId: item.cameraId, ms: item.ms, image: item.image });
    } catch (e) { next(e); }
  });

  // Every space camera takes a picture now and ALL its bays are applied: cars that
  // were already inside (plate unknown to the system) get their plates.
  router.post('/scan', async (_req, res, next) => {
    try {
      const out = [];
      for (const cam of camerasFromLayout(db.layout())) {
        const frame = await vision.renderCamera(cam.id, carsFor(cam.id), seedNo());
        const result = await vision.analyze(frame.image, cam.id);
        const bays = await applyResult(db, notify, result, { source: 'simulation' });
        spaceFeed.push({ source: 'simulation', cameraId: cam.id, image: result.image, ms: result.ms, bays, unassigned: result.unassigned, signs: result.signs });
        out.push({ cameraId: cam.id, ms: result.ms, image: result.image,
          bays: bays.map((b) => ({ space: b.space, status: b.status, plate: b.plate, applied: b.applied?.status })) });
      }
      res.json({ cameras: out });
    } catch (e) { next(e); }
  });

  // A camera frame of a whole row as it is now (for "download a test image").
  router.get('/camera/:id.jpg', async (req, res, next) => {
    try {
      const cars = carsFor(req.params.id);
      const frame = await vision.renderCamera(req.params.id, cars, seedNo());
      res.type('jpeg').send(Buffer.from(frame.image, 'base64'));
    } catch (e) {
      if (e.status === 422) return res.status(404).json({ error: e.message });
      next(e);
    }
  });

  // A gate camera frame of any plate (test image for the photo upload).
  router.get('/gate-image.jpg', async (req, res, next) => {
    const plate = normalizePlate(String(req.query.plate ?? '34 ABC 123'));
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format' });
    try {
      const frame = await vision.renderGate(plate, seedNo());
      res.type('jpeg').send(Buffer.from(frame.image, 'base64'));
    } catch (e) { next(e); }
  });

  router.get('/db', (_req, res) => res.json(db.inspect()));

  // Start the demo again: empty database, demo car park, demo accounts.
  router.post('/reset', (req, res) => {
    db.wipe();
    seed(db, { name: req.app.locals.site?.name, randomOccupancy: req.body?.busy !== false });
    gate.clear?.();
    spaceFeed.clear();
    res.json({ ok: true });
  });

  return router;
}
