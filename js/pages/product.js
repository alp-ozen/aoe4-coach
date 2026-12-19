// Product pages that don't need a player: landing, getting analyzed (Steam sign-in), "being prepared",
// and, once paid plans are switched on (CONFIG.paid), plans and the Pro lock.
import { esc } from "../ui.js";
import { CONFIG } from "../config.js";
import { privateLink, savedKeys, decryptFile } from "../secure.js";

const SIGNIN = CONFIG.signinUrl ? CONFIG.signinUrl.replace(/\/$/, "") + "/signin" : null;

const PLANS = CONFIG.plans || [
  { id: "free", name: "Free", price: "€0", per: "", items: ["Overview: win rate, civs, maps, form", "Every game broken down", "Coach's notes"], cta: "Start free" },
  { id: "pro", name: "Pro", price: "€4.99", per: "/ month", best: true, items: ["Everything in Free", "Game plan for every matchup", "Fights and upgrade timing", "Value of every eco upgrade", "Landmarks, units, age-ups, 2 TC", "Compare yourself with pros", "Updated daily, private link"], cta: "Get Pro" },
  { id: "coach", name: "Coach", price: "€14.99", per: "/ month", items: ["Everything in Pro", "Up to 5 players (your team or students)", "Side-by-side comparisons", "Priority updates"], cta: "Get Coach" },
];

const FEATURES = [
  ["What works for you", "Plain answers civ by civ: as English, go Longbowmen; against Mongols, skip that landmark. Each one backed by your own record with and without it."],
  ["A plan for every matchup", "Pick your civ and theirs: the landmarks and main unit that have worked best for you. Add the landmark you scouted and it updates."],
  ["Every game, minute by minute", "Both teams' build orders, age-ups, villagers, army and every fight, laid out side by side."],
  ["Fights and upgrades", "Which fights you win and why: army size, blacksmith upgrades going in, and the fights you should not have taken."],
  ["What your eco upgrades earn", "How many resources each economy upgrade brought in, when it paid back, and what researching late costs you."],
  ["Compare with a pro", "Put your age-ups, villagers and upgrade timings next to a top player's and see where the minutes go."],
];

export const LEGAL = `Age of Empires IV © Microsoft Corporation. AoE4 Coach was created under Microsoft's
  "<a href="https://www.xbox.com/en-US/developers/rules" target="_blank" rel="noopener">Game Content Usage Rules</a>" using assets
  from Age of Empires IV, and it is not endorsed by or affiliated with Microsoft. Match data and images come from
  <a href="https://aoe4world.com" target="_blank" rel="noopener">aoe4world.com</a>.`;

const signinBtn = (cls = "big") => SIGNIN
  ? `<a class="btn primary ${cls}" href="${esc(SIGNIN)}">Sign in with Steam</a>`
  : `<a class="btn primary ${cls}" href="#start">Get your games analyzed</a>`;

