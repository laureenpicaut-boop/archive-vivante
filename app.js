"use strict";
// Archive vivante : interface. Tout le texte affiché passe par textContent (jamais innerHTML),
// pour que rien de ce qui est saisi ou importé ne devienne du code.

const app = document.getElementById("app");
const viewer = document.getElementById("viewer");

const TYPE_LABELS = {
  vue: "Vues d'exposition", oeuvre: "Œuvres", cartel: "Cartels", "texte-salle": "Textes de salle",
  livret: "Livret", catalogue: "Catalogue de l'exposition", page: "Pages", "fiche-lecture": "Fiches de lecture", couverture: "Couverture",
  affiche: "Affiche", capture: "Captures", photo: "Photos", pochette: "Pochettes", autre: "Autres",
};

const FIELDS = {
  expoAvoir: [["institution", "Institution"], ["ville", "Ville", "place"], ["pays", "Pays", "place"], ["debut", "Début", "date"], ["fin", "Fin", "date"],
    ["artistes", "Artistes", "people", "artiste"], ["commissaires", "Commissaires", "people", "commissaire"]],
  expoVue: [["institution", "Institution"], ["ville", "Ville", "place"], ["pays", "Pays", "place"], ["visite", "Date de visite", "date"],
    ["artistes", "Artistes", "people", "artiste"], ["commissaires", "Commissaires", "people", "commissaire"]],
  livre: [["auteur", "Auteur"], ["annee", "Année"], ["editeur", "Éditeur"],
    ["genre", "Type", "select", ["", "Roman", "Littérature", "Essai sur l'art", "Essai théorique", "Catalogue", "Magazine", "Autre"]],
    ["resume", "Résumé (quatrième de couverture)", "textarea"]],
  podcast: [["emission", "Émission"], ["episode", "Épisode"], ["invites", "Invités"], ["date", "Date d'écoute", "date"], ["lien", "Lien"]],
  film: [["realisateur", "Réalisation"], ["annee", "Année"], ["date_vu", "Date de visionnage", "date"],
    ["note", "Ma note", "select", ["", "★", "★★", "★★★", "★★★★", "★★★★★"]]],
  serie: [["createur", "Création"], ["saisons", "Saisons vues"], ["date_vu", "Date de visionnage", "date"],
    ["note", "Ma note", "select", ["", "★", "★★", "★★★", "★★★★", "★★★★★"]]],
  doc: [["realisateur", "Réalisation"], ["annee", "Année"], ["sujet", "Sujet"], ["date_vu", "Date de visionnage", "date"]],
  musique: [["genres", "Genres musicaux (séparés par des virgules)"], ["bio", "Biographie", "textarea"]],
};

// ---------- outils ----------

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.setAttribute("style", v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

function thumb(mediaId, extra) {
  const el = h("div", Object.assign({ class: "thumb" }, extra || {}));
  if (mediaId) el.dataset.media = mediaId;
  return el;
}

// Remplit les vignettes et images après chaque affichage (les fichiers sont lus dans la base locale).
async function hydrate(root) {
  for (const el of root.querySelectorAll("[data-media]")) {
    const url = await blobUrl(el.dataset.media, "display");
    if (url) el.style.backgroundImage = "url(\"" + url + "\")";
  }
  for (const el of root.querySelectorAll("img[data-img]")) {
    const url = await blobUrl(el.dataset.img, "display");
    if (url) el.src = url;
  }
}
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) hydrate(n.parentNode || n); })
  .observe(document.body, { childList: true, subtree: true });

async function shareOrDownload(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = h("a", { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
}

async function downloadOriginal(m) {
  const blob = await getBlob(m.id, "original");
  if (!blob) { toast("Fichier introuvable"); return; }
  await shareOrDownload(new File([blob], m.name || ("fichier" + extFor(m)), { type: blob.type || m.mime || "image/jpeg" }));
}

async function openPdf(m) {
  const blob = await getBlob(m.id, "original");
  if (!blob) { toast("PDF introuvable"); return; }
  const url = URL.createObjectURL(blob.type === "application/pdf" ? blob : blob.slice(0, blob.size, "application/pdf"));
  const w = window.open(url, "_blank");
  if (!w) await shareOrDownload(new File([blob], m.name || "document.pdf", { type: "application/pdf" }));
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Texte copié"); }
  catch (e) { toast("Copie impossible : sélectionne le texte à la main"); }
}

function daysLeft(fin) {
  if (!fin) return null;
  const end = new Date(fin + "T23:59:59");
  if (isNaN(end)) return null;
  return Math.ceil((end - new Date()) / 86400000);
}

function endBadge(fin) {
  const d = daysLeft(fin);
  if (d === null) return null;
  if (d < 0) return h("span", { class: "badge" }, "Terminée");
  return h("span", { class: "badge " + (d <= 7 ? "hot" : d <= 21 ? "soon" : "") }, "J-" + d);
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso.slice(0, 10) + "T12:00:00");
  return isNaN(d) ? iso : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function statusLabel(kind, s, inList) {
  const found = ((KINDS[kind] || {}).statuses || []).find(([k]) => k === s);
  return found ? found[inList ? 2 : 1] : "";
}

let saveTimers = {};
function debounce(key, fn, ms) {
  clearTimeout(saveTimers[key]);
  saveTimers[key] = setTimeout(fn, ms || 600);
}

// Envoie des fichiers un par un (les photos d'iPhone peuvent être lourdes).
async function uploadFiles(files, pathFor, done) {
  const list = Array.from(files).filter((f) => isImage(f) || isPdf(f));
  if (!list.length) { toast("Aucune image ni PDF dans ce choix."); return; }
  let n = 0;
  for (const file of list) {
    n += 1;
    toast("Import " + n + " / " + list.length + "…");
    try { await api("POST", pathFor(file), undefined, file); }
    catch (e) { toast(file.name + " : " + e.message); }
  }
  toast(list.length + (list.length > 1 ? " fichiers ajoutés" : " fichier ajouté") + ". Lecture du texte en cours…");
  done();
}

function dropZone(text, onFiles) {
  const pick = h("input", { type: "file", accept: "image/*,.heic,.heif,application/pdf,.pdf", multiple: true, hidden: true,
    onchange: () => { onFiles(pick.files); pick.value = ""; } });
  const cam = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true,
    onchange: () => { onFiles(cam.files); cam.value = ""; } });
  const zone = h("div", { class: "drop" },
    h("div", {}, text),
    h("div", { class: "row", style: "justify-content:center;margin-top:10px" },
      h("button", { class: "btn primary", type: "button", onclick: () => cam.click() }, "Prendre une photo"),
      h("button", { class: "btn", type: "button", onclick: () => pick.click() }, "Photos ou PDF")),
    pick, cam);
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); onFiles(e.dataTransfer.files); });
  return zone;
}

let pollTimer;
function pollIfPending(items, rerender) {
  clearTimeout(pollTimer);
  if (items.some((m) => m.ocr_status === "en-attente")) pollTimer = setTimeout(rerender, 2500);
}

async function refreshInboxCount() {
  try {
    const items = await api("GET", "inbox");
    const pill = document.getElementById("inbox-count");
    pill.textContent = items.length; pill.hidden = items.length === 0;
  } catch (e) { /* ignoré */ }
}

function setTab(tab) {
  document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab && tab !== "capture"));
}

function backLink(href, label) { return h("a", { href, class: "back" }, "‹ " + label); }
function listHref(kind) { return kind === "expo" ? "#/expos" : "#/liste/" + kind; }

function backupReminder(nFiches) {
  if (!nFiches) return null;
  const last = getPref("lastBackup");
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null;
  if (days !== null && days < 7) return null;
  return h("a", { class: "note row between", href: "#/reglages" },
    h("span", {}, days === null ? "Tu n'as pas encore fait de sauvegarde." : "Dernière sauvegarde il y a " + days + " jours."),
    h("strong", {}, "Sauvegarder ›"));
}

// ---------- accueil ----------

