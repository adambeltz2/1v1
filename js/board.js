/* The day's board: real results, kept on this device.
   There is no server and no sign-up. A rival's result arrives when you open
   their challenge link, and your own rounds are added as you play them, so the
   daily round is a race against people and not only against the house ghosts. */

import { cleanName } from "./share.js";

const DAY_PREFIX = "carnival-duel:board:";
const MAX_ENTRIES = 12;
const MAX_SHOTS = 120;
const KINDS = new Set(["miss", "balloon", "duck", "can", "gold"]);

function key(seed) {
  return DAY_PREFIX + seed;
}

function readRaw(seed) {
  try {
    const raw = localStorage.getItem(key(seed));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRaw(seed, list) {
  try {
    localStorage.setItem(key(seed), JSON.stringify(list));
  } catch {
    /* private mode: the board just will not stick */
  }
}

function toScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 999999) return null;
  return Math.round(n);
}

/** A link is untrusted input: keep only shots shaped like ours. */
function toShots(shots) {
  if (!Array.isArray(shots)) return [];
  const out = [];
  for (const s of shots.slice(0, MAX_SHOTS)) {
    const t = Number(s?.t);
    const x = Number(s?.x);
    const y = Number(s?.y);
    const kind = String(s?.kind ?? "miss").toLowerCase();
    if (!Number.isFinite(t) || t < 0 || t > 30.5) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ t: Math.round(t * 100) / 100, x: Math.round(x), y: Math.round(y), kind: KINDS.has(kind) ? kind : "miss" });
  }
  return out;
}

/** Keep only entries that could be a real result. */
function toEntry(value) {
  const score = toScore(value?.score);
  if (score === null || score <= 0) return null;
  return {
    name: cleanName(value?.name),
    score,
    shots: toShots(value?.shots),
    you: value?.you === true,
  };
}

function byRank(a, b) {
  return b.score - a.score || a.name.localeCompare(b.name);
}

/** The day's entries, best first. */
export function readBoard(seed) {
  const list = [];
  for (const raw of readRaw(seed)) {
    const entry = toEntry(raw);
    if (entry) list.push(entry);
  }
  return list.sort(byRank);
}

/**
 * Put a result on the day's board and return the new board.
 * Each name keeps its best score, and there is only ever one "you" row.
 */
export function addResult(seed, result) {
  const entry = toEntry(result);
  if (!entry) return readBoard(seed);

  const list = readBoard(seed);
  const lower = entry.name.toLowerCase();

  const existing = entry.you
    ? list.find((e) => e.you)
    : list.find((e) => !e.you && e.name.toLowerCase() === lower);

  if (!existing) {
    list.push(entry);
  } else if (entry.score > existing.score) {
    existing.name = entry.name;
    existing.score = entry.score;
    existing.shots = entry.shots.length ? entry.shots : existing.shots;
  } else if (!existing.shots.length && entry.shots.length) {
    existing.shots = entry.shots;
  }

  const ranked = list.sort(byRank);
  const kept = ranked.slice(0, MAX_ENTRIES);
  /* Your own row stays on the board even on a crowded day. */
  const mine = ranked.find((e) => e.you);
  if (mine && !kept.includes(mine)) kept.push(mine);

  writeRaw(seed, kept);
  return kept.sort(byRank);
}

/** Real results only, best first: what the board learned from other people. */
export function realResults(seed) {
  return readBoard(seed).filter((e) => !e.you);
}
