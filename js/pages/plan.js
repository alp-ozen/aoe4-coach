// Game plan: pick your civ and the enemy civ → which landmarks and unit to go.
// Optionally enter the enemy's landmarks (and your own Feudal) to refine the picks.
//
// Small samples are handled by shrinking each win rate toward the broader estimate above it:
//   your civ overall → that landmark/unit overall → vs this enemy civ → vs this enemy landmark.
// So a 3–0 record moves the estimate a little; a 30–10 record moves it a lot.
/* global d3 */
import { card, kpi, pct, mmss, esc, fmtN, empty, winColor, select } from "../ui.js";
import { applyFilters, civName, AGES, median, wl } from "../data.js";
import { ico } from "../icons.js";

const MIN_FOR_PICK = 5; // fewer games than this with an option: listed, but never the recommended pick
const K = 10; // prior weight in "games": how many games of evidence the broader estimate is worth
const smooth = (w, n, prior) => (w + K * prior) / (n + K);
const conf = (n) => (n >= 15 ? ["High", "hi"] : n >= 6 ? ["Medium", "md"] : n >= 1 ? ["Low", "lo"] : ["Overall record only", "no"]);

// ---------------------------------------------------------------- scoring
// opts: list of {name, games (my games with it), pairs (me-vs-enemy-civ pairs), lmPairs (pairs vs the entered enemy landmark)}
function rank(opts, base) {
  const rows = opts.map((o) => {
    const all = wl(o.games), vs = wl(o.pairs), lm = o.lmPairs ? wl(o.lmPairs) : null;
    // the broader level must not contain the games of the narrower one, or they'd be counted twice
    const vsGames = new Set(o.pairs.map((p) => p.g));
    const rest = wl(o.games.filter((g) => !vsGames.has(g)));
    const s1 = smooth(rest.w, rest.n, base);
    const s2 = smooth(vs.w, vs.n, s1);
    let s3 = null;
    if (lm) {
      const lmSet = new Set(o.lmPairs);
      const vsRest = wl(o.pairs.filter((p) => !lmSet.has(p)));
      s3 = smooth(lm.w, lm.n, smooth(vsRest.w, vsRest.n, s1));
    }
    const score = s3 ?? s2;
    const ev = lm ? lm.n : vs.n;
    const se = Math.sqrt((score * (1 - score)) / (ev + rest.n * 0.3 + K));   // rough uncertainty of the estimate
    return { name: o.name, all, vs, lm, score, se, ev, extra: o.extra, few: all.n < MIN_FOR_PICK };
  }).sort((a, b) => (a.few - b.few) || (b.score - a.score)); // proven options first, then by expected win %
  // only call it a "best pick" when the lead over the runner-up is bigger than the noise
  if (rows.length) {
    const [a, b] = rows;
    rows[0].clear = !a.few && (!b || b.few || a.score - b.score > Math.max(0.03, Math.hypot(a.se, b.se)));
  }
  return rows;
}

function recList(rows, { lmLabel = null, limit = 8, onPick = null, kind = "lm" } = {}) {
  if (!rows.length) return empty("You have no games with this civ yet.");
  return `<div class="rec-head"><span>Option</span><span>Expected win %</span><span></span><span>Overall</span><span>vs this civ</span>${lmLabel ? `<span>${esc(lmLabel)}</span>` : ""}</div>` +
    rows.slice(0, limit).map((r, i) => {
      const [cl, cc] = conf(r.ev);
      const rec = (o) => (o && o.n ? `${o.w}–${o.n - o.w} <span class="faint">${pct(o.w / o.n)}</span>` : `<span class="faint">–</span>`);
      return `<div class="rec-row ${i === 0 && !r.few ? "top" : ""} ${lmLabel ? "lm" : ""}" ${onPick ? `data-pick="${onPick}" data-v="${esc(r.name)}"` : ""}>
        <div class="nm">${ico(kind, r.name, 34)}<div><div>${esc(r.name)} ${r.few ? `<span class="conf no" data-tip="Only ${r.all.n} games with this; not recommended until you have ${MIN_FOR_PICK}">few games</span>` : `<span class="conf ${cc}" data-tip="Based on ${r.ev} directly relevant games (each enemy of that civ counts once)">${cl}</span>`}</div>${r.extra ? `<div class="faint" style="font-size:11px">${r.extra}</div>` : ""}${i === 0 && !r.few ? `<div class="best">${r.clear ? "Best pick" : "Slightly ahead · too close to call"}</div>` : ""}</div></div>
        <div class="rbar"><i style="width:${r.score * 100}%;background:${winColor(r.score)}"></i><b></b></div>
        <div class="pv num" data-tip="Likely range ${pct(Math.max(0, r.score - 1.64 * r.se))}–${pct(Math.min(1, r.score + 1.64 * r.se))}">${pct(r.score)}</div>
        <div class="num">${rec(r.all)}</div><div class="num">${rec(r.vs)}</div>${lmLabel ? `<div class="num">${rec(r.lm)}</div>` : ""}
      </div>`;
    }).join("");
}

