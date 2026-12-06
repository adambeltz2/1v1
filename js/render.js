/* Canvas painter: the night-fair booth, targets, corks, confetti and the gun.
   Background art is cached into two offscreen layers so only the animated bits
   are redrawn each frame. */

import { FIELD, TARGET_SPEC } from "./waves.js";
import { mulberry32 } from "./rng.js";

const V = { w: FIELD.w, h: FIELD.h };
const SHELVES = [236, 360, 484];
const GUN_PIVOT = { x: 480, y: 700 };
const BARREL = 200;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.scale = 1;
    this.far = document.createElement("canvas");
    this.booth = document.createElement("canvas");
    this.awning = document.createElement("canvas");
    this.ready = false;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scale = (w * dpr) / V.w;
    this.buildLayers();
    this.ready = true;
  }

  buildLayers() {
    const S = 2;
    for (const c of [this.far, this.booth, this.awning]) {
      c.width = V.w * S;
      c.height = V.h * S;
    }
    const farCtx = this.far.getContext("2d");
    farCtx.setTransform(S, 0, 0, S, 0, 0);
    paintFar(farCtx);

    const boothCtx = this.booth.getContext("2d");
    boothCtx.setTransform(S, 0, 0, S, 0, 0);
    paintBooth(boothCtx);

    const awningCtx = this.awning.getContext("2d");
    awningCtx.setTransform(S, 0, 0, S, 0, 0);
    paintAwning(awningCtx);
  }

  draw(g) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = performance.now() / 1000;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);

    if (g.shake > 0.05) {
      ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
    }

    ctx.drawImage(this.far, 0, 0, V.w, V.h);
    drawFerrisWheel(ctx, now);
    ctx.drawImage(this.booth, 0, 0, V.w, V.h);
    drawStringLights(ctx, now);
    drawTargets(ctx, g, now);
    // The awning hangs in front of the booth opening, so it covers high targets.
    ctx.drawImage(this.awning, 0, 0, V.w, V.h);
    drawTracers(ctx, g);
    drawParticles(ctx, g);
    drawPopups(ctx, g);
    drawGun(ctx, g, now);
    drawReticle(ctx, g, now);
    drawVignette(ctx);
  }
}

/* ────────────────────────────── background ─────────────────────────────── */

function paintFar(c) {
  const sky = c.createLinearGradient(0, 0, 0, V.h);
  sky.addColorStop(0, "#100c26");
  sky.addColorStop(0.38, "#1a1340");
  sky.addColorStop(0.68, "#261a49");
  sky.addColorStop(1, "#160f2c");
  c.fillStyle = sky;
  c.fillRect(0, 0, V.w, V.h);

  // Stars
  const rnd = mulberry32(0x51ab3);
  for (let i = 0; i < 170; i++) {
    const x = rnd() * V.w;
    const y = rnd() * 455;
    const r = 0.5 + rnd() * 1.25;
    const a = 0.15 + rnd() * 0.65;
    c.fillStyle = `rgba(255, 244, 218, ${a.toFixed(3)})`;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  // Moon with halo
  const mx = 176;
  const my = 176;
  const halo = c.createRadialGradient(mx, my, 18, mx, my, 120);
  halo.addColorStop(0, "rgba(255, 231, 180, .30)");
  halo.addColorStop(1, "rgba(255, 231, 180, 0)");
  c.fillStyle = halo;
  c.beginPath();
  c.arc(mx, my, 120, 0, Math.PI * 2);
  c.fill();

  const moon = c.createRadialGradient(mx - 14, my - 16, 6, mx, my, 40);
  moon.addColorStop(0, "#fff6dd");
  moon.addColorStop(1, "#f2d99b");
  c.fillStyle = moon;
  c.beginPath();
  c.arc(mx, my, 38, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "rgba(206, 176, 120, .35)";
  for (const [dx, dy, r] of [[-11, 6, 7], [10, -8, 5], [4, 16, 4], [16, 12, 3]]) {
    c.beginPath();
    c.arc(mx + dx, my + dy, r, 0, Math.PI * 2);
    c.fill();
  }

  // Distant hills
  c.fillStyle = "#191233";
  c.beginPath();
  c.moveTo(0, 470);
  c.quadraticCurveTo(180, 408, 360, 462);
  c.quadraticCurveTo(560, 512, 780, 452);
  c.quadraticCurveTo(880, 424, 960, 460);
  c.lineTo(960, 560);
  c.lineTo(0, 560);
  c.closePath();
  c.fill();

  // Tents with warm windows
  tent(c, 96, 520, 190, 132, "#1d1538");
  tent(c, 396, 512, 150, 104, "#1a1333");
  tent(c, 640, 528, 210, 140, "#1d1538");
  tent(c, 884, 516, 150, 108, "#191230");

  // Fairground ground line
  c.fillStyle = "#120d26";
  c.fillRect(0, 512, V.w, 48);
  c.strokeStyle = "rgba(240, 180, 95, .10)";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, 512);
  c.lineTo(V.w, 512);
  c.stroke();

  // Fence
  c.strokeStyle = "#0e0a1e";
  c.lineWidth = 3;
  for (let x = 10; x < V.w; x += 34) {
    c.beginPath();
    c.moveTo(x, 512);
    c.lineTo(x, 552);
    c.stroke();
  }
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, 522);
  c.lineTo(V.w, 522);
  c.moveTo(0, 540);
  c.lineTo(V.w, 540);
  c.stroke();
}