export const welcome = {
  render() {
    const demo = CONFIG.demo;
    return `<div class="landing">
      <section class="hero">
        <div class="hero-text">
          <h1>Find out why you lose in Age of Empires IV, and what to fix first.</h1>
          <p>AoE4 Coach reads every one of your games (build orders, age-ups, upgrades and fights) and turns them into a short list of things to change. Free while in early access.</p>
          <div class="hero-cta">${signinBtn()}${demo ? `<a class="btn big" href="?player=${demo}#playbook" id="demo-link">See a live example</a>` : ""}</div>
        </div>
        <div class="hero-card" aria-hidden="true">
          <div class="hc-title">What works for you</div>
          <div class="hc-row"><span class="no">✓</span><div><b>As English: go Longbowmen as your main unit</b><small>You won 25 of 40 with them, 36 of 80 with other units</small></div><em>62%</em></div>
          <div class="hc-row"><span class="no">✓</span><div><b>As Chinese: get Specialized Pick by 15:00</b><small>You won 51 of 85 when you did, 62 of 142 when you didn't</small></div><em>60%</em></div>
          <div class="hc-row"><span class="no">✗</span><div><b>As Rus against Mongols: skip the Kremlin</b><small>You won 4 of 13 with it, 15 of 24 with Golden Gate</small></div><em>31%</em></div>
          <div class="hc-foot">Illustration. The number is your win rate when you do it.</div>
        </div>
      </section>
      <section class="feat-grid">${FEATURES.map(([t, d]) => `<div class="feat"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")}</section>
      <section class="how">
        <h2>How it works</h2>
        <ol>
          ${SIGNIN
            ? `<li><b>Sign in with Steam.</b> Steam tells us your Steam ID and nothing else; we never see your password. That's how we find your aoe4world profile.</li>`
            : `<li><b>Send your aoe4world link.</b> Any profile: ranked, quick match, solo or team.</li>`}
          <li><b>Your games are downloaded and analyzed.</b> Your last 100 games, about one second each, then new games every day.</li>
          <li><b>You get a private link.</b> Your analysis is encrypted; only people you give the link to can open it.</li>
        </ol>
      </section>
      <section class="privacy-note">
        <h2>Private by default</h2>
        <p>Your analysis is stored encrypted and opened with a key that lives only in your personal link. If your match history is hidden in the game, we still analyze every game where an opponent or teammate shares theirs, usually most of them. To fill the gaps, turn on match history sharing in AoE4 for a moment: it makes your past games readable too. Once your analysis is ready you can turn it off again and your analysis stays.</p>
      </section>
      ${CONFIG.paid ? pricingHtml() : ""}
      <section class="faq">
        <h2>Questions</h2>
        <details><summary>Is it free?</summary><p>Yes, while AoE4 Coach is in early access.</p></details>
        <details><summary>Do I need to install anything?</summary><p>No. It runs in your browser, on your phone too.</p></details>
        <details><summary>I don't play on Steam.</summary><p>If you play through the Xbox app or Microsoft Store, Steam sign-in won't find you. <a href="#start">Send a request</a> with your aoe4world link instead.</p></details>
        <details><summary>Which games are included?</summary><p>Ranked and quick match games from aoe4world, 1v1 and team games. Custom lobbies aren't recorded there.</p></details>
        <details><summary>How accurate is it?</summary><p>Timings, units and upgrades come straight from the game records. Some numbers are estimates and say so: villagers per resource and the value of eco upgrades are worked out from gather rates.</p></details>
        <details><summary>Who can see my games?</summary><p>Anyone can see your games on aoe4world if your history is public. Your analysis here is only visible through your private link.</p></details>
      </section>
      <footer class="legal">${LEGAL}</footer>
    </div>`;
  },
};

function pricingHtml() {
  return `<section class="pricing">
    <h2>Plans</h2>
    <div class="plans">${PLANS.map((p) => {
      const url = CONFIG.checkout?.[p.id];
      return `<div class="plan ${p.best ? "best" : ""}">${p.best ? '<div class="plan-badge">Most popular</div>' : ""}
        <h3>${esc(p.name)}</h3><div class="price"><b>${esc(p.price)}</b><span>${esc(p.per)}</span></div>
        <ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
        <a class="btn ${p.best ? "primary" : ""}" href="${url ? esc(url) : `#start?plan=${p.id}`}" ${url ? 'target="_blank" rel="noopener"' : ""}>${esc(p.cta)}</a></div>`;
    }).join("")}</div>
    <p class="note">${CONFIG.checkout ? "Payments are handled by Stripe. Cancel any time." : "Early access: plans are activated by hand while payments are being set up."}</p>
  </section>`;
}

export const pricing = { render: () => `<div class="landing">${CONFIG.paid ? pricingHtml() : `<section class="card"><h2>Free while in early access</h2><p class="muted">Every page is included. ${signinBtn("")}</p></section>`}</div>` };

const ERRORS = {
  cancelled: "Sign-in was cancelled. Press the button again when you're ready.",
  signin: "Steam couldn't confirm the sign-in. Try again.",
  noprofile: "That Steam account has no aoe4world profile yet. Play a ranked or quick match game first, or send a request below with your aoe4world link.",
  server: "Something went wrong on our side. Try again in a minute.",
};

export const start = {
  render() {
    const err = new URLSearchParams(location.hash.split("?")[1] || "").get("err");
    return `<div class="landing narrow">
      <div class="page-head"><h1>Get your games analyzed</h1><p>Free while in early access. You get a private link that only you, and whoever you share it with, can open.</p></div>
      ${err ? `<div class="err" style="margin-bottom:16px">${esc(ERRORS[err] || ERRORS.server)}</div>` : ""}
      <section class="card">
        <h2>Optional first: share your match history for a moment</h2>
        <div class="sub">If your history is hidden in AoE4, we can still read every game where another player shares theirs. To include the rest, turn match history sharing on in the game's settings first; your past games become readable too. Turn it off again once your analysis is ready.</div>
      </section>
      ${SIGNIN ? `<section class="card">
        <h2>Sign in with Steam</h2>
        <div class="sub">Steam confirms who you are and tells us your Steam ID, nothing else. We find your aoe4world profile, analyze your last 100 games, and take you to your private page. Already analyzed? Signing in again takes you straight back.</div>
        ${signinBtn("")}
      </section>` : ""}
      <section class="card">
        <h2>${SIGNIN ? "Not on Steam? Send a request" : "Send a request"}</h2>
        <div class="sub">Search your name on aoe4world.com and copy the address of your profile page. Then copy the request and send it to the person who shared AoE4 Coach with you; you'll get your private link back.</div>
        <input type="text" id="req-link" placeholder="https://aoe4world.com/players/…" style="width:100%">
        <div class="ctl" style="margin-top:10px"><label>Games</label><select id="req-games"><option value="100">Last 100</option><option value="200">Last 200</option><option value="500">Last 500</option><option value="all">All</option></select>
          <button class="btn ${SIGNIN ? "" : "primary"}" id="req-send">Copy request</button><span class="muted" id="req-msg"></span></div>
      </section>
      <footer class="legal">${LEGAL}</footer>
    </div>`;
  },
  after() {
    const btn = document.getElementById("req-send");
    if (!btn) return;
    btn.onclick = async () => {
      const link = document.getElementById("req-link").value.trim();
      const msg = document.getElementById("req-msg");
      if (!/aoe4world\.com\/players\/\d+|^\d{4,}$/.test(link)) { msg.textContent = "Paste your aoe4world profile link first (it contains /players/ and a number)."; return; }
      const text = `AoE4 Coach request\nProfile: ${link}\nGames: ${document.getElementById("req-games").value}`;
      try {
        if (navigator.share) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); msg.textContent = "Request copied. Paste it in a message."; }
      } catch { msg.textContent = text; }
    };
  },
};

// A private link whose analysis isn't published yet: a new sign-up, or an old link.
export const preparing = {
  render(c) {
    const p = c.pending || {};
    const link = p.id ? privateLink(p.id) : null;
    const when = p.when === "now"
      ? "This usually takes about 10 minutes: your games download at about one per second, then everything is analyzed. This page opens your analysis by itself when it's ready."
      : p.when === "later"
        ? "Your games will be downloaded and analyzed in the next daily update, early in the morning (about 05:30 UTC). Come back with your link after that."
        : "If you just signed up, it'll appear here once your games are analyzed. If you were sent this link a while ago, sign in with Steam to get a fresh one.";
    return `<div class="landing narrow" id="prep">
      <div class="page-head"><h1>${p.when ? "Your analysis is being prepared" : "This analysis isn't ready yet"}</h1></div>
      <section class="card">
        <div class="prep-line"><span class="prep-dot" aria-hidden="true"></span><span id="prep-status">${esc(when)}</span></div>
        ${link ? `<h2 style="margin-top:18px">Keep your private link</h2>
        <div class="sub">It's the only way back to your analysis, on any device. This device remembers it.</div>
        <div class="ctl"><input type="text" readonly value="${esc(link)}" id="prep-link" style="flex:1;min-width:0"><button class="btn primary" id="prep-copy">Copy link</button></div>` : ""}
        ${SIGNIN ? `<div class="note">Lost it later? Sign in with Steam again on the <a href="#start">Get your games analyzed</a> page.</div>` : ""}
      </section>
    </div>`;
  },
  after(c) {
    const id = c.pending?.id;
    const copy = document.getElementById("prep-copy");
    if (copy) copy.onclick = async () => {
      const v = document.getElementById("prep-link").value;
      try { await navigator.clipboard.writeText(v); copy.textContent = "Copied"; } catch { document.getElementById("prep-link").select(); }
    };
    if (!id) return;
    const status = document.getElementById("prep-status");
    const check = async () => {
      if (!document.getElementById("prep")) return clearInterval(preparing.timer);
      const r = await fetch(`data/p/${id}/profile.bin`, { method: "HEAD", cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      clearInterval(preparing.timer);
      try { // published: make sure this link's key opens it before reloading
        await decryptFile(`data/p/${id}/profile.bin`, savedKeys()[id]?.key);
        location.href = `${location.pathname}?p=${id}#playbook`;
      } catch {
        document.querySelector("#prep h1").textContent = "This link no longer works";
        status.textContent = SIGNIN ? "This link's key no longer opens the analysis. Sign in with Steam to get your current link." : "This link's key no longer opens the analysis. Ask for a fresh link.";
      }
    };
    clearInterval(preparing.timer);
    check();
    preparing.timer = setInterval(check, 20000);
  },
};

export function locked(name) {
  return `<div class="landing narrow"><section class="card locked">
    <div class="lock">🔒</div><h2>${esc(name)} is part of Pro</h2>
    <p class="muted">Pro adds the matchup game plan, fights and upgrade timing, the value of every eco upgrade, landmark and unit matchups, and comparisons with pros, updated daily.</p>
    <a class="btn primary" href="#pricing">See plans</a></section></div>`;
}
