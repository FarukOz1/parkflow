// Public demo providers. Set the full search/table endpoints for a dedicated deployment.
const userAgent = 'ParkFlow/0.1 (https://github.com/FarukOz1/parkflow)';
export const insideCity = ({ lat, lng }) =>
  Number.isFinite(lat) && Number.isFinite(lng) && lat >= 40.7 && lat <= 41.65 && lng >= 27.9 && lng <= 30.1;

export function places(data) {
  if (!Array.isArray(data?.features)) throw Error('Invalid geocoder response');
  const found = new Map();
  for (const { properties: p, geometry: g } of data.features) {
    if (
      g?.type !== 'Point' ||
      p?.countrycode !== 'TR' ||
      (p.state && !/^istanbul$/i.test(p.state.toLocaleLowerCase('tr')))
    )
      continue;
    const [lng, lat] = g.coordinates;
    if (!insideCity({ lat, lng })) continue;
    const name = [p.name || p.street, p.housenumber].filter(Boolean).join(' ');
    if (!name) continue;
    const label = [...new Set([name, p.district, p.city].filter(Boolean))].join(', ');
    const key = lat.toFixed(4) + ',' + lng.toFixed(4);
    if (!found.has(key)) found.set(key, { label, lat, lng });
    if (found.size >= 5) break;
  }
  return [...found.values()];
}

export function walks(matrix, parks) {
  if (
    matrix?.code !== 'Ok' ||
    matrix.durations?.length !== parks.length ||
    matrix.distances?.length !== parks.length
  )
    throw Error('Invalid walking matrix');
  const end = matrix.destinations?.[0]?.distance;
  return parks.flatMap((p, i) => {
    const start = matrix.sources?.[i]?.distance,
      seconds = matrix.durations[i]?.[0],
      meters = matrix.distances[i]?.[0];
    // A far-away snap can put a waterfront destination on the opposite bank.
    if (
      ![start, end, seconds, meters].every((n) => Number.isFinite(n) && n >= 0) ||
      start > 120 ||
      end > 120 ||
      seconds > 1800
    )
      return [];
    return [{ ...p, meters: Math.round(meters), minutes: Math.max(1, Math.ceil(seconds / 60)) }];
  });
}

// Rate limit cache misses per provider. Only the short-lived route matrix, never
// entered addresses, is cached. Concurrent searches for the same route share a request.
function provider(fetcher, cacheable) {
  const cache = new Map();
  let next = 0;
  return async (url) => {
    const now = Date.now();
    for (const [key, item] of cache) if (item.until <= now) cache.delete(key);
    const key = url.toString();
    if (cache.has(key)) return cache.get(key).task;
    if (next - now > 1200) throw Object.assign(Error('Busy'), { status: 429 });
    const wait = Math.max(0, next - now);
    next = now + wait + 1100;
    const task = (async () => {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      const r = await fetcher(url, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (!r.ok) throw Error('Provider unavailable');
      return r.json();
    })();
    if (cacheable) {
      if (cache.size >= 100) cache.delete(cache.keys().next().value);
      cache.set(key, { task, until: now + 10 * 60000 });
    }
    try {
      return await task;
    } catch (e) {
      cache.delete(key);
      throw e;
    }
  };
}
export function createCityGeo(fetcher = fetch) {
  const lookup = provider(fetcher, false),
    table = provider(fetcher, true);
  return {
    async search(q) {
      const url = new URL(process.env.PARKFLOW_SEARCH_URL || 'https://photon.komoot.io/api/');
      url.search = new URLSearchParams({ q, bbox: '27.9,40.7,30.1,41.65', limit: 12 });
      return places(await lookup(url));
    },
    async route(target, parks) {
      const points = [...parks, target].map((p) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';');
      const sources = parks.map((_, i) => i).join(';');
      const base =
        process.env.PARKFLOW_WALK_URL || 'https://routing.openstreetmap.de/routed-foot/table/v1/foot';
      const url =
        base.replace(/\/$/, '') +
        '/' +
        points +
        '?sources=' +
        sources +
        '&destinations=' +
        parks.length +
        '&annotations=distance,duration';
      return walks(await table(url), parks);
    },
  };
}
