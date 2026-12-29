/* My Travel Book — carnets publics (« Découvrir »), carnets suivis, lien d'invitation et demandes d'accès. */
"use strict";
const PUB_CATS = [["planning", "Planning"], ["checklist", "Checklist"], ["decouvertes", "Découvertes (carnet sur mesure)"], ["notes", "Notes"], ["budget", "Budget"], ["reservations", "Réservations"]];
const catLabel = c => ((PUB_CATS.find(x => x[0] === c) || [, c])[1]);

const Community = {
  pubs: [], err: null, join: null, reqs: [], link: null, pub: null,

  /* ---------- liens ---------- */
  joinUrl: id => `${location.origin}${location.pathname}#/join/${id}`,
  async copy(text, ok) {
    try { await navigator.clipboard.writeText(text); toast(ok || "Lien copié"); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(ok || "Lien copié"); } catch (x) { toast(text); } ta.remove(); }
  },
  top(title) {
    return `<div class="shell-top"><a class="btn ghost" href="#/">${ic("back")}<span>Mes carnets</span></a><b class="top-title">${esc(title)}</b><span class="spacer"></span>${Theme.button()}</div>`;
  },

  /* ---------- Découvrir ---------- */
  async showDiscover() {
    App.screen(Community.viewDiscover(true));
    if (!navigator.onLine) return;
    try { Community.pubs = await Backend.Public.list(); Community.err = null; } catch (e) { Community.err = "Liste indisponible : " + (e.code || e.message); }
    if (location.hash === "#/decouvrir") App.screen(Community.viewDiscover());
  },
  pubCard(p) {
    const mine = p.owner_id === App.user.id, member = App.trips.some(t => t.id === p.id), fol = (App.follows || []).includes(p.id);
    const q = `${p.title} ${p.owner_name} ${p.summary || ""}`.toLowerCase();
    return `<div class="trip-card pub-card" data-carnet-theme="${esc(p.theme || "neutre")}" data-q="${esc(q)}"><span class="trip-band"></span>
      <div class="trip-top"><span class="pill p-ok">Public</span>${p.template === "sur_mesure" ? '<span class="pill p-mut">Sur mesure</span>' : ""}${mine ? '<span class="pill p-mut">Le tien</span>' : member ? '<span class="pill p-mut">Membre</span>' : ""}</div>
      <h2>${esc(p.title)}</h2>
      <p class="small muted">${p.start_date ? `${fDY(p.start_date)} → ${fDY(p.end_date)} · ` : ""}par ${esc(p.owner_name || "un voyageur")}</p>
      ${p.summary ? `<p class="small">${esc(p.summary)}</p>` : ""}
      <p class="small muted">Rubriques visibles : ${(p.cats || []).map(catLabel).map(esc).join(", ") || "aucune"}</p>
      <div class="row" style="margin-top:auto"><a class="btn sm pri" href="#/t/${p.id}">${ic("book")}Voir</a>${mine || member ? "" : `<button class="btn sm ${fol ? "" : "ghost"}" data-act="follow" data-id="${p.id}" aria-pressed="${fol}">${fol ? `${ic("check")}Suivi` : `${ic("plus")}Suivre`}</button>`}</div></div>`;
  },
  viewDiscover(loading) {
    return `${Community.top("Découvrir")}<main class="page list-page">
      <div class="ph"><div><h1>Découvrir</h1><p>Carnets que leurs auteurs ont rendus publics. Suis-en un pour le retrouver dans « Mes carnets », ou demande à y participer.</p></div></div>
      ${!navigator.onLine ? '<div class="alert warn"><div><b>Hors ligne</b>Connecte-toi à Internet pour voir les carnets publics.</div></div>' : ""}
      ${Community.err ? `<div class="alert crit" role="alert"><div>${esc(Community.err)}</div></div>` : ""}
      <label class="pub-search"><span class="sr">Rechercher un carnet</span><input class="inp" type="search" data-pub-search placeholder="Rechercher : pays, ville, auteur…" autocomplete="off"></label>
      <div class="grid g3" id="pub-list">${loading ? '<p class="small muted">Chargement…</p>' : (Community.pubs.map(p => Community.pubCard(p)).join("") || '<div class="card"><p class="small muted" style="margin:0">Aucun carnet public pour l\'instant.</p></div>')}</div>
      <p class="small muted" id="pub-none" hidden>Aucun carnet ne correspond.</p></main>`;
  },

  /* ---------- carnets suivis ---------- */
  async loadFollows() {
    App.follows = await Backend.Follows.get(App.user.id);
    const got = await Promise.all(App.follows.map(id => Backend.Public.get(id).catch(() => null)));
    App.followed = got.filter(Boolean).filter(p => !App.trips.some(t => t.id === p.id));
    localStorage.setItem("mtb:follows:" + App.user.id, JSON.stringify(App.followed));
  },
  followedHtml() {
    const list = App.followed || [];
    if (!list.length) return "";
    return `<h2 class="list-h">Carnets suivis</h2><div class="grid g3">${list.map(p => `<a class="trip-card" href="#/t/${p.id}" data-swipe data-carnet-theme="${esc(p.theme || "neutre")}"><span class="trip-band"></span><div class="trip-top"><span class="pill p-mut">Suivi</span><span class="pill p-mut">Lecture seule</span></div><h2>${esc(p.title)}</h2><p class="small muted">${p.start_date ? `${fDY(p.start_date)} → ${fDY(p.end_date)} · ` : ""}par ${esc(p.owner_name || "un voyageur")}</p><button type="button" hidden data-del-follow="${p.id}" aria-label="Ne plus suivre ${esc(p.title)}"></button></a>`).join("")}</div>`;
  },
  async toggleFollow(id, force) {
    const cur = App.follows || [], has = cur.includes(id);
    if (force === has) return;
    const next = has ? cur.filter(x => x !== id) : [...cur, id];
    try { await Backend.Follows.set(App.user.id, next); } catch (e) { toast("Action refusée : " + (e.code || e.message)); return; }
    App.follows = next;
    if (has) App.followed = (App.followed || []).filter(x => x.id !== id);
    else { const p = Community.pubs.find(x => x.id === id) || await Backend.Public.get(id).catch(() => null); if (p) App.followed = [...(App.followed || []).filter(x => x.id !== id), p]; }
    localStorage.setItem("mtb:follows:" + App.user.id, JSON.stringify(App.followed || []));
    toast(has ? "Tu ne suis plus ce carnet" : "Carnet suivi : il apparaît dans « Mes carnets »");
    if (location.hash === "#/decouvrir") App.screen(Community.viewDiscover());
    else if (App.cur && App.cur._guest) App.render();
    else App.route();
  },

  /* ---------- page « Demander l'accès » (lien d'invitation) ---------- */
  async showJoin(id) {
    if (App.trips.some(t => t.id === id)) { location.hash = "#/t/" + id; return; }
    Community.join = { id, loading: true };
    App.screen(Community.viewJoin());
    const [l, p, r] = await Promise.all([Backend.Links.get(id).catch(() => null), Backend.Public.get(id).catch(() => null), Backend.Requests.mine(id, App.user.id)]);
    Community.join = { id, l, p, r };
    if (location.hash.startsWith("#/join/" + id)) App.screen(Community.viewJoin());
  },
  viewJoin() {
    const j = Community.join || {}, info = j.l || j.p;
    let body;
    if (j.loading) body = '<p class="small muted">Chargement…</p>';
    else if (!navigator.onLine) body = '<div class="alert warn"><div><b>Hors ligne</b>Connecte-toi à Internet pour demander l\'accès.</div></div>';
    else if (!info) body = '<div class="alert warn"><div><b>Lien inactif</b>Ce lien a été désactivé, ou le carnet n\'existe plus. Demande un nouveau lien à son propriétaire.</div></div>';
    else body = `<h1 style="margin:0">${esc(info.title)}</h1><p class="small muted" style="margin:0">Carnet de ${esc(info.owner_name || "un voyageur")}</p>
      ${j.p && j.p.summary ? `<p class="small">${esc(j.p.summary)}</p>` : ""}
      ${j.p ? `<a class="btn" href="#/t/${j.id}">${ic("book")}Voir le carnet public</a>` : ""}
      ${j.r ? `<div class="alert ok" role="status"><div><b>Demande envoyée</b>${esc(info.owner_name || "Le propriétaire")} doit l'accepter. Le carnet apparaîtra alors dans « Mes carnets ».</div></div><button class="btn danger" data-act="join-cancel" data-id="${j.id}">Annuler ma demande</button>`
        : `<form class="stack" data-act="join-send" data-id="${j.id}"><label>Je souhaite
          <select class="inp" name="role"><option value="viewer">Consulter le carnet (lecteur)</option><option value="editor">Participer et modifier (collaborateur)</option></select></label>
          <label>Message pour ${esc(info.owner_name || "le propriétaire")} (facultatif)<textarea class="inp" name="message" maxlength="400" rows="3" placeholder="Ex. : Salut, c'est Sophie, on part ensemble en février !"></textarea></label>
          <p class="small muted" style="margin:0">Il verra ton nom et ton adresse e-mail (${esc(App.user.email)}).</p>
          <button class="btn pri" type="submit">${ic("users")}Demander l'accès</button></form>`}`;
    return `${Community.top("Rejoindre un carnet")}<main class="page"><div class="card stack" style="max-width:560px;margin:0 auto">${body}</div></main>`;
  },

  /* ---------- rubrique Partage : propriétaire ---------- */
  async loadShare() {
    const id = App.cur.id;
    [Community.reqs, Community.link, Community.pub] = await Promise.all([Backend.Requests.list(id).catch(() => []), Backend.Links.get(id).catch(() => null), Backend.Public.get(id).catch(() => null)]);
    App.cur._req = Community.reqs.length;
  },
  sharePanels() {
    const id = App.cur.id, L = Community.link, P = Community.pub, R = Community.reqs || [];
    const reqs = `<div class="card" id="share-requests"><h2>Demandes d'accès${R.length ? ` <span class="pill p-warn">${R.length}</span>` : ""}</h2>${R.length ? `<div class="stack">${R.map(r => `<div class="todo" style="grid-template-columns:1fr auto"><div><b>${esc(r.name || r.email)}</b> <span class="pill p-mut">${r.role === "editor" ? "veut participer" : "veut consulter"}</span><div class="small muted">${esc(r.email)} · ${new Date(r.created_at).toLocaleDateString("fr-FR")}</div>${r.message ? `<div class="small">« ${esc(r.message)} »</div>` : ""}</div><div class="row" style="gap:4px"><button class="btn sm pri" data-req-accept="${esc(r.uid)}">Accepter</button><button class="btn sm danger" data-req-refuse="${esc(r.uid)}">Refuser</button></div></div>`).join("")}</div>` : '<p class="small muted" style="margin:0">Aucune demande en attente.</p>'}</div>`;
    const link = `<div class="card stack"><h2>Lien d'invitation</h2>${L ? `<p class="small" style="margin:0">Toute personne qui a ce lien peut <b>demander</b> l'accès. Tu acceptes ou refuses chaque demande ici : le carnet reste privé.</p><div class="row"><input class="inp" readonly value="${esc(Community.joinUrl(id))}" aria-label="Lien d'invitation" style="flex:1;min-width:0"><button class="btn pri" data-link-copy>${ic("copy")}Copier</button></div><button class="btn sm danger" data-link-close style="align-self:flex-start">Désactiver le lien</button>`
      : `<p class="small" style="margin:0">Crée un lien à envoyer par message. Les personnes qui l'ouvrent te demandent l'accès, sans que tu aies besoin de leur adresse e-mail.</p><button class="btn" data-link-open style="align-self:flex-start">${ic("plus")}Créer un lien</button>`}</div>`;
    const pub = `<div class="card stack"><h2>Carnet public</h2>${P ? `<div class="alert ok"><div><b>Ce carnet est public</b>Visible dans « Découvrir » par toute personne connectée. Rubriques ouvertes : ${(P.cats || []).map(catLabel).map(esc).join(", ") || "aucune"}.</div></div><div class="row"><button class="btn" data-pub-edit>${ic("edit")}Modifier</button><button class="btn" data-pub-copy>${ic("copy")}Copier le lien</button><button class="btn danger" data-pub-remove>Rendre privé</button></div>`
      : `<p class="small" style="margin:0">Rends ce carnet visible dans « Découvrir ». Les autres pourront le consulter en lecture seule, le suivre et te demander à participer.</p><button class="btn" data-pub-edit style="align-self:flex-start">${ic("users")}Rendre public</button>`}</div>`;
    return reqs + link + pub;
  },
  pubForm() {
    const P = Community.pub, vals = { summary: (P && P.summary) || "" };
    (P ? P.cats : ["planning", "checklist", "decouvertes"]).forEach(c => vals["c_" + c] = true);
    const cats = PUB_CATS.filter(([k]) => App.cur.template === "sur_mesure" || k !== "decouvertes");
    openForm(P ? "Modifier le carnet public" : "Rendre ce carnet public", [...cats.map(([k, l]) => ({ k: "c_" + k, l, t: "checkbox", cb: "Visible par tous" })), { k: "summary", l: "Présentation (facultatif)", t: "textarea", full: true, max: 400 }], vals, async v => {
      const chosen = cats.map(([k]) => k).filter(k => v["c_" + k]);
      if (!chosen.length) throw new Error("Coche au moins une rubrique.");
      try {
        await Backend.Public.set(App.cur.id, { title: App.cur.title, theme: App.cur.theme || "neutre", template: App.cur.template, start_date: App.cur.start_date || null, end_date: App.cur.end_date || null, owner_name: ((App.profile && App.profile.display_name) || App.user.email.split("@")[0]).slice(0, 80), owner_id: App.user.id, cats: chosen, summary: String(v.summary || "").slice(0, 400), updated_at: Date.now() });
      } catch (e) { throw new Error("Publication refusée : " + (e.code || e.message)); }
      await Community.loadShare(); App.render(); toast(P ? "Carnet public mis à jour" : "Carnet publié dans « Découvrir »");
    }, null, { ok: P ? "Enregistrer" : "Publier", intro: `<b>Attention :</b> toute personne connectée verra les rubriques cochées. Ne coche pas Budget ou Réservations s'ils contiennent des numéros de réservation, des adresses ou des montants privés. Le mode urgence, les membres et leurs e-mails ne sont jamais publics.${App.cur.template === "sur_mesure" ? " Pour un carnet sur mesure, le fichier du carnet devient lisible : vérifie qu'il ne contient pas d'informations privées." : ""}` });
  },
  bindShare() {
    const id = App.cur.id;
    $$("[data-req-accept]").forEach(b => b.onclick = () => {
      const r = Community.reqs.find(x => x.uid === b.dataset.reqAccept); if (!r) return;
      const vals = { role: r.role === "editor" ? "editor" : "viewer" };
      ((Community.pub && Community.pub.cats) || ["planning"]).forEach(c => vals["c_" + c] = true);
      openForm("Accepter " + (r.name || r.email), [{ k: "role", l: "Rôle", t: "select", o: ROLES, full: true }, ...Share.catFields()], vals, async v => {
        try { await Backend.Requests.accept(id, r, v.role, Share.pickCats(v)); } catch (e) { throw new Error("Acceptation refusée : " + (e.code || e.message)); }
        await Share.load(); App.render(); toast(`${r.name || r.email} a maintenant accès au carnet`);
      }, null, { ok: "Accepter", intro: `${esc(r.email)}${r.message ? ` : « ${esc(r.message)} »` : ""}` });
    });
    $$("[data-req-refuse]").forEach(b => b.onclick = () => confirmInline(b, "Confirmer", async () => {
      try { await Backend.Requests.remove(id, b.dataset.reqRefuse); } catch (e) { toast("Refus impossible"); return; }
      await Community.loadShare(); App.render(); toast("Demande refusée");
    }));
    const lo = $("[data-link-open]"); if (lo) lo.onclick = async () => {
      try { await Backend.Links.open(id, { title: App.cur.title, owner_name: ((App.profile && App.profile.display_name) || App.user.email.split("@")[0]).slice(0, 80), owner_id: App.user.id, created_at: Date.now() }); } catch (e) { toast("Création refusée : " + (e.code || e.message)); return; }
      await Community.loadShare(); App.render(); Community.copy(Community.joinUrl(id), "Lien créé et copié : envoie-le par message");
    };
    const lc = $("[data-link-copy]"); if (lc) lc.onclick = () => Community.copy(Community.joinUrl(id));
    const lx = $("[data-link-close]"); if (lx) lx.onclick = () => confirmInline(lx, "Confirmer", async () => {
      try { await Backend.Links.close(id); } catch (e) { toast("Action refusée"); return; }
      await Community.loadShare(); App.render(); toast("Lien désactivé : il ne fonctionne plus");
    });
    const pe = $("[data-pub-edit]"); if (pe) pe.onclick = () => Community.pubForm();
    const pc = $("[data-pub-copy]"); if (pc) pc.onclick = () => Community.copy(`${location.origin}${location.pathname}#/t/${id}`);
    const pr = $("[data-pub-remove]"); if (pr) pr.onclick = () => confirmInline(pr, "Confirmer", async () => {
      try { await Backend.Public.remove(id); } catch (e) { toast("Action refusée"); return; }
      await Community.loadShare(); App.render(); toast("Le carnet est de nouveau privé");
    });
  },
  /* Garde la fiche publique à jour quand le propriétaire renomme le carnet ou change ses dates. */
  async syncPublic(t) {
    const P = await Backend.Public.get(t.id).catch(() => null); if (!P) return;
    const { id: _p, ...pd } = P;
    await Backend.Public.set(t.id, Object.assign(pd, { title: t.title, theme: t.theme || "neutre", start_date: t.start_date || null, end_date: t.end_date || null, updated_at: Date.now() })).catch(() => {});
    const L = await Backend.Links.get(t.id).catch(() => null); if (L) { const { id: _l, ...ld } = L; await Backend.Links.open(t.id, Object.assign(ld, { title: t.title })).catch(() => {}); }
  },

  /* ---------- rubrique Partage : visiteur d'un carnet public ---------- */
  guestPanel() {
    const t = App.cur, fol = (App.follows || []).includes(t.id);
    return `${head("Ce carnet public", "")}<div class="card stack"><p style="margin:0">Carnet de <b>${esc(t.owner_name || "un voyageur")}</b>, en lecture seule.</p>${t.summary ? `<p class="small" style="margin:0">${esc(t.summary)}</p>` : ""}
      <p class="small muted" style="margin:0">Rubriques visibles : ${(t._cats || []).map(catLabel).map(esc).join(", ")}.</p>
      <div class="row"><button class="btn ${fol ? "" : "pri"}" data-act="follow" data-id="${t.id}" aria-pressed="${fol}">${fol ? `${ic("check")}Suivi` : `${ic("plus")}Suivre ce carnet`}</button><a class="btn" href="#/join/${t.id}">${ic("users")}Demander à participer</a></div></div>`;
  }
};

