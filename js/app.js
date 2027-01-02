// App shell: routing, player loading, global filters, download status.
import { $, esc, fmtN } from "./ui.js";
import { prepare, applyFilters, DEFAULT_FILTERS, PERIODS, LENGTHS, civName } from "./data.js";
import { registerIcons, ico, img } from "./icons.js";
import { CONFIG } from "./config.js";
import { takeLinkKeys, loadKeyring, privateProfiles, decryptFile, savedKeys } from "./secure.js";
import * as product from "./pages/product.js";
import * as players from "./pages/players.js";
import * as overview from "./pages/overview.js";
import * as landmarks from "./pages/landmarks.js";
import * as units from "./pages/units.js";
import * as ages from "./pages/ages.js";
import * as tech from "./pages/tech.js";
import * as twotc from "./pages/twotc.js";
import * as eco from "./pages/eco.js";
import * as matchups from "./pages/matchups.js";
import * as coach from "./pages/coach.js";
import * as plan from "./pages/plan.js";
import * as compare from "./pages/compare.js";
import * as gamePage from "./pages/game.js";
import * as ecoup from "./pages/ecoup.js";
import * as fightsPage from "./pages/fights.js";
import * as games from "./pages/games.js";
import * as playbook from "./pages/playbook.js";

const PAGES = [
  ["playbook", "What works for you", playbook],
  ["overview", "Overview", overview],
  ["landmarks", "Landmarks", landmarks],
  ["units", "Units", units],
  ["ages", "Age-up timings", ages],
  ["tech", "Technologies", tech],
  ["ecoup", "Upgrade value", ecoup],
  ["fights", "Fights", fightsPage],
  ["twotc", "Against 2 TC", twotc],
  ["eco", "Economy & army", eco],
  ["matchups", "Matchups & maps", matchups],
  ["plan", "Game plan", plan],
  ["compare", "Compare players", compare],
  ["coach", "Coach's notes", coach],
  ["games", "Game log", games],
  ["game", "Game", gamePage, true], // hidden: opened from the Game log
];
// The menu: related pages share one entry and show tabs at the top. Each page keeps its own address (#tech, #ecoup…),
// so links between pages keep working. Compare opens from the header.
const NAV = [
  ["What works for you", [["playbook"]]],
  ["Overview", [["overview", "Summary"], ["matchups", "Matchups & maps"]]],
  ["Coach's notes", [["coach"]]],
  ["Game plan", [["plan"]]],
  ["Landmarks & units", [["landmarks", "Landmarks"], ["units", "Units"]]],
  ["Timings & upgrades", [["ages", "Age-ups"], ["tech", "Technologies"], ["ecoup", "Upgrade value"]]],
  ["Economy", [["eco", "Villagers & army"], ["twotc", "Against 2 TC"]]],
  ["Fights", [["fights"]]],
  ["Game log", [["games"], ["game"]]],
];
const groupOf = (k) => NAV.find(([, items]) => items.some(([x]) => x === k));
// pages that work without a player loaded
const OPEN_PAGES = { players: null, welcome: product.welcome, pricing: product.pricing, start: product.start, preparing: product.preparing };
// Paid plans are off while the product is free (early access). With CONFIG.paid, free-plan players see these only.
const PAID = !!CONFIG.paid;
const FREE_PAGES = new Set(["playbook", "overview", "matchups", "games", "game", "coach"]);
const isLocked = (k) => PAID && S.plan === "free" && !FREE_PAGES.has(k);

const S = {
  pid: null, data: null, filters: load("filters", DEFAULT_FILTERS), local: {}, page: null,
  profiles: [], detailsAtLoad: 0,
  others: {},   // other players' prepared datasets, for the Compare page
  priv: new Map(), // private profile id -> encrypted file id (hosted version)
  tab: {},         // menu entry -> last tab opened in it
  pending: null,   // { id, when } a private link whose analysis isn't published yet
};

// Load another player's dataset once (Compare page); re-renders when it arrives.
function loadOther(pid) {
  pid = +pid;
  if (S.others[pid]) return S.others[pid];
  S.others[pid] = { loading: true };
  api("/api/data?pid=" + pid).then((raw) => {
    registerIcons(raw, civName, true);
    S.others[pid] = { data: prepare(raw) };
  }).catch((e) => { S.others[pid] = { error: e.message }; }).finally(() => { if (S.page === "compare") renderPage(); });
  return S.others[pid];
}
function load(k, d) { try { return { ...d, ...JSON.parse(localStorage.getItem("coach." + k)) }; } catch { return { ...d }; } }
function save(k, v) { localStorage.setItem("coach." + k, JSON.stringify(v)); }

