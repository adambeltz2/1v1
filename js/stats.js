/* Usage tracking: a handful of anonymous counters through GoatCounter.
   Inert everywhere except the live GitHub Pages origin, and inert even there
   until GOATCOUNTER_SITE is filled in. No cookies, no query strings, no names
   and no scores: only which screen was reached and which kind of round ran. */

/* Your GoatCounter subdomain: "yourname" for https://yourname.goatcounter.com.
   An empty string keeps tracking off. */
export const GOATCOUNTER_SITE = "adambeltz";

const LIVE_HOST = "adambeltz2.github.io";
const PREFIX = "carnival-duel";

let booted = false;
const queue = [];

/** True only on the deployed site, with a site id configured. */
function live() {
  return (
    GOATCOUNTER_SITE !== "" &&
    typeof window !== "undefined" &&
    window.location?.hostname === LIVE_HOST
  );
}

function count(path) {
  const gc = window.goatcounter;
  if (!gc || typeof gc.count !== "function") return false;
  try {
    gc.count({ path, title: path, event: true });
    return true;
  } catch {
    return false;
  }
}

/* count.js always sends location.search as its `q` parameter, and on a challenge
   link that is the sender's name, score and shot log. Blank it before the first
   hit goes out: count.js drops empty values, so no query string is reported. */
function blankQueryString() {
  const gc = window.goatcounter;
  if (!gc || typeof gc.get_data !== "function") return;
  const getData = gc.get_data;
  gc.get_data = (vars) => {
    const data = getData(vars);
    if (data) data.q = "";
    return data;
  };
}

function boot() {
  if (booted) return;
  booted = true;

  /* no_onload: this module decides what counts, so a unique challenge URL
     never becomes its own pageview. */
  window.goatcounter = { no_onload: true, allow_local: false };

  const endpoint = `https://${GOATCOUNTER_SITE}.goatcounter.com/count`;
  const script = document.createElement("script");
  script.async = true;
  /* count.js only exists on GoatCounter's CDN; the site subdomain serves the
     /count endpoint alone and answers 404 for /count.js. */
  script.src = "https://gc.zgo.at/count.js";
  /* count.js reads the endpoint from this attribute, so set it as if it had
     been written into the page by hand. */
  script.setAttribute("data-goatcounter", endpoint);
  script.addEventListener("load", () => {
    blankQueryString();
    for (const path of queue.splice(0)) count(path);
  });
  script.addEventListener("error", () => {
    /* blocked or offline: drop the backlog rather than retrying forever */
    queue.length = 0;
  });
  document.head.append(script);
}

/** Count one event, e.g. track("round/start", "daily"). */
export function track(name, detail) {
  if (!live()) return;

  const path = `${PREFIX}/${name}${detail ? `/${detail}` : ""}`;
  boot();
  if (!count(path) && queue.length < 32) queue.push(path);
}
