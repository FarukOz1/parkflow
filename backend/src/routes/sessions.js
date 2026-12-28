// Driver's own parking sessions (FR6, FR7, FR9) and the one-tap confirmation (WP4).
import { receipt } from './checkout.js';
import { canLookup } from './auth.js';
import { normalizePlate } from '../services/plate.js';
import { Router } from 'express';
import { requireUser } from '../services/auth.js';
import { feeDetails, publicTariff } from '../services/fee.js';

export function sessionsRouter(db) {
  const router = Router();
  router.use(requireUser);

  router.get('/active', (req, res) => {
    return sendActive(res, db.sessions.activeForUser(req.userId));
  });

  // Demo lookup never claims the vehicle or grants access to previous visits.
  router.post('/lookup', (req, res) => {
    const user = db.users.get(req.userId);
    if (!canLookup(user)) {
      return res.status(403).json({ error: 'Plate lookup is only available in the demo.' });
    }
    const raw = req.body?.plate;
    const plate = typeof raw === 'string' && /^[0-9]{2}[A-Z]{1,3}[0-9]{2,4}$/i.test(raw.replace(/[ -]/g, ''))
      ? normalizePlate(raw) : null;
    if (!plate) return res.status(422).json({ error: 'Enter a valid Turkish plate.' });
    return sendActive(res, db.sessions.activeForUser(req.userId, plate));
  });

  function sendActive(res, s) {
    if (!s) return res.json({ session: null });
    const tariff = db.tariffs.forFacility(s.facility_id);
    const now = Date.now();
    // the fee clock starts when the car is parked in a space, not at the gate
    const payment = receipt(db.checkout.get(s.id));
    const paid = payment?.status === 'paid';
    const parked = s.parked_time != null && (s.space_id != null || payment != null || (db.barrierMode && s.state === 'PARKED'));
    const f = parked ? feeDetails(s.parked_time, now, tariff) : null;
    res.json({
      session: {
        id: s.id,
        plate: s.plate,
        state: s.state,
        space: s.space_id ? { id: s.space_id, code: s.space_code, zone: s.zone, levelId: s.level_id, levelName: s.level_name } : null,
        entryTime: new Date(s.entry_time).toISOString(),
        parkedTime: parked ? new Date(s.parked_time).toISOString() : null,
        durationMinutes: parked ? f.minutes : 0,
        payment, sandbox: process.env.NODE_ENV !== 'production',
        estimatedFee: paid ? payment.amount : parked ? f.fee : null,
        feeBand: f?.band ?? null,
        nextFee: f?.nextFee ?? null,
        nextFeeAt: !paid && f?.nextAt ? new Date(f.nextAt).toISOString() : null,
        currency: paid ? payment.currency : tariff.currency,
        tariff: publicTariff(tariff),
      },
    });
  }

  router.get('/history', (req, res) => {
    res.json(db.sessions.historyForUser(req.userId).map((s) => ({
      id: s.id,
      plate: s.plate,
      space: s.space_code ? `${s.level_id} · ${s.space_code}` : null,
      entryTime: new Date(s.entry_time).toISOString(),
      exitTime: s.exit_time ? new Date(s.exit_time).toISOString() : null,
      payment: receipt(db.checkout.get(s.id)), estimatedFee: s.estimated_fee,
    })));
  });

  // Driver confirms (or corrects) the space of an UNCONFIRMED session with one tap.
  router.post('/:id/confirm', (req, res) => {
    const s = db.sessions.activeForUser(req.userId);
    if (!s || String(s.id) !== req.params.id) return res.status(404).json({ error: 'session not found' });
    if (db.checkout.get(s.id)) return res.status(409).json({ error: 'Checkout already started' });
    const spaceId = req.body?.spaceId ?? s.space_id;
    if (!db.spaces.get(spaceId)) return res.status(422).json({ error: 'unknown space' });
    db.sessions.confirm(s.id, spaceId);
    res.json({ ok: true });
  });

  return router;
}