async function viewArchive() {
  setTab("archive");
  const [fiches, inbox, people, etat] = await Promise.all([api("GET", "fiches"), api("GET", "inbox"), api("GET", "personnes"), api("GET", "etat")]);
  const expos = fiches.filter((f) => f.kind === "expo");
  const biblio = fiches.filter((f) => BIBLIO_KINDS.includes(f.kind));
  const covers = (list) => list.filter((f) => f.cover).slice(0, 3).map((f) => thumb(f.cover));
  const pad = (arr) => arr.concat([thumb(), thumb(), thumb()]).slice(0, 3);
  const rub = (href, name, sub, list, off) => h(off ? "div" : "a", { class: "card rub" + (off ? " off" : ""), href: off ? null : href },
    h("div", { class: "thumbs3" }, pad(list ? covers(list) : [])),
    h("div", {}, h("div", { class: "t" }, name), h("div", { class: "quiet small" }, sub)));
  const nVues = expos.filter((f) => f.status === "vue").length;
  app.replaceChildren(h("div", { class: "stack" },
    h("div", {}, h("h1", {}, "Archive"), h("div", { class: "quiet" }, "Tes expositions et ta bibliothèque")),
    backupReminder(fiches.length),
    etat.ocr_error ? h("div", { class: "note" }, "Lecture du texte indisponible : " + etat.ocr_error) : null,
    inbox.length ? h("a", { class: "card row between accent-card", href: "#/a-ranger" },
      h("span", { class: "t" }, inbox.length + (inbox.length > 1 ? " fichiers à ranger" : " fichier à ranger")), h("span", {}, "Ranger ›")) : null,
    h("div", { class: "grid" },
      rub("#/expos", "Expositions", nVues + (nVues > 1 ? " vues · " : " vue · ") + (expos.length - nVues) + " à voir", expos),
      rub("#/bibliotheque", "Bibliothèque", biblio.length + (biblio.length > 1 ? " fiches" : " fiche"), biblio)),
    h("div", { class: "stack", style: "gap:8px" }, h("div", { class: "label" }, "Repères"),
      h("div", { class: "chips" }, h("a", { class: "chip", href: "#/personnes" }, "Personnes · " + people.length))),
    h("a", { class: "quiet small", href: "#/reglages" }, "Tes données restent sur cet appareil. Réglages et sauvegarde ›")));
}

async function viewBiblio() {
  setTab("archive");
  const fiches = await api("GET", "fiches");
  const card = (kind) => {
    const list = fiches.filter((f) => f.kind === kind);
    const def = KINDS[kind];
    const sub = def.statuses.length
      ? def.statuses.map(([k, , l]) => list.filter((f) => f.status === k).length + " " + l.toLowerCase()).join(" · ")
      : list.length + (list.length > 1 ? " artistes" : " artiste");
    return h("a", { class: "card rub", href: listHref(kind) },
      h("div", { class: "thumbs3" }, list.filter((f) => f.cover).slice(0, 3).map((f) => thumb(f.cover)).concat([thumb(), thumb(), thumb()]).slice(0, 3)),
      h("div", {}, h("div", { class: "t" }, def.many), h("div", { class: "quiet small" }, sub)));
  };
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/", "Archive"),
    h("div", {}, h("h1", {}, "Bibliothèque"), h("div", { class: "quiet" }, "Ce que tu lis, écoutes et regardes")),
    h("div", { class: "grid" }, BIBLIO_KINDS.map(card))));
}

// ---------- listes ----------

function newFicheButton(kind) {
  const wrap = h("div", { class: "row" });
  const open = () => {
    const input = h("input", { class: "field-input", placeholder: KINDS[kind].placeholder });
    const create = async () => {
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      const status = listFilter[kind] || ((KINDS[kind].statuses[0] || [""])[0]);
      const fields = kind === "expo" && status === "vue" ? { visite: todayIso() } : {};
      const f = await api("POST", "fiches", { kind, title, status, fields });
      location.hash = "#/fiche/" + f.id;
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") create(); });
    wrap.replaceChildren(input, h("button", { class: "btn primary", type: "button", onclick: create }, "Créer"));
    input.focus();
  };
  wrap.append(h("button", { class: "btn primary", type: "button", onclick: open }, KINDS[kind].newLabel));
  return wrap;
}

let listFilter = {};
let listQuery = {};

function groupFor(kind, f) {
  const fld = f.fields;
  if (kind === "expo") return [canonPlace(fld.pays) || "Pays à préciser"];
  if (kind === "livre") return [fld.auteur || "Auteur à préciser"];
  if (kind === "podcast") return [fld.emission || "Émission à préciser"];
  if (kind === "musique") { const g = splitNames(fld.genres); return g.length ? g : ["Genre à préciser"]; }
  return [""];
}

function itemFor(kind, f) {
  const fld = f.fields;
  let sub = [], right = null;
  if (kind === "expo") {
    if (f.status === "vue") {
      sub = [fld.institution, fld.ville];
      right = h("span", { class: "year" }, (fld.visite || "").slice(0, 4) || "—");
    } else {
      sub = [fld.institution, fld.ville, fld.debut && fld.debut === fld.fin ? "le " + fmtDate(fld.debut) + (fld.heure ? " à " + fld.heure.replace(":", "h") : "") : fld.debut || fld.fin ? (fld.debut ? "du " + fmtDate(fld.debut) + " " : "") + (fld.fin ? "au " + fmtDate(fld.fin) : "") : ""];
      right = endBadge(fld.fin);
    }
  } else if (kind === "livre") sub = [fld.annee, fld.editeur];
  else if (kind === "podcast") sub = [fld.episode, fld.invites];
  else if (kind === "film" || kind === "doc") { sub = [fld.realisateur, fld.annee]; right = fld.note ? h("span", { class: "badge" }, fld.note) : null; }
  else if (kind === "serie") { sub = [fld.createur, fld.saisons ? fld.saisons + " saison(s)" : ""]; right = fld.note ? h("span", { class: "badge" }, fld.note) : null; }
  else if (kind === "musique") sub = [splitNames(fld.genres).join(", ")];
  if (kind === "expo" && fld.type) sub.unshift(fld.type === "collective" ? "Collective" : "Personnelle");
  return h("a", { class: "item", href: "#/fiche/" + f.id },
    !f.cover && fld.visuel ? remoteThumb(fld.visuel, "") : thumb(f.cover),
    h("div", { class: "grow" }, h("div", { class: "t" }, f.title), h("div", { class: "quiet small" }, sub.filter(Boolean).join(" · "))),
    right);
}

// Déplace une expo entre « À voir » et « Vues ». En passant en Vue, la date de visite est mise à aujourd'hui si elle est vide.
async function moveExpo(f, after) {
  const toVue = f.status !== "vue";
  const data = { status: toVue ? "vue" : "a-voir" };
  if (toVue && !f.fields.visite) data.fields = { visite: todayIso() };
  await api("PUT", "fiches/" + f.id, data);
  toast(toVue ? "Déplacée dans Vues" + (data.fields ? " (visite : aujourd'hui, modifiable)" : "") : "Déplacée dans À voir");
  after();
}

function sortIn(kind, status) {
  if (kind === "expo" && status === "vue") return (a, b) => (b.fields.visite || "").localeCompare(a.fields.visite || "");
  if (kind === "expo") return (a, b) => (a.fields.fin || "9999").localeCompare(b.fields.fin || "9999");
  if (kind === "livre") return (a, b) => (a.fields.annee || "").localeCompare(b.fields.annee || "");
  return (a, b) => (b.updated || "").localeCompare(a.updated || "");
}

async function viewList(kind) {
  setTab("archive");
  const def = KINDS[kind];
  if (!def) { location.hash = "#/"; return; }
  const fiches = (await api("GET", "fiches")).filter((f) => f.kind === kind);
  const filter = listFilter[kind] || (def.statuses[0] || [""])[0];
  const results = h("div", { class: "list" });
  const fill = () => {
    const q = fold((listQuery[kind] || "").trim());
    const shown = fiches.filter((f) => (!def.statuses.length || f.status === filter) && (!q || f.search.includes(q)));
    const groups = {};
    // Regroupe sans tenir compte des majuscules, accents ni espaces : « France », « france » et « France  » vont ensemble.
    const names = {};
    for (const f of shown) for (const g of groupFor(kind, f)) {
      const key = fold(g).replace(/\s+/g, " ").trim();
      if (!names[key]) names[key] = g;
      (groups[key] = groups[key] || []).push(f);
    }
    const keys = Object.keys(groups).sort((a, b) => names[a].localeCompare(names[b], "fr"));
    results.replaceChildren(...(keys.length ? keys.map((k) => h("div", { class: "group" },
      k ? h("div", { class: "label" }, names[k] + " · " + groups[k].length) : null,
      groups[k].sort(sortIn(kind, filter)).map((f) => itemFor(kind, f))))
      : [h("div", { class: "empty card" }, q ? "Aucun résultat." : "Rien ici pour l'instant.")]));
  };
  const search = h("input", { type: "search", class: "search", placeholder: kind === "expo" ? "Chercher : titre, artiste, lieu, mot d'un cartel" : "Chercher dans " + def.many.toLowerCase(),
    value: listQuery[kind] || "", oninput: (e) => { listQuery[kind] = e.target.value; fill(); } });
  const seg = def.statuses.length ? h("div", { class: "seg" }, def.statuses.map(([k, , label]) =>
    h("button", { type: "button", class: k === filter ? "on" : "", onclick: () => { listFilter[kind] = k; viewList(kind); } },
      label + " · " + fiches.filter((f) => f.status === k).length))) : null;
  fill();
  app.replaceChildren(h("div", { class: "stack" },
    backLink(kind === "expo" ? "#/" : "#/bibliotheque", kind === "expo" ? "Archive" : "Bibliothèque"),
    h("div", { class: "row between" }, h("h1", {}, def.many), newFicheButton(kind)),
    kind === "film" ? h("div", { class: "seg" }, h("button", { type: "button", class: "on" }, "Mes films"),
      h("button", { type: "button", onclick: () => { location.hash = "#/letterboxd"; } }, "Letterboxd")) : null,
    kind === "expo" ? await veilleCard() : null,
    seg, search, results));
}

// ---------- Letterboxd ----------

let lbFilter = "watchlist";
async function viewLetterboxd() {
  setTab("archive");
  const all = await getAll("letterboxd");
  const input = h("input", { type: "file", accept: ".zip,.csv,application/zip,text/csv", multiple: true, hidden: true, onchange: async () => {
    const files = Array.from(input.files); input.value = "";
    try { const r = await importLetterboxd(files); toast(r.total + " films importés, dont " + r.added + " nouveaux"); viewLetterboxd(); }
    catch (e) { toast(e.message); }
  } });
  const shown = all.filter((e) => e.list === lbFilter)
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.name.localeCompare(b.name, "fr"));
  const row = (e) => h("div", { class: "item" },
    h("div", { class: "grow" }, h("div", { class: "t" }, e.name),
      h("div", { class: "quiet small" }, [e.year, e.date ? (e.list === "watched" ? "vu le " : "ajouté le ") + fmtDate(e.date) : ""].filter(Boolean).join(" · "))),
    e.fiche ? h("a", { class: "btn ghost", href: "#/fiche/" + e.fiche }, "Fiche ›")
      : h("button", { class: "btn ghost", type: "button", onclick: async () => { const id = await letterboxdToFiche(e.key); location.hash = "#/fiche/" + id; } }, "Créer une fiche"));
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/bibliotheque", "Bibliothèque"),
    h("div", { class: "row between" }, h("h1", {}, "Films"), h("button", { class: "btn primary", type: "button", onclick: () => input.click() }, "Importer depuis Letterboxd"), input),
    h("div", { class: "seg" }, h("button", { type: "button", onclick: () => { location.hash = "#/liste/film"; } }, "Mes films"),
      h("button", { type: "button", class: "on" }, "Letterboxd")),
    h("div", { class: "quiet small" }, "Un bonus à côté de tes propres fiches. Sur letterboxd.com : Settings, Data, « Export your data ». Choisis ensuite ici le fichier zip reçu. Chaque import remplace le précédent."),
    h("div", { class: "seg" }, [["watchlist", "Watchlist"], ["watched", "Vus"]].map(([k, l]) =>
      h("button", { type: "button", class: k === lbFilter ? "on" : "", onclick: () => { lbFilter = k; viewLetterboxd(); } },
        l + " · " + all.filter((e) => e.list === k).length))),
    shown.length ? h("div", { class: "list" }, shown.map(row)) : h("div", { class: "empty card" }, all.length ? "Rien dans cette liste." : "Pas encore d'import.")));
}

