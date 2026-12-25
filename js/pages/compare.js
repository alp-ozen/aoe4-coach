// Compare players: you vs anyone else in the database, side by side, with the same filters on both.
/* global d3, Plot */
import { card, kpi, pct, mmss, esc, fmtN, empty, plot, plotStyle, select, winBar, signed, legendYouEnemy } from "../ui.js";
import { applyFilters, civName, median, wl, group, rowsOf, AGES } from "../data.js";
import { ico, img } from "../icons.js";

const TECHS = ["Wheelbarrow", "Double Broadaxe", "Horticulture", "Specialized Pick", "Forestry", "Survival Techniques",
  "Ranged Armor I", "Melee Armor I", "Ranged Damage I", "Melee Damage I", "Lumber Preservation", "Fertilization",
  "Acid Distillation", "Siege Engineering", "Military Academy", "Ranged Armor II", "Melee Armor II", "Ranged Damage II", "Melee Damage II"];

function stats(G) {
  const med = (f) => median(G.map(f).filter((v) => v != null && !isNaN(v)));
  const techs = {};
  for (const t of TECHS) techs[t] = med((g) => g.P?.T.get(t));
  return {
    n: G.length, rec: wl(G), dur: d3.mean(G, (g) => g.dur),
    feudal: med((g) => g.at[0]), castle: med((g) => g.at[1]), imp: med((g) => g.at[2]),
    fm: med((g) => g.P?.fm),
    v5: med((g) => g.P?.v?.[0]), v10: med((g) => (g.dur >= 600 ? g.P?.v?.[1] : null)), v15: med((g) => (g.dur >= 900 ? g.P?.v?.[2] : null)),
    apm: med((g) => g.apm), idle: med((g) => g.tcidle),
    apmin: med((g) => (g.P && g.dur ? g.P.army / (g.dur / 60) : null)),
    tc2: (() => { const e = G.filter((g) => g.myTcs && g.dur > 900); return e.length ? e.filter((g) => g.myTcs.length && g.myTcs[0] <= 900).length / e.length : null; })(),
    techs,
  };
}

const mainCiv = (G) => d3.rollups(G, (v) => v.length, (g) => g.civ).sort((a, b) => b[1] - a[1])[0]?.[0];

