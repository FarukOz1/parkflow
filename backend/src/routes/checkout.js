import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { requireDevice, requireOperator, requireUser } from '../services/auth.js';
import { canLookup } from './auth.js';
import { estimateFee } from '../services/fee.js';
import { normalizePlate } from '../services/plate.js';

export function receipt(row) {
  if (!row) return null;
  return {
    status: row.status,
    provider: row.provider,
    reference: row.reference,
    amount: row.amount_minor / 100,
    currency: row.currency,
    at: row.attempted_at,
    gateUntil: row.valid_until,
    passedAt: row.passed_at,
  };
}

// The sandbox never sends a charge or a physical relay command.
function sandboxPayment(amountMinor, currency, decline) {
  return {
    provider: 'sandbox',
    reference: randomUUID(),
    amountMinor,
    currency,
    status: decline ? 'declined' : 'paid',
    at: Date.now(),
  };
}

export function checkoutRouter(db) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (process.env.NODE_ENV === 'production') return res.status(503).json({ error: 'Sandbox disabled' });
    next();
  });

  router.post('/pay', requireUser, (req, res) => {
    const { sessionId, plate, amount, outcome } = req.body ?? {};
    const user = db.users.get(req.userId);
    const normalized = normalizePlate(plate);
    if (!normalized || !['approve', 'decline'].includes(outcome)) {
      return res.status(422).json({ error: 'Invalid payment request' });
    }
    const visit = db.sessions.activeForUser(req.userId, canLookup(user) ? normalized : null);
    if (!visit || visit.id !== sessionId || visit.plate !== normalized || user?.role !== 'driver') {
      return res.status(404).json({ error: 'Visit unavailable' });
    }
    const previous = db.checkout.get(visit.id);
    if (previous?.status === 'paid') return res.json(receipt(previous));
    if (visit.state !== 'PARKED' || !visit.parked_time) {
      return res.status(409).json({ error: 'Confirm parking before payment' });
    }
    const tariff = db.tariffs.forFacility(visit.facility_id);
    const minor = Math.round(estimateFee(visit.parked_time, Date.now(), tariff) * 100);
    if (amount !== minor / 100) return res.status(409).json({ error: 'Fee changed. Review the new amount.' });
    db.checkout.record(visit.id, sandboxPayment(minor, tariff.currency, outcome === 'decline'));
    return res.json(receipt(db.checkout.get(visit.id)));
  });

  function open(req, res) {
    const raw = req.body?.plate;
    const plate = normalizePlate(raw);
    if (!plate || raw.toUpperCase().replace(/[ -]/g, '') !== plate.replaceAll(' ', '')) {
      return res.status(422).json({ error: 'Invalid plate' });
    }
    const visit = db.sessions.openWithPlates().find((s) => s.plate === plate);
    if (!visit) return res.status(404).json({ error: 'No active visit for this plate' });
    const payment = db.checkout.get(visit.id);
    if (payment?.status !== 'paid' || payment.passed_at) {
      return res.status(409).json({ error: 'Barrier closed. Payment required.' });
    }
    const now = Date.now();
    if (payment.valid_until <= now) {
      db.checkout.authorize(visit.id, randomUUID(), now + 30000);
      db.actions.insert({ userId: req.userId ?? null, action: 'gate-open', plate, detail: 'Sandbox' });
    }
    const grant = db.checkout.get(visit.id);
    res.json({ status: 'open', plate, ticket: grant.gate_ticket, expires: grant.valid_until });
  }

  function passage(req, res) {
    const { ticket, plate } = req.body ?? {};
    const payment = typeof ticket === 'string' && db.checkout.byTicket(ticket);
    if (!payment || payment.status !== 'paid') return res.status(404).json({ error: 'Unknown ticket' });
    if (payment.plate !== plate) return res.status(409).json({ error: 'Plate mismatch' });
    if (payment.passed_at) return res.json({ status: 'closed', receipt: receipt(payment) });
    const now = Date.now();
    const visit = db.sessions.openWithPlates().find((s) => s.id === payment.session_id);
    if (!visit || plate !== visit.plate || now >= payment.valid_until) {
      return res.status(409).json({ error: 'Plate mismatch or expired ticket. Check the barrier again.' });
    }
    db.transaction(() => {
      if (visit.space_id && db.sessions.openBySpace(visit.space_id)?.id === visit.id) {
        db.spaces.updateStatus(visit.space_id, 'free', null, now);
        db.events.insert({ spaceId: visit.space_id, status: 'free', detectedAt: now, confidence: null });
      }
      db.sessions.close(visit.id, now, payment.amount_minor / 100);
      db.checkout.passed(visit.id, now);
      db.actions.insert({ userId: req.userId ?? null, action: 'gate-pass', plate, detail: 'Sandbox' });
    });
    res.json({ status: 'closed', receipt: receipt(db.checkout.get(visit.id)) });
  }

  for (const [path, handler] of [
    ['open', open],
    ['pass', passage],
  ]) {
    router.post('/operator/' + path, requireOperator(db), handler);
    router.post('/device/' + path, requireDevice, handler);
  }
  return router;
}
