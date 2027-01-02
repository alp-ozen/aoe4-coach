// Page 5 — technology timing vs technology timing.
/* global d3 */
import { card, table, colName, colN, colWin, mmss, select, bucketBars, scatterVs, legendWL, legendYouEnemy, pct, empty, esc, signed, fmtN } from "../ui.js";
import { pairs, bucketize, wl, benchmark, median } from "../data.js";
import { ico } from "../icons.js";

const BENCH = ["Wheelbarrow", "Double Broadaxe", "Horticulture", "Specialized Pick", "Forestry", "Survival Techniques", "Ranged Armor I", "Melee Armor I",
  "Ranged Damage I", "Melee Damage I", "Lumber Preservation", "Fertilization", "Acid Distillation", "Siege Engineering", "Military Academy",
  "Ranged Armor II", "Melee Armor II", "Ranged Damage II", "Melee Damage II", "Crosscut Saw", "Precision Cross-Breeding", "Cupellation"];

export function render({ G, all, minN, local, set }) {
  const D = G.filter((g) => g.P);
  if (!D.length) return `<div class="page-head"><h1>Technologies</h1></div>${empty("No games with build-order detail yet.")}`;
  const P = pairs(D).filter((p) => p.o.P);

  // per-tech table
  const techs = new Map();
  for (const g of D) for (const [t, time] of g.P.T) {
    let r = techs.get(t);
    if (!r) techs.set(t, (r = { name: t, n: 0, w: 0, times: [] }));
    r.n++; if (g.win) r.w++; r.times.push(time);
  }
  const enemyTimes = new Map();
  for (const p of P) for (const [t, time] of p.o.P.T) {
    if (!enemyTimes.has(t)) enemyTimes.set(t, []);
    enemyTimes.get(t).push(time);
  }
  const rows = [...techs.values()].filter((r) => r.n >= Math.max(3, Math.floor(minN / 2))).map((r) => {
    const med = d3.median(r.times);
    const without = D.filter((g) => !g.P.T.has(r.name) && g.dur > med + 120);
    const both = P.filter((p) => p.g.P.T.has(r.name) && p.o.P.T.has(r.name));
    const before = both.filter((p) => p.g.P.T.get(r.name) < p.o.P.T.get(r.name)), after = both.filter((p) => p.g.P.T.get(r.name) >= p.o.P.T.get(r.name));
    return {
      ...r, share: r.n / D.length, t: med, et: enemyTimes.has(r.name) ? d3.median(enemyTimes.get(r.name)) : null,
      wo: wl(without), bef: wl(before), aft: wl(after),
    };
  });
  const rate = (o) => (o.n ? o.w / o.n : null);
  const rateCell = (o) => (o.n ? `${pct(o.w / o.n)} <span class="faint">(${o.n})</span>` : `<span class="faint">–</span>`);

  // benchmarks (dumbbell)
  // compare with opponents who played the same civ as you (civ design changes timings a lot, e.g. Mongols)
  const bench = BENCH.map((t) => {
    const ref = benchmark(all, (o) => o.P?.T.get(t));
    const mine = D.filter((g) => g.P.T.has(t));
    return { t, you: median(mine.map((g) => g.P.T.get(t))), them: median(mine.map((g) => ref(g.civ)).filter((v) => v != null)), n: mine.length, share: mine.length / D.length };
  })
    .filter((b) => b.you != null && b.them != null && b.n >= 3);
  const bMax = d3.max(bench, (b) => Math.max(b.you, b.them)) || 1;
  const dumb = bench.length ? bench.map((b) => {
    const x1 = (b.you / bMax) * 100, x2 = (b.them / bMax) * 100;
    return `<div class="dumb"><span class="named">${ico("tech", b.t, 20)}<span>${esc(b.t)}</span></span><div class="lane"><div class="axis"></div><div class="seg" style="left:${Math.min(x1, x2)}%;width:${Math.abs(x1 - x2)}%"></div>
      <div class="dot" style="left:${x2}%;background:var(--enemy)" data-tip="Same-civ opponents' median ${mmss(b.them)}"></div><div class="dot" style="left:${x1}%;background:var(--you)" data-tip="Your median ${mmss(b.you)}, researched in ${pct(b.share)} of games (${b.n})"></div></div>
      <span class="num" style="text-align:right;color:${b.you <= b.them ? "var(--win)" : "var(--loss)"}">${signed(b.you - b.them, mmss)}</span></div>`;
  }).join("") + legendYouEnemy("You (median)", "Same-civ opponents (median)") : empty();

  // tech vs tech
  const opts = rows.sort((a, b) => b.n - a.n).map((r) => [r.name, `${r.name} (${r.n})`]);
  const allEnemy = [...enemyTimes.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, a]) => [t, `${t} (${a.length})`]);
  const A = opts.some((o) => o[0] === local.a) ? local.a : (opts.find((o) => o[0] === "Ranged Armor I") || opts[0])?.[0];
  const B = allEnemy.some((o) => o[0] === local.b) ? local.b : A;
  const VS = P.filter((p) => p.g.P.T.has(A) && p.o.P.T.has(B)).map((p) => ({ win: p.win, x: p.g.P.T.get(A), y: p.o.P.T.get(B), p }));
  const vsB = bucketize(VS, (i) => i.x - i.y, [-90, -30, 30, 90], ["90s+ earlier", "30–90s earlier", "within 30s", "30–90s later", "90s+ later"]);
  const meOnly = P.filter((p) => p.g.P.T.has(A) && !p.o.P.T.has(B) && p.g.dur > p.g.P.T.get(A) + 120);
  const themOnly = P.filter((p) => !p.g.P.T.has(A) && p.o.P.T.has(B) && p.g.dur > p.o.P.T.get(B) + 120);
  const myT = (techs.get(A)?.times || []).slice().sort(d3.ascending);
  const q1 = d3.quantile(myT, 1 / 3), q2 = d3.quantile(myT, 2 / 3);
  const tercile = myT.length >= 9 ? bucketize(D.filter((g) => g.P.T.has(A)).map((g) => ({ win: g.win, v: g.P.T.get(A) })), (i) => i.v, [q1, q2],
    [`Early (<${mmss(q1)})`, `Middle`, `Late (>${mmss(q2)})`]) : [];
  const pts = VS.map((i) => ({ x: i.x, y: i.y, win: i.win, tip: `${i.win ? "Win" : "Loss"} · ${i.p.g.map} · ${i.p.g.d}\nYour ${A} ${mmss(i.x)}\nTheir ${B} ${mmss(i.y)}` }));

  return `
  <div class="page-head"><h1>Technologies</h1><p>When you research each technology, how that compares with the enemy, and whether getting it first matters. "Before / after enemy" compares you with each enemy who also got it.</p></div>
  <div class="grid">
    ${card("Your timings vs opponents on the same civ", "Median research time in the games where you researched it. Blue = you, orange = opponents who played the same civ; the number is the gap (− = you're earlier). Hover a blue dot to see how often you research it.", dumb, "c12")}
    ${card("Tech vs tech", "Pick your tech and the enemy's tech (they can differ, e.g. your Ranged Armor I vs their Ranged Damage I).",
      `<div class="ctl"><label>Your tech</label>${select(opts, A, (v) => set("a", v))}<label>vs their tech</label>${select(allEnemy, B, (v) => set("b", v))}
        <button class="btn small" id="same-tech">Same tech</button></div>
        <div class="grid">
          <div class="c6">${scatterVs(pts, { xLabel: `Your ${A}`, yLabel: `Their ${B}`, height: 340 })}${legendWL()}</div>
          <div class="c6">${bucketBars(vsB, { minN, height: 220 })}
            <div class="vs-row"><b>You got ${esc(A)}, they never got ${esc(B)}</b><span>${meOnly.length} pairs</span><span>${pct(rate(wl(meOnly)))} win</span></div>
            <div class="vs-row"><b>They got ${esc(B)}, you never got ${esc(A)}</b><span>${themOnly.length} pairs</span><span>${pct(rate(wl(themOnly)))} win</span></div>
            ${tercile.length ? `<h3 style="font-size:13px;margin:14px 0 4px">Win % by your ${esc(A)} time</h3>${bucketBars(tercile, { minN, height: 200 })}` : ""}
          </div>
        </div>`)}
    ${card("Every technology", `Researched in at least ${Math.max(3, Math.floor(minN / 2))} games. "Win % without" only counts games that lasted 2 min past your usual timing.`,
      table([colName("Technology", "name", "tech"), colN("Games"), { k: "share", label: "Of your games", r: true, fmt: (r) => pct(r.share) }, colWin(minN, "Win % with"),
        { k: "wo", label: "Win % without", r: true, sort: (r) => rate(r.wo), fmt: (r) => rateCell(r.wo) },
        { k: "t", label: "Your median", r: true, fmt: (r) => mmss(r.t) }, { k: "et", label: "Enemy median", r: true, fmt: (r) => mmss(r.et) },
        { k: "bef", label: "Win % before enemy", r: true, sort: (r) => rate(r.bef), fmt: (r) => rateCell(r.bef) },
        { k: "aft", label: "Win % after enemy", r: true, sort: (r) => rate(r.aft), fmt: (r) => rateCell(r.aft) }], rows, { minN, limit: 300 }))}
  </div>`;
}

export function after({ set, local }) {
  const b = document.getElementById("same-tech");
  if (b) b.onclick = () => { local.b = undefined; set("b", undefined); };
}
