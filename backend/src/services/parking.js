// What happens when a space becomes occupied or free (FR1-FR3).
//
// Two ways to know WHICH car is in a space:
//  1. plate known  (space camera, operator photo, manual entry) -> direct link, PARKED
//  2. plate unknown (top-down occupancy camera only)            -> time-based guess (matcher.js)
//
// A plate read by a space camera is cross-checked with the plates of the cars
// inside: OCR sometimes gets one character wrong (6/0, 5/3, U/V). If the read
// plate is not inside but exactly one car inside differs by one character, it is
// that car. If nobody matches, the car was missed at the gate and a session is
// opened now, so no car is ever "invisible" to the system. If the two readings
// disagree and one of them is a registered driver's plate, that one wins.
import { normalizePlate } from './plate.js';
import { findBestSession } from './matcher.js';
import { estimateFee, feeStart } from './fee.js';

/** Levenshtein distance, small strings only. */
export function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Which open session does a plate read belong to?
 * @returns {{session: object|null, corrected: boolean}}
 */
export function resolvePlate(openSessions, plate) {
  const exact = openSessions.find((s) => s.plate === plate);
  if (exact) return { session: exact, corrected: false };
  const compact = plate.replace(/ /g, '');
  const near = openSessions.filter((s) => s.plate && editDistance(s.plate.replace(/ /g, ''), compact) <= 1);
  // only when it is unambiguous: two cars that both differ by one character -> do not guess
  if (near.length === 1) return { session: near[0], corrected: true };
  return { session: null, corrected: false };
}

function markSpace(db, spaceId, status, confidence, at) {
  const space = db.spaces.get(spaceId);
  if (space.status === status) return false;
  db.spaces.updateStatus(spaceId, status, at);
  db.events.insert({ spaceId, status, confidence, detectedAt: at });
  return true;
}

function closeSession(db, session, at) {
  const tariff = db.tariffs.forFacility(session.facility_id);
  const fee = estimateFee(feeStart(session), at, tariff);   // clock starts when the car parked
  db.sessions.close(session.id, at, fee);
  return { fee, currency: tariff.currency };
}

/**
 * A car with a known plate is standing in a space.
 * @param {{spaceId:string, plate:string, detectedAt?:number, confidence?:number, source:string}} p
 * source: 'space-camera' | 'live-row' | 'upload' | 'manual' | 'simulation'
 */
export async function parkByPlate(db, notify, { spaceId, plate: raw, detectedAt = Date.now(), confidence = null, source }) {
  const plateRead = normalizePlate(raw);
  if (!plateRead) return { status: 'invalid' };
  const space = db.spaces.get(spaceId);
  if (!space) return { status: 'unknown-space' };
  const method = source === 'manual' ? 'manual' : 'plate';

  const r = db.transaction(() => {
    const open = db.sessions.openWithPlates().filter(s => s.plate === plateRead || !db.checkout.get(s.id));
    const { session: found, corrected } = source === 'live-row'
      ? { session: open.find(s => s.plate === plateRead), corrected: false }
      : resolvePlate(open, plateRead);
    let plate = found?.plate ?? plateRead;
    let session = found;
    // Gate and space camera disagree by one character. If the space camera's
    // reading is a registered driver's plate, the gate was wrong: the visit
    // belongs to the driver (so the app shows them their car).
    const registered = corrected ? db.vehicles.byPlate(plateRead) : null;
    if (registered?.user_id) {
      db.sessions.setVehicle(session.id, registered.id);
      session = { ...session, vehicle_id: registered.id, plate: plateRead, user_id: registered.user_id };
      plate = plateRead;
    }
    let created = false;
    if (!session) {   // missed at the gate (or no gate camera): the car is inside now
      const vehicle = db.vehicles.findOrCreate(plate);
      session = { ...db.sessions.create({ facilityId: db.facilities.first().id, vehicleId: vehicle.id, entryTime: detectedAt, source }),
        plate, user_id: vehicle.user_id };
      created = true;
    }
    if (session.space_id === spaceId && session.state === 'PARKED') {
      markSpace(db, spaceId, 'occupied', confidence, detectedAt);
      return { status: 'unchanged', session, plate, corrected };
    }
    // another session was (wrongly) linked to this space by the time-based matcher
    const other = db.sessions.openBySpace(spaceId);
    let replaced = null;
    if (other && other.id !== session.id) {
      if (db.checkout.get(other.id)) db.sessions.leaveBay(other.id);
      else db.sessions.unpark(other.id);
      replaced = other.id;
    }
    // the car was linked to another space before: it is not there any more
    let movedFrom = null;
    if (session.space_id && session.space_id !== spaceId) {
      movedFrom = session.space_id;
      markSpace(db, movedFrom, 'free', null, detectedAt);
    }
    markSpace(db, spaceId, 'occupied', confidence, detectedAt);
    db.sessions.park(session.id, spaceId, 'PARKED', detectedAt, method);
    db.spaceReads.insert({ spaceId, sessionId: session.id, plateRead, plate, source, confidence, detectedAt });
    return { status: 'parked', session, plate, corrected, created, replaced, movedFrom };
  });

  if (r.status === 'parked') {
    await notify(r.session.user_id, 'Parking confirmed', `${r.plate} is parked at ${space.code} (${space.level_id}).`,
      { sessionId: r.session.id, spaceId });
  }
  return {
    status: r.status, spaceId, plate: r.plate, plateRead, corrected: r.corrected,
    sessionId: r.session.id, createdSession: !!r.created, replacedSessionId: r.replaced ?? null,
    movedFrom: r.movedFrom ?? null, registered: r.session.user_id != null,
  };
}

