// Upgrade value: what each economy upgrade earned you, when it paid itself back, and what researching it
// late cost you compared with your opponents.
/* global d3, Plot */
import { card, kpi, table, colName, mmss, fmtN, pct, empty, esc, plot, plotStyle, bucketBars, select, signed } from "../ui.js";
import { median, wl, bucketize, benchmark } from "../data.js";
import { ico } from "../icons.js";

export function render({ G, all, minN, local, set }) {
  const D = G.filter((g) => g.eco && g.eco.length);
  const head = `<div class="page-head"><h1>Upgrade value</h1><p>Every economy upgrade multiplies a gather rate. From your gather rates every 20 seconds we estimate how many extra resources each upgrade brought in after it finished, compare that with its cost, and find when it paid itself back. Estimates: gold includes trade and relic income, and Wheelbarrow and hunt/farm-only upgrades are rougher (marked ≈).</p></div>`;
  if (!D.length) return head + empty("No games with build orders in these filters.");

  // per-upgrade rows, plus the opponents' median timing for the same upgrade
  const by = new Map();
  for (const g of D) for (const e of g.eco) {
    if (!e.name) continue;
    let r = by.get(e.name);
    if (!r) by.set(e.name, (r = { name: e.name, items: [], rough: e.rough }));
    r.items.push({ ...e, g });
  }
  // benchmark: opponents who played the same civ as you did in that game (falls back to all opponents)
  const rows = [...by.values()].filter((r) => r.items.length >= Math.max(3, Math.floor(minN / 2))).map((r) => {
    const it = r.items;
    const ref = benchmark(all, (o) => o.P?.T.get(r.name));
    const benches = it.map((e) => ref(e.g.civ));
    const ot = median(benches.filter((v) => v != null));
    // resources lost (+) or gained (−) by finishing later/earlier than same-civ opponents usually do
    const delays = it.map((e, i) => (benches[i] != null ? (e.perMin * (e.t - benches[i])) / 60 : 0));
    return {
      name: r.name, rough: r.rough, n: it.length, share: it.length / D.length,
      t: median(it.map((e) => e.t)), ot,
      gain: median(it.map((e) => e.gain)), net: median(it.map((e) => e.net)), cost: it[0].cost,
      paid: it.filter((e) => e.payback != null).length / it.length,
      payback: median(it.filter((e) => e.payback != null).map((e) => e.payback)),
      perMin: median(it.map((e) => e.perMin)),
      delay: d3.mean(delays), late: median(it.map((e) => e.t)) > (ot ?? Infinity),
      delayLate: d3.mean(delays.filter((x) => x > 0)) || 0, lateShare: delays.filter((x) => x > 0).length / delays.length,
      lateNever: median(it.filter((e) => e.payback == null).map((e) => e.t)),
      items: it,
    };
  }).sort((a, b) => b.n - a.n);

  // totals per game
  const perGame = D.map((g) => ({ g, net: d3.sum(g.eco, (e) => e.net), gain: d3.sum(g.eco, (e) => e.gain), cost: d3.sum(g.eco, (e) => e.cost), n: g.eco.length,
    opp: d3.mean(g.oppsD.filter((o) => o.eg != null), (o) => o.eg) }));
  const totalDelay = d3.sum(rows, (r) => r.delay * r.share);
  const allE = D.flatMap((g) => g.eco);
  const paidShare = allE.filter((e) => e.payback != null).length / allE.length;


  // focus upgrade
  const opts = rows.map((r) => [r.name, `${r.name} (${r.n})`]);
  const pick = rows.some((r) => r.name === local.up) ? local.up : rows[0]?.name;
  const R = rows.find((r) => r.name === pick);
  // your research times vs your opponents' for the chosen upgrade: earlier is better (it starts paying sooner)
  const focus = R ? plot((width) => {
    const civs = new Set(R.items.map((e) => e.g.civ));
    const opp = all.flatMap((g) => g.oppsD.filter((o) => civs.has(o.civ)).map((o) => o.P?.T.get(R.name)).filter((v) => v != null));
    const pts = [...R.items.map((e) => ({ who: "You", t: e.t, e })), ...opp.map((t) => ({ who: "Opponents", t }))];
    const times = pts.map((p) => p.t).sort(d3.ascending);
    const lo = d3.quantile(times, 0.02), hi = d3.quantile(times, 0.97);
    const meds = [{ who: "You", t: R.t }, { who: "Opponents", t: R.ot }].filter((m) => m.t != null);
    return Plot.plot({
      width, height: 170, style: plotStyle, marginLeft: 80, x: { label: "Research finished →", tickFormat: mmss, grid: true, domain: [lo - 20, hi + 20] }, y: { domain: ["You", "Opponents"], label: null },
      color: { domain: ["You", "Opponents"], range: ["#338ced", "#e76624"] },
      marks: [
        Plot.dot(pts, { x: "t", y: "who", fill: "who", r: 2.5, fillOpacity: pts.length > 400 ? 0.15 : 0.45, clip: true }),
        Plot.tickX(meds, { x: "t", y: "who", stroke: "#ece6d8", strokeWidth: 3 }),
        Plot.text(meds, { x: "t", y: "who", text: (m) => mmss(m.t), dy: -18, fill: "#ece6d8", fontWeight: 600 }),
        Plot.tip(pts.filter((p) => p.e), Plot.pointer({ x: "t", y: "who", title: (p) => `${p.e.g.d} · ${p.e.g.map} · ${p.e.g.win ? "win" : "loss"}
Finished ${mmss(p.t)} · earned +${fmtN(p.e.gain)} for ${fmtN(p.e.cost)}${p.e.payback != null ? ` · paid back in ${mmss(p.e.payback)}` : " · never paid back"}` })),
      ],
    });
  }, 170) : empty();

  const best = [...rows].filter((r) => r.n >= Math.max(minN, 20) && !r.rough).sort((a, b) => b.net - a.net)[0];
  const worstDelay = [...rows].filter((r) => r.late && r.delay > 20).sort((a, b) => b.delay * b.share - a.delay * a.share)[0];
  const nm = (r) => `<span class="named">${ico("tech", r.name, 24)}<span>${esc(r.name)}${r.rough ? ' <span class="faint" data-tip="Rougher estimate: this upgrade only boosts part of a resource, or works through carry capacity">≈</span>' : ""}</span></span>`;
  return `${head}
  <div class="grid">
    ${kpi("Eco upgrades earn you", `+${fmtN(median(perGame.map((x) => x.net)))}`, "net resources per game (median)")}
    ${kpi("Paid themselves back", pct(paidShare), "of the eco upgrades you research")}
    ${kpi("Timing vs same civ", totalDelay > 0 ? `−${fmtN(totalDelay)}` : `+${fmtN(-totalDelay)}`, `resources per game from researching ${totalDelay > 0 ? "later" : "earlier"} than same-civ opponents`)}
    ${kpi("Best value", best ? esc(best.name) : "–", best ? `+${fmtN(best.net)} net in a typical game` : "")}
    ${worstDelay && worstDelay.delay > 20 ? `<div class="plan-card c12"><div class="pc-title">Quickest eco win</div><p style="margin:4px 0 0">${ico("tech", worstDelay.name, 40)} Your median <b>${esc(worstDelay.name)}</b> is ${mmss(worstDelay.t)}; opponents on the same civ get it at ${mmss(worstDelay.ot)}. You were later in ${pct(worstDelay.lateShare)} of games, and each of those cost about <b>${fmtN(worstDelay.delayLate)}</b> resources (≈${fmtN(worstDelay.perMin)} per minute of delay).</p></div>` : ""}
    ${card("Every eco upgrade", `Medians across your games. "Timing vs same civ" = resources per game lost (−) or gained (+) by finishing later or earlier than opponents who played the same civ.`,
      table([{ k: "name", label: "Upgrade", fmt: nm }, { k: "n", label: "Games", r: true }, { k: "t", label: "You finish", r: true, fmt: (r) => mmss(r.t) }, { k: "ot", label: "Same-civ opponents", r: true, fmt: (r) => mmss(r.ot) },
        { k: "cost", label: "Cost", r: true, fmt: (r) => fmtN(r.cost) }, { k: "gain", label: "Earned", r: true, fmt: (r) => "+" + fmtN(r.gain) },
        { k: "net", label: "Net", r: true, fmt: (r) => `<span style="color:${r.net >= 0 ? "var(--good-text)" : "var(--loss)"}">${r.net > 0 ? "+" : ""}${fmtN(r.net)}</span>` },
        { k: "payback", label: "Pays back in", r: true, fmt: (r) => mmss(r.payback) }, { k: "paid", label: "Paid back", r: true, fmt: (r) => pct(r.paid) },
        { k: "perMin", label: "Per min", r: true, fmt: (r) => "+" + fmtN(r.perMin), tip: "Extra resources per minute in the 3 minutes after it finished" },
        { k: "delay", label: "Timing vs same civ", r: true, fmt: (r) => (Math.abs(r.delay) < 5 ? '<span class="faint">even</span>' : `<span style="color:${r.delay > 0 ? "var(--loss)" : "var(--good-text)"}">${r.delay > 0 ? "−" : "+"}${fmtN(Math.abs(r.delay))}</span>`) }], rows, { sort: "n" }))}
    ${card("One upgrade in detail", "When you finish it compared with opponents playing the civs you played. Every minute earlier adds roughly the 'Per min' value from the table.",
      R ? `<div class="ctl">${select(opts, pick, (v) => set("up", v))}<span class="muted">${R.lateNever != null ? `It never paid back in ${pct(1 - R.paid)} of games, usually when finished around ${mmss(R.lateNever)} (the game ended first).` : "It paid back in every game."}</span></div>${focus}` : empty(), "c7")}
    ${card("How to read this", "", `<p class="muted" style="margin:0;font-size:13px;line-height:1.6">An upgrade that multiplies wood gathering by 1.15 means you'd have gathered 1/1.15 of the wood without it, so it earned 13% of everything gathered after it finished. When several upgrades boost the same resource they share the combined boost. Earned totals grow with game length and how much you gather, so compare <b>timings</b> rather than totals between games. Gold includes trade and relic income, so gold upgrades read a little high.</p>`, "c5")}
  </div>`;
}
