// One game in full: both teams, age race, villagers/army/eco by minute, build orders, units, upgrades.
/* global d3, Plot */
import { card, mmss, esc, fmtN, empty, plot, plotStyle, select } from "../ui.js";
import { civName, modeOf } from "../data.js";
import { ico, img } from "../icons.js";

const cache = {};
const DASH = [null, "6,4", "2,3", "8,3,2,3"];

export function render(c) {
  const gid = +c.param;
  if (!gid) return empty(`No game chosen. <a href="#games">Open the Game log</a>.`);
  const key = c.pid + "/" + gid;
  const st = cache[key];
  if (!st) {
    cache[key] = { loading: true };
    c.api(`/api/game?pid=${c.pid}&gid=${gid}`).then((d) => (cache[key] = { d })).catch((e) => (cache[key] = { error: e.message })).finally(() => c.rerender());
    return empty("Loading the game…");
  }
  if (st.loading) return empty("Loading the game…");
  const back = `<a href="#games" class="btn small">← Game log</a>`;
  if (st.error) return `<div class="ctl">${back}</div>${empty(esc(st.error))}`;
  const d = st.d;
  const focus = d.players.find((p) => p.pid === d.focus) || d.players[0];
  const myTeam = focus.team;
  const players = [...d.players].sort((a, b) => (a.team === myTeam ? 0 : 1) - (b.team === myTeam ? 0 : 1) || (b.pid === d.focus) - (a.pid === d.focus));
  // colour by team, dash pattern by position inside the team
  const style = new Map();
  const pos = { mine: 0, them: 0 };
  for (const p of players) {
    const side = p.team === myTeam ? "mine" : "them";
    style.set(p.name, { color: side === "mine" ? "#338ced" : "#e76624", dash: DASH[pos[side]++ % DASH.length] });
  }
  const won = focus.result === "win";
  const when = d.started ? new Date(d.started * 1000) : null;
  const us = players.filter((p) => p.team === myTeam), them = players.filter((p) => p.team !== myTeam);

  const pRow = (p) => `<div class="gp ${p.pid === d.focus ? "me" : ""}">
      ${ico("civ", p.civ, 26)}
      <div class="gp-name"><b>${esc(p.name || "?")}</b><span class="muted">${esc(civName(p.civ))}${p.apm ? ` · ${p.apm} APM` : ""}${p.kills != null ? ` · ${p.kills} kills / ${p.lost} lost` : ""}</span>
        ${p.shared ? "" : `<span class="pill" data-tip="This player's build order wasn't recorded for this game.">no build order</span>`}</div>
      <div class="gp-ages">${p.ages.map((a, i) => (a ? `<span class="gp-age" data-tip="${esc(`${["Feudal", "Castle", "Imperial"][i]}: ${a[0]} at ${mmss(a[1])}`)}">${ico("lm", a[0], 30)}<small>${mmss(a[1])}</small></span>` : `<span class="gp-age empty"></span>`)).join("")}</div>
      <a class="faint gp-link" href="https://aoe4world.com/players/${p.pid}/games/${d.id}" target="_blank" rel="noopener" data-tip="Open this game on aoe4world through ${esc(p.name)}'s profile">aoe4world ↗</a>
    </div>`;

  // ---- age race
  const ageTimes = players.flatMap((p) => p.ages.filter(Boolean).map((a) => a[1]));
  const raceMax = Math.max(60, (d3.max(ageTimes) || 600) + 60);
  const race = `<div class="race">${players.map((p) => `<div class="race-row"><span class="race-name" style="color:${style.get(p.name).color}">${esc(p.name)}</span><div class="race-lane">
      ${[300, 600, 900, 1200, 1500, 1800, 2100, 2400].filter((t) => t < raceMax).map((t) => `<i class="race-tick" style="left:${(t / raceMax) * 100}%"><em>${t / 60}:00</em></i>`).join("")}
      ${p.ages.map((a, i) => (a && a[1] != null ? `<span class="race-lm" style="left:${(a[1] / raceMax) * 100}%" data-tip="${esc(`${p.name}: ${["Feudal", "Castle", "Imperial"][i]} at ${mmss(a[1])}<br>${a[0]}`)}">${ico("lm", a[0], 28)}</span>` : "")).join("")}
    </div></div>`).join("")}</div>`;

  // ---- minute charts
  const series = (key) => players.flatMap((p) => (p[key] || []).map((v, m) => ({ who: p.name, m, v })));
  const legend = `<div class="legend">${players.map((p) => { const s = style.get(p.name); return `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:12px"><svg width="26" height="8"><line x1="0" y1="4" x2="26" y2="4" stroke="${s.color}" stroke-width="2.5" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/></svg>${esc(p.name)}</span>`; }).join("")}</div>`;
  const lineChart = (key, label, fmt = fmtN) => {
    const data = series(key);
    if (!data.length) return empty("Not recorded for this game.");
    return plot((width) => Plot.plot({
      width, height: 240, style: plotStyle, x: { label: "Minute" }, y: { label, grid: true, tickFormat: "s" },
      marks: players.map((p) => Plot.lineY(data.filter((x) => x.who === p.name), { x: "m", y: "v", stroke: style.get(p.name).color, strokeWidth: p.pid === d.focus ? 2.6 : 1.8, strokeDasharray: style.get(p.name).dash || undefined }))
        .concat([Plot.tip(data, Plot.pointer({ x: "m", y: "v", title: (x) => `${x.who}\nminute ${x.m}: ${fmt(x.v)} ${label.toLowerCase()}` }))]),
    }), 240) + legend;
  };

  // ---- key moments (your team vs theirs)
  const moments = keyMoments(us, them, d);

  // ---- build orders side by side
  const names = players.map((p) => p.name);
  const left = names.includes(c.local.bl) ? c.local.bl : focus.name;
  const right = names.includes(c.local.br) ? c.local.br : (them[0] || players[1] || focus).name;
  const boCol = (name) => {
    const p = players.find((x) => x.name === name);
    if (!p.shared || !p.events.length) return empty("No build order recorded for this player.");
    return `<div class="bo">${p.events.map((e) => `<div class="bo-e ${e.k}"><span class="num">${mmss(e.t)}</span>${e.i ? `<img class="ico ico-${e.k === "age" ? "lm" : "unit"}" src="${img(e.i)}" alt="" style="width:26px;height:26px">` : `<span class="ico none" style="width:26px;height:26px">${{ unit: "⚔", tech: "✦", bld: "▣", age: "♜" }[e.k]}</span>`}
      <span>${esc(e.k === "age" ? `${e.n}: ${e.lm}` : e.n)}${e.k === "unit" ? ' <span class="faint">first</span>' : ""}</span></div>`).join("")}</div>`;
  };
  const boSel = (k, v) => select(names.map((n) => [n, n]), v, (x) => c.set(k, x));

  // ---- fights timeline: army per side, fight windows coloured by result, upgrade completions per side
  const fightsHtml = fightsCard(d, us, them, style);

  // ---- villager split and eco upgrade value for one player
  const shared = players.filter((p) => p.shared);
  const sp = shared.find((p) => p.name === c.local.sp) || shared.find((p) => p.pid === d.focus) || shared[0];
  const RES = [["Food", "#e76624"], ["Wood", "#00a888"], ["Gold", "#d28e05"], ["Stone", "#9887ef"]];
  const splitData = sp ? sp.split.flatMap((row, m) => row.map((v, i) => ({ m, v, r: RES[i][0] }))) : [];
  const splitChart = splitData.length ? plot((width) => Plot.plot({
    width, height: 240, style: plotStyle, x: { label: "Minute" }, y: { label: "Villagers (estimated)", grid: true },
    color: { domain: RES.map((r) => r[0]), range: RES.map((r) => r[1]), legend: true },
    marks: [Plot.areaY(splitData, { x: "m", y: "v", fill: "r", curve: "monotone-x", order: RES.map((r) => r[0]) }),
      Plot.tip(splitData, Plot.pointerX(Plot.stackY({ x: "m", y: "v", fill: "r", order: RES.map((r) => r[0]), title: (x) => `Minute ${x.m}: ~${x.v} on ${x.r.toLowerCase()}` })))],
  }), 240) : empty("No build order for this player.");
  const ecoRows = sp ? sp.eco : [];
  const ecoHtml = ecoRows.length ? `<div class="cmp-row head five"><span>Upgrade</span><span>Finished</span><span>Cost</span><span>Earned</span><span>Paid back</span></div>` +
    ecoRows.map((e) => `<div class="cmp-row five"><span class="named">${e.i ? `<img class="ico ico-tech" src="${img(e.i)}" alt="" style="width:24px;height:24px">` : ico("tech", e.name, 24)}<span>${esc(e.name)}${e.rough ? ' <span class="faint">≈</span>' : ""}</span></span>
      <span class="num">${mmss(e.t)}</span><span class="num">${fmtN(e.cost)}</span><span class="num" style="color:${e.net >= 0 ? "var(--good-text)" : "var(--loss)"}">+${fmtN(e.gain)}</span><span class="num">${e.payback != null ? "after " + mmss(e.payback) : '<span class="faint">no</span>'}</span></div>`).join("") +
    `<div class="note">Total: +${fmtN(d3.sum(ecoRows, (e) => e.gain))} earned for ${fmtN(d3.sum(ecoRows, (e) => e.cost))} spent.</div>` : empty("No economy upgrades recorded.");
  const spSel = shared.length ? select(shared.map((p) => [p.name, p.name]), sp.name, (x) => c.set("sp", x)) : "";

  // ---- units and upgrades
  const unitsHtml = players.map((p) => `<div class="gu"><div class="gu-head" style="color:${style.get(p.name).color}">${ico("civ", p.civ, 16)} ${esc(p.name)} <span class="faint">${fmtN(d3.sum(p.units, (u) => u.n))} units</span></div>
      <div class="gu-list">${p.units.length ? p.units.slice(0, 14).map((u) => `<span class="gu-u" data-tip="${esc(`${u.name}: ${u.n} made, first at ${mmss(u.first)}`)}">${u.icon ? `<img class="ico ico-unit" src="${img(u.icon)}" alt="" style="width:40px;height:40px">` : ico("unit", u.name, 40)}<b>${u.n}</b></span>`).join("") : '<span class="faint">No army units recorded.</span>'}</div></div>`).join("");
  const techHtml = players.map((p) => `<div class="gu"><div class="gu-head" style="color:${style.get(p.name).color}">${esc(p.name)} <span class="faint">${p.techs.length} upgrades</span></div>
      <div class="gt-list">${p.techs.length ? p.techs.map(([n, t, i]) => `<span class="gt" data-tip="${esc(n)} at ${mmss(t)}">${i ? `<img class="ico ico-tech" src="${img(i)}" alt="" style="width:24px;height:24px">` : ico("tech", n, 24)}<small>${mmss(t)}</small></span>`).join("") : '<span class="faint">None recorded.</span>'}</div></div>`).join("");

  return `
  <div class="ctl">${back}</div>
  <div class="page-head"><h1><span class="${won ? "res-w" : "res-l"}">${won ? "Victory" : "Defeat"}</span> on ${esc(d.map || "?")}</h1>
    <p>${when ? esc(when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })) + " · " : ""}${esc(modeOf(d.lb?.replace("rm_team", "rm_2v2") || ""))} · ${mmss(d.dur)}${d.wr ? ` · ${esc(d.wr)}` : ""}</p></div>
  <div class="grid">
    <section class="card c12 teams">
      <div class="team"><div class="team-h">${won ? "Winners" : "Losers"} · ${us.length > 1 ? "your team" : "you"}</div>${us.map(pRow).join("")}</div>
      <div class="team them"><div class="team-h">${won ? "Losers" : "Winners"} · ${them.length > 1 ? "enemy team" : "enemy"}</div>${them.map(pRow).join("")}</div>
    </section>
    ${card("Key moments", us.length > 1 ? "Your team against theirs." : "You against your opponent.", moments, "c5")}
    ${card("Age-up race", "When each player reached each age, with the landmark they built.", race, "c7")}
    ${card("Villagers", "Alive at each minute.", lineChart("vil", "Villagers"), "c6")}
    ${card("Army", "Military score each minute (aoe4world's score for the army alive; roughly its resource value).", lineChart("army", "Army score"), "c6")}
    ${card("Unspent resources", "Food + wood + gold + stone in the bank each minute. A big bank isn't working for you.", lineChart("float", "Banked"), "c6")}
    ${card("Fights", "Bands are fights (blue = your side won the trade, red = lost, grey = even). Ticks under the chart are blacksmith and unit-tier upgrades finishing.", fightsHtml, "c12")}
    <section class="card c12"><div class="card-head"><div><h2>Economy of one player</h2><div class="sub">Estimated villagers on each resource (from gather rates), and what each eco upgrade earned.</div></div>${spSel}</div>
      <div class="grid"><div class="c6">${splitChart}</div><div class="c6">${ecoHtml}</div></div></section>
    ${card("Build orders: first 20 minutes", "First of each building, unit and upgrade, plus age-ups. Pick any two players.",
      `<div class="grid"><div class="c6"><div class="ctl">${boSel("bl", left)}</div>${boCol(left)}</div><div class="c6"><div class="ctl">${boSel("br", right)}</div>${boCol(right)}</div></div>`)}
    ${card("Units made", "Army units over the whole game. Hover for first-made time.", unitsHtml, "c6")}
    ${card("Upgrades", "Every upgrade in order. Hover for the name.", techHtml, "c6")}
    ${card("Resources gathered", "Running total for each player.", lineChart("gath", "Gathered"), "c6")}
  </div>`;
}

