// Page 1 — the basics: win %, civs, modes, maps, form, rating.
/* global d3, Plot */
import { card, kpi, table, colName, colN, colWin, pct, mmss, fmtN, plot, plotStyle, bucketBars, esc, empty, winColor } from "../ui.js";
import { wl, group, rowsOf, civName } from "../data.js";

export function render({ G, minN }) {
  const all = wl(G);
  const durs = G.map((g) => g.dur);
  // streaks
  let cur = 0, best = 0, worst = 0, run = 0, last = null;
  for (const g of G) {
    run = g.win === last ? run + 1 : 1;
    last = g.win;
    if (g.win) best = Math.max(best, run); else worst = Math.max(worst, run);
  }
  cur = run;
  const recent = G.slice(-20), rwl = wl(recent);
  // rating of the most-played rated leaderboard
  const lbs = group(G.filter((g) => g.rating != null), (g) => g.lb);
  const mainLb = rowsOf(lbs).sort((a, b) => b.n - a.n)[0];
  const rated = mainLb ? mainLb.items : [];
  // aoe4world's rating is the one going into the game; add the change to get the rating after it
  const after = (g) => g.rating + (g.rdiff || 0);
  const nowR = rated.length ? after(rated[rated.length - 1]) : null;
  const peakR = rated.length ? d3.max(rated, after) : null;
  const LB = { rm_solo: "Ranked 1v1", rm_team: "Ranked team", rm_2v2: "Ranked 2v2", rm_3v3: "Ranked 3v3", rm_4v4: "Ranked 4v4", qm_1v1: "QM 1v1", qm_2v2: "QM 2v2", qm_3v3: "QM 3v3", qm_4v4: "QM 4v4" };
  const lbName = (k) => LB[k] || k;

  const civs = rowsOf(group(G, (g) => g.civ)).map((r) => ({
    ...r, name: civName(r.name), share: r.n / G.length,
    feudal: d3.median(r.items, (g) => g.at[0]), len: d3.mean(r.items, (g) => g.dur),
  }));
  const modes = rowsOf(group(G, (g) => g.mode)).map((r) => ({ ...r, len: d3.mean(r.items, (g) => g.dur) }));
  const maps = rowsOf(group(G, (g) => g.map));
  const ecivs = rowsOf(group(G, (g) => [...new Set(g.opps.map((o) => o.civ))])).map((r) => ({ ...r, name: civName(r.name) })).filter((r) => r.n >= minN);
  ecivs.forEach((r) => (r.p = r.w / r.n));
  const best5 = [...ecivs].sort((a, b) => b.p - a.p).slice(0, 6);
  const worst5 = Object.assign([...ecivs].sort((a, b) => a.p - b.p).slice(0, 6), { asc: true });
  const reasons = rowsOf(group(G, (g) => g.wr || "Unknown")).map((r) => ({ ...r, l: r.n - r.w }));

  const lenRows = [[0, 600, "<10"], [600, 900, "10–15"], [900, 1200, "15–20"], [1200, 1500, "20–25"], [1500, 1800, "25–30"], [1800, 2400, "30–40"], [2400, 1e9, "40+"]]
    .map(([a, b, label]) => ({ label, ...wl(G.filter((g) => g.dur >= a && g.dur < b)) }));

  const civCols = [colName("Civilization", "name", "civ"), colN(), { k: "share", label: "Played", r: true, fmt: (r) => pct(r.share) }, colWin(minN),
    { k: "feudal", label: "Median Feudal", r: true, fmt: (r) => mmss(r.feudal) }, { k: "len", label: "Avg length", r: true, fmt: (r) => mmss(r.len) }];

  return `
  <div class="page-head"><h1>Overview</h1><p>The basics across the games your filters select. Everything below updates when you change the filters at the top.</p></div>
  <div class="grid">
    ${kpi("Games", fmtN(all.n), `${fmtN(all.w)} wins · ${fmtN(all.n - all.w)} losses`)}
    ${kpi("Win rate", pct(all.w / all.n, 1), `Last 20: ${pct(rwl.w / rwl.n)}`)}
    ${kpi("Rating", nowR ?? "–", mainLb ? `Peak ${peakR} · ${esc(lbName(mainLb.name))}` : "No rated games")}
    ${kpi("Avg game", mmss(d3.mean(durs)), `Longest ${mmss(d3.max(durs))}`)}
    ${card("Recent form", `Last ${Math.min(60, G.length)} games, oldest on the left. Current run: ${cur} ${last ? "win" : "loss"}${cur === 1 ? "" : last ? "s" : "es"} · best win streak ${best} · worst losing streak ${worst}`,
      `<div class="form-strip">${G.slice(-60).map((g) => `<i style="background:${g.win ? "var(--win)" : "var(--loss)"}" data-tip="${esc(`${g.win ? "Win" : "Loss"} · ${civName(g.civ)} vs ${g.opps.map((o) => civName(o.civ)).join(", ")}<br>${g.map} · ${g.mode} · ${mmss(g.dur)}<br>${g.d}`)}"></i>`).join("")}</div>`)}
    ${card("Win rate over time", `Rolling win % over the previous ${Math.min(30, Math.max(5, Math.floor(G.length / 4)))} games at each point`, rollingChart(G), "c7")}
    ${card("Rating over time", mainLb ? `${esc(lbName(mainLb.name))} rating after each game` : "", ratingChart(rated), "c5")}
    ${card("Favourite civilizations", "Sorted by games played. Click a column to sort.", table(civCols, civs, { minN }), "c7")}
    ${card("Game modes", "", table([colName("Mode"), colN(), colWin(minN), { k: "len", label: "Avg length", r: true, fmt: (r) => mmss(r.len) }], modes, { minN }), "c5")}
    ${card("Best enemy civs to face", `Your highest win % (at least ${minN} games)`, ecivList(best5, minN), "c4")}
    ${card("Hardest enemy civs", `Your lowest win % (at least ${minN} games)`, ecivList(worst5, minN), "c4")}
    ${card("How games end", "Wins and losses by win condition", table([colName("Ending"), colN(), { k: "w", label: "Wins", r: true }, { k: "l", label: "Losses", r: true }, colWin(1)], reasons), "c4")}
    ${card("Win % by game length", "Minutes. Do you win the short games or the long ones?", bucketBars(lenRows, { minN, xLabel: "Game length (min)" }), "c6")}
    ${card("Maps", "", table([colName("Map"), colN(), colWin(minN)], maps, { minN }), "c6")}
  </div>`;
}

