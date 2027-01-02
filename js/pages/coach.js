// Coach's notes: what to change first, found automatically from your games.
//
// Three kinds of pattern, kept apart on purpose:
// - decisions: things you control before the game is decided (timings, villagers at 5:00, upgrades,
//   landmark and unit choices). Only these go into the action plan.
// - context: matchups, maps, modes, teammates. Useful to know, not a habit to fix.
// - symptoms: what losing looks like (smaller army, lost first fight). They happen because you're behind.
// Win rates are shrunk toward your average (worth K games), and a pattern needs at least MIN_N games and a
// clear z-score before it is shown, so small lucky samples don't make the list.
/* global d3, Plot */
import { card, pct, mmss, esc, fmtN, empty, plot, plotStyle } from "../ui.js";
import { group, rowsOf, pairs, wl, zScore, civName, tlAt, AGES, benchmark } from "../data.js";
import { ico } from "../icons.js";

const K = 20;        // shrinkage: a pattern's win % is pulled toward your average as if it had K more average games
const MIN_N = 15;    // games needed before a pattern is shown
const Z_SHOW = 2.5;  // strength of evidence needed for strengths/weaknesses (many patterns are tested)
const Z_PLAN = 2.0;  // decisions are fewer, so the action plan can be slightly less strict

const KIND_ICON = { "Enemy civ": "civ", "Your civ": "civ", "Your landmark": "lm", "Enemy landmark": "lm", "Your unit": "unit", "Enemy unit": "unit" };