// ---------- fiche ----------

function fieldInput(f, def) {
  const [key, label, type, options] = def;
  const val = f.fields[key] || "";
  const save = (v) => debounce("f-" + key, () => api("PUT", "fiches/" + f.id, { fields: { [key]: v } }).then(() => toast("Enregistré")));
  let input;
  if (type === "people") return peopleEditor(f, key, label, options);
  if (type === "select") input = h("select", { onchange: (e) => save(e.target.value) }, options.map((o) => h("option", { value: o, selected: o === val }, o || "—")));
  else if (type === "place") input = h("input", { type: "text", value: val, list: "dl-" + key, autocomplete: "off", oninput: (e) => save(e.target.value) });
  else if (type === "textarea") input = h("textarea", { rows: 4, oninput: (e) => save(e.target.value) }, val);
  else input = h("input", { type: type || "text", value: val, oninput: (e) => save(e.target.value) });
  return h("label", { class: "field", style: type === "textarea" ? "grid-column:1/-1" : null }, h("span", {}, label), input);
}

// Les artistes (ou commissaires) un par un : une pastille par nom, avec des suggestions tirées des autres fiches.
let peopleCache = [];
function peopleEditor(f, key, label, cat) {
  let names = splitNames(f.fields[key]);
  const dlId = "dl-people-" + key;
  const list = h("datalist", { id: dlId }, peopleCache.filter((p) => p.cats.includes(cat)).map((p) => h("option", { value: p.name })));
  const chipsBox = h("div", { class: "chips" });
  const input = h("input", { type: "text", list: dlId, autocomplete: "off", placeholder: "Ajouter un nom", "aria-label": "Ajouter : " + label });
  const persist = () => api("PUT", "fiches/" + f.id, { fields: { [key]: joinNames(names) } }).then(() => { f.fields[key] = joinNames(names); toast("Enregistré"); });
  const draw = () => chipsBox.replaceChildren(...names.map((n, i) => h("span", { class: "chip edit" },
    h("a", { href: "#/personne/" + encodeURIComponent(n) }, n),
    h("button", { type: "button", class: "x", "aria-label": "Retirer " + n, onclick: () => { names.splice(i, 1); draw(); persist(); } }, "×"))));
  const add = () => {
    const parts = splitNames(input.value);
    input.value = "";
    let changed = false;
    for (const n of parts) if (!names.some((x) => fold(x) === fold(n))) { names.push(n); changed = true; }
    if (changed) { draw(); persist(); }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } });
  input.addEventListener("change", add);
  draw();
  return h("div", { class: "field", style: "grid-column:1/-1" }, h("span", {}, label), chipsBox,
    h("div", { class: "row", style: "flex-wrap:nowrap" }, input, h("button", { class: "btn", type: "button", onclick: add }, "Ajouter")), list);
}

const COUNTRIES = ["France", "Allemagne", "Belgique", "Suisse", "Italie", "Espagne", "Portugal", "Royaume-Uni", "Irlande", "Pays-Bas", "Luxembourg",
  "Autriche", "Danemark", "Suède", "Norvège", "Finlande", "Islande", "Pologne", "République tchèque", "Hongrie", "Grèce", "Turquie", "Roumanie",
  "Croatie", "Slovénie", "Monaco", "Maroc", "Algérie", "Tunisie", "Sénégal", "Côte d'Ivoire", "Nigeria", "Afrique du Sud", "Égypte", "Liban",
  "Israël", "Émirats arabes unis", "Qatar", "Inde", "Chine", "Japon", "Corée du Sud", "Taïwan", "Singapour", "Australie", "Nouvelle-Zélande",
  "États-Unis", "Canada", "Mexique", "Brésil", "Argentine", "Chili", "Colombie", "Cuba"];
