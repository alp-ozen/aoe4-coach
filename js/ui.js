// Small UI toolkit: formatting, tables, heatmaps, charts, tooltips, controls.
/* global d3, Plot */
import { ico } from "./icons.js";

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const pct = (p, d = 0) => (p == null || isNaN(p) ? "–" : (p * 100).toFixed(d) + "%");
export const mmss = (s) => {
  if (s == null || isNaN(s)) return "–";
  s = Math.round(s);
  const sign = s < 0 ? "−" : "";
  s = Math.abs(s);
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const fmtN = (n) => (n == null ? "–" : d3.format(",")(Math.round(n)));
export const signed = (n, f = (x) => x) => (n == null ? "–" : (n > 0 ? "+" : n < 0 ? "−" : "±") + f(Math.abs(n)));

// ---------------------------------------------------------------- colour (diverging win%)
const neg = d3.interpolateRgb("#383838", "#eb6263");
const pos = d3.interpolateRgb("#383838", "#338ced");
export function winColor(p) {
  if (p == null || isNaN(p)) return "transparent";
  const t = Math.max(-1, Math.min(1, (p - 0.5) / 0.25));
  return t >= 0 ? pos(t) : neg(-t);
}

// ---------------------------------------------------------------- tooltip
const tipEl = () => $("tip");
export function showTip(html, ev) {
  const t = tipEl();
  t.innerHTML = html;
  t.style.display = "block";
  const w = t.offsetWidth, h = t.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
  if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
  t.style.left = x + "px";
  t.style.top = y + "px";
}
export const hideTip = () => (tipEl().style.display = "none");
// any element with data-tip gets a hover tooltip
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-tip]");
  if (el) showTip(el.dataset.tip, e);
});
// phones: tap an element with a tooltip to show it, tap anywhere else to hide it
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-tip]");
  if (el && matchMedia("(hover: none)").matches) showTip(el.dataset.tip, e);
  else if (!el) hideTip();
});
document.addEventListener("mousemove", (e) => {
  const el = e.target.closest("[data-tip]");
  if (el) showTip(el.dataset.tip, e);
  else hideTip();
});

// ---------------------------------------------------------------- layout pieces
export const card = (title, sub, body, cls = "c12", extra = "") =>
  `<section class="card ${cls}"><div class="card-head"><div><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ""}</div>${extra}</div>${body}</section>`;
export const kpi = (label, value, sub = "", cls = "c3") =>
  `<div class="kpi ${cls}"><div class="l">${label}</div><div class="v num">${value}</div><div class="s">${sub}</div></div>`;
export const empty = (msg = "Not enough games with these filters.") => `<div class="empty">${msg}</div>`;

export function winBar(w, n, minN = 1) {
  if (!n) return `<span class="faint">–</span>`;
  const p = w / n;
  return `<div class="wbar ${n < minN ? "lowN" : ""}"><div class="track"><i style="width:${p * 100}%;background:${winColor(p)}"></i></div><span class="num">${pct(p)}</span></div>`;
}

