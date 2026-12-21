/* My Travel Book — coffre-fort de voyage (fichiers privés dans Supabase Storage). */
"use strict";
const VAULT_CATS = [["vol", "Billets d'avion"], ["hebergement", "Hébergement"], ["reservation", "Réservations"], ["document", "Documents de voyage"], ["qr", "QR codes"], ["assurance", "Assurances"], ["autre", "Autres justificatifs"]];
const VAULT_MAX = 10 * 1024 * 1024;

/* Vérifie le vrai type du fichier à partir de ses premiers octets (pas seulement l'extension). */
async function sniffType(file) {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (s.startsWith("%PDF-")) return "application/pdf";
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "image/jpeg";
  if (b[0] === 0x89 && s.slice(1, 4) === "PNG") return "image/png";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "image/webp";
  if (s.slice(4, 8) === "ftyp" && /heic|heix|hevc|mif1|msf1/.test(s.slice(8, 12))) return s.slice(8, 12) === "mif1" ? "image/heif" : "image/heic";
  return null;
}

const Vault = {
  docs: [], filter: { cat: "", day: "", city: "" }, offline: new Set(), loading: false,
  metaKey: () => "mtb:vault:" + App.cur.id + ":" + App.user.id,
  canAdd: () => App.canWriteCat("coffre"),
  canManage: d => d.owner_id === App.user.id || App.member.role === "owner",
  async load() {
    try { Vault.docs = JSON.parse(localStorage.getItem(Vault.metaKey()) || "[]"); } catch (e) { Vault.docs = []; }
    const keys = await IDB.keys().catch(() => []);
    Vault.offline = new Set(keys.filter(k => String(k).startsWith("vault:")).map(k => k.slice(6)));
    if (!navigator.onLine) return;
    let data;
    try { data = await Backend.Vault.list(App.cur.id, App.user.id, App.member.role === "owner", App.canReadCat("coffre")); } catch (e) { return; }
    Vault.docs = data;
    try { localStorage.setItem(Vault.metaKey(), JSON.stringify(data)); } catch (e) {}
    // Fichiers hors ligne qui ne sont plus accessibles (supprimés ou accès retiré) : effacés de l'appareil.
    for (const id of Vault.offline) if (!data.some(d => d.id === id)) { await IDB.del("vault:" + id); Vault.offline.delete(id); }
  },
  bookings() {
    const S = App.S;
    return [...(S.lodging || []).map(l => "Hébergement : " + (l.name || "")), ...(S.transport || []).map(t => `${t.type || "Transport"} : ${t.from || ""} → ${t.to || ""}${t.date ? " (" + t.date + ")" : ""}`)].filter(x => x.length > 14);
  },
  days() { return [...new Set((App.S.days || []).map(d => d.date).concat(App.cur.start_date ? C.days().map(d => d.date) : []))].sort(); },
  fields(isNew) {
    return [
      ...(isNew ? [{ k: "file", l: "Fichier (PDF, JPEG, PNG, WebP, HEIC · 10 Mo max)", t: "file", full: true }] : []),
      { k: "title", l: "Titre", full: true, req: true },
      { k: "category", l: "Catégorie", t: "select", o: VAULT_CATS },
      { k: "day", l: "Journée", t: "select", o: [["", "Aucune"], ...Vault.days().map(d => [d, fD(d)])] },
      { k: "city", l: "Ville", max: 80 },
      { k: "booking_ref", l: "Réservation liée", t: "select", o: [["", "Aucune"], ...Vault.bookings().map(b => [b.slice(0, 120), b.slice(0, 120)])] },
      { k: "shared", l: "Visibilité", t: "checkbox", cb: "Partager avec les membres qui ont accès au coffre-fort", h: "Décoché : visible seulement par toi et le propriétaire du carnet.", full: true }
    ];
  },
  async blob(d) {
    const off = await IDB.get("vault:" + d.id).catch(() => null);
    if (off && off.blob) return off.blob;
    if (!navigator.onLine) throw new Error("Hors ligne : ce document n'a pas été gardé sur l'appareil.");
    try { return await Backend.Vault.download(App.cur.id, d); } catch (e) { throw new Error("Fichier inaccessible."); }
  },
  async keepOffline(d, on) {
    if (on) { const b = await Vault.blob(d); await IDB.set("vault:" + d.id, { blob: b, mime: d.mime, title: d.title, trip: App.cur.id }); Vault.offline.add(d.id); toast("Disponible hors ligne sur cet appareil"); }
    else { await IDB.del("vault:" + d.id); Vault.offline.delete(d.id); toast("Copie hors ligne retirée"); }
  },
  async preview(d) {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(d.title)}" style="max-width:900px"><div class="row"><h2 style="font-size:18px">${esc(d.title)}</h2><span class="spacer"></span><button class="btn ghost" data-x>Fermer</button></div><div class="vault-view"><p class="small muted">Chargement…</p></div><div class="row" data-acts></div></div>`;
    document.body.appendChild(bg);
    let url = null;
    const close = () => { bg.remove(); if (url) URL.revokeObjectURL(url); };
    $("[data-x]", bg).onclick = close; bg.onclick = e => { if (e.target === bg) close(); };
    try {
      const b = await Vault.blob(d); url = URL.createObjectURL(b);
      $(".vault-view", bg).innerHTML = d.mime === "application/pdf"
        ? `<iframe src="${url}" title="${esc(d.title)}" style="width:100%;height:70vh;border:0;border-radius:8px;background:#fff"></iframe>`
        : `<img src="${url}" alt="${esc(d.title)}" style="max-width:100%;max-height:72vh;display:block;margin:0 auto;border-radius:8px;${d.category === "qr" ? "background:#fff;padding:12px" : ""}">`;
      const acts = $("[data-acts]", bg);
      acts.innerHTML = `<button class="btn" data-dl>${ic("down")}Télécharger</button><button class="btn" data-off>${Vault.offline.has(d.id) ? "Retirer la copie hors ligne" : "Garder hors ligne"}</button>${d.mime !== "application/pdf" ? `<button class="btn" data-full>Plein écran</button>` : ""}`;
      $("[data-dl]", bg).onclick = () => downloadBlob(b, d.title.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 80) + ({ "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[d.mime] || ".heic"));
      $("[data-off]", bg).onclick = async e => { try { await Vault.keepOffline(d, !Vault.offline.has(d.id)); e.target.textContent = Vault.offline.has(d.id) ? "Retirer la copie hors ligne" : "Garder hors ligne"; App.render(); } catch (x) { toast(x.message); } };
      const fs = $("[data-full]", bg); if (fs) fs.onclick = () => { const im = $("img", bg); (im.requestFullscreen || im.webkitRequestFullscreen || (() => {})).call(im); };
    } catch (e) { $(".vault-view", bg).innerHTML = `<div class="alert warn"><div>${esc(e.message)}</div></div>`; }
  },
  async add() {
    const bg = openForm("Ajouter au coffre-fort", Vault.fields(true), { category: "document", shared: false }, async v => {
      const inp = $("#f_file", bg); const file = inp.files && inp.files[0];
      if (!file) throw new Error("Choisis un fichier.");
      if (file.size > VAULT_MAX) throw new Error("Fichier trop lourd : 10 Mo maximum.");
      const mime = await sniffType(file);
      if (!mime) throw new Error("Type non accepté : PDF, JPEG, PNG, WebP ou HEIC uniquement.");
      if (!navigator.onLine) throw new Error("Connexion nécessaire pour envoyer un fichier.");
      const meta = { title: v.title, category: v.category, mime, day: v.day || null, city: v.city || null, booking_ref: v.booking_ref || null, shared: !!v.shared };
      const sub = $("button[type=submit]", bg); const lab = sub.innerHTML;
      let row;
      try { row = await Backend.Vault.upload(App.cur.id, App.user.id, meta, file, p => { sub.textContent = "Envoi " + Math.round(p * 100) + " %"; }); }
      catch (e) { sub.innerHTML = lab; throw new Error("Envoi refusé : " + (e.code === "permission-denied" ? "droits insuffisants" : e.message)); }
      Vault.docs.unshift(row); localStorage.setItem(Vault.metaKey(), JSON.stringify(Vault.docs));
      toast("Document ajouté"); App.render();
    }, null, { ok: "Envoyer" });
    const fi = $("#f_file", bg); fi.setAttribute("accept", "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic");
    fi.onchange = () => { const t = $("#f_title", bg); if (!t.value && fi.files[0]) t.value = fi.files[0].name.replace(/\.[^.]+$/, "").slice(0, 160); };
  },
  edit(d) {
    openForm("Modifier le document", Vault.fields(false), d, async v => {
      const patch = { title: v.title, category: v.category, day: v.day || null, city: v.city || null, booking_ref: v.booking_ref || null, shared: !!v.shared };
      try { await Backend.Vault.update(App.cur.id, d.id, patch); } catch (e) { throw new Error("Modification refusée."); }
      Object.assign(d, patch); localStorage.setItem(Vault.metaKey(), JSON.stringify(Vault.docs)); App.render();
    }, async () => {
      try { await Backend.Vault.remove(App.cur.id, d); } catch (e) { toast("Suppression refusée"); return; }
      await IDB.del("vault:" + d.id); Vault.docs = Vault.docs.filter(x => x.id !== d.id); localStorage.setItem(Vault.metaKey(), JSON.stringify(Vault.docs)); App.render();
    });
  }
};

STD_PAGES.coffre = () => {
  const F = Vault.filter;
  const list = Vault.docs.filter(d => (!F.cat || d.category === F.cat) && (!F.day || d.day === F.day) && (!F.city || (d.city || "").toLowerCase() === F.city.toLowerCase()));
  const cities = [...new Set(Vault.docs.map(d => d.city).filter(Boolean))];
  const days = [...new Set(Vault.docs.map(d => d.day).filter(Boolean))].sort();
  return `${head("Coffre-fort", "Billets, confirmations, QR codes et assurances. Les documents sont privés par défaut. Garde hors ligne ceux dont tu auras besoin sans réseau.", Vault.canAdd() ? `<button class="btn pri" data-vadd>${ic("up")}Ajouter</button>` : "")}
  ${!navigator.onLine ? `<div class="alert warn"><div><b>Hors ligne</b>Seuls les documents marqués « hors ligne » s'ouvrent.</div></div>` : ""}
  <div class="row">
    <select class="inp" data-vf="cat" aria-label="Catégorie"><option value="">Toutes les catégories</option>${VAULT_CATS.map(([k, l]) => `<option value="${k}" ${F.cat === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
    ${days.length ? `<select class="inp" data-vf="day" aria-label="Journée"><option value="">Toutes les journées</option>${days.map(d => `<option value="${d}" ${F.day === d ? "selected" : ""}>${fD(d)}</option>`).join("")}</select>` : ""}
    ${cities.length ? `<select class="inp" data-vf="city" aria-label="Ville"><option value="">Toutes les villes</option>${cities.map(c => `<option ${F.city === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>` : ""}
  </div>
  ${VAULT_CATS.filter(([k]) => list.some(d => d.category === k)).map(([k, l]) => `<div class="card"><h2>${esc(l)}</h2><div class="stack">${list.filter(d => d.category === k).map(d => `<div class="todo" style="grid-template-columns:1fr auto">
    <button class="linkish" data-vopen="${d.id}" style="text-align:left"><b>${esc(d.title)}</b><div class="small muted">${[d.mime === "application/pdf" ? "PDF" : "Image", Math.max(1, Math.round(d.size / 1024)) + " Ko", d.day ? fD(d.day) : "", d.city ? esc(d.city) : "", d.booking_ref ? esc(d.booking_ref) : ""].filter(Boolean).join(" · ")}</div></button>
    <div class="row" style="gap:4px">${d.shared ? '<span class="pill p-mut">Partagé</span>' : '<span class="pill p-ok">Privé</span>'}${Vault.offline.has(d.id) ? `<span class="pill p-ok">${ic("offline")}Hors ligne</span>` : ""}${Vault.canManage(d) ? `<button class="btn sm ghost" data-vedit="${d.id}" aria-label="Modifier">${ic("edit")}</button>` : ""}</div></div>`).join("")}</div></div>`).join("") || `<div class="card"><p class="small muted" style="margin:0">${Vault.docs.length ? "Aucun document pour ce filtre." : "Le coffre-fort est vide."}</p></div>`}`;
};
STD_BIND.coffre = () => {
  const a = $("[data-vadd]"); if (a) a.onclick = () => Vault.add();
  $$("[data-vf]").forEach(s => s.onchange = () => { Vault.filter[s.dataset.vf] = s.value; App.render(); });
  $$("[data-vopen]").forEach(b => b.onclick = () => Vault.preview(Vault.docs.find(d => d.id === b.dataset.vopen)));
  $$("[data-vedit]").forEach(b => b.onclick = () => Vault.edit(Vault.docs.find(d => d.id === b.dataset.vedit)));
};
