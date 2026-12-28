// ParkFlow simulation & control page. Plain browser JavaScript, no build step.
//
// The canvas is the "real world": cars drive in, stop at the gate, park, leave.
// At the gate and in the space the page asks the backend to take a (simulated)
// camera picture; the backend's REAL vision module reads it and updates the
// database. Bay colours / plates / ticks on the canvas are drawn from the
// database, so you can see what the system knows next to what really happened.
'use strict';

const API = new URL('../api', location.href).pathname;
const tokenKey = 'pf-op-token:' + API;
const DEVICE_KEY = new URLSearchParams(location.search).get('key') || 'dev-device-key';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (d = new Date()) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

let token = null;
try { token = sessionStorage.getItem(tokenKey); } catch { /* storage blocked */ }

async function http(path, { method = 'GET', body, auth = 'device' } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (auth === 'device') headers['x-device-key'] = DEVICE_KEY;
  if (auth === 'operator' && token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data;
}

// ---------------------------------------------------------------- plates
const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVYZ';
function randomPlate() {
  const r = (n) => Math.floor(Math.random() * n);
  const city = String(r(81) + 1).padStart(2, '0');
  const nl = 1 + r(3);
  const letters = Array.from({ length: nl }, () => LETTERS[r(LETTERS.length)]).join('');
  const nd = nl === 1 ? 4 : nl === 2 ? 3 + r(2) : 2 + r(2);
  const digits = Array.from({ length: nd }, () => r(10)).join('');
  return `${city} ${letters} ${digits}`;
}
const TR = /^(0[1-9]|[1-7][0-9]|8[01])([A-Z]{1,3})(\d{2,4})$/;
function normPlate(raw) {
  const m = TR.exec(String(raw).toUpperCase().replace(/[^A-Z0-9]/g, ''));
  return m ? `${m[1]} ${m[2]} ${m[3]}` : null;
}
// same made-up plate as the backend (services/spaceCamera.js guestPlate)
function guestPlate(spaceId) {
  let h = 2166136261;
  for (const c of spaceId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const letters = 'ABCDEFGHJKLMNPRSTUVYZ';
  return `${String((h % 81) + 1).padStart(2, '0')} ${letters[(h >>> 8) % letters.length]}${letters[(h >>> 13) % letters.length]} ${1000 + ((h >>> 3) % 9000)}`;
}
const CAR_COLORS = ['#2F3437', '#E8EAEA', '#B4B8BC', '#9A1E1E', '#1F4E9A', '#1E6B3A', '#C2701A', '#5A5F66', '#7A1FA0', '#0E7C86'];
const colorFor = (plate) => CAR_COLORS[[...plate].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CAR_COLORS.length];

// ---------------------------------------------------------------- tabs + health
$$('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showTab(name) {
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${name}`));
  if (name === 'db') loadDb();
  if (name === 'manual' || name === 'photo') { renderLogins(); refreshManual(); }
  try { history.replaceState(null, '', `#${name}`); } catch { /* ignore */ }
}
async function health() {
  const el = $('#health');
  try {
    await http('/health', { auth: null });
    el.className = 'health ok';
    el.lastElementChild.textContent = 'backend online';
  } catch {
    el.className = 'health bad';
    el.lastElementChild.textContent = 'backend offline — start ParkFlow';
  }
}
health();
setInterval(health, 5000);

// ================================================================= SIMULATION
const canvas = $('#lot');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const LANE_Y = 310;
const GATE_X = 120;
const LEVELS = [{ id: 'B1', x0: 170 }, { id: 'B2', x0: 670 }];
const LEVEL_W = 480;
const BAY_W = 72;
const ROW = { A: { y0: 52, y1: 202, park: 127 }, B: { y0: 418, y1: 568, park: 493 } };

function bayGeom(spaceId) {
  const [level, code] = spaceId.split('-');
  const L = LEVELS.find((l) => l.id === level);
  if (!L) return null;
  const zone = code[0];
  const i = Number(code.slice(1)) - 1;
  const x = L.x0 + 24 + i * BAY_W;
  return { x, w: BAY_W, cx: x + BAY_W / 2, y0: ROW[zone].y0, y1: ROW[zone].y1, parkY: ROW[zone].park, zone, level };
}

let system = { levels: [], cameras: [], inside: [] };   // what the database says
let systemAt = 0;
const cars = [];                                         // the simulated world
let nextCarId = 1;
let speed = 2;
let barrier = 0;                                         // 0 closed .. 1 open
let barrierOpenUntil = 0;
const flashes = [];                                      // camera flashes on the canvas
const stats = { cars: 0, gateOk: 0, gateN: 0, spaceOk: 0, spaceN: 0, linkOk: 0, linkN: 0 };

const allSpaces = () => system.levels.flatMap((l) => l.spaces);
const spaceById = (id) => allSpaces().find((s) => s.id === id);

async function pollState() {
  try {
    system = await http('/sim/state');
    systemAt = performance.now();
    syncWorld();
    fillSpaceSelects();
  } catch (e) {
    if (e.status === 401) log('err', 'Device key rejected', 'start the page with ?key=<DEVICE_KEY>');
  }
}

// Keep the world in step with changes made elsewhere (manual control, mobile app):
// a space the database calls occupied gets a parked car; a parked car whose space
// was set free by hand drives away.
const recentlyLeft = new Map();   // spaceId -> time a car drove out (its camera report may still be on the way)
function syncWorld() {
  const now = performance.now();
  for (const s of allSpaces()) {
    const car = cars.find((c) => c.spaceId === s.id && c.state !== 'gone');
    if (now - (recentlyLeft.get(s.id) ?? -1e9) < 8000) continue;
    if (s.status === 'occupied' && !car) {
      const g = bayGeom(s.id);
      if (!g) continue;
      cars.push(makeCar(s.plate || guestPlate(s.id), { spaceId: s.id, state: 'parked', x: g.cx, y: g.parkY, angle: g.zone === 'A' ? -Math.PI / 2 : Math.PI / 2, settledAt: now }));
    } else if (s.status === 'free' && car && car.state === 'parked' && now - car.settledAt > 4000) {
      driveAway(car, { silent: true });
    }
  }
}

function makeCar(plate, extra = {}) {
  return { id: nextCarId++, plate, color: colorFor(plate), x: -50, y: LANE_Y, angle: 0, path: [], state: 'toGate', settledAt: 0, ...extra };
}

function fillSpaceSelects() {
  const free = allSpaces().filter((s) => s.status === 'free' && !cars.some((c) => c.spaceId === s.id && c.state !== 'gone'));
  const sel = $('#target');
  const keep = sel.value;
  sel.innerHTML = '<option value="">Any free space</option>' + free.map((s) => `<option>${s.id}</option>`).join('');
  if (free.some((s) => s.id === keep)) sel.value = keep;
  for (const el of $$('.space-select')) {
    const v = el.value;
    el.innerHTML = allSpaces().map((s) => `<option value="${s.id}">${s.id} · ${s.status}${s.plate ? ` · ${s.plate}` : ''}</option>`).join('');
    if (v) el.value = v;
  }
}

function freeTarget(wanted) {
  const taken = new Set(cars.filter((c) => c.state !== 'gone' && c.spaceId).map((c) => c.spaceId));
  const free = allSpaces().filter((s) => s.status === 'free' && !taken.has(s.id));
  if (wanted) return free.find((s) => s.id === wanted)?.id ?? null;
  return free.length ? free[Math.floor(Math.random() * free.length)].id : null;
}

function arrive(plateRaw, wanted) {
  const plate = normPlate(plateRaw);
  if (!plate) return log('err', 'Invalid plate', `"${plateRaw}" is not a Turkish plate (e.g. 34 ABC 123)`);
  if (cars.some((c) => c.plate === plate && c.state !== 'gone')) return log('err', 'Already inside', `${plate} is already in the simulation`);
  const spaceId = freeTarget(wanted);
  if (!spaceId) return log('err', 'Car park full', wanted ? `${wanted} is not free` : 'no free space left');
  const car = makeCar(plate, { spaceId, path: [{ x: GATE_X - 30, y: LANE_Y }] });
  cars.push(car);
  stats.cars++;
  renderStats();
  log('sys', 'Car arrives', `${plate} → heading for ${spaceId}`);
}

function driveAway(car, { silent = false } = {}) {
  const g = bayGeom(car.spaceId);
  car.state = 'leaving';
  car.silent = silent;
  recentlyLeft.set(car.spaceId, performance.now());
  car.path = [{ x: g.cx, y: LANE_Y + (g.zone === 'A' ? -18 : 18) }, { x: g.cx + 40, y: LANE_Y }, { x: W + 60, y: LANE_Y }];
  car.reportAt = 1;  // tell the space camera once the car is out of the bay (after waypoint 1)
}

function leaveRandom() {
  const parked = cars.filter((c) => c.state === 'parked');
  if (!parked.length) return log('err', 'No parked car', 'nothing can leave');
  const car = parked[Math.floor(Math.random() * parked.length)];
  log('leave', 'Car leaves', `${car.plate} leaves ${car.spaceId}`);
  driveAway(car);
}

// ---- camera moments --------------------------------------------------------
async function atGate(car) {
  car.state = 'reading';
  setTag('#gate-tag', 'reading…', 'busy');
  flashes.push({ x: GATE_X, y: LANE_Y - 70, t: performance.now() });
  try {
    const r = await http('/sim/gate', { method: 'POST', body: { plate: car.plate } });
    showImage('#gate-cam', r.image);
    stats.gateN++; if (r.correct) stats.gateOk++;
    const status = { entered: 'Entered', duplicate: 'Already inside', unreadable: 'No plate found' }[r.status] ?? r.status;
    $('#gate-read').innerHTML = `<div class="plate">${esc(r.readPlate ?? '— — —')}</div>
      <div class="line">real plate ${esc(car.plate)} · ${r.correct ? '✓ read correctly' : '✗ misread'} · ${r.ms} ms · ${status}</div>`;
    setTag('#gate-tag', r.correct ? 'read ✓' : r.readPlate ? 'misread' : 'not read', r.correct ? 'ok' : 'warn');
    car.gateSessionId = r.status === 'entered' ? r.sessionId : null;
    log('gate', 'Gate camera', r.readPlate
      ? `read ${r.readPlate}${r.correct ? ' ✓' : ` ✗ (real ${car.plate}) — the space camera will cross-check`} → ${status}`
      : `could not read ${car.plate} → the space camera will register it`);
  } catch (e) {
    setTag('#gate-tag', 'error', 'bad');
    log('err', 'Gate camera', e.message);
  }
  renderStats();
  barrierOpenUntil = performance.now() + 1800 / speed;
  const g = bayGeom(car.spaceId);
  car.path = [{ x: g.cx - 34, y: LANE_Y }, { x: g.cx, y: LANE_Y + (g.zone === 'A' ? -40 : 40) }, { x: g.cx, y: g.parkY }];
  car.state = 'toSpace';
}

async function inSpace(car) {
  car.state = 'parking';
  setTag('#space-tag', 'reading…', 'busy');
  const g = bayGeom(car.spaceId);
  flashes.push({ x: g.cx, y: g.zone === 'A' ? LANE_Y - 50 : LANE_Y + 50, t: performance.now(), row: g });
  try {
    const r = await http('/sim/park', { method: 'POST', body: { plate: car.plate, spaceId: car.spaceId } });
    showImage('#space-cam', r.image);
    stats.spaceN++; if (r.correct) stats.spaceOk++;
    const a = r.applied ?? {};
    // right car in the right space = the visit opened at the gate for THIS car
    // (or, if the gate missed it, a visit opened now) is the one linked to the space
    const linked = a.spaceId === car.spaceId && (car.gateSessionId ? a.sessionId === car.gateSessionId : !!a.createdSession);
    stats.linkN++; if (linked) stats.linkOk++;
    $('#space-read').innerHTML = `<div class="plate">${esc(car.spaceId)} · ${esc(r.readPlate ?? 'plate not read')}</div>
      <div class="line">${esc(r.cameraId)} · ${r.ms} ms · ${describeApplied(a)}</div>`;
    setTag('#space-tag', linked ? 'linked ✓' : 'check', linked ? 'ok' : 'warn');
    log('space', `Space camera`, `${r.cameraId}: sign ${car.spaceId}, plate ${r.readPlate ?? '?'} → ${describeApplied(a)}`);
  } catch (e) {
    setTag('#space-tag', 'error', 'bad');
    log('err', 'Space camera', e.message);
  }
  car.state = 'parked';
  car.settledAt = performance.now();
  renderStats();
  pollState();
}

async function leftSpace(car) {
  recentlyLeft.set(car.spaceId, performance.now());
  try {
    const r = await http('/sim/leave', { method: 'POST', body: { spaceId: car.spaceId } });
    showImage('#space-cam', r.image);
    const closed = r.applied?.closed;
    $('#space-read').innerHTML = `<div class="plate">${esc(car.spaceId)} · ${r.status === 'free' ? 'free' : esc(r.status)}</div>
      <div class="line">${esc(r.cameraId)} · ${r.ms} ms · ${closed ? `visit closed, fee ₺${closed.estimatedFee}` : 'no open visit'}</div>`;
    setTag('#space-tag', 'space free', 'ok');
    log('leave', 'Space camera', `${car.spaceId} is free → ${closed ? `${car.plate} exited, fee ₺${closed.estimatedFee}` : 'no visit to close'}`);
  } catch (e) {
    log('err', 'Space camera', e.message);
  }
  recentlyLeft.set(car.spaceId, performance.now());
  pollState();
}

function describeApplied(a) {
  switch (a.status) {
    case 'parked':
      return `linked by plate${a.corrected ? ` (read ${a.plateRead}, 1 character off → matched to ${a.plate} inside)` : ''}`
        + `${a.createdSession ? ', not seen at the gate → visit opened now' : ''}${a.replacedSessionId ? ', wrong earlier match fixed' : ''}`;
    case 'unchanged': return 'already known';
    case 'occupied': return a.matched ? `plate unreadable → time-based guess ${a.matched.plate} (${a.matched.state})` : 'plate unreadable, no car waiting';
    case 'free': return a.closed ? `visit closed, fee ₺${a.closed.estimatedFee}` : 'space free';
    case 'invalid': return 'plate not valid';
    default: return a.status ?? '–';
  }
}

// ---- animation -------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt, now);
  draw(now);
  requestAnimationFrame(frame);
}

function step(dt, now) {
  barrier += ((now < barrierOpenUntil ? 1 : 0) - barrier) * Math.min(1, dt * 6 * speed);
  const queue = cars.filter((c) => c.state === 'toGate' || c.state === 'reading').sort((a, b) => b.x - a.x);
  queue.forEach((c, k) => { if (c.state === 'toGate') c.path = [{ x: GATE_X - 30 - k * 64, y: LANE_Y }]; });
  for (const car of cars) {
    if (!['toGate', 'toSpace', 'leaving'].includes(car.state)) continue;
    let budget = 150 * speed * dt;
    while (budget > 0 && car.path.length) {
      const p = car.path[0];
      const dx = p.x - car.x; const dy = p.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) car.angle = Math.atan2(dy, dx);
      if (d <= budget) {
        car.x = p.x; car.y = p.y; budget -= d;
        car.path.shift();
        if (car.state === 'leaving' && car.reportAt != null) {
          car.reportAt--;
          if (car.reportAt === 0 && !car.silent && !car.reported) { car.reported = true; leftSpace(car); }
        }
      } else {
        car.x += (dx / d) * budget; car.y += (dy / d) * budget; budget = 0;
      }
    }
    if (!car.path.length) {
      if (car.state === 'toGate' && car.x >= GATE_X - 31 && !cars.some((c) => c.state === 'reading')) atGate(car);
      else if (car.state === 'toSpace') inSpace(car);
      else if (car.state === 'leaving') car.state = 'gone';
    }
  }
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].state === 'gone') cars.splice(i, 1);
  while (flashes.length && now - flashes[0].t > 700) flashes.shift();
}

