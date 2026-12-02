// Events sent by the computer vision module (report Table 4.2.1).
import { Router } from 'express';
import { requireDevice } from '../services/auth.js';
import { recordEntry } from '../services/entry.js';
import { decodeImage } from '../services/gateFeed.js';
import { findBestSession } from '../services/matcher.js';
import { estimateFee } from '../services/fee.js';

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
  router.post('/occupancy', async (req, res) => {
    const { spaceId, status, confidence } = req.body ?? {};
    if (!['free', 'occupied'].includes(status)) return res.status(422).json({ error: 'status must be free|occupied' });
    const space = db.spaces.get(spaceId);
    if (!space) return res.status(404).json({ error: `unknown space ${spaceId}` });
    const detectedAt = toMs(req.body.detectedAt);
    // A repeated report of the same status must not trigger a second match / close.
    if (space.status === status) return res.json({ unchanged: true });

    db.spaces.updateStatus(spaceId, status, detectedAt);
    db.events.insert({ spaceId, status, confidence, detectedAt });

    if (status === 'occupied') {
      const match = findBestSession(db, spaceId, detectedAt);
      if (!match) return res.json({ matched: null });
      const state = match.confirmed ? 'PARKED' : 'UNCONFIRMED';
      db.sessions.park(match.session.id, spaceId, state, detectedAt);
      await notify(match.session.user_id,
        match.confirmed ? 'Parking confirmed' : 'Please confirm your space',
        match.confirmed
          ? `Your car is parked at ${space.code} (${space.level_id}).`
          : `Are you parked at ${space.code} (${space.level_id})? Tap to confirm.`,
        { sessionId: match.session.id, spaceId });
      return res.json({ matched: { sessionId: match.session.id, plate: match.session.plate, state } });
    }

    const session = db.sessions.openBySpace(spaceId);
    if (!session) return res.json({ closed: null });
    const tariff = db.tariffs.forFacility(session.facility_id);
    const fee = estimateFee(session.entry_time, detectedAt, tariff);
    db.sessions.close(session.id, detectedAt, fee);
    await notify(session.user_id, 'Have a safe trip', `You left ${space.code}. Estimated fee: ${fee} ${tariff.currency}.`,
      { sessionId: session.id });
    res.json({ closed: { sessionId: session.id, estimatedFee: fee } });
  });

  return router;
}

function toMs(value) {
  if (value == null) return Date.now();
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : Date.now();
}
