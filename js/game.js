/* The round engine: world (seeded targets), shooting, scoring, replay. */

import { FIELD, ROUND_SECONDS, TARGET_SPEC, buildSchedule, positionOf, HITBOX } from "./waves.js";
import { seedToInt } from "./rng.js";
import { Renderer } from "./render.js";

export const AMMO_MAX = 6;
const RELOAD_TIME = 0.9;
const SHOT_COOLDOWN = 0.08;
const COUNTDOWN_TIME = 2.0;

/** Generous hit ellipses, offset where the art sits off-centre. */
/** Generous hit ellipses, offset where the art sits off-centre. */

class World {
  constructor(seedInt) {
    this.schedule = buildSchedule(seedInt);
    this.time = 0;
    this.cursor = 0;
    this.targets = [];
  }

  update(dt) {
    this.time += dt;

    while (this.cursor < this.schedule.length && this.schedule[this.cursor].t <= this.time) {
      const e = this.schedule[this.cursor++];
      this.targets.push({
        e,
        kind: e.kind,
        r: TARGET_SPEC[e.kind].r,
        u: 0,
        x: e.x0,
        y: e.y0,
        rot: 0,
      });
    }

    const alive = [];
    for (const t of this.targets) {
      t.u = this.time - t.e.t;
      if (t.u < 0) {
        alive.push(t);
        continue;
      }
      const p = positionOf(t.e, t.u);
      t.x = p.x;
      t.y = p.y;
      t.rot = p.rot;
      if (t.u > t.e.life) continue;
      if (t.x < -90 || t.x > FIELD.w + 90) continue;
      alive.push(t);
    }
    this.targets = alive;
    this.targets.sort((a, b) => a.y - b.y);
  }

  /* Every target the shot line passes through, nearest first. A cork does not
     stop at the first thing it meets, so a stack pops all at once. */
  targetsAt(x, y) {
    const hits = [];
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (t.u < 0) continue;
      const box = HITBOX[t.kind] ?? HITBOX.balloon;
      const dx = x - (t.x + box.cx);
      const dy = y - (t.y + box.cy);
      if ((dx * dx) / (box.rx * box.rx) + (dy * dy) / (box.ry * box.ry) <= 1) hits.push(t);
    }
    return hits;
  }

  targetAt(x, y) {
    return this.targetsAt(x, y)[0] ?? null;
  }

  remove(target) {
    const i = this.targets.indexOf(target);
    if (i >= 0) this.targets.splice(i, 1);
  }
}

export class Game {
  constructor({ canvas, hud, sound, onEnd }) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.sound = sound;
    this.hud = hud;
    this.onEnd = onEnd;

    this.world = new World(seedToInt("BOOT"));
    this.particles = [];
    this.popups = [];
    this.tracers = [];
    this.shots = [];
    this.queueA = [];
    this.queueB = [];

    this.pointer = { x: FIELD.w * 0.5, y: 300, inside: false };
    this.muzzlePos = { x: 480, y: 500 };
    this.shake = 0;
    this.muzzle = 0;
    this.reloadTime = RELOAD_TIME;

    this.mode = "play";
    this.state = "idle";
    this.ghost = false;
    this.speed = 1;
    this.roundTime = 0;
    this.score = 0;
    this.streak = 0;
    this.ammo = AMMO_MAX;
    this.reloading = false;
    this.reloadT = 0;
    this.cooldown = 0;
    this.countdown = COUNTDOWN_TIME;
    this.lastTickSec = 99;
    this.lastCountLabel = "";

    this.raf = 0;
    this.last = 0;

