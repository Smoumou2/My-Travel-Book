/* My Travel Book — mode urgence : consultable sans connexion, protégé par un code si souhaité. */
"use strict";
/* Numéros d'urgence par pays (vérifiés ; pour un autre pays, saisis-les toi-même). */
const SOS_NUMBERS = {
  JP: ["Japon", [["Police", "110"], ["Ambulance et pompiers", "119"]]],
  HK: ["Hong Kong", [["Police, ambulance, pompiers", "999"]]],
  CN: ["Chine", [["Police", "110"], ["Ambulance", "120"], ["Pompiers", "119"]]],
  VN: ["Viêt Nam", [["Police", "113"], ["Pompiers", "114"], ["Ambulance", "115"]]],
  TH: ["Thaïlande", [["Police", "191"], ["Ambulance", "1669"], ["Police touristique", "1155"]]],
  KR: ["Corée du Sud", [["Police", "112"], ["Ambulance et pompiers", "119"]]],
  SG: ["Singapour", [["Police", "999"], ["Ambulance et pompiers", "995"]]],
  US: ["États-Unis", [["Urgences", "911"]]], CA: ["Canada", [["Urgences", "911"]]],
  AU: ["Australie", [["Urgences", "000"]]], GB: ["Royaume-Uni", [["Urgences", "999"], ["Urgences (européen)", "112"]]],
  BE: ["Belgique", [["Urgences", "112"]]], FR: ["France", [["Urgences", "112"], ["SAMU", "15"]]],
  EU: ["Union européenne (autre pays)", [["Urgences", "112"]]]
};
const SOS = {
  data: null, unlocked: null,
  lsKey: (u, t) => `mtb:sos:${u}:${t}`,
  /* Hébergement du jour, sinon le prochain. */
  lodgingNow(list) {
    const t = today(), L = (list || []).filter(l => l.status !== "annule" && l.in);
    return L.find(l => l.in <= t && (!l.out || t < l.out)) || L.filter(l => l.in >= t).sort((a, b) => a.in.localeCompare(b.in))[0] || L[0] || null;
  },
  /* Copie autonome de tout ce qu'il faut sans réseau. */
  snapshot() {
    const d = SOS.data || {}, S = App.S;
    const lods = (S.lodging || []).filter(l => l.status !== "annule").map(l => ({ id: l.id || l.name, name: l.name, addr: l.addr || "", gps: (d.gps || {})[l.id || l.name] || l.gps || "", phone: l.phone || "", in: l.in, out: l.out }));
    return { trip: App.cur.title, tripId: App.cur.id, at: new Date().toISOString(), country: d.country || "", custom: d.custom || [], contacts: d.contacts || [], proches: d.proches || [], infos: d.infos || "", extra: d.extra || "", lodging: lods };
  },
  async load() {
    SOS.data = null;
    const raw = localStorage.getItem(SOS.lsKey(App.user.id, App.cur.id));
    if (navigator.onLine) {
      try { SOS.data = await Backend.Sos.get(App.cur.id, App.user.id); } catch (e) { SOS.data = null; }
    }
    if (!SOS.data && raw) { try { const o = JSON.parse(raw); if (!o.enc) SOS.data = o.src || null; } catch (e) {} }
    SOS.data = SOS.data || { country: "", contacts: [], proches: [], custom: [], gps: {}, infos: "", extra: "" };
  },
  async save() {
    if (navigator.onLine) {
      try { await Backend.Sos.set(App.cur.id, App.user.id, SOS.data); } catch (e) { toast("Enregistrement en ligne refusé"); }
    }
    await SOS.storeLocal();
  },
  /* Enregistre la copie hors ligne (chiffrée si un code est défini pour cet appareil). */
  async storeLocal(pin) {
    const k = SOS.lsKey(App.user.id, App.cur.id);
    let prev = null; try { prev = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
    const snap = SOS.snapshot();
    const usePin = pin || (prev && prev.enc ? SOS.unlocked : null);
    if (prev && prev.enc && !usePin) return false;     // code requis pour mettre à jour la copie protégée
    const val = usePin ? Object.assign(await Crypto.seal({ snap, src: SOS.data }, usePin), { trip: App.cur.title }) : { snap, src: SOS.data, trip: App.cur.title };
    localStorage.setItem(k, JSON.stringify(val));
    if (usePin) SOS.unlocked = usePin;
    return true;
  },
  isProtected() { try { return !!JSON.parse(localStorage.getItem(SOS.lsKey(App.user.id, App.cur.id)) || "{}").enc; } catch (e) { return false; } },
  /* Toutes les fiches présentes sur l'appareil (utilisable sans être connecté). */
  listLocal() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("mtb:sos:")) { try { const o = JSON.parse(localStorage.getItem(k)); out.push({ k, trip: o.trip || "Carnet", enc: !!o.enc }); } catch (e) {} } }
    return out;
  },
  async openLocal(k, pin) { const o = JSON.parse(localStorage.getItem(k)); if (o.enc) return (await Crypto.open(o, pin)).snap; return o.snap; },
  render(snap) {
    const lod = SOS.lodgingNow(snap.lodging), nums = snap.country && SOS_NUMBERS[snap.country];
    const tel = n => `<a class="sos-tel" href="tel:${esc(String(n).replace(/[^\d+]/g, ""))}">${ic("phone")}${esc(n)}</a>`;
    const gps = lod && /^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$/.test(lod.gps || "") ? lod.gps.replace(/\s/g, "") : null;
    return `<div class="sos">
      <div class="sos-card sos-red"><h2>Numéros d'urgence${nums ? " · " + esc(nums[0]) : ""}</h2>${nums ? nums[1].map(([l, n]) => `<div class="sos-row"><span>${esc(l)}</span>${tel(n)}</div>`).join("") : '<p class="small">Pays non choisi.</p>'}${(snap.custom || []).map(c => `<div class="sos-row"><span>${esc(c.n)}</span>${tel(c.tel)}</div>`).join("")}</div>
      <div class="sos-card"><h2>Mon hébergement</h2>${lod ? `<div class="sos-big" data-show-addr>${esc(lod.name)}<br>${esc(lod.addr || "Adresse non renseignée")}</div>
        ${gps ? `<div class="sos-row"><span>GPS</span><b class="num">${esc(gps)}</b></div><div class="row"><a class="btn" href="geo:${esc(gps)}">Ouvrir dans Plans</a><a class="btn" href="https://www.google.com/maps/search/?api=1&query=${esc(gps)}" target="_blank" rel="noopener">Google Maps</a></div>` : '<p class="small muted">Coordonnées GPS non renseignées.</p>'}
        ${lod.phone ? `<div class="sos-row"><span>Téléphone</span>${tel(lod.phone)}</div>` : ""}<div class="small muted">${lod.in ? `Du ${fD(lod.in)}${lod.out ? " au " + fD(lod.out) : ""}` : ""}</div>
        <button class="btn" data-show-addr>Montrer l'adresse en grand</button>` : '<p class="small muted">Aucun hébergement dans le carnet.</p>'}</div>
      ${(snap.contacts || []).length ? `<div class="sos-card"><h2>Contacts d'urgence</h2>${snap.contacts.map(c => `<div class="sos-row"><span>${esc(c.n)}</span>${tel(c.tel)}</div>`).join("")}</div>` : ""}
      ${(snap.proches || []).length ? `<div class="sos-card"><h2>Mes proches</h2>${snap.proches.map(c => `<div class="sos-row"><span>${esc(c.n)}${c.rel ? ` <small class="muted">${esc(c.rel)}</small>` : ""}</span>${tel(c.tel)}</div>`).join("")}</div>` : ""}
      ${snap.infos ? `<div class="sos-card"><h2>Informations essentielles</h2><p style="white-space:pre-wrap;margin:0">${esc(snap.infos)}</p></div>` : ""}
      ${snap.extra ? `<div class="sos-card"><h2>Informations complémentaires</h2><p style="white-space:pre-wrap;margin:0">${esc(snap.extra)}</p></div>` : ""}
      <p class="small muted">Copie de l'appareil du ${new Date(snap.at).toLocaleString("fr-FR")}.</p></div>`;
  },
  bindView(root, snap) {
    $$("[data-show-addr]", root).forEach(b => b.onclick = () => {
      const lod = SOS.lodgingNow(snap.lodging); if (!lod) return;
      const bg = document.createElement("div"); bg.className = "sos-full"; bg.setAttribute("role", "dialog");
      bg.innerHTML = `<div>${esc(lod.name)}</div><div>${esc(lod.addr || "")}</div><button class="btn">Fermer</button>`;
      bg.querySelector("button").onclick = () => bg.remove(); document.body.appendChild(bg);
    });
  }
};

