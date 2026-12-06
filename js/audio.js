/* Tiny Web Audio synth: no audio files, everything is generated on the fly. */

const STORAGE_KEY = "carnival-duel:muted";

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = readMuted();
  }

  /** Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    try {
      localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
    } catch {
      /* storage can be blocked; the setting just will not persist */
    }
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  get ready() {
    return !!this.ctx && !this.muted;
  }

  tone({ freq, dur = 0.14, type = "sine", gain = 0.3, slideTo = null, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise({ dur = 0.12, gain = 0.25, freq = 1400, q = 0.9, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  shot() {
    this.noise({ dur: 0.09, gain: 0.32, freq: 900, q: 0.6 });
    this.tone({ freq: 220, slideTo: 90, dur: 0.09, type: "triangle", gain: 0.18 });
  }

  hitBalloon() {
    this.noise({ dur: 0.12, gain: 0.4, freq: 2200, q: 0.8 });
    this.tone({ freq: 660, slideTo: 300, dur: 0.1, type: "square", gain: 0.1 });
  }

  hitCan() {
    this.tone({ freq: 540, slideTo: 320, dur: 0.13, type: "square", gain: 0.12 });
    this.noise({ dur: 0.08, gain: 0.22, freq: 3200, q: 1.6 });
  }

  hitDuck() {
    this.tone({ freq: 880, dur: 0.09, type: "triangle", gain: 0.22 });
    this.tone({ freq: 1320, dur: 0.13, type: "triangle", gain: 0.16, delay: 0.05 });
  }

  gold() {
    [660, 880, 1100, 1320].forEach((f, i) => {
      this.tone({ freq: f, dur: 0.2, type: "triangle", gain: 0.2, delay: i * 0.06 });
    });
  }

  miss() {
    this.noise({ dur: 0.1, gain: 0.14, freq: 380, q: 0.5 });
  }

  reload() {
    this.tone({ freq: 300, dur: 0.06, type: "square", gain: 0.1 });
    this.noise({ dur: 0.06, gain: 0.16, freq: 1800, q: 1.2 });
  }

  reloadDone() {
    this.tone({ freq: 520, dur: 0.07, type: "square", gain: 0.12 });
    this.tone({ freq: 780, dur: 0.06, type: "square", gain: 0.1, delay: 0.05 });
  }

  tick() {
    this.tone({ freq: 1180, dur: 0.05, type: "square", gain: 0.12 });
  }

  go() {
    this.tone({ freq: 520, dur: 0.1, type: "square", gain: 0.14 });
    this.tone({ freq: 1040, dur: 0.18, type: "square", gain: 0.12, delay: 0.09 });
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone({ freq: f, dur: 0.32, type: "triangle", gain: 0.18, delay: i * 0.11 });
    });
  }
}

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
