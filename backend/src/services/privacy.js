// KVKK (Law No. 6698) retention rules from report §2.2, §6 and WP7:
// "store plates only for active sessions and anonymise history data".
//
// * Unregistered vehicles: the plate is only needed while the car is inside.
//   It is removed from the session as soon as it is closed (grace period
//   UNREGISTERED_GRACE_MIN, default 0), and the vehicle row is deleted.
// * Registered drivers: their own history (FR9) is kept for HISTORY_DAYS
//   (default 90) and then anonymised too.
// Anonymised sessions keep space, times and fee, so occupancy statistics still work.

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export function retentionPolicy(env = process.env) {
  return {
    unregisteredGraceMs: Number(env.UNREGISTERED_GRACE_MIN ?? 0) * MIN,
    historyMs: Number(env.HISTORY_DAYS ?? 90) * DAY,
  };
}

export function runRetention(db, now = Date.now(), policy = retentionPolicy()) {
  return db.transaction(() => {
    const unregistered = db.privacy.anonymiseClosedBefore(now - policy.unregisteredGraceMs, { registeredToo: false });
    const registered = db.privacy.anonymiseClosedBefore(now - policy.historyMs, { registeredToo: true });
    db.privacy.anonymiseActionsBefore(now - policy.historyMs);
    const vehiclesDeleted = db.privacy.deleteOrphanVehicles();
    return { anonymisedSessions: unregistered + registered, vehiclesDeleted };
  });
}

export function scheduleRetention(db, everyMs = 60 * MIN) {
  const tick = () => {
    const r = runRetention(db);
    if (r.anonymisedSessions || r.vehiclesDeleted) console.log('[kvkk] retention', r);
  };
  tick();
  return setInterval(tick, everyMs).unref();
}
