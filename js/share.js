/* Challenge links.
   ?c=<seed>&s=<score>&n=<name>&l=<shot log>
   The shot log is a compact binary of (t, x, y, kind) per shot so the rival
   can watch the round back. Everything is validated on the way in. */

import { KIND_INDEX } from "./waves.js";
import { sanitizeSeed } from "./rng.js";

const KIND_FROM_INDEX = ["miss", "balloon", "duck", "can", "gold"];
const BYTES_PER_SHOT = 7;
const MAX_SHOTS = 120;

function b64urlEncode(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeShots(shots) {
  const list = shots.slice(0, MAX_SHOTS);
  const bytes = new Uint8Array(list.length * BYTES_PER_SHOT);
  list.forEach((s, i) => {
    const o = i * BYTES_PER_SHOT;
    const t = Math.max(0, Math.min(65535, Math.round(s.t * 100)));
    const x = Math.max(0, Math.min(65535, Math.round(s.x)));
    const y = Math.max(0, Math.min(65535, Math.round(s.y)));
    const kind = KIND_INDEX[s.kind] ?? 0;
    bytes[o] = t >> 8;
    bytes[o + 1] = t & 255;
    bytes[o + 2] = x >> 8;
    bytes[o + 3] = x & 255;
    bytes[o + 4] = y >> 8;
    bytes[o + 5] = y & 255;
    bytes[o + 6] = kind;
  });
  return b64urlEncode(bytes);
}

export function decodeShots(encoded) {
  if (!encoded || typeof encoded !== "string") return [];
  try {
    const bytes = b64urlDecode(encoded);
    const count = Math.min(MAX_SHOTS, Math.floor(bytes.length / BYTES_PER_SHOT));
    const shots = [];
    for (let i = 0; i < count; i++) {
      const o = i * BYTES_PER_SHOT;
      const t = (bytes[o] << 8 | bytes[o + 1]) / 100;
      const x = bytes[o + 2] << 8 | bytes[o + 3];
      const y = bytes[o + 4] << 8 | bytes[o + 5];
      const kind = KIND_FROM_INDEX[bytes[o + 6]] ?? "miss";
      if (!Number.isFinite(t) || t < 0 || t > 30.5) continue;
      shots.push({ t, x, y, kind });
    }
    return shots;
  } catch {
    return [];
  }
}

export function cleanName(name) {
  const cleaned = String(name ?? "")
    .replace(/\s+/g, " ")
    .replace(/[<>&"']/g, "")
    .trim()
    .slice(0, 12);
  return cleaned || "Shooter";
}

/** Parse the current URL into a challenge (or a plain seeded round). */
export function parseChallenge(search = window.location.search) {
  const params = new URLSearchParams(search);
  const rawSeed = params.get("c");
  const seed = rawSeed ? sanitizeSeed(rawSeed) : null;

  const rawScore = parseInt(params.get("s") ?? "", 10);
  const score = Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 999999 ? rawScore : null;

  const name = params.get("n") ? cleanName(params.get("n")) : null;
  const shots = decodeShots(params.get("l"));

  return { seed, score, name, shots, hasResult: score !== null };
}

export function buildChallengeUrl({ seed, score, name, shots }) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  const params = new URLSearchParams();
  params.set("c", seed);
  if (Number.isFinite(score)) params.set("s", String(Math.max(0, Math.round(score))));
  if (name) params.set("n", cleanName(name));
  if (shots && shots.length) params.set("l", encodeShots(shots));
  url.search = params.toString();
  return url.toString();
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path (file:// or http origins) */
  }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