function draw(now) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#2B3330';
  ctx.fillRect(0, 0, W, H);
  // driving lane through the gate and both levels
  ctx.fillStyle = '#3A4440';
  ctx.fillRect(0, LANE_Y - 70, W, 140);
  ctx.setLineDash([22, 18]);
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 3;
  line(0, LANE_Y, W, LANE_Y);
  ctx.setLineDash([]);
  // entry gate
  ctx.fillStyle = '#9CA3AF';
  ctx.font = '700 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ENTRY →', 56, LANE_Y + 60);
  ctx.fillText('EXIT →', W - 40, LANE_Y - 18);
  ctx.fillStyle = '#555';
  ctx.fillRect(GATE_X + 8, LANE_Y + 70, 16, 16);
  ctx.save();
  ctx.translate(GATE_X + 16, LANE_Y + 76);
  ctx.rotate(-barrier * Math.PI / 2);
  for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#DC2626' : '#F3F4F6'; ctx.fillRect(-6, -20 * (i + 1), 12, 20); }
  ctx.restore();
  camIcon(GATE_X - 6, LANE_Y - 82, 'gate cam');

  for (const L of LEVELS) drawLevel(L);
  for (const f of flashes) {
    const a = 1 - (now - f.t) / 700;
    ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
    if (f.row) ctx.fillRect(f.row.level === 'B1' ? 170 : 670, f.row.y0 - 6, LEVEL_W, f.row.y1 - f.row.y0 + 12);
    else { ctx.beginPath(); ctx.arc(f.x, f.y + 40, 90 * (1.2 - a), 0, Math.PI * 2); ctx.fill(); }
  }
  for (const car of cars) drawCar(car);
}

