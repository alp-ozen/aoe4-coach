// Page 7 — economy and army: ahead/behind by minute, villagers, APM, TC idle.
/* global d3, Plot */
import { card, kpi, mmss, seg, bucketBars, plot, plotStyle, pct, empty, fmtN, legendYouEnemy } from "../ui.js";
import { bucketize, tlAt } from "../data.js";

export function render({ G, minN, local, set }) {
  const metric = local.metric ?? "army";
  const T = G.filter((g) => g.tl);
  const teamGames = G.filter((g) => g.type === "team").length > G.length / 2; // in 1v1 "your team" is just you
  const who = teamGames ? local.who ?? "team" : "team";
  const key = { army: ["a", "army (military score)"], eco: ["g", "resources gathered"] }[metric];
  const mine = who === "team" ? key[0] + "t" : key[0] + "m";
  const theirs = key[0] + "e";
  const scale = (g) => (who === "team" ? 1 : 1 / g.size); // me vs the average enemy

  // ahead/behind per minute
  const lines = [];
  for (let m = 2; m <= 35; m++) {
    let aw = 0, an = 0, bw = 0, bn = 0;
    for (const g of T) {
      const a = tlAt(g, mine, m), e = tlAt(g, theirs, m);
      if (a == null || e == null || (a === 0 && e === 0)) continue;
      if (a > e * scale(g)) { an++; if (g.win) aw++; } else { bn++; if (g.win) bw++; }
    }
    // minutes with too few games stay in as gaps, so the line doesn't bridge across them
    lines.push({ m, p: an >= minN ? aw / an : NaN, n: an, side: "Ahead" });
    lines.push({ m, p: bn >= minN ? bw / bn : NaN, n: bn, side: "Behind" });
  }
  const abChart = lines.some((d) => !isNaN(d.p)) ? plot((width) => Plot.plot({
    width, height: 300, style: plotStyle,
    x: { label: "Minute", grid: false }, y: { domain: [0, 1], tickFormat: "%", grid: true, label: "Win %" },
    color: { domain: ["Ahead", "Behind"], range: ["#338ced", "#eb6263"] },
    marks: [
      Plot.ruleY([0.5], { stroke: "#666", strokeDasharray: "3,3" }),
      Plot.lineY(lines, { x: "m", y: "p", stroke: "side", strokeWidth: 2, curve: "monotone-x" }),
      Plot.text(lines.filter((d) => !isNaN(d.p)).filter((d, i, a) => !a.slice(i + 1).some((x) => x.side === d.side)), { x: "m", y: "p", text: "side", dx: 8, textAnchor: "start", fill: "#efefef" }),
      Plot.tip(lines.filter((d) => !isNaN(d.p)), Plot.pointer({ x: "m", y: "p", title: (d) => `Minute ${d.m} · ${d.side}\n${pct(d.p)} win over ${d.n} games` })),
    ],
  }), 300) : empty();

  // average curves in wins vs losses (you vs them)
  const curve = [];
  for (let m = 1; m <= 30; m++) {
    for (const [label, gs] of [["Wins", T.filter((g) => g.win)], ["Losses", T.filter((g) => !g.win)]]) {
      const you = d3.mean(gs, (g) => tlAt(g, mine, m)), them = d3.mean(gs, (g) => { const e = tlAt(g, theirs, m); return e == null ? null : e * scale(g); });
      if (you != null) curve.push({ m, v: you, s: "You", label });
      if (them != null) curve.push({ m, v: them, s: "Enemy", label });
    }
  }
  const curveChart = curve.length ? plot((width) => Plot.plot({
    width, height: 260, style: plotStyle, fx: { label: null, domain: ["Wins", "Losses"] }, x: { label: "Minute" }, y: { grid: true, label: key[1], tickFormat: "s" },
    color: { domain: ["You", "Enemy"], range: ["#338ced", "#e76624"] },
    marks: [
      Plot.lineY(curve, { fx: "label", x: "m", y: "v", stroke: "s", strokeWidth: 2 }),
      Plot.tip(curve, Plot.pointer({ fx: "label", x: "m", y: "v", title: (d) => `${d.label} · minute ${d.m}\n${d.s}: ${fmtN(d.v)}` })),
    ],
  }), 260) : empty();

  // villagers
  const D = G.filter((g) => g.P && g.P.v);
  const vil = (g, i) => g.P.v[i];
  const eVil = (g, i) => d3.mean(g.oppsD.filter((o) => o.P && o.P.v), (o) => o.P.v[i]);
  const vilB = bucketize(D.filter((g) => g.dur >= 600).map((g) => ({ win: g.win, v: vil(g, 1) - (eVil(g, 1) ?? NaN) })), (i) => i.v, [-6, -2, 2, 6], ["6+ fewer", "2–6 fewer", "about even", "2–6 more", "6+ more"]);
  // buckets centred on your own usual count, so the median doesn't land in an end bucket
  const v10s = D.filter((g) => g.dur >= 600).map((g) => vil(g, 1)).filter((v) => v != null);
  const vm = Math.round(d3.median(v10s) || 30);
  const vilAbs = bucketize(D.filter((g) => g.dur >= 600).map((g) => ({ win: g.win, v: vil(g, 1) })), (i) => i.v,
    [vm - 6, vm - 2, vm + 2, vm + 6], [`<${vm - 6}`, `${vm - 6}–${vm - 3}`, `${vm - 2}–${vm + 1}`, `${vm + 2}–${vm + 5}`, `${vm + 6}+`]);
  // unspent resources (float) between 5 and 12 minutes
  const FL = G.filter((g) => g.float && g.float[0] != null);
  const flB = bucketize(FL.map((g) => ({ win: g.win, v: g.float[0] })), (i) => i.v, [300, 600, 1000, 1600], ["<300", "300–599", "600–999", "1,000–1,599", "1,600+"]);
  const flMed = d3.median(FL, (g) => g.float[0]), flW = d3.median(FL.filter((g) => g.win), (g) => g.float[0]), flL = d3.median(FL.filter((g) => !g.win), (g) => g.float[0]);
  const med = (gs, f) => d3.median(gs.map(f).filter((v) => v != null));

  // APM / idle
  const A = G.filter((g) => g.apm);
  const apmB = bucketize(A, (g) => g.apm, [60, 90, 120, 150, 200], ["<60", "60–89", "90–119", "120–149", "150–199", "200+"]);
  const apmVs = bucketize(A.filter((g) => g.opps.some((o) => o.apm)).map((g) => ({ win: g.win, v: g.apm - d3.mean(g.opps.filter((o) => o.apm), (o) => o.apm) })), (i) => i.v,
    [-40, -10, 10, 40], ["40+ lower", "10–40 lower", "about even", "10–40 higher", "40+ higher"]);
  const idleB = bucketize(G.filter((g) => g.tcidle != null), (g) => g.tcidle, [15, 45, 90, 150], ["<15s", "15–45s", "45–90s", "90–150s", "150s+"]);

  return `
  <div class="page-head"><h1>Economy &amp; army</h1><p>Being ahead or behind in army and eco minute by minute, villager counts, APM and town center idle time.</p></div>
  <div class="ctl"><label>Measure</label>${seg([["army", "Army"], ["eco", "Resources gathered"]], metric, (v) => set("metric", v))}
    ${teamGames ? `<label>Compare</label>${seg([["team", "Your team vs theirs"], ["me", "You vs the average enemy"]], who, (v) => set("who", v))}` : ""}</div>
  <div class="grid">
    ${kpi("Villagers at 5:00", fmtN(med(D, (g) => vil(g, 0))), `Enemy ${fmtN(med(D, (g) => eVil(g, 0)))}`)}
    ${kpi("Villagers at 10:00", fmtN(med(D.filter((g) => g.dur >= 600), (g) => vil(g, 1))), `Wins ${fmtN(med(D.filter((g) => g.win && g.dur >= 600), (g) => vil(g, 1)))} · losses ${fmtN(med(D.filter((g) => !g.win && g.dur >= 600), (g) => vil(g, 1)))}`)}
    ${kpi("Villagers at 15:00", fmtN(med(D.filter((g) => g.dur >= 900), (g) => vil(g, 2))), `Enemy ${fmtN(med(D.filter((g) => g.dur >= 900), (g) => eVil(g, 2)))}`)}
    ${kpi("APM", fmtN(d3.median(A, (g) => g.apm)), `Wins ${fmtN(d3.median(A.filter((g) => g.win), (g) => g.apm))} · losses ${fmtN(d3.median(A.filter((g) => !g.win), (g) => g.apm))}`)}
    ${card(`Win % when ahead or behind in ${key[1]}`, "At each minute, games split by who was ahead. Only games still going at that minute count.", abChart, "c7")}
    ${card(`Average ${key[1]}: you vs enemy`, "Left: your wins. Right: your losses.", curveChart + legendYouEnemy(!teamGames ? "You" : who === "team" ? "Your team" : "You", !teamGames ? "Enemy" : who === "team" ? "Enemy team" : "Average enemy"), "c5")}
    ${card("Villagers at 10:00 vs the enemy", "Your count minus the enemy average.", bucketBars(vilB, { minN }), "c6")}
    ${card("Villagers at 10:00", `Your count, grouped around your usual ${vm}.`, bucketBars(vilAbs, { minN }), "c6")}
    ${card("Unspent resources", `Resources sitting in your bank between 5:00 and 12:00 (median per game). Yours: ${fmtN(flMed)} · in wins ${fmtN(flW)} · in losses ${fmtN(flL)}. Banked resources aren't working for you: spend them on villagers, upgrades or army.`, bucketBars(flB, { minN }), "c6")}
    ${card("Win % by APM", "", bucketBars(apmB, { minN }), "c4")}
    ${card("APM vs the enemy", "Your APM minus the enemy average.", bucketBars(apmVs, { minN }), "c4")}
    ${card("Town center idle before Feudal", "Estimated seconds your TC wasn't making villagers.", bucketBars(idleB, { minN }), "c4")}
  </div>`;
}
