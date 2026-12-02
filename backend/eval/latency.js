// Latency from a space status change to the app (objective O4, NFR1: <= 5 s).
//
//   npm run eval:latency
//
// Measures the backend part (event POST -> visible in GET /levels/:id/spaces)
// for many events, then adds the app's polling interval (4 s, see
// mobile/src/hooks/usePolling.js) to get the worst case the driver can see.
// The vision part (smoothing: 5 frames x every 5th frame) is measured separately
// by vision/ml/eval_video.py ("mean_detection_delay_s").
import { parseArgs } from 'node:util';
import { startServer } from './harness.js';

const { values } = parseArgs({ options: { n: { type: 'string', default: '200' }, poll: { type: 'string', default: '4000' } } });
const N = +values.n;
const POLL_MS = +values.poll;

const api = await startServer();
const spaces = api.db.spaces.byLevel('B1').map((s) => s.id);
const samples = [];
for (let i = 0; i < N; i++) {
  const spaceId = spaces[i % spaces.length];
  const status = api.db.spaces.get(spaceId).status === 'free' ? 'occupied' : 'free';
  const t0 = performance.now();
  await api.post('/events/occupancy', { spaceId, status, confidence: 0.9 });
  for (;;) {
    const { spaces: list } = await api.get('/levels/B1/spaces');
    if (list.find((s) => s.id === spaceId).status === status) break;
  }
  samples.push(performance.now() - t0);
}
api.close();

samples.sort((a, b) => a - b);
const pct = (p) => samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))];
const backendP95 = pct(95);
const worst = backendP95 + POLL_MS;
console.table({
  'backend median (ms)': +pct(50).toFixed(1),
  'backend p95 (ms)': +backendP95.toFixed(1),
  'app polling interval (ms)': POLL_MS,
  'average app latency (ms)': +(pct(50) + POLL_MS / 2).toFixed(0),
  'worst-case app latency (ms)': +worst.toFixed(0),
  'O4 ≤ 5000 ms': worst <= 5000 ? 'yes' : 'NO',
});
