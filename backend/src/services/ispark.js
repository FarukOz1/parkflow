// Public, read-only city inventory. No ParkFlow sessions or demo occupancy cross this boundary.
const base = 'https://api.ibb.gov.tr/ispark/';
const minute = 60_000;
const number = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);
const count = (v) => (Number.isSafeInteger(number(v)) && number(v) >= 0 ? number(v) : null);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export function normalizeParks(rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid park feed');
  const unique = new Map();
  for (const row of rows) {
    if (!row) continue;
    const id = count(row.parkID);
    const lat = number(row.lat),
      lng = number(row.lng);
    const name = text(row.parkName);
    if (!id || !name || !(lat >= 40.7 && lat <= 41.65 && lng >= 27.9 && lng <= 30.1)) continue;
    const capacity = count(row.capacity) || null;
    const empty = count(row.emptyCapacity);
    const open = number(row.isOpen);
    unique.set(id, {
      id,
      name,
      lat,
      lng,
      capacity,
      free: capacity && empty !== null && empty <= capacity ? empty : null,
      open: open === 1 ? true : open === 0 ? false : null,
      district: text(row.district),
      type: text(row.parkType),
      hours: text(row.workHours),
    });
  }
  if (!unique.size) throw new Error('No valid parks');
  return [...unique.values()];
}

// Share in-flight requests across all viewers. Back off after failure and
// explicitly identify the last successful retrieval instead of inventing availability.
export function createIspark(fetcher = fetch, now = Date.now) {
  const entries = new Map();
  async function read(key, ttl, parse) {
    let state = entries.get(key);
    if (!state) {
      state = {};
      entries.set(key, state);
    }
    const time = now();
    if (state.task) return state.task;
    if (state.retryAt > time) {
      if (!state.value || time - state.at > 15 * minute) throw new Error('Unavailable');
      return { ...state.value, stale: state.failed };
    }
    state.task = (async () => {
      try {
        const response = await fetcher(base + key, {
          signal: AbortSignal.timeout(6500),
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error('Feed unavailable');
        const result = parse(await response.json());
        state.at = now();
        state.failed = false;
        state.retryAt = state.at + ttl;
        state.value = { ...result, fetchedAt: new Date(state.at).toISOString(), stale: false };
        return state.value;
      } catch (error) {
        state.failed = true;
        state.retryAt = now() + 30000;
        if (!state.value || now() - state.at > 15 * minute) throw error;
        return { ...state.value, stale: true };
      }
    })();
    try {
      return await state.task;
    } finally {
      state.task = null;
    }
  }
  const list = () => read('Park', minute, (rows) => ({ parks: normalizeParks(rows) }));
  async function detail(id) {
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const data = await list();
    if (!data.parks.some((p) => p.id === id)) return null;
    return read('ParkDetay?id=' + id, 5 * minute, (rows) => {
      const p = Array.isArray(rows) && rows.find((row) => count(row?.parkID) === id);
      if (!p) throw new Error('Unknown detail');
      return {
        id,
        address: text(p.address),
        tariff: text(p.tariff)
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        updated: text(p.updateDate),
      };
    });
  }
  return { list, detail };
}
