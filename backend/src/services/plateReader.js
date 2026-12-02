// Runs the Python plate reader (vision/read_plate_cli.py) on an uploaded photo.
// The backend stays JavaScript; OCR lives in the vision module (report §4.1).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VISION_DIR = process.env.VISION_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../vision');
const VENV_PY = join(VISION_DIR, '.venv/bin/python');
const PYTHON = process.env.VISION_PYTHON ?? (existsSync(VENV_PY) ? VENV_PY : 'python3');

/** @returns {Promise<{plate:string|null, ms:number, image:string}>} image = base64 JPEG with the plate boxed */
export function readPlateFromImage(buffer, { timeoutMs = 30_000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(PYTHON, ['read_plate_cli.py'], { cwd: VISION_DIR });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('plate reader timed out')); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`cannot start plate reader (${PYTHON}): ${e.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let parsed = null;
      try { parsed = JSON.parse(out.trim().split('\n').pop()); } catch { /* handled below */ }
      if (code === 2 && parsed?.error) return reject(Object.assign(new Error(parsed.error), { status: 422 }));
      if (code !== 0 || !parsed) return reject(new Error(`plate reader failed: ${err.trim().split('\n').pop() || `exit ${code}`}`));
      resolvePromise(parsed);
    });
    child.stdin.end(buffer);
  });
}
