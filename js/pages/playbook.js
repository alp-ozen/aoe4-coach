// What works for you: plain answers, civ by civ.
//
// For every civ you've played enough, each line compares the games on that civ where you made a choice (a main unit,
// an army type, a landmark, a second TC, hitting a timing or an upgrade by your usual time on that civ) with the games
// on the same civ where you didn't. A line only appears when the gap is big and unlikely to be luck. The same is done
// per enemy civ ("Against French: …") with the choices that make sense there.
//
// Statistics: two-proportion z-test on the raw records for "is this luck", and records shrunk toward the civ's overall
// win rate (K games) for ranking. Around 30 things are checked per civ, so the thresholds are stricter than the usual
// z = 2: Strong z ≥ 3, Clear z ≥ 2.3, Possible z ≥ 1.8 (shown separately as "could still be luck").
/* global d3 */
import { esc, pct, mmss, fmtN, empty } from "../ui.js";
import { applyFilters, civName, median } from "../data.js";
import { ico } from "../icons.js";

const MIN_CIV = 12;      // games on a civ before saying anything about it
const MIN_SIDE = 6;      // games on each side of a comparison
const MIN_VS = 10;       // games against an enemy civ before a matchup line
const MIN_SIDE_VS = 4;
const K = 8;
const GAP = 0.08;        // smallest gap in win rate worth a line
const TECHS = ["Wheelbarrow", "Double Broadaxe", "Horticulture", "Specialized Pick", "Forestry", "Survival Techniques",
  "Lumber Preservation", "Fertilization", "Acid Distillation", "Precision Cross-Breeding", "Crosscut Saw", "Cupellation",
  "Melee Damage I", "Melee Armor I", "Ranged Damage I", "Ranged Armor I"];
const CLS = { Ranged: ["ranged units (archers, crossbows, handcannons)", "ranged"], Cavalry: ["cavalry", "cavalry"], Infantry: ["infantry", "infantry"],
  Siege: ["siege", "siege"], Religious: ["monks", "monks"], Naval: ["ships", "ships"] };
const TAGS = { strong: ["Strong", "Very unlikely to be luck"], clear: ["Clear", "Probably real; now and then a Clear line is luck"], possible: ["Possible", "Could still be luck: worth testing in your next games"] };

// Siege, monks and ships are mostly built to finish a game you're already winning (or in water maps), so as a "main
// unit" they'd look like winning choices when they're really results. Left out of the unit and army checks.
const RESULT_CLS = new Set(["Siege", "Religious", "Naval"]);
let UNIT_CLS = {};
const won = (gs) => gs.filter((g) => g.win).length;
const uniq = (a) => [...new Set(a)];
const roundTo = (s, step) => Math.round(s / step) * step;
const rec = (w, n) => `${w} of ${n} (${pct(w / n)})`;

function compare(A, B, base, minSide) {
  const nA = A.length, nB = B.length;
  if (nA < minSide || nB < minSide) return null;
  const wA = won(A), wB = won(B), rA = wA / nA, rB = wB / nB;
  const p = (wA + wB) / (nA + nB);
  const se = Math.sqrt(p * (1 - p) * (1 / nA + 1 / nB)) || 1;
  const z = (rA - rB) / se;
  const d = (wA + K * base) / (nA + K) - (wB + K * base) / (nB + K);
  const s = Math.abs(rA - rB) < GAP ? null : Math.abs(z) >= 3 ? "strong" : Math.abs(z) >= 2.3 ? "clear" : Math.abs(z) >= 1.8 ? "possible" : null;
  return { nA, nB, wA, wB, rA, rB, z, d, s };
}

