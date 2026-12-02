// Shared setup for the evaluation scripts: a real API server on an in-memory
// database, so evaluations never touch the demo data.
import { createDb } from '../src/db/index.js';
import { seed } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

export async function startServer() {
  const db = createDb(':memory:');
  seed(db, { randomOccupancy: false });
  const server = createApp(db, { notify: async () => {} }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const device = { 'content-type': 'application/json', 'x-device-key': process.env.DEVICE_KEY ?? 'dev-device-key' };
  const post = async (path, body) =>
    (await fetch(base + path, { method: 'POST', headers: device, body: JSON.stringify(body) })).json();
  const get = async (path) => (await fetch(base + path)).json();
  return { db, base, post, get, close: () => server.close() };
}

// Small seeded PRNG so every run of a scenario is reproducible.
export function rng(seed = 1) {
  let s = seed >>> 0;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return {
    next,
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    normal: (mean, sd) => mean + sd * Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next()),
  };
}
