// Turns a space-camera analysis ("B2-A3: 34 ABC 123", "B2-A4: free") into
// parking records, and keeps the last analysed images for the operator panel.
//
// KVKK (NFR4): like the gate snapshots, images live in memory only (last `max`).
import { freeSpace, occupyUnknown, parkByPlate } from './parking.js';

/**
 * Applies one bay of a vision result.
 * @param {{space:string, status:'free'|'occupied', plate:string|null, confidence:number}} bay
 */
export async function applyBay(db, notify, bay, { source, detectedAt = Date.now() }) {
  const space = db.spaces.get(bay.space);
  if (!space) return { status: 'unknown-space' };
  if (bay.status === 'occupied' && bay.plate) {
    return parkByPlate(db, notify, { spaceId: bay.space, plate: bay.plate, detectedAt, confidence: bay.confidence, source });
  }
  if (bay.status === 'occupied') {
    // a car without a readable plate: same as a top-down camera (time-based guess)
    return occupyUnknown(db, notify, { guess: source !== 'live-row', spaceId: bay.space, detectedAt, confidence: bay.confidence });
  }
  return freeSpace(db, notify, { spaceId: bay.space, detectedAt, confidence: bay.confidence });
}

export async function applyResult(db, notify, result, { source, only = null }) {
  const bays = [];
  for (const bay of result.bays) {
    if (only && bay.space !== only) { bays.push({ ...bay, applied: { status: 'skipped' } }); continue; }
    bays.push({ ...bay, applied: await applyBay(db, notify, bay, { source }) });
  }
  return bays;
}

export function createSpaceFeed(max = 8) {
  const items = [];
  let nextId = 1;
  return {
    live: new Map(),
    push(e) {
      if (e.source === 'live') {
        const old = items.findIndex(i => i.source === 'live' && i.cameraId === e.cameraId);
        if (old >= 0) items.splice(old, 1);
      }
      const item = { id: nextId++, at: new Date().toISOString(), ...e };
      items.unshift(item);
      items.length = Math.min(items.length, max);
      return item;
    },
    list: () => items.slice(),
    clear() { items.length = 0; this.live = new Map(); },
  };
}

/** A fixed, made-up plate for a car whose plate the system does not know (demo cars). */
export function guestPlate(spaceId) {
  let h = 2166136261;
  for (const c of spaceId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const letters = 'ABCDEFGHJKLMNPRSTUVYZ';
  const city = String((h % 81) + 1).padStart(2, '0');
  const l = letters[(h >>> 8) % letters.length] + letters[(h >>> 13) % letters.length];
  const n = String(1000 + ((h >>> 3) % 9000));
  return `${city} ${l} ${n}`;
}