// Sortable table. cols: [{k, label, r (right align), fmt(row)->html, sort(row)->value, tip}]
let tblSeq = 0;
export function table(cols, rows, { sort = null, desc = true, limit = 400, minN = 0, nKey = "n", cls = "" } = {}) {
  const id = "tb" + ++tblSeq;
  const state = { sort: sort ?? cols.find((c) => c.k === nKey)?.k ?? cols[1]?.k, desc };
  const render = () => {
    const col = cols.find((c) => c.k === state.sort);
    const val = col?.sort || ((r) => r[state.sort]);
    const rs = [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * (state.desc ? -1 : 1);
    }).slice(0, limit);
    const head = cols.map((c) => `<th data-k="${c.k}" class="${c.r ? "r" : ""} ${c.k === state.sort ? "sorted" + (state.desc ? "" : " asc") : ""}" ${c.tip ? `data-tip="${esc(c.tip)}"` : ""}>${c.label}</th>`).join("");
    const body = rs.map((r) => `<tr class="${minN && r[nKey] < minN ? "lowN" : ""}">${cols.map((c) => `<td class="${c.r ? "r" : ""}">${c.fmt ? c.fmt(r) : esc(r[c.k])}</td>`).join("")}</tr>`).join("");
    return `<table class="t ${cls}"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">No rows.</td></tr>`}</tbody></table>`;
  };
  setTimeout(() => {
    const wrap = $(id);
    if (!wrap) return;
    wrap.addEventListener("click", (e) => {
      const th = e.target.closest("th[data-k]");
      if (!th) return;
      if (state.sort === th.dataset.k) state.desc = !state.desc;
      else { state.sort = th.dataset.k; state.desc = true; }
      wrap.innerHTML = render();
    });
  });
  return `<div class="tbl-wrap" id="${id}">${render()}</div>`;
}

// Common win-rate columns
// kind (civ | unit | lm | tech) adds the aoe4world icon in front of the name
export const colName = (label = "Name", k = "name", kind = null) => ({ k, label, fmt: (r) => (kind ? `<span class="named">${ico(kind, r[k])}<span>${esc(r[k])}</span></span>` : esc(r[k])) });
export const colN = (label = "Games") => ({ k: "n", label, r: true, fmt: (r) => fmtN(r.n) });
export const colWin = (minN = 1, label = "Win %") => ({ k: "p", label, sort: (r) => (r.n ? r.w / r.n : null), fmt: (r) => winBar(r.w, r.n, minN) });

// Heatmap: rows, cols are arrays of keys; cell(rk, ck) -> {w, n, tip?} or null
export function heatmap(rows, cols, cell, { minN = 3, rowLabel = (k) => k, colLabel = (k) => k, corner = "", rowKind = null, colKind = null } = {}) {
  if (!rows.length || !cols.length) return empty();
  const head = `<tr><th class="corner">${corner}</th>${cols.map((c) => `<th title="${esc(colLabel(c))}"><div>${esc(colLabel(c))}</div>${colKind ? ico(colKind, colKind === "civ" ? c : colLabel(c), colKind === "civ" ? 18 : 26, "hm-ico") : ""}</th>`).join("")}</tr>`;
  const body = rows.map((r) => `<tr><th><span class="named rev">${rowKind ? ico(rowKind, rowKind === "civ" ? r : rowLabel(r), rowKind === "civ" ? 16 : 22) : ""}<span>${esc(rowLabel(r))}</span></span></th>${cols.map((c) => {
    const v = cell(r, c);
    if (!v || !v.n) return `<td class="none">·</td>`;
    const p = v.w / v.n;
    const tip = `<b>${esc(rowLabel(r))}</b> vs <b>${esc(colLabel(c))}</b><br>${pct(p)} win · ${v.w}–${v.n - v.w} (${v.n})${v.tip ? "<br>" + v.tip : ""}`;
    return `<td class="${v.n < minN ? "lowN" : ""}" style="background:${winColor(p)}" data-tip="${esc(tip)}">${Math.round(p * 100)}<small>${v.n}</small></td>`;
  }).join("")}</tr>`).join("");
  return `<div class="hm-wrap"><table class="hm"><thead>${head}</thead><tbody>${body}</tbody></table></div>${winLegend(minN)}`;
}
export const winLegend = (minN) =>
  `<div class="legend"><span>Win %</span><span>25%</span><span class="ramp"></span><span>75%</span><span class="faint">· big number = win %, small = games${minN ? ` · faded = fewer than ${minN}` : ""}</span></div>`;

// ---------------------------------------------------------------- controls
// Segmented control. Returns html; wires itself after render.
let segSeq = 0;
export function seg(options, value, onChange) {
  const id = "sg" + ++segSeq;
  setTimeout(() => {
    const el = $(id);
    if (!el) return;
    el.onclick = (e) => {
      const b = e.target.closest("button[data-v]");
      if (b) onChange(b.dataset.v);
    };
  });
  return `<div class="seg" id="${id}">${options.map(([v, l]) => `<button data-v="${esc(v)}" class="${String(v) === String(value) ? "on" : ""}">${l}</button>`).join("")}</div>`;
}
let selSeq = 0;
export function select(options, value, onChange, attrs = "") {
  const id = "sl" + ++selSeq;
  setTimeout(() => { const el = $(id); if (el) el.onchange = () => onChange(el.value); });
  return `<select id="${id}" ${attrs}>${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
}

