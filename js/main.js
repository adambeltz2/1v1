/* App wiring: screens, name, challenge links, the round, the results. */

import { Sound } from "./audio.js";
import { parseChallenge, buildChallengeUrl, cleanName, copyText } from "./share.js";
import { randomSeed, sanitizeSeed } from "./rng.js";
import { Game } from "./game.js";

const $ = (id) => document.getElementById(id);
const NAME_KEY = "carnival-duel:name";
const BEST_KEY = "carnival-duel:best";

const screens = {
  title: $("screen-title"),
  play: $("screen-play"),
  results: $("screen-results"),
};

const el = {
  nameInput: $("name-input"),
  bestScore: $("best-score"),
  startBtn: $("btn-start"),
  howBtn: $("btn-how"),
  how: $("how"),
  banner: $("challenge-banner"),
  bannerName: $("challenger-name"),
  bannerScore: $("challenger-score"),
  hud: document.querySelector(".hud"),
  scoreOut: $("score-you"),
  scoreYouName: $("score-you-name"),
  scoreThem: $("score-them"),
  scoreThemName: $("score-them-name"),
  scoreboardThem: $("scoreboard-them"),
  scoreVs: $("score-vs"),
  verdict: $("verdict"),
  note: $("results-note"),
  shareLink: $("share-link"),
  copyBtn: $("btn-copy"),
  watchBtn: $("btn-watch"),
  againBtn: $("btn-again"),
  newBtn: $("btn-new"),
  homeBtn: $("btn-home"),
  skipBtn: $("btn-skip"),
  replayBar: $("replay-bar"),
  soundBtn: $("btn-sound"),
};

const sound = new Sound();
const challenge = parseChallenge();

let currentSeed = sanitizeSeed(challenge.seed ?? randomSeed());
let lastRound = null;

const game = new Game({
  canvas: $("canvas"),
  hud: {
    scoreEl: $("hud-score"),
    timerEl: $("hud-timer"),
    comboEl: $("hud-combo"),
    ammoEl: $("hud-ammo"),
    countdownEl: $("countdown"),
  },
  sound,
  onEnd: null,
});

/* ── storage helpers ───────────────────────────────────────────────────── */

function readStore(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the setting simply will not persist */
  }
}