const CITIES = ["Paris", "Lyon", "Marseille", "Bordeaux", "Lille", "Nantes", "Strasbourg", "Toulouse", "Montpellier", "Nice", "Rennes", "Metz",
  "Arles", "Avignon", "Rouen", "Dijon", "Grenoble", "Saint-Étienne", "Sète", "Londres", "Berlin", "Bruxelles", "Anvers", "Amsterdam", "Rotterdam",
  "Genève", "Bâle", "Zurich", "Lausanne", "Milan", "Venise", "Rome", "Turin", "Florence", "Madrid", "Barcelone", "Bilbao", "Lisbonne", "Porto",
  "Vienne", "Munich", "Cologne", "Kassel", "Copenhague", "Stockholm", "Oslo", "Helsinki", "Varsovie", "Prague", "Athènes", "Istanbul",
  "New York", "Los Angeles", "Chicago", "Mexico", "São Paulo", "Montréal", "Tokyo", "Séoul", "Shanghai", "Hong Kong", "Dakar", "Marrakech", "Beyrouth"];

// Suggestions pour Pays et Ville : la liste de base plus ce que tu as déjà tapé.
function placeLists(fiches) {
  const used = (k) => fiches.map((f) => canonPlace(f.fields[k])).filter(Boolean);
  const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => { const k = fold(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  return [h("datalist", { id: "dl-pays" }, uniq(used("pays").concat(COUNTRIES)).map((v) => h("option", { value: v }))),
    h("datalist", { id: "dl-ville" }, uniq(used("ville").concat(CITIES)).map((v) => h("option", { value: v })))];
}

// Sélection multiple des médias d'une fiche (pour classer ou supprimer plusieurs fichiers d'un coup).
const mediaSel = { fiche: null, ids: new Set() };

function mediaCard(f, m, rerender) {
  const owner = f.id;
  const types = KINDS[f.kind].media;
  if (mediaSel.fiche === f.id) {
    const on = mediaSel.ids.has(m.id);
    return h("div", { class: "media" + (on ? " picked" : "") },
      h("button", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), type: "button", "aria-pressed": on ? "true" : "false", "aria-label": (on ? "Désélectionner " : "Sélectionner ") + (m.name || "le fichier"),
        "data-media": m.id, onclick: () => { if (on) mediaSel.ids.delete(m.id); else mediaSel.ids.add(m.id); rerender(); } },
        h("span", { class: "tick" }, on ? "✓" : ""), m.kind === "pdf" ? h("span", { class: "pdf-tag" }, "PDF") : null),
      h("div", { class: "status" }, TYPE_LABELS[m.type] + (m.artist ? " · " + m.artist : "")));
  }
  const artists = f.kind === "expo" && f.fields.type === "collective" ? splitNames(f.fields.artistes) : [];
  return h("div", { class: "media" },
    h("button", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), type: "button", "aria-label": "Ouvrir " + (m.name || "le fichier"),
      "data-media": m.id, onclick: () => openViewer(owner, m, f, rerender) }, m.kind === "pdf" ? h("span", { class: "pdf-tag" }, "PDF") : null),
    h("button", { class: "star" + (m.star ? " on" : ""), type: "button", "aria-label": m.star ? "Retirer de ma sélection" : "Ajouter à ma sélection",
      onclick: async () => { await api("PUT", "media/" + owner + "/" + m.id, { star: !m.star }); rerender(); } }, m.star ? "★" : "☆"),
    h("select", { "aria-label": "Type du fichier", onchange: async (e) => { await api("PUT", "media/" + owner + "/" + m.id, { type: e.target.value }); rerender(); } },
      types.map((t) => h("option", { value: t, selected: t === m.type }, TYPE_LABELS[t]))),
    artists.length ? h("select", { "aria-label": "Artiste", onchange: async (e) => { await api("PUT", "media/" + owner + "/" + m.id, { artist: e.target.value }); rerender(); } },
      h("option", { value: "" }, "Artiste…"), artists.map((a) => h("option", { value: a, selected: a === m.artist }, a)),
      m.artist && !artists.includes(m.artist) ? h("option", { value: m.artist, selected: true }, m.artist) : null) : null,
    h("div", { class: "status" }, ocrStatus(m)));
}

function ocrStatus(m) {
  if (m.kind === "pdf" && m.ocr_source === "pdf") return "PDF · " + (m.pages || "?") + " p. · texte lu";
  return { "en-attente": "Lecture du texte…", fait: "Texte lu", vide: "Pas de texte trouvé", erreur: "Lecture impossible" }[m.ocr_status] || "";
}