function ecivList(rows, minN) {
  if (!rows.length) return empty("Not enough games.");
  return table([colName("Enemy civ", "name", "civ"), colN("Games"), colWin(minN)], rows, { sort: "p", desc: !rows.asc });
}

function rollingChart(G) {
  if (G.length < 10) return empty();
  const k = Math.min(30, Math.max(5, Math.floor(G.length / 4)));
  const pts = [];
  let w = 0;
  G.forEach((g, i) => {
    w += g.win;
    if (i >= k) w -= G[i - k].win;
    if (i >= k - 1) pts.push({ date: g.date, p: w / k, i });
  });
  return plot((width) => Plot.plot({
    width, height: 260, style: plotStyle,
    y: { domain: [0, 1], tickFormat: "%", grid: true, label: "Win %" },
    x: { label: null },
    marks: [
      Plot.ruleY([0.5], { stroke: "#666", strokeDasharray: "3,3" }),
      Plot.lineY(pts, { x: "date", y: "p", stroke: "#338ced", strokeWidth: 2, curve: "monotone-x" }),
      Plot.tip(pts, Plot.pointerX({ x: "date", y: "p", title: (d) => `${d.date.toISOString().slice(0, 10)}\n${pct(d.p)} over the previous ${k} games` })),
    ],
  }), 260);
}

function ratingChart(rated) {
  if (rated.length < 3) return empty("No rated games with these filters.");
  return plot((width) => Plot.plot({
    width, height: 260, style: plotStyle,
    y: { grid: true, label: "Rating", zero: false },
    x: { label: null },
    marks: [
      Plot.lineY(rated, { x: "date", y: (g) => g.rating + (g.rdiff || 0), stroke: "#338ced", strokeWidth: 2 }),
      Plot.dot(rated, { x: "date", y: (g) => g.rating + (g.rdiff || 0), r: 2, fill: (g) => (g.win ? winColor(0.9) : winColor(0.1)) }),
      Plot.tip(rated, Plot.pointerX({ x: "date", y: (g) => g.rating + (g.rdiff || 0), title: (g) => `${g.d} · ${g.win ? "Win" : "Loss"}\nRating ${g.rating + (g.rdiff || 0)} (${g.rdiff > 0 ? "+" : ""}${g.rdiff ?? ""})\n${civName(g.civ)} on ${g.map}` })),
    ],
  }), 260);
}
