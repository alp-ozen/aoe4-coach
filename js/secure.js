// Private players on the hosted site: their files are AES-256-GCM encrypted (gzip inside). The key arrives in
// the link after '#' (never sent to any server) and is remembered on this device only.

const KEYS = "coach.keys";     // { fileId: { key, pid, name } }
const OWNER = "coach.owner";   // owner key: unlocks the keyring of every private player

const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export function savedKeys() {
  try { return JSON.parse(localStorage.getItem(KEYS)) || {}; } catch { return {}; }
}
function saveKeys(k) { localStorage.setItem(KEYS, JSON.stringify(k)); }
export const ownerKey = () => localStorage.getItem(OWNER);
export function forgetDevice() { localStorage.removeItem(KEYS); localStorage.removeItem(OWNER); }

export async function decryptFile(url, keyB64) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error("This private analysis isn't available yet. Check back after the next update.");
  const buf = new Uint8Array(await r.arrayBuffer());
  const key = await crypto.subtle.importKey("raw", unb64(keyB64), "AES-GCM", false, ["decrypt"]);
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
  } catch {
    throw new Error("This link's key doesn't open the analysis. Ask for a fresh link.");
  }
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

// Read "?p=<id>#k=<key>" or "#owner=<key>" from the address bar, remember it, and clean the URL.
// Returns the file id of a newly opened personal link (or null).
export function takeLinkKeys() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.slice(1));
  let opened = null;
  if (h.get("owner")) localStorage.setItem(OWNER, h.get("owner"));
  if (q.get("p") && h.get("k")) {
    const k = savedKeys();
    k[q.get("p")] = { ...(k[q.get("p")] || {}), key: h.get("k") };
    saveKeys(k);
    opened = q.get("p");
  }
  if (h.get("owner") || h.get("k")) history.replaceState(null, "", location.pathname + (opened ? `?p=${opened}` : ""));
  return opened;
}

// With the owner key: pull every private player's key from the keyring.
export async function loadKeyring() {
  const ok = ownerKey();
  if (!ok) return;
  try {
    const ring = await decryptFile("data/k.bin", ok);
    const k = savedKeys();
    for (const p of ring.players || []) k[p.id] = { key: p.key, pid: p.pid, name: p.name };
    saveKeys(k);
  } catch {
    localStorage.removeItem(OWNER);
  }
}

// Private profiles this device can open: [{ ...profile, private: true, fileId }]
export async function privateProfiles() {
  const k = savedKeys();
  const out = [];
  for (const [id, v] of Object.entries(k)) {
    try {
      const prof = await decryptFile(`data/p/${id}/profile.bin`, v.key);
      out.push({ ...prof, private: true, fileId: id });
      if (v.pid !== prof.profile_id) { k[id] = { ...v, pid: prof.profile_id, name: prof.name }; saveKeys(k); }
    } catch { /* stale or not yet published */ }
  }
  return out;
}

export const privateLink = (id) => {
  const v = savedKeys()[id];
  return v ? `${location.origin}${location.pathname}?p=${id}#k=${v.key}` : null;
};