function openViewer(owner, m, fiche, rerender) {
  const ta = h("textarea", { class: "big", "aria-label": "Texte lu" }, m.ocr || "");
  ta.addEventListener("input", () => debounce("ocr-" + m.id, () => api("PUT", "media/" + owner + "/" + m.id, { ocr: ta.value }).then(() => toast("Texte enregistré"))));
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); document.removeEventListener("keydown", onKey); if (rerender) rerender(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const pdf = m.kind === "pdf";
  const pageInput = fiche && fiche.kind === "livre" ? h("label", { class: "field" }, h("span", {}, "Page"),
    h("input", { value: m.page || "", oninput: (e) => debounce("p-" + m.id, () => api("PUT", "media/" + owner + "/" + m.id, { page: e.target.value })) })) : null;
  viewer.replaceChildren(
    h("div", { class: "imgbox", onclick: (e) => { if (e.target === e.currentTarget) close(); } }, h("img", { "data-img": m.id, alt: m.name || "" })),
    h("div", { class: "side" },
      h("div", { class: "row between" }, h("span", { class: "label" }, (TYPE_LABELS[m.type] || "Fichier") + (pdf ? " · PDF" : "")), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
      pdf ? h("div", { class: "row" }, h("strong", {}, m.name || "document.pdf"), h("span", { class: "quiet small" }, (m.pages || "?") + (m.pages > 1 ? " pages" : " page"))) : null,
      pdf ? h("button", { class: "btn primary", type: "button", onclick: () => openPdf(m) }, "Ouvrir le PDF") : null,
      pageInput,
      h("div", { class: "label" }, pdf ? "Texte du PDF" : "Texte lu dans l'image"),
      m.ocr_status === "erreur" ? h("div", { class: "note" }, m.ocr_error || "Lecture impossible") : null,
      ta,
      h("div", { class: "row" },
        h("button", { class: pdf ? "btn" : "btn primary", type: "button", onclick: () => copyText(ta.value) }, "Copier le texte"),
        h("button", { class: "btn", type: "button", onclick: () => downloadOriginal(m) }, pdf ? "Enregistrer le PDF" : "Enregistrer l'image"),
        pdf && m.ocr_source === "pdf" ? null : h("button", { class: "btn ghost", type: "button", onclick: async () => { await api("POST", "media/" + owner + "/" + m.id + "/relire"); toast("Nouvelle lecture lancée"); close(); } }, "Relire")),
      h("button", { class: "btn danger", type: "button", onclick: async () => {
        if (!confirm("Supprimer définitivement ce fichier de l'app ?")) return;
        await api("DELETE", "media/" + owner + "/" + m.id); close();
      } }, "Supprimer")));
  viewer.hidden = false;
}

let ficheTab = {};

let mediaGroup = {};

function mediaSections(f, rerender, upload, hint) {
  const selecting = mediaSel.fiche === f.id;
  const collective = f.kind === "expo" && f.fields.type === "collective";
  const by = collective ? (mediaGroup[f.id] || "type") : "type";
  const starred = f.media.filter((m) => m.star);
  const block = (label, items) => items.length ? h("div", { class: "stack", style: "gap:8px" }, h("div", { class: "label" }, label + " · " + items.length),
    h("div", { class: "mgrid" }, items.map((m) => mediaCard(f, m, rerender)))) : null;
  let sections;
  if (by === "artiste") {
    const names = splitNames(f.fields.artistes);
    f.media.forEach((m) => { if (m.artist && !names.includes(m.artist)) names.push(m.artist); });
    sections = names.map((n) => block(n, f.media.filter((m) => m.artist === n)))
      .concat([block("Sans artiste", f.media.filter((m) => !m.artist))]);
  } else sections = KINDS[f.kind].media.map((t) => block(TYPE_LABELS[t], f.media.filter((m) => m.type === t)));
  const tools = f.media.length ? h("div", { class: "row between" },
    collective ? h("div", { class: "seg" }, [["type", "Par type"], ["artiste", "Par artiste"]].map(([k, l]) =>
      h("button", { type: "button", class: k === by ? "on" : "", onclick: () => { mediaGroup[f.id] = k; rerender(); } }, l))) : h("span"),
    h("button", { class: "btn" + (selecting ? " primary" : ""), type: "button", onclick: () => {
      if (selecting) { mediaSel.fiche = null; mediaSel.ids.clear(); } else { mediaSel.fiche = f.id; mediaSel.ids.clear(); }
      rerender();
    } }, selecting ? "Terminer" : "Sélectionner")) : null;
  return [
    !selecting && starred.length ? h("div", { class: "selection stack", style: "gap:8px" }, h("div", { class: "label accent" }, "Ma sélection · " + starred.length),
      h("div", { class: "mgrid" }, starred.map((m) => mediaCard(f, m, rerender)))) : null,
    selecting ? null : upload,
    selecting ? h("div", { class: "quiet small" }, "Touche les fichiers à classer, puis choisis en bas ce qu'il faut en faire.") : h("div", { class: "quiet small" }, hint),
    tools,
    sections,
    selecting ? selectionBar(f, rerender) : null];
}

function selectionBar(f, rerender) {
  const ids = Array.from(mediaSel.ids);
  const n = ids.length;
  const apply = async (data, msg) => {
    if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
    for (const id of ids) await api("PUT", "media/" + f.id + "/" + id, data);
    toast(msg); rerender();
  };
  const artists = f.kind === "expo" && f.fields.type === "collective" ? splitNames(f.fields.artistes) : [];
  return h("div", { class: "selbar" },
    h("div", { class: "row between" }, h("strong", {}, n + (n > 1 ? " sélectionnés" : " sélectionné")),
      h("div", { class: "row" },
        h("button", { class: "btn ghost", type: "button", onclick: () => { f.media.forEach((m) => mediaSel.ids.add(m.id)); rerender(); } }, "Tout"),
        h("button", { class: "btn primary", type: "button", onclick: () => { mediaSel.fiche = null; mediaSel.ids.clear(); rerender(); } }, "Terminer"))),
    h("div", { class: "row" },
      h("select", { "aria-label": "Classer dans le type", onchange: (e) => { if (e.target.value) apply({ type: e.target.value }, "Classé dans « " + TYPE_LABELS[e.target.value] + " »"); } },
        h("option", { value: "" }, "Type…"), KINDS[f.kind].media.map((t) => h("option", { value: t }, TYPE_LABELS[t]))),
      artists.length ? h("select", { "aria-label": "Attribuer à l'artiste", onchange: (e) => { if (e.target.value !== "-") apply({ artist: e.target.value }, e.target.value ? "Attribué à " + e.target.value : "Artiste retiré"); } },
        h("option", { value: "-" }, "Artiste…"), artists.map((a) => h("option", { value: a }, a)), h("option", { value: "" }, "Aucun artiste")) : null,
      h("button", { class: "btn danger", type: "button", onclick: async () => {
        if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
        if (!confirm("Supprimer définitivement " + n + (n > 1 ? " fichiers" : " fichier") + " de l'app ?")) return;
        for (const id of ids) await api("DELETE", "media/" + f.id + "/" + id);
        mediaSel.ids.clear(); toast(n > 1 ? "Fichiers supprimés" : "Fichier supprimé"); rerender();
      } }, "Supprimer")));
}

async function viewFiche(id) {
  setTab("archive");
  let f;
  try { f = await api("GET", "fiches/" + id); }
  catch (e) { app.replaceChildren(h("div", { class: "empty" }, "Fiche introuvable.")); return; }
  const rerender = () => { if (location.hash === "#/fiche/" + id && viewer.hidden) viewFiche(id); };
  if (mediaSel.fiche && mediaSel.fiche !== id) { mediaSel.fiche = null; mediaSel.ids.clear(); }
  const kind = f.kind;
  const allFiches = kind === "expo" ? await api("GET", "fiches") : [];
  if (kind === "expo") peopleCache = await api("GET", "personnes");
  const def = KINDS[kind];
  const save = (data) => api("PUT", "fiches/" + id, data).then(() => toast("Enregistré"));
  const title = h("input", { class: "title-input", value: f.title, "aria-label": "Titre",
    oninput: (e) => debounce("title", () => save({ title: e.target.value })) });
  const status = def.statuses.length ? h("div", { class: "seg" }, def.statuses.map(([k, label]) =>
    h("button", { type: "button", class: k === f.status ? "on" : "", "aria-pressed": k === f.status ? "true" : "false", onclick: async () => {
      if (k === f.status) return;
      if (kind === "expo") { await moveExpo(f, () => viewFiche(id)); return; }
      await api("PUT", "fiches/" + id, { status: k });
      toast("Enregistré");
      viewFiche(id);
    } }, label))) : null;
  const expoType = kind === "expo" ? h("div", { class: "seg" }, [["personnelle", "Personnelle"], ["collective", "Collective"]].map(([k, l]) =>
    h("button", { type: "button", class: (f.fields.type || "") === k ? "on" : "", "aria-pressed": (f.fields.type || "") === k ? "true" : "false",
      onclick: async () => { await api("PUT", "fiches/" + id, { fields: { type: f.fields.type === k ? "" : k } }); viewFiche(id); } }, l))) : null;
  const coverMedia = f.media.find((m) => m.star && ["couverture", "affiche"].includes(m.type)) || f.media.find((m) => ["couverture", "affiche"].includes(m.type));
  const coverBtn = COVER_KINDS.includes(kind) ? h("button", { class: "btn ghost", type: "button", onclick: () => openCoverSearch(f, rerender) },
    kind === "livre" || kind === "podcast" ? "Chercher la couverture" : "Chercher l'affiche") : null;
  const upload = (type, text) => dropZone(text, (files) => uploadFiles(files, (file) => "fiches/" + id + "/media?name=" + encodeURIComponent(file.name) + "&type=" + type, rerender));
  let people = [];
  if (kind === "expo") people = splitNames(f.fields.artistes).concat(splitNames(f.fields.commissaires));
  if (kind === "expo") people = people.filter((p, i) => people.findIndex((q) => fold(q) === fold(p)) === i);
  if (kind === "livre") people = splitNames(f.fields.auteur);
  const chips = people.length ? h("div", { class: "chips" }, people.map((p) => h("a", { class: "chip", href: "#/personne/" + encodeURIComponent(p) }, p))) : null;

  let body;
  if (kind === "expo") {
    const tab = ficheTab[id] || "medias";
    const tabs = h("div", { class: "seg" }, [["medias", "Médias · " + f.media.length], ["notes", "Notes de visite"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    body = tab === "notes" ? [tabs, notesArea(f, "notes", "Impressions, idées, liens…")]
      : [tabs, mediaSections(f, rerender, upload("autre", "Ajoute les vues, œuvres, cartels, le livret ou le catalogue en PDF"),
        "Chaque fichier arrive dans « Autres » (un PDF dans « Livret ») : choisis son type sous la vignette. L'étoile l'ajoute à ta sélection.")];
  } else if (kind === "livre") {
    const tab = ficheTab[id] || "extraits";
    const pages = f.media.filter((m) => !["couverture", "fiche-lecture"].includes(m.type)).sort((a, b) => (parseInt(a.page, 10) || 1e9) - (parseInt(b.page, 10) || 1e9));
    const lectures = f.media.filter((m) => m.type === "fiche-lecture");
    const tabs = h("div", { class: "seg wrap" }, [["extraits", "Extraits · " + pages.length], ["lecture", "Fiches de lecture · " + lectures.length], ["critique", "Critique"], ["notes", "Notes"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    if (tab === "lecture") body = [tabs, upload("fiche-lecture", "Ajoute tes fiches de lecture en PDF (ou en photo)"),
      lectures.length ? h("div", { class: "list" }, lectures.map((m) => h("div", { class: "item" },
        h("button", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), type: "button", "aria-label": "Ouvrir " + (m.name || "la fiche"), "data-media": m.id,
          style: "width:56px;border:0;padding:0", onclick: () => openViewer(id, m, f, rerender) }, m.kind === "pdf" ? h("span", { class: "pdf-tag" }, "PDF") : null),
        h("div", { class: "grow" }, h("div", { class: "t" }, (m.name || "Fiche de lecture").replace(/\.pdf$/i, "")),
          h("div", { class: "quiet small" }, [m.kind === "pdf" ? (m.pages || "?") + (m.pages > 1 ? " pages" : " page") : "", fmtDate(m.added)].filter(Boolean).join(" · "))),
        m.kind === "pdf" ? h("button", { class: "btn ghost", type: "button", onclick: () => openPdf(m) }, "Ouvrir") : null)))
        : h("div", { class: "empty card" }, "Pas encore de fiche de lecture.")];
    else if (tab === "critique") body = [tabs, notesArea(f, "critique", "Ton avis en quelques lignes…")];
    else if (tab === "notes") body = [tabs, notesArea(f, "notes", "Résumés, réflexions, liens avec d'autres lectures…")];
    else body = [tabs, upload("page", "Ajoute les photos des pages qui t'ont marquée"),
      pages.length ? pages.map((m) => h("div", { class: "card extrait" },
        h("button", { class: "thumb", type: "button", "aria-label": "Ouvrir la page", "data-media": m.id, onclick: () => openViewer(id, m, f, rerender) }),
        h("div", { class: "stack", style: "gap:8px;flex:1;min-width:0" },
          h("div", { class: "row between" }, h("strong", {}, m.page ? "Page " + m.page : "Page ?"), h("span", { class: "status" }, ocrStatus(m))),
          h("pre", {}, (m.ocr || "").slice(0, 600) + ((m.ocr || "").length > 600 ? "…" : "")),
          h("div", { class: "row" },
            h("button", { class: "btn ghost", type: "button", onclick: () => copyText(m.ocr || "") }, "Copier le texte"),
            h("button", { class: "btn ghost", type: "button", onclick: () => openViewer(id, m, f, rerender) }, "Ouvrir"))))) :
        h("div", { class: "empty card" }, "Pas encore d'extrait.")];
  } else if (kind === "musique") {
    const morceaux = h("textarea", { class: "big", style: "min-height:160px", placeholder: "Un titre par ligne", "aria-label": "Morceaux favoris" }, f.fields.morceaux || "");
    morceaux.addEventListener("input", () => debounce("morceaux" + id, () => save({ fields: { morceaux: morceaux.value } })));
    body = [h("div", { class: "label" }, "Morceaux favoris"), morceaux,
      h("div", { class: "label" }, "Notes"), notesArea(f, "notes", "Concerts, souvenirs, liens…"),
      mediaSections(f, rerender, upload("autre", "Ajoute des photos ou des pochettes"), "Choisis le type sous la vignette.")];
  } else {
    body = [h("div", { class: "label" }, "Notes"), notesArea(f, "notes", "Ce que tu en retiens…"),
      mediaSections(f, rerender, upload("autre", "Ajoute une affiche, des captures ou un PDF"), "Choisis le type sous la vignette.")];
  }

  const fieldsDefs = kind === "expo" ? (f.status === "vue" ? FIELDS.expoVue : FIELDS.expoAvoir) : FIELDS[kind];
  const firstKey = fieldsDefs[0][0];
  app.replaceChildren(h("div", { class: "stack" },
    backLink(kind === "film" ? "#/liste/film" : listHref(kind), def.many),
    h("div", { class: "row", style: "align-items:flex-start;flex-wrap:nowrap;gap:14px" },
      coverMedia ? h("button", { class: "thumb cover", type: "button", "aria-label": "Voir la couverture", "data-media": coverMedia.id, onclick: () => openViewer(id, coverMedia, f, rerender) }) : null,
      h("div", { class: "stack", style: "gap:8px;flex:1;min-width:0" }, title,
      h("div", { class: "row" }, status, expoType,
        kind === "expo" && f.status === "a-voir" ? endBadge(f.fields.fin) : null,
        kind === "expo" && f.status === "vue" && f.fields.visite ? h("span", { class: "year" }, f.fields.visite.slice(0, 4)) : null,
        h("span", { class: "quiet small mono" }, f.label)),
      coverBtn ? h("div", {}, coverBtn) : null)),
    chips,
    kind === "expo" ? placeLists(allFiches) : null,
    h("details", { class: "card", open: !f.fields[firstKey] },
      h("summary", {}, "Informations"),
      h("div", { class: "fields", style: "margin-top:12px" }, fieldsDefs.map((d) => fieldInput(f, d)))),
    body,
    h("div", { style: "margin-top:24px" }, h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("Supprimer définitivement cette fiche et tous ses fichiers ?")) return;
      await api("DELETE", "fiches/" + id); location.hash = kind === "film" ? "#/liste/film" : listHref(kind);
    } }, "Supprimer la fiche"))));
  pollIfPending(f.media, rerender);
}

// ---------- couverture ----------

const COVER_KINDS = ["livre", "film", "serie", "doc", "podcast"];
const COVER_SOURCE = { livre: "Open Library", podcast: "Apple Podcasts, puis Wikipédia", film: "Wikipédia", serie: "Wikipédia", doc: "Wikipédia" };

function openCoverSearch(f, rerender) {
  const q = h("input", { type: "search", value: f.title, "aria-label": "Titre à chercher" });
  const results = h("div", { class: "cover-grid" });
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); rerender(); };
  const run = async () => {
    results.replaceChildren(h("div", { class: "quiet small" }, "Recherche…"));
    try {
      const found = await searchCovers(f.kind, q.value || f.title, f.fields);
      results.replaceChildren(...(found.length ? found.map((c) => h("button", { class: "cover-pick", type: "button", onclick: async () => {
        results.replaceChildren(h("div", { class: "quiet small" }, "Enregistrement de l'image…"));
        try { await saveCover(f.id, c); toast("Couverture ajoutée"); close(); }
        catch (e) { toast(e.message); run(); }
      } }, h("img", { src: c.thumb, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }), h("span", { class: "small" }, c.label)))
        : [h("div", { class: "empty" }, "Rien trouvé. Essaie avec moins de mots, ou ajoute ta propre photo.")]));
    } catch (e) { results.replaceChildren(h("div", { class: "note" }, "Pas de réponse (" + e.message + "). Il faut une connexion internet.")); }
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  viewer.replaceChildren(h("div", { class: "side cover-side" },
    h("div", { class: "row between" }, h("strong", {}, "Chercher une image"), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
    h("div", { class: "quiet small" }, "Seul le titre tapé ici est envoyé à " + COVER_SOURCE[f.kind] + ". L'image choisie est ensuite gardée sur ton téléphone."),
    h("div", { class: "row", style: "flex-wrap:nowrap" }, q, h("button", { class: "btn primary", type: "button", onclick: run }, "Chercher")),
    results));
  viewer.hidden = false;
  run();
}

function notesArea(f, key, placeholder) {
  const ta = h("textarea", { class: "big", placeholder, "aria-label": placeholder }, f[key] || "");
  ta.addEventListener("input", () => debounce(key + f.id, () => api("PUT", "fiches/" + f.id, { [key]: ta.value }).then(() => toast("Enregistré"))));
  return ta;
}

// ---------- à ranger ----------

let inboxSel = null; // null : mode normal ; Set : mode sélection

function fichePicker(sorted) {
  return h("select", { "aria-label": "Fiche de destination" },
    h("option", { value: "" }, "Choisir une fiche…"),
    Object.keys(KINDS).map((k) => {
      const list = sorted.filter((f) => f.kind === k);
      return list.length ? h("optgroup", { label: KINDS[k].many }, list.map((f) => h("option", { value: f.id }, f.title))) : null;
    }));
}

function defaultType(f, m) {
  if (!f) return "autre";
  if (f.kind === "livre") return m.kind === "pdf" ? "fiche-lecture" : "page";
  if (f.kind === "expo" && m.kind === "pdf") return "livret";
  return KINDS[f.kind].media.includes("autre") ? "autre" : KINDS[f.kind].media[0];
}

async function viewInbox() {
  setTab("capture");
  const [items, fiches] = await Promise.all([api("GET", "inbox"), api("GET", "fiches")]);
  const rerender = () => { if (location.hash === "#/a-ranger" && viewer.hidden) viewInbox(); };
  const sorted = fiches.slice().sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  if (inboxSel) for (const id of Array.from(inboxSel)) if (!items.some((m) => m.id === id)) inboxSel.delete(id);
  const del = async (m) => {
    if (!confirm("Supprimer définitivement ce fichier de l'app ?")) return;
    await api("DELETE", "media/inbox/" + m.id); toast("Supprimé"); rerender(); refreshInboxCount();
  };
  const row = (m) => {
    if (inboxSel) {
      const on = inboxSel.has(m.id);
      return h("button", { class: "card row pickrow" + (on ? " picked" : ""), type: "button", "aria-pressed": on ? "true" : "false",
        onclick: () => { if (on) inboxSel.delete(m.id); else inboxSel.add(m.id); rerender(); } },
        h("span", { class: "tick" }, on ? "✓" : ""),
        h("span", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), style: "width:64px", "data-media": m.id }),
        h("span", { class: "quiet small grow", style: "text-align:left" }, (m.name || "") + " · " + ocrStatus(m)));
    }
    const pick = fichePicker(sorted);
    const type = h("select", { "aria-label": "Type du fichier" });
    const fillTypes = () => {
      const f = fiches.find((x) => x.id === pick.value);
      const types = f ? KINDS[f.kind].media : ["autre"];
      type.replaceChildren(...types.map((t) => h("option", { value: t }, TYPE_LABELS[t])));
      type.value = defaultType(f, m);
    };
    pick.addEventListener("change", fillTypes); fillTypes();
    return h("div", { class: "card row", style: "align-items:flex-start;gap:14px" },
      h("button", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), type: "button", "aria-label": "Ouvrir", style: "width:96px;border:0;padding:0", "data-media": m.id,
        onclick: () => openViewer("inbox", m, null, rerender) }, m.kind === "pdf" ? h("span", { class: "pdf-tag" }, "PDF") : null),
      h("div", { class: "stack", style: "gap:8px;flex:1;min-width:200px" },
        h("div", { class: "row between" }, h("span", { class: "quiet small" }, (m.name || "") + " · " + ocrStatus(m)),
          h("button", { class: "btn ghost danger-text", type: "button", onclick: () => del(m) }, "Supprimer")),
        h("div", { class: "small serif clip" }, (m.ocr || "").slice(0, 240)),
        h("div", { class: "row" }, pick, type,
          h("button", { class: "btn primary", type: "button", onclick: async () => {
            if (!pick.value) { toast("Choisis d'abord une fiche"); return; }
            await api("POST", "inbox/" + m.id + "/ranger", { fiche: pick.value, type: type.value });
            toast("Rangé"); rerender(); refreshInboxCount();
          } }, "Ranger"))));
  };
  let bar = null;
  if (inboxSel) {
    const n = inboxSel.size;
    const pick = fichePicker(sorted);
    bar = h("div", { class: "selbar" },
      h("div", { class: "row between" }, h("strong", {}, n + (n > 1 ? " sélectionnés" : " sélectionné")),
        h("div", { class: "row" },
          h("button", { class: "btn ghost", type: "button", onclick: () => { items.forEach((m) => inboxSel.add(m.id)); rerender(); } }, "Tout"),
          h("button", { class: "btn primary", type: "button", onclick: () => { inboxSel = null; rerender(); } }, "Terminer"))),
      h("div", { class: "row" }, pick,
        h("button", { class: "btn primary", type: "button", onclick: async () => {
          if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
          if (!pick.value) { toast("Choisis d'abord une fiche"); return; }
          const f = fiches.find((x) => x.id === pick.value);
          for (const m of items.filter((x) => inboxSel.has(x.id))) await api("POST", "inbox/" + m.id + "/ranger", { fiche: pick.value, type: defaultType(f, m) });
          toast(n + (n > 1 ? " fichiers rangés dans « " : " fichier rangé dans « ") + f.title + " »"); inboxSel = new Set(); rerender(); refreshInboxCount();
        } }, "Ranger"),
        h("button", { class: "btn danger", type: "button", onclick: async () => {
          if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
          if (!confirm("Supprimer définitivement " + n + (n > 1 ? " fichiers" : " fichier") + " de l'app ?")) return;
          for (const id of Array.from(inboxSel)) await api("DELETE", "media/inbox/" + id);
          toast("Supprimé"); inboxSel = new Set(); rerender(); refreshInboxCount();
        } }, "Supprimer")),
      h("div", { class: "quiet small" }, "Le type est choisi tout seul (page, fiche de lecture, livret…). Tu peux le changer ensuite sur la fiche."));
  }
  app.replaceChildren(h("div", { class: "stack" },
    h("div", { class: "row between" }, h("div", {}, h("h1", {}, "À ranger"), h("div", { class: "quiet" }, "Capture sans réfléchir, range ensuite.")),
      items.length ? h("button", { class: "btn" + (inboxSel ? " primary" : ""), type: "button", onclick: () => { inboxSel = inboxSel ? null : new Set(); rerender(); } },
        inboxSel ? "Terminer" : "Sélectionner") : null),
    inboxSel ? null : dropZone("Photos de cartels, de pages, livrets en PDF…", (files) => uploadFiles(files, (file) => "inbox?name=" + encodeURIComponent(file.name), () => { rerender(); refreshInboxCount(); })),
    inboxSel ? null : h("div", { class: "quiet small" }, "« Prendre une photo » l'enregistre seulement dans l'app, pas dans ta photothèque."),
    fiches.length ? null : h("div", { class: "note" }, "Crée d'abord une fiche (une expo, un livre…) pour pouvoir y ranger tes fichiers."),
    items.length ? items.map(row) : h("div", { class: "empty" }, "Tout est rangé."),
    bar));
  if (!items.length) inboxSel = null;
  pollIfPending(items, rerender);
}

