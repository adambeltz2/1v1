/* App wiring: screens, the daily round, house ghosts, challenge links. */

import { Sound } from "./audio.js";
import { parseChallenge, buildChallengeUrl, cleanName, copyText } from "./share.js";
import { randomSeed, sanitizeSeed, seedToInt } from "./rng.js";
import { Game } from "./game.js";
import {
  dailySeed,
  isDailySeed,
  dailyLabelFromSeed,
  readDailyBest,
  writeDailyBest,
} from "./daily.js";
import { buildHouseLadder } from "./ghosts.js";
import { renderAdSlot } from "./adslot.js";
import { track } from "./stats.js";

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
  dailyCard: $("daily-card"),
  dailyLabel: $("daily-label"),
  dailyPars: $("daily-pars"),
  dailyBest: $("daily-best"),
  hud: document.querySelector(".hud"),
  scoreOut: $("score-you"),
  scoreYouName: $("score-you-name"),
  scoreThem: $("score-them"),
  scoreThemName: $("score-them-name"),
  scoreboardThem: $("scoreboard-them"),
  scoreVs: $("score-vs"),
  verdict: $("verdict"),
  note: $("results-note"),
  ladder: $("ladder"),
  shareLink: $("share-link"),
  copyBtn: $("btn-copy"),
  watchBtn: $("btn-watch"),
  againBtn: $("btn-again"),
  newBtn: $("btn-new"),
  homeBtn: $("btn-home"),
  skipBtn: $("btn-skip"),
  replayBar: $("replay-bar"),
  soundBtn: $("btn-sound"),
  adSlot: $("ad-slot"),
};

const sound = new Sound();
const challenge = parseChallenge();
const TODAY = dailySeed();

let currentSeed = sanitizeSeed(challenge.seed ?? TODAY);
let lastRound = null;
let pendingGhost = null;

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

/* ── storage ───────────────────────────────────────────────────────────── */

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

/* ── house ghosts ──────────────────────────────────────────────────────── */

const ghostCache = new Map();

/** The three par runs for a seed, easiest first. Built once per seed. */
function houseLadder(seed) {
  if (!ghostCache.has(seed)) {
    ghostCache.set(seed, buildHouseLadder(seedToInt(seed)));
  }
  return ghostCache.get(seed);
}

/** The ghost standing between you and the next rung. */
function nextGhost(ladder, score) {
  return ladder.find((g) => score < g.score) ?? ladder[ladder.length - 1] ?? null;
}

/* ── state helpers ─────────────────────────────────────────────────────── */

/** What the title screen would start: a challenge's round, else today's. */
function titleSeed() {
  return sanitizeSeed(challenge.seed ?? TODAY);
}

/** The friend challenge, only if we are still playing *that* round. */
function activeRival() {
  return challenge.hasResult && challenge.seed === currentSeed ? challenge : null;
}

/** Which kind of round this is, for counters only. */
function roundMode(seed) {
  if (!isDailySeed(seed)) return "practice";
  return activeRival() ? "challenge" : "daily";
}

/** The shape of a finished round; never the score and never the name. */
function trackRound(result) {
  const mode = roundMode(currentSeed);
  track("round/finish", mode);
  if (mode === "daily") {
    const cleared = houseLadder(currentSeed).filter((g) => result.score >= g.score);
    track("daily/cleared", cleared.length ? cleared[cleared.length - 1].id : "none");
  }
}

function showScreen(name) {
  for (const [key, node] of Object.entries(screens)) {
    node.classList.toggle("screen--active", key === name);
  }
}

/* ── title ─────────────────────────────────────────────────────────────── */

function paintTitle() {
  const seed = titleSeed();
  const rival = challenge.hasResult && challenge.seed === seed ? challenge : null;

  if (rival) {
    el.banner.classList.remove("is-hidden");
    el.bannerName.textContent = rival.name ?? "A friend";
    el.bannerScore.textContent = rival.score.toLocaleString("en-US");
    el.startBtn.textContent = "Accept the challenge";
  } else {
    el.banner.classList.add("is-hidden");
    if (isDailySeed(seed)) {
      el.startBtn.textContent = seed === TODAY ? "Play today's round" : "Play that day's round";
    } else {
      el.startBtn.textContent = "Play the shared round";
    }
  }

  const showDaily = !rival && isDailySeed(seed);
  el.dailyCard.classList.toggle("is-hidden", !showDaily);
  if (showDaily) {
    const best = readDailyBest(seed);
    el.dailyLabel.textContent = `${seed === TODAY ? "Today's round" : "Daily round"} · ${dailyLabelFromSeed(seed)}`;
    el.dailyBest.textContent = best > 0 ? best.toLocaleString("en-US") : "—";
    el.dailyPars.innerHTML = houseLadder(seed)
      .map(
        (g) =>
          `<li class="${best >= g.score ? "is-cleared" : ""}"><span>${g.name}</span><b>${g.score.toLocaleString("en-US")}</b></li>`,
      )
      .join("");
  }
}

/* ── round ─────────────────────────────────────────────────────────────── */

function startRound(seed) {
  currentSeed = sanitizeSeed(seed);
  writeStore(NAME_KEY, playerName());
  track("round/start", roundMode(currentSeed));

  showScreen("play");
  el.replayBar.classList.add("is-hidden");
  el.hud.classList.remove("is-hidden");
  el.ladder.classList.add("is-hidden");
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
    if (isDailySeed(currentSeed)) writeDailyBest(currentSeed, result.score);
    trackRound(result);
    showResults(result, previousBest);
  };

  game.start({ seed: currentSeed, mode: "play" });
}