// Everything worth checking for one set of games (one civ, or one civ against one enemy civ)
function findings(games, base, { matchup = false } = {}) {
  const minSide = matchup ? MIN_SIDE_VS : MIN_SIDE;
  const out = [];
  let tested = 0;
  const add = (c) => {
    const r = compare(c.A, c.B, base, minSide);
    if (!r) return;
    tested++;
    if (!r.s || (r.d < 0 && !c.neg)) return;
    out.push({ ...c, ...r, title: r.d > 0 ? c.pos : c.neg, ids: new Set(c.A.map((g) => g.id)), idsB: new Set(c.B.map((g) => g.id)) });
  };
  // main unit (the one you spent the most on) and army type
  const U = games.filter((g) => g.P?.main);
  for (const u of uniq(U.map((g) => g.P.main)).filter((x) => !RESULT_CLS.has(UNIT_CLS[x]))) add({ kind: "unit", key: "unit:" + u, icon: ["unit", u], A: U.filter((g) => g.P.main === u), B: U.filter((g) => g.P.main !== u),
    pos: `Go ${u} as your main unit`, neg: `Don't make ${u} your main unit`, a: `With ${u} as your main unit`, b: "With other main units" });
  const C = games.filter((g) => g.P?.cls);
  for (const c of uniq(C.map((g) => g.P.cls)).filter((x) => !RESULT_CLS.has(x))) {
    const [long, short] = CLS[c] || [c, c];
    add({ kind: "cls", key: "cls:" + c, icon: ["unit", null, c], A: C.filter((g) => g.P.cls === c), B: C.filter((g) => g.P.cls !== c),
      pos: `Build mostly ${long}`, neg: `Avoid armies of mostly ${long}`, a: `Mostly ${short}`, b: "Other armies" });
  }
  // landmarks
  for (const [i, age] of [[0, "Feudal"], [1, "Castle"]]) {
    const L = games.filter((g) => g.lm?.[i]);
    for (const l of uniq(L.map((g) => g.lm[i]))) add({ kind: "lm" + i, key: `lm${i}:${l}`, icon: ["lm", l], A: L.filter((g) => g.lm[i] === l), B: L.filter((g) => g.lm[i] !== l),
      pos: `Go ${l} in ${age}`, neg: `Skip ${l} in ${age}`, a: `With ${l}`, b: `With your other ${age} landmarks` });
  }
  // second town center
  const T2 = games.filter((g) => g.myTcs && g.dur >= 900);
  const early = (g) => g.myTcs.some((t) => t <= 720);
  add({ kind: "tc", key: "tc", icon: null, glyph: "TC", A: T2.filter(early), B: T2.filter((g) => !early(g)),
    pos: "Build a second Town Center before 12:00", neg: "Don't rush a second Town Center (before 12:00)", a: "Second TC by 12:00", b: "No second TC by then" });
  if (matchup) return { out, tested };

  // timings against your own usual time on this civ; only games that lasted past the target count
  const detail = games.filter((g) => g.hasAges && g.P);
  const timing = (vals, step, label, get, extra = {}) => {
    const v = vals.filter((x) => x != null);
    if (v.length < 2 * MIN_SIDE) return;
    const t = roundTo(median(v), step);
    const E = detail.filter((g) => g.dur >= t + 180);
    const by = (g) => get(g) != null && get(g) <= t;
    add({ kind: "time", icon: null, glyph: "⏱", A: E.filter(by), B: E.filter((g) => !by(g)), pos: `${label} by ${mmss(t)}`, neg: null, a: `${label.replace(/^(Reach|Get|Make) /, "")} by ${mmss(t)}`, b: "Later or not at all", ...extra });
  };
  timing(detail.map((g) => g.at[0]), 15, "Reach Feudal", (g) => g.at[0]);
  timing(detail.map((g) => g.at[1]), 30, "Reach Castle", (g) => g.at[1]);
  // first army unit: both directions are real advice (pressure early, or boom first)
  const fm = detail.map((g) => g.P.fm).filter((x) => x != null);
  if (fm.length >= 2 * MIN_SIDE) {
    const t = roundTo(median(fm), 15);
    const E = detail.filter((g) => g.dur >= t + 180);
    const by = (g) => g.P.fm != null && g.P.fm <= t;
    add({ kind: "army", icon: null, glyph: "⚔", A: E.filter(by), B: E.filter((g) => !by(g)), pos: `Make your first army unit by ${mmss(t)}`,
      neg: `Open greedier: hold your first army unit until after ${mmss(t)}`, a: `First army unit by ${mmss(t)}`, b: "Later" });
  }
  const V = detail.filter((g) => g.dur >= 720 && g.P.v?.[1] != null);
  if (V.length >= 2 * MIN_SIDE) {
    const n = Math.round(median(V.map((g) => g.P.v[1])));
    add({ kind: "vil", icon: null, glyph: "☗", A: V.filter((g) => g.P.v[1] >= n), B: V.filter((g) => g.P.v[1] < n), pos: `Have ${n}+ villagers at 10:00`, neg: null, a: `${n}+ villagers at 10:00`, b: "Fewer" });
  }
  for (const tech of TECHS) {
    const times = detail.map((g) => g.P.T.get(tech));
    if (times.filter((x) => x != null).length < Math.max(2 * MIN_SIDE, detail.length * 0.25)) continue; // rarely researched on this civ
    timing(times, 30, `Get ${tech}`, (g) => g.P.T.get(tech), { icon: ["tech", tech] });
  }
  return { out, tested };
}

