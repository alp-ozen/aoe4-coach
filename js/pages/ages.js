// Page 4 — Feudal / Castle / Imperial timings, you vs the enemy.
/* global d3 */
import { card, kpi, table, colName, colN, colWin, mmss, seg, bucketBars, scatterVs, legendWL, pct, empty, esc, signed } from "../ui.js";
import { wl, pairs, bucketize, group, rowsOf, civName, AGES } from "../data.js";

const ABS = [
  { edges: [270, 330, 390, 450, 540], labels: ["<4:30", "4:30–5:30", "5:30–6:30", "6:30–7:30", "7:30–9:00", "9:00+"] },
  { edges: [720, 840, 960, 1080, 1260], labels: ["<12:00", "12–14", "14–16", "16–18", "18–21", "21:00+"] },
  { edges: [1500, 1800, 2100, 2400], labels: ["<25:00", "25–30", "30–35", "35–40", "40:00+"] },
];
const DELTA = { edges: [-90, -30, 30, 90], labels: ["90s+ earlier", "30–90s earlier", "within 30s", "30–90s later", "90s+ later"] };

function items(G, age, cmp) {
  if (cmp === "each") return pairs(G).map((p) => ({ win: p.win, x: p.g.at[age], y: p.o.at[age], g: p.g, who: `${p.o.name ?? "enemy"} (${civName(p.o.civ)})` }));
  return G.filter((g) => g.oppsD.length).map((g) => ({ win: g.win, x: g.at[age], y: cmp === "avg" ? g.enemyAvg[age] : g.enemyFirst[age], g, who: cmp === "avg" ? "enemy average" : "fastest enemy" }));
}

