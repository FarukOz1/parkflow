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

export function createApp(db, { notify = createNotifier(db), gate = createGateFeed(), readPlate = readPlateFromImage } = {}) {
  const app = express();
  app.use(cors());
  // photos (entry camera snapshots, operator uploads) need a bigger body limit
  app.use(['/api/events/entry', '/api/events/gate-frame', '/api/operator/entry-photo', '/api/me/plate-scan'], express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(db));
  app.use('/api/me', meRouter(db, { readPlate }));
  app.use('/api/events', eventsRouter(db, notify, gate));
  app.use('/api/levels', levelsRouter(db));
  app.use('/api/sessions', sessionsRouter(db));
  app.use('/api/operator', operatorRouter(db, { notify, gate, readPlate }));

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });
  return app;
}