function keyMoments(us, them, d) {
  const out = [];
  const team = us.length > 1;
  const yt = team ? "your team" : "you", Yt = team ? "Your team" : "You", Tt = team ? "Their team" : "They";
  const firstAge = (ps, i) => d3.min(ps, (p) => p.ages[i]?.[1]);
  for (const [i, n] of [[0, "Feudal"], [1, "Castle"], [2, "Imperial"]]) {
    const a = firstAge(us, i), b = firstAge(them, i);
    if (a == null && b == null) continue;
    if (b == null) out.push([true, `${Yt} reached ${n} (${mmss(a)}); they never did.`]);
    else if (a == null) out.push([false, `They reached ${n} at ${mmss(b)}; ${yt} never did.`]);
    else out.push([a <= b, team ? `${n}: your team first at ${mmss(a)}, theirs ${mmss(b)} (${a <= b ? "you" : "they"} ${mmss(Math.abs(a - b))} ahead).` : `${n}: you at ${mmss(a)}, them ${mmss(b)} (${a <= b ? "you" : "they"} ${mmss(Math.abs(a - b))} ahead).`]);
  }
  const at = (ps, key, m) => { const v = ps.map((p) => p[key]?.[m]).filter((x) => x != null); return v.length ? d3.sum(v) : null; };
  for (const m of [10, 15]) {
    const vu = at(us, "vil", m), vt = at(them, "vil", m);
    if (vu != null && vt != null) out.push([vu >= vt, `Villagers at ${m}:00: ${vu} vs ${vt}.`]);
  }
  // army lead changes
  const n = Math.min(...[...us, ...them].map((p) => p.army?.length || 0));
  let lead = null, flips = [];
  for (let m = 3; m < n; m++) {
    const a = at(us, "army", m), b = at(them, "army", m);
    if (a == null || b == null || a + b < 200) continue;
    const l = a > b * 1.15 ? "us" : b > a * 1.15 ? "them" : lead;
    if (l && l !== lead) { flips.push([m, l]); lead = l; }
  }
  if (flips.length) out.push([lead === "us", `Army lead: ${flips.map(([m, l]) => `${l === "us" ? "you" : "they"} from ${m}:00`).join(", ")}. ${lead === "us" ? Yt : Tt} held it at the end.`]);
  const tcs = (ps) => ps.flatMap((p) => (p.tcs || []).filter((t) => t <= 900).map((t) => `${p.name} ${mmss(t)}`));
  const tu = tcs(us), tt = tcs(them);
  if (tu.length || tt.length) out.push([null, `Second TC before 15:00: ${tu.length ? tu.join(", ") : "none on your side"}; ${tt.length ? tt.join(", ") : "none on theirs"}.`]);
  return out.length ? out.map(([good, t]) => `<div class="gap ${good === null ? "" : good ? "good" : "bad"}"><span>${good === null ? "•" : good ? "▲" : "▼"}</span>${esc(t)}</div>`).join("") : empty("Not enough data.");
}