STD_PAGES.urgence = () => {
  const d = SOS.data || {}, prot = SOS.isProtected();
  const locked = prot && !SOS.unlocked;
  return `${head("Mode urgence", "Ces informations sont privées : seuls toi et cet appareil les voient. Elles restent consultables sans Internet.")}
  <div class="row">${W_SOS() ? `<button class="btn pri" data-sos-edit>${ic("edit")}Compléter</button>` : ""}<button class="btn" data-sos-save>${ic("down")}Préparer hors ligne</button><button class="btn ghost" data-sos-pin>${prot ? "Changer ou retirer le code" : "Protéger par un code"}</button></div>
  <div class="alert ${prot ? "info" : "warn"}"><div><b>${prot ? "Copie hors ligne chiffrée" : "Copie hors ligne non chiffrée"}</b>${prot ? "Le code est demandé pour l'ouvrir sans connexion. Il n'est enregistré nulle part : ne l'oublie pas." : "Sans code, toute personne qui a ton téléphone déverrouillé peut lire ces informations."}</div></div>
  ${locked ? `<div class="card stack"><p class="small" style="margin:0">Entre ton code pour mettre à jour la copie protégée.</p><div class="row"><input class="inp" type="password" inputmode="numeric" autocomplete="off" data-sos-unlock-pin aria-label="Code"><button class="btn" data-sos-unlock>Déverrouiller</button></div></div>` : ""}
  ${SOS.render(SOS.snapshot())}`;
};
const W_SOS = () => true;   // chaque membre gère ses propres informations d'urgence
STD_BIND.urgence = () => {
  SOS.bindView($("#page"), SOS.snapshot());
  $("[data-sos-edit]").onclick = () => {
    const d = SOS.data, lod = SOS.lodgingNow(App.S.lodging);
    const lines = a => (a || []).map(c => [c.n, c.tel, c.rel].filter(Boolean).join(" ; ")).join("\n");
    const parse = s => String(s || "").split("\n").map(l => l.split(";").map(x => x.trim())).filter(p => p[0] && p[1]).slice(0, 20).map(([n, tel, rel]) => ({ n: n.slice(0, 80), tel: tel.slice(0, 40), rel: (rel || "").slice(0, 40) }));
    openForm("Mode urgence", [
      { k: "country", l: "Pays du voyage", t: "select", o: [["", "Choisir…"], ...Object.entries(SOS_NUMBERS).map(([k, v]) => [k, v[0]])], full: true },
      { k: "custom", l: "Autres numéros utiles (un par ligne : nom ; numéro)", t: "textarea", full: true, h: "Ex. : Ambassade de Belgique ; +81 3 3262 0191" },
      ...(lod ? [{ k: "gps", l: `GPS de « ${lod.name} »`, ph: "35.7281, 139.7706", full: true, h: "Sur place, tu peux utiliser « Ma position » ci-dessous." }] : []),
      { k: "contacts", l: "Contacts d'urgence (assurance, assistance…) : nom ; numéro", t: "textarea", full: true },
      { k: "proches", l: "Proches : nom ; numéro ; lien", t: "textarea", full: true },
      { k: "infos", l: "Informations essentielles (vol, hôtel, assurance n° de contrat…)", t: "textarea", full: true, h: "N'écris jamais ici un numéro de carte bancaire ni un mot de passe." },
      { k: "extra", l: "Informations complémentaires facultatives", t: "textarea", full: true }
    ], { country: d.country, custom: lines(d.custom), gps: lod ? ((d.gps || {})[lod.id || lod.name] || lod.gps || "") : "", contacts: lines(d.contacts), proches: lines(d.proches), infos: d.infos, extra: d.extra }, async v => {
      if (v.gps && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(v.gps)) throw new Error("GPS : format « latitude, longitude », par ex. 35.7281, 139.7706");
      Object.assign(d, { country: v.country, custom: parse(v.custom), contacts: parse(v.contacts), proches: parse(v.proches), infos: v.infos.slice(0, 4000), extra: v.extra.slice(0, 4000) });
      if (lod) { d.gps = d.gps || {}; d.gps[lod.id || lod.name] = v.gps; }
      await SOS.save(); toast("Mode urgence enregistré"); App.render();
    }, null, { intro: navigator.geolocation ? '<button type="button" class="btn sm" id="sos-geo">Ma position actuelle</button>' : "" });
    const g = $("#sos-geo"); if (g) g.onclick = () => navigator.geolocation.getCurrentPosition(p => { const f = $("#f_gps"); if (f) f.value = p.coords.latitude.toFixed(5) + ", " + p.coords.longitude.toFixed(5); }, () => toast("Position indisponible"), { enableHighAccuracy: true, timeout: 10000 });
  };
  $("[data-sos-save]").onclick = async () => { const ok = await SOS.storeLocal(); toast(ok ? "Prêt hors ligne sur cet appareil" : "Entre d'abord ton code"); };
  $("[data-sos-pin]").onclick = () => openForm("Code du mode urgence", [{ k: "pin", l: "Nouveau code (6 chiffres ou plus), vide pour retirer", t: "password", ph: "••••••" }, { k: "pin2", l: "Confirme le code", t: "password" }], {}, async v => {
    if (v.pin !== v.pin2) throw new Error("Les deux codes sont différents.");
    if (v.pin && !/^\d{6,}$/.test(v.pin)) throw new Error("Au moins 6 chiffres.");
    if (SOS.isProtected() && !SOS.unlocked) throw new Error("Déverrouille d'abord avec l'ancien code.");
    localStorage.removeItem(SOS.lsKey(App.user.id, App.cur.id)); SOS.unlocked = null;
    await SOS.storeLocal(v.pin || null); toast(v.pin ? "Copie protégée par le code" : "Code retiré"); App.render();
  });
  const u = $("[data-sos-unlock]"); if (u) u.onclick = async () => {
    const pin = $("[data-sos-unlock-pin]").value;
    try { await SOS.openLocal(SOS.lsKey(App.user.id, App.cur.id), pin); SOS.unlocked = pin; await SOS.storeLocal(); App.render(); } catch (e) { toast("Code incorrect"); }
  };
};
