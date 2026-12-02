// Levels and spaces for the Home, Availability and Map screens (FR4, FR5).
import { Router } from 'express';

export function levelsRouter(db) {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(db.levels.listWithCounts().map((l) => ({
      id: l.id,
      name: l.name,
      totalSpaces: l.total_spaces,
      freeSpaces: l.free_spaces ?? 0,
    })));
  });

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
