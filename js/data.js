// Dataset preparation, filters and the small statistics helpers every page uses.
/* global d3 */

const CIV_FIX = {
  zhu_xis_legacy: "Zhu Xi's Legacy", jeanne_darc: "Jeanne d'Arc", holy_roman_empire: "Holy Roman Empire",
  abbasid_dynasty: "Abbasid Dynasty", delhi_sultanate: "Delhi Sultanate", order_of_the_dragon: "Order of the Dragon",
  house_of_lancaster: "House of Lancaster", knights_templar: "Knights Templar", golden_horde: "Golden Horde",
  macedonian_dynasty: "Macedonian Dynasty", sengoku_daimyo: "Sengoku Daimyo", tughlaq_dynasty: "Tughlaq Dynasty",
};
export const civName = (c) => (c ? CIV_FIX[c] || c.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : "Unknown");

const EVENTS = { ew: "Empire Wars", nomad: "Nomad", kingofthehill: "King of the Hill", chaoticclimate: "Chaotic Climate",
  chartacourse: "Chart a Course", mapmonsters: "Map Monsters" };
// Event and special modes (Empire Wars starts in Feudal, Nomad has no TC, ...) skew every timing benchmark,
// so they get their own mode names and are left out unless asked for.
export const isEvent = (kind = "") => /ffa/.test(kind) || /^(rm|qm)_\dv\d_./.test(kind);
export function modeOf(kind = "") {
  const ranked = kind.startsWith("rm_");
  const m = kind.match(/(\d)v\1/);
  const ev = Object.entries(EVENTS).find(([k]) => kind.includes(k));
  if (/ffa/.test(kind)) return ev ? `Free for all (${ev[1]})` : "Free for all";
  if (!m) return kind || "Other";
  return `${ranked ? "Ranked" : "Quick Match"} ${m[1]}v${m[1]}${ev ? ` · ${ev[1]}` : isEvent(kind) ? " · event" : ""}`;
}

export const AGES = ["Feudal", "Castle", "Imperial"];

// ---------------------------------------------------------------- enrichment
function prepPlayer(px, names) {
  if (!px) return null;
  const U = new Map(), T = new Map(), C = new Map(), V = new Map();
  let army = 0, value = 0;
  for (const [k, v] of Object.entries(px.u || {})) {
    const [, name, cls, , cost] = names[k];
    U.set(name, (U.get(name) || 0) + v);
    V.set(name, (V.get(name) || 0) + v * (cost || 100));   // resources spent on that unit
    C.set(cls, (C.get(cls) || 0) + v * (cost || 100));
    army += v;
    value += v * (cost || 100);
  }
  for (const [k, v] of Object.entries(px.t || {})) {
    const name = names[k][1];
    if (!T.has(name) || v < T.get(name)) T.set(name, v);
  }
  // main unit = the one you spent the most resources on (not the most made, which favours cheap spearmen)
  let main = null, mainV = 0;
  for (const [u, v] of V) if (v > mainV) { main = u; mainV = v; }
  let cls = null, clsV = 0;
  for (const [c, v] of C) if (v > clsV) { cls = c; clsV = v; }
  return {
    U, T, C, V, army, value, fm: px.fm, v: px.v,
    main: main && (U.get(main) || 0) >= 5 ? main : null,
    cls: army >= 8 ? cls : null,
    clsShare: value ? clsV / value : 0,
  };
}

function prepAges(ages) {
  const t = [null, null, null], lm = [null, null, null];
  (ages || []).forEach((a, i) => { if (a) { lm[i] = a[0]; t[i] = a[1]; } });
  return { t, lm, ok: !!ages };
}

export function prepare(data) {
  const names = data.names || [];
  const games = data.games.map((g) => {
    const me = prepAges(g.ages);
    const x = {
      ...g,
      mode: modeOf(g.kind), event: isEvent(g.kind), type: g.opps.length <= 1 && !isEvent(g.kind) ? "1v1" : "team",
      date: new Date(g.ts),
      at: me.t, lm: me.lm, hasAges: me.ok,
      P: prepPlayer(g.px, names),
      myTcs: g.tcs || null,
    };
    x.opps = g.opps.map((o) => {
      const a = prepAges(o.ages);
      return { ...o, at: a.t, lm: a.lm, hasAges: a.ok && !!o.ages, P: prepPlayer(o.px, names) };
    });
    x.oppsD = x.opps.filter((o) => o.hasAges); // opponents with build-order detail
    // economy upgrades: what each earned (estimated) and cost
    x.eco = g.eco ? g.eco.map(([k, t, gain, cost, payback, perMin, rough]) => ({ name: names[k]?.[1], t, gain, cost, net: gain - cost, payback, perMin, rough: !!rough })) : null;
    // fights from your team's side: losses in resources, deaths, villagers, blacksmith/tier upgrades, army ratio at start
    x.fights = g.fights ? g.fights.map(([t0, t1, ul, tl, ua, ta, uv, tv, ub, tb, ux, tx, ar, age, oneSided]) => {
      const ratio = (tl + 1) / (ul + 1);
      return { t0, t1, ul, tl, ua, ta, uv, tv, ub, tb, ux, tx, ar, age, oneSided: oneSided === 1, raid: oneSided === 2, res: ratio > 1.25 ? "w" : ratio < 0.8 ? "l" : "e", g: x };
    }) : null;
    x.enemyFirst = [0, 1, 2].map((i) => d3.min(x.oppsD, (o) => o.at[i]) ?? null);
    x.enemyAvg = [0, 1, 2].map((i) => d3.mean(x.oppsD, (o) => o.at[i]) ?? null);
    x.enemyMed = [0, 1, 2].map((i) => d3.median(x.oppsD, (o) => o.at[i]) ?? null);
    x.size = Math.max(1, x.opps.length);
    return x;
  });
  const unitClass = {};
  for (const n of names) if (n && n[0] === "u") unitClass[n[1]] = n[2];
  return { ...data, games, unitClass };
}

