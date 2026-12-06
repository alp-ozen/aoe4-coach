// Players: pick a downloaded player, add a new one (downloads in the background), update, stop.
import { $, esc, fmtN } from "../ui.js";
import { img } from "../icons.js";
import { CONFIG } from "../config.js";
import { privateLink, ownerKey, forgetDevice } from "../secure.js";

const LIMITS = [["50", "Last 50 games"], ["100", "Last 100 games"], ["200", "Last 200 games"], ["500", "Last 500 games"], ["1000", "Last 1,000 games"], ["all", "All games"]];

function hostedAdd() {
  return `<section class="card" style="margin-bottom:18px">
    <h2>Add or update a player</h2>
    <div class="sub">This hosted copy updates every player once a day. To add someone now, open GitHub, press "Run workflow" and paste their aoe4world link. It takes about a minute plus one second per game; then reload this page.</div>
    <a class="btn primary" href="${esc(CONFIG.runUrl)}" target="_blank" rel="noopener">Open "Run workflow" on GitHub</a>
    ${CONFIG.built ? `<div class="note">Last updated ${esc(CONFIG.built)} (UTC)</div>` : ""}
  </section>`;
}

function getYours() {
  return `<section class="card" style="margin-bottom:18px">
    <h2>Want your own analysis?</h2>
    <div class="sub">Free while in early access. ${CONFIG.signinUrl ? "Sign in with Steam and your games are analyzed automatically." : "Send your aoe4world link and you'll get a private link back."}</div>
    <a class="btn primary" href="#start">Get your games analyzed</a>
  </section>`;
}

export function render() {
  if (CONFIG.static) return `
  <div class="page-head"><h1>Players</h1><p>Public examples, plus the private analyses this device has opened with a private link.</p></div>
  ${ownerKey() ? hostedAdd() : getYours()}
  <div class="players" id="plist"><div class="empty">Loading players…</div></div>
  <p class="note">Private analyses you've opened are remembered on this device. <button class="btn small" id="forget">Forget them on this device</button></p>`;
  return `
  <div class="page-head"><h1>Players</h1>
    <p>Pick a player, or add anyone by pasting their aoe4world profile link, profile ID or Steam ID. Their games download in the background at about one game per second, and you can open the analysis while it's still going.</p></div>
  <section class="card" style="margin-bottom:18px">
    <h2>Add a player</h2>
    <div class="sub">Example: https://aoe4world.com/players/4154680</div>
    <form id="add" class="ctl" style="margin:0">
      <input type="text" id="q" placeholder="aoe4world link, profile ID or Steam ID" style="flex:1;min-width:280px" autocomplete="off">
      <select id="lim">${LIMITS.map(([v, l]) => `<option value="${v}" ${v === "200" ? "selected" : ""}>${l}</option>`).join("")}</select>
      <button class="btn primary" type="submit">Add and download</button>
    </form>
    <div class="err" id="add-err"></div>
  </section>
  <div class="players" id="plist"><div class="empty">Loading players…</div></div>`;
}

function jobLine(j) {
  if (!j) return "";
  if (j.state === "queued") return `<span class="pill">Queued</span>`;
  if (j.state === "running") {
    const p = j.total ? Math.round((j.done / j.total) * 100) : 0;
    return `<div class="dl"><span>${j.stage === "list" ? "Reading match list" : "Downloading build orders"} ${j.total ? `${fmtN(j.done)}/${fmtN(j.total)}` : ""}</span><div class="bar-mini"><i style="width:${p}%"></i></div></div>`;
  }
  if (j.state === "error") return `<div class="err">Download failed: ${esc(j.error)}</div>`;
  if (j.state === "stopped") return `<span class="pill">Stopped</span>`;
  if (j.state === "done") return `<span class="pill">Up to date${j.new ? ` · ${j.new} new games` : ""}</span>`;
  return "";
}

