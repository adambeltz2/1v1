/* Deterministic randomness + seed helpers.
   Everything a round contains comes from one integer, so two players who open
   the same link see the same balloons at the same moment. */

export function mulberry32(a) {
  let s = a >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Any string -> stable 32-bit integer (FNV-1a). */
export function seedToInt(seed) {
  const s = String(seed ?? "").trim().toUpperCase();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Avoid the degenerate all-zero state.
  return (h ^ 0x9e3779b9) >>> 0;
}

export function randomSeed(length = 6) {
  const buf = new Uint32Array(length);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Math.random() * 4294967296);
  }
  let out = "";
  for (let i = 0; i < length; i++) out += SEED_ALPHABET[buf[i] % SEED_ALPHABET.length];
  return out;
}

export function sanitizeSeed(seed) {
  const cleaned = String(seed ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
  return cleaned || randomSeed();
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
