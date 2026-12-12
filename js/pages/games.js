// Page 10 — searchable game log with links to aoe4world.
import { card, mmss, esc, fmtN } from "../ui.js";
import { civName } from "../data.js";
import { ico } from "../icons.js";

export function render({ G, local, pid }) {
  const q = (local.q || "").toLowerCase();
  const res = local.res || "all";
  const show = local.show || 100;
  let rows = [...G].reverse();
  if (res !== "all") rows = rows.filter((g) => (res === "w") === g.win);
  if (q) rows = rows.filter((g) => [g.map, g.mode, civName(g.civ), ...g.opps.map((o) => `${o.name} ${civName(o.civ)}`), ...g.allies.map((a) => a.name), ...g.lm, g.P?.main].join(" ").toLowerCase().includes(q));
  const total = rows.length;
  rows = rows.slice(0, show);
  const body = rows.map((g) => `<tr>
    <td>${esc(g.d)}</td><td><span class="${g.win ? "res-w" : "res-l"}">${g.win ? "Win" : "Loss"}</span></td>
    <td>${esc(g.mode)}</td><td>${esc(g.map)}</td><td><span class="named">${ico("civ", g.civ, 14)}<span>${esc(civName(g.civ))}</span></span></td>
    <td>${g.opps.map((o) => `<span class="named" data-tip="${esc(`${o.name ?? "?"}${o.rating ? " · " + o.rating : ""}<br>${(o.lm || []).filter(Boolean).join(" → ")}`)}">${ico("civ", o.civ, 14)}<span>${esc(civName(o.civ))}</span></span>`).join(" ")}</td>
    <td class="r num">${mmss(g.dur)}</td><td class="r num">${mmss(g.at[0])}</td><td class="r num">${mmss(g.at[1])}</td>
    <td>${esc(g.lm.filter(Boolean).join(" → "))}</td><td>${g.P?.main ? `<span class="named">${ico("unit", g.P.main, 20)}<span>${esc(g.P.main)}</span></span>` : ""}</td>
    <td class="r num">${g.rating ?? ""}${g.rdiff ? ` <span class="faint">(${g.rdiff > 0 ? "+" : ""}${g.rdiff})</span>` : ""}</td>
    <td>${g.ages ? `<a href="#game/${g.id}">View game</a>` : `<span class="faint" data-tip="Nobody in this game shares their match history">no details</span>`}</td></tr>`).join("");
  return `
  <div class="page-head"><h1>Game log</h1><p>Every game in the current filters, newest first. Search by map, civ, player, landmark or unit. "View game" opens the full breakdown: both sides' build orders, units, upgrades and army by minute.</p></div>
  ${card(`${fmtN(total)} games`, "", `
    <div class="ctl"><input type="search" id="gq" placeholder="Search…" value="${esc(local.q || "")}" style="min-width:280px">
      <select id="gres"><option value="all">Wins and losses</option><option value="w" ${res === "w" ? "selected" : ""}>Wins only</option><option value="l" ${res === "l" ? "selected" : ""}>Losses only</option></select></div>
    <div class="tbl-wrap" style="max-height:none"><table class="t"><thead><tr><th>Date</th><th>Result</th><th>Mode</th><th>Map</th><th>Your civ</th><th>Enemies</th><th class="r">Length</th><th class="r">Feudal</th><th class="r">Castle</th><th>Your landmarks</th><th>Main unit</th><th class="r">Rating</th><th></th></tr></thead>
    <tbody>${body}</tbody></table></div>
    ${total > show ? `<div style="text-align:center;margin-top:12px"><button class="btn" id="gmore">Show 200 more</button></div>` : ""}`)}`;
}

export function after({ local, set }) {
  const q = document.getElementById("gq");
  let t;
  if (q) {
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => { set("q", q.value); const n = document.getElementById("gq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  }
  const r = document.getElementById("gres");
  if (r) r.onchange = () => set("res", r.value);
  const m = document.getElementById("gmore");
  if (m) m.onclick = () => set("show", (local.show || 100) + 200);
}
