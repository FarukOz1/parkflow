import { liveRows } from './services/liveRows.js';
import { requireDevice } from './services/auth.js';
import { checkoutRouter } from './routes/checkout.js';
import express from 'express';
import cors from 'cors';
import { eventsRouter } from './routes/events.js';
import { levelsRouter } from './routes/levels.js';
import { sessionsRouter } from './routes/sessions.js';
import { authRouter } from './routes/auth.js';
import { meRouter } from './routes/me.js';
import { operatorRouter } from './routes/operator.js';
import { createNotifier } from './services/notify.js';
import { createGateFeed } from './services/gateFeed.js';
import { readPlateFromImage } from './services/plateReader.js';
import { createVision } from './services/vision.js';
import { createSpaceFeed } from './services/spaceCamera.js';
import { simRouter } from './routes/sim.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '../public');

export function createApp(db, {
  notify = createNotifier(db), gate = createGateFeed(), readPlate = readPlateFromImage,
  vision = createVision(), spaceFeed = createSpaceFeed(),
} = {}) {
  const app = express();
  app.use(cors());
  // photos (entry camera snapshots, operator uploads) need a bigger body limit
  app.use(['/api/events/row-frame', '/api/events/entry', '/api/events/gate-frame', '/api/operator/entry-photo', '/api/operator/space-photo', '/api/me/plate-scan'],
    express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(db));
  app.use('/api/me', meRouter(db, { readPlate }));
  app.post('/api/events/row-frame', requireDevice, liveRows(db, notify, vision, spaceFeed));
  app.use('/api/events', eventsRouter(db, notify, gate));
  app.use('/api/levels', levelsRouter(db));
  app.use('/api/checkout', checkoutRouter(db));
  app.use('/api/sessions', sessionsRouter(db));
  app.use('/api/operator', operatorRouter(db, { notify, gate, readPlate, vision, spaceFeed }));
  app.use('/api/sim', simRouter(db, { notify, gate, vision, spaceFeed }));

  // Simulation + control page (plain HTML, no build step): http://localhost:3000/sim
  // Only expose Three's browser modules, not the dependency tree.
  app.use('/parking3d/three', express.static(join(PUBLIC_DIR, '../node_modules/three/build')));
  app.use('/parking3d', express.static(join(PUBLIC_DIR, 'parking3d')));
  app.use('/sim', express.static(join(PUBLIC_DIR, 'sim')));
  app.get('/', (_req, res) => res.redirect('/sim/'));

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });
  return app;
}
