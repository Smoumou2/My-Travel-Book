/* My Travel Book — textes à copier-coller dans Claude pour préparer un carnet. */
const MTB_BRIDGE = `<!-- MTB-MODULE -->
<script>
/* Pont My Travel Book : à garder tel quel, tout en haut du <head>. */
window.MTB = (function () {
  var B = window.__MTB_BOOT || { data: {}, uid: "local", readonly: false, theme: "auto" }, subs = [];
  function post(m) { try { window.parent.postMessage(m, "*"); } catch (e) {} }
  function theme() { var r = document.documentElement; if (B.theme === "light" || B.theme === "dark") r.setAttribute("data-theme", B.theme); else r.removeAttribute("data-theme"); }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent || !e.data) return;
    if (e.data.mtb === "remote") { B.data[e.data.key] = e.data.v; subs.forEach(function (f) { f(e.data.key, e.data.v); }); }
    if (e.data.mtb === "theme") { B.theme = e.data.v; theme(); }
  });
  theme();
  return {
    get: function (k, d) { return Object.prototype.hasOwnProperty.call(B.data, k) ? JSON.parse(JSON.stringify(B.data[k])) : d; },
    save: function (k, v) { B.data[k] = v; post({ mtb: "set", key: k, v: v }); },
    onChange: function (f) { subs.push(f); },
    download: function (name, text) { post({ mtb: "download", filename: name, data: text }); },
    readonly: !!B.readonly
  };
})();
</script>`;

const MTB_RULES = `RÈGLES TECHNIQUES À RESPECTER (sinon l'application refuse le fichier) :
- Un seul fichier .html autonome. Il commence exactement par <!doctype html>.
- Colle ce pont, sans le modifier, tout en haut du <head> :
${MTB_BRIDGE}
- Aucune bibliothèque chargée depuis Internet (pas de CDN, pas de <script src="https://...">). Tout le JavaScript et tout le CSS sont dans le fichier. Pas de polices externes : utilise les polices du système.
- Les images en ligne (https) et les images en data: sont autorisées. Aucun autre appel réseau, sauf la météo sur api.open-meteo.com.
- N'utilise jamais localStorage, sessionStorage, IndexedDB, cookies, window.storage ni window.claude. Les données passent uniquement par :
  MTB.get(clé, valeurParDéfaut) pour lire ; MTB.save(clé, valeur) après chaque modification ; MTB.onChange((clé, valeur) => …) pour réafficher quand un autre membre modifie ; MTB.readonly (true = lecture seule : cache les boutons de modification) ; MTB.download(nom, texte) pour proposer une sauvegarde.
- Seules ces clés sont enregistrées (chaque valeur est du JSON, moins de 900 Ko par clé) :
  planning → days, modifs, placeState ; budget → expenses, settings ; réservations → lodging, transport ; checklist → todo, packing ; notes → docs, notes ; découvertes → wishlist, customPlaces, stampState, shopState, appState ; commun → log.
  Range chaque information dans la clé de la bonne rubrique : les droits de partage suivent ces rubriques.
- Mode clair/sombre : définis tes couleurs avec des variables CSS. Suis prefers-color-scheme, et respecte html[data-theme="light"] et html[data-theme="dark"], qui l'emportent.
- Conçu d'abord pour téléphone (390 px de large) : aucun défilement horizontal, boutons d'au moins 44 px, texte d'au moins 16 px. Il doit aussi bien marcher sur ordinateur.
- Taille totale du fichier : moins de 3,5 Mo.`;

