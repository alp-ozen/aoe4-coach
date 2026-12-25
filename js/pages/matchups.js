// Page 8 — civ matchups, maps, teammates, rating gaps, when you play, tilt.
/* global d3 */
import { card, table, colName, colN, colWin, heatmap, bucketBars, pct, esc, seg } from "../ui.js";
import { group, rowsOf, topKeys, wl, bucketize, civName } from "../data.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function render({ G, minN, local, set }) {
  const size = +(local.size ?? 10);
  // civ vs enemy civ (each enemy counts)
  const P = G.flatMap((g) => g.opps.map((o) => ({ g, o, win: g.win })));
  const cells = new Map();
  for (const p of P) {
    const k = p.g.civ + "|" + p.o.civ, c = cells.get(k) || { w: 0, n: 0 };
    c.n++; if (p.win) c.w++;
    cells.set(k, c);
  }
  const myCivs = topKeys(group(G, (g) => g.civ), size);
  const theirCivs = topKeys(group(P, (p) => p.o.civ), 40);

  // maps with your best civ
  const maps = rowsOf(group(G, (g) => g.map)).map((r) => {
    const civs = rowsOf(group(r.items, (g) => g.civ)).filter((c) => c.n >= Math.max(3, Math.ceil(minN / 2)));
    const best = civs.sort((a, b) => b.w / b.n - a.w / a.n)[0];
    return { ...r, best: best ? `${civName(best.name)} (${pct(best.w / best.n)}, ${best.n})` : "–", len: d3.mean(r.items, (g) => g.dur) };
  });
  const mapCiv = new Map();
  for (const g of G) { const k = g.map + "|" + g.civ, c = mapCiv.get(k) || { w: 0, n: 0 }; c.n++; if (g.win) c.w++; mapCiv.set(k, c); }
  const topMaps = topKeys(group(G, (g) => g.map), 16);

  // teammates
  const mates = rowsOf(group(G, (g) => g.allies.map((a) => a.name).filter(Boolean))).map((r) => ({ ...r, civs: [...new Set(r.items.map((g) => civName(g.allies.find((a) => a.name === r.name)?.civ)))].slice(0, 3).join(", ") }));
  const allyCivs = rowsOf(group(G, (g) => g.allies.map((a) => a.civ))).map((r) => ({ ...r, name: civName(r.name) }));
  const combos = rowsOf(group(G.filter((g) => g.allies.length === 1), (g) => `${civName(g.civ)} + ${civName(g.allies[0].civ)}`));

  // rating gap
  const RG = G.filter((g) => g.rating != null && g.opps.some((o) => o.rating != null)).map((g) => ({ win: g.win, v: g.rating - d3.mean(g.opps.filter((o) => o.rating != null), (o) => o.rating) }));
  const gap = bucketize(RG, (i) => i.v, [-100, -40, -10, 10, 40, 100], ["100+ lower", "40–100 lower", "10–40 lower", "about even", "10–40 higher", "40–100 higher", "100+ higher"]);

  // when you play
  const hours = [[0, 6, "0–6"], [6, 10, "6–10"], [10, 14, "10–14"], [14, 18, "14–18"], [18, 21, "18–21"], [21, 24, "21–24"]].map(([a, b, label]) => ({ label, ...wl(G.filter((g) => g.date.getHours() >= a && g.date.getHours() < b)) }));
  const days = DAYS.map((label, i) => ({ label, ...wl(G.filter((g) => g.date.getDay() === i)) }));

  // session / tilt: next game within 45 minutes of the previous one ending
  const after = { win: [], loss: [] }, sessionPos = [];
  let pos = 0;
  for (let i = 1; i < G.length; i++) {
    const prev = G[i - 1], g = G[i];
    const gapMin = (g.date - prev.date) / 6e4 - prev.dur / 60;
    if (gapMin >= 0 && gapMin < 45) { (prev.win ? after.win : after.loss).push(g); pos++; } else pos = 0;
    sessionPos.push({ win: g.win, v: pos + 1 });
  }
  const tilt = [
    { label: "After a win", ...wl(after.win) }, { label: "After a loss", ...wl(after.loss) },
  ];
  // after two losses in a row
  const two = [];
  const gapMin = (a, b) => (b.date - a.date) / 6e4 - a.dur / 60;   // minutes between one game ending and the next starting
  for (let i = 2; i < G.length; i++) if (!G[i - 1].win && !G[i - 2].win && gapMin(G[i - 1], G[i]) < 45 && gapMin(G[i - 2], G[i - 1]) < 45) two.push(G[i]);
  tilt.push({ label: "After 2 losses", ...wl(two) });
  const nth = bucketize(sessionPos, (i) => i.v, [2, 3, 5, 8], ["1st game", "2nd", "3rd–4th", "5th–7th", "8th+"]);

  return `
  <div class="page-head"><h1>Matchups &amp; maps</h1><p>Civ against civ, maps, teammates, rating gaps, and when you play best.</p></div>
  <div class="ctl"><label>Your civs shown</label>${seg([[6, "6"], [10, "10"], [16, "16"]], size, (v) => set("size", v))}</div>
  <div class="grid">
    ${card("Your civ vs enemy civ", "Rows: your civ. Columns: each enemy's civ (in team games every enemy counts).",
      heatmap(myCivs, theirCivs, (r, c) => cells.get(r + "|" + c), { minN, rowLabel: civName, colLabel: civName, corner: "You ↓ / Them →", rowKind: "civ", colKind: "civ" }))}
    ${card("Maps", "Your best civ needs at least a few games on that map.",
      table([colName("Map"), colN(), colWin(minN), { k: "best", label: "Your best civ" }], maps, { minN }), "c6")}
    ${card("Map × civ", "Your win % with each civ on each map.",
      heatmap(topMaps, myCivs, (r, c) => mapCiv.get(r + "|" + c), { minN, colLabel: civName, corner: "Map ↓ / Your civ →", colKind: "civ" }), "c6")}
    ${card("Teammates", "Players you queued with or were matched with.", table([colName("Teammate"), colN(), colWin(minN), { k: "civs", label: "Their civs" }], mates, { minN, limit: 100 }), "c4")}
    ${card("Ally civilizations", "", table([colName("Ally civ", "name", "civ"), colN(), colWin(minN)], allyCivs, { minN }), "c4")}
    ${card("2v2 civ pairs", "Your civ + your ally's civ.", table([colName("Pair"), colN(), colWin(minN)], combos, { minN }), "c4")}
    ${card("Win % by rating gap", "Your rating minus the enemies' average rating.", bucketBars(gap, { minN }), "c6")}
    ${card("Win % by game in session", "A session = games started within 45 minutes of the last one ending.", bucketBars(nth, { minN }), "c6")}
    ${card("Tilt check", "Next game in the same session.", bucketBars(tilt, { minN }), "c4")}
    ${card("Time of day", "Local time on this PC.", bucketBars(hours, { minN }), "c4")}
    ${card("Day of week", "", bucketBars(days, { minN }), "c4")}
  </div>`;
}
