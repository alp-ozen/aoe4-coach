// Page 3 — unit vs unit.
/* global d3 */
import { card, kpi, table, colName, colN, colWin, heatmap, seg, select, pct, empty, esc, fmtN, winBar } from "../ui.js";
import { group, rowsOf, topKeys, pairs, wl } from "../data.js";

const CLASSES = ["Infantry", "Ranged", "Cavalry", "Siege", "Religious", "Naval"];

export function render({ G, minN, local, set, data }) {
  const mode = local.mode ?? "main";
  const massN = +(local.mass ?? 10);
  const size = +(local.size ?? 12);
  const D = G.filter((g) => g.P);
  if (!D.length) return `<div class="page-head"><h1>Units</h1></div>${empty("No games with build-order detail yet.")}`;
  const P = pairs(D).filter((p) => p.o.P);
  const cls = (u) => data.unitClass[u] || "";
  const massed = (pl) => [...pl.U].filter(([, n]) => n >= massN).map(([u]) => u);
  const keyMe = (p) => (mode === "main" ? p.g.P.main : massed(p.g.P));
  const keyThem = (p) => (mode === "main" ? p.o.P.main : massed(p.o.P));

  // your units
  const used = group(D, (g) => [...g.P.U].filter(([, n]) => n >= 5).map(([u]) => u));
  const myRows = rowsOf(used).map((r) => ({
    ...r, cls: cls(r.name), share: r.n / D.length,
    avg: d3.mean(r.items, (g) => g.P.U.get(r.name)),
    asMain: r.items.filter((g) => g.P.main === r.name).length,
  }));
  const faced = group(P, (p) => [...p.o.P.U].filter(([, n]) => n >= 5).map(([u]) => u));
  const theirRows = rowsOf(faced).map((r) => ({ ...r, cls: cls(r.name), avg: d3.mean(r.items, (p) => p.o.P.U.get(r.name)) }));

  // matrix
  const cells = new Map(), rowsC = new Map(), colsC = new Map();
  for (const p of P) {
    const a = [].concat(keyMe(p) ?? []), b = [].concat(keyThem(p) ?? []);
    for (const x of a) for (const y of b) {
      const k = x + "|" + y, c = cells.get(k) || { w: 0, n: 0 };
      c.n++; if (p.win) c.w++;
      cells.set(k, c);
    }
    a.forEach((x) => rowsC.set(x, (rowsC.get(x) || 0) + 1));
    b.forEach((y) => colsC.set(y, (colsC.get(y) || 0) + 1));
  }
  const top = (m, k) => [...m].sort((x, y) => y[1] - x[1]).slice(0, k).map((x) => x[0]);
  const rowsK = top(rowsC, size), colsK = top(colsC, size + 4);

  // class vs class
  const ccells = new Map();
  for (const p of P) {
    if (!p.g.P.cls || !p.o.P.cls) continue;
    const k = p.g.P.cls + "|" + p.o.P.cls, c = ccells.get(k) || { w: 0, n: 0 };
    c.n++; if (p.win) c.w++;
    ccells.set(k, c);
  }
  const clsPresent = CLASSES.filter((c) => [...ccells.keys()].some((k) => k.includes(c)));

  // counter finder
  const enemyUnits = topKeys(faced, 80, 1);
  const cu = enemyUnits.includes(local.counter) ? local.counter : enemyUnits[0];
  const CP = P.filter((p) => (p.o.P.U.get(cu) || 0) >= massN);
  const cRec = wl(CP);
  const winsC = CP.filter((p) => p.win), lossC = CP.filter((p) => !p.win);
  const answer = rowsOf(group(CP, (p) => [...p.g.P.U].filter(([, n]) => n >= massN).map(([u]) => u))).map((r) => ({
    ...r, cls: cls(r.name),
    inW: winsC.length ? winsC.filter((p) => (p.g.P.U.get(r.name) || 0) >= massN).length / winsC.length : null,
    inL: lossC.length ? lossC.filter((p) => (p.g.P.U.get(r.name) || 0) >= massN).length / lossC.length : null,
  }));

  // class mix wins vs losses
  const mix = (gs) => CLASSES.map((c) => d3.mean(gs.filter((g) => g.P.army), (g) => (g.P.C.get(c) || 0) / g.P.army) || 0);
  const mw = mix(D.filter((g) => g.win)), ml = mix(D.filter((g) => !g.win));

  const fav = myRows.sort((a, b) => b.n - a.n)[0];
  const armyAvg = d3.mean(D, (g) => g.P.army);
  const firstMil = d3.median(D.filter((g) => g.P.fm), (g) => g.P.fm);

  const clsCol = { k: "cls", label: "Type", fmt: (r) => `<span class="pill">${esc(r.cls)}</span>` };
  return `
  <div class="page-head"><h1>Units</h1><p>What you build, what you face, and how each unit holds up against each enemy unit. A unit counts as "used" in a game when you made at least 5 of it; a player's "main unit" is the one they spent the most resources on.</p></div>
  <div class="ctl">
    <label>Compare</label>${seg([["main", "Main unit of each player"], ["massed", "Every massed unit"]], mode, (v) => set("mode", v))}
    <label data-tip="A unit counts as massed when at least this many were made in the game">Massed = at least</label>${select([5, 10, 15, 20, 30, 40].map((n) => [n, n + " made"]), massN, (v) => set("mass", v))}
    <label>Matrix size</label>${seg([[8, "8"], [12, "12"], [18, "18"], [26, "26"]], size, (v) => set("size", v))}
  </div>
  <div class="grid">
    ${kpi("Most used unit", fav ? esc(fav.name) : "–", fav ? `${fmtN(fav.n)} games · ${pct(fav.w / fav.n)} win` : "")}
    ${kpi("Army size", fmtN(armyAvg), "military units made per game")}
    ${kpi("First army unit", firstMil ? `${Math.floor(firstMil / 60)}:${String(Math.round(firstMil % 60)).padStart(2, "0")}` : "–", "median time")}
    ${kpi("Games with unit data", fmtN(D.length), `${fmtN(P.length)} you-vs-enemy pairs`)}
    ${card("Your units", "Sorted by games used. Main = the unit you spent the most resources on that game. Siege often shows high win % because it's built when you're already winning.",
      table([colName("Unit", "name", "unit"), clsCol, colN("Games used"), { k: "share", label: "Used in", r: true, fmt: (r) => pct(r.share) }, { k: "asMain", label: "As main", r: true }, colWin(minN), { k: "avg", label: "Avg made", r: true, fmt: (r) => fmtN(r.avg) }], myRows, { minN }), "c7")}
    ${card("Enemy units you face", "Your win % when an enemy made at least 5 of it.",
      table([colName("Their unit", "name", "unit"), clsCol, colN("Pairs"), colWin(minN), { k: "avg", label: "Avg made", r: true, fmt: (r) => fmtN(r.avg) }], theirRows, { minN }), "c5")}
    ${card("Unit vs unit", mode === "main" ? "Rows: your main unit. Columns: that enemy's main unit." : `Rows: units you massed (${massN}+). Columns: units that enemy massed. One game can fill several cells.`,
      heatmap(rowsK, colsK, (r, c) => cells.get(r + "|" + c), { minN, corner: "You ↓ / Them →", rowKind: "unit", colKind: "unit" }))}
    ${card("Army style vs army style", "Your main unit type vs the enemy's (the type with the most units made).",
      heatmap(clsPresent, clsPresent, (r, c) => ccells.get(r + "|" + c), { minN, corner: "You ↓ / Them →" }), "c6")}
    ${card("Army mix in wins vs losses", "Average share of your army by unit type.",
      `<div class="vs-row muted" style="font-size:12px"><span>Type</span><span>In wins</span><span>In losses</span></div>` +
      CLASSES.map((c, i) => (mw[i] || ml[i]) ? `<div class="vs-row"><b>${c}</b><span class="num">${pct(mw[i])}</span><span class="num">${pct(ml[i])}</span></div>` : "").join(""), "c6")}
    ${card("Counter finder", "Pick an enemy unit. See how you do when they mass it, and which of your units show up in your wins against it.",
      cu ? `<div class="ctl">${select(enemyUnits.map((u) => [u, `${u} (${faced.get(u).n})`]), cu, (v) => set("counter", v))}
        <span class="muted">When an enemy made ${massN}+ ${esc(cu)}: ${cRec.n ? `${pct(cRec.w / cRec.n)} win over ${cRec.n} pairs` : "no games"}</span></div>
        ${table([colName("Your unit (massed)", "name", "unit"), clsCol, colN("Pairs"), colWin(minN, "Win % with it"),
          { k: "inW", label: "Made in % of wins", r: true, fmt: (r) => pct(r.inW) }, { k: "inL", label: "Made in % of losses", r: true, fmt: (r) => pct(r.inL) },
          { k: "gap", label: "Wins − losses", r: true, sort: (r) => (r.inW ?? 0) - (r.inL ?? 0), fmt: (r) => { const d = (r.inW ?? 0) - (r.inL ?? 0); return `<span style="color:${d > 0 ? "var(--win)" : d < 0 ? "var(--loss)" : "inherit"}">${d > 0 ? "+" : ""}${Math.round(d * 100)} pts</span>`; } }],
          answer, { minN })}` : empty())}
  </div>`;
}
