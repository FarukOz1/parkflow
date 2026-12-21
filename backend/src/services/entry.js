// Shared by the gate camera (POST /events/entry) and the operator's photo upload.
import { normalizePlate } from './plate.js';

/**
 * Opens a parking session for a plate seen at the gate and greets the driver.
 * @returns {{status:'entered'|'duplicate'|'invalid', session?:object, registered?:boolean}}
 */
export async function recordEntry(db, notify, { plate: raw, detectedAt = Date.now(), confidence = null, source = 'gate' }) {
  const plate = normalizePlate(raw);
  if (!plate) return { status: 'invalid' };
  const result = db.transaction(() => {
    const vehicle = db.vehicles.findOrCreate(plate);
    const open = db.sessions.openForVehicle(vehicle.id);
    if (open) return { status: 'duplicate', session: open, userId: vehicle.user_id };
    const facility = db.facilities.first();
    const session = db.sessions.create({ facilityId: facility.id, vehicleId: vehicle.id, entryTime: detectedAt, source });
    db.entryEvents.insert({ sessionId: session.id, plate, confidence, detectedAt });
    return { status: 'entered', session, userId: vehicle.user_id };
  });
  if (result.status === 'entered') {
    await notify(result.userId, 'Welcome to ParkFlow', `${plate} entered. We will save your space when you park.`,
      { sessionId: result.session.id });
  }
  return { status: result.status, plate, session: result.session, registered: result.userId != null };
}
