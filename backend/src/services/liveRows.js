import { camerasFromLayout } from './vision.js';
import { applyBay } from './spaceCamera.js';
import { decodeImage } from './gateFeed.js';

// One stream per row. Keep only consecutive observations from that camera.
export function liveRows(db, notify, vision, feed) {
  const busy = new Set();
  return async (req, res, next) => {
    const { cameraId, capturedAt, image } = req.body ?? {};
    const camera = camerasFromLayout(db.layout()).find(c => c.id === cameraId);
    if (!camera) return res.status(404).json({ error: 'unknown camera' });
    if (!Number.isSafeInteger(capturedAt) || Math.abs(Date.now() - capturedAt) > 30000)
      return res.status(422).json({ error: 'check camera clock' });
    const buffer = decodeImage(image);
    if (!buffer) return res.status(422).json({ error: 'invalid frame' });
    const previous = feed.live.get(cameraId);
    if (busy.has(cameraId) || previous?.capturedAt >= capturedAt)
      return res.status(409).json({ error: 'busy or stale frame' });

    busy.add(cameraId);
    try {
      const generation = feed.live;
      const result = await vision.analyze(buffer.toString('base64'), cameraId);
      if (generation !== feed.live || Date.now() - capturedAt > 30000)
        return res.status(409).json({ error: 'expired frame' });
      const prior = previous && capturedAt - previous.capturedAt < 15000 ? previous.bays : [];
      const bays = result.bays.filter(b => camera.spaces.includes(b.space)).map(b => {
        const last = prior.find(p => p.space === b.space);
        const same = last && last.status === b.status && last.plate === b.plate;
        const repeated = result.bays.some(other => other !== b &&
          (other.space === b.space || (b.plate && other.plate === b.plate)));
        const uncertain = repeated || (!b.plate && (!b.signRead || b.confidence < .75));
        const votes = uncertain ? 0 : same ? last.votes + 1 : 1;
        return { ...b, votes, applied: { status: uncertain ? 'review' : 'pending' } };
      });
      // Resolve identified vehicles before clearing their former spaces.
      for (const bay of [...bays].sort((a, b) => Number(!!b.plate) - Number(!!a.plate))) {
        if (bay.votes < (bay.plate ? 2 : 3)) continue;
        const current = db.spaces.get(bay.space);
        if (!current || current.status_changed_at > capturedAt) continue;
        if (bay.plate) {
          const other = db.sessions.openWithPlates().find(s => s.space_id === bay.space && s.plate !== bay.plate);
          if (other) {
            bay.applied = { status: 'review' };
            continue;
          }
        }
        bay.applied = await applyBay(db, notify, bay, { source: 'live-row', detectedAt: capturedAt });
      }
      const item = feed.push({ source: 'live', cameraId, capturedAt, image: result.image,
        ms: result.ms, bays, unassigned: [], signs: result.signs });
      feed.live.set(cameraId, item);
      res.json({ cameraId, bays, ms: item.ms });
    } catch (error) {
      if (error.status === 422) return res.status(422).json({ error: error.message });
      next(error);
    } finally {
      busy.delete(cameraId);
    }
  };
}
