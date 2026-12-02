// Estimated fee (report §4.2): a fee for the first hour, then an hourly fee for
// every started hour after that. Always shown to the driver as an *estimate*.
const HOUR_MS = 3_600_000;

export function estimateFee(entryTime, now, tariff) {
  const elapsed = Math.max(0, now - entryTime);
  const hours = Math.max(1, Math.ceil(elapsed / HOUR_MS));
  if (hours <= 1) return tariff.first_hour_fee;
  return tariff.first_hour_fee + (hours - 1) * tariff.hourly_fee;
}