// one finding per idea: drop near-duplicates (a unit and its army type, the two sides of a two-landmark choice)
function dedupe(list) {
  const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };
  const sorted = [...list].sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  const keep = [];
  for (const f of sorted) {
    const dup = keep.some((k) => (Math.sign(k.d) === Math.sign(f.d) ? jac(k.ids, f.ids) : jac(k.ids, f.idsB)) >= 0.75);
    if (!dup) keep.push(f);
  }
  const tier = { strong: 0, clear: 1, possible: 2 };
  return keep.sort((a, b) => tier[a.s] - tier[b.s] || Math.abs(b.d) - Math.abs(a.d));
}

function analyze(games) {
  const base = (won(games) + 3) / (games.length + 6);
  const { out, tested } = findings(games, base);
  return { base, list: dedupe(out), tested };
}

// ---------------------------------------------------------------- drawing
function icon(f, size = 34) {
  if (f.icon && f.icon[1]) return ico(f.icon[0], f.icon[1], size, "pb-img");
  const glyph = f.icon?.[2] ? { Ranged: "➶", Cavalry: "♞", Infantry: "⚔", Siege: "⚙", Religious: "✚", Naval: "⚓" }[f.icon[2]] : f.glyph || "•";
  return `<span class="pb-glyph" style="width:${size}px;height:${size}px">${esc(glyph)}</span>`;
}
function bars(f) {
  return `<div class="pb-bars" aria-hidden="true">
    <div class="pb-bar"><span>With</span><i><b style="width:${f.rA * 100}%"></b></i><em>${pct(f.rA)}</em></div>
    <div class="pb-bar other"><span>Without</span><i><b style="width:${f.rB * 100}%"></b></i><em>${pct(f.rB)}</em></div></div>`;
}
function row(f, prefix = "") {
  const [tag, tip] = TAGS[f.s];
  return `<div class="pb-row ${f.d > 0 ? "do" : "avoid"}">
    ${icon(f)}
    <div class="pb-txt"><b>${prefix}${esc(f.title)}</b>
      <span>${esc(f.a)}: you won ${rec(f.wA, f.nA)}. ${esc(f.b)}: ${rec(f.wB, f.nB)}.</span></div>
    ${bars(f)}
    <span class="pb-tag ${f.s}" data-tip="${esc(tip)}">${tag}</span>
  </div>`;
}

function civHead(civ, games) {
  return `<div class="pb-civ-h">${ico("civ", civ, 30)}<div><h2>${esc(civName(civ))}</h2><span class="muted">${fmtN(games.length)} games · ${pct(won(games) / games.length)} won</span></div></div>`;
}

