/* My Travel Book — accès à Firebase (Auth + Firestore, plan gratuit Spark). */
"use strict";
const Backend = (() => {
  const CFG = window.MTB_CONFIG || {};
  let fb = null, auth = null, db = null;
  const MOD_CHUNK = 300000;      // caractères par morceau du code d'un carnet sur mesure
  const now = () => firebase.firestore.FieldValue.serverTimestamp();
  const lower = s => String(s || "").trim().toLowerCase();
  const trips = () => db.collection("trips");
  const pubs = () => db.collection("public"), links = () => db.collection("joinlinks"), users = () => db.collection("users");
  const fail = (e) => { const err = new Error(e && e.message || String(e)); err.code = e && e.code; throw err; };

  function init() {
    if (!window.firebase || !CFG.firebase || !CFG.firebase.apiKey || /COLLE/.test(CFG.firebase.apiKey)) return false;
    fb = firebase.initializeApp(CFG.firebase);
    auth = firebase.auth(); db = firebase.firestore();
    if (CFG.emulator) { auth.useEmulator(CFG.emulator.auth); db.useEmulator(CFG.emulator.host, CFG.emulator.firestore); }
    auth.languageCode = "fr";
    return true;
  }
  const userObj = u => u ? { id: u.uid, email: lower(u.email), name: u.displayName || "", verified: !!u.emailVerified, google: u.providerData.some(p => p.providerId === "google.com") } : null;
  const actionUrl = () => ({ url: location.origin + location.pathname });

  const Auth = {
    onChange(cb) { return auth.onAuthStateChanged(u => cb(userObj(u))); },
    current: () => userObj(auth.currentUser),
    async signUp(name, email, pw) {
      const c = await auth.createUserWithEmailAndPassword(email, pw);
      await c.user.updateProfile({ displayName: name });
      await c.user.sendEmailVerification(actionUrl());
      await auth.signOut();
    },
    async signIn(email, pw) {
      const c = await auth.signInWithEmailAndPassword(email, pw);
      if (!c.user.emailVerified) { Auth._pending = c.user; await auth.signOut(); const e = new Error("email-not-verified"); e.code = "mtb/not-verified"; throw e; }
      return userObj(c.user);
    },
    /* Renvoie l'e-mail de vérification (reconnexion brève, nécessaire avec Firebase). */
    async resend(email, pw) {
      const c = await auth.signInWithEmailAndPassword(email, pw);
      await c.user.sendEmailVerification(actionUrl()); await auth.signOut();
    },
    reset: email => auth.sendPasswordResetEmail(email, actionUrl()),
    async google() {
      const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      try { await auth.signInWithPopup(p); }
      catch (e) { if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await auth.signInWithRedirect(p); else throw e; }
    },
    async refresh() { if (auth.currentUser) { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); } return userObj(auth.currentUser); },
    setName: async name => { await auth.currentUser.updateProfile({ displayName: name }); },
    signOut: () => auth.signOut()
  };

  const tripOf = (snap, uid) => { const d = snap.data(); const m = (d.members || {})[uid] || {}; return Object.assign({ id: snap.id }, d, { _role: m.role, _cats: m.cats || [] }); };
  const Trips = {
    async listMine(uid) { const s = await trips().where("memberIds", "array-contains", uid).get(); return s.docs.map(d => tripOf(d, uid)); },
    async get(id, uid) { const s = await trips().doc(id).get(); return s.exists ? tripOf(s, uid) : null; },
    async create(u, v) {
      const ref = trips().doc();
      await ref.set({ title: v.title, template: v.template, theme: v.theme || "neutre", start_date: v.start_date || null, end_date: v.end_date || null, owner_id: u.id,
        members: { [u.id]: { role: "owner", cats: [], name: (u.name || u.email.split("@")[0]).slice(0, 80), email: u.email } }, memberIds: [u.id], created_at: Date.now() });
      return ref.id;
    },
    update: (id, patch) => trips().doc(id).update(patch),
    /* Suppression complète : Firestore n'efface pas les sous-collections tout seul. */
    async remove(id, memberIds) {
      const ref = trips().doc(id);
      const wipe = async sub => { try { const s = await ref.collection(sub).get(); await Promise.all(s.docs.map(d => d.ref.delete().catch(() => {}))); } catch (e) { /* sous-collection illisible : ignorée */ } };
      await Promise.all([pubs().doc(id).delete().catch(() => {}), links().doc(id).delete().catch(() => {})]);
      await Promise.all(["sections", "invites", "module", "requests"].map(wipe));
      // Fiches d'urgence : personnelles, donc illisibles même pour le propriétaire. On les supprime par identifiant de membre.
      await Promise.all((memberIds || []).map(u => ref.collection("sos").doc(u).delete().catch(() => {})));
      try { const v = await ref.collection("vault").get(); for (const d of v.docs) { const c = await d.ref.collection("chunks").get().catch(() => ({ docs: [] })); await Promise.all(c.docs.map(x => x.ref.delete().catch(() => {}))); await d.ref.delete().catch(() => {}); } } catch (e) {}
      await ref.delete();
    },
    watch(id, uid, cb) { return trips().doc(id).onSnapshot(s => cb(s.exists ? tripOf(s, uid) : null), () => cb(null)); }
  };

  const Sections = {
    ref: (t, k) => trips().doc(t).collection("sections").doc(k),
    async pull(t, keys) {
      const out = [];
      await Promise.all(keys.map(async k => { try { const s = await Sections.ref(t, k).get(); if (s.exists) out.push({ key: k, data: JSON.parse(s.data().json), version: s.data().version }); } catch (e) { if (e.code !== "permission-denied") throw e; } }));
      return out;
    },
    /* Enregistre avec contrôle de version : renvoie {status:"ok"|"conflict", version, data}. */
    save(t, k, data, base, uid) {
      const ref = Sections.ref(t, k), json = JSON.stringify(data);
      if (json.length > 990000) return Promise.reject(Object.assign(new Error("Rubrique trop volumineuse"), { code: "too-big" }));
      return db.runTransaction(async tx => {
        const s = await tx.get(ref); const v = s.exists ? s.data().version : 0;
        if (v !== (base || 0)) return { status: "conflict", version: v, data: JSON.parse(s.data().json) };
        tx.set(ref, { json, version: v + 1, updated_by: uid, updated_at: Date.now() });
        return { status: "ok", version: v + 1 };
      });
    },
    watch(t, keys, cb) { const subs = keys.map(k => Sections.ref(t, k).onSnapshot({ includeMetadataChanges: false }, s => { if (s.exists && !s.metadata.hasPendingWrites) cb({ key: k, data: JSON.parse(s.data().json), version: s.data().version }); }, () => {})); return () => subs.forEach(f => f()); }
  };

  const Invites = {
    async list(t) { const s = await trips().doc(t).collection("invites").get(); return s.docs.map(d => d.data()); },
    create: (t, title, uid, email, role, cats) => trips().doc(t).collection("invites").doc(lower(email)).set({ email: lower(email), role, cats, invited_by: uid, trip_title: title.slice(0, 120), created_at: Date.now() }),
    remove: (t, email) => trips().doc(t).collection("invites").doc(lower(email)).delete(),
    /* Rejoint les carnets où l'adresse (vérifiée) a été invitée. */
    async acceptMine(u) {
      if (!u.verified) return 0;
      const s = await db.collectionGroup("invites").where("email", "==", u.email).get();
      let n = 0;
      for (const d of s.docs) {
        const inv = d.data(), tref = d.ref.parent.parent;
        try {
          await tref.update({ ["members." + u.id]: { role: inv.role, cats: inv.cats, name: (u.name || u.email.split("@")[0]).slice(0, 80), email: u.email }, memberIds: firebase.firestore.FieldValue.arrayUnion(u.id) });
          n++;
        } catch (e) { /* déjà membre ou invitation retirée */ }
        await d.ref.delete().catch(() => {});
      }
      return n;
    }
  };

  const Members = {
    update: (t, uid, role, cats) => trips().doc(t).update({ ["members." + uid + ".role"]: role, ["members." + uid + ".cats"]: cats }),
    remove: (t, uid) => trips().doc(t).update({ ["members." + uid]: firebase.firestore.FieldValue.delete(), memberIds: firebase.firestore.FieldValue.arrayRemove(uid) })
  };

  const Sos = {
    ref: (t, uid) => trips().doc(t).collection("sos").doc(uid),
    async get(t, uid) { const s = await Sos.ref(t, uid).get(); return s.exists ? JSON.parse(s.data().json) : null; },
    set: (t, uid, data) => Sos.ref(t, uid).set({ json: JSON.stringify(data), updated_at: Date.now() })
  };

  const Module = {
    /* Relit le code complet d'un carnet sur mesure. Erreur claire si des morceaux manquent. */
    async get(t) {
      let s;
      try { s = await trips().doc(t).collection("module").get(); } catch (e) { fail(e); }
      if (s.empty) return null;
      const by = {}; s.docs.forEach(d => { const x = d.data(); if (typeof x.s === "string") by[d.id] = x; });
      if (!by["0"]) { const e = new Error("Le début du carnet est introuvable. Importe à nouveau le fichier .html."); e.code = "mtb/module-broken"; throw e; }
      const n = by["0"].n, out = [];
      for (let i = 0; i < n; i++) {
        const c = by[String(i)];
        if (!c || c.n !== n) { const e = new Error(`Carnet incomplet (${Object.keys(by).length}/${n} morceaux). Importe à nouveau le fichier .html.`); e.code = "mtb/module-broken"; throw e; }
        out.push(c.s);
      }
      return out.join("");
    },
    /* Enregistre le code en une seule opération : soit tout passe, soit rien ne change. */
    async set(t, html, onProgress) {
      const col = trips().doc(t).collection("module"), n = Math.ceil(html.length / MOD_CHUNK);
      let old = []; try { old = (await col.get()).docs; } catch (e) { /* lecture impossible : on écrit quand même */ }
      const batch = db.batch();
      for (let i = 0; i < n; i++) batch.set(col.doc(String(i)), { s: html.slice(i * MOD_CHUNK, (i + 1) * MOD_CHUNK), n });
      old.forEach(d => { if (!(+d.id < n)) batch.delete(d.ref); });
      if (onProgress) onProgress(0.5);
      try { await batch.commit(); } catch (e) { fail(e); }
      const back = await Module.get(t);
      if (back !== html) { const e = new Error("Vérification échouée après l'envoi. Réessaie avec une meilleure connexion."); e.code = "mtb/module-verify"; throw e; }
    }
  };

  /* Fiche publique (vitrine « Découvrir ») : aucune donnée privée, seulement le titre et les rubriques ouvertes. */
  const Public = {
    async list() { const s = await pubs().orderBy("updated_at", "desc").limit(60).get(); return s.docs.map(d => Object.assign({ id: d.id }, d.data())); },
    async get(id) { const s = await pubs().doc(id).get(); return s.exists ? Object.assign({ id }, s.data()) : null; },
    set: (id, d) => pubs().doc(id).set(d),
    remove: id => pubs().doc(id).delete()
  };
  /* Lien d'invitation : il est actif tant que le document existe. */
  const Links = {
    async get(id) { const s = await links().doc(id).get(); return s.exists ? Object.assign({ id }, s.data()) : null; },
    open: (id, d) => links().doc(id).set(d),
    close: id => links().doc(id).delete()
  };
  const Requests = {
    ref: (t, u) => trips().doc(t).collection("requests").doc(u),
    async mine(t, u) { try { const s = await Requests.ref(t, u).get(); return s.exists ? s.data() : null; } catch (e) { return null; } },
    create: (t, u, d) => Requests.ref(t, u).set(d),
    async list(t) { const s = await trips().doc(t).collection("requests").get(); return s.docs.map(d => d.data()).sort((a, b) => a.created_at - b.created_at); },
    remove: (t, u) => Requests.ref(t, u).delete(),
    /* Acceptation : ajout du membre et suppression de la demande en une seule opération. */
    async accept(t, r, role, cats) {
      const b = db.batch();
      b.update(trips().doc(t), { ["members." + r.uid]: { role, cats, name: String(r.name || r.email.split("@")[0]).slice(0, 80), email: r.email }, memberIds: firebase.firestore.FieldValue.arrayUnion(r.uid) });
      b.delete(Requests.ref(t, r.uid));
      await b.commit();
    }
  };
  const Follows = {
    async get(u) { try { const s = await users().doc(u).get(); return s.exists ? (s.data().follows || []) : []; } catch (e) { return []; } },
    set: (u, list) => users().doc(u).set({ follows: [...new Set(list)].slice(0, 100) })
  };

  return { init, Public, Links, Requests, Follows, Auth, Trips, Sections, Invites, Members, Sos, Module, get ready() { return !!fb; } };
})();
