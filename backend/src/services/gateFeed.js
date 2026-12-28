// Last few entry-gate snapshots for the operator panel ("Entry camera" card).
//
// KVKK (NFR4): images are kept in memory only, at most `max` of them, and are
// gone when the server restarts. They are never written to the database.
export function createGateFeed(max = 8) {
  const items = [];
  let nextId = 1;
  let live = null;            // newest preview frame of a live gate camera
  return {
    lastFrameAt: () => live?.at ?? null,
    setLive(image) { live = { image, at: Date.now() }; },
    /** newest live preview if the camera sent one in the last `maxAgeMs`, else null */
    live(maxAgeMs = 4000) {
      return live && Date.now() - live.at <= maxAgeMs ? { image: live.image, at: new Date(live.at).toISOString() } : null;
    },
    /** @param {{plate:string|null, status:string, registered?:boolean, ms?:number, source:string, image?:string}} e */
    push(e) {
      const item = { id: nextId++, at: new Date().toISOString(), ...e };
      items.unshift(item);
      items.length = Math.min(items.length, max);
      return item;
    },
    list: () => items.slice(),
    clear() { items.length = 0; live = null; },
  };
}

/** Accepts raw base64 or a data URI; returns a Buffer or null. Max ~6 MB. */
export function decodeImage(value) {
  if (typeof value !== 'string' || !value) return null;
  const b64 = value.replace(/^data:image\/[a-z+]+;base64,/i, '');
  if (b64.length > 8_000_000 || !/^[A-Za-z0-9+/=\s]+$/.test(b64)) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length ? buf : null;
}
