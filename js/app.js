/* My Travel Book — application : comptes, carnets, navigation, synchronisation. */
"use strict";
const CFG = window.MTB_CONFIG || {};
const AUTH_ERR = [
  [/invalid-credential|wrong-password|user-not-found|invalid-login/i, "E-mail ou mot de passe incorrect."],
  [/not-verified/i, "Adresse pas encore vérifiée : clique sur le lien reçu par e-mail (pense aux courriers indésirables)."],
  [/email-already-in-use/i, "Un compte existe déjà avec cette adresse."],
  [/weak-password|password-does-not-meet/i, "Mot de passe trop faible : 8 caractères minimum, avec lettres et chiffres."],
  [/invalid-email/i, "Adresse e-mail invalide."],
  [/too-many-requests/i, "Trop de tentatives : réessaie dans quelques minutes."],
  [/operation-not-allowed/i, "Ce mode de connexion n'est pas encore activé dans Firebase."],
  [/unauthorized-domain/i, "Ce site n'est pas autorisé dans Firebase (Authentication > Settings > Authorized domains)."],
  [/popup-closed|cancelled-popup/i, "Connexion Google annulée."],
  [/network-request-failed|fetch|network/i, "Pas de connexion Internet."]
];
const authMsg = e => { const m = ((e && e.code) || "") + " " + ((e && e.message) || String(e)); const f = AUTH_ERR.find(([r]) => r.test(m)); return f ? f[1] : m; };

const PAGE_CAT = { apercu: null, planning: "planning", budget: "budget", reservations: "reservations", checklist: "checklist", notes: "notes", urgence: null, partage: null, carnet: null };
const NAV_STD = [["Voyage", [["apercu", "Vue d'ensemble", "home"], ["planning", "Planning", "cal"], ["budget", "Budget", "wallet"], ["reservations", "Réservations", "bed"], ["checklist", "Checklist", "list"], ["notes", "Notes", "note"]]],
  ["Sécurité", [["urgence", "Mode urgence", "sos"], ["partage", "Partage", "users"]]]];
const NAV_CUSTOM = [["Carnet", [["carnet", "Mon carnet", "book"], ["urgence", "Mode urgence", "sos"], ["partage", "Partage", "users"]]]];