function drawLevel(L) {
  ctx.fillStyle = 'rgba(255,255,255,.04)';
  roundRect(L.x0, 18, LEVEL_W, H - 36, 18); ctx.fill();
  ctx.fillStyle = '#E5E7EB';
  ctx.font = '800 16px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  const lv = system.levels.find((l) => l.id === L.id);
  ctx.fillText(`Floor ${L.id}`, L.x0 + 14, 40);
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#9CA3AF';
  if (lv) ctx.fillText(`${lv.freeSpaces} free / ${lv.totalSpaces}`, L.x0 + 100, 40);
  for (const zone of ['A', 'B']) {
    camIcon(L.x0 + LEVEL_W - 30, zone === 'A' ? LANE_Y - 52 : LANE_Y + 52, `cam-${L.id}-${zone}`, zone === 'B');
    for (let i = 1; i <= 6; i++) drawBay(`${L.id}-${zone}${i}`);
  }
}

function drawBay(id) {
  const g = bayGeom(id);
  const s = spaceById(id);
  const car = cars.find((c) => c.spaceId === id && c.state === 'parked');
  const occupied = s?.status === 'occupied';
  ctx.fillStyle = occupied ? 'rgba(203,213,208,.20)' : 'rgba(22,163,74,.22)';
  ctx.fillRect(g.x + 3, g.y0, g.w - 6, g.y1 - g.y0);
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.lineWidth = 2;
  line(g.x, g.y0, g.x, g.y1); line(g.x + g.w, g.y0, g.x + g.w, g.y1);
  line(g.x, g.zone === 'A' ? g.y0 : g.y1, g.x + g.w, g.zone === 'A' ? g.y0 : g.y1);
  if (!occupied) { ctx.strokeStyle = '#16A34A'; ctx.lineWidth = 2; ctx.strokeRect(g.x + 4, g.y0 + 1, g.w - 8, g.y1 - g.y0 - 2); }
  // space sign (what the space camera reads)
  const signY = g.zone === 'A' ? g.y0 - 2 : g.y1 - 16;
  ctx.fillStyle = '#0A4696';
  roundRect(g.cx - 25, signY, 50, 18, 4); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(id, g.cx, signY + 13);
  // what the database knows about this space
  const textY = g.zone === 'A' ? g.y1 - 6 : g.y0 + 14;
  if (occupied) {
    const dbPlate = s.plate;
    const ok = dbPlate && car && dbPlate === car.plate;
    const near = dbPlate && car && !ok && oneOff(dbPlate, car.plate);   // OCR: one character wrong
    // grey: the system knows the space is taken but not by whom (no space camera read yet)
    ctx.fillStyle = !dbPlate || !car ? '#6B7280' : ok ? '#16A34A' : near ? '#D97706' : '#DC2626';
    roundRect(g.x + 4, textY - 12, g.w - 8, 16, 4); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 9.5px Inter, system-ui, sans-serif';
    ctx.fillText(dbPlate ? `${ok ? '✓ ' : near ? '≈ ' : ''}${dbPlate}` : 'plate ?', g.cx, textY);
  } else {
    ctx.fillStyle = '#86EFAC';
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    ctx.fillText('FREE', g.cx, textY);
  }
}