/** Space occupied, plate unknown: time-based guess (UNCONFIRMED if two cars fit). */
export async function occupyUnknown(db, notify, { spaceId, detectedAt = Date.now(), confidence = null, guess = true }) {
  const space = db.spaces.get(spaceId);
  if (!space) return { status: 'unknown-space' };
  if (!markSpace(db, spaceId, 'occupied', confidence, detectedAt)) return { status: 'unchanged', spaceId };
  const match = guess && findBestSession(db, spaceId, detectedAt);
  if (!match) return { status: 'occupied', spaceId, matched: null };
  const state = match.confirmed ? 'PARKED' : 'UNCONFIRMED';
  db.sessions.park(match.session.id, spaceId, state, detectedAt, 'time');
  await notify(match.session.user_id,
    match.confirmed ? 'Parking confirmed' : 'Please confirm your space',
    match.confirmed
      ? `Your car is parked at ${space.code} (${space.level_id}).`
      : `Are you parked at ${space.code} (${space.level_id})? Tap to confirm.`,
    { sessionId: match.session.id, spaceId });
  return { status: 'occupied', spaceId, matched: { sessionId: match.session.id, plate: match.session.plate, state } };
}

/** A space became free: the car in it left, its session is closed with the fee. */
export async function freeSpace(db, notify, { spaceId, detectedAt = Date.now(), confidence = null }) {
  const space = db.spaces.get(spaceId);
  if (!space) return { status: 'unknown-space' };
  if (!markSpace(db, spaceId, 'free', confidence, detectedAt)) return { status: 'unchanged', spaceId };
  const session = db.sessions.openBySpace(spaceId);
  if (!session) return { status: 'free', spaceId, closed: null };
  if ((db.barrierMode && session.state === 'PARKED') || db.checkout.get(session.id)) {
    db.sessions.leaveBay(session.id);
    return { status: 'free', spaceId, closed: null, awaitingGate: true };
  }
  const { fee, currency } = closeSession(db, session, detectedAt);
  await notify(session.user_id, 'Have a safe trip', `You left ${space.code}. Estimated fee: ${fee} ${currency}.`,
    { sessionId: session.id });
  return { status: 'free', spaceId, closed: { sessionId: session.id, estimatedFee: fee } };
}

/** Manual exit by plate (operator): frees its space and closes the session. */
export async function exitByPlate(db, notify, { plate: raw, at = Date.now() }) {
  const plate = normalizePlate(raw);
  if (!plate) return { status: 'invalid' };
  const session = db.sessions.openWithPlates().find((s) => s.plate === plate);
  if (!session) return { status: 'not-inside', plate };
  if ((db.barrierMode && session.state === 'PARKED') || db.checkout.get(session.id)) return { status: 'use-gate', plate };
  if (session.space_id && db.sessions.openBySpace(session.space_id)?.id === session.id) {
    const r = await freeSpace(db, notify, { spaceId: session.space_id, detectedAt: at });
    if (r.closed) return { status: 'exited', plate, spaceId: session.space_id, ...r.closed };
  }
  const { fee, currency } = closeSession(db, session, at);   // left without parking (or space already free)
  await notify(session.user_id, 'Have a safe trip', `${plate} left the car park. Estimated fee: ${fee} ${currency}.`,
    { sessionId: session.id });
  return { status: 'exited', plate, spaceId: session.space_id ?? null, sessionId: session.id, estimatedFee: fee };
}
