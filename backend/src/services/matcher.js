// Vehicle-to-space matching (report §4.1 "Data flow", objective O3).
//
// The entry camera tells us WHO entered and WHEN. A slot camera later tells us
// WHICH space became occupied. We link the two by asking: which waiting session's
// (event time - entry time) is closest to the expected driving time from the gate
// to that level? If two candidates fit almost equally well, the match is marked
// UNCONFIRMED and the driver confirms the space with one tap (report §4.1, WP4).

export const MATCH_WINDOW_MS = 15 * 60_000;   // ignore sessions that entered >15 min before
export const AMBIGUITY_MS = Number(process.env.MATCH_AMBIGUITY_S ?? 20) * 1000; // closer than this -> ask the driver
// Drivers also spend time looking for a space after reaching the level. Add the
// typical search time to the expected drive time (calibrate it from recorded data).
export const SEARCH_OFFSET_MS = Number(process.env.MATCH_SEARCH_OFFSET_S ?? 0) * 1000;

/**
 * Pure scoring function, easy to unit-test.
 * @param {Array<{id:number, entry_time:number}>} candidates sessions in ENTERED state
 * @param {number} detectedAt  time the space became occupied (ms)
 * @param {number} expectedDriveMs expected gate -> level driving time (ms)
 * @returns {{session: object, confirmed: boolean, score: number} | null}
 */
export function pickSession(candidates, detectedAt, expectedDriveMs, ambiguityMs = AMBIGUITY_MS) {
  const scored = candidates
    .filter((c) => c.entry_time <= detectedAt)
    .map((c) => ({ session: c, score: Math.abs(detectedAt - c.entry_time - expectedDriveMs) }))
    .sort((a, b) => a.score - b.score);

  if (scored.length === 0) return null;
  const [best, second] = scored;
  const confirmed = !second || second.score - best.score >= ambiguityMs;
  return { session: best.session, confirmed, score: best.score };
}

export function findBestSession(db, spaceId, detectedAt) {
  const space = db.spaces.get(spaceId);
  if (!space) return null;
  const level = db.levels.get(space.level_id);
  const candidates = db.sessions.waitingForSpace(detectedAt - MATCH_WINDOW_MS, detectedAt);
  return pickSession(candidates, detectedAt, (level?.expected_drive_seconds ?? 60) * 1000 + SEARCH_OFFSET_MS);
}