function tent(c, cx, baseY, w, h, color) {
  const half = w / 2;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(cx - half, baseY);
  c.lineTo(cx, baseY - h);
  c.lineTo(cx + half, baseY);
  c.closePath();
  c.fill();

  // Warm lit doorway
  const g = c.createLinearGradient(0, baseY - h * 0.7, 0, baseY);
  g.addColorStop(0, "rgba(255, 190, 105, .30)");
  g.addColorStop(1, "rgba(255, 150, 70, .05)");
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(cx - half * 0.34, baseY);
  c.lineTo(cx, baseY - h * 0.62);
  c.lineTo(cx + half * 0.34, baseY);
  c.closePath();
  c.fill();

  // Pennant
  c.strokeStyle = "rgba(233, 180, 95, .4)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(cx, baseY - h);
  c.lineTo(cx, baseY - h - 16);
  c.stroke();
  c.fillStyle = "rgba(233, 180, 95, .5)";
  c.beginPath();
  c.moveTo(cx, baseY - h - 16);
  c.lineTo(cx + 13, baseY - h - 11);
  c.lineTo(cx, baseY - h - 6);
  c.closePath();
  c.fill();
}

function paintBooth(c) {
  // Soft inner shadow of the booth opening
  const shade = c.createLinearGradient(0, 96, 0, 250);
  shade.addColorStop(0, "rgba(0, 0, 0, .55)");
  shade.addColorStop(1, "rgba(0, 0, 0, 0)");
  c.fillStyle = shade;
  c.fillRect(52, 96, V.w - 104, 160);

  // Side posts
  for (const side of [0, 1]) {
    const x = side === 0 ? 0 : V.w - 52;
    const g = c.createLinearGradient(x, 0, x + 52, 0);
    g.addColorStop(0, side === 0 ? "#2c1a10" : "#4a2e1b");
    g.addColorStop(0.55, "#3a2314");
    g.addColorStop(1, side === 0 ? "#4a2e1b" : "#2c1a10");
    c.fillStyle = g;
    c.fillRect(x, 0, 52, V.h);
    c.fillStyle = "rgba(0,0,0,.35)";
    c.fillRect(side === 0 ? 44 : x, 0, 8, V.h);
    // Brass band
    c.fillStyle = "#8a6127";
    c.fillRect(x, 300, 52, 7);
    c.fillStyle = "rgba(255, 219, 150, .35)";
    c.fillRect(x, 300, 52, 2);
  }

  // Shelves
  SHELVES.forEach((y, i) => {
    // shadow under the plank
    const sh = c.createLinearGradient(0, y + 13, 0, y + 46);
    sh.addColorStop(0, "rgba(0, 0, 0, .5)");
    sh.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = sh;
    c.fillRect(40, y + 13, V.w - 80, 33);

    const g = c.createLinearGradient(0, y, 0, y + 15);
    g.addColorStop(0, "#6b452a");
    g.addColorStop(0.4, "#553720");
    g.addColorStop(1, "#2f1c11");
    c.fillStyle = g;
    c.fillRect(40, y, V.w - 80, 15);
    c.fillStyle = "rgba(255, 214, 160, .22)";
    c.fillRect(40, y, V.w - 80, 1.6);
    c.fillStyle = "rgba(0, 0, 0, .3)";
    c.fillRect(40, y + 13.4, V.w - 80, 1.6);

    // grain
    c.strokeStyle = "rgba(0, 0, 0, .13)";
    c.lineWidth = 1;
    const rnd = mulberry32(100 + i * 7);
    for (let k = 0; k < 26; k++) {
      const gx = 44 + rnd() * (V.w - 88);
      c.beginPath();
      c.moveTo(gx, y + 3 + rnd() * 9);
      c.lineTo(gx + 8 + rnd() * 26, y + 3 + rnd() * 9);
      c.stroke();
    }
  });

  // Counter at the front
  const cg = c.createLinearGradient(0, 556, 0, V.h);
  cg.addColorStop(0, "#5d3a22");
  cg.addColorStop(0.14, "#42291a");
  cg.addColorStop(1, "#1d1108");
  c.fillStyle = cg;
  c.fillRect(0, 556, V.w, V.h - 556);
  c.fillStyle = "rgba(255, 210, 155, .30)";
  c.fillRect(0, 556, V.w, 2.5);
  c.fillStyle = "rgba(0, 0, 0, .45)";
  c.fillRect(0, 560, V.w, 5);

  // Brass rail
  const rg = c.createLinearGradient(0, 594, 0, 602);
  rg.addColorStop(0, "#e0b163");
  rg.addColorStop(0.5, "#a97a2e");
  rg.addColorStop(1, "#6d4a15");
  c.fillStyle = rg;
  c.fillRect(0, 594, V.w, 8);

  // Ticket stubs tacked to the counter
  const rnd = mulberry32(0xbee);
  for (let i = 0; i < 7; i++) {
    const x = 60 + i * 128 + rnd() * 26;
    const y = 616 + rnd() * 10;
    const rot = (rnd() - 0.5) * 0.22;
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.fillStyle = "rgba(246, 232, 207, .82)";
    c.fillRect(-22, -11, 44, 22);
    c.fillStyle = "rgba(194, 56, 47, .75)";
    c.fillRect(-22, -11, 44, 4);
    c.fillStyle = "rgba(90, 60, 40, .55)";
    c.fillRect(-15, 1, 26, 1.5);
    c.fillRect(-15, 5, 18, 1.5);
    c.restore();
  }
}