const App = {
  sb: null, user: null, profile: null, trips: [], cur: null, member: null, sync: null, S: {}, page: "apercu", offline: false, frame: null, pendingRender: false,

  /* ---------- démarrage ---------- */
  async init() {
    if (!Backend.init()) return App.screen(App.viewConfig());
    window.addEventListener("hashchange", () => App.route());
    window.addEventListener("online", () => { App.updateStatus(); if (App.cur) App.refresh(); });
    window.addEventListener("offline", () => App.updateStatus());
    if (location.hash === "#urgence") App.screen(App.viewSosLocal());
    else { const last = JSON.parse(localStorage.getItem("mtb:lastUser") || "null"); if (last && localStorage.getItem("mtb:trips:" + last.id)) { App.user = last; App.profile = { display_name: last.name || last.email.split("@")[0] }; App.trips = JSON.parse(localStorage.getItem("mtb:trips:" + last.id)); App.route(); } }
    let first = true;
    Backend.Auth.onChange(u => {
      const was = App.user;
      if (u && u.verified) { if (!was || was.id !== u.id || !App.authed) App.afterLogin(u); }
      else if (was || first) { if (was) { App.user = null; App.closeTrip(); location.hash = ""; } if (location.hash !== "#urgence") App.screen(App.viewAuth("login", App.pendingMsg)); App.pendingMsg = null; }
      first = false;
    });
  },
  async afterLogin(user) {
    const already = App.user && App.user.id === user.id;
    App.user = user; App.authed = true; App.profile = { display_name: user.name || user.email.split("@")[0] };
    localStorage.setItem("mtb:lastUser", JSON.stringify({ id: user.id, email: user.email, name: user.name }));
    await App.loadTrips();
    if (!already || !App.cur) App.route(); else if (!location.hash.startsWith("#/t/")) App.route();
    if (App.cur && !App.sync.subscribed) App.refresh(true);
    if (navigator.onLine) Backend.Invites.acceptMine(user).then(async n => {
      if (n > 0) { toast(`${n} carnet${n > 1 ? "s" : ""} partagé${n > 1 ? "s" : ""} avec toi ajouté${n > 1 ? "s" : ""}`); await App.loadTrips(); if (!App.cur) App.route(); }
    }).catch(() => {});
  },
  async loadTrips() {
    const k = "mtb:trips:" + App.user.id; App._listAt = Date.now();
    if (navigator.onLine) {
      try {
        App.trips = (await Backend.Trips.listMine(App.user.id)).sort((a, b) => (a.start_date || "9").localeCompare(b.start_date || "9"));
        localStorage.setItem(k, JSON.stringify(App.trips));
        await Community.loadFollows().catch(() => {});
        await Promise.all(App.trips.filter(t => t._role === "owner").map(t => Backend.Requests.list(t.id).then(l => { t._req = l.length; }).catch(() => {})));
        // Carnets retirés : efface leurs données de cet utilisateur sur l'appareil.
        for (let i = localStorage.length - 1; i >= 0; i--) { const key = localStorage.key(i); const m = key && key.match(/^mtb:(trip|vault):([^:]+):(.+)$/); if (m && m[3] === App.user.id && !App.trips.some(t => t.id === m[2])) localStorage.removeItem(key); }
        return;
      } catch (e) { /* hors ligne : liste en cache */ }
    }
    App.trips = JSON.parse(localStorage.getItem(k) || "[]");
    App.followed = JSON.parse(localStorage.getItem("mtb:follows:" + App.user.id) || "[]");
  },
  /* Liste des carnets : mise à jour discrète (demandes reçues, carnets partagés, suivis). */
  async refreshList() {
    if (!App.authed || !navigator.onLine || Date.now() - (App._listAt || 0) < 15000) return;
    App._listAt = Date.now();
    await App.loadTrips();
    if (!/^#\/?$/.test(location.hash || "#/") || App.cur || $(".modal-bg")) return;
    App.screen(App.viewList());
  },
  route() {
    if (!App.user) return;
    const m = location.hash.match(/^#\/t\/([A-Za-z0-9]{10,40})(?:\/(\w+))?/);
    if (location.hash === "#urgence") return App.screen(App.viewSosLocal());
    const needsServer = location.hash === "#/decouvrir" || location.hash.startsWith("#/join/") || (m && !App.trips.some(x => x.id === m[1]));
    if (needsServer && !App.authed) return; // attend la connexion (démarrage rapide depuis le cache)
    if (location.hash === "#/decouvrir") { App.closeTrip(); return Community.showDiscover(); }
    const j = location.hash.match(/^#\/join\/([A-Za-z0-9]{10,40})/);
    if (j) { App.closeTrip(); return Community.showJoin(j[1]); }
    if (!m) { App.closeTrip(); App.screen(App.viewList()); return App.refreshList(); }
    const t = App.trips.find(x => x.id === m[1]);
    if (!t) {
      if (App.cur && App.cur._guest && App.cur.id === m[1]) return App.go(m[2] || App.page, true);
      return App.openGuest(m[1], m[2]);
    }
    if (!App.cur || App.cur.id !== t.id) return App.openTrip(t, m[2]);
    App.go(m[2] || App.page, true);
  },

  /* ---------- carnet ---------- */
  canReadCat: c => App.member && (App.member.role === "owner" || c === null || c === "commun" || App.member.categories.includes(c)),
  canWriteCat: c => App.member && (App.member.role === "owner" || (App.member.role === "editor" && App.member.categories.includes(c))),
  canWrite: key => App.sync && App.sync.canWrite(key),
  defaults() { return App.cur.template === "standard" ? STD_DEFAULTS() : {}; },
  /* Carnet public d'un autre voyageur : lecture seule, rubriques ouvertes uniquement. */
  guestTrip: p => ({ id: p.id, title: p.title, template: p.template, theme: p.theme, start_date: p.start_date, end_date: p.end_date, owner_name: p.owner_name, summary: p.summary, _role: "viewer", _cats: p.cats || [], _guest: true }),
  async openGuest(id, page) {
    if (!navigator.onLine) { toast("Connexion nécessaire pour consulter un carnet public"); location.hash = "#/"; return; }
    let p = null; try { p = await Backend.Public.get(id); } catch (e) { /* refus = pas public */ }
    if (!p) { toast("Ce carnet est privé. Demande un lien d'invitation à son propriétaire."); location.hash = "#/"; return; }
    if (!location.hash.includes(id)) return;
    return App.openTrip(App.guestTrip(p), page);
  },
  async openTrip(t, page) {
    App.closeTrip();
    App.cur = t; App.member = { role: t._role, categories: t._cats || [] };
    const tid = t.id, me = App.user.id;
    App.sync = new MTBSync.TripSync({ api: { pull: keys => Backend.Sections.pull(tid, keys), save: (k, d, b) => Backend.Sections.save(tid, k, d, b, me), watch: (keys, cb) => Backend.Sections.watch(tid, keys, cb) }, tripId: t.id, userId: App.user.id, role: App.member.role, categories: App.member.categories,
      onRemote: (k, v, kind) => App.onRemote(k, v, kind), onState: () => App.updateStatus(),
      checkWrite: async k => { if (t._guest) return false; const f = await Backend.Trips.get(tid, me).catch(e => { if (e.code === "permission-denied") return false; throw e; }); if (!f || !f._role) return false; const c = MTBSync.KEY_CAT[k]; return f._role === "owner" || (f._role === "editor" && (c === "commun" || f._cats.includes(c))); } });
    App.buildS();
    App.page = page || (t.template === "standard" ? "apercu" : "carnet");
    App.screen(App.viewTrip());
    App.go(App.page, true);
    if (navigator.onLine && App.authed) await App.refresh(true);
  },
  buildS() {
    const d = App.defaults(); const S = {};
    Object.keys(MTBSync.KEY_CAT).concat(Object.keys(d)).forEach(k => {
      if (k in S) return;
      const v = App.sync.get(k);
      if (v !== undefined) S[k] = v;
      else if (k in d) S[k] = App.sync.canRead(k) ? d[k] : (Array.isArray(d[k]) ? [] : typeof d[k] === "string" ? "" : d[k]);
    });
    if (App.cur.template === "standard") S.settings = Object.assign(STD_DEFAULTS().settings, S.settings || {});
    App.S = S;
  },
  async refresh(first) {
    if (!App.authed || !App.cur) return;
    try {
      let t;
      if (App.cur._guest) { const p = await Backend.Public.get(App.cur.id).catch(e => { if (e.code === "permission-denied") return null; throw e; }); t = p ? App.guestTrip(p) : null; }
      else try { t = await Backend.Trips.get(App.cur.id, App.user.id); } catch (e) { if (e.code === "permission-denied") t = null; else throw e; }
      if (!t || !t._role) return App.lostAccess();
      const changed = t._role !== App.member.role || JSON.stringify(t._cats) !== JSON.stringify(App.member.categories);
      Object.assign(App.cur, t); App.member = { role: t._role, categories: t._cats };
      Object.assign(App.sync, { role: t._role, categories: t._cats });
      const pulled = await App.sync.pull(); await App.sync.flush();
      if (first || changed) { if (App.sync.unwatch) App.sync.unwatch(); App.sync.subscribe(); }
      if (first && !App.cur._guest) App.watchMembership();
      App.buildS();
      // On garde l'écran (et le carnet sur mesure déjà chargé) : seules les données changées sont transmises.
      if (!$("#page") || changed) App.screen(App.viewTrip());
      if (App.cur.template !== "standard" && App.frame) (pulled || []).forEach(k => App.postFrame({ mtb: "remote", key: k, v: App.sync.get(k) }));
      App.go(App.page, true);
    } catch (e) { App.updateStatus(); }
  },
  async lostAccess() {
    if (App.sync) App.sync.forget();
    const guest = App.cur && App.cur._guest;
    App.closeTrip(); await App.loadTrips(); toast(guest ? "Ce carnet n'est plus public" : "Ton accès à ce carnet a été retiré"); location.hash = "#/"; App.route();
  },
  watchMembership() {
    const id = App.cur.id;
    App.memberCh = Backend.Trips.watch(id, App.user.id, t => {
      if (!App.cur || App.cur.id !== id) return;
      if (!t || !t._role) return App.lostAccess();
      if (t._role !== App.member.role || JSON.stringify(t._cats) !== JSON.stringify(App.member.categories)) App.refresh();
      else Object.assign(App.cur, t);
    });
  },
  closeTrip(reload) {
    if (App.sync) App.sync.stop();
    if (App.memberCh) { App.memberCh(); App.memberCh = null; }
    App.sync = null; App.cur = null; App.member = null; App.S = {}; App.frame = null;
    SOS.data = null; SOS.unlocked = null; Share.people = []; Share.invites = [];
    if (reload) { App.loadTrips().then(() => { location.hash = "#/"; App.route(); }); }
  },
  /* Enregistre une rubrique : localement tout de suite, en ligne dès que possible. */
  save(key, quiet) {
    if (!App.sync) return false;
    if (!App.sync.set(key, App.S[key])) {
      App.S[key] = App.sync.get(key) ?? App.defaults()[key];
      if (!quiet) toast("Lecture seule : tu n'as pas le droit de modifier cette rubrique");
      App.render(); return false;
    }
    return true;
  },
  log(m) { if (!App.canWrite("log")) return; App.S.log = [{ t: new Date().toISOString(), m, u: (App.profile && App.profile.display_name) || "" }, ...(App.S.log || [])].slice(0, 80); App.save("log", true); },
  onRemote(k, v, kind) {
    if (kind === "merged") toast("Modifications fusionnées avec celles d'un autre membre");
    if (kind === "denied") toast("Modification refusée : tes droits ont changé");
    if (App.cur.template !== "standard") { App.postFrame({ mtb: "remote", key: k, v }); return; }
    App.S[k] = v ?? App.defaults()[k];
    if ($(".modal-bg") || (document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && $("#page").contains(document.activeElement))) { App.pendingRender = true; return; }
    App.render();
  },

  /* ---------- rendu ---------- */
  screen(html) { const r = $("#root"); r.innerHTML = html; App.bindScreen(); },
  bindScreen() { $$("[data-act]").forEach(b => { const f = App.actions[b.dataset.act]; if (f) b.addEventListener(b.tagName === "FORM" ? "submit" : "click", e => { e.preventDefault(); f(e, b); }); }); },
  nav() { return App.cur.template === "standard" ? NAV_STD : NAV_CUSTOM; },
  go(page, noHash) {
    const ok = App.nav().some(([, it]) => it.some(([k]) => k === page)) && App.canReadCat(PAGE_CAT[page]) && !(App.cur._guest && page === "urgence");
    App.page = ok ? page : App.nav()[0][1][0][0];
    if (!noHash || location.hash !== `#/t/${App.cur.id}/${App.page}`) history.replaceState(null, "", `#/t/${App.cur.id}/${App.page}`);
    const load = { urgence: () => SOS.load(), partage: () => Share.load() }[App.page];
    App.render();
    if (load) load().then(() => App.render()).catch(() => {});
    const sd = $(".side"); if (sd) sd.classList.remove("open");
  },
  render() {
    if (!App.cur || !$("#page")) return;
    App.pendingRender = false;
    $("#nav").innerHTML = App.nav().map(([g, items]) => `<div class="navg"><span>${esc(g)}</span>${items.filter(([k]) => App.canReadCat(PAGE_CAT[k]) && !(App.cur._guest && k === "urgence")).map(([k, l, i]) => `<button class="navb ${App.page === k ? "on" : ""}" data-go="${k}" ${App.page === k ? 'aria-current="page"' : ""}>${ic(i)}${esc(l)}${k === "partage" && App.cur._req ? ` <span class="pill p-warn" aria-label="${App.cur._req} demande(s) d'accès">${App.cur._req}</span>` : ""}</button>`).join("")}</div>`).join("");
    $$("#nav [data-go]").forEach(b => b.onclick = () => App.go(b.dataset.go));
    $("#ro-banner").hidden = App.member.role !== "viewer";
    if (App.cur._guest) {
      const fol = (App.follows || []).includes(App.cur.id);
      $("#ro-banner").innerHTML = `<span>Carnet public de <b>${esc(App.cur.owner_name || "un voyageur")}</b> · lecture seule</span><span class="row" style="gap:6px"><button class="btn sm ${fol ? "" : "pri"}" data-act="follow" data-id="${App.cur.id}">${fol ? `${ic("check")}Suivi` : `${ic("plus")}Suivre`}</button><a class="btn sm" href="#/join/${App.cur.id}">Demander à participer</a></span>`;
      $$("#ro-banner [data-act]").forEach(b => b.onclick = e => { e.preventDefault(); App.actions[b.dataset.act](e, b); });
    } else $("#ro-banner").textContent = "Tu consultes ce carnet en lecture seule.";
    if (App.page === "carnet") return App.renderFrame();
    $("#frame-wrap").hidden = true; $("#page").hidden = false;
    const P = STD_PAGES[App.page];
    $("#page").innerHTML = P ? P() : "";
    $$("#page [data-go]").forEach(b => b.onclick = () => App.go(b.dataset.go));
    (STD_BIND[App.page] || (() => {}))();
    App.updateStatus();
  },
  updateStatus() {
    const el = $("#sync-state"); if (!el || !App.sync) return;
    const n = App.sync.dirty.size, s = !navigator.onLine && App.sync.state !== "pending" ? "offline" : App.sync.state;
    const txt = { synced: ["ok", "Synchronisé"], pending: ["warn", `Envoi en cours (${n})`], offline: ["warn", n ? `Hors ligne : ${n} modification${n > 1 ? "s" : ""} en attente` : "Hors ligne : données de l'appareil"], error: ["crit", "Échec de synchronisation : nouvel essai à la reconnexion"], full: ["crit", "Mémoire de l'appareil pleine"], local: ["warn", navigator.onLine ? "Chargement…" : "Hors ligne : données de l'appareil"] }[s] || ["warn", s];
    el.innerHTML = `<span class="dot ${txt[0]}"></span>${esc(txt[1])}`;
  },

  /* ---------- carnet sur mesure (ex. carnet Japon) dans un cadre isolé ---------- */
  async moduleHtml() {
    const k = "module:" + App.cur.id, id = App.cur.id;
    App.moduleErr = null;
    const c = await IDB.get(k).catch(() => null);
    const fetchFresh = async () => { const html = await Backend.Module.get(id); if (html) await IDB.set(k, { html }).catch(() => {}); else await IDB.del(k).catch(() => {}); return html; };
    if (c && c.html) {
      // Affichage immédiat depuis l'appareil ; vérification de mise à jour en arrière-plan.
      if (navigator.onLine) fetchFresh().then(h => { if (h && h !== c.html && App.cur && App.cur.id === id) { App.frame = null; if (App.page === "carnet") App.render(); } }).catch(() => {});
      return c.html;
    }
    if (!navigator.onLine) { App.moduleErr = "Pas de connexion, et ce carnet n'est pas encore enregistré sur cet appareil."; return null; }
    for (let i = 0; i < 2; i++) {
      try { return await fetchFresh(); }
      catch (e) { App.moduleErr = (e && e.message) || String(e); if (e && String(e.code).startsWith("mtb/")) break; await new Promise(r => setTimeout(r, 1200)); }
    }
    return null;
  },
  async renderFrame() {
    $("#page").hidden = true; const w = $("#frame-wrap"); w.hidden = false;
    if (App.frame && App.frame.isConnected) return;
    w.innerHTML = '<p class="small muted" style="padding:20px">Chargement du carnet…</p>';
    const html = await App.moduleHtml();
    if (App.page !== "carnet") return;
    if (!html && App.moduleErr) { w.innerHTML = `<div class="page"><div class="card stack"><h2>Le carnet n'a pas pu s'ouvrir</h2><div class="alert crit" role="alert"><div>${esc(App.moduleErr)}</div></div><p class="small">Tes données (planning, budget, réservations…) ne sont pas touchées : elles sont enregistrées à part.</p><div class="row"><button class="btn pri" data-act="mod-retry">Réessayer</button>${App.member.role === "owner" ? `<label class="btn">Importer à nouveau le fichier .html<input type="file" accept=".html,text/html" data-mod hidden></label>` : ""}</div></div></div>`; return; }
    if (!html) { w.innerHTML = `<div class="page"><div class="card stack"><h2>Carnet sur mesure</h2>${App.member.role === "owner" ? `<p class="small">Importe le fichier du carnet (par ex. <b>carnet-japon.html</b>). Pas encore de fichier ? Retourne à « Mes carnets » et ouvre « Créer ton carnet avec Claude ».</p><div class="row"><label class="btn pri">Importer le carnet<input type="file" accept=".html,text/html" data-mod hidden></label><label class="btn">Importer une sauvegarde (.json)<input type="file" accept=".json,application/json" data-bak hidden></label></div>` : '<p class="small">Le propriétaire n\'a pas encore importé ce carnet.</p>'}</div></div>`; App.bindImports(w); return; }
    const f = document.createElement("iframe");
    f.title = App.cur.title; f.className = "mod-frame";
    f.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals");
    f.setAttribute("referrerpolicy", "no-referrer");
    f.src = "module.html";
    w.innerHTML = ""; w.appendChild(f); App.frame = f;
    App.frameHtml = html;
  },
  postFrame(m) { if (App.frame && App.frame.contentWindow) App.frame.contentWindow.postMessage(m, "*"); },
  onFrameMessage(e) {
    if (!App.frame || e.source !== App.frame.contentWindow || !e.data || typeof e.data.mtb !== "string") return;
    const m = e.data;
    if (m.mtb === "ready") {
      const data = {}; Object.keys(MTBSync.KEY_CAT).forEach(k => { const v = App.sync.get(k); if (v !== undefined) data[k] = v; });
      App.postFrame({ mtb: "boot", html: App.frameHtml, boot: { uid: App.user.id, trip: App.cur.id, data, readonly: App.member.role === "viewer", theme: Theme.get() } });
    } else if (m.mtb === "set" && typeof m.key === "string" && MTBSync.KEY_CAT[m.key]) {
      if (JSON.stringify(m.v || null).length > 3e6) return;
      if (!App.sync.set(m.key, m.v)) { if (!App._roToast || Date.now() - App._roToast > 4000) { App._roToast = Date.now(); toast("Lecture seule : modification non enregistrée"); } App.postFrame({ mtb: "remote", key: m.key, v: App.sync.get(m.key) }); }
    } else if (m.mtb === "download" && typeof m.data === "string" && m.data.length < 2e7) {
      downloadBlob(new Blob([m.data], { type: "application/json" }), String(m.filename || "sauvegarde.json").replace(/[^\w.\- ]/g, "").slice(0, 80) || "sauvegarde.json");
    }
  },
  bindImports(root) {
  },
  /* Import ou mise à jour du fichier d'un carnet sur mesure : seule la mise en page change, les données restent. */
  async importModule(f) {
    if (!f || !App.cur) return;
    if (f.size > 3.9e6) return toast("Fichier trop lourd");
    const html = await f.text();
    if (!/^\s*<!doctype html/i.test(html) || !html.includes("MTB-MODULE")) return toast("Ce fichier n'est pas un carnet compatible");
    const id = App.cur.id;
    App.importing = true; toast("Envoi du carnet… garde la page ouverte");
    try { await Backend.Module.set(id, html); }
    catch (e) { App.importing = false; App.moduleErr = "Import refusé : " + ((e && e.message) || e); toast(App.moduleErr); return; }
    App.importing = false;
    await IDB.set("module:" + id, { html }).catch(() => {});
    toast("Carnet mis à jour"); App.frame = null; App.page = "carnet"; App.render();
  },
  /* Import d'une sauvegarde : seules les rubriques connues, avec le bon type, sont acceptées. */
  async importBackup(file) {
    try {
      if (file.size > 5e6) throw new Error("Fichier trop lourd (5 Mo max).");
      let d; try { d = JSON.parse(await file.text()); } catch (e) { throw new Error("Fichier illisible : ce n'est pas une sauvegarde JSON."); }
      const out = validateBackup(d, App.defaults());
      let n = 0, skipped = 0;
      Object.entries(out).forEach(([k, v]) => { if (App.sync.set(k, v)) n++; else skipped++; });
      await App.sync.flush(); App.buildS(); App.frame = null; App.render();
      toast(`Sauvegarde importée : ${n} rubrique${n > 1 ? "s" : ""}${skipped ? `, ${skipped} ignorée${skipped > 1 ? "s" : ""} (droits)` : ""}`);
    } catch (e) { toast(e.message); }
  },

  /* ---------- écrans ---------- */
  viewConfig() {
    return `<div class="auth"><div class="auth-card"><h1>My Travel Book</h1><div class="alert warn"><div><b>Configuration manquante</b>Colle la configuration de ton projet Firebase (Paramètres du projet &gt; Vos applications) dans le fichier <code>config.js</code>.</div></div></div></div>`;
  },
  viewAuth(mode, msg) {
    const brand = `<div class="auth-brand"><span class="logo">${ic("book")}</span><div><b>My Travel Book</b><small>Tes carnets de voyage, privés et partageables</small></div></div>`;
    const err = msg ? `<div class="alert ${msg.ok ? "ok" : "crit"}" role="alert"><div>${esc(msg.t)}${msg.resend ? ` <button class="btn sm" data-act="resend">Renvoyer l'e-mail de vérification</button>` : ""}</div></div>` : "";
    const google = `<button class="btn google" data-act="google">${ic("google")}Continuer avec Google</button><div class="or"><span>ou</span></div>`;
    const sos = SOS.listLocal().length ? `<button class="btn ghost sm" data-act="sos-local">${ic("sos")}Mode urgence hors ligne</button>` : "";
    const f = {
      login: `<h1>Connexion</h1>${err}${google}<form class="stack" data-act="login" novalidate><label>E-mail<input class="inp" type="email" name="email" autocomplete="email" required></label><label>Mot de passe<input class="inp" type="password" name="password" autocomplete="current-password" required></label><button class="btn pri" type="submit">Se connecter</button></form>
        <div class="row small"><button class="linkish" data-act="to-forgot">Mot de passe oublié ?</button><span class="spacer"></span><button class="linkish" data-act="to-signup">Créer un compte</button></div>${sos}`,
      signup: `<h1>Créer un compte</h1>${err}${google}<form class="stack" data-act="signup" novalidate><label>Prénom ou nom<input class="inp" name="name" autocomplete="name" maxlength="80" required></label><label>E-mail<input class="inp" type="email" name="email" autocomplete="email" required></label><label>Mot de passe (8 caractères minimum)<input class="inp" type="password" name="password" autocomplete="new-password" minlength="8" required></label><label>Confirme le mot de passe<input class="inp" type="password" name="password2" autocomplete="new-password" required></label><button class="btn pri" type="submit">Créer mon compte</button></form>
        <p class="small muted">Un e-mail de vérification t'est envoyé. Tes carnets restent privés : personne ne les voit sans ton invitation.</p><button class="linkish small" data-act="to-login">J'ai déjà un compte</button>`,
      forgot: `<h1>Mot de passe oublié</h1><p class="small muted" style="margin:0">Tu vas recevoir un lien pour choisir un nouveau mot de passe, puis tu reviendras te connecter ici.</p>${err}<form class="stack" data-act="forgot" novalidate><label>E-mail du compte<input class="inp" type="email" name="email" autocomplete="email" required></label><button class="btn pri" type="submit">Recevoir un lien</button></form><button class="linkish small" data-act="to-login">Retour à la connexion</button>`,
    }[mode];
    App.authMode = mode;
    return `<main class="auth"><div class="auth-theme">${Theme.button()}</div><div class="auth-card">${brand}${f}</div></main>`;
  },
  viewList() {
    const name = (App.profile && App.profile.display_name) || App.user.email || "";
    const card = t => `<a class="trip-card" href="#/t/${t.id}" data-swipe data-carnet-theme="${esc(t.theme || "neutre")}"><span class="trip-band"></span><div class="trip-top"><span class="pill ${t._role === "owner" ? "p-ok" : "p-mut"}">${roleName(t._role)}</span>${t.template === "sur_mesure" ? '<span class="pill p-mut">Sur mesure</span>' : ""}${t._req ? `<span class="pill p-warn">${t._req} demande${t._req > 1 ? "s" : ""}</span>` : ""}</div><h2>${esc(t.title)}</h2><p class="small muted">${t.start_date ? `${fDY(t.start_date)} → ${fDY(t.end_date)}` : "Dates à définir"}</p>${t.start_date && daysBetween(today(), t.start_date) > 0 ? `<p class="small"><b>J-${daysBetween(today(), t.start_date)}</b></p>` : ""}<button type="button" hidden data-del-trip="${t.id}" aria-label="${t._role === "owner" ? "Supprimer" : "Quitter"} ${esc(t.title)}"></button></a>`;
    return `<div class="shell-top"><div class="auth-brand"><span class="logo">${ic("book")}</span><b>My Travel Book</b></div><span class="spacer"></span>${Theme.button()}<button class="btn ghost" data-act="sos-local" aria-label="Mode urgence">${ic("sos")}<span class="hide-s">Urgence</span></button><button class="btn" data-act="account">${ic("users")}<span class="hide-s">${esc(name)}</span></button></div>
    <main class="page list-page">${!navigator.onLine ? `<div class="alert warn"><div><b>Hors ligne</b>Carnets déjà ouverts sur cet appareil.</div></div>` : ""}
      <div class="ph"><div><h1>Mes carnets</h1><p>Privés par défaut. Partage un carnet depuis sa rubrique Partage.</p></div><div class="row">${navigator.onLine ? `<button class="btn" data-act="discover">${ic("users")}Découvrir</button><button class="btn pri" data-act="new-trip">${ic("plus")}Nouveau carnet</button>` : ""}</div></div>
      ${Prompts.view()}
      ${App.trips.length ? `<p class="small muted swipe-tip">Sur téléphone : glisse un carnet vers la gauche pour le supprimer.</p>` : ""}
      <div class="grid g3">${App.trips.map(card).join("") || '<div class="card"><p class="small muted" style="margin:0">Aucun carnet pour l\'instant.</p></div>'}</div>
      ${Community.followedHtml()}
      ${App.trips.some(t => t._role === "owner") ? `<details class="card"><summary class="small"><b>Gérer un carnet</b> (renommer, dates, thème, supprimer)</summary><div class="stack" style="margin-top:10px">${App.trips.filter(t => t._role === "owner").map(t => `<div class="row"><span style="flex:1">${esc(t.title)}</span><button class="btn sm" data-act="edit-trip" data-id="${t.id}">${ic("edit")}Modifier</button><button class="btn sm danger" data-act="del-trip" data-id="${t.id}">${ic("del")}Supprimer</button></div>`).join("")}</div></details>` : ""}
    </main>`;
  },
  viewTrip() {
    const t = App.cur;
    return `<div class="app" data-carnet-theme="${esc(t.theme || "neutre")}">
      <aside class="side" aria-label="Navigation du carnet">
        <a class="btn ghost sm" href="${t._guest ? "#/decouvrir" : "#/"}">${ic("back")}${t._guest ? "Découvrir" : "Mes carnets"}</a>
        <div class="brand"><span class="logo">${ic("book")}</span><div><b>${esc(t.title)}</b><small>${t.start_date ? `${fD(t.start_date)} → ${fD(t.end_date)}` : roleName(App.member.role)}</small></div></div>
        <nav id="nav"></nav>
        <div class="sync"><div id="sync-state"><span class="dot"></span>Chargement…</div>${t._guest ? "" : t.template === "standard" && App.canWrite("expenses") ? `<label class="btn sm ghost">Importer une sauvegarde<input type="file" accept=".json,application/json" data-bak hidden></label><button class="btn sm ghost" data-act="export">Exporter (.json)</button>` : `${t.template === "sur_mesure" && App.member && App.member.role === "owner" ? `<label class="btn sm ghost">Mettre à jour le carnet (.html)<input type="file" accept=".html,text/html" data-mod hidden></label>` : ""}<button class="btn sm ghost" data-act="export">Exporter (.json)</button>`}</div>
      </aside>
      <div class="main">
        <header class="top"><button class="btn menu-btn" data-act="menu" aria-label="Ouvrir le menu">${ic("menu")}</button><b class="top-title">${esc(t.title)}</b><span class="spacer"></span>${Theme.button()}${t._guest ? "" : `<button class="btn sos-btn" data-act="go-sos">${ic("sos")}Urgence</button>`}</header>
        <div id="ro-banner" class="ro-banner" hidden></div>
        <main class="page" id="page"></main>
        <div id="frame-wrap" class="frame-wrap" hidden></div>
      </div></div>`;
  },
  viewSosLocal() {
    const list = SOS.listLocal();
    return `<main class="page sos-page"><div class="row"><button class="btn" data-act="sos-back">${ic("back")}Retour</button><h1 style="margin:0">Mode urgence</h1></div>
      ${list.length ? list.map(x => `<div class="card stack"><b>${esc(x.trip)}</b>${x.enc ? `<div class="row"><input class="inp" type="password" inputmode="numeric" autocomplete="off" placeholder="Code" data-pin="${esc(x.k)}" aria-label="Code de ${esc(x.trip)}"><button class="btn pri" data-act="sos-open" data-k="${esc(x.k)}">Ouvrir</button></div>` : `<button class="btn pri" data-act="sos-open" data-k="${esc(x.k)}">Ouvrir</button>`}</div>`).join("") : '<div class="card"><p class="small">Aucune fiche d\'urgence n\'est enregistrée sur cet appareil. Prépare-la depuis un carnet (rubrique Mode urgence).</p></div>'}
      <div id="sos-out"></div></main>`;
  },

  /* ---------- actions ---------- */
  actions: {
    async login(e, f) {
      const d = new FormData(f), email = String(d.get("email")).trim(), pw = String(d.get("password"));
      App.busy(f, true);
      try { await Backend.Auth.signIn(email, pw); }
      catch (err) { App.busy(f, false); App.lastCreds = { email, pw }; App.screen(App.viewAuth("login", { t: authMsg(err), resend: err.code === "mtb/not-verified" })); }
    },
    async signup(e, f) {
      const d = new FormData(f), email = String(d.get("email")).trim(), pw = String(d.get("password")), name = String(d.get("name")).trim().slice(0, 80);
      const bad = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? "Adresse e-mail invalide." : pw.length < 8 ? "Mot de passe : 8 caractères minimum." : !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? "Mot de passe : mélange lettres et chiffres." : pw !== d.get("password2") ? "Les deux mots de passe sont différents." : !name ? "Indique ton prénom ou ton nom." : null;
      if (bad) return App.screen(App.viewAuth("signup", { t: bad }));
      App.busy(f, true);
      App.pendingMsg = { ok: true, t: `Vérifie ta boîte mail (${email}) et clique sur le lien pour activer ton compte. Pense aux courriers indésirables.`, resend: true };
      try { await Backend.Auth.signUp(name, email, pw); App.lastCreds = { email, pw }; App.screen(App.viewAuth("login", App.pendingMsg)); App.pendingMsg = null; }
      catch (err) { App.pendingMsg = null; App.screen(App.viewAuth("signup", { t: authMsg(err) })); }
    },
    async resend() { const c = App.lastCreds; if (!c) return toast("Connecte-toi d'abord une fois"); try { await Backend.Auth.resend(c.email, c.pw); toast("E-mail de vérification renvoyé"); } catch (err) { toast(authMsg(err)); } },
    async forgot(e, f) {
      const email = String(new FormData(f).get("email")).trim(); App.busy(f, true);
      try { await Backend.Auth.reset(email); } catch (err) { if (!/user-not-found|invalid-email/.test(err.code || "")) { App.busy(f, false); return App.screen(App.viewAuth("forgot", { t: authMsg(err) })); } }
      App.screen(App.viewAuth("forgot", { ok: true, t: "Si un compte existe avec cette adresse, un lien de réinitialisation vient d'être envoyé." }));
    },
    async google() { try { await Backend.Auth.google(); } catch (err) { if (!/popup-closed|cancelled-popup/.test(err.code || "")) App.screen(App.viewAuth(App.authMode || "login", { t: authMsg(err) })); } },
    "to-login": () => App.screen(App.viewAuth("login")), "to-signup": () => App.screen(App.viewAuth("signup")), "to-forgot": () => App.screen(App.viewAuth("forgot")),
    "sos-local": () => { location.hash = "#urgence"; App.screen(App.viewSosLocal()); },
    "sos-back": () => { location.hash = App.user ? "#/" : ""; if (App.user) App.route(); else App.screen(App.viewAuth("login")); },
    async "sos-open"(e, b) {
      const k = b.dataset.k, pinEl = $(`[data-pin="${CSS.escape(k)}"]`);
      try { const snap = await SOS.openLocal(k, pinEl ? pinEl.value : null); const out = $("#sos-out"); out.innerHTML = SOS.render(snap); SOS.bindView(out, snap); out.scrollIntoView({ behavior: "smooth" }); }
      catch (x) { toast("Code incorrect"); }
    },
    "new-trip": () => openForm("Nouveau carnet", [{ k: "title", l: "Nom du voyage", full: true, req: true, max: 120 }, { k: "start_date", l: "Début", t: "date" }, { k: "end_date", l: "Fin", t: "date" },
      { k: "template", l: "Type", t: "select", full: true, o: [["standard", "Carnet standard (planning, budget, checklist…)"], ["sur_mesure", "Carnet sur mesure (importer un fichier de carnet)"]] },
      { k: "theme", l: "Thème du carnet", t: "select", full: true, o: THEMES.map(x => [x[0], x[1]]) }], { template: "standard", theme: "neutre" }, async v => {
      if (v.start_date && v.end_date && v.end_date < v.start_date) throw new Error("La fin est avant le début.");
      const id = await Backend.Trips.create(App.user, v);
      await App.loadTrips(); location.hash = "#/t/" + id;
    }, null, { ok: "Créer" }),
    "edit-trip": (e, b) => {
      const t = App.trips.find(x => x.id === b.dataset.id);
      openForm("Modifier le carnet", [{ k: "title", l: "Nom", full: true, req: true, max: 120 }, { k: "start_date", l: "Début", t: "date" }, { k: "end_date", l: "Fin", t: "date" },
        { k: "theme", l: "Thème du carnet", t: "select", full: true, o: THEMES.map(x => [x[0], x[1]]) }], Object.assign({ theme: "neutre" }, t), async v => {
        if (v.start_date && v.end_date && v.end_date < v.start_date) throw new Error("La fin est avant le début.");
        await Backend.Trips.update(t.id, { title: v.title, start_date: v.start_date || null, end_date: v.end_date || null, theme: v.theme });
        Community.syncPublic(Object.assign({}, t, { title: v.title, start_date: v.start_date || null, end_date: v.end_date || null, theme: v.theme })).catch(() => {});
        await App.loadTrips(); App.route();
      }, () => App.deleteTrip(t));
    },
    "del-trip": (e, b) => confirmInline(b, "Confirmer", () => App.deleteTrip(App.trips.find(x => x.id === b.dataset.id))),
    theme: () => { Theme.cycle(); },
    "mod-retry": () => { App.frame = null; App.render(); },
    account: () => {
      const bg = openForm("Mon compte", [{ k: "display_name", l: "Nom affiché", full: true, max: 80 }], { display_name: (App.profile && App.profile.display_name) || "" }, async v => {
        await Backend.Auth.setName(v.display_name); App.user.name = v.display_name; App.profile.display_name = v.display_name; App.route();
      }, null, { intro: `${esc(App.user.email || "")}<div class="row" style="margin-top:10px"><button type="button" class="btn" id="lo1">${ic("out")}Se déconnecter</button><button type="button" class="btn danger" id="lo3">Se déconnecter et effacer cet appareil</button></div>` });
      $("#lo1", bg).onclick = () => App.logout("local");
      $("#lo3", bg).onclick = () => App.logout("local", true);
    },
    menu: () => { const sd = $(".side"); if (sd) sd.classList.toggle("open"); },
    "go-sos": () => App.go("urgence"),
    export: () => { const data = JSON.stringify(Object.fromEntries(Object.keys(MTBSync.KEY_CAT).filter(k => App.sync.get(k) !== undefined).map(k => [k, App.sync.get(k)])), null, 1); downloadBlob(new Blob([data], { type: "application/json" }), `${App.cur.title.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60)} sauvegarde ${today()}.json`); }
  },
  async deleteTrip(t) {
    if (!t) return;
    try {
      if (t._role === "owner") { toast("Suppression…"); await Backend.Trips.remove(t.id, Object.keys(t.members || {})); }
      else await Backend.Members.remove(t.id, App.user.id);
    } catch (e) { toast((t._role === "owner" ? "Suppression" : "Départ") + " refusé : " + (e.code === "unavailable" ? "pas de connexion" : (e.code || e.message))); return; }
    await IDB.del("module:" + t.id).catch(() => {});
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.includes(t.id)) localStorage.removeItem(k); }
    App.trips = App.trips.filter(x => x.id !== t.id);
    await App.loadTrips(); if (location.hash.includes(t.id)) location.hash = "#/"; App.route();
    toast(t._role === "owner" ? "Carnet supprimé" : "Tu as quitté le carnet");
  },
  busy(f, on) { $$("button,input", f).forEach(x => x.disabled = on); },
  async logout(scope, wipe) {
    $$(".modal-bg").forEach(x => x.remove());
    if (App.sync && App.sync.dirty.size && !confirm("Des modifications ne sont pas encore envoyées. Se déconnecter quand même ?")) return;
    App.closeTrip();
    await Backend.Auth.signOut().catch(() => {});
    if (wipe) {
      for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith("mtb")) localStorage.removeItem(k); }
      const keys = await IDB.keys().catch(() => []); for (const k of keys) await IDB.del(k);
      if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); }
      toast("Données effacées de cet appareil");
    }
    location.hash = ""; if (!App.user) App.screen(App.viewAuth("login"));
  }
};