const COMMUNITY_ACTIONS = {
  discover: () => { location.hash = "#/decouvrir"; },
  follow: (e, b) => Community.toggleFollow(b.dataset.id),
  async "join-send"(e, f) {
    const d = new FormData(f), id = f.dataset.id;
    App.busy(f, true);
    try {
      await Backend.Requests.create(id, App.user.id, { uid: App.user.id, name: ((App.profile && App.profile.display_name) || App.user.email.split("@")[0]).slice(0, 80), email: App.user.email, role: d.get("role") === "editor" ? "editor" : "viewer", message: String(d.get("message") || "").trim().slice(0, 400), created_at: Date.now() });
    } catch (err) { App.busy(f, false); toast(err.code === "permission-denied" ? "Demande refusée : lien désactivé, ou tu as déjà accès" : "Envoi impossible : " + (err.code || err.message)); return; }
    toast("Demande envoyée"); Community.showJoin(id);
  },
  async "join-cancel"(e, b) {
    try { await Backend.Requests.remove(b.dataset.id, App.user.id); } catch (err) { toast("Annulation impossible"); return; }
    toast("Demande annulée"); Community.showJoin(b.dataset.id);
  }
};

document.addEventListener("input", e => {
  if (!e.target.matches("[data-pub-search]")) return;
  const q = e.target.value.trim().toLowerCase(); let n = 0;
  $$("#pub-list .pub-card").forEach(c => { const on = !q || c.dataset.q.includes(q); c.hidden = !on; if (on) n++; });
  const none = $("#pub-none"); if (none) none.hidden = n > 0 || !q;
});
document.addEventListener("click", e => { const b = e.target.closest("[data-del-follow]"); if (!b) return; e.preventDefault(); e.stopPropagation(); Community.toggleFollow(b.dataset.delFollow, false); }, true);