export function render({ G, minN, local, set }) {
  const age = +(local.age ?? 1);
  const cmp = local.cmp ?? "each";   // each enemy: the fastest of three enemies makes every team player look slow
  const D = G.filter((g) => g.hasAges);
  if (!D.length) return `<div class="page-head"><h1>Age-up timings</h1></div>${empty("No games with build-order detail yet.")}`;
  const I = items(D, age, cmp);
  const both = I.filter((i) => i.x != null && i.y != null);
  const delta = bucketize(both, (i) => i.x - i.y, DELTA.edges, DELTA.labels);
  const abs = bucketize(D.map((g) => ({ win: g.win, v: g.at[age] })), (i) => i.v, ABS[age].edges, ABS[age].labels);
  const onlyMe = I.filter((i) => i.x != null && i.y == null), onlyThem = I.filter((i) => i.x == null && i.y != null);

  const summary = AGES.map((name, a) => {
    const reached = D.filter((g) => g.at[a] != null);
    const I2 = items(D, a, cmp).filter((i) => i.x != null && i.y != null);
    return {
      name, idx: a, n: reached.length,
      you: d3.median(reached, (g) => g.at[a]),
      them: d3.median(items(D, a, cmp).filter((i) => i.y != null), (i) => i.y),
      tw: d3.median(reached.filter((g) => g.win), (g) => g.at[a]),
      tl: d3.median(reached.filter((g) => !g.win), (g) => g.at[a]),
      first: I2.length ? I2.filter((i) => i.x < i.y).length / I2.length : null,
      firstWin: (() => { const f = I2.filter((i) => i.x < i.y); return f.length ? f.filter((i) => i.win).length / f.length : null; })(),
      laterWin: (() => { const f = I2.filter((i) => i.x >= i.y); return f.length ? f.filter((i) => i.win).length / f.length : null; })(),
    };
  });

  const inFeudal = bucketize(D.filter((g) => g.at[0] && g.at[1]).map((g) => ({ win: g.win, v: g.at[1] - g.at[0] })), (i) => i.v,
    [300, 420, 540, 660, 840], ["<5:00", "5–7", "7–9", "9–11", "11–14", "14:00+"]);

  const civRows = rowsOf(group(D, (g) => g.civ)).map((r) => ({
    ...r, name: civName(r.name),
    f: d3.median(r.items, (g) => g.at[0]), c: d3.median(r.items, (g) => g.at[1]), i: d3.median(r.items, (g) => g.at[2]),
    ef: d3.median(r.items, (g) => g.enemyFirst[0]), ec: d3.median(r.items, (g) => g.enemyFirst[1]),
  }));

  const fmI = D.filter((g) => g.P && g.P.fm).map((g) => ({ win: g.win, v: g.P.fm - (d3.min(g.oppsD.filter((o) => o.P && o.P.fm), (o) => o.P.fm) ?? NaN) }));
  const fmB = bucketize(fmI, (i) => i.v, [-120, -30, 30, 120], ["2 min+ earlier", "30s–2 min earlier", "within 30s", "30s–2 min later", "2 min+ later"]);

  const cmpLabel = { first: "the fastest enemy", avg: "the enemy average", each: "each enemy (one point per enemy)" }[cmp];
  const pts = both.map((i) => ({ x: i.x, y: i.y, win: i.win, tip: `${i.win ? "Win" : "Loss"} · ${civName(i.g.civ)} on ${i.g.map}\nYou ${mmss(i.x)} · ${i.who} ${mmss(i.y)} (${signed(i.x - i.y, mmss)})\n${i.g.d}` }));

  return `
  <div class="page-head"><h1>Age-up timings</h1><p>When you reach Feudal, Castle and Imperial compared with the enemy, and what that does to your win rate.</p></div>
  <div class="ctl"><label>Age</label>${seg(AGES.map((a, i) => [i, a]), age, (v) => set("age", v))}
    <label>Compare with</label>${seg([["each", "Each enemy"], ["avg", "Enemy average"], ["first", "Fastest enemy"]], cmp, (v) => set("cmp", v))}</div>
  <div class="grid">
    ${summary.map((s, a) => kpi(`${s.name} age`, mmss(s.you), `Enemy ${mmss(s.them)} · wins ${mmss(s.tw)} · losses ${mmss(s.tl)}`)).join("")}
    ${kpi("Games with timings", D.length, `${both.length} comparisons for ${AGES[age]}`)}
    ${card("Summary by age", `Median times. "You first" compares you with ${cmpLabel}.`,
      table([colName("Age"), colN("Games reached"), { k: "you", label: "You", r: true, fmt: (r) => mmss(r.you) }, { k: "them", label: "Enemy", r: true, fmt: (r) => mmss(r.them) },
        { k: "tw", label: "You in wins", r: true, fmt: (r) => mmss(r.tw) }, { k: "tl", label: "You in losses", r: true, fmt: (r) => mmss(r.tl) },
        { k: "first", label: "You first", r: true, fmt: (r) => pct(r.first) }, { k: "firstWin", label: "Win % when first", r: true, fmt: (r) => pct(r.firstWin) },
        { k: "laterWin", label: "Win % when later", r: true, fmt: (r) => pct(r.laterWin) }], summary, { sort: "idx", desc: false }))}
    ${card(`${AGES[age]} — you vs ${cmpLabel}`, "Each dot is a game. Below the dashed line = the enemy was earlier.", scatterVs(pts, { xLabel: `Your ${AGES[age]} time`, yLabel: "Enemy time" }) + legendWL(), "c6")}
    <div class="c6 grid" style="grid-template-columns:1fr;align-content:start">
      ${card(`Win % by ${AGES[age]} lead`, `Your time minus ${cmpLabel}.`, bucketBars(delta, { minN }), "c12")}
      ${card("When only one side got there", "Mostly tells you who was winning by then, not what to do.", `<div class="vs-row"><b>You reached ${AGES[age]}, they didn't</b><span>${onlyMe.length} ${cmp === "each" ? "pairs" : "games"}</span><span>${pct(wl(onlyMe).w / onlyMe.length)} win</span></div>
        <div class="vs-row"><b>They reached ${AGES[age]}, you didn't</b><span>${onlyThem.length} ${cmp === "each" ? "pairs" : "games"}</span><span>${pct(wl(onlyThem).w / onlyThem.length)} win</span></div>`, "c12")}
    </div>
    ${card(`Win % by your ${AGES[age]} time`, `Your clock time, ignoring the enemy. Only games that reached ${AGES[age]} count, and very short games never do.`, bucketBars(abs, { minN, xLabel: "Age-up time (min)" }), "c6")}
    ${card("Win % by time spent in Feudal", "Castle time minus Feudal time.", bucketBars(inFeudal, { minN, xLabel: "Minutes in Feudal" }), "c6")}
    ${card("First army unit vs the fastest enemy", "When your first military unit came out compared with the earliest enemy.", bucketBars(fmB, { minN }), "c6")}
    ${card("Timings by civilization", "Your median times, with the fastest enemy's in the same games for comparison.",
      table([colName("Civ", "name", "civ"), colN(), colWin(minN), { k: "f", label: "Feudal", r: true, fmt: (r) => mmss(r.f) }, { k: "ef", label: "Enemy Feudal", r: true, fmt: (r) => mmss(r.ef) },
        { k: "c", label: "Castle", r: true, fmt: (r) => mmss(r.c) }, { k: "ec", label: "Enemy Castle", r: true, fmt: (r) => mmss(r.ec) }, { k: "i", label: "Imperial", r: true, fmt: (r) => mmss(r.i) }], civRows, { minN }), "c12")}
  </div>`;
}
