// The logged-in driver's profile, vehicles and push token.
import { Router } from 'express';
import { requireUser } from '../services/auth.js';
import { normalizePlate } from '../services/plate.js';
import { decodeImage } from '../services/gateFeed.js';

export function meRouter(db, { readPlate } = {}) {
  const router = Router();
  router.use(requireUser);

  router.get('/', (req, res) => {
    const u = db.users.get(req.userId);
    if (!u) return res.status(404).json({ error: 'user not found' });
    res.json({ id: u.id, email: u.email, name: u.name, role: u.role, vehicles: db.vehicles.forUser(u.id) });
  });

  router.post('/vehicles', (req, res) => {
    const plate = normalizePlate(req.body?.plate);
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format' });
    if (!db.vehicles.claim(plate, req.userId)) return res.status(409).json({ error: 'plate belongs to another account' });
    res.status(201).json(db.vehicles.forUser(req.userId));
  });

  router.delete('/vehicles/:plate', (req, res) => {
    db.vehicles.release(normalizePlate(req.params.plate), req.userId);
    res.json(db.vehicles.forUser(req.userId));
  });

  // "Scan my plate": the driver photographs their plate, we read it and show the
  // result. Nothing is saved here and the photo is not stored (KVKK); the driver
  // confirms with PUT /me/plate.
  router.post('/plate-scan', async (req, res, next) => {
    const buffer = decodeImage(req.body?.image);
    if (!buffer) return res.status(422).json({ error: 'image must be a base64 JPG, PNG or WEBP' });
    let read;
    try {
      read = await readPlate(buffer);
    } catch (e) {
      if (e.status === 422) return res.status(422).json({ error: e.message });
      return next(e);
    }
    const owner = read.plate ? db.vehicles.byPlate(read.plate)?.user_id ?? null : null;
    res.json({
      plate: read.plate, ms: read.ms, image: read.image,
      alreadyMine: owner === req.userId,
      ownedByOther: owner != null && owner !== req.userId,
    });
  });

  // Replace the driver's plate (one car per driver in the demo).
  router.put('/plate', (req, res) => {
    const plate = normalizePlate(req.body?.plate);
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format' });
    if (db.sessions.activeForUser(req.userId)) {
      return res.status(409).json({ error: 'your car is inside the car park; change the plate after you exit' });
    }
    const result = db.transaction(() => {
      const old = db.vehicles.forUser(req.userId);
      if (!db.vehicles.claim(plate, req.userId)) return null;
      for (const v of old) if (v.plate !== plate) db.vehicles.release(v.plate, req.userId);
      return db.vehicles.forUser(req.userId);
    });
    if (!result) return res.status(409).json({ error: 'this plate is already linked to another account' });
    res.json({ vehicles: result });
  });

  router.post('/push-token', (req, res) => {
    const token = req.body?.token;
    if (token != null && !/^Expo(nent)?PushToken\[.+\]$/.test(token)) {
      return res.status(422).json({ error: 'not an Expo push token' });
    }
    db.users.setPushToken(req.userId, token ?? null);
    res.json({ ok: true });
  });

  return router;
}