function drawCar(car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  roundRect(-29, -16, 62, 36, 9); ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(-31, -18, 62, 36, 9); ctx.fill();
  ctx.fillStyle = 'rgba(20,30,40,.75)';
  roundRect(6, -14, 13, 28, 4); ctx.fill();           // windscreen (front = +x)
  roundRect(-24, -13, 9, 26, 3); ctx.fill();          // rear window
  ctx.fillStyle = '#FDE68A';
  ctx.fillRect(28, -15, 3, 7); ctx.fillRect(28, 8, 3, 7);
  ctx.restore();
  if (car.state !== 'parked') {                       // plate tag while driving
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    const w = ctx.measureText(car.plate).width + 12;
    ctx.fillStyle = '#fff';
    roundRect(car.x - w / 2, car.y - 46, w, 18, 5); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.fillText(car.plate, car.x, car.y - 33);
    if (car.state === 'reading' || car.state === 'parking') {
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('📷 reading…', car.x, car.y + 34);
    }
  }
}

function oneOff(a, b) {
  a = a.replace(/ /g, ''); b = b.replace(/ /g, '');
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const tail = (x, y) => x.slice(i + 1) === y.slice(i + 1) || x.slice(i + 1) === y.slice(i) || x.slice(i) === y.slice(i + 1);
  return tail(a, b);
}

