// Page 6 — what happens when an opponent builds a second town center (and when you do).
/* global d3 */
import { card, kpi, table, colName, colN, colWin, mmss, seg, bucketBars, pct, empty, esc, winBar, fmtN } from "../ui.js";
import { wl, group, rowsOf, bucketize, civName, tlAt } from "../data.js";

const THR = [[480, "Before 8:00"], [600, "Before 10:00"], [720, "Before 12:00"], [900, "Before 15:00"], [99999, "Any time"]];

export function render({ G, minN, local, set }) {
  const teamGames = G.filter((g) => g.type === "team").length > G.length / 2;
  const yours = teamGames ? "Team army" : "Army";
  const T = +(local.thr ?? 720);
  // eligible: games long enough for a TC by T, with enemy build orders
  const E = G.filter((g) => g.oppsD.length && g.dur > Math.min(T, 900) && g.myTcs);
  if (!E.length) return `<div class="page-head"><h1>Against 2 TC</h1></div>${empty("No games with build-order detail yet.")}`;
  const firstTc = (pl) => (pl.tcs && pl.tcs.length ? pl.tcs[0] : null);
  const tcOpp = (g) => {
    let best = null;
    for (const o of g.oppsD) { const t = firstTc(o); if (t != null && t <= T && (!best || t < firstTc(best))) best = o; }
    return best;
  };
  const vs = E.filter((g) => tcOpp(g)), not = E.filter((g) => !tcOpp(g));
  const mine = E.filter((g) => firstTc({ tcs: g.myTcs }) != null && firstTc({ tcs: g.myTcs }) <= T);
  const r = (o) => (o.n ? o.w / o.n : null);
  const recVs = wl(vs), recNot = wl(not), recMine = wl(mine), recAll = wl(E);

  // when did their TC land
  const timing = bucketize(E.map((g) => ({ win: g.win, v: d3.min(g.oppsD, (o) => firstTc(o)) ?? 1e9 })), (i) => i.v,
    [360, 480, 600, 720, 900, 1e8], ["<6:00", "6–8", "8–10", "10–12", "12–15", "15:00+", "No extra TC"]);

  // wins vs losses inside vs-2TC games
  const W = vs.filter((g) => g.win), L = vs.filter((g) => !g.win);
  const armyAt = (g, m) => { const a = tlAt(g, "at", m), e = tlAt(g, "ae", m); return a != null && e ? a / e : null; };
  const metrics = [
    ["Your Feudal time", (g) => g.at[0], mmss],
    ["Your Castle time", (g) => g.at[1], mmss],
    ["Their 2nd TC time", (g) => firstTc(tcOpp(g)), mmss],
    ["Your first army unit", (g) => g.P?.fm, mmss],
    ["Your villagers at 10:00", (g) => g.P?.v?.[1], (v) => fmtN(v)],
    ["Their villagers at 10:00 (2 TC player)", (g) => tcOpp(g).P?.v?.[1], (v) => fmtN(v)],
    [`${yours} vs theirs at 8:00`, (g) => armyAt(g, 8), (v) => (v == null ? "–" : v.toFixed(2) + "×")],
    [`${yours} vs theirs at 12:00`, (g) => armyAt(g, 12), (v) => (v == null ? "–" : v.toFixed(2) + "×")],
  ].map(([label, f, fmt]) => {
    const mw = d3.median(W.map(f).filter((v) => v != null)), ml = d3.median(L.map(f).filter((v) => v != null));
    return `<div class="vs-row"><b>${label}</b><span class="num">${fmt(mw)}</span><span class="num">${fmt(ml)}</span></div>`;
  }).join("");

  // responses (yes/no splits)
  const split = (label, f) => {
    const yes = [], no = [];
    for (const g of vs) { const v = f(g); if (v === true) yes.push(g); else if (v === false) no.push(g); }
    return { label, yes: wl(yes), no: wl(no) };
  };
  const responses = [
    split("You also built a 2nd TC (by their TC + 3 min)", (g) => { const t = firstTc({ tcs: g.myTcs }); return t != null && t <= firstTc(tcOpp(g)) + 180; }),
    split(teamGames ? "Your team had more army 3 min after their TC" : "You had more army 3 min after their TC", (g) => { const m = Math.round(firstTc(tcOpp(g)) / 60) + 3; const a = tlAt(g, "at", m), e = tlAt(g, "ae", m); return a == null || e == null ? null : a > e; }),
    split("Your first army unit came before their TC finished", (g) => (g.P?.fm ? g.P.fm < firstTc(tcOpp(g)) : null)),
    split("You hit Feudal before the 2 TC player", (g) => { const o = tcOpp(g); return g.at[0] && o.at[0] ? g.at[0] < o.at[0] : null; }),
    split("You hit Castle before the 2 TC player", (g) => { const o = tcOpp(g); if (g.at[1] == null && o.at[1] == null) return null; return o.at[1] == null || (g.at[1] != null && g.at[1] < o.at[1]); }),
    split("You had more villagers at 10:00 than them", (g) => { const a = g.P?.v?.[1], b = tcOpp(g).P?.v?.[1]; return a == null || b == null ? null : a > b; }),
  ];
  const respHtml = `<div class="vs-row muted" style="font-size:12px"><span>Situation</span><span>Yes</span><span>No</span></div>` + responses.map((x) =>
    `<div class="vs-row"><b>${x.label}</b><span>${winBar(x.yes.w, x.yes.n, minN)}<span class="faint" style="font-size:11px">${x.yes.n} games</span></span><span>${winBar(x.no.w, x.no.n, minN)}<span class="faint" style="font-size:11px">${x.no.n} games</span></span></div>`).join("");

  const byCiv = rowsOf(group(vs, (g) => tcOpp(g).civ)).map((x) => ({ ...x, name: civName(x.name), t: d3.median(x.items, (g) => firstTc(tcOpp(g))) }));
  const byLm = rowsOf(group(vs, (g) => tcOpp(g).lm[0])).map((x) => ({ ...x, civ: civName(x.items[0] && tcOpp(x.items[0]).civ) }));
  const myUnits = rowsOf(group(vs.filter((g) => g.P), (g) => g.P.main));
  const myLm = rowsOf(group(vs, (g) => g.lm[0]));

  const myTiming = bucketize(mine.map((g) => ({ win: g.win, v: g.myTcs[0] })), (i) => i.v, [360, 480, 600, 720, 900], ["<6:00", "6–8", "8–10", "10–12", "12–15", "15:00+"]);
  const mineVs = wl(mine.filter((g) => tcOpp(g))), mineNot = wl(mine.filter((g) => !tcOpp(g)));

  return `
  <div class="page-head"><h1>Against 2 TC</h1><p>Games where an opponent built a second town center, how you did, and what you did differently in the games you won. The bottom section covers the games where you built one yourself.</p></div>
  <div class="ctl"><label>Their 2nd TC finished</label>${seg(THR, T, (v) => set("thr", v))}</div>
  <div class="grid">
    ${kpi("Games vs 2 TC", fmtN(recVs.n), `${pct(recVs.n / E.length)} of ${fmtN(E.length)} eligible games`)}
    ${kpi("Your win % vs 2 TC", pct(r(recVs)), `${recVs.w}–${recVs.n - recVs.w}`)}
    ${kpi("Win % otherwise", pct(r(recNot)), `when no enemy went 2 TC in that window`)}
    ${kpi("When you go 2 TC", pct(r(recMine)), `${fmtN(recMine.n)} games · overall ${pct(r(recAll))}`)}
    ${card("Win % by when their TC landed", "Earliest extra town center among your enemies.", bucketBars(timing, { minN, xLabel: "Enemy 2nd TC finished (min)" }), "c6")}
    ${card("What you did in wins vs losses", `Medians across the ${recVs.n} games against 2 TC. Army = military score, ${teamGames ? "your team ÷ theirs" : "yours ÷ theirs"}.`,
      `<div class="vs-row muted" style="font-size:12px"><span></span><span>Wins (${W.length})</span><span>Losses (${L.length})</span></div>${metrics}`, "c6")}
    ${card("Which answers worked", "Your win % against 2 TC when each was true or false.", respHtml)}
    ${card("Who goes 2 TC on you", "The civ of the enemy who built the extra TC.",
      table([colName("Enemy civ", "name", "civ"), colN(), colWin(minN), { k: "t", label: "Median TC time", r: true, fmt: (x) => mmss(x.t) }], byCiv, { minN }), "c4")}
    ${card("Their Feudal landmark", "The 2 TC player's Feudal choice.", table([colName("Landmark", "name", "lm"), { k: "civ", label: "Civ" }, colN(), colWin(minN)], byLm, { minN }), "c4")}
    ${card("Your answer", "Your main unit and Feudal landmark in those games.",
      table([colName("Your main unit", "name", "unit"), colN(), colWin(minN)], myUnits, { minN }) + `<div style="height:12px"></div>` + table([colName("Your Feudal landmark", "name", "lm"), colN(), colWin(minN)], myLm, { minN }), "c4")}
    ${card("When you go 2 TC", `Your own extra TC finished ${T >= 99999 ? "at any time" : THR.find((t) => +t[0] === T)[1].toLowerCase()}. Against an enemy who also went 2 TC: ${pct(r(mineVs))} (${mineVs.n}). Against one who didn't: ${pct(r(mineNot))} (${mineNot.n}).`,
      bucketBars(myTiming, { minN, xLabel: "Your 2nd TC finished (min)" }))}
  </div>`;
}
