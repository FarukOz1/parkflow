// Client for the long-running Python vision process (vision/vision_worker.py).
//
// Starting Python + OpenCV for every photo costs ~0.5 s, so one worker process is
// started on first use and kept open. Requests are JSON lines with an id; answers
// come back in order. If the worker dies it is started again on the next call.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VISION_DIR = process.env.VISION_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../vision');
const VENV_PY = join(VISION_DIR, '.venv/bin/python');
const PYTHON = process.env.VISION_PYTHON ?? (existsSync(VENV_PY) ? VENV_PY : 'python3');

export function createVision({ python = PYTHON, cwd = VISION_DIR, timeoutMs = 60_000 } = {}) {
  let child = null;
  let ready = null;
  let nextId = 1;
  const pending = new Map();

  function fail(err) {
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); }
    pending.clear();
    child = null;
    ready = null;
  }

  function start() {
    if (ready) return ready;
    ready = new Promise((resolveReady, rejectReady) => {
      const proc = spawn(python, ['vision_worker.py'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      child = proc;
      let stderr = '';
      let started = false;
      proc.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
      proc.on('error', (e) => {
        const err = new Error(`cannot start the vision module (${python}): ${e.message}`);
        if (!started) rejectReady(err);
        fail(err);
      });
      proc.on('exit', (code) => {
        const err = new Error(`vision module stopped (exit ${code}): ${stderr.trim().split('\n').pop() ?? ''}`);
        if (!started) rejectReady(err);
        if (child === proc) fail(err);
      });
      createInterface({ input: proc.stdout }).on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.ready) { started = true; resolveReady(); return; }
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg);
        else p.reject(Object.assign(new Error(msg.error), { status: msg.status ?? 500 }));
      });
    });
    ready.catch(() => { ready = null; });
    return ready;
  }

  /** call('analyze', { image }) -> worker answer (rejects with err.status = 422 for bad input) */
  async function call(cmd, payload = {}) {
    await start();
    const id = nextId++;
    return new Promise((resolveCall, rejectCall) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectCall(new Error(`vision module timed out on ${cmd}`));
      }, timeoutMs);
      pending.set(id, { resolve: resolveCall, reject: rejectCall, timer });
      child.stdin.write(`${JSON.stringify({ id, cmd, ...payload })}\n`);
    });
  }

  return {
    call,
    readPlate: (image) => call('read_plate', { image }),
    analyze: (image, cameraId) => call('analyze', { image, cameraId }),
    renderGate: (plate, seed) => call('render_gate', { plate, seed }),
    renderCamera: (cameraId, cars, seed) => call('render_camera', { cameraId, cars, seed }),
    stop() { child?.kill(); fail(new Error('vision module stopped')); },
  };
}

/** Space cameras follow the layout: one camera per zone (row) of each level. */
export const cameraIdFor = (space) => `cam-${space.level_id}-${space.zone}`;

export function camerasFromLayout(layout) {
  const cams = new Map();
  for (const s of layout) {
    const id = cameraIdFor(s);
    if (!cams.has(id)) cams.set(id, { id, level: s.level_id, zone: s.zone, spaces: [] });
    cams.get(id).spaces.push(s.id);
  }
  return [...cams.values()];
}