function camIcon(x, y, label, below = false) {
  ctx.fillStyle = '#111827';
  roundRect(x - 11, y - 8, 22, 16, 4); ctx.fill();
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9CA3AF';
  ctx.font = '600 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, below ? y + 22 : y - 13);
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---- side panel helpers ----------------------------------------------------
function showImage(sel, b64) {
  const el = $(sel);
  if (!b64) return;
  el.innerHTML = `<img alt="camera frame" src="data:image/jpeg;base64,${b64}">`;
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
function setTag(sel, text, kind = '') { const el = $(sel); el.textContent = text; el.className = `tag ${kind}`; }
const pct = (a, n) => (n ? `${Math.round((a / n) * 100)}%` : '–');
function renderStats() {
  $('#st-cars').textContent = stats.cars;
  $('#st-gate').textContent = stats.gateN ? `${pct(stats.gateOk, stats.gateN)} (${stats.gateOk}/${stats.gateN})` : '–';
  $('#st-space').textContent = stats.spaceN ? `${pct(stats.spaceOk, stats.spaceN)} (${stats.spaceOk}/${stats.spaceN})` : '–';
  $('#st-link').textContent = stats.linkN ? `${pct(stats.linkOk, stats.linkN)} (${stats.linkOk}/${stats.linkN})` : '–';
}
function log(kind, title, text) {
  const li = document.createElement('li');
  li.innerHTML = `<time>${clock()}</time><span class="k ${kind}">${esc(title)}</span><span>${esc(text)}</span>`;
  $('#log').prepend(li);
  while ($('#log').children.length > 150) $('#log').lastElementChild.remove();
}

// ---- controls ----------------------------------------------------------------
$('#rnd').addEventListener('click', () => { $('#plate').value = randomPlate(); });
$('#arrive').addEventListener('click', () => { arrive($('#plate').value, $('#target').value); $('#plate').value = randomPlate(); });
$('#plate').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#arrive').click(); });
$('#leave').addEventListener('click', leaveRandom);
$('#scan').addEventListener('click', async (e) => {
  e.target.disabled = true;
  setTag('#space-tag', 'scanning…', 'busy');
  log('sys', 'Scan', 'all space cameras take a picture');
  try {
    const r = await http('/sim/scan', { method: 'POST' });
    for (const c of r.cameras) {
      const found = c.bays.filter((b) => b.plate);
      log('space', 'Space camera', `${c.cameraId}: ${found.length} plate(s) — ${found.map((b) => `${b.space} ${b.plate}`).join(', ') || 'no cars'} (${c.ms} ms)`);
    }
    const lastCam = r.cameras.at(-1);
    if (lastCam) showImage('#space-cam', lastCam.image);
    setTag('#space-tag', 'scan done', 'ok');
  } catch (err) { log('err', 'Scan', err.message); setTag('#space-tag', 'error', 'bad'); }
  e.target.disabled = false;
  pollState();
});
// click a camera picture to see it full size
document.addEventListener('click', (e) => {
  const img = e.target.closest('.cam img');
  if (img) { const box = document.createElement('div'); box.className = 'lightbox'; box.innerHTML = `<img alt="" src="${img.src}">`; box.onclick = () => box.remove(); document.body.append(box); }
});
$('#speed').addEventListener('change', (e) => { speed = Number(e.target.value); });
$('#clear-log').addEventListener('click', () => { $('#log').innerHTML = ''; });
$('#reset').addEventListener('click', async () => {
  if (!confirm('Empty the database and start the demo car park again?')) return;
  try {
    await http('/sim/reset', { method: 'POST', body: { busy: true } });
    cars.length = 0;
    Object.keys(stats).forEach((k) => { stats[k] = 0; });
    renderStats();
    token = null;
    try { sessionStorage.removeItem(tokenKey); } catch { /* ignore */ }
    log('sys', 'Reset', 'database emptied, demo car park recreated');
    await pollState();
  } catch (e) { log('err', 'Reset', e.message); }
});

let autoTimer = null;
$('#auto').addEventListener('change', (e) => {
  clearInterval(autoTimer);
  if (!e.target.checked) return;
  const tick = () => {
    const free = allSpaces().filter((s) => s.status === 'free').length;
    const parked = cars.filter((c) => c.state === 'parked').length;
    const busy = cars.filter((c) => ['toGate', 'reading', 'toSpace', 'parking'].includes(c.state)).length;
    if (busy < 3 && free > 3 && (Math.random() < 0.65 || parked < 4)) arrive(randomPlate());
    else if (parked) leaveRandom();
  };
  tick();
  autoTimer = setInterval(tick, 5200 / speed);
});

$('#plate').value = '34 ABC 123';
pollState();
setInterval(pollState, 2000);
requestAnimationFrame(frame);

// ================================================================= OPERATOR LOGIN
function renderLogins() {
  for (const slot of $$('.login-slot')) {
    slot.innerHTML = '';
    if (token) {
      slot.innerHTML = `<div class="note ok">Signed in as operator · <a href="#" class="signout">sign out</a></div>`;
      $('.signout', slot).addEventListener('click', (e) => { e.preventDefault(); token = null; try { sessionStorage.removeItem(tokenKey); } catch { /* ignore */ } renderLogins(); });
      continue;
    }
    const form = $('#login-tpl').content.firstElementChild.cloneNode(true);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      try {
        const r = await http('/auth/login', { method: 'POST', auth: null, body: { email: fd.get('email'), password: fd.get('password') } });
        if (r.user?.role !== 'operator') throw new Error('this account is not an operator');
        token = r.token;
        try { sessionStorage.setItem(tokenKey, token); } catch { /* ignore */ }
        renderLogins();
        refreshManual();
      } catch (err) { $('.err', form).textContent = err.message; }
    });
    slot.append(form);
  }
}
async function op(path, body) {
  if (!token) throw new Error('sign in as operator first');
  try {
    return await http(path, { method: body ? 'POST' : 'GET', body, auth: 'operator' });
  } catch (e) {
    if (e.status === 401 || e.status === 403) { token = null; renderLogins(); }
    throw e;
  }
}

