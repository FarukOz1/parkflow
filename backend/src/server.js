import { createDb } from './db/index.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';
import { scheduleRetention } from './services/privacy.js';

const db = createDb();
if (!db.facilities.first()) seed(db); // first run: create the demo car park

scheduleRetention(db); // KVKK: anonymise old plate data every hour

const port = Number(process.env.PORT ?? 3000);
createApp(db).listen(port, '0.0.0.0', () => {
  console.log(`ParkFlow API listening on http://localhost:${port}/api`);
});