function list(c) {
  const ps = c.profiles();
  if (!ps.length) return `<div class="empty">No players yet. Add one above.</div>`;
  return ps.map((p) => {
    const busy = p.job && (p.job.state === "running" || p.job.state === "queued");
    const lim = p.limit == null ? "all" : String(p.limit);
    return `<div class="pcard">
      <div class="h">${p.avatar ? `<img src="${img(p.avatar)}" alt="">` : `<img alt="">`}
        <div><b>${esc(p.name)}</b>${p.private ? ' <span class="pill">🔒 Private</span>' : ""}<div class="muted" style="font-size:12px">${fmtN(p.games)} games · ${fmtN(p.details)} build orders${p.missing ? ` · ${p.missing} unavailable` : ""}</div>
        <div class="faint" style="font-size:12px">Updated ${esc(p.updated || "never")}</div></div></div>
      ${jobLine(p.job)}
      <div class="acts">
        <button class="btn primary" data-open="${p.profile_id}" ${p.games ? "" : "disabled"}>Open</button>
        ${c.pid && c.pid !== p.profile_id && p.games ? `<button class="btn" data-cmp="${p.profile_id}">Compare with me</button>` : ""}
        ${p.private && ownerKey() ? `<button class="btn" data-link="${esc(p.fileId)}" data-tip="Copy the private link to send to this player">Copy private link</button>` : ""}
        ${CONFIG.static ? "" : `<button class="btn" data-upd="${p.profile_id}" ${busy ? "disabled" : ""}>Update</button>
        <select data-lim="${p.profile_id}" title="How many games to keep">${LIMITS.map(([v, l]) => `<option value="${v}" ${v === lim ? "selected" : ""}>${l}</option>`).join("")}</select>`}
        ${busy ? `<button class="btn" data-stop="${p.profile_id}">Stop</button>` : ""}
        <a class="faint" style="font-size:12px;margin-left:auto" href="https://aoe4world.com/players/${p.profile_id}" target="_blank" rel="noopener">aoe4world ↗</a>
      </div>
    </div>`;
  }).join("");
}

export function update(c) {
  const el = $("plist");
  if (el && !el.contains(document.activeElement)) el.innerHTML = list(c);
}

export async function after(c) {
  await c.refreshProfiles();
  update(c);
  if (CONFIG.static) {
    $("plist").onclick = async (e) => {
      const b = e.target.closest("button[data-open],button[data-cmp],button[data-link]");
      if (b?.dataset.open) c.openPlayer(b.dataset.open);
      else if (b?.dataset.cmp) c.compareWith(b.dataset.cmp);
      else if (b?.dataset.link) {
        const url = privateLink(b.dataset.link);
        try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch { prompt("Private link:", url); }
      }
    };
    const fg = document.getElementById("forget");
    if (fg) fg.onclick = () => { forgetDevice(); location.href = location.pathname; };
    return;
  }
  $("add").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("q").value.trim();
    if (!q) return;
    $("add-err").textContent = "Looking up player…";
    try {
      const r = await c.api(`/api/add?q=${encodeURIComponent(q)}&limit=${$("lim").value}`);
      $("add-err").textContent = `Added ${r.name}. Downloading now; you can open it once the match list is in.`;
      $("q").value = "";
      await c.refreshProfiles();
      update(c);
    } catch (err) {
      $("add-err").textContent = err.message;
    }
  };
  $("plist").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.open) return c.openPlayer(b.dataset.open);
    if (b.dataset.cmp) return c.compareWith(b.dataset.cmp);
    if (b.dataset.upd) {
      const lim = document.querySelector(`[data-lim="${b.dataset.upd}"]`).value;
      b.disabled = true;
      await c.api(`/api/refresh?pid=${b.dataset.upd}&limit=${lim}`);
    }
    if (b.dataset.stop) { b.disabled = true; await c.api(`/api/stop?pid=${b.dataset.stop}`); }
    await c.refreshProfiles();
    update(c);
  };
}
