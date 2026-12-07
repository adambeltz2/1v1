/* The daily round: one seed per calendar day, the same thirty seconds for
   everybody playing that day, plus that day's best score on this device. */

const DAILY_PATTERN = /^D(\d{4})(\d{2})(\d{2})$/;
const STORAGE_PREFIX = "carnival-duel:daily:";

/** Local calendar date -> seed, e.g. "D20261206". */
export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `D${y}${m}${d}`;
}

export function isDailySeed(seed) {
  return DAILY_PATTERN.test(String(seed ?? "").toUpperCase());
}

/** Parse a daily seed back into its date, or null if it is not one. */
export function dailyDateFromSeed(seed) {
  const m = DAILY_PATTERN.exec(String(seed ?? "").toUpperCase());
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Sat, Dec 6" for a seed's day. */
export function dailyLabelFromSeed(seed) {
  const date = dailyDateFromSeed(seed);
  if (!date) return "";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function readDailyBest(seed) {
  try {
    const n = parseInt(localStorage.getItem(STORAGE_PREFIX + seed) ?? "0", 10);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function writeDailyBest(seed, score) {
  const rounded = Math.round(score);
  if (rounded <= readDailyBest(seed)) return;
  try {
    localStorage.setItem(STORAGE_PREFIX + seed, String(rounded));
  } catch {
    /* private mode: the day's best just will not stick */
  }
}