export function render(c) {
  const { G, F, local, set, minN } = c;
  const others = c.profiles().filter((p) => p.profile_id !== c.pid && p.games);
  const head = `<div class="page-head"><h1>Compare players</h1><p>You against anyone else in the database. The filters at the top apply to both players, so "Your civ = Chinese" compares Chinese games with Chinese games, and Mode = Ranked 1v1 keeps it fair against a 1v1 player.</p></div>`;
  if (!others.length) return head + empty(`Nobody else is downloaded yet. <a href="#players">Add a player</a> first.`);
  const oid = others.some((p) => p.profile_id === local.other) ? local.other : others[0].profile_id;
  const picker = `<div class="ctl"><label>Compare with</label>${select(others.map((p) => [p.profile_id, `${p.name} (${fmtN(p.games)} games)`]), oid, (v) => set("other", +v))}</div>`;
  const st = c.loadOther(oid);
  if (st.loading) return head + picker + empty("Loading their games…");
  if (st.error) return head + picker + empty(esc(st.error));

  // "Auto" 1v1/team means each player's own main kind of game; say so when the two differ
  const autoSize = (gs) => { const ng = gs.filter((g) => !g.event); const one = ng.filter((g) => g.type === "1v1").length / (ng.length || 1); return one >= 0.7 ? "1v1" : one <= 0.3 ? "team" : "all"; };
  const rawAuto = (c.rawSize || "auto") === "auto";
  const bSize = rawAuto ? autoSize(st.data.games) : F.size;
  const B = applyFilters(st.data.games, { ...F, size: bSize });
  const sizeNote = rawAuto && bSize !== F.size ? `<div class="note" style="margin:-6px 0 12px">You're comparing your ${F.size === "1v1" ? "1v1" : F.size === "team" ? "team" : "1v1 and team"} games with their ${bSize === "1v1" ? "1v1" : bSize === "team" ? "team" : "1v1 and team"} games. Pick the same game type in the filters for a fair comparison.</div>` : "";
  const A = G;
  const me = c.data.player.name, them = st.data.player.name;
  if (!B.length) return head + picker + empty(`${esc(them)} has no games with these filters.`);
  const a = stats(A), b = stats(B);
  const prof = c.profiles();
  const avatar = (pid) => prof.find((p) => p.profile_id === pid)?.avatar;

  // ---- face-off
  const side = (name, G2, s, pid, cls) => {
    const civ = mainCiv(G2), av = avatar(pid);
    return `<div class="fo-side ${cls}">${ico("civ", civ, 54, "fo-flag")}${av ? `<img class="cmp-av" src="${img(av)}" alt="">` : ""}
      <div><small>${cls ? "Comparing with" : "You"} · most played: ${esc(civName(civ))} (${G2.filter((g) => g.civ === civ).length} of ${G2.length})</small><b>${esc(name)}</b>
      <div class="muted" style="font-size:13px">${fmtN(s.n)} games · ${pct(s.rec.w / s.rec.n)} win</div></div></div>`;
  };
  const faceoff = `<div class="plan-card c12"><div class="faceoff">${side(me, A, a, c.pid, "")}<div class="fo-vs"><span>vs</span></div>${side(them, B, b, oid, "them")}</div>
    <div class="pc-title">Where the gap is biggest</div><div class="gaps">${gapList(a, b, them)}</div></div>`;

  // ---- benchmark table
  const asPct = (v) => pct(v);
  const rows = [
    ["Win rate", a.rec.w / a.rec.n, b.rec.w / b.rec.n, asPct, false],
    ["Feudal", a.feudal, b.feudal, mmss, true], ["Castle", a.castle, b.castle, mmss, true], ["Imperial", a.imp, b.imp, mmss, true],
    ["First army unit", a.fm, b.fm, mmss, true],
    ["Villagers at 5:00", a.v5, b.v5, fmtN, false], ["Villagers at 10:00", a.v10, b.v10, fmtN, false], ["Villagers at 15:00", a.v15, b.v15, fmtN, false],
    ["TC idle before Feudal", a.idle, b.idle, (v) => (v == null ? "–" : Math.round(v) + "s"), true],
    ["Army units made per minute", a.apmin, b.apmin, (v) => (v == null ? "–" : v.toFixed(1)), false],
    ["APM", a.apm, b.apm, fmtN, false],
    ["2nd TC before 15:00", a.tc2, b.tc2, asPct, null],
    ["Average game length", a.dur, b.dur, mmss, null],
  ];
  const bench = `<div class="cmp-row head"><span></span><span>${esc(me)}</span><span>${esc(them)}</span><span>Gap</span></div>` + rows.map(([label, x, y, fmt, lowGood]) => {
    let gap = "";
    if (x != null && y != null && lowGood !== null) {
      const d = x - y, better = lowGood ? d < 0 : d > 0, even = Math.abs(d) < (fmt === mmss ? 3 : fmt === asPct ? 0.005 : 0.5);
      gap = even ? `<span class="faint">even</span>` : `<span style="color:${better ? "var(--good-text)" : "var(--loss)"}">${better ? "you ahead" : "you behind"} ${fmt === mmss ? mmss(Math.abs(d)) : fmt === asPct ? Math.round(Math.abs(d) * 100) + " pts" : fmt(Math.abs(d))}</span>`;
    }
    return `<div class="cmp-row"><b>${label}</b><span class="num">${fmt(x)}</span><span class="num">${fmt(y)}</span><span>${gap}</span></div>`;
  }).join("");

  // ---- age-up distributions
  const dist = (age) => {
    const pts = [...A.filter((g) => g.at[age] != null).map((g) => ({ who: me, t: g.at[age], g })), ...B.filter((g) => g.at[age] != null).map((g) => ({ who: them, t: g.at[age], g }))];
    if (pts.length < 4) return empty("Not enough games.");
    const meds = [{ who: me, t: [a.feudal, a.castle, a.imp][age] }, { who: them, t: [b.feudal, b.castle, b.imp][age] }].filter((m) => m.t != null);
    const lo = d3.quantile(pts.map((p) => p.t).sort(d3.ascending), 0.02), hi = d3.quantile(pts.map((p) => p.t).sort(d3.ascending), 0.98);
    return plot((width) => Plot.plot({
      width, height: 150, style: plotStyle, marginLeft: 90,
      x: { domain: [lo - 15, hi + 15], tickFormat: mmss, label: null, grid: true },
      y: { domain: [me, them], label: null },
      color: { domain: [me, them], range: ["#338ced", "#e76624"] },
      marks: [
        Plot.dot(pts, { x: "t", y: "who", fill: "who", r: 2.5, fillOpacity: pts.length > 300 ? 0.18 : 0.5, clip: true }),
        Plot.tickX(meds, { x: "t", y: "who", stroke: "#ece6d8", strokeWidth: 3 }),
        Plot.text(meds, { x: "t", y: "who", text: (d) => mmss(d.t), dy: -20, fill: "#ece6d8", fontWeight: 600 }),
        Plot.tip(pts, Plot.pointer({ x: "t", y: "who", title: (d) => `${d.who} · ${mmss(d.t)}\n${civName(d.g.civ)} on ${d.g.map} · ${d.g.win ? "win" : "loss"}` })),
      ],
    }), 150);
  };

  // ---- villager curve
  const vc = [];
  for (const [who, s] of [[me, a], [them, b]]) [[5, s.v5], [10, s.v10], [15, s.v15]].forEach(([m, v]) => v != null && vc.push({ who, m, v }));
  const vChart = vc.length ? plot((width) => Plot.plot({
    width, height: 230, style: plotStyle, x: { label: "Minute", ticks: [5, 10, 15] }, y: { label: "Villagers", grid: true, zero: true },
    color: { domain: [me, them], range: ["#338ced", "#e76624"] },
    marks: [Plot.lineY(vc, { x: "m", y: "v", stroke: "who", strokeWidth: 2.5, marker: "circle-stroke" }),
      Plot.text(vc, { x: "m", y: "v", text: (d) => d.v, dy: -12, fill: "#ece6d8", fontSize: 11 }),
      Plot.tip(vc, Plot.pointer({ x: "m", y: "v", title: (d) => `${d.who}\n${d.v} villagers at ${d.m}:00` }))],
  }), 230) : empty();

  // ---- tech dumbbell
  const tb = TECHS.map((t) => ({ t, x: a.techs[t], y: b.techs[t] })).filter((r) => r.x != null && r.y != null);
  const tMax = d3.max(tb, (r) => Math.max(r.x, r.y)) || 1;
  const dumb = tb.length ? tb.map((r) => {
    const x1 = (r.x / tMax) * 100, x2 = (r.y / tMax) * 100;
    return `<div class="dumb"><span class="named">${ico("tech", r.t, 20)}<span>${esc(r.t)}</span></span><div class="lane"><div class="axis"></div><div class="seg" style="left:${Math.min(x1, x2)}%;width:${Math.abs(x1 - x2)}%"></div>
      <div class="dot" style="left:${x2}%;background:var(--enemy)" data-tip="${esc(them)}: ${mmss(r.y)}"></div><div class="dot" style="left:${x1}%;background:var(--you)" data-tip="${esc(me)}: ${mmss(r.x)}"></div></div>
      <span class="num" style="text-align:right;color:${r.x <= r.y ? "var(--good-text)" : "var(--loss)"}">${signed(r.x - r.y, mmss)}</span></div>`;
  }).join("") + legendYouEnemy(me, them) : empty("No shared upgrades in these games.");

  // ---- civs side by side
  const ca = group(A, (g) => g.civ), cb = group(B, (g) => g.civ);
  const civs = [...new Set([...ca.keys(), ...cb.keys()])].map((k) => ({ k, a: ca.get(k), b: cb.get(k) }))
    .sort((x, y) => ((y.a?.n || 0) + (y.b?.n || 0) * (A.length / B.length)) - ((x.a?.n || 0) + (x.b?.n || 0) * (A.length / B.length))).slice(0, 14);
  const civHtml = `<div class="cmp-row head four"><span>Civ</span><span>${esc(me)}</span><span>${esc(them)}</span></div>` + civs.map((r) => `<div class="cmp-row four">
      <span class="named">${ico("civ", r.k, 16)}<span>${esc(civName(r.k))}</span></span>
      <span>${r.a ? `${winBar(r.a.w, r.a.n, minN)}<span class="faint" style="font-size:11px">${r.a.n} games</span>` : '<span class="faint">–</span>'}</span>
      <span>${r.b ? `${winBar(r.b.w, r.b.n, minN)}<span class="faint" style="font-size:11px">${r.b.n} games</span>` : '<span class="faint">–</span>'}</span></div>`).join("");

  // ---- landmarks for a civ both played
  const shared = civs.filter((r) => r.a && r.b).map((r) => r.k);
  const lc = shared.includes(local.civ) ? local.civ : shared[0];
  let lmHtml = empty("You haven't played a civ in common with these filters.");
  if (lc) {
    const Ac = A.filter((g) => g.civ === lc), Bc = B.filter((g) => g.civ === lc);
    lmHtml = `<div class="ctl">${select(shared.map((k) => [k, civName(k)]), lc, (v) => set("civ", v))}<span class="muted">${Ac.length} of your games · ${Bc.length} of theirs</span></div>` +
      [0, 1].map((age) => {
        const ga = group(Ac.filter((g) => g.lm[age]), (g) => g.lm[age]), gb = group(Bc.filter((g) => g.lm[age]), (g) => g.lm[age]);
        const na = Ac.filter((g) => g.lm[age]).length, nb = Bc.filter((g) => g.lm[age]).length;
        const keys = [...new Set([...ga.keys(), ...gb.keys()])];
        if (!keys.length) return "";
        return `<h3 class="mini" style="margin-top:12px">${AGES[age]}</h3><div class="cmp-row head five"><span>Landmark</span><span>${esc(me)} picks</span><span>win %</span><span>${esc(them)} picks</span><span>win %</span></div>` +
          keys.map((k) => { const x = ga.get(k), y = gb.get(k); return `<div class="cmp-row five"><span class="named">${ico("lm", k, 26)}<span>${esc(k)}</span></span>
            <span class="num">${x ? pct(x.n / na) : "–"}</span><span class="num">${x ? `${pct(x.w / x.n)} <span class="faint">(${x.n})</span>` : "–"}</span>
            <span class="num">${y ? pct(y.n / nb) : "–"}</span><span class="num">${y ? `${pct(y.w / y.n)} <span class="faint">(${y.n})</span>` : "–"}</span></div>`; }).join("");
      }).join("") +
      `<h3 class="mini" style="margin-top:12px">Main units with ${esc(civName(lc))}</h3>` + unitsSide(Ac, Bc, me, them);
  }

  return `${head}${picker}${sizeNote}
  <div class="grid">
    ${faceoff}
    ${card("Side by side", "Medians across the filtered games.", bench, "c6")}
    <div class="c6 grid" style="grid-template-columns:1fr;align-content:start;gap:16px">
      ${AGES.map((n, i) => card(`${n} age-up`, "Every game as a dot; the bar is the median.", dist(i), "c12")).join("")}
    </div>
    ${card("Villagers", "Median villagers alive at 5, 10 and 15 minutes.", vChart + legendYouEnemy(me, them), "c5")}
    ${card("Upgrade timings", "Median research time. The number is your gap (− = you're earlier).", dumb, "c7")}
    ${card("Civilizations", "Games and win % with each civ.", civHtml, "c5")}
    ${card("Same civ: landmarks and units", "How each of you plays a civ you both picked.", lmHtml, "c7")}
  </div>`;
}