// ================================================================= PHOTO
const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) analyzePhoto(e.dataTransfer.files[0]); });
$('#file').addEventListener('change', (e) => { if (e.target.files[0]) analyzePhoto(e.target.files[0]); e.target.value = ''; });

async function analyzePhoto(file) {
  if (!token) { setTag('#photo-tag', 'sign in first', 'bad'); return; }
  const image = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  setTag('#photo-tag', 'reading…', 'busy');
  $('#photo-img').innerHTML = `<img alt="uploaded photo" src="${image}">`;
  $('#photo-table').innerHTML = '';
  $('#photo-unassigned').innerHTML = '';
  try {
    const r = await op('/operator/space-photo', { image, cameraId: $('#photo-cam').value || null, apply: $('#photo-apply').checked });
    showImage('#photo-img', r.image);
    const nPlates = r.bays.filter((b) => b.plate).length + r.unassigned.length;
    setTag('#photo-tag', `${r.signs} space sign(s) · ${nPlates} plate(s) · ${r.ms} ms`, nPlates || r.bays.length ? 'ok' : 'warn');
    if (r.bays.length) {
      $('#photo-table').innerHTML = `<tr><th>Space</th><th>Camera saw</th><th>System</th></tr>` + r.bays.map((b) => `
        <tr><td><b>${esc(b.space)}</b></td>
        <td>${b.status === 'free' ? 'free' : esc(b.plate ?? 'car, plate unreadable')}</td>
        <td>${b.applied ? esc(b.applied.status === 'unknown-space' ? 'no such space in this car park' : describeApplied(b.applied)) : '<span class="muted">not applied</span>'}</td></tr>`).join('');
    }
    if (r.unassigned.length) {
      const choices = (u) => allSpaces().filter((s) => s.status === 'free' && (!u.spaceCode || s.id.endsWith(`-${u.spaceCode}`)));
      $('#photo-unassigned').innerHTML = '<div class="unassigned">' + r.unassigned.map((u, i) => `
        <div class="muted">${u.spaceCode ? `Detected in ${esc(u.spaceCode)}. Confirm the level.` : 'Choose the parking space.'}</div>
        <div class="row"><b style="min-width:110px">${esc(u.plate)}</b>
        <select id="ua-${i}">${choices(u).map((s) => `<option>${esc(s.id)}</option>`).join('')}</select>
        <button class="primary small" data-plate="${esc(u.plate)}" data-sel="ua-${i}" ${choices(u).length ? '' : 'disabled'}>${choices(u).length ? 'Assign' : 'No matching free space'}</button>
        <button class="soft small" data-entry="${esc(u.plate)}">Only register entry</button></div>`).join('') + '</div>';
      $$('#photo-unassigned button[data-plate]').forEach((b) => b.addEventListener('click', async () => {
        try {
          const a = await op('/operator/manual/park', { plate: b.dataset.plate, spaceId: $(`#${b.dataset.sel}`).value });
          b.closest('.row').innerHTML = `<span class="note ok">✓ ${esc(a.plate)} → ${esc(a.spaceId)} (${esc(describeApplied(a))})</span>`;
          pollState();
        } catch (e) { alert(e.message); }
      }));
      $$('#photo-unassigned button[data-entry]').forEach((b) => b.addEventListener('click', async () => {
        try {
          const a = await op('/operator/manual/entry', { plate: b.dataset.entry });
          b.closest('.row').innerHTML = `<span class="note ok">✓ ${esc(a.plate)}: ${esc(a.status)}</span>`;
        } catch (e) { alert(e.message); }
      }));
    }
    if (!r.bays.length && !r.unassigned.length) {
      $('#photo-unassigned').innerHTML = '<div class="unassigned">No space sign and no plate found. Try a sharper photo, or use <b>Manual control</b>.</div>';
    }
    pollState();
  } catch (e) {
    setTag('#photo-tag', 'error', 'bad');
    $('#photo-unassigned').innerHTML = `<div class="unassigned">${esc(e.message)}</div>`;
  }
}