const MTB_JSON_SCHEMA = `FORMAT DU FICHIER .json (carnet standard) — un seul objet, toutes les clés sont facultatives :
{
  "settings": { "base": "EUR", "rates": { "EUR": 1, "JPY": 175.9 } },
  "days": [ { "date": "AAAA-MM-JJ", "title": "…", "city": "…", "acts": [ { "id": "a1", "start": "HH:MM", "dur": "1 h 30", "title": "…", "place": "adresse", "price": 0, "cur": "EUR", "status": "prevu|a_reserver|reserve|paye|annule", "link": "https://…", "note": "…" } ] } ],
  "lodging": [ { "id": "l1", "name": "…", "addr": "…", "in": "AAAA-MM-JJ", "out": "AAAA-MM-JJ", "status": "a_reserver|reserve|paye|annule", "ref": "…", "price": 0, "cur": "EUR", "phone": "…", "gps": "lat, lon", "url": "https://…", "note": "…" } ],
  "transport": [ { "id": "r1", "type": "Avion|Train|Bus|Ferry|Voiture|Autre", "date": "AAAA-MM-JJ", "time": "HH:MM", "from": "…", "to": "…", "status": "a_reserver|reserve|paye|annule", "ref": "…", "price": 0, "cur": "EUR", "url": "https://…", "note": "…" } ],
  "expenses": [ { "id": "e1", "label": "…", "amount": 0, "cur": "EUR", "cat": "transport|hebergement|repas|activite|achats|sante|autre", "status": "prevu|paye", "date": "AAAA-MM-JJ", "note": "…" } ],
  "todo": [ { "id": "t1", "t": "…", "due": "AAAA-MM-JJ", "note": "…", "done": false } ],
  "packing": [ { "id": "k1", "name": "…", "cat": "Vêtements", "done": false } ],
  "notes": "texte libre"
}
Chaque "id" est unique. Les montants sont des nombres (pas de texte). Devises en code à 3 lettres (EUR, USD, JPY, VND…).`;

const PROMPT_NEW = `Je crée un carnet de voyage dans mon application « My Travel Book ». Prépare-moi le fichier à importer.

MON VOYAGE :
- Nom du voyage : [NOM DU VOYAGE]
- Dates : du [JJ/MM/AAAA] au [JJ/MM/AAAA]
- Départ de : [VILLE DE DÉPART]
- Étapes (villes et nombre de nuits) : [VILLE 1 – X nuits], [VILLE 2 – X nuits], [...]
- Voyageurs : [SEUL / EN COUPLE / ENTRE AMIS / EN FAMILLE – nombre de personnes]
- Budget total : [MONTANT] [DEVISE]
- Hébergements déjà réservés : [NOM, ADRESSE, DATES, PRIX, N° DE RÉSERVATION] ou [AUCUN]
- Transports déjà réservés : [TYPE, DATE, HEURE, DE → À, PRIX, N° DE RÉSERVATION] ou [AUCUN]
- Ce que j'aime : [CENTRES D'INTÉRÊT : nature, musées, cuisine de rue, vie nocturne…]
- Contraintes : [RÉGIME ALIMENTAIRE, RYTHME, MOBILITÉ, CE QUE JE NE VEUX PAS…]
- Type de fichier voulu : [JSON] pour un carnet standard (simple, toutes les rubriques de l'application) ou [HTML] pour un carnet sur mesure (tableau de bord personnalisé, avec ton design)

CE QUE TU FAIS :
1. Pose-moi d'abord les questions utiles s'il manque une information importante. Si une case entre crochets n'est pas remplie, propose une valeur raisonnable et signale-la.
2. Vérifie sur le web les adresses, horaires et prix que tu ajoutes, et indique ce qui reste à confirmer.
3. Remplis un planning jour par jour réaliste (horaires, trajets entre les lieux, temps libres), les réservations, le budget, une liste de choses à faire et une liste de bagages adaptées au voyage.
4. Donne-moi le fichier final à télécharger, nommé [nom-du-voyage].json ou [nom-du-voyage].html.

SI JE CHOISIS JSON :
${MTB_JSON_SCHEMA}

SI JE CHOISIS HTML :
Crée un tableau de bord de voyage complet (vue d'ensemble, calendrier, planning du jour, budget, réservations, checklist, carte, notes), avec un design propre au voyage.
${MTB_RULES}

Avant de me donner le fichier, vérifie toi-même chaque règle ci-dessus et corrige ce qui ne va pas.`;