function candidates(G) {
  const N = G.length, W = G.filter((g) => g.win).length, B = W / N;
  const out = [];
  const add = (type, kind, page, rows, label, unit = "games") => {
    for (const r of rows) {
      if (r.n < MIN_N) continue;
      const gamesSet = r.items ? new Set(r.items.map((x) => x.g || x)) : null;
      const games = gamesSet ? gamesSet.size : r.n;
      const gw = gamesSet ? [...gamesSet].filter((g) => g.win).length : r.w;
      const ps = (r.w + K * B) / (r.n + K);
      const restN = N - games, restW = W - gw;
      const rest = restN > 0 ? (restW + K * B) / (restN + K) : B;
      out.push({ type, kind, page, label: label(r), name: r.name, w: r.w, n: r.n, p: r.w / r.n, ps, rest, z: zScore(r.w, r.n, B), unit, games });
    }
  };
  const one = (name, gs) => [{ name, ...wl(gs), items: gs }];
  const P = pairs(G);

  // ---- decisions
  for (const [a, late, early] of [[0, 45, 30], [1, 90, 60]]) {
    const D = G.filter((g) => g.at[a] != null && g.enemyMed[a] != null);
    add("decision", "Timing", "ages", one("late" + a, D.filter((g) => g.at[a] > g.enemyMed[a] + late)), () => `Reaching ${AGES[a]} ${late}s+ after your typical opponent`);
    add("decision", "Timing", "ages", one("early" + a, D.filter((g) => g.at[a] < g.enemyMed[a] - early)), () => `Reaching ${AGES[a]} ${early}s+ before your typical opponent`);
  }
  const v5 = G.filter((g) => g.P?.v && g.oppsD.some((o) => o.P?.v));
  add("decision", "Economy", "eco", one("v5", v5.filter((g) => g.P.v[0] < d3.median(g.oppsD.filter((o) => o.P?.v), (o) => o.P.v[0]) - 2)), () => "2+ villagers behind your opponents at 5:00");
  add("decision", "Economy", "eco", one("tcidle", G.filter((g) => g.tcidle != null && g.tcidle > 60)), () => "Town center idle for over a minute before Feudal");
  const long = G.filter((g) => g.P && g.dur >= 720);
  add("decision", "Upgrades", "ecoup", one("wheel", long.filter((g) => !(g.P.T.get("Wheelbarrow") <= 540))), () => "No Wheelbarrow by 9:00");
  add("decision", "Upgrades", "ecoup", one("axe", long.filter((g) => !(g.P.T.get("Double Broadaxe") <= 480))), () => "No Double Broadaxe by 8:00");
  const withF = G.filter((g) => g.fights && g.fights.some((f) => f.ua + f.ta >= 10));
  const firstBig = (g) => g.fights.find((f) => f.ua + f.ta >= 10);
  add("decision", "Fights", "fights", one("noup", withF.filter((g) => firstBig(g).ub < 0.5 && firstBig(g).tb >= 1)), () => "First big fight without a blacksmith upgrade (they had one)");
  add("decision", "2 TC", "twotc", one("my2tc", G.filter((g) => g.myTcs && g.dur > 720 && g.myTcs.length && g.myTcs[0] <= 720)), () => "Building your own 2nd TC before 12:00");
  add("decision", "Your civ", "overview", rowsOf(group(G, (g) => g.civ)), (r) => `Playing ${civName(r.name)}`);
  for (const a of [0, 1]) add("decision", "Your landmark", "landmarks", rowsOf(group(G, (g) => g.lm[a])), (r) => `Going ${r.name} in ${AGES[a]}`);
  add("decision", "Your unit", "units", rowsOf(group(G.filter((g) => g.P), (g) => g.P.main)), (r) => `${r.name} as your main unit (most resources spent)`);

  // ---- context
  add("context", "Enemy civ", "matchups", rowsOf(group(G, (g) => [...new Set(g.opps.map((o) => o.civ))])), (r) => `Against ${civName(r.name)}`);
  add("context", "Map", "matchups", rowsOf(group(G, (g) => g.map)), (r) => `On ${r.name}`);
  add("context", "Mode", "overview", rowsOf(group(G, (g) => g.mode)), (r) => `In ${r.name}`);
  for (const a of [0, 1]) add("context", "Enemy landmark", "landmarks", rowsOf(group(P, (p) => p.o.lm[a])), (r) => `When an enemy goes ${r.name} (${AGES[a]})`, "pairs");
  add("context", "Enemy unit", "units", rowsOf(group(P.filter((p) => p.o.P), (p) => p.o.P.main)), (r) => `When an enemy's main unit is ${r.name}`, "pairs");
  add("context", "Teammate", "matchups", rowsOf(group(G, (g) => g.allies.map((a) => a.name).filter(Boolean))), (r) => `Teaming with ${r.name}`);
  add("context", "2 TC", "twotc", one("vs2tc", G.filter((g) => g.oppsD.some((o) => o.tcs && o.tcs.length && o.tcs[0] <= 720))), () => "Against an enemy 2nd TC before 12:00");

  // ---- symptoms (consequences of being behind)
  add("symptom", "Army", "eco", one("army10", G.filter((g) => { const a = tlAt(g, "at", 10), e = tlAt(g, "ae", 10); return a != null && e != null && a < e * 0.8; })), () => "Your side's army 20%+ smaller at 10:00");
  add("symptom", "Economy", "eco", one("vil10", G.filter((g) => g.P?.v && g.dur >= 600 && g.P.v[1] < (d3.mean(g.oppsD.filter((o) => o.P?.v), (o) => o.P.v[1]) ?? 99) - 3)), () => "3+ villagers behind at 10:00");
  add("symptom", "Fights", "fights", one("lostfirst", withF.filter((g) => firstBig(g).res === "l")), () => "Losing the first big fight");
  add("symptom", "Fights", "fights", one("small", G.filter((g) => g.fights && g.fights.filter((f) => f.ua && f.ta && f.ar != null && f.ar < 0.8 && f.ua + f.ta >= 6).length >= 3)), () => "Taking 3+ fights with an army 20% smaller");
  return { list: out, B, N };
}

