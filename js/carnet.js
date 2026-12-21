/* My Travel Book — carnet standard : aperçu, planning, budget multidevise, réservations, checklist, notes. */
"use strict";
const STD_DEFAULTS = () => ({
  settings: { base: "EUR", rates: { EUR: 1 }, ratesAt: null },
  days: [], expenses: [], lodging: [], transport: [], todo: [], packing: [], notes: "", docs: [], log: []
});
const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "JPY", "CNY", "HKD", "KRW", "THB", "VND", "SGD", "MYR", "IDR", "PHP", "INR", "AUD", "NZD", "MAD", "XOF", "TRY", "AED", "BRL", "MXN", "ZAR", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF"];
const EXP_CATS = [["transport", "Transport"], ["hebergement", "Hébergement"], ["repas", "Repas"], ["activite", "Activités"], ["achats", "Achats"], ["sante", "Santé, assurance"], ["autre", "Autre"]];
const STATUS = [["a_reserver", "À réserver"], ["reserve", "Réservé"], ["paye", "Payé"], ["annule", "Annulé"]];
const stPill = s => { const m = { a_reserver: ["p-warn", "À réserver"], reserve: ["p-ok", "Réservé"], paye: ["p-ok", "Payé"], annule: ["p-mut", "Annulé"], prevu: ["p-mut", "Prévu"] }[s] || ["p-mut", s || "—"]; return `<span class="pill ${m[0]}">${esc(m[1])}</span>`; };

