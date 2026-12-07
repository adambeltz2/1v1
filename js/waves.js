/* The round: a fixed, seeded schedule of targets.
   Both duelists run the same schedule, so a shared seed is a fair match. */

import { mulberry32, lerp, clamp } from "./rng.js";

export const FIELD = { w: 960, h: 640 };
export const ROUND_SECONDS = 30;

/** Three shelf lanes targets live in. */
export const LANES = [188, 312, 436];

export const TARGET_SPEC = {
  balloon: { r: 28, score: 100, life: 5.4, label: "Balloon" },
  duck: { r: 30, score: 150, life: 0, label: "Tin duck" },
  can: { r: 26, score: 60, life: 3.4, label: "Can" },
  gold: { r: 26, score: 500, life: 0, label: "Gold duck" },
};

/** Generous hit ellipses, offset where the art sits off-centre. */
export const HITBOX = {
  balloon: { cx: 0, cy: 0, rx: 26, ry: 30 },
  duck: { cx: 0, cy: -5, rx: 31, ry: 24 },
  gold: { cx: 0, cy: -5, rx: 29, ry: 23 },
  can: { cx: 0, cy: 0, rx: 15, ry: 26 },
};

/** Index used in the compressed shot log. */
export const KIND_INDEX = { miss: 0, balloon: 1, duck: 2, can: 3, gold: 4 };

export const BALLOON_COLORS = [
  "#e8554b", "#f0a33c", "#5fb0d6", "#8fce6a", "#c774d8", "#f2d35c",
];

/**
 * Build the whole 30-second schedule up front.
 * Event fields are fixed data; position over time is derived in `positionOf`.
 */
export function buildSchedule(seedInt) {
  const rnd = mulberry32(seedInt);
  const events = [];
  let t = 0.55;
  let id = 0;

  const goldTimes = [7.4 + rnd() * 0.8, 15.6 + rnd() * 0.9, 23.4 + rnd() * 0.9];
  let gi = 0;

  while (t < ROUND_SECONDS - 0.85) {
    const p = clamp(t / ROUND_SECONDS, 0, 1);

    while (gi < goldTimes.length && t >= goldTimes[gi]) {
      events.push(goldEvent(t, rnd, id++));
      gi++;
    }

    // Density ramps from relaxed to frantic across the half minute.
    const gap = lerp(0.62, 0.27, p) * (0.74 + rnd() * 0.6);
    events.push(randomEvent(t, rnd, p, id++));

    // Occasional second target right behind the first.
    if (t > 3 && rnd() < 0.2) {
      events.push(randomEvent(t + 0.12 + rnd() * 0.14, rnd, p, id++));
    }

    t += gap;
  }

  events.sort((a, b) => a.t - b.t);
  return events;
}

function randomEvent(t, rnd, p, id) {
  const lane = LANES[Math.floor(rnd() * LANES.length)];
  const roll = rnd();

  if (roll < 0.44) return balloonEvent(t, lane, rnd, id);
  if (roll < 0.74) return duckEvent(t, lane, rnd, p, id);
  return canEvent(t, lane, rnd, id);
}

function balloonEvent(t, lane, rnd, id) {
  return {
    id,
    t,
    kind: "balloon",
    lane,
    x0: 110 + rnd() * 700,
    y0: lane + 34 + rnd() * 8,
    riseSpeed: 16 + rnd() * 12,
    swayAmp: 8 + rnd() * 20,
    swayFreq: 1.1 + rnd() * 1.5,
    phase: rnd() * Math.PI * 2,
    color: BALLOON_COLORS[Math.floor(rnd() * BALLOON_COLORS.length)],
    life: TARGET_SPEC.balloon.life,
  };
}

function duckEvent(t, lane, rnd, p, id) {
  const dir = rnd() < 0.5 ? 1 : -1;
  const speed = 125 + rnd() * 95 + p * 55;
  return {
    id,
    t,
    kind: "duck",
    lane,
    dir,
    speed,
    x0: dir > 0 ? -70 : FIELD.w + 70,
    y0: lane + (rnd() - 0.5) * 14,
    phase: rnd() * Math.PI * 2,
    tilt: -dir * 0.05,
    life: (FIELD.w + 150) / speed,
  };
}

function canEvent(t, lane, rnd, id) {
  return {
    id,
    t,
    kind: "can",
    lane,
    x0: 110 + rnd() * 720,
    y0: lane,
    phase: rnd() * Math.PI * 2,
    color: rnd() < 0.5 ? "#c9443a" : "#4a86a8",
    life: TARGET_SPEC.can.life,
  };
}

function goldEvent(t, rnd, id) {
  const lane = LANES[Math.floor(rnd() * LANES.length)];
  const dir = rnd() < 0.5 ? 1 : -1;
  const speed = 330 + rnd() * 60;
  return {
    id,
    t,
    kind: "gold",
    lane,
    dir,
    speed,
    x0: dir > 0 ? -70 : FIELD.w + 70,
    y0: lane - 4,
    phase: rnd() * Math.PI * 2,
    tilt: -dir * 0.05,
    life: (FIELD.w + 150) / speed,
  };
}

/** Where an event's target is `u` seconds after it appeared. Pure function. */
export function positionOf(e, u) {
  switch (e.kind) {
    case "balloon": {
      const x = e.x0 + Math.sin(u * e.swayFreq + e.phase) * e.swayAmp;
      const y = e.y0 - u * e.riseSpeed;
      return { x, y, rot: Math.sin(u * e.swayFreq + e.phase) * 0.09 };
    }
    case "duck":
    case "gold": {
      const x = e.x0 + e.dir * e.speed * u;
      const y = e.y0 + Math.sin(u * 5.2 + e.phase) * 3.5;
      return { x, y, rot: e.tilt + Math.sin(u * 5.2 + e.phase) * 0.02 };
    }
    case "can":
    default:
      return { x: e.x0, y: e.y0, rot: 0 };
  }
}

export function kindIndex(kind) {
  return KIND_INDEX[kind] ?? 0;
}
