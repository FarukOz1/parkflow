import { openThrough, horizons } from './forecast.js';
import { insideCity } from './cityGeo.js';

const modes = ['balanced', 'walk', 'price', 'space'];
export function validPlan(plan) {
  return (
    plan &&
    insideCity(plan) &&
    [0, ...horizons].includes(plan.horizon) &&
    [1, 2, 3, 4, 6, 8, 12].includes(plan.hours) &&
    modes.includes(plan.mode)
  );
}

// İSPARK quotes totals for intervals (lower, upper], not cumulative hourly rates.
export function tariffFor(lines, hours) {
  if (!Array.isArray(lines) || !lines.length) return null;
  let daily = null,
    upper = 0,
    price = null;
  for (const line of lines) {
    const match =
      /^(?:(\d+)\s*-\s*(\d+)\s*saat|tam\s+gün)\s*:\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*(?:tl|₺)?$/i.exec(
        line.trim(),
      );
    if (!match) return null;
    const amount = Number(match[3].replaceAll('.', '')) + Number(match[4] || 0) / 100;
    if (!match[1]) {
      if (daily !== null) return null;
      daily = amount;
      continue;
    }
    const from = Number(match[1]),
      to = Number(match[2]);
    if (from !== upper || to <= from) return null;
    if (hours > from && hours <= to) price = amount;
    upper = to;
  }
  return price ?? (hours > upper ? daily : null);
}

function distance(a, b) {
  const rad = Math.PI / 180;
  const hav =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(hav));
}

export function candidates(data, plan, at) {
  const { horizon, hours } = plan;
  if (data.stale || (horizon && !data.forecast)) return [];
  return data.parks
    .flatMap((p) => {
      const estimate = horizon ? p.forecast?.[horizon] : null;
      const free = horizon ? estimate?.free : p.free;
      if (
        p.open !== true ||
        !Number.isSafeInteger(free) ||
        free < 1 ||
        !(p.capacity >= free) ||
        openThrough(p.hours, at, horizon + hours * 60) !== true
      )
        return [];
      const direct = distance(p, plan);
      if (direct > 2300) return [];
      return [
        {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          direct,
          free,
          capacity: p.capacity,
          basis: estimate?.basis ?? 'live',
        },
      ];
    })
    .sort((a, b) => a.direct - b.direct || a.id - b.id)
    .slice(0, 16);
}

export function rank(options, mode) {
  if (!options.length) return [];
  const prices = options.map((p) => p.price).filter(Number.isFinite);
  const cheapest = Math.min(...prices),
    highest = Math.max(...prices);
  const quickest = Math.min(...options.map((p) => p.minutes)),
    most = Math.max(...options.map((p) => p.free));
  const scored = options.map((p) => {
    const cost = p.price == null ? 1 : (p.price - cheapest) / Math.max(highest - cheapest, 100);
    // A handful of spaces is fragile even in a small facility. Reward both
    // absolute headroom and its share, with diminishing returns for large sites.
    const spare =
      0.65 * Math.min(1, Math.log1p(p.free) / Math.log(31)) + 0.35 * Math.min(1, p.free / p.capacity / 0.3);
    const loss = (0.45 * p.minutes) / 30 + 0.25 * cost + 0.3 * (1 - spare);
    const first =
      mode === 'walk'
        ? p.minutes
        : mode === 'price'
          ? (p.price ?? Infinity)
          : mode === 'space'
            ? -p.free
            : loss;
    const reasons = [];
    if (options.length > 1) {
      if (p.minutes === quickest && options.some((v) => v.minutes > quickest))
        reasons.push('En kısa yürüyüş');
      if (p.price === cheapest && highest > cheapest) reasons.push('En düşük ücret');
      if (p.free === most && options.some((v) => v.free < most)) reasons.push('En çok boş yer');
    }
    return { ...p, loss, first, reasons };
  });
  return scored
    .sort((a, b) => a.first - b.first || a.loss - b.loss || a.meters - b.meters || a.id - b.id)
    .slice(0, 3)
    .map(({ id, minutes, meters, price, free, basis, reasons }) => ({
      id,
      minutes,
      meters,
      price,
      free,
      basis,
      reasons,
    }));
}

export async function recommend(data, plan, source, geo, at = Date.now()) {
  const empty = (reason) => ({ items: [], reason });
  if (data.stale || !(at - Date.parse(data.fetchedAt) <= 2 * 60000)) return empty('stale');
  if (plan.horizon && !data.forecast) return empty('forecast');
  const nearby = candidates(data, plan, at);
  if (!nearby.length) return empty('nearby');
  const paths = await geo.route(plan, nearby);
  const shortlist = paths.sort((a, b) => a.minutes - b.minutes || a.meters - b.meters).slice(0, 8);
  if (!shortlist.length) return empty('walk');
  // Limit upstream detail requests even for dense neighbourhoods.
  const pending = shortlist.slice();
  async function priceNext() {
    while (pending.length) {
      const p = pending.shift();
      p.price = null;
      try {
        const detail = await source.detail(p.id);
        if (detail && !detail.stale) p.price = tariffFor(detail.tariff, plan.hours);
      } catch {
        /* Keep a walkable option with an explicitly unknown price. */
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, priceNext));
  return {
    items: rank(shortlist, plan.mode),
    compared: shortlist.length,
    priced: shortlist.filter((p) => p.price != null).length,
    fetchedAt: data.fetchedAt,
    issuedAt: plan.horizon ? data.forecast.issuedAt : null,
  };
}
