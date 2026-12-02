// Driver's own parking sessions (FR6, FR7, FR9) and the one-tap confirmation (WP4).
import { Router } from 'express';
import { requireUser } from '../services/auth.js';
import { estimateFee } from '../services/fee.js';

export function sessionsRouter(db) {
  const router = Router();
  router.use(requireUser);

  router.get('/active', (req, res) => {
    const s = db.sessions.activeForUser(req.userId);
    if (!s) return res.json({ session: null });
    const tariff = db.tariffs.forFacility(s.facility_id);
    const now = Date.now();
    res.json({
      session: {
        id: s.id,
        plate: s.plate,
        state: s.state,
        space: s.space_id ? { id: s.space_id, code: s.space_code, zone: s.zone, levelId: s.level_id, levelName: s.level_name } : null,
        entryTime: new Date(s.entry_time).toISOString(),
        durationMinutes: Math.floor((now - s.entry_time) / 60_000),
        estimatedFee: estimateFee(s.entry_time, now, tariff),
        currency: tariff.currency,
      },
    });
  });

  router.get('/history', (req, res) => {
    res.json(db.sessions.historyForUser(req.userId).map((s) => ({
      id: s.id,
      plate: s.plate,
      space: s.space_code ? `${s.level_id} · ${s.space_code}` : null,
      entryTime: new Date(s.entry_time).toISOString(),
      exitTime: s.exit_time ? new Date(s.exit_time).toISOString() : null,
      estimatedFee: s.estimated_fee,
    })));
  });

  // Driver confirms (or corrects) the space of an UNCONFIRMED session with one tap.
  router.post('/:id/confirm', (req, res) => {
    const s = db.sessions.activeForUser(req.userId);
    if (!s || String(s.id) !== req.params.id) return res.status(404).json({ error: 'session not found' });
    const spaceId = req.body?.spaceId ?? s.space_id;
    if (!db.spaces.get(spaceId)) return res.status(422).json({ error: 'unknown space' });
    db.sessions.confirm(s.id, spaceId);
    res.json({ ok: true });
  });

  return router;
}