/* Contrôle d'une sauvegarde importée : rubriques connues, types attendus, taille raisonnable. */
function validateBackup(d, defaults) {
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("Sauvegarde invalide.");
  const out = {};
  const typeOf = v => Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
  const EXPECT = { days: "array", modifs: "array", placeState: "object", expenses: "array", settings: "object", lodging: "array", transport: "array", todo: "array", packing: "array", docs: "array", notes: "string", wishlist: "array", customPlaces: "array", stampState: "object", shopState: "object", appState: "object", log: "array" };
  const clean = v => JSON.parse(JSON.stringify(v, (k, x) => (k === "__proto__" || k === "constructor" || k === "prototype") ? undefined : x));
  Object.keys(EXPECT).forEach(k => {
    if (!(k in d)) return;
    const v = d[k];
    if (typeOf(v) !== EXPECT[k] && !(k in defaults && typeOf(defaults[k]) === typeOf(v))) throw new Error(`Rubrique « ${k} » au mauvais format.`);
    if (Array.isArray(v) && v.some(x => x === null || typeof x !== "object")) { if (k !== "modifs") throw new Error(`Rubrique « ${k} » : éléments invalides.`); }
    if (JSON.stringify(v).length > 2.5e6) throw new Error(`Rubrique « ${k} » trop volumineuse.`);
    out[k] = clean(v);
  });
  if (!Object.keys(out).length) throw new Error("Aucune rubrique reconnue dans ce fichier.");
  return out;
}

Object.assign(App.actions, COMMUNITY_ACTIONS);
window.addEventListener("message", e => App.onFrameMessage(e));
document.addEventListener("click", e => { const b = e.target.closest("[data-del-trip]"); if (!b) return; e.preventDefault(); e.stopPropagation(); App.deleteTrip(App.trips.find(x => x.id === b.dataset.delTrip)); }, true);
document.addEventListener("focusout", () => setTimeout(() => { if (App.pendingRender && !$(".modal-bg") && !(document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName))) App.render(); }, 50));
document.addEventListener("change", e => {
  if (e.target.matches("[data-bak]")) { const f = e.target.files[0]; if (f) App.importBackup(f); }
  if (e.target.matches("[data-mod]")) { const f = e.target.files[0]; e.target.value = ""; if (f) App.importModule(f); }
});
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
App.init();
