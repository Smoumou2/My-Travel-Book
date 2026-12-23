/* My Travel Book — gestes sur les listes (téléphone).
   Glisser vers la gauche : supprimer (avec confirmation). Glisser vers la droite : cocher / valider.
   Les cases à cocher et les boutons restent utilisables à la souris et au doigt. */
(function () {
  "use strict";
  if (window.__mtbSwipe) return; window.__mtbSwipe = true;
  const SEL = ".todo, .pk, .tl, tbody tr, [data-swipe]";
  const TH = 72;
  const css = document.createElement("style");
  css.textContent = `
  .sw-row{transition:transform .22s ease}
  .sw-moving{transition:none!important}
  .sw-left{box-shadow:inset -6px 0 0 var(--crit,#c0392b);background:color-mix(in srgb,var(--crit,#c0392b) 14%,transparent)!important}
  .sw-right{box-shadow:inset 6px 0 0 var(--ok,#2e8b57);background:color-mix(in srgb,var(--ok,#2e8b57) 14%,transparent)!important}
  .sw-sheet{position:fixed;left:0;right:0;bottom:0;z-index:300;background:var(--surface,#fff);color:var(--ink,#111);border-top:1px solid var(--line,#ddd);
    padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));box-shadow:0 -8px 30px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:10px;animation:swUp .18s ease}
  .sw-sheet b{font-size:16px}.sw-sheet .sw-acts{display:flex;gap:10px}
  .sw-sheet button{flex:1;min-height:48px;border-radius:10px;border:1px solid var(--line,#ccc);background:var(--surface-2,#f4f4f4);color:inherit;font:inherit;font-weight:700}
  .sw-sheet .sw-del{background:var(--crit,#c0392b);border-color:var(--crit,#c0392b);color:#fff}
  .sw-hint{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:299;background:var(--ink,#111);color:var(--surface,#fff);padding:8px 14px;border-radius:99px;font-size:13px}
  @keyframes swUp{from{transform:translateY(100%)}to{transform:none}}
  @media (prefers-reduced-motion:reduce){.sw-row{transition:none}.sw-sheet{animation:none}}`;
  (document.head || document.documentElement).appendChild(css);

  const attrStarts = (row, prefix) => {
    for (const el of row.querySelectorAll("button,[role=button],a")) for (const a of el.attributes) if (a.name.startsWith(prefix)) return el;
    return null;
  };
  const actions = row => {
    const del = attrStarts(row, "data-del"), edit = attrStarts(row, "data-edit") || attrStarts(row, "data-vedit");
    const ck = row.querySelector('input[type=checkbox]:not([disabled])');
    if (!del && !edit && !ck) return null;
    return { del, edit, ck };
  };
  const label = row => { const t = row.querySelector("b, .tx, .nm, label, td"); return (t ? t.textContent : row.textContent).trim().replace(/\s+/g, " ").slice(0, 70); };
  const hint = m => { const h = document.createElement("div"); h.className = "sw-hint"; h.textContent = m; document.body.appendChild(h); setTimeout(() => h.remove(), 1800); };
  const wait = (fn, ms = 1500) => new Promise(res => { const t0 = Date.now(); (function poll() { const v = fn(); if (v || Date.now() - t0 > ms) return res(v); setTimeout(poll, 40); })(); });

  async function doDelete(row, a) {
    if (a.del) { press(a.del); if (a.del.dataset.armed) press(a.del); return; }
    if (!a.edit) return;
    press(a.edit);
    const modal = await wait(() => [...document.querySelectorAll(".modal-bg")].pop());
    if (!modal) return;
    const d = modal.querySelector("[data-del]");
    if (!d) { const x = modal.querySelector("[data-x]"); if (x) x.click(); hint("Cet élément ne peut pas être supprimé"); return; }
    d.click();
    const yes = await wait(() => modal.querySelector("[data-yes]"));
    if (yes) yes.click();
  }
  function confirmSheet(row, a) {
    document.querySelectorAll(".sw-sheet").forEach(s => s.remove());
    const s = document.createElement("div"); s.className = "sw-sheet"; s.setAttribute("role", "dialog"); s.setAttribute("aria-label", "Confirmer la suppression");
    const b = document.createElement("b"); b.textContent = "Supprimer « " + label(row) + " » ?";
    const acts = document.createElement("div"); acts.className = "sw-acts";
    const no = document.createElement("button"); no.type = "button"; no.textContent = "Annuler";
    const yes = document.createElement("button"); yes.type = "button"; yes.className = "sw-del"; yes.textContent = "Supprimer";
    acts.append(no, yes); s.append(b, acts); document.body.appendChild(s);
    const close = () => s.remove();
    no.onclick = close; yes.onclick = () => { close(); doDelete(row, a); };
    setTimeout(() => yes.focus(), 50);
  }

  let st = null, lastSwipe = 0, own = false;
  const press = el => { own = true; try { el.click(); } finally { own = false; } };
  document.addEventListener("touchstart", e => {
    if (e.touches.length !== 1) return;
    const row = e.target.closest(SEL);
    if (!row || e.target.closest("input,select,textarea,.sw-sheet,.modal-bg")) return;
    const a = actions(row); if (!a) return;
    const wrap = row.closest(".tbl-wrap, .table-wrap");
    const scrollsX = wrap && wrap.scrollWidth > wrap.clientWidth + 4;
    st = { row, a, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, mode: scrollsX ? "none" : null };
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!st || st.mode === "v" || st.mode === "none") return;
    const t = e.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (!st.mode) { if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) st.mode = "h"; else if (Math.abs(dy) > 10) { st.mode = "v"; return; } else return; }
    e.preventDefault();
    const canL = !!(st.a.del || st.a.edit), canR = !!st.a.ck;
    st.dx = Math.max(canL ? -140 : 0, Math.min(canR ? 140 : 0, dx));
    st.row.classList.add("sw-row", "sw-moving");
    st.row.style.transform = `translateX(${st.dx}px)`;
    st.row.classList.toggle("sw-left", st.dx < -TH / 2);
    st.row.classList.toggle("sw-right", st.dx > TH / 2);
  }, { passive: false });
  const end = () => {
    if (!st) return;
    const { row, a, dx, mode } = st; st = null;
    if (mode !== "h") return;
    lastSwipe = Date.now();
    row.classList.remove("sw-moving", "sw-left", "sw-right"); row.style.transform = "";
    if (dx <= -TH) confirmSheet(row, a);
    else if (dx >= TH && a.ck) press(a.ck);
  };
  document.addEventListener("touchend", end); document.addEventListener("touchcancel", end);
  // Une ligne glissée ne doit pas ouvrir son lien ou son bouton par erreur
  document.addEventListener("click", e => { if (!own && Date.now() - lastSwipe < 450 && e.target.closest(SEL)) { e.preventDefault(); e.stopPropagation(); } }, true);
})();