const AWNING = { bodyH: 64, stripeW: 64, scallopR: 32 };

function paintAwning(c) {
  const { bodyH, stripeW } = AWNING;
  const bottom = bodyH + stripeW / 2;

  for (let x = 0, i = 0; x < V.w; x += stripeW, i++) {
    c.fillStyle = i % 2 === 0 ? "#a6312d" : "#e6d0aa";
    c.fillRect(x, 0, stripeW + 0.5, bodyH);

    // scalloped valance
    c.beginPath();
    c.arc(x + stripeW / 2, bodyH, stripeW / 2, 0, Math.PI);
    c.fill();
  }

  // Night shading, clipped to the awning itself.
  c.globalCompositeOperation = "source-atop";
  const shade = c.createLinearGradient(0, 0, 0, bottom);
  shade.addColorStop(0, "rgba(8, 5, 16, .62)");
  shade.addColorStop(0.55, "rgba(8, 5, 16, .34)");
  shade.addColorStop(1, "rgba(8, 5, 16, .5)");
  c.fillStyle = shade;
  c.fillRect(0, 0, V.w, bottom);

  // Brass rod along the scallop tops.
  c.fillStyle = "rgba(226, 176, 98, .55)";
  c.fillRect(0, bodyH - 1.5, V.w, 2);
  c.globalCompositeOperation = "source-over";

  // Shadow cast below the valance.
  const cast = c.createLinearGradient(0, bottom, 0, bottom + 34);
  cast.addColorStop(0, "rgba(0, 0, 0, .5)");
  cast.addColorStop(1, "rgba(0, 0, 0, 0)");
  c.fillStyle = cast;
  c.fillRect(0, bottom, V.w, 34);
}

/* ────────────────────────────── animated bits ──────────────────────────── */