const PROMPT_EXISTING = `J'utilise l'application « My Travel Book » et j'ai déjà un tableau de bord de voyage : [COLLE ICI LE CODE, JOINS LE FICHIER HTML OU DONNE LE LIEN DE L'ARTEFACT CLAUDE].
Transforme-le en fichier que je peux importer directement dans mon application, sans rien perdre.

CE QUE JE VEUX :
- Garder exactement le même contenu, les mêmes rubriques, le même design et les mêmes fonctions.
- Garder toutes mes données actuelles : elles servent de valeurs de départ (MTB.get(clé, valeurDeDépart)), et mes modifications futures sont enregistrées dans l'application.
- Ce que je veux changer en plus : [MODIFICATIONS SOUHAITÉES ou RIEN]
- Fichier à me donner : [HTML] pour un carnet sur mesure (« Importer le carnet », ou « Mettre à jour le carnet (.html) » s'il existe déjà), ou [JSON] pour importer seulement mes données dans un carnet standard (« Importer une sauvegarde »).

CE QUE TU FAIS POUR LE HTML :
1. Repère tout ce qui enregistre ou lit des données (localStorage, window.storage, window.claude, IndexedDB, variables d'état…) et remplace-le par MTB.get / MTB.save, avec les bonnes clés ci-dessous. Ajoute MTB.onChange pour réafficher quand un autre membre modifie.
2. Remplace chaque bibliothèque chargée depuis Internet par sa version complète collée dans le fichier, ou par du code équivalent. Supprime les polices externes.
3. Remplace les téléchargements par MTB.download(nom, texte).
4. Ajoute le mode clair/sombre et l'affichage téléphone s'ils manquent.
${MTB_RULES}

CE QUE TU FAIS POUR LE JSON :
Extrais toutes mes données du tableau de bord et range-les dans ce format :
${MTB_JSON_SCHEMA}

Avant de me donner le fichier, vérifie toi-même chaque règle, puis liste en 5 lignes maximum ce que tu as changé et ce que je dois vérifier.`;

const Prompts = {
  view() {
    const box = (id, title, sub, text) => `<div class="prompt-box"><div class="row"><div style="flex:1;min-width:180px"><b>${title}</b><div class="small muted">${sub}</div></div><button class="btn sm pri" data-copy-prompt="${id}">${ic("copy")}Copier</button></div><pre class="prompt-txt" tabindex="0">${esc(text)}</pre></div>`;
    return `<details class="card prompts"><summary><b>Créer ton carnet avec Claude</b> <span class="small muted">(textes à copier-coller)</span></summary>
      <div class="stack" style="margin-top:12px">
        <p class="small">Copie un texte, colle-le dans une conversation Claude et remplace ce qui est entre [crochets]. Claude te donne un fichier. Ensuite : crée un carnet <b>standard</b> et utilise « Importer une sauvegarde » pour un .json, ou un carnet <b>sur mesure</b> et « Importer le carnet » pour un .html.</p>
        ${box("new", "1. Nouveau voyage", "Claude prépare tout ton carnet à partir de tes informations.", PROMPT_NEW)}
        ${box("existing", "2. J'ai déjà un tableau de bord", "Claude transforme ton tableau de bord existant pour l'application.", PROMPT_EXISTING)}
      </div></details>`;
  },
  async copy(id) {
    const t = id === "new" ? PROMPT_NEW : PROMPT_EXISTING;
    try { await navigator.clipboard.writeText(t); toast("Texte copié : colle-le dans Claude"); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = t; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast("Texte copié : colle-le dans Claude"); } catch (x) { toast("Sélectionne le texte et copie-le à la main"); }
      ta.remove();
    }
  }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-copy-prompt]"); if (b) { e.preventDefault(); Prompts.copy(b.dataset.copyPrompt); } });