// ---------- personnes ----------

let peopleCat = "";
async function viewPeople() {
  setTab("archive");
  const people = await api("GET", "personnes");
  const catName = Object.fromEntries(PEOPLE_CATS);
  const shown = people.filter((p) => !peopleCat || p.cats.includes(peopleCat));
  app.replaceChildren(h("div", { class: "stack" }, backLink("#/", "Archive"), h("h1", {}, "Personnes"),
    h("div", { class: "seg wrap" }, [["", "Toutes"]].concat(PEOPLE_CATS).map(([k, l]) =>
      h("button", { type: "button", class: k === peopleCat ? "on" : "", onclick: () => { peopleCat = k; viewPeople(); } },
        l + " · " + people.filter((p) => !k || p.cats.includes(k)).length))),
    h("div", { class: "quiet small" }, "Les noms viennent de tes fiches : artistes et commissaires des expos, auteurs des livres, artistes de Musique."),
    shown.length ? h("div", { class: "list" }, shown.map((p) => h("a", { class: "item", href: "#/personne/" + encodeURIComponent(p.name) },
      h("div", { class: "grow" }, h("div", { class: "t" }, p.name), h("div", { class: "quiet small" }, p.cats.map((c) => catName[c]).join(" · "))),
      h("span", { class: "badge" }, p.fiches.length + " fiche" + (p.fiches.length > 1 ? "s" : "")))))
      : h("div", { class: "empty card" }, "Personne pour l'instant.")));
}