export async function api(path) {
  if (CONFIG.static) return staticApi(path);
  const r = await fetch(path);
  const j = await r.json().catch(() => ({ error: "Bad response from the server" }));
  if (!r.ok || (j && j.error)) throw new Error(j.error || r.statusText);
  return j;
}

// Hosted (GitHub Pages) version: no server, data comes from prebuilt JSON files.
async function staticApi(path) {
  const u = new URL(path, location.origin);
  const get = async (f, msg) => {
    const r = await fetch(f, { cache: "no-cache" });
    if (!r.ok) throw new Error(msg);
    return r.json();
  };
  const pid = +u.searchParams.get("pid");
  if (u.pathname === "/api/profiles") {
    const pub = await get("data/players.json", "Couldn't load the player list.");
    const priv = await privateProfiles();
    S.priv = new Map(priv.map((p) => [p.profile_id, p.fileId]));
    return [...priv, ...pub.filter((p) => !S.priv.has(p.profile_id))];
  }
  if (S.priv.has(pid)) {
    const id = S.priv.get(pid), key = (await import("./secure.js")).savedKeys()[id]?.key;
    if (u.pathname === "/api/data") return decryptFile(`data/p/${id}/data.bin`, key);
    if (u.pathname === "/api/game") return decryptFile(`data/p/${id}/g/${+u.searchParams.get("gid")}.bin`, key).catch(() => { throw new Error("This game's details aren't available (nobody in it shares their match history)."); });
  }
  if (u.pathname === "/api/game") return get(`data/${+u.searchParams.get("pid")}/${+u.searchParams.get("gid")}.json`, "This game's details aren't available (nobody in it shares their match history).");
  if (u.pathname === "/api/data") return get(`data/${+u.searchParams.get("pid")}.json`, "This player's data isn't published yet. Check back after the next update.");
  throw new Error("Players are added and updated on GitHub in the hosted version.");
}

// ---------------------------------------------------------------- nav
function renderNav() {
  const on = S.page;
  const link = (k, n, label) => `<a href="#${k}" class="${on === k ? "on" : ""}"><span class="n">${n}</span>${label}</a>`;
  const extra = (CONFIG.static ? link("start", "★", "Get your games analyzed") : "") + (PAID ? link("pricing", "€", "Plans") : "");
  if (!S.pid) { // visitors without a player: only the product pages
    $("nav").innerHTML = link("welcome", "⌂", "Home") + extra + `<div class="sep"></div>` + link("players", "+", "Players");
    return;
  }
  $("nav").innerHTML = link("players", "+", "Players") + `<div class="sep"></div>` +
    NAV.map(([label, items], i) => {
      const keys = items.map((x) => x[0]);
      const locked = keys.every(isLocked);
      return `<a href="#${S.tab[label] || keys[0]}" class="${keys.includes(on) ? "on" : ""}"><span class="n">${i + 1}</span>${label}${locked ? '<span class="pro-tag">Pro</span>' : ""}</a>`;
    }).join("") +
    (extra ? `<div class="sep"></div>${extra}` : "");
}

// Tabs for menu entries that hold more than one page
function tabBar(key) {
  const g = groupOf(key);
  if (!g) return "";
  S.tab[g[0]] = key === "game" ? "games" : key;
  const tabs = g[1].filter((x) => x[1]);
  if (tabs.length < 2) return "";
  return `<nav class="subtabs" aria-label="${esc(g[0])}">${tabs.map(([k, l]) => `<a href="#${k}" class="${k === key ? "on" : ""}" ${k === key ? 'aria-current="page"' : ""}>${esc(l)}</a>`).join("")}</nav>`;
}