// A next step, only when the data offers a target that is actually better than what you do now.
function advice(c, G) {
  const med = (gs, f) => d3.median(gs.map(f).filter((v) => v != null));
  const name = String(c.name);
  if (name.startsWith("late")) {
    const a = +name.slice(4);
    const times = G.filter((g) => g.at[a] != null).map((g) => g.at[a]).sort(d3.ascending);
    const now = d3.median(times), best = d3.quantile(times, 0.25);
    return best != null && now - best >= 20 ? `Your ${AGES[a]} is usually ${mmss(now)}; in your fastest quarter of games it's ${mmss(best)} or earlier. Aim for that.` : "";
  }
  if (name === "v5") return "Keep the town center producing from the first second; villagers at 5:00 come almost entirely from TC uptime.";
  if (name === "tcidle") return "Queue villagers continuously before Feudal; a few idle seconds each cycle add up.";
  if (name === "wheel") return "Get Wheelbarrow with your first spare 150 gold, usually right after reaching Feudal. Upgrade value shows what each late minute costs.";
  if (name === "axe") return "Double Broadaxe pays itself back in about two minutes; research it as soon as you reach Feudal.";
  if (name === "noup") {
    const t = med(G, (g) => g.P?.T.get("Ranged Armor I") ?? g.P?.T.get("Melee Armor I") ?? null);
    return t ? `Your first armor upgrade usually lands at ${mmss(t)}. Start it with your first military building, or wait for it before the first big fight.` : "";
  }
  if (c.kind === "Your landmark") {
    const age = AGES.findIndex((a) => c.label.endsWith(a));
    const civ = G.find((g) => g.lm[age] === c.name)?.civ;
    const alt = rowsOf(group(G.filter((g) => g.civ === civ && g.lm[age] && g.lm[age] !== c.name), (g) => g.lm[age])).filter((r) => r.n >= 20).sort((a, b) => b.w / b.n - a.w / a.n)[0];
    if (alt && alt.w / alt.n > c.p + 0.05) return `With ${civName(civ)} you win ${pct(alt.w / alt.n)} with ${esc(alt.name)} instead (${alt.n} games). The Game plan shows the best pick per matchup.`;
  }
  if (c.kind === "Your unit") {
    const civ = d3.rollups(G.filter((g) => g.P?.main === c.name), (v) => v.length, (g) => g.civ).sort((x, y) => y[1] - x[1])[0]?.[0];
    const alt = rowsOf(group(G.filter((g) => g.civ === civ && g.P?.main && g.P.main !== c.name), (g) => g.P.main)).filter((r) => r.n >= 20).sort((x, y) => y.w / y.n - x.w / x.n)[0];
    if (alt && alt.w / alt.n > c.p + 0.05) return `With ${civName(civ)}, ${esc(alt.name)} as your main unit wins ${pct(alt.w / alt.n)} (${alt.n} games).`;
  }
  if (name === "my2tc") return "Your own 2nd TC games go worse than your others; Against 2 TC shows when it works for you.";
  return "";
}

