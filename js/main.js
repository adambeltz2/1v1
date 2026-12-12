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
import { addResult, readBoard } from "./board.js";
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
  dailyBoard: $("daily-board"),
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
  ladderTitle: $("ladder-title"),
  ladderNote: $("ladder-note"),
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
let pendingWatch = null;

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

/**
 * The day's board: the three house pars plus every real result this device has
 * seen today, best first. A real result arrives by opening a challenge link.
 */
function dailyRows(seed) {
  const house = houseLadder(seed).map((g) => ({
    kind: "house",
    name: g.name,
    blurb: g.blurb,
    score: g.score,
    shots: g.shots,
  }));
  const real = readBoard(seed).map((e) => ({
    kind: e.you ? "you" : "real",
    name: e.name,
    blurb: e.you ? "You, today" : "Today's result",
    score: e.score,
    shots: e.shots,
  }));
  return [...house, ...real].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/**
 * The round to watch back: the nearest one ahead of you that has a shot log,
 * else the best one on the board. Your own row is never the one to watch.
 */
function watchRow(rows, score) {
  const watchable = (r) => r.kind !== "you" && r.shots && r.shots.length;
  const above = rows.filter((r) => r.score > score && watchable(r));
  return above[above.length - 1] ?? rows.find(watchable) ?? null;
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
    const rows = dailyRows(seed);
    const rivals = rows.filter((r) => r.kind === "real").length;
    el.dailyLabel.textContent = `${seed === TODAY ? "Today's round" : "Daily round"} · ${dailyLabelFromSeed(seed)}`;
    el.dailyBest.textContent = best > 0 ? best.toLocaleString("en-US") : "—";
    el.dailyPars.innerHTML = rows
      .slice(0, 4)
      .map(
        (r) =>
          `<li class="${best >= r.score ? "is-cleared" : ""}"><span>${r.name}</span><b>${r.score.toLocaleString("en-US")}</b></li>`,
      )
      .join("");
    el.dailyBoard.textContent = rivals
      ? `${rivals} real ${rivals === 1 ? "result" : "results"} on today's board`
      : "No real rivals yet — send your link";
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
  const opponentShots = rival ? rival.shots : pendingWatch?.shots ?? [];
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

/** Paint the day's board: house pars and real results, best first. */
function paintDayBoard(rows, mine) {
  const rivals = rows.filter((r) => r.kind === "real");

  el.ladderTitle.classList.remove("is-hidden");
  el.ladderNote.classList.remove("is-hidden");
  el.ladderNote.textContent = rivals.length
    ? "Real results, kept on this device. No accounts, no server."
    : "Open a challenge link and that rival lands here.";

  /* Top of the board, plus your own row wherever it ranks. */
  const shown = rows.slice(0, 8);
  const mineRow = rows.find((r) => r.kind === "you");
  if (mineRow && !shown.includes(mineRow)) shown.push(mineRow);

  el.ladder.classList.remove("is-hidden");
  el.ladder.innerHTML = shown
    .map((r) => {
      const rank = rows.indexOf(r) + 1;
      const done = mine >= r.score;
      return `<li class="${done ? "is-cleared" : ""} ${r.kind === "you" ? "is-you" : ""}">
        <span class="ladder__rank">${rank}</span>
        <span class="ladder__name">${r.name}</span>
        <span class="ladder__blurb">${r.blurb}</span>
        <span class="ladder__par">${r.score.toLocaleString("en-US")}</span>
        <span class="ladder__mark">${done ? "✓" : "—"}</span>
      </li>`;
    })
    .join("");
}

function showResults(result, previousBest = readBest()) {
  showScreen("results");
  el.hud.classList.remove("is-hidden");
  el.ladder.classList.add("is-hidden");
  el.ladderTitle.classList.add("is-hidden");
  el.ladderNote.classList.add("is-hidden");

  const mine = Math.round(result.score);
  const rival = activeRival();
  const daily = isDailySeed(currentSeed);

  /* Your best of the day joins the board, so the next player sees a real result. */
  if (daily && mine > 0) {
    addResult(currentSeed, {
      name: playerName(),
      score: Math.max(mine, readDailyBest(currentSeed)),
      shots: result.shots,
      you: true,
    });
  }

  /* The day's board shows whether you came from a challenge or from the title. */
  const rows = daily ? dailyRows(currentSeed) : [];
  pendingWatch = daily ? watchRow(rows, mine) : null;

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

    const rivals = rows.filter((r) => r.kind === "real");
    const ahead = rows.filter((r) => r.score > mine);
    const next = ahead.length ? ahead[ahead.length - 1] : null;

    if (next) {
      el.verdict.textContent = `${next.name} stays ahead`;
      el.verdict.classList.add("verdict--lose");
    } else {
      el.verdict.textContent = rows.length > 1 ? "Top of the day" : "House cleared";
      el.scoreOut.classList.add("is-win");
    }

    if (!rivals.length) {
      el.note.textContent = "No real rivals yet today. Send your link: every result that comes back lands on this board.";
    } else if (!next) {
      el.note.textContent =
        rivals.length === 1
          ? "You lead the one real result today. Send the link and make them beat it."
          : `You lead ${rivals.length} real results today. Send the link and make them beat it.`;
    } else {
      el.note.textContent = `${next.name} is ${(next.score - mine).toLocaleString("en-US")} ahead of you.`;
    }
  } else {
    el.scoreboardThem.classList.add("is-hidden");
    el.scoreVs.classList.add("is-hidden");
    el.verdict.classList.add("is-hidden");
    el.note.textContent =
      mine > previousBest && mine > 0
        ? "A new personal best. Now make someone else sweat."
        : "Round locked in. Send the link and let them try to beat it.";
  }

  if (rows.length) paintDayBoard(rows, mine);

  const link = buildChallengeUrl({
    seed: currentSeed,
    score: mine,
    name: playerName(),
    shots: result.shots,
  });
  el.shareLink.value = link;

  const canWatch = rival ? challenge.shots.length > 0 : !!pendingWatch;
  el.watchBtn.classList.toggle("is-hidden", !canWatch);
  el.watchBtn.textContent = rival ? "Watch the duel" : `Watch vs ${pendingWatch?.name ?? "Gold"}`;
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

/* A challenge link is a real result for that day: put it on the board before
   the title paints, so the card can show who is waiting. */
if (challenge.hasResult && isDailySeed(challenge.seed)) {
  addResult(challenge.seed, {
    name: challenge.name ?? "A friend",
    score: challenge.score,
    shots: challenge.shots,
  });
}

/* A best from earlier today stays on the board even before you shoot again. */
if (isDailySeed(currentSeed)) {
  const bestToday = readDailyBest(currentSeed);
  if (bestToday > 0) {
    addResult(currentSeed, { name: cleanName(readStore(NAME_KEY) || "Shooter"), score: bestToday, shots: [], you: true });
  }
}

el.nameInput.value = readStore(NAME_KEY) ?? "";
el.bestScore.textContent = readBest().toLocaleString("en-US");
el.soundBtn.setAttribute("aria-pressed", sound.muted ? "false" : "true");
el.soundBtn.textContent = sound.muted ? "✕" : "♪";

renderAdSlot(el.adSlot);
paintTitle();
track("land", challenge.hasResult ? "challenge" : isDailySeed(titleSeed()) ? "daily" : "seed");
