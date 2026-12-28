import { guidance } from '../services/guidance.js';
// Levels and spaces for the Home, Availability and Map screens (FR4, FR5).
import { Router } from 'express';
import { publicTariff } from '../services/fee.js';

export function levelsRouter(db) {
  const router = Router();

  router.get('/guidance', (req, res) => {
    res.set('Cache-Control', 'no-store').json(guidance(db, req.app.locals.site, req.query));
  });

  router.get('/', (_req, res) => {
    res.json(db.levels.listWithCounts().map((l) => ({
      id: l.id,
      name: l.name,
      totalSpaces: l.total_spaces,
      freeSpaces: l.free_spaces ?? 0,
    })));
  });

  // Public tariff for the apps (no login needed, like the sign at the entrance).
  router.get('/tariff', (_req, res) => res.json(publicTariff(db.tariffs.forFacility(db.facilities.first().id))));

  router.get('/:id/spaces', (req, res) => {
    const level = db.levels.get(req.params.id);
    if (!level) return res.status(404).json({ error: 'level not found' });
    res.json({
      level: { id: level.id, name: level.name },
      spaces: db.spaces.byLevel(level.id).map((s) => ({
        id: s.id,
        code: s.code,
        zone: s.zone,
        status: s.status,
        updatedAt: s.status_changed_at ? new Date(s.status_changed_at).toISOString() : null,
      })),
    });
  });

  return router;
}