function drawFerrisWheel(ctx, t) {
  const cx = 742;
  const cy = 244;
  const R = 112;
  const rot = t * 0.18;

  ctx.save();
  ctx.strokeStyle = "#241b44";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 44, 500);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx + 44, 500);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 13, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = rot + (i / 12) * Math.PI * 2;
    const x = cx + Math.cos(a) * R;
    const y = cy + Math.sin(a) * R;
    ctx.strokeStyle = "rgba(36, 27, 68, .9)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.stroke();

    const lit = i % 3 === 0;
    if (lit) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 11);
      glow.addColorStop(0, "rgba(255, 205, 130, .85)");
      glow.addColorStop(1, "rgba(255, 205, 130, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = lit ? "#ffd79a" : "#2b2149";
    ctx.beginPath();
    ctx.arc(x, y, lit ? 3 : 4.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(255, 210, 140, .5)";
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStringLights(ctx, t) {
  const segs = [
    [54, 108, 480, 146],
    [480, 146, 906, 108],
  ];
  for (const [x0, y0, x1, y1] of segs) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2 + 38;

    ctx.strokeStyle = "rgba(0, 0, 0, .55)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();

    const n = 12;
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const mx = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u ** 2 * x1;
      const my = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u ** 2 * y1;
      const flick = 0.62 + 0.38 * Math.sin(t * 2.1 + i * 1.7);
      ctx.save();
      ctx.globalAlpha = flick;
      const glow = ctx.createRadialGradient(mx, my + 5, 0, mx, my + 5, 14);
      glow.addColorStop(0, "rgba(255, 216, 155, .95)");
      glow.addColorStop(0.4, "rgba(255, 176, 86, .42)");
      glow.addColorStop(1, "rgba(255, 176, 86, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my + 5, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffeecb";
      ctx.beginPath();
      ctx.arc(mx, my + 5, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/* ────────────────────────────── targets ────────────────────────────────── */

function drawTargets(ctx, g, t) {
  const ghost = g.ghost;
  if (ghost) ctx.save();
  for (const target of g.world.targets) {
    if (target.u < 0) continue;
    if (ghost) ctx.globalAlpha = 0.3;
    switch (target.kind) {
      case "balloon":
        drawBalloon(ctx, target, t);
        break;
      case "gold":
        drawDuck(ctx, target, t, true);
        break;
      case "duck":
        drawDuck(ctx, target, t, false);
        break;
      case "can":
        drawCan(ctx, target);
        break;
    }
  }
  if (ghost) ctx.restore();
}

function drawBalloon(ctx, tg, t) {
  const { x, y, rot, e } = tg;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  // string
  ctx.strokeStyle = "rgba(240, 224, 200, .45)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.quadraticCurveTo(7, 40, -3, 54);
  ctx.stroke();

  // knot
  ctx.fillStyle = e.color;
  ctx.beginPath();
  ctx.moveTo(-5, 24);
  ctx.lineTo(5, 24);
  ctx.lineTo(0, 32);
  ctx.closePath();
  ctx.fill();

  // body
  const body = ctx.createRadialGradient(-8, -12, 3, 0, 0, 34);
  body.addColorStop(0, lighten(e.color));
  body.addColorStop(0.55, e.color);
  body.addColorStop(1, darken(e.color));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 23, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  // rim light
  ctx.strokeStyle = "rgba(255, 255, 255, .22)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 23, 28, 0, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  // specular
  ctx.fillStyle = "rgba(255, 255, 255, .38)";
  ctx.beginPath();
  ctx.ellipse(-8, -11, 5.5, 8.5, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawDuck(ctx, tg, t, gold) {
  const { x, y, rot, e } = tg;
  const dir = e.dir || 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(dir, 1);

  if (gold) {
    const glow = ctx.createRadialGradient(0, -4, 2, 0, -4, 46);
    glow.addColorStop(0, "rgba(255, 214, 120, .45)");
    glow.addColorStop(1, "rgba(255, 214, 120, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -4, 46, 0, Math.PI * 2);
    ctx.fill();
  }

  const metal = gold
    ? ["#fff2c4", "#f0c451", "#a8761b"]
    : ["#fff0c9", "#e6c79a", "#9c7a4e"];

  // body
  const body = ctx.createLinearGradient(0, -14, 0, 16);
  body.addColorStop(0, metal[0]);
  body.addColorStop(0.55, metal[1]);
  body.addColorStop(1, metal[2]);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-26, -2);
  ctx.quadraticCurveTo(-24, -13, -6, -13);
  ctx.quadraticCurveTo(12, -13, 20, -6);
  ctx.quadraticCurveTo(26, 2, 18, 10);
  ctx.quadraticCurveTo(2, 16, -14, 12);
  ctx.quadraticCurveTo(-26, 8, -26, -2);
  ctx.closePath();
  ctx.fill();

  // tail
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.lineTo(-40, -16);
  ctx.lineTo(-30, 2);
  ctx.closePath();
  ctx.fill();

  // neck + head
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.quadraticCurveTo(14, -20, 20, -22);
  ctx.quadraticCurveTo(28, -22, 28, -14);
  ctx.quadraticCurveTo(22, -6, 14, -3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(21, -22, 10, 9, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // beak
  ctx.fillStyle = gold ? "#ffd45f" : "#e59a3c";
  ctx.beginPath();
  ctx.moveTo(29, -24);
  ctx.lineTo(42, -20);
  ctx.lineTo(29, -16);
  ctx.closePath();
  ctx.fill();

  // eye
  ctx.fillStyle = "#2a1b10";
  ctx.beginPath();
  ctx.arc(24, -24, 1.9, 0, Math.PI * 2);
  ctx.fill();

  // wing detail
  ctx.strokeStyle = "rgba(120, 88, 45, .55)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.quadraticCurveTo(0, 4, 12, -1);
  ctx.stroke();

  // wheels
  ctx.fillStyle = "#3a2a18";
  for (const wx of [-10, 10]) {
    ctx.beginPath();
    ctx.arc(wx, 14, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 220, 160, .45)";
    ctx.beginPath();
    ctx.arc(wx, 14, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a2a18";
  }

  if (gold) {
    const twinkle = 0.5 + 0.5 * Math.sin(t * 9);
    ctx.globalAlpha = 0.35 + twinkle * 0.55;
    ctx.fillStyle = "#fff8dd";
    star(ctx, 2, -30 - twinkle * 2, 1 + twinkle * 1.5);
  }

  ctx.restore();
}

function star(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 5 : 2;
    ctx[i === 0 ? "moveTo" : "lineTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCan(ctx, tg) {
  const { x, y } = tg;
  ctx.save();
  ctx.translate(x, y);

  // contact shadow on the shelf
  ctx.fillStyle = "rgba(0, 0, 0, .35)";
  ctx.beginPath();
  ctx.ellipse(0, 26, 16, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createLinearGradient(-12, 0, 12, 0);
  g.addColorStop(0, darken(tg.e.color));
  g.addColorStop(0.4, tg.e.color);
  g.addColorStop(0.75, lighten(tg.e.color));
  g.addColorStop(1, darken(tg.e.color));
  ctx.fillStyle = g;
  ctx.fillRect(-12, -23, 24, 46);

  ctx.fillStyle = "rgba(247, 234, 210, .9)";
  ctx.fillRect(-12, -6, 24, 13);
  ctx.fillStyle = "rgba(30, 20, 40, .6)";
  ctx.fillRect(-7, -2, 14, 2);
  ctx.fillRect(-7, 2, 9, 2);

  ctx.fillStyle = "rgba(255, 255, 255, .35)";
  ctx.beginPath();
  ctx.ellipse(0, -23, 12, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0, 0, 0, .3)";
  ctx.beginPath();
  ctx.ellipse(0, 23, 12, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, .22)";
  ctx.fillRect(-8, -21, 2.5, 40);

  ctx.restore();
}

/* ────────────────────────────── effects ────────────────────────────────── */

function drawTracers(ctx, g) {
  for (const tr of g.tracers) {
    const p = 1 - tr.life / tr.max;
    const a = 1 - p;
    ctx.save();
    ctx.globalAlpha = a * 0.9;
    ctx.strokeStyle = tr.color;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tr.x0, tr.y0);
    ctx.lineTo(tr.x0 + (tr.x1 - tr.x0) * Math.min(1, p * 1.8), tr.y0 + (tr.y1 - tr.y0) * Math.min(1, p * 1.8));
    ctx.stroke();
    ctx.globalAlpha = a * 0.4;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(tr.x0, tr.y0);
    ctx.lineTo(tr.x1, tr.y1);
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles(ctx, g) {
  for (const p of g.particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === "circle") {
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === "shred") {
      ctx.beginPath();
      ctx.moveTo(-p.size, -p.size * 0.35);
      ctx.lineTo(p.size, -p.size * 0.6);
      ctx.lineTo(p.size * 0.7, p.size * 0.5);
      ctx.lineTo(-p.size * 0.8, p.size * 0.3);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
    }
    ctx.restore();
  }
}

function drawPopups(ctx, g) {
  for (const p of g.popups) {
    const a = Math.min(1, p.life / 0.35);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y);
    ctx.font = `900 ${p.size}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(20, 10, 6, .85)";
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
}

/* ────────────────────────────── the gun ────────────────────────────────── */

function gunAngle(g) {
  const ang = Math.atan2(g.pointer.y - GUN_PIVOT.y, g.pointer.x - GUN_PIVOT.x);
  return Math.max(-Math.PI + 0.34, Math.min(-0.34, ang));
}

function drawGun(ctx, g, t) {
  if (g.mode === "replay") return;
  const ang = gunAngle(g);
  const recoil = g.muzzle > 0 ? 7 * (g.muzzle / 0.09) : 0;

  ctx.save();
  ctx.translate(GUN_PIVOT.x, GUN_PIVOT.y);
  ctx.rotate(ang);
  ctx.translate(-recoil, 0);

  // stock
  const stock = ctx.createLinearGradient(0, -18, 0, 18);
  stock.addColorStop(0, "#7a4a29");
  stock.addColorStop(0.5, "#5a351d");
  stock.addColorStop(1, "#2e1a0e");
  ctx.fillStyle = stock;
  roundRect(ctx, 10, -17, 96, 34, 9);
  ctx.fill();

  // brass barrel
  const barrel = ctx.createLinearGradient(0, -9, 0, 9);
  barrel.addColorStop(0, "#f0cd8c");
  barrel.addColorStop(0.4, "#c99a4c");
  barrel.addColorStop(1, "#7a5620");
  ctx.fillStyle = barrel;
  roundRect(ctx, 92, -8.5, BARREL - 92, 17, 5);
  ctx.fill();

  // bands
  ctx.fillStyle = "rgba(90, 62, 22, .8)";
  ctx.fillRect(120, -9, 5, 18);
  ctx.fillRect(168, -9, 4, 18);

  // sight
  ctx.fillStyle = "#e9c07a";
  ctx.beginPath();
  ctx.moveTo(150, -9);
  ctx.lineTo(154, -18);
  ctx.lineTo(158, -9);
  ctx.closePath();
  ctx.fill();

  // cork at the muzzle
  ctx.fillStyle = "#e8cfa2";
  roundRect(ctx, BARREL - 6, -6.5, 12, 13, 4);
  ctx.fill();

  // trigger guard
  ctx.strokeStyle = "#a97a2e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(86, 18, 9, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // muzzle flash
  if (g.muzzle > 0) {
    const k = g.muzzle / 0.09;
    ctx.globalAlpha = k;
    const tipX = BARREL + 4;
    const glow = ctx.createRadialGradient(tipX, 0, 0, tipX, 0, 40);
    glow.addColorStop(0, "rgba(255, 240, 200, .95)");
    glow.addColorStop(0.4, "rgba(255, 180, 80, .5)");
    glow.addColorStop(1, "rgba(255, 140, 40, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(tipX, 0, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 246, 214, .95)";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 20 : 7;
      ctx[i === 0 ? "moveTo" : "lineTo"](tipX + Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // barrel tip in world space, used for tracers
  g.muzzlePos.x = GUN_PIVOT.x + Math.cos(ang) * (BARREL - recoil);
  g.muzzlePos.y = GUN_PIVOT.y + Math.sin(ang) * (BARREL - recoil);
}

function drawReticle(ctx, g, t) {
  if (g.mode === "replay") return;
  if (!g.pointer.inside) return;

  const { x, y } = g.pointer;
  const hover = g.world.targetAt(x, y);
  const color = hover ? "#ffd79a" : "rgba(233, 180, 95, .85)";
  const pulse = 1 + Math.sin(t * 4) * 0.04;

  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 13 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15);
    ctx.lineTo(Math.cos(a) * 21, Math.sin(a) * 21);
    ctx.stroke();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // reload progress ring
  if (g.reloading) {
    const p = Math.min(1, g.reloadT / g.reloadTime);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#ffe0a8";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawVignette(ctx) {
  const v = ctx.createRadialGradient(V.w / 2, V.h * 0.46, V.h * 0.34, V.w / 2, V.h * 0.5, V.h * 0.95);
  v.addColorStop(0, "rgba(0, 0, 0, 0)");
  v.addColorStop(1, "rgba(0, 0, 0, .62)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, V.w, V.h);
}

/* ────────────────────────────── helpers ────────────────────────────────── */

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

const shadeCache = new Map();

function shade(hex, amount) {
  const key = hex + amount;
  if (shadeCache.has(key)) return shadeCache.get(key);
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amount > 0) {
    r += (255 - r) * amount;
    g += (255 - g) * amount;
    b += (255 - b) * amount;
  } else {
    r *= 1 + amount;
    g *= 1 + amount;
    b *= 1 + amount;
  }
  const out = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  shadeCache.set(key, out);
  return out;
}

const lighten = (hex) => shade(hex, 0.3);
const darken = (hex) => shade(hex, -0.35);

export { TARGET_SPEC };