async function viewPerson(name) {
  setTab("archive");
  const people = await api("GET", "personnes");
  const p = people.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const roles = { artiste: "Vu·e en exposition", commissaire: "Commissariat", auteur: "Livres", musicien: "Musique" };
  const groups = {};
  (p ? p.fiches : []).forEach((f) => (groups[f.role] = groups[f.role] || []).push(f));
  app.replaceChildren(h("div", { class: "stack" }, backLink("#/personnes", "Personnes"), h("h1", {}, name),
    Object.keys(groups).length ? Object.entries(groups).map(([role, list]) => h("div", {}, h("div", { class: "label" }, roles[role] + " · " + list.length),
      h("div", { class: "list" }, list.map((f) => h("a", { class: "item", href: "#/fiche/" + f.id },
        h("div", { class: "grow t" }, f.title), statusLabel(f.kind, f.status) ? h("span", { class: "badge" }, statusLabel(f.kind, f.status)) : null)))))
      : h("div", { class: "empty card" }, "Aucune fiche ne mentionne ce nom.")));
}

// ---------- réglages ----------

const THEMES = [["beige", "Beige et bleu"], ["blanc", "Blanc et noir"], ["sombre", "Sombre"]];
const ACCENTS = [["bleu", "Bleu"], ["vert", "Vert"], ["terracotta", "Terracotta"], ["violet", "Violet"]];
const FONTS = [["systeme", "Système de l'iPhone"], ["garamond", "EB Garamond"], ["inter", "Inter"], ["mono", "IBM Plex Mono"]];
const SIZES = [["petite", "Petite"], ["normale", "Normale"], ["grande", "Grande"]];