async function download(path, name) {
  const res = await fetch(API + path, { headers: { 'x-device-key': DEVICE_KEY } });
  if (!res.ok) return alert(`Could not create the image (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
$('#sample-cam').addEventListener('click', () => {
  const cam = $('#photo-cam').value || 'cam-B2-A';
  download(`/sim/camera/${cam}.jpg`, `${cam}.jpg`);
});
$('#sample-gate').addEventListener('click', () => {
  const p = normPlate($('#plate').value) || '34 ABC 123';
  download(`/sim/gate-image.jpg?plate=${encodeURIComponent(p)}`, `gate_${p.replace(/ /g, '')}.jpg`);
});
(async function fillCams() {
  try {
    const s = await http('/sim/state');
    $('#photo-cam').innerHTML += s.cameras.map((c) => `<option value="${c.id}">${c.id} (${c.spaces[0]}…${c.spaces.at(-1)})</option>`).join('');
  } catch { /* backend offline: filled on reload */ }
})();

// ================================================================= MANUAL
$$('.mform').forEach((form) => form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  const msg = $('#manual-msg');
  try {
    const r = await op(`/operator/manual/${form.dataset.action}`, body);
    msg.className = 'note ok';
    msg.textContent = `✓ ${manualText(form.dataset.action, r)}`;
    form.querySelector('input')?.select();
    refreshManual();
    pollState();
  } catch (err) {
    msg.className = 'note bad';
    msg.textContent = `✗ ${err.message}`;
  }
}));
function manualText(action, r) {
  if (action === 'entry') return `${r.plate}: ${r.status === 'entered' ? 'entry registered' : r.status === 'duplicate' ? 'already inside' : r.status}${r.registered ? ' (registered driver notified)' : ''}`;
  if (action === 'park') return `${r.plate} → ${r.spaceId}: ${describeApplied(r)}${r.movedFrom ? `, moved from ${r.movedFrom}` : ''}`;
  if (action === 'exit') return `${r.plate} exited${r.spaceId ? ` from ${r.spaceId}` : ''}, fee ₺${r.estimatedFee}`;
  return `${r.spaceId}: ${describeApplied(r)}`;
}

async function refreshManual() {
  if (!token || !$('#tab-manual').classList.contains('on')) return;
  try {
    const [map, actions] = await Promise.all([op('/operator/map'), op('/operator/actions')]);
    $('#map').innerHTML = map.map((l) => `<div class="level"><div class="level-head"><span>${esc(l.name)}</span><span class="muted">${l.freeSpaces} free / ${l.totalSpaces}</span></div>
      ${['A', 'B'].map((z) => `<div class="bays">${l.spaces.filter((s) => s.zone === z).map((s) => `
        <div class="bay ${s.status}${s.plate ? ' linked' : ''}" data-space="${s.id}" data-plate="${esc(s.plate ?? '')}" title="${s.matchedBy ? `linked by ${s.matchedBy}` : ''}">
          <b>${esc(s.code)}</b><small>${s.status === 'free' ? 'free' : esc(s.plate ?? 'unknown car')}</small>
          ${s.matchedBy ? `<small class="muted">${esc(s.matchedBy)}</small>` : ''}</div>`).join('')}</div>`).join('')}</div>`).join('');
    $$('#map .bay').forEach((b) => b.addEventListener('click', () => {
      $$('.mform .space-select').forEach((sel) => { sel.value = b.dataset.space; });
      if (b.dataset.plate) $$('.mform input[name=plate]').forEach((i) => { i.value = b.dataset.plate; });
    }));
    $('#actions').innerHTML = '<tr><th>Time</th><th>Action</th><th>Plate</th><th>Space</th><th>Result</th><th>By</th></tr>'
      + actions.map((a) => `<tr><td>${clock(new Date(a.at))}</td><td><b>${esc(a.action)}</b></td><td>${esc(a.plate ?? '')}</td>
        <td>${esc(a.spaceId ?? '')}</td><td>${esc(a.detail ?? '')}</td><td>${esc(a.by ?? '')}</td></tr>`).join('');
  } catch { /* shown by the login slot */ }
}
setInterval(refreshManual, 3000);

// ================================================================= DATABASE
$('#db-refresh').addEventListener('click', loadDb);
async function loadDb() {
  try {
    const tables = await http('/sim/db');
    $('#db-chips').innerHTML = tables.map((t) => `<a href="#t-${t.name}">${esc(t.name)}<b>${t.count}</b></a>`).join('');
    $('#db-tables').innerHTML = tables.map((t) => `<div class="panel" id="t-${t.name}">
      <div class="panel-head"><h3>${esc(t.name)}</h3><span class="muted">${t.count} rows · latest ${t.rows.length}</span></div>
      <div class="db-table"><table class="table"><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>
      ${t.rows.map((r) => `<tr>${t.columns.map((c) => cell(c, r[c])).join('')}</tr>`).join('') || `<tr><td colspan="${t.columns.length}" class="muted">empty</td></tr>`}
      </table></div></div>`).join('');
  } catch (e) {
    $('#db-tables').innerHTML = `<div class="panel">${esc(e.message)}</div>`;
  }
}
function cell(col, v) {
  if (v == null) return '<td class="null">NULL</td>';
  if (/(_time|_at)$/.test(col) && typeof v === 'number' && v > 1e12) return `<td title="${v}">${new Date(v).toLocaleString()}</td>`;
  const s = String(v);
  return `<td>${esc(s.length > 60 ? `${s.slice(0, 57)}…` : s)}</td>`;
}

const start = location.hash.slice(1);
if (['sim', 'photo', 'manual', 'db'].includes(start)) showTab(start);
