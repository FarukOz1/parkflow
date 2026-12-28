import { cityRouter } from './routes/city.js';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { createApp } from './app.js';
import { createDb } from './db/index.js';
import { seed } from './db/seed.js';
import { scheduleRetention } from './services/privacy.js';

// Illustrative dedicated bays on the two demo plans, not live charger telemetry.
const sites = [
  {
    id: 'mall',
    name: 'ParkFlow Demo AVM',
    ramp: 'west',
    lift: 'east',
    dedicated: { 'B2-A6': 'accessible', 'B2-B3': 'ev' },
  },
  {
    id: 'metro',
    name: 'Metro P+R Demo',
    ramp: 'east',
    lift: 'west',
    dedicated: { 'B2-A1': 'accessible', 'B2-B3': 'ev' },
  },
];

export function createNetwork(file = process.env.DB_FILE, city = cityRouter()) {
  const network = express();
  network.use(city);
  const lots = sites.map((site, index) => {
    let path = file;
    if (index && file !== ':memory:') {
      const base = file || fileURLToPath(new URL('../parkflow.db', import.meta.url));
      path = base + '.' + site.id + '.db';
    }
    const db = createDb(path);
    if (!db.facilities.first()) seed(db, { name: site.name });
    scheduleRetention(db);
    const app = createApp(db);
    app.locals.site = site;
    return { site, db, app };
  });
  network.get('/api/sites', cors(), (_req, res) => {
    res.json(
      lots.map(({ site, db }) => {
        const levels = db.levels.listWithCounts();
        return {
          ...site,
          name: db.facilities.first().name,
          free: levels.reduce((n, l) => n + (l.free_spaces ?? 0), 0),
          total: levels.reduce((n, l) => n + l.total_spaces, 0),
        };
      }),
    );
  });
  for (const { app, site } of lots) network.use('/sites/' + site.id, app);
  network.use('/sites', (_req, res) => res.status(404).json({ error: 'Unknown car park' }));
  network.use(lots[0].app);
  return network;
}