// ---------------------------------------------------------------- page
export function render({ all, F, minN, local, set }) {
  const G = applyFilters(all, { ...F, civ: [], ecv: [] }); // this page picks civs itself
  const civCount = d3.rollups(G, (v) => v.length, (g) => g.civ).sort((a, b) => b[1] - a[1]);
  const ecvCount = d3.rollups(G.flatMap((g) => g.opps), (v) => v.length, (o) => o.civ).sort((a, b) => b[1] - a[1]);
  if (!civCount.length) return `<div class="page-head"><h1>Game plan</h1></div>${empty()}`;
  const civ = civCount.some((c) => c[0] === local.civ) ? local.civ : civCount[0][0];
  const ecv = ecvCount.some((c) => c[0] === local.ecv) ? local.ecv : ecvCount[0][0];

  const mine = G.filter((g) => g.civ === civ);
  const base = mine.length ? (wl(mine).w + 3) / (mine.length + 6) : 0.5; // civ overall, lightly pulled to 50%
  const pairsAll = mine.flatMap((g) => g.opps.filter((o) => o.civ === ecv).map((o) => ({ g, o, win: g.win })));
  const pairsD = pairsAll.filter((p) => p.o.hasAges);
  const matchRec = wl([...new Set(pairsAll.map((p) => p.g))]);

  // what this enemy civ does against you (all your civs, more data)
  const vsCiv = G.flatMap((g) => g.oppsD.filter((o) => o.civ === ecv).map((o) => ({ g, o, win: g.win })));
  const theirLm = (a) => d3.rollups(vsCiv.filter((p) => p.o.lm[a]), (v) => ({ n: v.length, w: v.filter((p) => p.win).length }), (p) => p.o.lm[a]).sort((x, y) => y[1].n - x[1].n);
  const eLmF = theirLm(0), eLmC = theirLm(1);
  const eF = eLmF.some((x) => x[0] === local.ef) ? local.ef : "";
  const eC = eLmC.some((x) => x[0] === local.ec) ? local.ec : "";
  const myLmF = [...new Set(mine.map((g) => g.lm[0]).filter(Boolean))];
  const myF = myLmF.includes(local.mf) ? local.mf : "";

  // condition on the entered enemy landmark(s)
  const matchE = (p) => (!eF || p.o.lm[0] === eF) && (!eC || p.o.lm[1] === eC);
  const eLabel = eF || eC ? `vs ${[eF, eC].filter(Boolean).join(" + ")}` : null;

  // Feudal landmark options
  const feudal = rank(myLmF.map((L) => ({
    name: L, games: mine.filter((g) => g.lm[0] === L), pairs: pairsD.filter((p) => p.g.lm[0] === L),
    lmPairs: eLabel ? pairsD.filter((p) => p.g.lm[0] === L && matchE(p)) : null,
    extra: `median Feudal ${mmss(median(mine.filter((g) => g.lm[0] === L).map((g) => g.at[0])))}`,
  })), base);

  // Castle (optionally after your chosen Feudal)
  const mineC = myF ? mine.filter((g) => g.lm[0] === myF) : mine;
  const pairsC = myF ? pairsD.filter((p) => p.g.lm[0] === myF) : pairsD;
  const myLmC = [...new Set(mineC.map((g) => g.lm[1]).filter(Boolean))];
  const castle = rank(myLmC.map((L) => ({
    name: L, games: mineC.filter((g) => g.lm[1] === L), pairs: pairsC.filter((p) => p.g.lm[1] === L),
    lmPairs: eLabel ? pairsC.filter((p) => p.g.lm[1] === L && matchE(p)) : null,
    extra: `median Castle ${mmss(median(mineC.filter((g) => g.lm[1] === L).map((g) => g.at[1])))}`,
  })), myF ? smooth(wl(mineC).w, mineC.length, base) : base);

  // main unit
  const mineU = mineC.filter((g) => g.P && g.P.main);
  const units = rank([...new Set(mineU.map((g) => g.P.main))].map((u) => ({
    name: u, games: mineU.filter((g) => g.P.main === u), pairs: pairsC.filter((p) => p.g.P && p.g.P.main === u),
    lmPairs: eLabel ? pairsC.filter((p) => p.g.P && p.g.P.main === u && matchE(p)) : null,
  })), base).filter((r) => r.all.n >= 2);

  // what to expect from them
  const eUnits = d3.rollups(vsCiv.filter((p) => p.o.P && p.o.P.main && matchE(p)), (v) => ({ n: v.length, w: v.filter((p) => p.win).length }), (p) => p.o.P.main).sort((x, y) => y[1].n - x[1].n).slice(0, 6);
  const vsE = vsCiv.filter(matchE);
  const tc2 = vsE.filter((p) => p.g.dur > 720 && p.o.tcs);
  const tcRate = tc2.length ? tc2.filter((p) => p.o.tcs.length && p.o.tcs[0] <= 720).length / tc2.length : null;
  const theirF = median(vsE.map((p) => p.o.at[0]).filter((v) => v != null)), theirC = median(vsE.map((p) => p.o.at[1]).filter((v) => v != null));

  // your timing targets in this matchup (your wins vs losses)
  const games = [...new Set(pairsD.filter(matchE).map((p) => p.g))];
  const W = games.filter((g) => g.win), L = games.filter((g) => !g.win);
  const tgt = (label, f, fmt) => {
    const a = median(W.map(f).filter((v) => v != null)), b = median(L.map(f).filter((v) => v != null));
    return `<div class="vs-row"><b>${label}</b><span class="num">${a == null ? "–" : fmt(a)}</span><span class="num">${b == null ? "–" : fmt(b)}</span></div>`;
  };

  // plan summary sentence
  const [pF, pC, pU] = [feudal[0], castle[0], units[0]];
  const lmTable = (rows, key) => rows.length ? rows.map(([name, s]) =>
    `<div class="opt ${(key === "ef" ? eF : eC) === name ? "on" : ""}" data-pick="${key}" data-v="${esc(name)}"><span class="named">${ico("lm", name, 28)}<span>${esc(name)}</span></span><span class="faint">${pct(s.n / (key === "ef" ? vsCiv.filter((p) => p.o.lm[0]).length : vsCiv.filter((p) => p.o.lm[1]).length))} of games</span><span class="num">you ${pct(s.w / s.n)} <span class="faint">(${s.n})</span></span></div>`).join("") : empty("No data yet.");

  const civOpts = civCount.map(([c, n]) => [c, `${civName(c)} (${n})`]);
  const ecvOpts = ecvCount.map(([c, n]) => [c, `${civName(c)} (${n})`]);
  return `<div id="plan-root">
  <div class="page-head"><h1>Game plan</h1><p>Choose your civ and the enemy's civ to see which landmarks and main unit have worked best for you in that matchup. Add the enemy's landmark once you scout it and the picks update. Expected win % blends your record in the exact situation with your broader record, so a few lucky games don't dominate. Uses your Mode/Map/Season/Period filters, not the civ filters.</p></div>
  <div class="plan-pick">
    <div><label>You play</label>${select(civOpts, civ, (v) => { local.mf = ""; set("civ", v); })}</div>
    <div class="vs">vs</div>
    <div><label>Enemy civ</label>${select(ecvOpts, ecv, (v) => { local.ef = ""; local.ec = ""; set("ecv", v); })}</div>
    <div><label>Their Feudal landmark</label>${select([["", "Not scouted"], ...eLmF.map(([n, s]) => [n, `${n} (${s.n})`])], eF, (v) => set("ef", v))}</div>
    <div><label>Their Castle landmark</label>${select([["", "Not scouted"], ...eLmC.map(([n, s]) => [n, `${n} (${s.n})`])], eC, (v) => set("ec", v))}</div>
    <div><label>Your Feudal (for Castle and unit picks)</label>${select([["", "Any"], ...myLmF.map((n) => [n, n])], myF, (v) => set("mf", v))}</div>
  </div>
  <div class="grid">
    <div class="plan-card c12">
      <div class="faceoff">
        <div class="fo-side">${ico("civ", civ, 54, "fo-flag")}<div><small>You</small><b>${esc(civName(civ))}</b></div></div>
        <div class="fo-vs"><span>vs</span>${matchRec.n ? `<em>${matchRec.w}–${matchRec.n - matchRec.w}</em>` : ""}</div>
        <div class="fo-side them"><div><small>Enemy${eLabel ? ` · ${esc(eLabel.replace("vs ", ""))}` : ""}</small><b>${esc(civName(ecv))}</b></div>${ico("civ", ecv, 54, "fo-flag")}</div>
      </div>
      <div class="pc-title">Your best plan from past games</div>
      <div class="pc-steps">
        <div class="step">${pF ? ico("lm", pF.name, 56, "step-ico") : ""}<span>Feudal</span><b>${pF ? esc(pF.name) : "–"}</b><em>${pF ? `${pct(pF.score)} expected · ${pF.clear ? conf(pF.ev)[0].toLowerCase() + " confidence" : "close call"}` : ""}</em></div>
        <div class="arrow">→</div>
        <div class="step">${pC ? ico("lm", pC.name, 56, "step-ico") : ""}<span>Castle</span><b>${pC ? esc(pC.name) : "–"}</b><em>${pC ? `${pct(pC.score)} expected · ${pC.clear ? conf(pC.ev)[0].toLowerCase() + " confidence" : "close call"}` : ""}</em></div>
        <div class="arrow">→</div>
        <div class="step">${pU ? ico("unit", pU.name, 56, "step-ico") : ""}<span>Main unit</span><b>${pU ? esc(pU.name) : "–"}</b><em>${pU ? `${pct(pU.score)} expected · ${pU.clear ? conf(pU.ev)[0].toLowerCase() + " confidence" : "close call"}` : ""}</em></div>
      </div>
      <div class="pc-note">${matchRec.n ? `Your record in this matchup: ${matchRec.w}–${matchRec.n - matchRec.w} (${pct(matchRec.w / matchRec.n)}).` : "You have no games in this exact matchup, so the picks rely on your overall record with each option."}
        ${eLabel && !pairsD.some(matchE) ? " You haven't faced that landmark with this civ, so the enemy landmark doesn't change the picks yet." : ""}</div>
    </div>
    ${kpi("Matchup games", fmtN(matchRec.n), matchRec.n ? `${pct(matchRec.w / matchRec.n)} win` : "")}
    ${kpi(`${civName(ecv)} Feudal`, mmss(theirF), "their median vs you")}
    ${kpi(`${civName(ecv)} Castle`, mmss(theirC), "their median vs you")}
    ${kpi("They go 2 TC", tcRate == null ? "–" : pct(tcRate), "before 12:00, in games over 12 min")}
    ${card("Feudal landmark", "Click a row to plan your Castle and unit after it.", recList(feudal, { lmLabel: eLabel, onPick: "mf" }), "c12")}
    ${card(`Castle landmark${myF ? ` after ${esc(myF)}` : ""}`, "", recList(castle, { lmLabel: eLabel }), "c6")}
    ${card(`Main unit${myF ? ` after ${esc(myF)}` : ""}`, "The unit you spent the most resources on.", recList(units, { lmLabel: eLabel, kind: "unit" }), "c6")}
    ${card(`What ${civName(ecv)} goes against you`, "From all your games against them, with any of your civs. Click one to set it as scouted.",
      `<div class="grid"><div class="c6"><h3 class="mini">Feudal</h3>${lmTable(eLmF, "ef")}</div><div class="c6"><h3 class="mini">Castle</h3>${lmTable(eLmC, "ec")}</div></div>`, "c8")}
    ${card("Their main units", eLabel ? `When they go ${esc(eLabel.replace("vs ", ""))}` : "Your win % against each.",
      eUnits.length ? eUnits.map(([u, s]) => `<div class="opt"><span class="named">${ico("unit", u, 28)}<span>${esc(u)}</span></span><span class="faint">${s.n} games</span><span class="num">you ${pct(s.w / s.n)}</span></div>`).join("") : empty("No data yet."), "c4")}
    ${card("Timing targets for this matchup", games.length ? `Your medians in wins vs losses (${W.length}–${L.length}) with ${civName(civ)}${eLabel ? " " + esc(eLabel) : ""}.` : "",
      games.length ? `<div class="vs-row muted" style="font-size:12px"><span></span><span>In wins</span><span>In losses</span></div>
        ${tgt("Feudal", (g) => g.at[0], mmss)}${tgt("Castle", (g) => g.at[1], mmss)}${tgt("First army unit", (g) => g.P?.fm, mmss)}
        ${tgt("Villagers at 10:00", (g) => (g.dur >= 600 ? g.P?.v?.[1] : null), fmtN)}${tgt("Army units made", (g) => g.P?.army, fmtN)}` : empty("No games in this matchup yet."), "c6")}
    ${card("How to read this", "", `<p class="muted" style="margin:0;font-size:13px;line-height:1.6">
      <b>Expected win %</b> starts from your overall win % with ${esc(civName(civ))}, moves toward your record with that option, then toward your record with it against ${esc(civName(ecv))}${eLabel ? `, then against ${esc(eLabel.replace("vs ", ""))}` : ""}. Each step only moves as far as its number of games justifies.<br>
      <b>Confidence</b> counts the games in the most specific situation: Low = 1–5, Medium = 6–14, High = 15+.<br>
      These are your own results, not general meta. An option you rarely play can't score high yet.</p>`, "c6")}
  </div></div>`;
}

export function after({ set }) {
  const root = document.getElementById("plan-root");
  if (!root) return;
  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-pick]");
    if (!el) return;
    set(el.dataset.pick, el.classList.contains("on") ? "" : el.dataset.v);
  });
}