// ---------------------------------------------------------------- filters
export const DEFAULT_FILTERS = { mode: [], season: [], civ: [], ecv: [], map: [], period: "all", len: "all", minN: 5, size: "auto", events: false };
export const PERIODS = [["all", "All time"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["180", "Last 6 months"], ["365", "Last year"], ["last100", "Last 100 games"], ["last300", "Last 300 games"]];
export const LENGTHS = [["all", "Any length"], ["0-900", "Under 15 min"], ["900-1500", "15–25 min"], ["1500-2400", "25–40 min"], ["2400-99999", "Over 40 min"]];

let ECV = null; // enemy-civ filter, so pair-level tables only use the selected enemies
export function applyFilters(games, f) {
  const now = Date.now();
  ECV = f.ecv.length ? new Set(f.ecv) : null;
  let out = games.filter((g) => {
    if (!f.events && g.event && !f.mode.includes(g.mode)) return false;
    if (f.size === "1v1" && g.type !== "1v1") return false;
    if (f.size === "team" && g.type !== "team") return false;
    if (f.mode.length && !f.mode.includes(g.mode)) return false;
    if (f.season.length && !f.season.includes(String(g.season))) return false;
    if (f.civ.length && !f.civ.includes(g.civ)) return false;
    if (f.map.length && !f.map.includes(g.map)) return false;
    if (f.ecv.length && !g.opps.some((o) => f.ecv.includes(o.civ))) return false;
    if (/^\d+$/.test(f.period) && now - g.date > +f.period * 864e5) return false;
    if (f.len !== "all") {
      const [a, b] = f.len.split("-").map(Number);
      if (g.dur < a || g.dur >= b) return false;
    }
    return true;
  });
  if (f.period.startsWith("last")) out = out.slice(-+f.period.slice(4));
  return out;
}

// ---------------------------------------------------------------- stats helpers
export const wl = (gs, win = (g) => g.win) => ({ w: gs.filter(win).length, n: gs.length });

// Group items into {key -> {w, n, items}}. keyFn may return a key, an array of keys, or null (skip).
export function group(items, keyFn, winFn = (x) => x.win) {
  const m = new Map();
  for (const it of items) {
    let ks = keyFn(it);
    if (ks == null) continue;
    if (!Array.isArray(ks)) ks = [ks];
    for (const k of new Set(ks)) {
      if (k == null) continue;
      let r = m.get(k);
      if (!r) m.set(k, (r = { name: k, w: 0, n: 0, items: [] }));
      r.n++;
      if (winFn(it)) r.w++;
      r.items.push(it);
    }
  }
  return m;
}
export const rowsOf = (m) => [...m.values()];
export const topKeys = (m, k, minN = 1) => rowsOf(m).filter((r) => r.n >= minN).sort((a, b) => b.n - a.n).slice(0, k).map((r) => r.name);

// Me-vs-each-opponent pairs (a 2v2 gives two pairs). Only opponents with detail.
export function pairs(games) {
  const out = [];
  for (const g of games) for (const o of g.oppsD) if (!ECV || ECV.has(o.civ)) out.push({ g, o, win: g.win });
  return out;
}

export const median = (a) => (a.length ? d3.median(a) : null);
export const mean = (a) => (a.length ? d3.mean(a) : null);

// Bucket a value by edges: edges [a,b,c] -> labels for (<a, a-b, b-c, >=c)
export function bucketize(items, valFn, edges, labels) {
  const rows = labels.map((label) => ({ label, w: 0, n: 0, items: [] }));
  for (const it of items) {
    const v = valFn(it);
    if (v == null || isNaN(v)) continue;
    let i = edges.findIndex((e) => v < e);
    if (i < 0) i = edges.length;
    rows[i].n++;
    if (it.win) rows[i].w++;
    rows[i].items.push(it);
  }
  return rows;
}

// Win rate significance-ish score vs a baseline (used to rank coach insights)
export function zScore(w, n, base) {
  if (!n || base <= 0 || base >= 1) return 0;
  return (w / n - base) / Math.sqrt((base * (1 - base)) / n);
}

// Enemy team army/eco vs mine at minute m from the per-minute timeline
export const tlAt = (g, key, m) => (g.tl && g.tl[key] && g.tl[key].length > m ? g.tl[key][m] : null);

// Same-civ benchmark: for a timing like "Wheelbarrow", the median among opponents who played the same civ as you
// did in that game (across all downloaded games), falling back to all opponents when there are too few.
export function benchmark(allGames, getTime) {
  const byCiv = new Map(), all = [];
  for (const g of allGames) for (const o of g.oppsD) {
    const t = getTime(o);
    if (t == null) continue;
    all.push(t);
    if (!byCiv.has(o.civ)) byCiv.set(o.civ, []);
    byCiv.get(o.civ).push(t);
  }
  const overall = all.length ? d3.median(all) : null;
  const med = new Map([...byCiv].map(([c, a]) => [c, a.length >= 8 ? d3.median(a) : null]));
  return (civ) => med.get(civ) ?? overall;
}
