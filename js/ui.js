/* My Travel Book — outils d'interface partagés */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = p => p + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "").slice(0, 12) : Math.random().toString(36).slice(2, 12));
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
/* N'autorise que les liens web, e-mail, téléphone et cartes : bloque javascript: et data:. */
const safeUrl = u => { const s = String(u || "").trim(); return /^(https?:|mailto:|tel:|geo:)/i.test(s) ? esc(s) : "#"; };

const ICON = {
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7l12-4v4"/><circle cx="16" cy="13.5" r="1.3"/>',
  bed: '<path d="M3 18V7M3 14h18v4M21 14v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  sos: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M15.5 14.2A5.5 5.5 0 0 1 21.5 20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', pin: '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', up: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3"/><path d="M20 4v14h-6"/>',
  phone: '<path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z"/>',
  offline: '<path d="M3 3l18 18M7 18h10M17.5 10A6 6 0 0 0 9 6.3M6 9a4.5 4.5 0 0 0 1 9"/>',
  gps: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="7"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  google: '<path d="M21 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5a4.3 4.3 0 0 1-1.9 2.8v2.3h3A9 9 0 0 0 21 12.2z"/><path d="M12 21a8.9 8.9 0 0 0 6.1-2.2l-3-2.3a5.6 5.6 0 0 1-8.3-2.9H3.7v2.4A9 9 0 0 0 12 21z"/><path d="M6.8 13.6a5.4 5.4 0 0 1 0-3.4V7.8H3.7a9 9 0 0 0 0 8.2z"/><path d="M12 6.6a4.9 4.9 0 0 1 3.4 1.3L18 5.3A8.7 8.7 0 0 0 12 3a9 9 0 0 0-8.3 4.8l3.1 2.4A5.4 5.4 0 0 1 12 6.6z"/>'
};
const ic = (k, cls = "ico") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ""}</svg>`;

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DOW = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MON = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const pd = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const today = () => iso(new Date());
const fD = s => { if (!s) return "—"; const d = pd(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
const fDY = s => { if (!s) return "—"; const d = pd(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const fMoney = (v, cur) => v == null || v === "" || isNaN(v) ? "—" : new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur || "EUR", maximumFractionDigits: ["JPY", "KRW", "VND", "XOF", "IDR"].includes(cur) ? 0 : 2 }).format(+v);

function toast(m) {
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = m;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}
function confirmInline(btn, label, fn) {
  if (btn.dataset.armed) { fn(); return; }
  btn.dataset.armed = "1"; const old = btn.innerHTML; btn.innerHTML = label; btn.classList.add("danger");
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.innerHTML = old; btn.classList.remove("danger"); } }, 3500);
}
/* Formulaire en fenêtre. fields: [{k,l,t,o,full,h,ph,req}] */
function openForm(title, fields, vals, onSave, onDelete, opts = {}) {
  const bg = document.createElement("div"); bg.className = "modal-bg";
  bg.innerHTML = `<form class="modal" novalidate role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="row"><h2 style="font-size:20px">${esc(title)}</h2><span class="spacer"></span><button type="button" class="btn ghost" data-x>Fermer</button></div>
  ${opts.intro ? `<p class="small muted" style="margin:0">${opts.intro}</p>` : ""}
  <div class="form">${fields.map(f => {
    const v = vals[f.k] ?? ""; const id = "f_" + f.k;
    let inp;
    if (f.t === "select") inp = `<select id="${id}" name="${f.k}">${f.o.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(v) === String(ov) ? "selected" : ""}>${esc(ol)}</option>`; }).join("")}</select>`;
    else if (f.t === "textarea") inp = `<textarea id="${id}" name="${f.k}" maxlength="${f.max || 4000}">${esc(v)}</textarea>`;
    else if (f.t === "checkbox") inp = `<label class="row" style="gap:8px"><input id="${id}" type="checkbox" ${v ? "checked" : ""}> <span>${esc(f.cb || "")}</span></label>`;
    else inp = `<input id="${id}" name="${f.k}" type="${f.t || "text"}" ${f.t === "number" ? 'step="any" inputmode="decimal"' : ""} value="${esc(v)}" placeholder="${esc(f.ph || "")}" maxlength="${f.max || 300}" ${f.req ? "required" : ""}>`;
    return `<div class="f ${f.full ? "full" : ""}"><label for="${id}">${esc(f.l)}</label>${inp}${f.h ? `<span class="small muted">${esc(f.h)}</span>` : ""}</div>`;
  }).join("")}</div>
  <div class="err small" role="alert" hidden></div>
  <div class="row">${onDelete ? `<button type="button" class="btn danger" data-del>${ic("del")}Supprimer</button>` : ""}<span class="spacer"></span><button type="button" class="btn" data-x>Annuler</button><button type="submit" class="btn pri">${ic("check")}${esc(opts.ok || "Enregistrer")}</button></div>
  <div data-confirm hidden class="alert crit"><div><b>Supprimer définitivement ?</b><div class="row" style="margin-top:6px"><button type="button" class="btn danger" data-yes>Oui, supprimer</button><button type="button" class="btn" data-no>Non</button></div></div></div></form>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $$("[data-x]", bg).forEach(b => b.onclick = close);
  bg.addEventListener("click", e => { if (e.target === bg) close(); });
  bg.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  const del = $("[data-del]", bg);
  if (del) { del.onclick = () => { $("[data-confirm]", bg).hidden = false; }; $("[data-no]", bg).onclick = () => { $("[data-confirm]", bg).hidden = true; }; $("[data-yes]", bg).onclick = () => { onDelete(); close(); }; }
  $("form", bg).onsubmit = async e => {
    e.preventDefault();
    const out = {};
    fields.forEach(f => {
      const el = $("#f_" + f.k, bg);
      let v = f.t === "checkbox" ? el.checked : el.value;
      if (f.t === "number") v = String(v).trim() === "" ? null : +String(v).replace(",", ".");
      if (typeof v === "string") v = v.trim();
      out[f.k] = v;
    });
    const miss = fields.find(f => f.req && (out[f.k] === "" || out[f.k] == null));
    const err = $(".err", bg);
    if (miss) { err.hidden = false; err.textContent = `« ${miss.l} » est obligatoire.`; return; }
    const sub = $("button[type=submit]", bg);
    if (sub.disabled) return;          // évite les doubles envois (et les carnets en double)
    sub.disabled = true;
    try { const r = await onSave(out); if (r === false) { sub.disabled = false; return; } close(); }
    catch (x) { sub.disabled = false; err.hidden = false; err.textContent = x.message || String(x); }
  };
  setTimeout(() => { const first = $("input,select,textarea", bg); first && first.focus(); }, 30);
  return bg;
}
function downloadBlob(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* Petit stockage IndexedDB (fichiers hors ligne, code des carnets sur mesure). */
const IDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open("mtb", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("kv"); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("kv", mode); const st = t.objectStore("kv"); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return {
    get: k => tx("readonly", s => s.get(k)),
    set: (k, v) => tx("readwrite", s => s.put(v, k)),
    del: k => tx("readwrite", s => s.delete(k)),
    keys: () => tx("readonly", s => s.getAllKeys())
  };
})();

/* Chiffrement local facultatif (mode urgence protégé par un code). AES-GCM, clé dérivée PBKDF2. */
const Crypto = {
  async key(pin, salt) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  },
  b64: u => btoa(String.fromCharCode(...new Uint8Array(u))),
  unb64: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
  async seal(obj, pin) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), ivb = crypto.getRandomValues(new Uint8Array(12));
    const k = await Crypto.key(pin, salt);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: ivb }, k, new TextEncoder().encode(JSON.stringify(obj)));
    return { enc: 1, salt: Crypto.b64(salt), iv: Crypto.b64(ivb), ct: Crypto.b64(ct) };
  },
  async open(box, pin) {
    const k = await Crypto.key(pin, Crypto.unb64(box.salt));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Crypto.unb64(box.iv) }, k, Crypto.unb64(box.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
};

/* Thèmes de carnet (couleur principale). La liste est ouverte : on pourra en ajouter. */
const THEMES = [["neutre", "Neutre (ardoise)"], ["ocean", "Océan"], ["foret", "Forêt"], ["sakura", "Sakura"], ["desert", "Désert"], ["nuit", "Nuit violette"], ["japon", "Japon (indigo et vermillon)"]];
/* Mode clair / sombre : suit le système par défaut, bouton pour forcer. */
const Theme = {
  get() { try { const t = localStorage.getItem("mtb:theme"); return t === "light" || t === "dark" ? t : "auto"; } catch (e) { return "auto"; } },
  apply(t) {
    const r = document.documentElement;
    if (t === "auto") delete r.dataset.theme; else r.dataset.theme = t;
    const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = dark ? "#11151c" : "#f5f6f8";
  },
  set(t) { try { localStorage.setItem("mtb:theme", t); } catch (e) {} Theme.apply(t); $$("[data-act=theme]").forEach(b => b.outerHTML = Theme.button()); $$("[data-act=theme]").forEach(b => b.onclick = () => Theme.cycle()); if (typeof App !== "undefined" && App.postFrame) App.postFrame({ mtb: "theme", v: t }); },
  cycle() { const order = ["auto", "light", "dark"]; Theme.set(order[(order.indexOf(Theme.get()) + 1) % 3]); toast({ auto: "Thème : comme l'appareil", light: "Thème : clair", dark: "Thème : sombre" }[Theme.get()]); },
  button() { const t = Theme.get(); const lab = { auto: "Auto", light: "Clair", dark: "Sombre" }[t]; return `<button class="btn ghost theme-btn" data-act="theme" aria-label="Thème : ${lab}. Changer">${ic({ auto: "auto", light: "sun", dark: "moon" }[t])}<span class="hide-s">${lab}</span></button>`; }
};
Theme.apply(Theme.get());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => Theme.apply(Theme.get()));