function watchDuel() {
  const rival = activeRival();
  const opponentShots = rival ? rival.shots : pendingGhost?.shots ?? [];
  if (!lastRound || !opponentShots.length) return;

  track("replay/watch", rival ? "rival" : "house");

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
    shotsB: opponentShots,
    speed: 3,
  });
}

/* ── results ───────────────────────────────────────────────────────────── */

function showResults(result, previousBest = readBest()) {
  showScreen("results");
  el.hud.classList.remove("is-hidden");
  el.ladder.classList.add("is-hidden");

  const mine = Math.round(result.score);
  const rival = activeRival();
  const daily = !rival && isDailySeed(currentSeed);
  const ladder = daily ? houseLadder(currentSeed) : [];
  pendingGhost = daily ? nextGhost(ladder, mine) : null;

  el.scoreOut.textContent = mine.toLocaleString("en-US");
  el.scoreYouName.textContent = playerName();
  el.verdict.classList.remove("is-hidden", "verdict--lose");
  el.scoreOut.classList.remove("is-win");

  if (rival) {
    const rivalName = rival.name ?? "Rival";
    el.scoreboardThem.classList.remove("is-hidden");
    el.scoreVs.classList.remove("is-hidden");
    el.scoreThem.textContent = rival.score.toLocaleString("en-US");
    el.scoreThemName.textContent = rivalName;

    const diff = mine - rival.score;
    if (diff > 0) {
      el.verdict.textContent = "You win";
      el.scoreOut.classList.add("is-win");
      el.note.textContent = `You beat ${rivalName} by ${diff.toLocaleString("en-US")}. Send the link back for a rematch.`;
    } else if (diff < 0) {
      el.verdict.textContent = "You lose";
      el.verdict.classList.add("verdict--lose");
      el.note.textContent = `${rivalName} had you by ${Math.abs(diff).toLocaleString("en-US")}. Same round, one more go?`;
    } else {
      el.verdict.textContent = "Dead heat";
      el.note.textContent = "Identical scores. There is only one way to settle this.";
    }
  } else if (daily) {
    el.scoreboardThem.classList.add("is-hidden");
    el.scoreVs.classList.add("is-hidden");

    const cleared = ladder.filter((g) => mine >= g.score);
    const next = nextGhost(ladder, mine);

    if (cleared.length) {
      el.verdict.textContent = `${cleared[cleared.length - 1].name} cleared`;
      el.scoreOut.classList.add("is-win");
    } else {
      el.verdict.textContent = "House wins";
      el.verdict.classList.add("verdict--lose");
    }

    if (next && mine < next.score) {
      el.note.textContent = `${next.name} needs ${(next.score - mine).toLocaleString("en-US")} more.`;
    } else {
      el.note.textContent = "Every ghost down. Now send it to a human.";
    }

    el.ladder.classList.remove("is-hidden");
    el.ladder.innerHTML = ladder
      .map((g) => {
        const done = mine >= g.score;
        return `<li class="${done ? "is-cleared" : ""}">
          <span class="ladder__name">${g.name}</span>
          <span class="ladder__blurb">${g.blurb}</span>
          <span class="ladder__par">${g.score.toLocaleString("en-US")}</span>
          <span class="ladder__mark">${done ? "✓" : "—"}</span>
        </li>`;
      })
      .join("");
  } else {
    el.scoreboardThem.classList.add("is-hidden");
    el.scoreVs.classList.add("is-hidden");
    el.verdict.classList.add("is-hidden");
    el.note.textContent =
      mine > previousBest && mine > 0
        ? "A new personal best. Now make someone else sweat."
        : "Round locked in. Send the link and let them try to beat it.";
  }

  const link = buildChallengeUrl({
    seed: currentSeed,
    score: mine,
    name: playerName(),
    shots: result.shots,
  });
  el.shareLink.value = link;

  const canWatch = rival ? challenge.shots.length > 0 : daily && ladder.length > 0;
  el.watchBtn.classList.toggle("is-hidden", !canWatch);
  el.watchBtn.textContent = rival ? "Watch the duel" : `Watch vs ${pendingGhost?.name ?? "Gold"}`;
  el.againBtn.textContent = "Rematch";
}

/* ── events ────────────────────────────────────────────────────────────── */

el.startBtn.addEventListener("click", () => startRound(titleSeed()));
el.againBtn.addEventListener("click", () => startRound(currentSeed));
el.newBtn.addEventListener("click", () => startRound(randomSeed()));
el.homeBtn.addEventListener("click", () => {
  paintTitle();
  showScreen("title");
});
el.watchBtn.addEventListener("click", watchDuel);

el.skipBtn.addEventListener("click", () => {
  game.stop();
  el.replayBar.classList.add("is-hidden");
  if (lastRound) showResults(lastRound);
});

el.copyBtn.addEventListener("click", async () => {
  const ok = await copyText(el.shareLink.value);
  track("share/copy", ok ? "copied" : "manual");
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

renderAdSlot(el.adSlot);
paintTitle();
track("land", challenge.hasResult ? "challenge" : isDailySeed(titleSeed()) ? "daily" : "seed");
