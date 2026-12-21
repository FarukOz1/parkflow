// Parking fee (report §4.2). Always shown to the driver as an *estimate*.
//
// The clock starts when the car is PARKED in a space (the space camera sees it),
// not at the gate: driving in and looking for a space is free. A car that leaves
// without ever parking pays from its entry time.
//
// Default tariff = İSPARK band tariff (EGS Blokları Açık Otoparkı, Dec 2026):
//   1-2 h ₺70 · 2-4 h ₺90 · 4-8 h ₺110 · 8-12 h ₺140 · full day ₺200
// The first band starts at 0 (under 2 h = ₺70). Every full 24 h costs one full
// day; the rest of the time is charged by the bands again, never more than a day.
// Tariffs without bands use the older "first hour + every started hour" rule.
const MIN = 60_000;
const DAY_MIN = 24 * 60;

export const ISPARK_BANDS = [
  { upToMinutes: 120, fee: 70 },
  { upToMinutes: 240, fee: 90 },
  { upToMinutes: 480, fee: 110 },
  { upToMinutes: 720, fee: 140 },
  { upToMinutes: DAY_MIN, fee: 200 },
];

/** "1-2 h", "2-4 h", ..., "Full day" for the app's tariff table. */
export function bandLabel(bands, i) {
  const to = bands[i].upToMinutes;
  if (to >= DAY_MIN) return 'Full day';
  const from = i === 0 ? 0 : bands[i - 1].upToMinutes;
  return from === 0 ? `up to ${to / 60} h` : `${from / 60}-${to / 60} h`;
}

function bandIndex(bands, minutes) {
  const i = bands.findIndex((b) => minutes < b.upToMinutes);
  return i === -1 ? bands.length - 1 : i;
}

/**
 * Fee and where the stay is in the tariff.
 * @returns {{fee:number, minutes:number, band:string|null, nextFee:number|null, nextAt:number|null}}
 *          nextAt = epoch ms when the fee goes up next (for "becomes ₺90 at 16:05")
 */
export function feeDetails(start, now, tariff) {
  const minutes = Math.max(0, (now - start) / MIN);
  const bands = tariff.bands;
  if (!bands?.length) {
    const hours = Math.max(1, Math.ceil(minutes / 60));
    const fee = tariff.first_hour_fee + (hours - 1) * tariff.hourly_fee;
    return { fee, minutes: Math.floor(minutes), band: null, nextFee: fee + tariff.hourly_fee, nextAt: start + hours * 60 * MIN };
  }
  const daily = bands[bands.length - 1].fee;
  const days = Math.floor(minutes / DAY_MIN);
  const rest = minutes - days * DAY_MIN;
  const i = bandIndex(bands, rest);
  const fee = days * daily + Math.min(daily, bands[i].fee);
  // next step: the next band, or (after the full-day band) the first band of the next day
  const nextFee = i < bands.length - 1 ? days * daily + bands[i + 1].fee : (days + 1) * daily + bands[0].fee;
  const nextAt = start + (days * DAY_MIN + bands[i].upToMinutes) * MIN;
  return { fee, minutes: Math.floor(minutes), band: bandLabel(bands, i), nextFee, nextAt };
}

export function estimateFee(start, now, tariff) {
  return feeDetails(start, now, tariff).fee;
}

/** When the fee clock starts for a session. */
export const feeStart = (session) => session.parked_time ?? session.entry_time;

/** Tariff as shown in the apps. */
export function publicTariff(tariff) {
  return {
    currency: tariff.currency,
    bands: tariff.bands?.length
      ? tariff.bands.map((b, i) => ({ label: bandLabel(tariff.bands, i), upToMinutes: b.upToMinutes, fee: b.fee }))
      : null,
    firstHourFee: tariff.first_hour_fee,
    hourlyFee: tariff.hourly_fee,
  };
}

/** Checks an operator's band list: increasing limits and fees, last band = full day. */
export function validBands(bands) {
  if (!Array.isArray(bands) || !bands.length) return false;
  return bands.every((b, i) => Number.isFinite(b?.upToMinutes) && Number.isFinite(b?.fee) && b.fee >= 0 && b.upToMinutes > 0
    && (i === 0 || (b.upToMinutes > bands[i - 1].upToMinutes && b.fee >= bands[i - 1].fee)))
    && bands[bands.length - 1].upToMinutes === DAY_MIN;
}
