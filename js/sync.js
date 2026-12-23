/* My Travel Book — synchronisation des rubriques d'un carnet.
   Hors ligne d'abord : tout est gardé sur l'appareil, puis envoyé à Supabase.
   Conflits : fusion à trois voies (base commune, version locale, version distante). */
(function (root) {
  "use strict";
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isObj = v => v && typeof v === "object" && !Array.isArray(v);
  // Clé d'un élément de liste : son id, ou sa date pour les journées du planning.
  const kOf = x => (typeof x.id === "string" ? "i:" + x.id : typeof x.date === "string" ? "d:" + x.date : null);
  const hasIds = a => Array.isArray(a) && a.every(x => isObj(x) && kOf(x));

  /* Fusion à trois voies.
     - Tableaux d'objets avec id : élément par élément (ajouts, suppressions, modifications des deux côtés).
     - Objets : propriété par propriété.
     - Autres valeurs : la modification locale l'emporte, sinon la distante. */
  function merge3(base, local, remote) {
    if (same(local, remote)) return clone(local);
    if (same(local, base)) return clone(remote);
    if (same(remote, base)) return clone(local);
    if (hasIds(local) && hasIds(remote) && (base === undefined || base === null || hasIds(base))) {
      const B = new Map((base || []).map(x => [kOf(x), x]));
      const L = new Map(local.map(x => [kOf(x), x]));
      const R = new Map(remote.map(x => [kOf(x), x]));
      const out = [];
      const seen = new Set();
      const pick = id => {
        if (seen.has(id)) return; seen.add(id);
        const b = B.get(id), l = L.get(id), r = R.get(id);
        if (l && r) { out.push(b ? merge3(b, l, r) : clone(l)); return; }
        if (l && !r) { if (!b || !same(b, l)) out.push(clone(l)); return; }  // supprimé à distance mais modifié ici : on garde
        if (r && !l) { if (!b || !same(b, r)) out.push(clone(r)); return; }  // supprimé ici mais modifié à distance : on garde
      };
      remote.forEach(x => pick(kOf(x)));
      local.forEach(x => pick(kOf(x)));
      return out;
    }
    if (isObj(local) && isObj(remote)) {
      const b = isObj(base) ? base : {};
      const out = {};
      new Set([...Object.keys(remote), ...Object.keys(local)]).forEach(k => {
        const inL = k in local, inR = k in remote, inB = k in b;
        if (inL && inR) out[k] = merge3(b[k], local[k], remote[k]);
        else if (inL) { if (!inB || !same(b[k], local[k])) out[k] = clone(local[k]); }
        else if (inR) { if (!inB || !same(b[k], remote[k])) out[k] = clone(remote[k]); }
      });
      return out;
    }
    return clone(local);
  }

  const isNetErr = e => (typeof navigator !== "undefined" && navigator.onLine === false) || (e && (e.code === "unavailable" || e.code === "deadline-exceeded")) ||
    /fetch|network|load failed|timeout|offline/i.test(String((e && (e.message || e.details)) || e));

  /* Rubrique -> catégorie de permission (identique à public.key_category côté serveur). */
  const KEY_CAT = {
    days: "planning", modifs: "planning", placeState: "planning",
    expenses: "budget", settings: "budget",
    lodging: "reservations", transport: "reservations",
    todo: "checklist", packing: "checklist",
    docs: "notes", notes: "notes",
    wishlist: "decouvertes", customPlaces: "decouvertes", stampState: "decouvertes", shopState: "decouvertes", appState: "decouvertes",
    log: "commun"
  };

  class TripSync {
    /* opts: {api:{pull(keys), save(key,data,base), watch(keys,cb)}, tripId, userId, role, categories, onRemote(key,data), onState(state)} */
    constructor(opts) {
      Object.assign(this, opts);
      this.lsKey = "mtb:trip:" + this.tripId + ":" + this.userId;
      this.timers = {}; this.flushing = null; this.channel = null; this.state = "local";
      const c = this._read();
      this.data = c.data || {}; this.ver = c.ver || {}; this.base = c.base || {};
      this.dirty = new Set(c.dirty || []);
      this._online = () => this.flush();
      if (typeof window !== "undefined") window.addEventListener("online", this._online);
    }
    _read() { try { return JSON.parse(localStorage.getItem(this.lsKey) || "{}"); } catch (e) { return {}; } }
    _persist() {
      if (this.dead) return;
      try { localStorage.setItem(this.lsKey, JSON.stringify({ data: this.data, ver: this.ver, base: this.base, dirty: [...this.dirty] })); }
      catch (e) { this._setState("full"); }
    }
    _setState(s) { this.state = s; if (this.onState) this.onState(s, this.dirty.size); }
    canRead(key) { const c = KEY_CAT[key]; return !!c && (this.role === "owner" || c === "commun" || this.categories.includes(c)); }
    canWrite(key) { const c = KEY_CAT[key]; return !!c && (this.role === "owner" || (this.role === "editor" && (c === "commun" || this.categories.includes(c)))); }
    hasCached() { return Object.keys(this.data).length > 0; }

    /* Charge depuis le serveur. Les rubriques modifiées hors ligne sont gardées et fusionnées à l'envoi. */
    readableKeys() { return Object.keys(KEY_CAT).filter(k => this.canRead(k)); }
    async pull() {
      const data = await this.api.pull(this.readableKeys());
      const changed = [];
      (data || []).forEach(row => {
        if (!KEY_CAT[row.key]) return;
        if (this.dirty.has(row.key)) return;                  // fusion au prochain envoi
        if (this.ver[row.key] === row.version && same(this.data[row.key], row.data)) return;
        this.data[row.key] = row.data; this.base[row.key] = clone(row.data); this.ver[row.key] = row.version;
        changed.push(row.key);
      });
      // Rubriques qui ne sont plus lisibles (droits retirés) : on les efface de l'appareil.
      Object.keys(this.data).forEach(k => { if (!this.canRead(k) && !this.dirty.has(k)) { delete this.data[k]; delete this.base[k]; delete this.ver[k]; changed.push(k); } });
      this._persist();
      return changed;
    }

    get(key) { return clone(this.data[key]); }

    /* Enregistre localement puis programme l'envoi. Renvoie false si la rubrique est en lecture seule. */
    set(key, value) {
      if (!this.canWrite(key)) return false;
      if (same(this.data[key], value)) return true;
      this.data[key] = clone(value);
      this.dirty.add(key); this._persist();
      clearTimeout(this.timers[key]);
      this.timers[key] = setTimeout(() => this.flush(), 700);
      this._setState("pending");
      return true;
    }

    async flush() {
      if (this.flushing) { this._again = true; return this.flushing; }
      if (typeof navigator !== "undefined" && navigator.onLine === false) { this._setState("offline"); return; }
      let done; this.flushing = new Promise(r => { done = r; });   // verrou posé avant tout appel réseau
      (async () => {
        let lastErr = null;
        for (const key of [...this.dirty]) {
          for (let attempt = 0; attempt < 4; attempt++) {
            const value = this.data[key];
            let row, error = null;
            try { row = await this.api.save(key, value, this.ver[key] || 0); } catch (e) { error = e; }
            if (error) {
              if (error.code === "permission-denied" || error.code === "42501") {
                // Refus : soit une course avec un autre appareil, soit des droits retirés. On vérifie avant de jeter quoi que ce soit.
                const still = this.checkWrite ? await this.checkWrite(key).catch(() => null) : false;
                if (still === null) { lastErr = error; break; }                 // impossible de vérifier : on garde la modification
                if (still && attempt < 3) {
                  const rows = await this.api.pull([key]).catch(() => []); const r = rows[0];
                  if (r && r.version !== (this.ver[key] || 0)) { this.data[key] = merge3(this.base[key], this.data[key], r.data); this.base[key] = clone(r.data); this.ver[key] = r.version; if (this.onRemote) this.onRemote(key, this.get(key), "merged"); }
                  continue;
                }
                if (!still) { this.data[key] = clone(this.base[key]); this.dirty.delete(key); if (this.onRemote) this.onRemote(key, this.get(key), "denied"); }
                else lastErr = error;
              } else lastErr = error;
              break;
            }
            if (row.status === "ok") {
              this.base[key] = clone(value); this.ver[key] = row.version;
              if (same(this.data[key], value)) { this.dirty.delete(key); break; }
              continue;   // modifié pendant l'envoi : on renvoie la nouvelle version
              break;
            }
            // Conflit : fusion avec la version du serveur puis nouvel essai.
            const merged = merge3(this.base[key], this.data[key], row.data);
            this.data[key] = merged; this.base[key] = clone(row.data); this.ver[key] = row.version;
            if (this.onRemote) this.onRemote(key, this.get(key), "merged");
          }
        }
        this._persist();
        this._setState(lastErr ? (isNetErr(lastErr) ? "offline" : "error") : this.dirty.size ? "pending" : "synced");
      })().catch(e => { this._persist(); this._setState(isNetErr(e) ? "offline" : "error"); })
        .finally(() => { this.flushing = null; done(); if (this._again) { this._again = false; this.flush(); } });
      return this.flushing;
    }

    /* Temps réel : applique les modifications des autres membres. */
    subscribe() {
      if (!this.api.watch) return;
      this.subscribed = true;
      this.unwatch = this.api.watch(this.readableKeys(), row => {
        if (!row || !KEY_CAT[row.key]) return;
        if ((this.ver[row.key] || 0) >= row.version) return;
        if (this.dirty.has(row.key)) { this.flush(); return; }    // la fusion se fera à l'envoi
        this.data[row.key] = row.data; this.base[row.key] = clone(row.data); this.ver[row.key] = row.version;
        this._persist();
        if (this.onRemote) this.onRemote(row.key, this.get(row.key), "remote");
      });
    }
    stop() {
      Object.values(this.timers).forEach(clearTimeout);
      if (this.unwatch) { this.unwatch(); this.unwatch = null; }
      if (typeof window !== "undefined") window.removeEventListener("online", this._online);
    }
    forget() { this.dead = true; Object.values(this.timers).forEach(clearTimeout); try { localStorage.removeItem(this.lsKey); } catch (e) {} }
  }

  const api = { merge3, KEY_CAT, TripSync, clone, same };
  if (typeof module !== "undefined") module.exports = api; else root.MTBSync = api;
})(typeof window !== "undefined" ? window : globalThis);
