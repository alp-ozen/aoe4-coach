// Page 2 — landmark vs landmark.
/* global d3 */
import { card, table, colName, colN, colWin, mmss, heatmap, seg, select, pct, empty, esc } from "../ui.js";
import { group, rowsOf, topKeys, pairs, civName, AGES } from "../data.js";

export function render({ G, minN, local, set }) {
  const age = +(local.age ?? 0);
  const size = +(local.size ?? 14);
  const D = G.filter((g) => g.hasAges && g.lm[age]);
  const P = pairs(D).filter((p) => p.o.lm[age]);

  const mine = group(D, (g) => g.lm[age]);
  // some landmarks are shared by several civs (e.g. Aachen Chapel: HRE and Order of the Dragon)
  const civsOf = (items, f) => [...new Set(items.map(f))];
  const civLabel = (cs) => cs.map(civName).join(", ");
  const pickRows = rowsOf(mine).map((r) => {
    const cs = civsOf(r.items, (g) => g.civ);
    const civGames = D.filter((g) => cs.includes(g.civ)).length;
    return {
      ...r, civ: civLabel(cs), pick: r.n / civGames,
      t: d3.median(r.items, (g) => g.at[age]),
      tw: d3.median(r.items.filter((g) => g.win), (g) => g.at[age]),
      tl: d3.median(r.items.filter((g) => !g.win), (g) => g.at[age]),
    };
  });

  const theirs = group(P, (p) => p.o.lm[age]);
  const oCivs = new Map(rowsOf(theirs).map((r) => [r.name, civLabel(civsOf(r.items, (p) => p.o.civ))]));
  const oCiv = { get: (k) => oCivs.get(k) };
  const theirRows = rowsOf(theirs).map((r) => ({ ...r, civ: oCiv.get(r.name), t: d3.median(r.items, (p) => p.o.at[age]) }));

  // matrix
  const rowsK = topKeys(group(P, (p) => p.g.lm[age]), size, 1);
  const colsK = topKeys(theirs, size + 4, 1);
  const cells = new Map();
  for (const p of P) {
    const k = p.g.lm[age] + "|" + p.o.lm[age];
    const c = cells.get(k) || { w: 0, n: 0 };
    c.n++; if (p.win) c.w++;
    cells.set(k, c);
  }

  // focus
  const focusOpts = topKeys(mine, 60, 1);
  const focus = focusOpts.includes(local.focus) ? local.focus : focusOpts[0];
  const FP = P.filter((p) => p.g.lm[age] === focus);
  const fLm = rowsOf(group(FP, (p) => p.o.lm[age])).map((r) => ({ ...r, civ: oCiv.get(r.name) }));
  const fCiv = rowsOf(group(FP, (p) => p.o.civ)).map((r) => ({ ...r, name: civName(r.name) }));

  // path feudal -> castle
  const paths = rowsOf(group(G.filter((g) => g.hasAges && g.lm[0] && g.lm[1]), (g) => `${g.lm[0]} → ${g.lm[1]}`)).map((r) => ({
    ...r, civ: civName(r.items[0].civ), c: d3.median(r.items, (g) => g.at[1]),
  }));

  const ageSeg = seg(AGES.map((a, i) => [i, a]), age, (v) => set("age", v));
  return `
  <div class="page-head"><h1>Landmarks</h1><p>Which landmarks you go, how they do, and how they do against each landmark the enemy picks. In team games each enemy counts once, so a 2v2 adds two landmark pairs.</p></div>
  <div class="ctl"><label>Age</label>${ageSeg}<label>Matrix size</label>${seg([[10, "10"], [14, "14"], [20, "20"], [30, "30"]], size, (v) => set("size", v))}</div>
  <div class="grid">
    ${card(`Your ${AGES[age]} landmarks`, "Pick rate = share of your games with that civ where you chose it.",
      table([colName("Landmark", "name", "lm"), { k: "civ", label: "Civ" }, colN(), { k: "pick", label: "Pick rate", r: true, fmt: (r) => pct(r.pick) }, colWin(minN),
        { k: "t", label: "Median time", r: true, fmt: (r) => mmss(r.t) }, { k: "tw", label: "In wins", r: true, fmt: (r) => mmss(r.tw) }, { k: "tl", label: "In losses", r: true, fmt: (r) => mmss(r.tl) }], pickRows, { minN }), "c7")}
    ${card(`Enemy ${AGES[age]} landmarks you face`, "Your win % when an enemy went this landmark.",
      table([colName("Their landmark", "name", "lm"), { k: "civ", label: "Civ" }, colN("Pairs"), colWin(minN), { k: "t", label: "Their median", r: true, fmt: (r) => mmss(r.t) }], theirRows, { minN }), "c5")}
    ${card(`Landmark vs landmark — ${AGES[age]}`, "Rows: your landmark. Columns: the enemy's landmark in the same age. Hover a cell for the record.",
      heatmap(rowsK, colsK, (r, c) => cells.get(r + "|" + c), { minN, corner: "You ↓ / Them →", rowKind: "lm", colKind: "lm" }))}
    ${card("One landmark, every matchup", `Pick one of your ${AGES[age]} landmarks.`, focus ? `
      <div class="ctl">${select(focusOpts.map((k) => [k, `${k} (${mine.get(k).n})`]), focus, (v) => set("focus", v))}</div>
      <div class="grid">
        <div class="c6"><h3 style="font-size:13px;margin-bottom:6px">${esc(focus)} vs their landmark</h3>${table([colName("Their landmark", "name", "lm"), { k: "civ", label: "Civ" }, colN("Pairs"), colWin(minN)], fLm, { minN })}</div>
        <div class="c6"><h3 style="font-size:13px;margin-bottom:6px">${esc(focus)} vs their civ</h3>${table([colName("Enemy civ", "name", "civ"), colN("Pairs"), colWin(minN)], fCiv, { minN })}</div>
      </div>` : empty(), "c12")}
    ${card("Feudal → Castle paths", "Your landmark combination across the first two age-ups.",
      table([colName("Path"), { k: "civ", label: "Civ" }, colN(), colWin(minN), { k: "c", label: "Median Castle", r: true, fmt: (r) => mmss(r.c) }], paths, { minN }), "c12")}
  </div>`;
}