const C = {
  get S() { return App.S; },
  base() { return (C.S.settings && C.S.settings.base) || "EUR"; },
  rate(cur) { const r = (C.S.settings.rates || {}); if (!cur || cur === C.base()) return 1; return r[cur] ? +r[cur] : null; },
  /* Montant converti dans la devise de référence (null si taux inconnu). */
  toBase(v, cur) { if (v == null || v === "" || isNaN(v)) return null; const r = C.rate(cur); return r ? (+v) / r : null; },
  /* Toutes les journées du voyage : celles du planning et celles des dates du carnet. */
  days() {
    const t = App.cur, map = new Map((C.S.days || []).map(d => [d.date, d]));
    if (t.start_date && t.end_date && t.end_date >= t.start_date) {
      for (let d = pd(t.start_date); iso(d) <= t.end_date; d.setDate(d.getDate() + 1)) { const k = iso(d); if (!map.has(k)) map.set(k, { date: k, title: "", city: "", acts: [] }); }
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  },
  upsertDay(day) { const ds = C.S.days || (C.S.days = []); const i = ds.findIndex(d => d.date === day.date); if (i >= 0) ds[i] = day; else ds.push(day); ds.sort((a, b) => a.date.localeCompare(b.date)); return App.save("days"); },
  nightOf(date) { return (C.S.lodging || []).find(l => l.status !== "annule" && l.in && l.out && l.in <= date && date < l.out); },
  toMin(t) { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; },
  durMin(s) { if (!s) return null; const h = /(\d+(?:[.,]\d+)?)\s*h/i.exec(s), m = /(\d+)\s*min/i.exec(s); if (!h && !m) return null; return Math.round((h ? parseFloat(h[1].replace(",", ".")) * 60 : 0) + (m ? +m[1] : 0)); },
  /* Planning intelligent : chevauchements, temps libre, budget du jour. */
  analyse(day) {
    const acts = [...(day.acts || [])].sort((a, b) => (a.start || "99").localeCompare(b.start || "99"));
    const notes = []; let total = 0, unknown = 0;
    acts.forEach((a, i) => {
      const v = C.toBase(a.price, a.cur || C.base()); if (a.price != null && a.price !== "") { if (v == null) unknown++; else total += v; }
      const s = C.toMin(a.start), d = C.durMin(a.dur), nx = acts[i + 1] && C.toMin(acts[i + 1].start);
      if (s != null && d != null && nx != null && s + d > nx) notes.push({ lvl: "warn", t: `« ${a.title} » déborde sur « ${acts[i + 1].title} » (${Math.round((s + d - nx))} min).` });
      if (s != null && nx != null && d != null && nx - (s + d) >= 180) notes.push({ lvl: "info", t: `Temps libre de ${Math.floor((nx - s - d) / 60)} h après « ${a.title} ».` });
    });
    return { acts, notes, total, unknown };
  },
  totals() {
    const rows = [];
    (C.S.expenses || []).forEach(e => rows.push({ cat: e.cat || "autre", v: e.amount, cur: e.cur, paid: e.status === "paye" }));
    (C.S.lodging || []).filter(l => l.status !== "annule" && l.price != null && l.price !== "").forEach(l => rows.push({ cat: "hebergement", v: l.price, cur: l.cur, paid: l.status === "paye" }));
    (C.S.transport || []).filter(l => l.status !== "annule" && l.price != null && l.price !== "").forEach(l => rows.push({ cat: "transport", v: l.price, cur: l.cur, paid: l.status === "paye" }));
    C.days().forEach(d => (d.acts || []).forEach(a => { if (a.price != null && a.price !== "") rows.push({ cat: "activite", v: a.price, cur: a.cur, paid: false }); }));
    let all = 0, paid = 0, unk = 0; const byCat = {};
    rows.forEach(r => { const b = C.toBase(r.v, r.cur || C.base()); if (b == null) { unk++; return; } all += b; if (r.paid) paid += b; byCat[r.cat] = (byCat[r.cat] || 0) + b; });
    return { all, paid, unk, byCat };
  }
};

/* ---------- Pages ---------- */
const STD_PAGES = {};
const STD_BIND = {};
const head = (title, sub, extra = "") => `<div class="ph"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${extra}</div>`;
const W = key => App.canWrite(key);
const addBtn = (key, attr, label) => W(key) ? `<button class="btn pri" ${attr}>${ic("plus")}${esc(label)}</button>` : "";

STD_PAGES.apercu = () => {
  const t = App.cur, n = t.start_date ? daysBetween(today(), t.start_date) : null, tot = C.totals();
  const todo = C.S.todo || [], pack = C.S.packing || [], done = todo.filter(x => x.done).length + pack.filter(x => x.done).length, all = todo.length + pack.length;
  const toBook = [...(C.S.lodging || []), ...(C.S.transport || [])].filter(x => x.status === "a_reserver");
  const next = C.days().filter(d => d.date >= today()).slice(0, 3);
  const alerts = [];
  if (toBook.length) alerts.push({ lvl: "warn", b: `${toBook.length} réservation${toBook.length > 1 ? "s" : ""} à faire`, x: toBook.map(x => esc(x.name || `${x.type || ""} ${x.from || ""} → ${x.to || ""}`)).join(" · ") });
  todo.filter(x => !x.done && x.due && x.due < today()).forEach(x => alerts.push({ lvl: "crit", b: "Tâche en retard", x: esc(x.t) + " (" + fD(x.due) + ")" }));
  const nights = C.days().slice(0, -1).filter(d => !C.nightOf(d.date)).length;
  if (t.start_date && t.end_date && nights) alerts.push({ lvl: "info", b: `${nights} nuit${nights > 1 ? "s" : ""} sans hébergement`, x: "Ajoute-les dans Réservations." });
  return `${head(t.title, t.start_date ? `Du ${fDY(t.start_date)} au ${fDY(t.end_date)}` : "Ajoute les dates du voyage dans le menu du carnet.")}
  <div class="grid g4">
    <div class="card kpi"><span class="lab">Départ</span><span class="val">${n == null ? "—" : n > 0 ? "J-" + n : n === 0 ? "Jour J" : "En cours"}</span><span class="sub">${t.start_date ? fD(t.start_date) : "Dates à définir"}</span></div>
    <div class="card kpi"><span class="lab">Budget estimé</span><span class="val">${fMoney(tot.all, C.base())}</span><span class="sub">${fMoney(tot.paid, C.base())} payés${tot.unk ? ` · ${tot.unk} montant(s) sans taux` : ""}</span></div>
    <div class="card kpi"><span class="lab">Checklist</span><span class="val">${all ? Math.round(done / all * 100) + " %" : "—"}</span><span class="sub">${done} / ${all} faits</span></div>
    <div class="card kpi"><span class="lab">À réserver</span><span class="val">${toBook.length}</span><span class="sub">hébergements et transports</span></div>
  </div>
  ${alerts.length ? `<div class="stack">${alerts.map(a => `<div class="alert ${a.lvl}"><div><b>${esc(a.b)}</b>${a.x}</div></div>`).join("")}</div>` : ""}
  <div class="card"><div class="sec-title"><h2>Prochains jours</h2><button class="btn sm" data-go="planning">Planning</button></div>
  ${next.length ? next.map(d => `<div class="todo" style="grid-template-columns:110px 1fr"><b class="small">${fD(d.date)}</b><div class="small">${esc(d.title || d.city || "")} ${(d.acts || []).map(a => esc(a.title)).join(" · ") || '<span class="muted">Rien de prévu</span>'}</div></div>`).join("") : '<p class="small muted">Aucune journée à venir.</p>'}</div>`;
};

/* Planning */
let PL_DAY = null;
const ACT_FIELDS = () => [{ k: "start", l: "Heure", t: "time" }, { k: "dur", l: "Durée", ph: "1 h 30" }, { k: "title", l: "Activité", full: true, req: true },
  { k: "place", l: "Lieu ou adresse", full: true }, { k: "price", l: "Prix", t: "number" }, { k: "cur", l: "Devise", t: "select", o: CURRENCIES },
  { k: "status", l: "Statut", t: "select", o: [["prevu", "Prévu"], ...STATUS] }, { k: "link", l: "Lien", t: "url" }, { k: "note", l: "Note", t: "textarea", full: true }];
STD_PAGES.planning = () => {
  const days = C.days();
  if (!days.length) return `${head("Planning", "Ajoute les dates du voyage (menu du carnet) ou une journée.")}${W("days") ? `<button class="btn pri" data-add-day>${ic("plus")}Ajouter une journée</button>` : ""}`;
  const d = days.find(x => x.date === PL_DAY) || days.find(x => x.date >= today()) || days[0]; PL_DAY = d.date;
  const an = C.analyse(d), night = C.nightOf(d.date), tr = (C.S.transport || []).filter(x => x.date === d.date && x.status !== "annule");
  const wx = WX.line(d);
  return `${head("Planning", "Une journée à la fois. Les chevauchements et les temps libres sont signalés automatiquement.", W("days") ? `<button class="btn" data-add-day>${ic("plus")}Journée hors dates</button>` : "")}
  <div class="daytabs">${days.map(x => { const dt = pd(x.date); return `<button data-day="${x.date}" class="${x.date === d.date ? "on" : ""}" aria-label="${fD(x.date)}"><small>${DOW[dt.getDay()]}</small><b>${dt.getDate()}</b></button>`; }).join("")}</div>
  <div class="card stack">
    <div class="row"><div style="flex:1;min-width:200px"><span class="small muted">${fDY(d.date)}</span><h2 style="font-size:22px">${esc(d.title || "Journée sans titre")}</h2>${d.city ? `<span class="pill p-mut">${ic("pin")}${esc(d.city)}</span>` : ""}</div>
      <div class="kpi" style="padding:0"><span class="lab">Budget du jour</span><span class="val">${fMoney(an.total, C.base())}</span>${an.unknown ? `<span class="sub">${an.unknown} prix sans taux de change</span>` : ""}</div>
      ${W("days") ? `<div class="row"><button class="btn" data-edit-day>${ic("edit")}Journée</button><button class="btn pri" data-add-act>${ic("plus")}Activité</button></div>` : ""}</div>
    ${wx}
    ${an.notes.map(n => `<div class="alert ${n.lvl}"><div>${esc(n.t)}</div></div>`).join("")}
    ${tr.map(x => `<div class="alert info"><div><b>${esc(x.type || "Transport")} ${esc(x.from || "")} → ${esc(x.to || "")}</b>${x.time ? esc(x.time) + " · " : ""}${stPill(x.status)}</div></div>`).join("")}
    <div class="stack">${an.acts.length ? an.acts.map(a => `<div class="todo" style="grid-template-columns:56px 1fr auto"><b class="num small">${esc(a.start || "—")}</b><div><b>${esc(a.title)}</b> ${a.status && a.status !== "prevu" ? stPill(a.status) : ""}<div class="small muted">${[a.place && esc(a.place), a.dur && esc(a.dur), a.price != null && a.price !== "" ? fMoney(a.price, a.cur || C.base()) : ""].filter(Boolean).join(" · ")}</div>${a.note ? `<div class="small">${esc(a.note)}</div>` : ""}<div class="row small">${a.place ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.place)}" target="_blank" rel="noopener">${ic("pin")}Carte</a>` : ""}${a.link ? `<a href="${safeUrl(a.link)}" target="_blank" rel="noopener noreferrer">${ic("link")}Lien</a>` : ""}</div></div>${W("days") ? `<button class="btn sm ghost" data-edit-act="${esc(a.id)}" aria-label="Modifier">${ic("edit")}</button>` : ""}</div>`).join("") : '<p class="small muted">Aucune activité. Ajoute-en une.</p>'}</div>
    <div class="small muted">Nuit : ${night ? `<b>${esc(night.name)}</b>${night.addr ? " · " + esc(night.addr) : ""}` : "aucun hébergement enregistré"}</div>
  </div>`;
};
STD_BIND.planning = () => {
  $$("[data-day]").forEach(b => b.onclick = () => { PL_DAY = b.dataset.day; App.render(); });
  const getDay = () => clone(C.days().find(x => x.date === PL_DAY));
  const ad = $("[data-add-act]"); if (ad) ad.onclick = () => openForm("Nouvelle activité · " + fD(PL_DAY), ACT_FIELDS(), { cur: C.base(), status: "prevu" }, v => { const d = getDay(); d.acts = d.acts || []; d.acts.push(Object.assign({ id: uid("a") }, v)); C.upsertDay(d); App.log("Activité ajoutée : " + v.title); App.render(); });
  $$("[data-edit-act]").forEach(b => b.onclick = () => { const d = getDay(); const a = d.acts.find(x => x.id === b.dataset.editAct); openForm("Modifier l'activité", ACT_FIELDS(), a, v => { Object.assign(a, v); C.upsertDay(d); App.render(); }, () => { d.acts = d.acts.filter(x => x.id !== a.id); C.upsertDay(d); App.render(); }); });
  const ed = $("[data-edit-day]"); if (ed) ed.onclick = () => { const d = getDay(); openForm("Journée · " + fD(d.date), [{ k: "title", l: "Titre", full: true }, { k: "city", l: "Ville (pour la météo)", full: true }], d, v => { Object.assign(d, v); C.upsertDay(d); App.render(); }); };
  const nd = $("[data-add-day]"); if (nd) nd.onclick = () => openForm("Ajouter une journée", [{ k: "date", l: "Date", t: "date", req: true }, { k: "title", l: "Titre" }, { k: "city", l: "Ville" }], {}, v => { if (C.days().some(x => x.date === v.date)) throw new Error("Cette journée existe déjà."); C.upsertDay({ date: v.date, title: v.title, city: v.city, acts: [] }); PL_DAY = v.date; App.render(); });
  WX.load(C.days().find(x => x.date === PL_DAY));
};

/* Météo (Open-Meteo, sans clé) : prévisions à 16 jours pour la ville de la journée. */
const WX = {
  cache: {},
  key: c => "mtb_wx_" + c.toLowerCase(),
  line(d) {
    if (!d || !d.city) return "";
    const c = WX.cache[d.city.toLowerCase()] || (() => { try { const r = JSON.parse(localStorage.getItem(WX.key(d.city)) || "null"); return r && Date.now() - r.t < 6 * 36e5 ? r : null; } catch (e) { return null; } })();
    if (!c || !c.days) return "";
    const w = c.days[d.date]; if (!w) return `<div class="small muted">Météo : prévisions disponibles 16 jours avant.</div>`;
    return `<div class="alert info"><div><b>Météo à ${esc(c.name)}</b>${Math.round(w.tx)}° / ${Math.round(w.tn)}° · pluie ${w.pr ?? "—"} % · vent ${Math.round(w.wind)} km/h</div></div>`;
  },
  async load(d) {
    if (!d || !d.city || !navigator.onLine) return;
    const k = d.city.toLowerCase(); if (WX.cache[k] || WX.busy) return;
    try { const r = JSON.parse(localStorage.getItem(WX.key(d.city)) || "null"); if (r && Date.now() - r.t < 6 * 36e5) { WX.cache[k] = r; return; } } catch (e) {}
    WX.busy = true;
    try {
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=${encodeURIComponent(d.city)}`)).json();
      const p = g.results && g.results[0]; if (!p) return;
      const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&forecast_days=16`)).json();
      const days = {}; (f.daily.time || []).forEach((t, i) => days[t] = { tx: f.daily.temperature_2m_max[i], tn: f.daily.temperature_2m_min[i], pr: f.daily.precipitation_probability_max[i], wind: f.daily.wind_speed_10m_max[i] });
      WX.cache[k] = { t: Date.now(), name: p.name, days };
      try { localStorage.setItem(WX.key(d.city), JSON.stringify(WX.cache[k])); } catch (e) {}
      if (App.page === "planning") App.render();
    } catch (e) { /* hors ligne ou service indisponible : pas de météo */ } finally { WX.busy = false; }
  }
};

/* Budget multidevise */
const EXP_FIELDS = () => [{ k: "label", l: "Dépense", full: true, req: true }, { k: "amount", l: "Montant", t: "number", req: true }, { k: "cur", l: "Devise", t: "select", o: CURRENCIES },
  { k: "cat", l: "Catégorie", t: "select", o: EXP_CATS }, { k: "status", l: "Statut", t: "select", o: [["prevu", "Prévu"], ["paye", "Payé"]] }, { k: "date", l: "Date", t: "date" }, { k: "note", l: "Note", t: "textarea", full: true }];
STD_PAGES.budget = () => {
  const tot = C.totals(), base = C.base(), rates = C.S.settings.rates || {};
  const used = [...new Set([...(C.S.expenses || []).map(e => e.cur), ...(C.S.lodging || []).map(e => e.cur), ...(C.S.transport || []).map(e => e.cur), ...C.days().flatMap(d => (d.acts || []).map(a => a.cur))].filter(c => c && c !== base))];
  const exps = [...(C.S.expenses || [])].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return `${head("Budget", `Tout est converti en ${esc(base)}. Hébergements, transports et activités avec un prix sont comptés automatiquement.`, addBtn("expenses", "data-add-exp", "Dépense"))}
  <div class="grid g4">
    <div class="card kpi hl"><span class="lab">Total estimé</span><span class="val">${fMoney(tot.all, base)}</span><span class="sub">${tot.unk ? tot.unk + " montant(s) sans taux" : "tous les montants convertis"}</span></div>
    <div class="card kpi"><span class="lab">Déjà payé</span><span class="val">${fMoney(tot.paid, base)}</span><span class="sub">reste ${fMoney(tot.all - tot.paid, base)}</span></div>
    ${EXP_CATS.filter(([k]) => tot.byCat[k]).slice(0, 2).map(([k, l]) => `<div class="card kpi"><span class="lab">${esc(l)}</span><span class="val">${fMoney(tot.byCat[k], base)}</span></div>`).join("")}
  </div>
  <div class="grid g2">
  <div class="card"><div class="sec-title"><h2>Dépenses</h2></div>
    ${exps.length ? `<div class="tbl-wrap"><table><thead><tr><th>Quoi</th><th>Montant</th><th>En ${esc(base)}</th><th></th></tr></thead><tbody>${exps.map(e => `<tr><td><b>${esc(e.label)}</b><div class="small muted">${esc((EXP_CATS.find(c => c[0] === e.cat) || [, "Autre"])[1])}${e.date ? " · " + fD(e.date) : ""}</div></td><td class="num">${fMoney(e.amount, e.cur)}</td><td class="num">${fMoney(C.toBase(e.amount, e.cur), base)} ${stPill(e.status)}</td><td>${W("expenses") ? `<button class="btn sm ghost" data-edit-exp="${esc(e.id)}" aria-label="Modifier">${ic("edit")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<p class="small muted">Aucune dépense.</p>'}
  </div>
  <div class="card stack"><h2>Taux de change</h2>
    <p class="small muted" style="margin:0">Combien d'unités pour 1 ${esc(base)}.${C.S.settings.ratesAt ? " Mis à jour le " + fDY(C.S.settings.ratesAt) + "." : ""}</p>
    ${used.length ? `<dl class="kv">${used.map(c => `<dt>${esc(c)}</dt><dd>${rates[c] ? nf2.format(rates[c]) : '<span class="pill p-warn">taux manquant</span>'}</dd>`).join("")}</dl>` : '<p class="small muted">Aucune autre devise utilisée.</p>'}
    ${W("settings") ? `<div class="row"><button class="btn" data-rates-auto>${ic("cloud")}Actualiser (BCE)</button><button class="btn" data-rates-edit>${ic("edit")}Saisir</button><button class="btn ghost" data-base>Devise : ${esc(base)}</button></div>` : ""}
  </div></div>`;
};
STD_BIND.budget = () => {
  const a = $("[data-add-exp]"); if (a) a.onclick = () => openForm("Nouvelle dépense", EXP_FIELDS(), { cur: C.base(), cat: "autre", status: "prevu", date: today() }, v => { (C.S.expenses = C.S.expenses || []).push(Object.assign({ id: uid("e") }, v)); App.save("expenses"); App.render(); });
  $$("[data-edit-exp]").forEach(b => b.onclick = () => { const e = C.S.expenses.find(x => x.id === b.dataset.editExp); openForm("Modifier la dépense", EXP_FIELDS(), e, v => { Object.assign(e, v); App.save("expenses"); App.render(); }, () => { C.S.expenses = C.S.expenses.filter(x => x.id !== e.id); App.save("expenses"); App.render(); }); });
  const au = $("[data-rates-auto]"); if (au) au.onclick = async () => {
    try {
      const r = await (await fetch("https://api.frankfurter.app/latest?from=" + encodeURIComponent(C.base()))).json();
      if (!r || !r.rates) throw 0;
      C.S.settings.rates = Object.assign({}, C.S.settings.rates, r.rates, { [C.base()]: 1 }); C.S.settings.ratesAt = r.date || today();
      App.save("settings"); App.render(); toast("Taux mis à jour (BCE). Les devises absentes restent à saisir.");
    } catch (e) { toast("Taux indisponibles : vérifie la connexion ou saisis-les."); }
  };
  const re = $("[data-rates-edit]"); if (re) re.onclick = () => {
    const cs = CURRENCIES.filter(c => c !== C.base());
    openForm("Taux pour 1 " + C.base(), cs.map(c => ({ k: c, l: c, t: "number" })), C.S.settings.rates || {}, v => { const r = { [C.base()]: 1 }; Object.entries(v).forEach(([k, x]) => { if (x != null && x > 0) r[k] = x; }); C.S.settings.rates = r; C.S.settings.ratesAt = today(); App.save("settings"); App.render(); });
  };
  const bs = $("[data-base]"); if (bs) bs.onclick = () => openForm("Devise de référence", [{ k: "base", l: "Devise", t: "select", o: CURRENCIES, h: "Les taux seront à actualiser." }], { base: C.base() }, v => { C.S.settings.base = v.base; C.S.settings.rates = { [v.base]: 1 }; App.save("settings"); App.render(); });
};

/* Réservations */
const LOD_FIELDS = () => [{ k: "name", l: "Nom", full: true, req: true }, { k: "addr", l: "Adresse", full: true }, { k: "in", l: "Arrivée", t: "date" }, { k: "out", l: "Départ", t: "date" },
  { k: "status", l: "Statut", t: "select", o: STATUS }, { k: "ref", l: "N° de réservation" }, { k: "price", l: "Prix total", t: "number" }, { k: "cur", l: "Devise", t: "select", o: CURRENCIES },
  { k: "phone", l: "Téléphone", t: "tel" }, { k: "gps", l: "Coordonnées GPS", ph: "35.7281, 139.7706", h: "Facultatif : utile pour le mode urgence." }, { k: "url", l: "Lien", t: "url", full: true }, { k: "note", l: "Note", t: "textarea", full: true }];
const TR_FIELDS = () => [{ k: "type", l: "Type", t: "select", o: ["Avion", "Train", "Bus", "Ferry", "Voiture", "Autre"] }, { k: "date", l: "Date", t: "date" }, { k: "from", l: "Départ", req: true }, { k: "to", l: "Arrivée", req: true },
  { k: "time", l: "Heure", t: "time" }, { k: "status", l: "Statut", t: "select", o: STATUS }, { k: "ref", l: "N° de réservation" }, { k: "price", l: "Prix", t: "number" }, { k: "cur", l: "Devise", t: "select", o: CURRENCIES }, { k: "url", l: "Lien", t: "url", full: true }, { k: "note", l: "Note", t: "textarea", full: true }];
STD_PAGES.reservations = () => {
  const L = [...(C.S.lodging || [])].sort((a, b) => (a.in || "").localeCompare(b.in || "")), T = [...(C.S.transport || [])].sort((a, b) => ((a.date || "") + (a.time || "")).localeCompare((b.date || "") + (b.time || "")));
  const card = (x, k, title, sub) => `<div class="todo" style="grid-template-columns:1fr auto"><div><b>${esc(title)}</b> ${stPill(x.status)}<div class="small muted">${sub}</div>${x.ref ? `<div class="small">Réf. ${esc(x.ref)}</div>` : ""}${x.url ? `<a class="small" href="${safeUrl(x.url)}" target="_blank" rel="noopener noreferrer">${ic("link")}Lien</a>` : ""}</div>${W(k) ? `<button class="btn sm ghost" data-edit-${k}="${esc(x.id)}" aria-label="Modifier">${ic("edit")}</button>` : ""}</div>`;
  return `${head("Réservations", "Hébergements et transports. Range les billets et confirmations dans le coffre-fort.")}
  <div class="grid g2">
    <div class="card"><div class="sec-title"><h2>Hébergements</h2>${W("lodging") ? `<button class="btn sm" data-add-lodging>${ic("plus")}Ajouter</button>` : ""}</div>${L.length ? L.map(x => card(x, "lodging", x.name, `${x.in ? fD(x.in) : "?"} → ${x.out ? fD(x.out) : "?"}${x.addr ? " · " + esc(x.addr) : ""}${x.price != null && x.price !== "" ? " · " + fMoney(x.price, x.cur) : ""}`)).join("") : '<p class="small muted">Aucun hébergement.</p>'}</div>
    <div class="card"><div class="sec-title"><h2>Transports</h2>${W("transport") ? `<button class="btn sm" data-add-transport>${ic("plus")}Ajouter</button>` : ""}</div>${T.length ? T.map(x => card(x, "transport", `${x.type || ""} ${x.from} → ${x.to}`, `${x.date ? fD(x.date) : "Date ?"}${x.time ? " · " + esc(x.time) : ""}${x.price != null && x.price !== "" ? " · " + fMoney(x.price, x.cur) : ""}`)).join("") : '<p class="small muted">Aucun transport.</p>'}</div>
  </div>`;
};
STD_BIND.reservations = () => {
  [["lodging", LOD_FIELDS, "hébergement"], ["transport", TR_FIELDS, "transport"]].forEach(([k, F, n]) => {
    const a = $(`[data-add-${k}]`); if (a) a.onclick = () => openForm("Nouvel " + n, F(), { status: "a_reserver", cur: C.base() }, v => { (C.S[k] = C.S[k] || []).push(Object.assign({ id: uid(k[0]) }, v)); App.save(k); App.render(); });
    $$(`[data-edit-${k}]`).forEach(b => b.onclick = () => { const x = C.S[k].find(y => y.id === b.getAttribute(`data-edit-${k}`)); openForm("Modifier", F(), x, v => { Object.assign(x, v); App.save(k); App.render(); }, () => { C.S[k] = C.S[k].filter(y => y.id !== x.id); App.save(k); App.render(); }); });
  });
};

/* Checklist */
const BASE_TODO = ["Vérifier la validité du passeport", "Vérifier visa ou autorisation d'entrée", "Souscrire une assurance voyage", "Prévenir la banque du voyage", "Télécharger les cartes hors ligne", "Préparer le mode urgence de ce carnet"];
const BASE_PACK = [["Documents", "Passeport"], ["Documents", "Carte bancaire de secours"], ["Électronique", "Chargeur et câble"], ["Électronique", "Adaptateur de prise"], ["Électronique", "Batterie externe"], ["Santé", "Trousse de pharmacie"], ["Vêtements", "Vêtements de pluie"]];
STD_PAGES.checklist = () => {
  const T = [...(C.S.todo || [])].sort((a, b) => (a.done - b.done) || (a.due || "9").localeCompare(b.due || "9")), P = C.S.packing || [];
  const cats = [...new Set(P.map(p => p.cat || "Autre"))];
  const row = (x, k, label, sub) => `<div class="todo ${x.done ? "done" : ""}"><input type="checkbox" id="ck-${esc(x.id)}" data-ck="${k}:${esc(x.id)}" ${x.done ? "checked" : ""} ${W(k) ? "" : "disabled"}><label class="tx" for="ck-${esc(x.id)}">${esc(label)}${sub ? `<div class="small muted">${sub}</div>` : ""}</label>${W(k) ? `<button class="btn sm ghost" data-del-ck="${k}:${esc(x.id)}" aria-label="Supprimer">${ic("del")}</button>` : "<span></span>"}</div>`;
  return `${head("Checklist", "Tâches avant le départ et liste des bagages.")}
  <div class="grid g2">
    <div class="card"><div class="sec-title"><h2>À faire</h2>${W("todo") ? `<div class="row"><button class="btn sm" data-add-todo>${ic("plus")}Tâche</button>${T.length ? "" : `<button class="btn sm ghost" data-base-todo>Liste de base</button>`}</div>` : ""}</div>${T.length ? T.map(x => row(x, "todo", x.t, [x.due ? "Avant le " + fD(x.due) : "", x.note ? esc(x.note) : ""].filter(Boolean).join(" · "))).join("") : '<p class="small muted">Rien pour l\'instant.</p>'}</div>
    <div class="card"><div class="sec-title"><h2>Bagages</h2>${W("packing") ? `<div class="row"><button class="btn sm" data-add-pack>${ic("plus")}Objet</button>${P.length ? "" : `<button class="btn sm ghost" data-base-pack>Liste de base</button>`}</div>` : ""}</div>${cats.map(c => `<h3 class="small muted" style="margin:10px 0 0">${esc(c)}</h3>${P.filter(p => (p.cat || "Autre") === c).map(x => row(x, "packing", x.name)).join("")}`).join("") || '<p class="small muted">Liste vide.</p>'}</div>
  </div>`;
};
STD_BIND.checklist = () => {
  $$("[data-ck]").forEach(b => b.onchange = () => { const [k, id] = b.dataset.ck.split(":"); const x = C.S[k].find(y => y.id === id); x.done = b.checked; App.save(k); App.render(); });
  $$("[data-del-ck]").forEach(b => b.onclick = () => confirmInline(b, "Supprimer ?", () => { const [k, id] = b.dataset.delCk.split(":"); C.S[k] = C.S[k].filter(y => y.id !== id); App.save(k); App.render(); }));
  const at = $("[data-add-todo]"); if (at) at.onclick = () => openForm("Nouvelle tâche", [{ k: "t", l: "Tâche", full: true, req: true }, { k: "due", l: "Avant le", t: "date" }, { k: "note", l: "Note", full: true }], {}, v => { (C.S.todo = C.S.todo || []).push(Object.assign({ id: uid("t"), done: false }, v)); App.save("todo"); App.render(); });
  const ap = $("[data-add-pack]"); if (ap) ap.onclick = () => openForm("Nouvel objet", [{ k: "name", l: "Objet", req: true }, { k: "cat", l: "Catégorie", ph: "Vêtements" }], {}, v => { (C.S.packing = C.S.packing || []).push(Object.assign({ id: uid("k"), done: false }, v, { cat: v.cat || "Autre" })); App.save("packing"); App.render(); });
  const bt = $("[data-base-todo]"); if (bt) bt.onclick = () => { C.S.todo = BASE_TODO.map(t => ({ id: uid("t"), t, done: false })); App.save("todo"); App.render(); };
  const bp = $("[data-base-pack]"); if (bp) bp.onclick = () => { C.S.packing = BASE_PACK.map(([cat, name]) => ({ id: uid("k"), cat, name, done: false })); App.save("packing"); App.render(); };
};

/* Notes */
STD_PAGES.notes = () => `${head("Notes", "Enregistrement automatique.")}<textarea id="notes-area" class="note-area" maxlength="100000" ${W("notes") ? "" : "readonly"} placeholder="Idées, adresses, impressions…">${esc(C.S.notes || "")}</textarea>`;
STD_BIND.notes = () => { const t = $("#notes-area"); t.oninput = () => { C.S.notes = t.value; App.save("notes", true); }; };
