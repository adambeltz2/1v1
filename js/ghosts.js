/* House ghosts.
   A ghost is not a recording — it is a small player that plays whatever seed
   it is handed. That way one definition covers every daily round, and the par
   score is always exactly reproducible from the seed. */

import { FIELD, ROUND_SECONDS, TARGET_SPEC, HITBOX, buildSchedule, positionOf } from "./waves.js";
import { mulberry32, clamp } from "./rng.js";

/* Aim error is the only knob: it moves the hit rate, and the hit rate moves
   the streak multiplier, which is what makes the par gaps feel like steps. */
export const HOUSE_GHOSTS = [
  { id: "bronze", name: "Bronze", blurb: "Dusty cork gun", jitter: 42, cadence: 0.38, goldBias: 0.15 },
  { id: "silver", name: "Silver", blurb: "Steady hand", jitter: 33, cadence: 0.38, goldBias: 0.5 },
  { id: "gold", name: "Gold", blurb: "Fair champion", jitter: 27, cadence: 0.38, goldBias: 0.9 },
];

const AMMO_MAX = 6;
const RELOAD_TIME = 0.9;
const VALUE_WEIGHT = { balloon: 1, duck: 1.25, can: 0.6, gold: 2.4 };

/** Same rules as the live round, recomputed from a shot log. A shot that pierces a
   stack is logged as its nearest kind, so this reads low on multi-pop shots. */
export function scoreShots(shots) {
  let score = 0;
  let streak = 0;
  for (const s of shots) {
    if (!s.kind || s.kind === "miss") {
      streak = 0;
      continue;
    }
    streak += 1;
    const mult = 1 + Math.min(3, Math.floor(streak / 3));
    score += Math.round((TARGET_SPEC[s.kind]?.score ?? 0) * mult);
  }
  return score;
}

/** Play a full round as `ghost` on `seedInt` and return the run. */
export function buildGhostRun(seedInt, ghost) {
  const schedule = buildSchedule(seedInt);
  const rnd = mulberry32((seedInt ^ hashString(ghost.id)) >>> 0);
  const shots = [];
  const popped = new Set();

  let time = 0.9;
  let ammo = AMMO_MAX;
  let streak = 0;
  let score = 0;
  let hits = 0;

  while (time < ROUND_SECONDS - 0.55) {
    if (ammo <= 0) {
      time += RELOAD_TIME;
      ammo = AMMO_MAX;
      continue;
    }

    const options = visibleTargets(schedule, time, popped);
    if (!options.length) {
      time += 0.08;
      continue;
    }

    const pick = chooseTarget(options, ghost, rnd);
    const aim = pick.p;
    const x = clamp(aim.x + (rnd() * 2 - 1) * ghost.jitter, 6, FIELD.w - 6);
    const y = clamp(aim.y + (rnd() * 2 - 1) * ghost.jitter, 6, FIELD.h - 6);

    // The cork passes through whatever it meets, exactly as in the live round.
    const pierced = options.filter((o) => inside(o.p, o.e.kind, x, y));
    pierced.sort((a, b) => b.p.y - a.p.y); // nearest first, the order the round scores them
    const nearest = pierced[0] ?? null;

    if (nearest) {
      for (const o of pierced) {
        popped.add(o.e.id);
        streak += 1;
        const mult = 1 + Math.min(3, Math.floor(streak / 3));
        score += Math.round((TARGET_SPEC[o.e.kind]?.score ?? 0) * mult);
      }
      hits += pierced.length;
    } else {
      streak = 0;
    }

    shots.push({
      t: Math.round(time * 100) / 100,
      x: Math.round(x),
      y: Math.round(y),
      kind: nearest ? nearest.e.kind : "miss",
    });
    ammo -= 1;
    time += ghost.cadence * (0.65 + rnd() * 0.75);
  }

  return {
    id: ghost.id,
    name: ghost.name,
    blurb: ghost.blurb,
    shots,
    score,
    hits,
  };
}

/** All three house runs for a seed, easiest first. */
export function buildHouseLadder(seedInt) {
  const runs = HOUSE_GHOSTS.map((g) => buildGhostRun(seedInt, g));

  // A ladder has to climb. On the rare day where a better ghost has a bad
  // round, lift the rung rather than showing Gold below Silver.
  for (let i = 1; i < runs.length; i++) {
    const floor = runs[i - 1].score + 250;
    if (runs[i].score < floor) runs[i].score = floor;
  }
  return runs;
}

function inside(p, kind, x, y) {
  const box = HITBOX[kind] ?? HITBOX.balloon;
  const dx = x - (p.x + box.cx);
  const dy = y - (p.y + box.cy);
  return (dx * dx) / (box.rx * box.rx) + (dy * dy) / (box.ry * box.ry) <= 1;
}

function visibleTargets(schedule, t, popped) {
  const out = [];
  for (const e of schedule) {
    if (e.t > t) break;
    if (popped.has(e.id)) continue;
    const u = t - e.t;
    if (u < 0.12 || u > e.life) continue;
    const p = positionOf(e, u);
    if (p.x < 34 || p.x > FIELD.w - 34) continue;
    out.push({ e, p, u });
  }
  return out;
}

function chooseTarget(options, ghost, rnd) {
  let total = 0;
  const weights = options.map((o) => {
    const base = VALUE_WEIGHT[o.e.kind] ?? 1;
    const goldNudge = o.e.kind === "gold" ? 1 + ghost.goldBias * 3 : 1;
    // A little preference for targets that are about to leave the gallery.
    const urgency = 1 + Math.max(0, o.u / o.e.life - 0.6);
    const w = base * goldNudge * urgency;
    total += w;
    return w;
  });

  let roll = rnd() * total;
  for (let i = 0; i < options.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return options[i];
  }
  return options[options.length - 1];
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
