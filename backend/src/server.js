import { createNetwork } from './network.js';
import { cityRouter } from './routes/city.js';
import { createIspark } from './services/ispark.js';
import { startForecasts } from './services/forecastCollector.js';

const source = createIspark();
const app = createNetwork(process.env.DB_FILE, cityRouter(source, startForecasts(source)));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, '0.0.0.0', () => {
  console.log(`ParkFlow API listening on http://localhost:${port}/api`);
});