function unitsSide(Ac, Bc, me, them) {
  const ua = group(Ac.filter((g) => g.P?.main), (g) => g.P.main), ub = group(Bc.filter((g) => g.P?.main), (g) => g.P.main);
  const na = Ac.filter((g) => g.P?.main).length, nb = Bc.filter((g) => g.P?.main).length;
  const keys = [...new Set([...ua.keys(), ...ub.keys()])].sort((x, y) => ((ub.get(y)?.n || 0) / (nb || 1) + (ua.get(y)?.n || 0) / (na || 1)) - ((ub.get(x)?.n || 0) / (nb || 1) + (ua.get(x)?.n || 0) / (na || 1))).slice(0, 8);
  if (!keys.length) return empty("No unit data.");
  return `<div class="cmp-row head five"><span>Unit</span><span>${esc(me)} uses</span><span>win %</span><span>${esc(them)} uses</span><span>win %</span></div>` +
    keys.map((k) => { const x = ua.get(k), y = ub.get(k); return `<div class="cmp-row five"><span class="named">${ico("unit", k, 26)}<span>${esc(k)}</span></span>
      <span class="num">${x ? pct(x.n / na) : "–"}</span><span class="num">${x ? `${pct(x.w / x.n)} <span class="faint">(${x.n})</span>` : "–"}</span>
      <span class="num">${y ? pct(y.n / nb) : "–"}</span><span class="num">${y ? `${pct(y.w / y.n)} <span class="faint">(${y.n})</span>` : "–"}</span></div>`; }).join("");
}

