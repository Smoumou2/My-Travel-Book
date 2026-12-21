/* My Travel Book — accès à Firebase (Auth + Firestore, plan gratuit Spark). */
"use strict";
const Backend = (() => {
  const CFG = window.MTB_CONFIG || {};
  let fb = null, auth = null, db = null;
  const CHUNK = 900000;          // octets par morceau de fichier (limite Firestore : 1 Mo par document)
  const MOD_CHUNK = 300000;      // caractères par morceau du code d'un carnet sur mesure
  const now = () => firebase.firestore.FieldValue.serverTimestamp();
  const lower = s => String(s || "").trim().toLowerCase();
  const trips = () => db.collection("trips");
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
      await ref.set({ title: v.title, template: v.template, start_date: v.start_date || null, end_date: v.end_date || null, owner_id: u.id,
        members: { [u.id]: { role: "owner", cats: [], name: (u.name || u.email.split("@")[0]).slice(0, 80), email: u.email } }, memberIds: [u.id], created_at: Date.now() });
      return ref.id;
    },
    update: (id, patch) => trips().doc(id).update(patch),
    /* Suppression complète : Firestore n'efface pas les sous-collections tout seul. */
    async remove(id) {
      const ref = trips().doc(id);
      for (const sub of ["sections", "invites", "sos", "module"]) { const s = await ref.collection(sub).get(); for (const d of s.docs) await d.ref.delete().catch(() => {}); }
      const v = await ref.collection("vault").get();
      for (const d of v.docs) { const c = await d.ref.collection("chunks").get(); for (const x of c.docs) await x.ref.delete(); await d.ref.delete(); }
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

  const Vault = {
    col: t => trips().doc(t).collection("vault"),
    async list(t, uid, isOwner, canCoffre) {
      // Les règles ne filtrent pas : on demande uniquement ce qui est autorisé.
      const q = [];
      if (isOwner) q.push(Vault.col(t).get());
      else { q.push(Vault.col(t).where("owner_id", "==", uid).get()); if (canCoffre) q.push(Vault.col(t).where("shared", "==", true).get()); }
      const res = await Promise.all(q), map = new Map();
      res.forEach(s => s.docs.forEach(d => map.set(d.id, Object.assign({ id: d.id }, d.data()))));
      return [...map.values()].filter(d => d.complete).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    },
    async upload(t, uid, meta, file, onProgress) {
      const ref = Vault.col(t).doc(), n = Math.ceil(file.size / CHUNK);
      await ref.set(Object.assign({}, meta, { owner_id: uid, size: file.size, chunks: n, complete: false, created_at: Date.now() }));
      try {
        for (let i = 0; i < n; i++) {
          const buf = new Uint8Array(await file.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
          await ref.collection("chunks").doc(String(i)).set({ b: firebase.firestore.Blob.fromUint8Array(buf) });
          if (onProgress) onProgress((i + 1) / n);
        }
        await ref.update({ complete: true });
      } catch (e) { await Vault.remove(t, { id: ref.id, chunks: n }).catch(() => {}); throw e; }
      const s = await ref.get(); return Object.assign({ id: ref.id }, s.data());
    },
    async download(t, d) {
      const parts = [];
      for (let i = 0; i < d.chunks; i++) { const s = await Vault.col(t).doc(d.id).collection("chunks").doc(String(i)).get(); if (!s.exists) throw new Error("Fichier incomplet"); parts.push(s.data().b.toUint8Array()); }
      return new Blob(parts, { type: d.mime });
    },
    update: (t, id, patch) => Vault.col(t).doc(id).update(patch),
    async remove(t, d) { for (let i = 0; i < (d.chunks || 12); i++) await Vault.col(t).doc(d.id).collection("chunks").doc(String(i)).delete().catch(() => {}); await Vault.col(t).doc(d.id).delete(); }
  };

  const Sos = {
    ref: (t, uid) => trips().doc(t).collection("sos").doc(uid),
    async get(t, uid) { const s = await Sos.ref(t, uid).get(); return s.exists ? JSON.parse(s.data().json) : null; },
    set: (t, uid, data) => Sos.ref(t, uid).set({ json: JSON.stringify(data), updated_at: Date.now() })
  };

  const Module = {
    async get(t) {
      const s = await trips().doc(t).collection("module").get();
      if (s.empty) return null;
      const parts = s.docs.map(d => d.data()).filter(x => typeof x.s === "string");
      const n = parts[0].n; if (parts.length < n) return null;
      return s.docs.sort((a, b) => +a.id - +b.id).slice(0, n).map(d => d.data().s).join("");
    },
    async set(t, html) {
      const col = trips().doc(t).collection("module"), n = Math.ceil(html.length / MOD_CHUNK);
      const old = await col.get(); for (const d of old.docs) if (+d.id >= n) await d.ref.delete();
      for (let i = 0; i < n; i++) await col.doc(String(i)).set({ s: html.slice(i * MOD_CHUNK, (i + 1) * MOD_CHUNK), n });
    }
  };

  return { init, Auth, Trips, Sections, Invites, Members, Vault, Sos, Module, get ready() { return !!fb; } };
})();
