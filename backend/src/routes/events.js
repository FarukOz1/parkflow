// Events sent by the computer vision module (report Table 4.2.1).
import { Router } from 'express';
import { requireDevice } from '../services/auth.js';
import { recordEntry } from '../services/entry.js';
import { decodeImage } from '../services/gateFeed.js';
import { freeSpace, occupyUnknown, parkByPlate } from '../services/parking.js';

export function eventsRouter(db, notify, gate) {
  const router = Router();
  router.use(requireDevice);

  // Plate recognised at the gate -> new session in ENTERED state. The camera may
  // also send a small annotated JPEG ("image", base64) for the operator panel.
  router.post('/entry', async (req, res) => {
    const result = await recordEntry(db, notify, {
      plate: req.body?.plate, detectedAt: toMs(req.body?.detectedAt), confidence: req.body?.confidence,
    });
    if (result.status === 'invalid') return res.status(422).json({ error: 'plate does not match the Turkish format' });
    const image = decodeImage(req.body?.image);
    gate.push({
      plate: result.plate, status: result.status, registered: result.registered, source: 'camera',
      ms: Number(req.body?.ms) || null, image: image ? image.toString('base64') : null,
    });
    if (result.status === 'duplicate') return res.status(200).json({ session: result.session, duplicate: true });
    res.status(201).json({ session: result.session });
  });

  // Live preview from a gate camera (entry_camera.py --camera): only the newest
  // frame is kept, in memory, for the operator panel.
  router.post('/gate-frame', (req, res) => {
    const image = decodeImage(req.body?.image);
    if (!image) return res.status(422).json({ error: 'image must be a base64 JPEG' });
    gate.setLive(image.toString('base64'));
    res.status(204).end();
  });

  // A space changed between free and occupied -> update map, then match or close.
  // Space cameras also send the plate they read in the space ("plate"): then the
  // car is linked directly, without the time-based guess (objective O3).
  router.post('/occupancy', async (req, res) => {
    const { spaceId, status, confidence, plate } = req.body ?? {};
    if (!['free', 'occupied'].includes(status)) return res.status(422).json({ error: 'status must be free|occupied' });
    if (!db.spaces.get(spaceId)) return res.status(404).json({ error: `unknown space ${spaceId}` });
    const detectedAt = toMs(req.body.detectedAt);

    if (status === 'occupied' && plate) {
      const r = await parkByPlate(db, notify, { spaceId, plate, detectedAt, confidence, source: 'space-camera' });
      if (r.status === 'invalid') return res.status(422).json({ error: 'plate does not match the Turkish format' });
      return res.json({ matched: { sessionId: r.sessionId, plate: r.plate, state: 'PARKED', method: 'plate' }, ...r });
    }
    if (status === 'occupied') {
      const r = await occupyUnknown(db, notify, { spaceId, detectedAt, confidence });
      // A repeated report of the same status must not trigger a second match / close.
      return res.json(r.status === 'unchanged' ? { unchanged: true } : { matched: r.matched });
    }
    const r = await freeSpace(db, notify, { spaceId, detectedAt, confidence });
    res.json(r.status === 'unchanged' ? { unchanged: true } : { closed: r.closed });
  });

  return router;
}

function toMs(value) {
  if (value == null) return Date.now();
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : Date.now();
}
