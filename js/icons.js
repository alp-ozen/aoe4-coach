// Flags, unit portraits, landmark and technology icons from aoe4world (through the local /img cache).
import { FLAGS } from "./flags.js";
import { esc } from "./ui.js";
import { CONFIG } from "./config.js";

const REG = { unit: {}, tech: {}, lm: {}, cls: {} };
const CIV_NAME_TO_CODE = {};

// local server caches images; the hosted version loads them straight from aoe4world
export const img = (url) => (CONFIG.static ? url : "/img?u=" + encodeURIComponent(url));

// called once per loaded dataset
export function registerIcons(data, civName, keep = false) {
  if (!keep) { REG.unit = {}; REG.tech = {}; REG.lm = {}; REG.cls = {}; }
  REG.lm = { ...(data.lmIcons || {}), ...REG.lm };
  for (const n of data.names || []) {
    if (!n) continue;
    if (n[0] === "u") { if (n[3] && !REG.unit[n[1]]) REG.unit[n[1]] = n[3]; REG.cls[n[1]] = n[2]; }
    else if (n[3] && !REG.tech[n[1]]) REG.tech[n[1]] = n[3];
  }
  for (const code of Object.keys(FLAGS)) CIV_NAME_TO_CODE[civName(code)] = code;
}

const CLASS_GLYPH = { Infantry: "⚔", Ranged: "➶", Cavalry: "♞", Siege: "⚙", Religious: "✚", Naval: "⚓" };

// ico(kind, name): kind = civ | unit | lm | tech. name = display name (or civ code).
export function ico(kind, name, size = 22, extraCls = "") {
  if (name == null || name === "") return "";
  let url = null;
  if (kind === "civ") {
    const code = FLAGS[name] ? name : CIV_NAME_TO_CODE[name];
    url = code && FLAGS[code];
    if (!url) return `<span class="ico ico-civ none ${extraCls}" style="width:${Math.round(size * 1.5)}px;height:${size}px"></span>`;
    return `<img class="ico ico-civ ${extraCls}" src="${img(url)}" alt="" loading="lazy" style="width:${Math.round(size * 1.5)}px;height:${size}px">`;
  }
  url = REG[kind]?.[name];
  if (!url) {
    const g = kind === "unit" ? CLASS_GLYPH[REG.cls[name]] || "⚔" : kind === "lm" ? "♜" : "✦";
    return `<span class="ico ico-${kind} none ${extraCls}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.55)}px">${g}</span>`;
  }
  return `<img class="ico ico-${kind} ${extraCls}" src="${img(url)}" alt="" loading="lazy" style="width:${size}px;height:${size}px">`;
}

// icon + label, for table cells and lists
export const named = (kind, name, label = name, size = 22) =>
  `<span class="named">${ico(kind, name, size)}<span>${esc(label)}</span></span>`;