function fightsCard(d, us, them, style) {
  const F = d.fights || [];
  const n = Math.max(...[...us, ...them].map((p) => p.army?.length || 0));
  if (!n) return empty("Army data not recorded.");
  const side = (ps, m) => d3.sum(ps, (p) => p.army?.[m] || 0);
  const army = [];
  for (let m = 0; m < n; m++) { army.push({ m, v: side(us, m), s: "Your side" }); army.push({ m, v: side(them, m), s: "Enemy side" }); }
  const ymax = d3.max(army, (a) => a.v) || 1;
  const bands = F.map((f) => ({ ...f, x1: f.t0 / 60, x2: Math.max(f.t1 / 60, f.t0 / 60 + 0.25), col: f.res === "w" ? "#338ced" : f.res === "l" ? "#eb6263" : "#8a949e" }));
  const ups = [...us.map((p) => ({ p, s: "u" })), ...them.map((p) => ({ p, s: "t" }))].flatMap(({ p, s }) => (p.bs || []).map(([nm, t]) => ({ x: t / 60, s, nm, who: p.name })));
  const chart = plot((width) => Plot.plot({
    width, height: 280, style: plotStyle, marginBottom: 40, x: { label: "Minute", domain: [0, n - 1] }, y: { label: "Army score", grid: true, tickFormat: "s", domain: [-ymax * 0.12, ymax * 1.05] },
    marks: [
      Plot.rectX(bands, { x1: "x1", x2: "x2", y1: 0, y2: ymax * 1.05, fill: "col", fillOpacity: 0.18 }),
      Plot.lineY(army, { x: "m", y: "v", stroke: (a) => (a.s === "Your side" ? "#338ced" : "#e76624"), strokeWidth: 2 }),
      Plot.ruleX(ups.filter((u) => u.s === "u"), { x: "x", y1: -ymax * 0.05, y2: -ymax * 0.01, stroke: "#338ced", strokeWidth: 2 }),
      Plot.ruleX(ups.filter((u) => u.s === "t"), { x: "x", y1: -ymax * 0.11, y2: -ymax * 0.07, stroke: "#e76624", strokeWidth: 2 }),
      Plot.tip(bands, Plot.pointerX({ x: (b) => (b.x1 + b.x2) / 2, y: ymax, title: (b) => `${mmss(b.t0)}–${mmss(b.t1)} · ${b.res === "w" ? "won" : b.res === "l" ? "lost" : "even"}
You lost ${fmtN(b.ul)} (${b.ua} units${b.uv ? `, ${b.uv} villagers` : ""})
They lost ${fmtN(b.tl)} (${b.ta} units${b.tv ? `, ${b.tv} villagers` : ""})
Upgrades going in: you ${b.ub}, them ${b.tb}${b.ar ? `
Army ratio ${b.ar}×` : ""}` })),
      Plot.tip(ups, Plot.pointerX({ x: "x", y: (u) => (u.s === "u" ? -ymax * 0.03 : -ymax * 0.09), title: (u) => `${u.who}: ${u.nm} at ${mmss(u.x * 60)}` })),
    ],
  }), 280);
  const rows = F.filter((f) => f.ua + f.ta >= 3).map((f) => `<div class="cmp-row six"><span class="num">${mmss(f.t0)}</span>
      <span class="${f.res === "w" ? "res-w" : f.res === "l" ? "res-l" : "faint"}">${f.res === "w" ? "Won" : f.res === "l" ? "Lost" : "Even"}${f.kind === "raid" ? ' <span class="faint">one-sided</span>' : ""}</span>
      <span class="num">${fmtN(f.ul)}${f.uv ? ` <span class="faint">(${f.uv} vil)</span>` : ""}</span><span class="num">${fmtN(f.tl)}${f.tv ? ` <span class="faint">(${f.tv} vil)</span>` : ""}</span>
      <span class="num">${Math.round(f.ub)} / ${Math.round(f.tb)}</span><span class="num">${f.ar != null ? f.ar + "×" : "–"}</span></div>`).join("");
  return chart + `<div class="legend"><span class="sw" style="background:#338ced"></span>Your side <span class="sw" style="background:#e76624;margin-left:10px"></span>Enemy side <span class="faint" style="margin-left:10px">ticks: upgrades finishing (top row yours, bottom theirs)</span></div>` +
    (rows ? `<div class="cmp-row head six" style="margin-top:10px"><span>Start</span><span>Result</span><span>You lost</span><span>They lost</span><span data-tip="Blacksmith upgrades per player on each side going into the fight">Upgrades you / them</span><span>Army ratio</span></div>${rows}` : "");
}