function applyPrefs() {
  const root = document.documentElement;
  root.dataset.theme = getPref("theme");
  root.dataset.accent = getPref("accent");
  root.dataset.font = getPref("font");
  root.dataset.size = getPref("size");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", getComputedStyle(root).getPropertyValue("--bg").trim() || "#F6F5F1");
}

function choice(label, key, options, after) {
  const cur = getPref(key);
  return h("div", { class: "stack", style: "gap:6px" }, h("div", { class: "label" }, label),
    h("div", { class: "seg wrap" }, options.map(([k, l]) => h("button", { type: "button", class: k === cur ? "on" : "",
      onclick: () => { setPref(key, k); applyPrefs(); if (after) after(); viewSettings(); } }, l))));
}

async function viewSettings() {
  setTab("");
  const [etat, fiches] = await Promise.all([api("GET", "etat"), api("GET", "fiches")]);
  let est = null;
  try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { /* ignoré */ }
  const mo = (n) => (n / 1048576).toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " Mo";
  const bar = h("div", { class: "progress", hidden: true }, h("div", {}));
  const last = getPref("lastBackup");
  const restoreInput = h("input", { type: "file", accept: ".zip,application/zip", hidden: true, onchange: async () => {
    const file = restoreInput.files[0]; restoreInput.value = "";
    if (!file) return;
    try { const r = await restoreBackup(file); toast(r.added + " fiche(s) ajoutée(s), " + r.updated + " mise(s) à jour"); await resumePendingOcr(); }
    catch (e) { toast(e.message); }
  } });
  app.replaceChildren(h("div", { class: "stack" },
    h("h1", {}, "Réglages"),
    h("div", { class: "card stack", style: "gap:14px" },
      h("div", { class: "t" }, "Apparence"),
      choice("Thème", "theme", THEMES), choice("Couleur de surlignage", "accent", ACCENTS),
      choice("Police", "font", FONTS), choice("Taille du texte", "size", SIZES),
      h("div", { class: "quiet small" }, "Les polices sont livrées avec l'app : rien n'est chargé depuis internet.")),
    h("div", { class: "card stack", style: "gap:14px" },
      h("div", { class: "t" }, "Qualité des photos"),
      choice("Pour les prochaines photos importées", "quality", [["allegee", "Allégée"], ["originale", "Originale"]]),
      h("div", { class: "quiet small" }, getPref("quality") === "allegee"
        ? "L'app garde une seule version, 3 à 4 fois plus légère, bien lisible pour un cartel ou une page."
        : "L'app garde l'original en plus de la version allégée, pour zoomer sur une œuvre. Ça prend plus de place.")),
    h("div", { class: "card stack", style: "gap:10px" },
      h("div", { class: "t" }, "Sauvegarder toute l'archive"),
      h("div", { class: "quiet small" }, last ? "Dernière sauvegarde : " + fmtDate(last) + "." : "Aucune sauvegarde pour l'instant."),
      h("div", { class: "quiet small" }, "Crée un fichier .zip daté avec toutes tes fiches, les textes lus, les photos et les PDF. Range-le sur ton Mac, un disque dur ou iCloud Drive (« Enregistrer dans Fichiers »)."),
      bar,
      h("button", { class: "btn primary", type: "button", onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true; bar.hidden = false;
        try {
          const zip = await buildBackup((p) => { bar.firstChild.style.width = Math.round(p * 100) + "%"; });
          const name = "archive-vivante-" + todayIso() + ".zip";
          await shareOrDownload(new File([zip], name, { type: "application/zip" }));
          setPref("lastBackup", new Date().toISOString());
          viewSettings();
        } catch (err) { toast(err.message); }
        finally { btn.disabled = false; bar.hidden = true; }
      } }, "Créer la sauvegarde")),
    h("div", { class: "card stack", style: "gap:10px" },
      h("div", { class: "t" }, "Restaurer une sauvegarde"),
      h("div", { class: "quiet small" }, "Ajoute les fiches absentes et met à jour celles qui ont été modifiées plus récemment dans la sauvegarde. Rien n'est supprimé."),
      h("button", { class: "btn", type: "button", onclick: () => restoreInput.click() }, "Choisir un fichier .zip"), restoreInput),
    h("div", { class: "card stack", style: "gap:6px" },
      h("div", { class: "t" }, "Stockage"),
      h("div", { class: "quiet small" }, "Tes fiches et tes fichiers sont enregistrés sur cet appareil uniquement. Rien n'est envoyé sur internet. La veille des expositions télécharge seulement une liste publique, et affiche ses miniatures depuis les sites des lieux."),
      est ? h("div", { class: "quiet small" }, "Espace utilisé : " + mo(est.usage || 0) + (est.quota ? " sur " + mo(est.quota) + " disponibles pour l'app" : "")) : null,
      h("div", { class: "quiet small" }, etat.persisted ? "Stockage permanent accordé par iOS." : "Stockage permanent pas encore accordé : ouvre l'app depuis l'écran d'accueil et fais des sauvegardes régulières."),
      h("div", { class: "quiet small" }, fiches.length + " fiches · version " + APP_VERSION))));
}

// ---------- navigation ----------

const APP_VERSION = "5";

async function route() {
  clearTimeout(pollTimer);
  const hash = location.hash.replace(/^#\/?/, "");
  const [page, arg] = hash.split("/");
  if (page !== "a-ranger") inboxSel = null;
  try {
    if (page === "expos") await viewList("expo");
    else if (page === "livres") await viewList("livre");
    else if (page === "liste" && arg) await viewList(arg);
    else if (page === "bibliotheque") await viewBiblio();
    else if (page === "letterboxd") await viewLetterboxd();
    else if (page === "fiche" && arg) await viewFiche(arg);
    else if (page === "a-ranger") await viewInbox();
    else if (page === "personnes") await viewPeople();
    else if (page === "personne" && arg) await viewPerson(decodeURIComponent(arg));
    else if (page === "reglages") await viewSettings();
    else if (page === "projets") await viewProjets();
    else if (page === "todo") await viewTodo();
    else if (page === "ecritures" || page === "curating") await viewSpace(page);
    else if (page === "dossier" && arg) await viewDossier(arg);
    else if (page === "texte" && arg) await viewTexte(arg);
    else if (page === "call") await viewCall();
    else if (page === "veille") await viewVeille();
    else if (page === "institutions") await viewInstitutions();
    else await viewArchive();
  } catch (e) {
    app.replaceChildren(h("div", { class: "note" }, "Un problème est survenu : " + e.message));
  }
  refreshInboxCount();
}

function watchForUpdates() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((reg) => { reg.update().catch(() => {}); }).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    const bar = document.getElementById("update");
    bar.replaceChildren(h("span", {}, "Nouvelle version de l'app disponible."),
      h("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Recharger"));
    bar.hidden = false;
  });
}

applyPrefs();
window.addEventListener("hashchange", () => { window.scrollTo(0, 0); route(); });
watchForUpdates();
requestPersistence();
resumePendingOcr();
route();
