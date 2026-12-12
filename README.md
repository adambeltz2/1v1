# Carnival Duel

## ▶ [Play the game →](https://adambeltz2.github.io/1v1/)

A 30-second shooting gallery you play against someone who isn't there. Cork guns,
balloons, tin ducks; no accounts, no server, no build step.

- **Today's board:** the daily round ranks your best against the house pars and
  against every real result you have a link for.

- **Play:** [adambeltz2.github.io/1v1](https://adambeltz2.github.io/1v1/)
- **Daily round:** the same thirty seconds for everyone, every day, against three
  house ghosts.
- **Duel:** finish a round, copy the link, send it. They get the identical round on
  their own schedule and you get a rematch link back.

## How the async duel works

A round is entirely derived from one seed, so "the same round" needs no server:
the seed goes in the URL and each browser replays it deterministically
(`js/rng.js` seeds every schedule, spawn and drift in `js/waves.js`).

A finished round turns into a link like:

```
https://adambeltz2.github.io/1v1/?c=K7QM2X&s=4820&n=Ava&l=AAE7gF0CAQ...
```

| Param | Meaning |
| --- | --- |
| `c` | seed — upper-case alphanumerics, up to 12 chars |
| `s` | final score |
| `n` | player name, sanitised to 12 chars |
| `l` | shot log, base64url |

The shot log is 7 bytes per shot (`t` in hundredths of a second, `x`, `y`, hit kind),
capped at 120 shots. It is what lets the rival watch your round back at 3× speed, and
it is re-scored locally with the same rules as the live round (`scoreShots` in
`js/ghosts.js`), so the log and the score in the URL can disagree — see *Limits*.
A shot passes through whatever it meets, so one shot can pop a whole stack; the log
keeps only the nearest kind, and a log-only re-score undercounts those shots.

## The daily round

The seed for a day is its local calendar date: `D20261207`. Everyone who plays on
that day gets the same thirty seconds.

The three pars are not recordings. They are procedural players that play whatever
seed they are handed, with aim error as the only knob (`js/ghosts.js`), so a par is
always exactly reproducible from the date and the ladder can never be gamed by
copying someone's shot log:

| Ghost | Blurb | Aim error |
| --- | --- | --- |
| Bronze | Dusty cork gun | 42 px |
| Silver | Steady hand | 33 px |
| Gold | Fair champion | 27 px |

### The day's board

The results screen shows **Today's board**: the three house pars and every real
result the device knows about that day, ranked together. A real result gets on the
board by opening a challenge link — the score, name and shot log are already in the
URL — and your own best of the day is added as you play. Best score per name, one row
for you, the top twelve kept and the rest dropped.

There is no server behind it. The board is built in the browser from those links and
kept in `localStorage`, so it is per device and per browser. A device that has never
opened a link shows the house pars alone: *No real rivals yet — send your link.*

**Watch** replays the round just ahead of you if it has a shot log, whether that is a
human or a ghost, so the score you have to beat can be watched back.

## Scoring

| Target | Points |
| --- | --- |
| Balloon | 100 |
| Tin duck | 150 |
| Can | 60 |
| Gold duck | 500 |

Hits in a row multiply: 3 in a row → ×2, 6 → ×3, 9 → ×4. A miss resets it. Six corks,
0.9 s reload, 0.08 s between shots.

## Run it locally

ES modules need a real origin — opening `index.html` from disk will not work.

```sh
python3 -m http.server 3000
# then open http://localhost:3000
```

There is no build, no package manager and nothing to install.

## Deploy

`.github/workflows/pages.yml` publishes the repo root to GitHub Pages on every push
to `main`. The one-time setup is in the repository's **Settings → Pages → Source:
GitHub Actions**. Static files only — no server code runs, so anything that needs
a backend (a global ladder, verified scores) cannot live here.

## Layout

```
index.html            screens: title, play, results
styles.css            marquee-night styling
js/main.js            screen wiring, daily card, house ladder, results
js/game.js            the round: timer, firing, combo, replay playback
js/waves.js           seeded target schedule, positions, hitboxes
js/render.js          canvas booth art, targets, gun, reticle
js/audio.js           Web Audio synth (no audio files)
js/share.js           challenge links + shot log encoding
js/daily.js           date seeds and per-day best score
js/board.js           the day's board: real results kept on this device
js/ghosts.js          house ghosts and shot-log scoring
js/adslot.js          optional house-ad slot, off unless configured
js/stats.js           opt-in usage counters, off outside the live site
js/rng.js             seeded PRNG and seed helpers
```

## Limits

- **Scores are not verified.** Everything runs in the browser, so the score and shot
  log in a link are whatever the sender's browser reported, and the day's board takes
  them at their word. Fine among friends; not a ranking you can trust at scale.
- **Ghost replays are reconstructions.** The replay shows the round your rival's log
  describes, not a screen recording of it.
- **Local bests are per device and per browser.** Clearing site data clears them.
- **A challenge is only valid on its own seed.** Open the link, play that round, and
  the result compares; play any other round and the rival is ignored.

## Privacy

Your name and best scores sit in `localStorage`. A challenge link carries your name,
score and shot log in its query string, so treat the link itself as public.

## Usage tracking

`js/stats.js` counts six things through [GoatCounter](https://www.goatcounter.com/):
a landing (`daily`, `challenge` or `seed`), a round starting and finishing (with the
round's kind), which house ghost a daily round cleared, a challenge link being
copied, and a replay being watched. They arrive as paths such as
`carnival-duel/round/start/daily`.

Nothing else goes out: no cookies, no names and no scores, so a challenge link never
lands in an analytics report. `no_onload` is set, so the site never counts a pageview
per challenge URL; only the events above are counted. GoatCounter's own `q` field
(the page's query string) is blanked before the first hit is sent, so the `?c=…&n=…`
of a challenge link is never reported either.

It reports to `https://adambeltz.goatcounter.com`. The subdomain lives in
`GOATCOUNTER_SITE` at the top of `js/stats.js`; an empty string turns tracking off:

```js
export const GOATCOUNTER_SITE = "adambeltz"; // "" to turn it off
```

Even then it only runs on `adambeltz2.github.io`. Anywhere else — localhost, a fork,
a `file://` copy — the module returns before doing anything: no script is fetched,
`window.goatcounter` is never created, and the page still makes no third-party
requests.