function readBest() {
  const n = parseInt(readStore(BEST_KEY) ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}

function saveBest(score) {
  if (score > readBest()) {
    writeStore(BEST_KEY, String(Math.round(score)));
    el.bestScore.textContent = Math.round(score).toLocaleString("en-US");
  }
}

function playerName() {
  return cleanName(el.nameInput.value || readStore(NAME_KEY) || "Shooter");
}

/* ── screens ───────────────────────────────────────────────────────────── */

function showScreen(name) {
  for (const [key, node] of Object.entries(screens)) {
    node.classList.toggle("screen--active", key === name);
  }
}

/* ── round ─────────────────────────────────────────────────────────────── */

function startRound(seed) {
  currentSeed = sanitizeSeed(seed);
  writeStore(NAME_KEY, playerName());

  showScreen("play");
  el.replayBar.classList.add("is-hidden");
  el.hud.classList.remove("is-hidden");
  $("hud-score").textContent = "0";
  $("hud-timer").textContent = "30.0";

  sound.unlock();

  game.onEnd = (result, mode) => {
    if (mode === "replay") {
      el.replayBar.classList.add("is-hidden");
      if (lastRound) showResults(lastRound);
      return;
    }
    const previousBest = readBest();
    lastRound = result;
    saveBest(result.score);
    showResults(result, previousBest);
  };

  game.start({ seed: currentSeed, mode: "play" });
}

function watchDuel() {
  if (!lastRound || !challenge.shots.length) return;

  showScreen("play");
  el.hud.classList.add("is-hidden");
  el.replayBar.classList.remove("is-hidden");

  game.onEnd = () => {
    el.replayBar.classList.add("is-hidden");
    if (lastRound) showResults(lastRound);
  };

  game.start({
    seed: currentSeed,
    mode: "replay",
    shotsA: lastRound.shots,
    shotsB: challenge.shots,
    speed: 3,
  });
}

/* ── results ───────────────────────────────────────────────────────────── */

function showResults(result, previousBest = readBest()) {
  showScreen("results");
  el.hud.classList.remove("is-hidden");

  const mine = Math.round(result.score);
  const rival = challenge.hasResult ? challenge.score : null;
  const rivalName = challenge.name ?? "Rival";

  el.scoreOut.textContent = mine.toLocaleString("en-US");
  el.scoreYouName.textContent = playerName();

  if (rival === null) {
    el.verdict.classList.add("is-hidden");
    el.scoreboardThem.classList.add("is-hidden");
    el.scoreVs.classList.add("is-hidden");
    el.scoreOut.classList.remove("is-win");
    el.note.textContent =
      mine > previousBest && mine > 0
        ? "A new personal best. Now make someone else sweat."
        : "Round locked in. Send the link and let them try to beat it.";
  } else {
    el.scoreboardThem.classList.remove("is-hidden");
    el.scoreVs.classList.remove("is-hidden");
    el.scoreThem.textContent = rival.toLocaleString("en-US");
    el.scoreThemName.textContent = rivalName;

    const diff = mine - rival;
    el.verdict.classList.remove("is-hidden", "verdict--lose");

    if (diff > 0) {
      el.verdict.textContent = "You win";
      el.scoreOut.classList.add("is-win");
      el.note.textContent = `You beat ${rivalName} by ${diff.toLocaleString("en-US")}. Send the link back for a rematch.`;
    } else if (diff < 0) {
      el.verdict.textContent = "You lose";
      el.verdict.classList.add("verdict--lose");
      el.scoreOut.classList.remove("is-win");
      el.note.textContent = `${rivalName} had you by ${Math.abs(diff).toLocaleString("en-US")}. Same round, one more go?`;
    } else {
      el.verdict.textContent = "Dead heat";
      el.scoreOut.classList.remove("is-win");
      el.note.textContent = "Identical scores. There is only one way to settle this.";
    }
    if (diff > 0) el.scoreOut.classList.add("is-win");
  }

  const link = buildChallengeUrl({
    seed: currentSeed,
    score: mine,
    name: playerName(),
    shots: result.shots,
  });
  el.shareLink.value = link;

  el.watchBtn.classList.toggle("is-hidden", !(rival !== null && challenge.shots.length > 0));
  el.againBtn.textContent = "Rematch";
}

/* ── events ────────────────────────────────────────────────────────────── */

el.startBtn.addEventListener("click", () => startRound(currentSeed));
el.againBtn.addEventListener("click", () => startRound(currentSeed));
el.newBtn.addEventListener("click", () => startRound(randomSeed()));
el.homeBtn.addEventListener("click", () => showScreen("title"));
el.watchBtn.addEventListener("click", watchDuel);

el.skipBtn.addEventListener("click", () => {
  game.stop();
  el.replayBar.classList.add("is-hidden");
  if (lastRound) showResults(lastRound);
});

el.copyBtn.addEventListener("click", async () => {
  const ok = await copyText(el.shareLink.value);
  el.copyBtn.textContent = ok ? "Copied" : "Select";
  if (!ok) {
    el.shareLink.focus();
    el.shareLink.select();
  }
  setTimeout(() => {
    el.copyBtn.textContent = "Copy";
  }, 1700);
});

el.soundBtn.addEventListener("click", () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  el.soundBtn.setAttribute("aria-pressed", sound.muted ? "false" : "true");
  el.soundBtn.textContent = sound.muted ? "✕" : "♪";
});

el.howBtn.addEventListener("click", () => {
  const open = el.how.classList.toggle("is-hidden");
  el.howBtn.setAttribute("aria-expanded", open ? "false" : "true");
});

el.nameInput.addEventListener("change", () => writeStore(NAME_KEY, playerName()));

/* ── boot ──────────────────────────────────────────────────────────────── */

el.nameInput.value = readStore(NAME_KEY) ?? "";
el.bestScore.textContent = readBest().toLocaleString("en-US");
el.soundBtn.setAttribute("aria-pressed", sound.muted ? "false" : "true");
el.soundBtn.textContent = sound.muted ? "✕" : "♪";

if (challenge.hasResult) {
  el.banner.classList.remove("is-hidden");
  el.bannerName.textContent = challenge.name ?? "A friend";
  el.bannerScore.textContent = challenge.score.toLocaleString("en-US");
  el.startBtn.textContent = "Accept the challenge";
} else if (challenge.seed) {
  el.startBtn.textContent = "Play the shared round";
}