// ---------------------------------------------------------------- filters bar
let openMs = null;
function multi(key, label, options) {
  // options: [[value, label, count]]
  const sel = S.filters[key];
  const txt = sel.length ? (sel.length === 1 ? options.find((o) => o[0] === sel[0])?.[1] ?? sel[0] : `${sel.length} selected`) : "Any";
  const pop = openMs === key ? `<div class="ms-pop" data-pop="${key}">
      <div class="act"><button class="btn small" data-clear="${key}">Any</button>${options.length > 12 ? `<input type="search" placeholder="Search" data-search="${key}" style="flex:1;padding:3px 8px">` : ""}</div>
      ${options.map(([v, l, c]) => `<label data-l="${esc(String(l).toLowerCase())}"><input type="checkbox" data-ms="${key}" value="${esc(v)}" ${sel.includes(v) ? "checked" : ""}>${esc(l)}<span class="cnt">${c ?? ""}</span></label>`).join("")}
    </div>` : "";
  return `<div class="ms"><button data-open="${key}" class="${sel.length ? "set" : ""}"><span class="k">${label}</span><span class="v">${esc(txt)}</span>▾</button>${pop}</div>`;
}

function countBy(fn) {
  const m = new Map();
  for (const g of S.data.games) for (const k of [].concat(fn(g))) m.set(k, (m.get(k) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function renderFilters() {
  if (!S.data) return;
  const f = S.filters;
  const modes = countBy((g) => g.mode).map(([k, c]) => [k, k, c]);
  const seasons = countBy((g) => String(g.season)).sort((a, b) => +b[0] - +a[0]).map(([k, c]) => [k, k === "0" ? "Unranked / none" : "Season " + k, c]);
  const civs = countBy((g) => g.civ).map(([k, c]) => [k, civName(k), c]);
  const ecivs = countBy((g) => [...new Set(g.opps.map((o) => o.civ))]).map(([k, c]) => [k, civName(k), c]);
  const maps = countBy((g) => g.map).map(([k, c]) => [k, k, c]);
  const sel = (key, opts) => `<select data-sel="${key}">${opts.map(([v, l]) => `<option value="${v}" ${f[key] === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const anySet = f.mode.length || f.season.length || f.civ.length || f.ecv.length || f.map.length || f.period !== "all" || f.len !== "all" || f.events;
  const sizeSel = `<select data-sel="size" data-tip="Team games and 1v1 play very differently; mixing them blurs every benchmark">${[["auto", `Auto (${S.autoSize === "all" ? "all games" : S.autoSize === "1v1" ? "1v1" : "team games"})`], ["all", "1v1 + team"], ["1v1", "1v1 only"], ["team", "Team games only"]].map(([v, l]) => `<option value="${v}" ${f.size === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  $("filters").innerHTML = sizeSel +
    multi("mode", "Mode", modes) + multi("civ", "Your civ", civs) + multi("ecv", "Enemy civ", ecivs) +
    multi("map", "Map", maps) + multi("season", "Season", seasons) + sel("period", PERIODS) + sel("len", LENGTHS) +
    `<label class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center" data-tip="Empire Wars, Nomad, King of the Hill and other event modes skew timings, so they're left out unless ticked"><input type="checkbox" data-ev ${f.events ? "checked" : ""}>Event modes</label>` +
    `<label class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center" data-tip="Rows and cells with fewer games than this are faded or hidden">Min games <input type="number" min="1" max="50" value="${f.minN}" data-minn></label>` +
    (anySet ? `<button class="btn small" data-reset>Reset filters</button>` : "") +
    `<span class="muted" style="font-size:12px;margin-left:auto">${fmtN(S.G.length)} of ${fmtN(S.data.games.length)} games</span>`;
}

function onFilterEvent(e) {
  const t = e.target;
  const open = t.closest("[data-open]");
  if (open && e.type === "click") {
    openMs = openMs === open.dataset.open ? null : open.dataset.open;
    renderFilters();
    return;
  }
  if (t.dataset.clear && e.type === "click") { S.filters[t.dataset.clear] = []; return changed(); }
  if (t.dataset.reset !== undefined && e.type === "click") { S.filters = { ...DEFAULT_FILTERS, minN: S.filters.minN }; openMs = null; return changed(); }
  if (t.dataset.ms && e.type === "change") {
    const k = t.dataset.ms, v = t.value, cur = S.filters[k];
    S.filters[k] = t.checked ? [...cur, v] : cur.filter((x) => x !== v);
    return changed();
  }
  if (t.dataset.sel && e.type === "change") { S.filters[t.dataset.sel] = t.value; return changed(); }
  if (t.dataset.minn !== undefined && e.type === "change") { S.filters.minN = Math.max(1, +t.value || 1); return changed(); }
  if (t.dataset.ev !== undefined && e.type === "change") { S.filters.events = t.checked; return changed(); }
}
function onFilterInput(e) {
  const t = e.target;
  if (t.dataset.search) {
    const q = t.value.toLowerCase();
    t.closest(".ms-pop").querySelectorAll("label").forEach((l) => (l.style.display = l.dataset.l.includes(q) ? "" : "none"));
  }
}
// "auto" size = the player's main kind of game (70%+ of games), else everything
function effFilters() {
  const f = S.filters;
  if (f.size !== "auto" && f.size) return f;
  const games = S.data.games.filter((g) => !g.event);
  const one = games.filter((g) => g.type === "1v1").length / (games.length || 1);
  S.autoSize = one >= 0.7 ? "1v1" : one <= 0.3 ? "team" : "all";
  return { ...f, size: S.autoSize };
}
function changed() {
  save("filters", S.filters);
  S.G = applyFilters(S.data.games, effFilters());
  renderFilters();
  renderPage();
}
document.addEventListener("click", (e) => {
  if (openMs && !e.target.closest(".ms")) { openMs = null; renderFilters(); }
});

// ---------------------------------------------------------------- page rendering
function ctx(key) {
  S.local[key] ||= {};
  return {
    G: S.G, all: S.data?.games || [], data: S.data, F: S.data ? effFilters() : S.filters, minN: S.filters.minN, pid: S.pid,
    param: S.param, rerender: () => { if (S.page === key) renderPage(); }, rawSize: S.filters.size, pending: S.pending,
    local: S.local[key],
    set: (k, v) => { S.local[key][k] = v; renderPage(); },
    api, openPlayer, profiles: () => S.profiles, refreshProfiles, loadOther,
    compareWith: (pid) => { S.local.compare ||= {}; S.local.compare.other = +pid; location.hash = "#compare"; },
  };
}

function renderPage() {
  const key = S.page;
  if (key === "players") {
    $("page").innerHTML = players.render(ctx("players"));
    players.after?.(ctx("players"));
    return;
  }
  if (OPEN_PAGES[key]) {
    $("page").innerHTML = OPEN_PAGES[key].render(ctx(key));
    OPEN_PAGES[key].after?.(ctx(key));
    return;
  }
  const tabs = tabBar(key);
  if (isLocked(key)) {
    $("page").innerHTML = tabs + product.locked(PAGES.find((p) => p[0] === key)?.[1] || "This page");
    return;
  }
  const entry = PAGES.find((p) => p[0] === key);
  if (!S.data) { $("page").innerHTML = `<div class="empty">Loading…</div>`; return; }
  const scrollY = window.scrollY;
  const c = ctx(key);
  try {
    $("page").innerHTML = tabs + (S.G.length ? entry[2].render(c) : `<div class="page-head"><h1>${entry[1]}</h1></div><div class="empty">No games match these filters.</div>`);
    entry[2].after?.(c);
  } catch (e) {
    console.error(e);
    $("page").innerHTML = `<div class="err">This page failed to render: ${esc(e.message)}</div>`;
  }
  window.scrollTo(0, scrollY);
}

async function route() {
  const [hk, param] = (location.hash.slice(1) || "").split("?")[0].split("/");
  const key = hk || (S.pid ? "playbook" : "players");
  S.param = param || null;
  const changedPage = key !== S.page;
  S.page = PAGES.some((p) => p[0] === key) || key in OPEN_PAGES ? key : "playbook";
  if (!(S.page in OPEN_PAGES) && !S.pid) { location.hash = CONFIG.static ? "#welcome" : "#players"; return; }
  $("top").hidden = S.page in OPEN_PAGES || !S.data;
  renderNav();
  renderPage();
  if (changedPage) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------------------------------------------------------------- players & downloads
async function openPlayer(pid, page = "playbook") {
  S.pid = +pid;
  localStorage.setItem("coach.pid", S.pid);
  history.replaceState(null, "", `?player=${S.pid}#${page}`);
  $("page").innerHTML = `<div class="empty">Loading games…</div>`;
  try {
    const raw = await api("/api/data?pid=" + S.pid);
    registerIcons(raw, civName);
    for (const o of Object.values(S.others)) if (o.data) registerIcons(o.data, civName, true);
    S.data = prepare(raw);
    S.detailsAtLoad = raw.with_detail;
  } catch (e) {
    S.data = null;
    $("page").innerHTML = `<div class="empty">${esc(e.message)} <a href="#players">Back to players</a></div>`;
    $("top").hidden = true;
    return;
  }
  S.G = applyFilters(S.data.games, effFilters());
  const p = S.data.player;
  const prof = S.profiles.find((x) => x.profile_id === S.pid);
  S.plan = prof?.plan || "pro";
  renderNav();
  const civs = {};
  for (const g of S.data.games) civs[g.civ] = (civs[g.civ] || 0) + 1;
  const mainCiv = Object.entries(civs).sort((a, b) => b[1] - a[1])[0]?.[0];
  $("who").innerHTML = `<div class="banner">${ico("civ", mainCiv, 40, "banner-flag")}${prof?.avatar ? `<img class="avatar" src="${img(prof.avatar)}" alt="">` : ""}</div>
    <div><b class="who-name">${esc(p.name)}</b>${prof?.private ? ' <span class="pill" data-tip="Only people with the private link can open this analysis">🔒 Private</span>' : ""}<div class="muted" style="font-size:12px">Mostly ${esc(civName(mainCiv))} · ${fmtN(S.data.games.length)} games · ${fmtN(S.data.with_detail)} with build orders</div></div>`;
  $("top").hidden = false;
  renderFilters();
  if (location.hash.slice(1) !== page) location.hash = "#" + page;
  else route();
}

async function refreshProfiles() {
  try { S.profiles = await api("/api/profiles"); } catch { /* server restarting */ }
  return S.profiles;
}

async function poll() {
  await refreshProfiles();
  if (S.page === "players") players.update?.(ctx("players"));
  const me = S.profiles.find((x) => x.profile_id === S.pid);
  const job = me?.job;
  let html = "";
  if (job && (job.state === "running" || job.state === "queued")) {
    const pctDone = job.total ? Math.round((job.done / job.total) * 100) : 0;
    html = `<span>${job.state === "queued" ? "Queued" : job.stage === "list" ? "Reading match list" : "Downloading build orders"} ${job.total ? `${fmtN(job.done)}/${fmtN(job.total)}` : ""}</span><div class="bar-mini"><i style="width:${pctDone}%"></i></div>`;
  }
  if (me && S.data && me.details > S.detailsAtLoad) {
    html += `<button class="btn small primary" id="reload">Load ${fmtN(me.details - S.detailsAtLoad)} new</button>`;
  }
  $("dl").innerHTML = html;
  const rb = $("reload");
  if (rb) rb.onclick = () => openPlayer(S.pid, S.page);
  if (CONFIG.static) return; // nothing downloads in the hosted version
  const busy = S.profiles.some((p) => p.job && (p.job.state === "running" || p.job.state === "queued"));
  setTimeout(poll, busy ? 2000 : 6000);
}

// ---------------------------------------------------------------- start
$("filters").addEventListener("click", onFilterEvent);
$("filters").addEventListener("change", onFilterEvent);
$("filters").addEventListener("input", onFilterInput);

(async function start() {
  if (CONFIG.static) document.getElementById("classic-link")?.remove();
  // phones: tapping a page link closes the menu
  $("nav").addEventListener("click", (e) => { if (e.target.closest("a")) document.body.classList.remove("menu-open"); });
  document.getElementById("menu-btn").onclick = () => document.body.classList.toggle("menu-open");
  document.getElementById("filters-btn").onclick = () => document.body.classList.toggle("filters-open");
  let opened = null;
  const qs = new URLSearchParams(location.search);
  if (CONFIG.static) {
    const fresh = qs.get("new");   // "now" / "later": just signed up with Steam
    opened = takeLinkKeys() || (savedKeys()[qs.get("p")] ? qs.get("p") : null);   // personal link (?p=..#k=..) or owner link (#owner=..)
    await loadKeyring();
    await refreshProfiles();
    if (opened && !S.profiles.some((p) => p.fileId === opened)) { // not published yet
      S.pending = { id: opened, when: fresh };
      location.hash = "#preparing";
      return route();
    }
  } else await refreshProfiles();
  const q = qs.get("player");
  const fromLink = opened && S.profiles.find((p) => p.fileId === opened);
  const pid = fromLink ? fromLink.profile_id : q || localStorage.getItem("coach.pid");
  const page = (location.hash.slice(1) || "playbook").split("?")[0];
  if (pid && S.profiles.some((p) => String(p.profile_id) === String(pid))) await openPlayer(pid, fromLink ? "playbook" : page);
  else if (page in OPEN_PAGES) route();
  else { location.hash = CONFIG.static ? "#welcome" : "#players"; route(); }
  poll();
})();