export function render({ G, all }) {
  if (G.length < 30) return `<div class="page-head"><h1>Coach's notes</h1></div>${empty("Coach's notes need at least 30 games in the current filters.")}`;
  const { list, B, N } = candidates(G);
  const sig = (c, z) => Math.abs(c.z) >= z;
  const plan = list.filter((c) => c.type === "decision" && c.ps < c.rest && sig(c, Z_PLAN))
    .map((c) => ({ ...c, share: c.games / N, cost: (c.games / N) * (c.rest - c.ps) }))
    .sort((a, b) => b.cost - a.cost)
    .filter((c, i, arr) => arr.findIndex((x) => x.kind === c.kind) === i)
    .slice(0, 4);
  const shown = list.filter((c) => c.type !== "symptom" && sig(c, Z_SHOW));
  const strong = shown.filter((c) => c.ps > B).sort((a, b) => b.ps - a.ps).slice(0, 8);
  const weak = shown.filter((c) => c.ps < B).sort((a, b) => a.ps - b.ps).slice(0, 8);
  const symptoms = list.filter((c) => c.type === "symptom").sort((a, b) => a.p - b.p);

  const iconOf = (c) => (KIND_ICON[c.kind] ? ico(KIND_ICON[c.kind], c.name, KIND_ICON[c.kind] === "civ" ? 22 : 30) : "");
  const planHtml = plan.length ? plan.map((c, i) => {
    const a = advice(c, G);
    return `<div class="focus"><div class="no">${i + 1}</div><div>${iconOf(c) ? `<span style="float:right;margin-left:10px">${iconOf(c)}</span>` : ""}<b>${esc(c.label)}</b> <span class="pill">${esc(c.kind)}</span>
      <p>In ${pct(c.share)} of your games (${fmtN(c.games)}). You win ${pct(c.p)} of them and ${pct(c.rest)} of the others.${a ? `<br><span style="color:var(--text-primary)">→ ${a}</span>` : ""}</p></div>
      <div class="gain">${(c.cost * 100).toFixed(1)}<small>fewer wins per 100<br>games, linked to it</small></div></div>`;
  }).join("") : empty("No habit stands out clearly yet. The Fights and Upgrade value pages have finer detail.");

  const item = (c, up) => `<div class="insight"><div class="ic ${up ? "up" : "down"}">${iconOf(c) || (up ? "▲" : "▼")}</div>
    <div><b>${esc(c.label)}</b> <span class="pill">${esc(c.kind)}</span>
      <p>${pct(c.p)} win over ${fmtN(c.n)} ${c.unit} (about ${pct(c.ps)} once luck is allowed for) against your ${pct(B)} average. <a href="#${c.page}">Details</a></p>
      ${up ? "" : (() => { const a = advice(c, G); return a ? `<p style="color:var(--text-primary)">→ ${a}</p>` : ""; })()}</div>
    <div class="big num" style="color:${up ? "var(--win)" : "var(--loss)"}">${pct(c.ps)}</div></div>`;

  const imp = [...weak, ...strong].map((c) => ({ label: c.label, d: c.ps - B, n: c.n, p: c.p, ps: c.ps, unit: c.unit })).sort((a, b) => b.d - a.d);
  const impChart = imp.length ? plot((width) => {
    const ml = Math.min(300, Math.round(width * 0.46));
    const fit = (t) => (t.length * 6.4 > ml - 12 ? t.slice(0, Math.max(8, Math.floor((ml - 12) / 6.4) - 1)) + "…" : t);
    return Plot.plot({
      width, height: Math.max(180, imp.length * 26 + 40), style: plotStyle, marginLeft: ml, marginRight: 60,
      x: { label: "Win % vs your average, after allowing for luck →", tickFormat: (d) => (d > 0 ? "+" : "") + Math.round(d * 100), grid: true },
      y: { domain: imp.map((d) => d.label), label: null, tickSize: 0, tickFormat: fit },
      marks: [
        Plot.barX(imp, { y: "label", x: "d", fill: (d) => (d.d > 0 ? "#338ced" : "#eb6263"), rx: 3, insetTop: 4, insetBottom: 4 }),
        Plot.ruleX([0], { stroke: "#666" }),
        Plot.tip(imp, Plot.pointerY({ y: "label", x: "d", title: (d) => `${d.label}\n${pct(d.p)} win over ${d.n} ${d.unit}\nabout ${pct(d.ps)} once luck is allowed for` })),
      ],
    });
  }, 180) : empty("Nothing differs clearly enough from your average yet.");

  const W = G.filter((g) => g.win), L = G.filter((g) => !g.win);
  const habit = (label, f, fmt, lowGood, minGap) => {
    const a = d3.median(W.map(f).filter((v) => v != null)), b = d3.median(L.map(f).filter((v) => v != null));
    if (a == null || b == null) return "";
    const edge = (lowGood ? b - a : a - b) >= minGap;
    return `<div class="vs-row"><b>${label}</b><span class="num">${fmt(a)}</span><span class="num">${fmt(b)}${edge ? "" : ' <span class="faint">(no real gap)</span>'}</span></div>`;
  };
  const habits = [
    habit("Feudal time", (g) => g.at[0], mmss, true, 10), habit("Castle time", (g) => g.at[1], mmss, true, 20),
    habit("Villagers at 5:00", (g) => g.P?.v?.[0], fmtN, false, 1), habit("Villagers at 10:00", (g) => (g.dur >= 600 ? g.P?.v?.[1] : null), fmtN, false, 1),
    habit("First army unit", (g) => g.P?.fm, mmss, true, 15), habit("TC idle before Feudal", (g) => g.tcidle, (v) => Math.round(v) + "s", true, 5),
    habit("Unspent resources, 5–12 min", (g) => g.float?.[0], fmtN, true, 100), habit("APM", (g) => g.apm, fmtN, false, 8),
  ].join("");

  const bench = (label, me, opp, fmt, lowGood) => {
    const ref = benchmark(all, opp);
    const rows = G.map((g) => ({ v: me(g), r: ref(g.civ) })).filter((x) => x.v != null && x.r != null);
    if (rows.length < 10) return "";
    const a = d3.median(rows, (x) => x.v), b = d3.median(rows, (x) => x.r);
    const even = Math.abs(a - b) < (fmt === mmss ? 5 : 1), ok = lowGood ? a <= b : a >= b;
    return `<div class="vs-row"><b>${label}</b><span class="num">${fmt(a)}</span><span class="num" style="color:${even ? "inherit" : ok ? "var(--good-text)" : "var(--loss)"}">${fmt(b)} ${even ? "= even" : ok ? "✓ you're ahead" : "✗ you're behind"}</span></div>`;
  };
  const benches = [
    bench("Feudal", (g) => g.at[0], (o) => o.at[0], mmss, true), bench("Castle", (g) => g.at[1], (o) => o.at[1], mmss, true),
    bench("Villagers at 5:00", (g) => g.P?.v?.[0], (o) => o.P?.v?.[0], fmtN, false),
    bench("Wheelbarrow", (g) => g.P?.T.get("Wheelbarrow"), (o) => o.P?.T.get("Wheelbarrow"), mmss, true),
    bench("Double Broadaxe", (g) => g.P?.T.get("Double Broadaxe"), (o) => o.P?.T.get("Double Broadaxe"), mmss, true),
    bench("First army unit", (g) => g.P?.fm, (o) => o.P?.fm, mmss, true),
  ].join("");

  const metrics = [
    ["Feudal time", (g) => g.at[0], mmss, true], ["Castle time", (g) => g.at[1], mmss, true],
    ["Villagers at 5:00", (g) => g.P?.v?.[0], fmtN, false], ["First army unit", (g) => g.P?.fm, mmss, true],
  ];
  const win = Math.max(10, Math.min(50, Math.floor(G.length / 8)));
  const progress = metrics.map(([label, f, fmt, low]) => {
    const vals = G.map((g) => ({ date: g.date, v: f(g) })).filter((x) => x.v != null);
    if (vals.length < win * 2) return card(label, "", empty("Not enough games."), "c6");
    const pts = [];
    for (let i = win - 1; i < vals.length; i++) pts.push({ date: vals[i].date, v: d3.median(vals.slice(i - win + 1, i + 1), (x) => x.v) });
    const recent = d3.median(vals.slice(-win), (x) => x.v), before = d3.median(vals.slice(-2 * win, -win), (x) => x.v);
    const better = low ? recent < before : recent > before;
    const same = Math.abs(recent - before) < (low ? 5 : 0.5);
    const badge = same ? `<span class="pill">steady</span>` : `<span class="pill" style="color:${better ? "var(--good-text)" : "var(--loss)"}">${better ? "▲ improving" : "▼ slipping"}</span>`;
    return card(label, `Last ${win}: <b style="color:var(--text-primary)">${fmt(recent)}</b> · before: ${fmt(before)} ${badge}`, plot((width) => Plot.plot({
      width, height: 150, style: plotStyle, marginLeft: 44,
      x: { label: null, ticks: 3 }, y: { label: null, tickFormat: (d) => fmt(d), ticks: 4, grid: true, zero: false },
      marks: [Plot.lineY(pts, { x: "date", y: "v", stroke: "#338ced", strokeWidth: 2 }),
        Plot.tip(pts, Plot.pointerX({ x: "date", y: "v", title: (d) => `${d.date.toISOString().slice(0, 10)}\n${fmt(d.v)} (median of ${win} games)` }))],
    }), 150), "c6");
  }).join("");

  const symHtml = symptoms.length ? symptoms.map((c) => `<div class="vs-row"><b>${esc(c.label)}</b><span class="num">${pct(c.games / N)} of games</span><span class="num">you win ${pct(c.p)}</span></div>`).join("") : empty("Not enough games.");

  return `
  <div class="page-head"><h1>Coach's notes</h1><p>Found automatically from ${fmtN(N)} games. The action plan only lists decisions you control (timings, villagers, upgrades, landmark and unit), never results like "your army was smaller". Win rates are adjusted for luck: a pattern needs ${MIN_N}+ games and a clear difference before it appears. These are links, not proof; use them to decide what to practise and which games to review.</p></div>
  <div class="grid">
    ${card("Your action plan", "Habits linked to the most lost games: how often each happens × how much worse those games go than your others.", planHtml, "c7")}
    <div class="c5 grid" style="grid-template-columns:1fr 1fr;align-content:start;gap:16px">${progress}</div>
    ${card("You vs opponents on the same civ", "Your median against the median of every opponent who played the civ you played.", `<div class="vs-row muted" style="font-size:12px"><span></span><span>You</span><span>Same-civ opponents</span></div>${benches || empty("Not enough games.")}`, "c6")}
    ${card("What your losses look like", "Symptoms of being behind, not causes. Fix the habits in the action plan and these shrink.", `<div class="vs-row muted" style="font-size:12px"><span></span><span>How often</span><span>Result</span></div>${symHtml}`, "c6")}
    ${card("Where you win and lose", `Every pattern that clearly differs from your ${pct(B)} average.`, impChart, "c12")}
    ${card("Your clearest weaknesses", "Decisions and matchups where you do clearly worse.", weak.length ? weak.map((c) => item(c, false)).join("") : empty("Nothing clearly below your average."), "c6")}
    ${card("Your clearest strengths", "Lean into these.", strong.length ? strong.map((c) => item(c, true)).join("") : empty("Nothing clearly above your average."), "c6")}
    ${card("Habits in wins vs losses", "Medians. 'No real gap' means that habit isn't what separates your results.", `<div class="vs-row muted" style="font-size:12px"><span></span><span>Wins (${W.length})</span><span>Losses (${L.length})</span></div>${habits}`, "c12")}
  </div>`;
}