    this.buildAmmoPips();
    this.bindInput();
  }

  /* ── public ─────────────────────────────────────────────────────────── */

  start({ seed, mode = "play", shotsA = [], shotsB = [], speed = 1 }) {
    this.stop();
    this.mode = mode;
    this.ghost = mode === "replay";
    this.speed = mode === "replay" ? speed : 1;

    this.world = new World(seedToInt(seed));
    this.particles = [];
    this.popups = [];
    this.tracers = [];
    this.shots = [];
    this.score = 0;
    this.streak = 0;
    this.ammo = AMMO_MAX;
    this.reloading = false;
    this.reloadT = 0;
    this.cooldown = 0;
    this.roundTime = 0;
    this.shake = 0;
    this.muzzle = 0;
    this.lastTickSec = 99;
    this.queueA = shotsA.slice().sort((a, b) => a.t - b.t);
    this.queueB = shotsB.slice().sort((a, b) => a.t - b.t);
    this.replayStreak = { A: 0, B: 0 };

    if (mode === "replay") {
      this.state = "live";
    } else {
      this.state = "countdown";
      this.countdown = COUNTDOWN_TIME;
      this.lastCountLabel = "";
    }

    this.syncHud(true);
    this.renderer.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.state = "idle";
  }

  /* ── input ──────────────────────────────────────────────────────────── */

  bindInput() {
    const c = this.canvas;

    const move = (e) => this.setPointer(e);

    c.addEventListener("pointermove", move);
    c.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.setPointer(e);
      this.sound.unlock();
      if (this.state === "live" && this.mode === "play") {
        this.fire(this.pointer.x, this.pointer.y);
      }
    });
    c.addEventListener("pointerleave", () => {
      this.pointer.inside = false;
    });
    c.addEventListener("contextmenu", (e) => e.preventDefault());

    this.onKey = (e) => {
      if (this.state !== "live" || this.mode !== "play") return;
      if (e.key === "r" || e.key === "R" || e.code === "Space") {
        e.preventDefault();
        this.startReload();
      }
    };
    window.addEventListener("keydown", this.onKey);
  }

  setPointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1) return;
    const x = ((e.clientX - rect.left) / rect.width) * FIELD.w;
    const y = ((e.clientY - rect.top) / rect.height) * FIELD.h;
    this.pointer.x = Math.max(0, Math.min(FIELD.w, x));
    this.pointer.y = Math.max(0, Math.min(FIELD.h, y));
    this.pointer.inside = true;
  }

  /* ── round ──────────────────────────────────────────────────────────── */

  tick = (now) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.update(dt);
    this.renderer.draw(this);
  };

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 26);
    this.muzzle = Math.max(0, this.muzzle - dt);

    this.updateEffects(dt);

    if (this.state === "countdown") {
      this.countdown -= dt;
      const remaining = this.countdown;
      const label =
        remaining > 1.5 ? "3" : remaining > 1.0 ? "2" : remaining > 0.5 ? "1" : "GO!";
      if (label !== this.lastCountLabel) {
        this.lastCountLabel = label;
        if (label === "GO!") this.sound.go();
        else this.sound.tick();
        this.setCountdown(label);
      }
      if (remaining <= 0) {
        this.state = "live";
        this.setCountdown("");
      }
      return;
    }

    if (this.state !== "live") return;

    this.stepRound(dt * this.speed);
  }

  stepRound(dt) {
    this.roundTime += dt;
    this.world.update(dt);

    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= RELOAD_TIME) {
        this.reloading = false;
        this.reloadT = 0;
        this.ammo = AMMO_MAX;
        this.sound.reloadDone();
      }
    }
    this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.mode === "replay") {
      while (this.queueA.length && this.queueA[0].t <= this.roundTime) {
        this.replayShot(this.queueA.shift(), "#a9dcff", "A");
      }
      while (this.queueB.length && this.queueB[0].t <= this.roundTime) {
        this.replayShot(this.queueB.shift(), "#ffce85", "B");
      }
    } else {
      const remaining = ROUND_SECONDS - this.roundTime;
      const sec = Math.ceil(remaining);
      if (remaining > 0 && remaining <= 5.05 && sec !== this.lastTickSec) {
        this.lastTickSec = sec;
        this.sound.tick();
      }
    }

    this.syncHud();

    if (this.roundTime >= ROUND_SECONDS) this.finish();
  }

  finish() {
    this.state = "over";
    this.stop();
    const result = { score: this.score, shots: this.shots.slice(), streak: this.streak };
    if (this.mode === "play") this.sound.fanfare();
    if (typeof this.onEnd === "function") this.onEnd(result, this.mode);
  }

  /* ── shooting ───────────────────────────────────────────────────────── */

  fire(x, y) {
    if (this.reloading || this.cooldown > 0) return;

    if (this.ammo <= 0) {
      this.startReload();
      return;
    }

    this.ammo -= 1;
    this.cooldown = SHOT_COOLDOWN;
    this.muzzle = 0.09;
    this.shake = 2.4;
    this.sound.shot();

    const shot = { t: Math.round(this.roundTime * 100) / 100, x: Math.round(x), y: Math.round(y), kind: "miss" };
    const hits = this.world.targetsAt(x, y);
    const target = hits[0] ?? null;

    this.tracers.push({
      x0: this.muzzlePos.x,
      y0: this.muzzlePos.y,
      x1: x,
      y1: y,
      life: 0.14,
      max: 0.14,
      color: "#ffe6b0",
    });

    if (target) {
      // The log keeps the nearest kind; the streak climbs through the stack.
      shot.kind = target.kind;

      for (let i = 0; i < hits.length; i++) {
        const hit = hits[i];
        this.world.remove(hit);
        this.streak += 1;
        const mult = comboMultiplier(this.streak);
        const points = Math.round(TARGET_SPEC[hit.kind].score * mult);
        this.score += points;

        this.burst(hit.kind, hit.x, hit.y, hit.e.color);
        this.popups.push({
          x: hit.x,
          y: hit.y - 18 - i * 22,
          text: mult > 1 ? `+${points}  ×${mult}` : `+${points}`,
          color: hit.kind === "gold" ? "#ffe9a8" : "#fff3d6",
          size: hit.kind === "gold" ? 26 : 20,
          life: 0.95,
          max: 0.95,
        });
        if (mult > 1) this.shake = 4;
      }

      if (hits.length > 1) this.shake = 6;

      if (target.kind === "gold") this.sound.gold();
      else if (target.kind === "can") this.sound.hitCan();
      else if (target.kind === "duck") this.sound.hitDuck();
      else this.sound.hitBalloon();
    } else {
      this.streak = 0;
      this.sound.miss();
      this.burst("miss", x, y, "#cfc0a6");
    }

    this.shots.push(shot);
    if (this.ammo === 0) this.startReload();
    this.syncHud(true);
  }

  replayShot(shot, color, team = "A") {
    this.tracers.push({
      x0: shot.x - 26,
      y0: shot.y + 70,
      x1: shot.x,
      y1: shot.y,
      life: 0.18,
      max: 0.18,
      color,
    });
    this.tracers.push({
      x0: shot.x - 40,
      y0: shot.y + 96,
      x1: shot.x,
      y1: shot.y,
      life: 0.22,
      max: 0.22,
      color,
    });
    if (!shot.kind || shot.kind === "miss") {
      this.replayStreak[team] = 0;
      this.burst("miss", shot.x, shot.y, "#cfc0a6");
      return;
    }

    /* The same shot pops the same stack it popped live, so the shelf empties
       in the replay exactly as it did in the round. */
    const hits = this.world.targetsAt(shot.x, shot.y);
    if (!hits.length) {
      // The log rounds its numbers, so a hit can land a hair off the target.
      this.replayStreak[team] += 1;
      this.burst(shot.kind, shot.x, shot.y, "#f0a33c");
      this.popups.push({
        x: shot.x,
        y: shot.y - 16,
        text: `+${TARGET_SPEC[shot.kind]?.score ?? 0}`,
        color,
        size: 18,
        life: 0.8,
        max: 0.8,
      });
      return;
    }

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      this.world.remove(hit);
      this.replayStreak[team] += 1;
      const mult = comboMultiplier(this.replayStreak[team]);
      const points = Math.round(TARGET_SPEC[hit.kind].score * mult);
      this.burst(hit.kind, hit.x, hit.y, hit.e.color);
      this.popups.push({
        x: hit.x,
        y: hit.y - 18 - i * 22,
        text: mult > 1 ? `+${points}  ×${mult}` : `+${points}`,
        color,
        size: 18,
        life: 0.8,
        max: 0.8,
      });
    }
  }

  startReload() {
    if (this.reloading || this.ammo === AMMO_MAX) return;
    this.reloading = true;
    this.reloadT = 0;
    this.sound.reload();
    this.syncHud(true);
  }

  /* ── effects ────────────────────────────────────────────────────────── */

  burst(kind, x, y, baseColor) {
    const confetti = ["#f0a33c", "#e8554b", "#5fb0d6", "#8fce6a", "#f2d35c", "#f7ead2"];

    if (kind === "miss") {
      for (let i = 0; i < 5; i++) {
        this.particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * 90,
          vy: (Math.random() - 0.5) * 90,
          life: 0.3,
          max: 0.3,
          size: 2 + Math.random() * 2,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 8,
          color: "rgba(210, 195, 170, .7)",
          shape: "circle",
          grav: 120,
        });
      }
      return;
    }

    const count = kind === "gold" ? 34 : 20;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 260;
      const gold = kind === "gold";
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 60,
        life: 0.5 + Math.random() * 0.55,
        max: 1.05,
        size: 2 + Math.random() * 4,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 14,
        color: gold
          ? Math.random() < 0.6
            ? "#ffdf94"
            : "#f0a33c"
          : Math.random() < 0.45
            ? baseColor ?? "#f0a33c"
            : confetti[Math.floor(Math.random() * confetti.length)],
        shape: Math.random() < 0.25 ? "shred" : "rect",
        grav: kind === "balloon" ? 60 : 320,
      });
    }
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.grav * dt;
      p.vx *= 1 - 1.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.y -= 34 * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) this.tracers.splice(i, 1);
    }
  }

  /* ── HUD ────────────────────────────────────────────────────────────── */

  buildAmmoPips() {
    const wrap = this.hud.ammoEl;
    if (!wrap) return;
    wrap.innerHTML = "";
    this.pips = [];
    for (let i = 0; i < AMMO_MAX; i++) {
      const d = document.createElement("div");
      d.className = "cork";
      wrap.appendChild(d);
      this.pips.push(d);
    }
  }

  setCountdown(label) {
    const el = this.hud.countdownEl;
    if (!el) return;
    if (!label) {
      el.classList.add("is-hidden");
      el.innerHTML = "";
      return;
    }
    el.classList.remove("is-hidden");
    el.innerHTML = `<span>${label}</span>`;
  }

  syncHud(force = false) {
    const hud = this.hud;
    if (!hud) return;
    if (this.mode === "replay") return;

    const shown = Math.round(this.score);
    if (force || shown !== this._lastScore) {
      this._lastScore = shown;
      if (hud.scoreEl) hud.scoreEl.textContent = shown.toLocaleString("en-US");
    }

    const remaining = Math.max(0, ROUND_SECONDS - this.roundTime);
    const timerText = remaining.toFixed(1);
    if (force || timerText !== this._lastTimer) {
      this._lastTimer = timerText;
      if (hud.timerEl) {
        hud.timerEl.textContent = timerText;
        hud.timerEl.classList.toggle("is-urgent", remaining <= 5.05 && this.state === "live");
      }
    }

    if (force || this.ammo !== this._lastAmmo || this.reloading !== this._lastReloading) {
      this._lastAmmo = this.ammo;
      this._lastReloading = this.reloading;
      if (this.pips) {
        this.pips.forEach((pip, i) => {
          pip.classList.toggle("is-spent", i >= this.ammo);
        });
      }
      if (hud.ammoEl) hud.ammoEl.classList.toggle("is-reloading", this.reloading);
    }

    const mult = comboMultiplier(this.streak);
    if (force || mult !== this._lastMult) {
      this._lastMult = mult;
      if (hud.comboEl) {
        if (mult > 1) {
          hud.comboEl.classList.remove("is-hidden");
          hud.comboEl.innerHTML = `<span>×${mult}</span>`;
          void hud.comboEl.offsetWidth;
        } else {
          hud.comboEl.classList.add("is-hidden");
        }
      }
    }
  }
}

export function comboMultiplier(streak) {
  return 1 + Math.min(3, Math.floor(streak / 3));
}