// ---------------------------------------------------------------- Plot wrappers
export const plotStyle = { background: "transparent", color: "#9c9c9c", fontSize: "12px", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", overflow: "visible" };
let plotSeq = 0;
// Returns a placeholder; the chart is built after the HTML is in the page (so width is known).
export function plot(make, height = 300) {
  const id = "pl" + ++plotSeq;
  setTimeout(() => {
    const el = $(id);
    if (!el) return;
    const width = Math.max(280, el.clientWidth);
    try {
      const chart = make(width);
      if (chart) el.replaceChildren(chart);
    } catch (e) {
      console.error(e);
      el.innerHTML = `<div class="err">Chart failed: ${esc(e.message)}</div>`;
    }
  });
  return `<div class="plot" id="${id}" style="min-height:${height}px"></div>`;
}

// Win % by bucket as vertical bars with n labels. rows: [{label, w, n}]
export function bucketBars(rows, { height = 240, minN = 3, xLabel = null, unit = "games" } = {}) {
  const data = rows.filter((r) => r.n > 0).map((r) => ({ ...r, p: r.w / r.n }));
  if (!data.length) return empty();
  return plot((width) => {
    // narrow cards: tilt the labels and leave the game counts to the tooltip
    const tight = (width - 60) / data.length < 82;
    return Plot.plot({
      width, height: tight ? height + 20 : height, style: plotStyle, marginBottom: tight ? 64 : 44,
      x: { domain: data.map((d) => d.label), label: null, tickSize: 0, tickRotate: tight ? -32 : 0 },
      y: { domain: [0, 1], tickFormat: "%", label: "Win %", grid: true, ticks: 5 },
      marks: [
        Plot.barY(data, { x: "label", y: "p", fill: (d) => winColor(d.p), fillOpacity: (d) => (d.n < minN ? 0.35 : 1), rx: 4, insetLeft: tight ? 3 : 6, insetRight: tight ? 3 : 6 }),
        Plot.ruleY([0.5], { stroke: "#666", strokeDasharray: "3,3" }),
        Plot.text(data, { x: "label", y: "p", text: (d) => `${Math.round(d.p * 100)}%`, dy: -8, fill: "#efefef" }),
        tight ? null : Plot.text(data, { x: "label", y: 0, text: (d) => `${d.n} ${unit}`, dy: 30, fill: "#6c6c6c", fontSize: 10 }),
        Plot.tip(data, Plot.pointerX({ x: "label", y: "p", title: (d) => `${d.label}\n${pct(d.p)} win · ${d.w}–${d.n - d.w} (${d.n} games)` })),
      ],
    });
  }, height);
}

// Scatter of my time vs enemy time with diagonal. pts: [{x, y, win, tip}]
export function scatterVs(pts, { height = 380, xLabel = "You", yLabel = "Enemy", fmt = mmss } = {}) {
  if (!pts.length) return empty();
  const all = pts.flatMap((p) => [p.x, p.y]);
  const lo = d3.quantile(all, 0.01), hi = d3.quantile(all, 0.99);
  const dom = [Math.max(0, lo - 30), hi + 30];
  return plot((width) => Plot.plot({
    width: Math.min(width, 640), height, style: plotStyle, marginLeft: 50,
    x: { domain: dom, label: xLabel + " →", tickFormat: fmt, grid: true },
    y: { domain: dom, label: "↑ " + yLabel, tickFormat: fmt, grid: true },
    color: { domain: [true, false], range: ["#338ced", "#eb6263"] },
    marks: [
      Plot.line([[dom[0], dom[0]], [dom[1], dom[1]]], { stroke: "#666", strokeDasharray: "4,4" }),
      Plot.text([[dom[0] + (dom[1] - dom[0]) * 0.12, dom[1] - (dom[1] - dom[0]) * 0.05]], { text: ["you were earlier ↖"], fill: "#6c6c6c", textAnchor: "start" }),
      Plot.dot(pts, { x: "x", y: "y", fill: "win", r: 4, fillOpacity: 0.75, stroke: "#161616", strokeWidth: 1, clip: true }),
      Plot.tip(pts, Plot.pointer({ x: "x", y: "y", title: (d) => d.tip })),
    ],
  }), height);
}

export const legendWL = () => `<div class="legend"><span class="sw" style="background:var(--win)"></span>Win <span class="sw" style="background:var(--loss);margin-left:10px"></span>Loss</div>`;
export const legendYouEnemy = (a = "You", b = "Enemy") => `<div class="legend"><span class="sw" style="background:var(--you)"></span>${a} <span class="sw" style="background:var(--enemy);margin-left:10px"></span>${b}</div>`;
