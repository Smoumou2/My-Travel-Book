/* My Travel Book — partage d'un carnet : invitations, rôles, rubriques accessibles, révocation. */
"use strict";
const CATS = [["planning", "Planning"], ["budget", "Budget"], ["reservations", "Réservations"], ["checklist", "Checklist"], ["notes", "Notes"], ["decouvertes", "Découvertes (carnet sur mesure)"]];
const ROLES = [["editor", "Collaborateur (peut modifier)"], ["viewer", "Lecteur (consultation)"]];
const roleName = r => ({ owner: "Propriétaire", editor: "Collaborateur", viewer: "Lecteur" }[r] || r);
const Share = {
  people: [], invites: [],
  async load() {
    if (!navigator.onLine || App.cur._guest) return;
    try { const t = await Backend.Trips.get(App.cur.id, App.user.id); if (t) Object.assign(App.cur, t); } catch (e) {}
    const own = App.member.role === "owner";
    Share.people = Object.entries(App.cur.members || {}).map(([user_id, m]) => ({ user_id, role: m.role, categories: m.cats || [], display_name: m.name, email: own || user_id === App.user.id ? m.email : null }))
      .sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : (a.display_name || "").localeCompare(b.display_name || "")));
    Share.invites = own ? (await Backend.Invites.list(App.cur.id).catch(() => [])).map(i => Object.assign({ id: i.email, categories: i.cats }, i)) : [];
    if (own) await Community.loadShare();
  },
  catFields: sel => CATS.map(([k, l]) => ({ k: "c_" + k, l, t: "checkbox", cb: "Accès" })),
  pickCats: v => CATS.map(([k]) => k).filter(k => v["c_" + k])
};
STD_PAGES.partage = () => {
  const own = App.member.role === "owner";
  if (App.cur._guest) return Community.guestPanel();
  if (!navigator.onLine) return `${head("Partage", "")}<div class="alert warn"><div><b>Hors ligne</b>Le partage nécessite une connexion.</div></div>`;
  return `${head("Partage", own ? "Invite des personnes et choisis ce qu'elles voient." : "Personnes qui ont accès à ce carnet.", own ? `<button class="btn pri" data-invite>${ic("plus")}Inviter</button>` : "")}
  <div class="card"><h2>Membres</h2><div class="stack">${Share.people.map(p => `<div class="todo" style="grid-template-columns:1fr auto"><div><b>${esc(p.display_name || "Membre")}</b>${p.user_id === App.user.id ? " <span class='small muted'>(toi)</span>" : ""} <span class="pill ${p.role === "owner" ? "p-ok" : "p-mut"}">${roleName(p.role)}</span>${p.email ? `<div class="small muted">${esc(p.email)}</div>` : ""}${p.role !== "owner" ? `<div class="small">Rubriques : ${p.categories.length ? p.categories.map(c => esc((CATS.find(x => x[0] === c) || [, c])[1])).join(", ") : "aucune"}</div>` : ""}</div>
    <div class="row" style="gap:4px">${own && p.role !== "owner" ? `<button class="btn sm" data-perm="${p.user_id}">Droits</button><button class="btn sm danger" data-revoke="${p.user_id}">Retirer</button>` : ""}${!own && p.user_id === App.user.id ? `<button class="btn sm danger" data-leave>Quitter ce carnet</button>` : ""}</div></div>`).join("")}</div></div>
  ${own ? Community.sharePanels() : ""}
  ${own ? `<div class="card"><h2>Invitations en attente</h2>${Share.invites.length ? Share.invites.map(i => `<div class="todo" style="grid-template-columns:1fr auto"><div><b>${esc(i.email)}</b> <span class="pill p-mut">${roleName(i.role)}</span><div class="small">Rubriques : ${i.categories.map(c => esc((CATS.find(x => x[0] === c) || [, c])[1])).join(", ") || "aucune"}</div></div><button class="btn sm" data-uninvite="${i.id}">Annuler</button></div>`).join("") : '<p class="small muted">Aucune.</p>'}
    <p class="small muted">La personne doit créer un compte (ou se connecter) avec cette adresse e-mail, vérifiée. Le carnet apparaît alors dans sa liste. Envoie-lui le lien de l'application : <button class="btn sm ghost" data-copy-link>Copier le lien</button></p></div>` : ""}`;
};
STD_BIND.partage = () => {
  if (App.cur._guest) return;
  if (App.member.role === "owner") Community.bindShare();
  const inv = $("[data-invite]"); if (inv) inv.onclick = () => openForm("Inviter une personne", [{ k: "email", l: "Adresse e-mail", t: "email", full: true, req: true }, { k: "role", l: "Rôle", t: "select", o: ROLES, full: true }, ...Share.catFields()],
    { role: "viewer", c_planning: true }, async v => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw new Error("Adresse e-mail invalide.");
      if (v.email.toLowerCase() === (App.user.email || "").toLowerCase()) throw new Error("C'est ton adresse.");
      const em = v.email.toLowerCase();
      if (Share.invites.some(i => i.email === em)) throw new Error("Cette adresse est déjà invitée.");
      if (Share.people.some(p => (p.email || "") === em)) throw new Error("Cette personne est déjà membre.");
      try { await Backend.Invites.create(App.cur.id, App.cur.title, App.user.id, em, v.role, Share.pickCats(v)); } catch (e) { throw new Error("Invitation refusée."); }
      await Share.load(); App.render(); toast("Invitation enregistrée");
    }, null, { ok: "Inviter" });
  $$("[data-perm]").forEach(b => b.onclick = () => {
    const p = Share.people.find(x => x.user_id === b.dataset.perm);
    const vals = { role: p.role }; p.categories.forEach(c => vals["c_" + c] = true);
    openForm("Droits de " + (p.display_name || "ce membre"), [{ k: "role", l: "Rôle", t: "select", o: ROLES, full: true }, ...Share.catFields()], vals, async v => {
      try { await Backend.Members.update(App.cur.id, p.user_id, v.role, Share.pickCats(v)); } catch (e) { throw new Error("Modification refusée."); }
      await Share.load(); App.render(); toast("Droits mis à jour");
    });
  });
  $$("[data-revoke]").forEach(b => b.onclick = () => confirmInline(b, "Confirmer", async () => {
    try { await Backend.Members.remove(App.cur.id, b.dataset.revoke); } catch (e) { toast("Retrait refusé"); return; }
    await Share.load(); App.render(); toast("Accès retiré");
  }));
  $$("[data-uninvite]").forEach(b => b.onclick = async () => { await Backend.Invites.remove(App.cur.id, b.dataset.uninvite).catch(() => toast("Annulation refusée")); await Share.load(); App.render(); });
  const lv = $("[data-leave]"); if (lv) lv.onclick = () => confirmInline(lv, "Confirmer", async () => {
    try { await Backend.Members.remove(App.cur.id, App.user.id); } catch (e) { toast("Impossible de quitter"); return; }
    if (App.sync) App.sync.forget();
    App.closeTrip(true); toast("Tu as quitté le carnet");
  });
  const cl = $("[data-copy-link]"); if (cl) cl.onclick = () => navigator.clipboard.writeText(location.origin + location.pathname).then(() => toast("Lien copié"), () => toast(location.origin));
};