// The biggest differences, in plain words
function gapList(a, b, them) {
  const items = [];
  const time = (label, x, y) => { if (x != null && y != null && Math.abs(x - y) >= 10) items.push({ w: Math.abs(x - y) / 30, good: x < y, text: `${label}: ${mmss(Math.abs(x - y))} ${x < y ? "earlier" : "later"} than ${them} (${mmss(x)} vs ${mmss(y)})` }); };
  const more = (label, x, y, unit) => { if (x != null && y != null && Math.abs(x - y) >= 1) items.push({ w: Math.abs(x - y) / 2, good: x > y, text: `${label}: ${Math.abs(Math.round(x - y))} ${unit} ${x > y ? "more" : "fewer"} than ${them} (${Math.round(x)} vs ${Math.round(y)})` }); };
  time("Feudal", a.feudal, b.feudal); time("Castle", a.castle, b.castle); time("First army unit", a.fm, b.fm);
  more("Villagers at 10:00", a.v10, b.v10, "villagers"); more("Villagers at 15:00", a.v15, b.v15, "villagers");
  if (a.idle != null && b.idle != null && Math.abs(a.idle - b.idle) >= 5) items.push({ w: Math.abs(a.idle - b.idle) / 15, good: a.idle < b.idle, text: `TC idle before Feudal: ${Math.round(a.idle)}s vs ${Math.round(b.idle)}s` });
  for (const t of ["Wheelbarrow", "Double Broadaxe", "Horticulture", "Ranged Armor I"]) time(t, a.techs[t], b.techs[t]);
  items.sort((x, y) => (x.good - y.good) || (y.w - x.w));
  if (!items.length) return `<p class="muted">You're level on the main benchmarks.</p>`;
  return items.slice(0, 6).map((i) => `<div class="gap ${i.good ? "good" : "bad"}"><span>${i.good ? "▲" : "▼"}</span>${esc(i.text)}</div>`).join("");
}