export function render({ all, data, F, local, set }) {
  UNIT_CLS = data.unitClass || {};
  const G = applyFilters(all, { ...F, civ: [], ecv: [] });
  const byCiv = d3.groups(G, (g) => g.civ).sort((a, b) => b[1].length - a[1].length);
  const ready = byCiv.filter(([, gs]) => gs.length >= MIN_CIV);
  const few = byCiv.filter(([, gs]) => gs.length < MIN_CIV);
  const pick = local.civ && ready.some(([c]) => c === local.civ) ? local.civ : "all";
  const chips = `<div class="pb-chips" role="tablist" aria-label="Civilization">
    <button class="pb-chip ${pick === "all" ? "on" : ""}" data-civ="all" role="tab" aria-selected="${pick === "all"}">All civs</button>
    ${ready.map(([c, gs]) => `<button class="pb-chip ${pick === c ? "on" : ""}" data-civ="${esc(c)}" role="tab" aria-selected="${pick === c}">${ico("civ", c, 16)}${esc(civName(c))} <span>${gs.length}</span></button>`).join("")}</div>`;
  const head = `<div class="page-head"><h1>What works for you</h1><p>Plain answers from your own games, civ by civ. Each line compares your games on one civ where you did something with your games on the same civ where you didn't. Only clear differences are shown. Uses your filters except the civ filters.</p></div>`;
  if (!ready.length) return head + empty(`Play at least ${MIN_CIV} games with a civ (with these filters) to get answers for it.`);

  let body;
  if (pick === "all") {
    const cards = ready.map(([civ, gs]) => ({ civ, gs, ...analyze(gs) }));
    const total = cards.reduce((s, c) => s + c.list.filter((f) => f.s !== "possible").length, 0);
    const none = cards.filter((c) => !c.list.some((f) => f.s !== "possible"));
    body = `<p class="pb-lead">${total ? `${total} clear answer${total > 1 ? "s" : ""} across ${cards.length - none.length} civ${cards.length - none.length > 1 ? "s" : ""}. The top ones for each civ:` : "Nothing clear yet. More games with each civ will help."}</p>
      ${cards.filter((c) => c.list.some((f) => f.s !== "possible")).map((c) => `<section class="card pb-card">${civHead(c.civ, c.gs)}
        ${c.list.filter((f) => f.s !== "possible").slice(0, 3).map((f) => row(f)).join("")}
        <button class="btn small pb-more" data-civ="${esc(c.civ)}">Everything for ${esc(civName(c.civ))}</button></section>`).join("")}
      ${none.length ? `<p class="note">Nothing clear yet for ${none.map((c) => `${esc(civName(c.civ))} (${c.gs.length})`).join(", ")}. Open a civ above to see the possible patterns.</p>` : ""}
      ${few.length ? `<p class="note">Too few games to tell (under ${MIN_CIV}): ${few.map(([c, gs]) => `${esc(civName(c))} (${gs.length})`).join(", ")}.</p>` : ""}`;
  } else {
    const gs = ready.find(([c]) => c === pick)[1];
    const { base, list, tested } = analyze(gs);
    const sure = list.filter((f) => f.s !== "possible"), maybe = list.filter((f) => f.s === "possible");
    const dos = sure.filter((f) => f.d > 0), avoid = sure.filter((f) => f.d < 0);
    // per enemy civ: the clearest choice that isn't already a general line above
    const general = new Set(sure.map((f) => f.key + (f.d > 0 ? "+" : "-")));
    const enemies = d3.groups(gs.flatMap((g) => uniq(g.opps.map((o) => o.civ)).map((e) => [e, g])), ([e]) => e)
      .map(([e, xs]) => [e, xs.map(([, g]) => g)]).filter(([, xs]) => xs.length >= MIN_VS).sort((a, b) => b[1].length - a[1].length);
    const vs = enemies.map(([e, xs]) => {
      const { out } = findings(xs, (won(xs) + K * base) / (xs.length + K), { matchup: true });
      return { e, xs, best: dedupe(out).find((f) => !general.has(f.key + (f.d > 0 ? "+" : "-"))) || null };
    });
    const vsLine = (v) => `<div class="pb-vs">${ico("civ", v.e, 22)}<div class="pb-vs-h"><b>vs ${esc(civName(v.e))}</b><span class="muted">${v.xs.length} games · ${pct(won(v.xs) / v.xs.length)} won</span></div></div>`;
    body = `<section class="pb-civ">${civHead(pick, gs)}</section>
      <section class="card pb-card"><h2>Do this</h2>${dos.length ? dos.map((f) => row(f)).join("") : empty(`No clear "do more" yet for ${esc(civName(pick))}.`)}</section>
      <section class="card pb-card"><h2>Avoid this</h2>${avoid.length ? avoid.map((f) => row(f)).join("") : empty("Nothing clearly hurting you on this civ.")}</section>
      <section class="card pb-card"><h2>Against each civ</h2><div class="sub">The clearest choice against each enemy civ you've met ${MIN_VS}+ times, beyond the general lines above${G.some((g) => g.type === "team") ? ". In team games, any enemy of that civ counts" : ""}.</div>
        ${vs.filter((v) => v.best).map((v) => vsLine(v) + row(v.best, `Against ${esc(civName(v.e))}: `)).join("") || empty("No clear matchup-specific answers yet.")}
        ${vs.some((v) => !v.best) ? `<p class="note">Nothing beyond the general lines yet against ${vs.filter((v) => !v.best).map((v) => `${esc(civName(v.e))} (${v.xs.length})`).join(", ")}.</p>` : ""}</section>
      ${maybe.length ? `<section class="card pb-card"><h2>Possible, could still be luck</h2><div class="sub">Worth testing in your next games on ${esc(civName(pick))}.</div>${maybe.map((f) => row(f)).join("")}</section>` : ""}
      <p class="note">Checked ${tested} things for ${esc(civName(pick))}: each main unit, army type and landmark you've used, a second TC before 12:00, and reaching Feudal, Castle, your first army unit, 10-minute villagers and common upgrades by your usual time on this civ. Timings only count games that lasted past the target. ${TAGS.strong[0]} = ${TAGS.strong[1].toLowerCase()}. ${TAGS.clear[0]} = ${TAGS.clear[1].toLowerCase()}. These show what goes with winning in your games, not proof that it causes it.</p>`;
  }
  return `<div id="pb-root">${head}${chips}${body}</div>`;
}

export function after({ set }) {
  const root = document.getElementById("pb-root");
  if (!root) return;
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-civ]");
    if (!b) return;
    set("civ", b.dataset.civ);
    window.scrollTo(0, 0);
  });
}
