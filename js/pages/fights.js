// Fights: battles found from unit deaths, who won the trade, and how blacksmith upgrades and army size
// going in changed the result.
/* global d3, Plot */
import { card, kpi, mmss, fmtN, pct, empty, esc, plot, plotStyle, bucketBars, heatmap, winColor } from "../ui.js";
import { median, bucketize, wl } from "../data.js";

const AGE_NAMES = ["Dark Age", "Feudal", "Castle", "Imperial"];

export function render({ G, minN, local, set }) {
  const D = G.filter((g) => g.fights);
  const head = `<div class="page-head"><h1>Fights</h1><p>A fight is a burst of unit deaths on both sides (gaps under 20 seconds, long brawls cut every 90 seconds). You "win" a fight when the enemy loses at least 25% more resources' worth of units than you do. Going in, we note each side's blacksmith upgrades (melee/ranged damage and armor) and army size.</p></div>`;
  if (!D.length) return head + empty("No games with build orders in these filters.");
  const F = D.flatMap((g) => g.fights.filter((f) => !f.raid && (!f.oneSided || f.ua + f.ta >= 5)).map((f) => ({ ...f, win: f.res === "w" })));
  const team = D.filter((g) => g.type === "team").length > D.length / 2;
  const side = team ? "your side" : "you";
  const raids = D.flatMap((g) => g.fights.filter((f) => f.raid));
  const raidsLost = raids.filter((f) => f.uv > f.tv), raidsWon = raids.filter((f) => f.tv > f.uv);
  const real = F.filter((f) => f.ua && f.ta);
  const decided = real.filter((f) => f.res !== "e");
  const rec = wl(decided);
  const perGame = D.map((g) => g.fights.length);
  const first = median(D.map((g) => g.fights.find((f) => f.ua && f.ta)?.t0).filter((v) => v != null));
  const lostV = d3.sum(real, (f) => f.ul), killV = d3.sum(real, (f) => f.tl);
  const vilLost = d3.mean(D, (g) => d3.sum(g.fights, (f) => f.uv)), vilKilled = d3.mean(D, (g) => d3.sum(g.fights, (f) => f.tv));

  // win % of fights by blacksmith advantage and by army size
  const bsB = bucketize(decided.map((f) => ({ win: f.win, v: f.ub - f.tb })), (i) => i.v, [-1.5, -0.4, 0.4, 1.5], ["2+ behind", "1 behind", "level", "1 ahead", "2+ ahead"]);
  const arB = bucketize(decided.filter((f) => f.ar != null).map((f) => ({ win: f.win, v: f.ar })), (i) => i.v, [0.7, 0.9, 1.1, 1.4], ["much smaller", "smaller", "even", "bigger", "much bigger"]);
  // army size × upgrades heatmap
  const armyK = (f) => (f.ar == null ? null : f.ar < 0.9 ? "Smaller army" : f.ar <= 1.1 ? "Even army" : "Bigger army");
  const upK = (f) => (f.ub - f.tb < -0.4 ? "Fewer upgrades" : f.ub - f.tb > 0.4 ? "More upgrades" : "Level upgrades");
  const cells = new Map();
  for (const f of decided) { const a = armyK(f); if (!a) continue; const k = a + "|" + upK(f); const c = cells.get(k) || { w: 0, n: 0 }; c.n++; if (f.win) c.w++; cells.set(k, c); }

  // when fights happen
  const byMin = [];
  for (const f of real) {
    const m = Math.min(40, Math.floor(f.t0 / 120) * 2);
    byMin.push({ m, res: f.res === "w" ? "Won" : f.res === "l" ? "Lost" : "Even" });
  }
  const timeChart = byMin.length ? plot((width) => Plot.plot({
    width, height: 240, style: plotStyle, x: { label: "Minute (fight start)", tickFormat: (d) => d + "" }, y: { label: "Fights", grid: true },
    color: { domain: ["Won", "Even", "Lost"], range: ["#338ced", "#55606b", "#eb6263"], legend: true },
    marks: [Plot.rectY(byMin, Plot.groupX({ y: "count" }, { x: "m", fill: "res", interval: 2, insetLeft: 1, insetRight: 1 })), Plot.ruleY([0])],
  }), 240) : empty();

  // by age
  const ageRows = [0, 1, 2, 3].map((a) => {
    const fs = real.filter((f) => f.age === a);
    const d = fs.filter((f) => f.res !== "e");
    const r = wl(d.map((f) => ({ win: f.win })));
    return { a, total: fs.length, w: r.w, n: r.n, lost: d3.mean(fs, (f) => f.ul), killed: d3.mean(fs, (f) => f.tl), bsU: d3.mean(fs, (f) => f.ub), bsT: d3.mean(fs, (f) => f.tb) };
  }).filter((r) => r.total);

  // games: share of fight value won vs game result
  const shareB = bucketize(D.filter((g) => g.fights.some((f) => f.ua && f.ta)).map((g) => {
    const fs = g.fights.filter((f) => f.ua && f.ta);
    const k = d3.sum(fs, (f) => f.tl), l = d3.sum(fs, (f) => f.ul);
    return { win: g.win, v: k + l ? k / (k + l) : 0.5 };
  }), (i) => i.v, [0.4, 0.47, 0.53, 0.6], ["traded badly", "slightly worse", "even trades", "slightly better", "traded well"]);

  // upgrade habits
  const behind = decided.filter((f) => f.ub - f.tb < -0.4), level = decided.filter((f) => f.ub - f.tb >= -0.4);
  const rb = wl(behind), rl = wl(level);
  const firstBigNoUp = D.map((g) => g.fights.find((f) => f.ua + f.ta >= 10)).filter(Boolean);
  const noUpShare = firstBigNoUp.length ? firstBigNoUp.filter((f) => f.ub < 0.5).length / firstBigNoUp.length : null;
  const smaller = decided.filter((f) => f.ar != null && f.ar < 0.9);

  const insights = [
    behind.length >= minN ? `You take <b>${pct(behind.length / decided.length)}</b> of your fights with fewer blacksmith upgrades than the enemy and win <b>${pct(rb.w / rb.n)}</b> of them, against <b>${pct(rl.w / rl.n)}</b> when level or ahead.` : "",
    noUpShare != null ? `In <b>${pct(noUpShare)}</b> of games your first big fight (10+ deaths) started before you had any blacksmith upgrade.` : "",
    smaller.length >= minN ? `<b>${pct(smaller.length / decided.length)}</b> of your fights start with a smaller army than theirs; you win <b>${pct(wl(smaller).w / smaller.length)}</b> of those.` : "",
    vilLost != null ? `${team ? "Your side loses" : "You lose"} about <b>${fmtN(vilLost)}</b> villagers per game in fights and raids and kill <b>${fmtN(vilKilled)}</b> of theirs. Villager raids: ${raidsLost.length} where you lost more villagers, ${raidsWon.length} where they did.` : "",
  ].filter(Boolean).map((t) => `<div class="gap"><span>•</span><span>${t}</span></div>`).join("");

  return `${head}
  <div class="grid">
    ${kpi("Fights won", pct(rec.w / rec.n), `${fmtN(rec.w)} won · ${fmtN(rec.n - rec.w)} lost · ${fmtN(real.length - decided.length)} even`)}
    ${kpi("Resource trade", (killV / (lostV || 1)).toFixed(2) + "×", `per fight ${side} kill ${fmtN(killV / (real.length || 1))} and lose ${fmtN(lostV / (real.length || 1))}`)}
    ${kpi("Fights per game", fmtN(median(D.map((g) => g.fights.filter((f) => !f.raid).length))), `median · plus ${(raids.length / D.length).toFixed(1)} villager raids per game`)}
    ${kpi("First real fight", mmss(first), "median start time")}
    ${card("What stands out", "", insights || empty("Not enough fights yet."), "c12")}
    ${card("Fight win % by upgrades going in", "Your side's blacksmith upgrades minus theirs (damage + armor, melee + ranged).", bucketBars(bsB, { minN, unit: "fights" }), "c6")}
    ${card("Fight win % by army size going in", "Your side's army value ÷ theirs when the fight started.", bucketBars(arB, { minN, unit: "fights" }), "c6")}
    ${card("Army size × upgrades", "Win % of fights for each mix. A bigger army usually matters more than one upgrade, but upgrades decide even fights.",
      heatmap(["Smaller army", "Even army", "Bigger army"], ["Fewer upgrades", "Level upgrades", "More upgrades"], (r, c) => cells.get(r + "|" + c), { minN, corner: "Army ↓ / Upgrades →" }), "c6")}
    ${card("When your fights happen", "Fights by start minute (the last bar is everything from 40:00 on).", timeChart, "c6")}
    ${card("Fights by age", "Your age when the fight started.",
      `<div class="cmp-row head five"><span>Age</span><span>Fights</span><span>Won</span><span>Avg lost / killed</span><span>Upgrades you / them</span></div>` +
      ageRows.map((r) => `<div class="cmp-row five"><b>${AGE_NAMES[r.a]}</b><span class="num">${r.total}</span><span class="num">${r.n ? pct(r.w / (r.n || 1)) : "–"}</span><span class="num">${fmtN(r.lost)} / ${fmtN(r.killed)}</span><span class="num">${(r.bsU ?? 0).toFixed(1)} / ${(r.bsT ?? 0).toFixed(1)}</span></div>`).join(""), "c6")}
    ${card("Do fights decide your games?", "Game win % by how well you traded across all fights in the game.", bucketBars(shareB, { minN }), "c6")}
  </div>`;
}
