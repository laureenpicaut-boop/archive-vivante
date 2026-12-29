"use strict";
// Archive vivante : interface. Tout le texte affiché passe par textContent (jamais innerHTML),
// pour que rien de ce qui est saisi ou importé ne devienne du code.

const app = document.getElementById("app");
const viewer = document.getElementById("viewer");

const TYPE_LABELS = {
  vue: "Vues d'exposition", oeuvre: "Œuvres", cartel: "Cartels", "texte-salle": "Textes de salle",
  livret: "Livret", catalogue: "Catalogue de l'exposition", page: "Pages", "fiche-lecture": "Fiches de lecture", couverture: "Couverture",
  affiche: "Affiche", capture: "Captures", photo: "Photos", pochette: "Pochettes", programme: "Programme", captation: "Captations", autre: "Autres",
};

const LIEU_TYPES = [["musee", "Musées"], ["galerie", "Galeries"], ["fondation", "Fondations"], ["centre", "Centres d'art"], ["autre", "Autres lieux"]];
const LIEU_TYPES_OPT = [["", "Deviné d'après le nom"], ["musee", "Musée"], ["galerie", "Galerie"], ["fondation", "Fondation, collection"], ["centre", "Centre d'art, lieu d'exposition"], ["autre", "Autre"]];

// Type de lieu : celui choisi sur la fiche (ou donné par la veille), sinon deviné d'après le nom de l'institution.
function lieuType(f) {
  const fld = f.fields || {};
  if (fld.lieu_type) return fld.lieu_type;
  const n = fold(fld.institution || "");
  if (!n) return "autre";
  if (/\bgalerie|\bgallery|\bgaleria/.test(n)) return "galerie";
  if (/\bmusee|\bmuseum|\bmuseo|\bpetit palais|\blouvre|\borangerie|\bbnf\b|bibliotheque nationale|quai branly|\bmucem|\bpompidou/.test(n)) return "musee";
  if (/\bfondation|\bfoundation|\bcollection|bourse de commerce|\bfondazione/.test(n)) return "fondation";
  if (/\bcentre|\bfrac\b|palais de tokyo|jeu de paume|\bgaite|\bmaison|\bcite\b|\bferme|\bespace|\binstitut|kunsthalle|beaux-arts|grand palais|lafayette|\bmep\b|\bcneai|\bcac\b|\bcredac|\bbétonsalon|\bbetonsalon|\bkadist|\bplateau/.test(n)) return "centre";
  return "autre";
}

const FIELDS = {
  expoAvoir: [["institution", "Institution"], ["ville", "Ville", "place"], ["pays", "Pays", "place"], ["debut", "Début", "date"], ["fin", "Fin", "date"],
    ["artistes", "Artistes", "people", "artiste"], ["commissaires", "Commissaires", "people", "commissaire"], ["lieu_type", "Type de lieu", "select", LIEU_TYPES_OPT]],
  expoVue: [["institution", "Institution"], ["ville", "Ville", "place"], ["pays", "Pays", "place"], ["visite", "Date de visite", "date"],
    ["artistes", "Artistes", "people", "artiste"], ["commissaires", "Commissaires", "people", "commissaire"], ["lieu_type", "Type de lieu", "select", LIEU_TYPES_OPT]],
  livre: [["auteur", "Auteur"], ["annee", "Année"], ["editeur", "Éditeur"],
    ["genre", "Type", "select", ["", "Roman", "Littérature", "Essai sur l'art", "Essai théorique", "Catalogue", "Magazine", "Autre"]],
    ["resume", "Résumé (quatrième de couverture)", "textarea"]],
  podcast: [["emission", "Émission"], ["episode", "Épisode"], ["invites", "Invités"], ["date", "Date d'écoute", "date"], ["lien", "Lien"]],
  film: [["realisateur", "Réalisation"], ["annee", "Année"], ["date_vu", "Date de visionnage", "date"],
    ["note", "Ma note", "select", ["", "★", "★★", "★★★", "★★★★", "★★★★★"]], ["acteurs", "Acteurs et actrices", "people", "acteur"]],
  serie: [["createur", "Création"], ["saisons", "Saisons vues"], ["date_vu", "Date de visionnage", "date"],
    ["note", "Ma note", "select", ["", "★", "★★", "★★★", "★★★★", "★★★★★"]], ["acteurs", "Acteurs et actrices", "people", "acteur"]],
  spectacle: [["discipline", "Discipline", "select", ["", "Théâtre", "Danse", "Performance", "Musique live", "Opéra", "Cirque", "Autre"]],
    ["lieu", "Lieu"], ["ville", "Ville", "place"], ["pays", "Pays", "place"], ["date", "Date", "date"],
    ["artistes", "Artistes, compagnie", "people", "artiste"], ["mise_en_scene", "Mise en scène, chorégraphie"]],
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
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === "AbortError") return false; }
  }
  const a = h("a", { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
  return true;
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
  // Jours entiers jusqu'au dernier jour : 0 le jour même de la fin.
  const end = new Date(fin.slice(0, 10) + "T12:00:00");
  if (isNaN(end)) return null;
  const today = new Date(); today.setHours(12, 0, 0, 0);
  return Math.round((end - today) / 86400000);
}

function endBadge(fin) {
  const d = daysLeft(fin);
  if (d === null) return null;
  if (d < 0) return h("span", { class: "badge" }, "Terminée");
  return h("span", { class: "badge " + (d <= 7 ? "hot" : d <= 21 ? "soon" : "") }, d === 0 ? "Dernier jour" : "J-" + d);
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

// Enregistrements en attente (600 ms après la dernière frappe). flushSaves() les lance tout de suite,
// avant de réafficher une page, pour que le texte tapé ne soit jamais remplacé par l'ancien.
let saveTimers = {};
function debounce(key, fn, ms) {
  if (saveTimers[key]) clearTimeout(saveTimers[key].t);
  const job = { fn, t: setTimeout(() => { delete saveTimers[key]; job.p = Promise.resolve().then(fn); }, ms || 600) };
  saveTimers[key] = job;
}
function flushSaves() {
  const jobs = Object.values(saveTimers); saveTimers = {};
  return Promise.all(jobs.map((j) => { clearTimeout(j.t); return Promise.resolve().then(j.fn).catch((e) => toast(e.message)); }));
}
window.addEventListener("pagehide", () => { flushSaves(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSaves(); });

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

// Pendant la lecture du texte des photos, on regarde toutes les 2,5 s si une lecture est finie.
// La page n'est réaffichée que s'il y a du nouveau, et jamais pendant que tu écris ou choisis quelque chose.
const infoOpen = {};
let pollTimer;
function userBusy() {
  const a = document.activeElement;
  if (a && app.contains(a) && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
  if (Object.keys(saveTimers).length) return true;
  // Dans À ranger, une fiche ou un type choisi dans un menu mais pas encore rangé.
  return location.hash === "#/a-ranger" && !!app.querySelector("select[data-touched]");
}
app.addEventListener("change", (e) => { if (e.target.matches("select, input")) e.target.dataset.touched = "1"; });
function pollIfPending(items, rerender, refetch) {
  clearTimeout(pollTimer);
  const pending = new Set(items.filter((m) => m.ocr_status === "en-attente").map((m) => m.id));
  if (!pending.size) return;
  const here = location.hash;
  const tick = async () => {
    if (location.hash !== here) return;
    let changed = true;
    if (refetch) {
      try { const now = await refetch(); changed = now.length !== items.length || now.some((m) => pending.has(m.id) && m.ocr_status !== "en-attente"); }
      catch (e) { return; }
    }
    if (!changed || userBusy() || !viewer.hidden) { pollTimer = setTimeout(tick, 2500); return; }
    rerender();
  };
  pollTimer = setTimeout(tick, 2500);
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
function parentOf(kind) { return BIBLIO_KINDS.includes(kind) ? ["#/bibliotheque", "Bibliothèque"] : ["#/", "Archive"]; }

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
      rub("#/bibliotheque", "Bibliothèque", biblio.length + (biblio.length > 1 ? " fiches" : " fiche"), biblio),
      rub("#/liste/spectacle", "Arts vivants", (() => { const l = fiches.filter((f) => f.kind === "spectacle"); const v = l.filter((f) => f.status === "vu").length;
        return "Spectacles, performances · " + v + (v > 1 ? " vus" : " vu"); })(), fiches.filter((f) => f.kind === "spectacle"))),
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
    h("div", { class: "card stack", style: "gap:10px" },
      h("div", { class: "row between" }, h("div", { class: "t" }, "Fil"), h("a", { href: "#/fil" }, "Tout le fil ›")),
      feedView(fiches.filter((f) => BIBLIO_KINDS.includes(f.kind)), true, 12)),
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
      const status = KINDS[kind].statuses.some(([k]) => k === listFilter[kind]) ? listFilter[kind] : ((KINDS[kind].statuses[0] || [""])[0]);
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
  if (kind === "spectacle") return [fld.discipline || "Discipline à préciser"];
  return [""];
}

function itemFor(kind, f) {
  const fld = f.fields;
  let sub = [], right = null;
  if (kind === "expo") {
    if (f.status === "vue") {
      sub = [fld.institution, fld.ville, fld.note_expo ? String(fld.note_expo).replace(".", ",") + " / 5 ♥" : ""];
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
  else if (kind === "spectacle") { sub = [fld.lieu, fld.ville, splitNames(fld.artistes).slice(0, 2).join(", ")]; right = fld.date ? h("span", { class: "year" }, fld.date.slice(0, 4)) : null; }
  if (kind === "expo" && fld.type) sub.unshift(fld.type === "collective" ? "Collective" : "Personnelle");
  return h("a", { class: "item", href: "#/fiche/" + f.id },
    !f.cover && (fld.visuel || fld.couverture_url) ? remoteThumb(fld.visuel || fld.couverture_url, "") : thumb(f.cover),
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
  if (kind === "spectacle") return (a, b) => (b.fields.date || "").localeCompare(a.fields.date || "");
  return (a, b) => (b.updated || "").localeCompare(a.updated || "");
}

async function viewList(kind) {
  setTab("archive");
  const def = KINDS[kind];
  if (!def) { location.hash = "#/"; return; }
  const fiches = (await api("GET", "fiches")).filter((f) => f.kind === kind);
  const biblio = BIBLIO_KINDS.includes(kind);
  const filter = listFilter[kind] || (biblio ? "fil" : (def.statuses[0] || [""])[0]);
  const results = h("div", { class: "list" });
  const fill = () => {
    if (filter === "fil") {
      const q = fold((listQuery[kind] || "").trim());
      results.replaceChildren(feedView(fiches.filter((f) => !q || f.search.includes(q)), false));
      return;
    }
    if (kind === "expo" && filter === "a-voir") { results.replaceChildren(expoFeed(fiches, fold((listQuery[kind] || "").trim()), () => viewList(kind))); return; }
    const q = fold((listQuery[kind] || "").trim());
    const shown = fiches.filter((f) => (!def.statuses.length || filter === "tous" || f.status === filter) && (!q || f.search.includes(q)));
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
  const tabs = (biblio ? [["fil", "Fil"]] : []).concat(def.statuses.length ? def.statuses.map(([k, , label]) => [k, label + " · " + fiches.filter((f) => f.status === k).length])
    : biblio ? [["tous", def.many + " · " + fiches.length]] : []);
  const seg = tabs.length ? h("div", { class: "seg" + (tabs.length > 3 ? " wrap" : "") }, tabs.map(([k, label]) =>
    h("button", { type: "button", class: k === filter ? "on" : "", onclick: () => { listFilter[kind] = k; viewList(kind); } }, label))) : null;
  fill();
  app.replaceChildren(h("div", { class: "stack" },
    backLink(...parentOf(kind)),
    h("div", { class: "row between" }, h("h1", {}, def.many), newFicheButton(kind)),
    BIBLIO_KINDS.includes(kind) ? await biblioSeg(kind, "fiches") : null,
    kind === "expo" ? await veilleCard() : null,
    seg, kind === "expo" && filter === "a-voir" ? expoFilters(fiches, () => viewList(kind)) : null,
    kind === "expo" && filter === "a-voir" ? expoFeedSettings(() => viewList(kind)) : null, search, results));
}

// ---------- fil chronologique de la Bibliothèque ----------

// La date d'une fiche dans le fil : celle que tu as choisie, sinon la date de lecture ou de visionnage, sinon le jour où tu l'as entrée.
function feedDate(f) {
  const fld = f.fields || {};
  return (fld.fil || fld.date_vu || fld.date || (f.created || f.updated || "")).slice(0, 10);
}
function feedAuthor(f) {
  const fld = f.fields || {};
  return { livre: fld.auteur, film: fld.realisateur, doc: fld.realisateur, serie: fld.createur, podcast: fld.emission || fld.invites,
    musique: splitNames(fld.genres).join(", ") }[f.kind] || "";
}
const KIND_TAG = { livre: "Livre", podcast: "Podcast", film: "Film", serie: "Série", doc: "Doc", musique: "Musique" };

function feedView(list, showKind, limit) {
  const sorted = list.filter((f) => feedDate(f)).sort((a, b) => feedDate(b).localeCompare(feedDate(a)) || (b.created || "").localeCompare(a.created || ""));
  const shown = limit ? sorted.slice(0, limit) : sorted;
  if (!shown.length) return h("div", { class: "empty card" }, "Rien pour l'instant. Tout ce que tu ajoutes arrive ici, daté.");
  const months = [];
  for (const f of shown) {
    const m = feedDate(f).slice(0, 7);
    if (!months.length || months[months.length - 1][0] !== m) months.push([m, []]);
    months[months.length - 1][1].push(f);
  }
  const monthName = (m) => { const t = new Date(m + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  return h("div", { class: "feed" }, months.map(([m, items]) => h("div", { class: "feed-month" },
    h("div", { class: "label" }, monthName(m) + " · " + items.length),
    items.map((f) => {
      const by = feedAuthor(f);
      const st = statusLabel(f.kind, f.status);
      return h("a", { class: "feed-row", href: "#/fiche/" + f.id },
        h("span", { class: "feed-day" }, String(parseInt(feedDate(f).slice(8, 10), 10))),
        h("span", { class: "feed-line" }, h("span", { class: "feed-title" }, f.title), by ? h("span", { class: "feed-by" }, by) : null),
        showKind ? h("span", { class: "feed-kind" }, KIND_TAG[f.kind] || "") : st ? h("span", { class: "feed-kind" }, st) : null);
    }))));
}

let filKind = "";
async function viewFil() {
  setTab("archive");
  const fiches = (await api("GET", "fiches")).filter((f) => BIBLIO_KINDS.includes(f.kind));
  const list = fiches.filter((f) => !filKind || f.kind === filKind);
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/bibliotheque", "Bibliothèque"),
    h("h1", {}, "Fil"),
    h("div", { class: "seg wrap" }, [["", "Tout"]].concat(BIBLIO_KINDS.map((k) => [k, KINDS[k].many])).map(([k, l]) =>
      h("button", { type: "button", class: k === filKind ? "on" : "", onclick: () => { filKind = k; viewFil(); } }, l + " · " + fiches.filter((f) => !k || f.kind === k).length))),
    feedView(list, !filKind)));
}

// ---------- fil des expos à voir ----------

const EXPO_TRI = [["fin", "Fin la plus proche"], ["debut", "Ouverture"], ["ajout", "Ajout récent"]];
const EXPO_GROUPE = [["aucun", "Aucun"], ["mois", "Mois"], ["ville", "Ville"], ["pays", "Pays"]];
const EXPO_TAILLE = [["grandes", "Grandes images"], ["liste", "Liste"]];
const expoPref = (k, d) => { try { return localStorage.getItem("av-expo-" + k) || d; } catch (e) { return d; } };
const setExpoPref = (k, v) => { try { localStorage.setItem("av-expo-" + k, v); } catch (e) { /* ignoré */ } };

function expoFeedSettings(after) {
  const opt = (label, key, options, d) => h("div", { class: "stack", style: "gap:6px" }, h("div", { class: "label" }, label),
    h("div", { class: "seg wrap" }, options.map(([k, l]) => h("button", { type: "button", class: k === expoPref(key, d) ? "on" : "",
      onclick: () => { setExpoPref(key, k); expoSettingsOpen = true; after(); } }, l))));
  const box = h("details", { class: "card" }, h("summary", {}, "Réglages d'affichage"),
    h("div", { class: "stack", style: "gap:12px;margin-top:12px" },
      opt("Trier par", "tri", EXPO_TRI, "fin"), opt("Regrouper par", "groupe", EXPO_GROUPE, "aucun"),
      opt("Affichage", "taille", EXPO_TAILLE, "grandes"),
      opt("Expos terminées", "finies", [["fin", "À la fin"], ["masquer", "Masquer"]], "fin")));
  if (expoSettingsOpen) box.open = true;
  expoSettingsOpen = false;
  return box;
}
let expoSettingsOpen = false;

// Filtres de la vue « À voir » : ville (Paris par défaut), coups de cœur, finissent bientôt, type de lieu. Gardés sur l'appareil.
const BIENTOT_JOURS = 15;
const finitBientot = (f) => { const d = daysLeft(f.fields.fin); return d !== null && d >= 0 && d <= BIENTOT_JOURS; };
function expoFilters(fiches, after) {
  const avoir = fiches.filter((f) => f.status === "a-voir");
  const ville = expoPref("ville", "paris"), coeur = expoPref("coeur", "0"), bientot = expoPref("bientot", "0"), lieu = expoPref("lieu", "");
  const villes = {};
  for (const f of avoir) { const v = canonPlace(f.fields.ville); if (v) villes[fold(v)] = villes[fold(v)] || v; }
  if (!villes.paris) villes.paris = "Paris";
  const set = (k, v) => { setExpoPref(k, v); after(); };
  const chip = (on, label, onclick, extra) => h("button", { type: "button", class: "chip filter" + (on ? " on" : "") + (extra ? " " + extra : ""), "aria-pressed": on ? "true" : "false", onclick }, label);
  const villeKeys = ["paris"].concat(Object.keys(villes).filter((k) => k !== "paris").sort((a, b) => villes[a].localeCompare(villes[b], "fr")));
  // Une seule rangée : Ville et Type de lieu ouvrent la liste de choix de l'iPhone ; les deux autres se touchent.
  const pick = (k, value, options, active, label) => h("label", { class: "chip filter pick" + (active ? " on" : "") },
    h("span", { class: "pick-text" }, k === "lieu" && !value ? "Lieux" : k === "ville" && value === "toutes" ? "Villes" : (options.find(([v]) => v === value) || options[0])[1]), h("span", { class: "caret", "aria-hidden": "true" }, "▾"),
    h("select", { "aria-label": label, onchange: (e) => set(k, e.target.value) }, options.map(([v, l]) => h("option", { value: v, selected: v === value }, l))));
  return h("div", { class: "filters" },
    h("div", { class: "chips" },
      pick("ville", ville, villeKeys.map((k) => [k, villes[k]]).concat([["toutes", "Toutes les villes"]]), ville !== "toutes", "Ville"),
      pick("lieu", lieu, [["", "Tous les lieux"]].concat(LIEU_TYPES), !!lieu, "Type de lieu"),
      chip(coeur === "1", (coeur === "1" ? "♥" : "♡") + " Coups de cœur", () => set("coeur", coeur === "1" ? "0" : "1"), "heart"),
      chip(bientot === "1", "Derniers jours", () => set("bientot", bientot === "1" ? "0" : "1"))));
}

function expoFeed(fiches, q, after) {
  const today = todayIso();
  const tri = expoPref("tri", "fin"), groupe = expoPref("groupe", "aucun"), taille = expoPref("taille", "grandes"), finies = expoPref("finies", "fin");
  const ville = expoPref("ville", "paris"), coeur = expoPref("coeur", "0"), bientot = expoPref("bientot", "0"), lieu = expoPref("lieu", "");
  const avoir = fiches.filter((f) => f.status === "a-voir" && (!q || f.search.includes(q)));
  // Une expo sans ville reste visible quelle que soit la ville choisie, marquée « ville à préciser ».
  let list = avoir.filter((f) => (ville === "toutes" || !canonPlace(f.fields.ville) || fold(canonPlace(f.fields.ville)) === ville)
    && (coeur !== "1" || f.fields.coeur === "1") && (bientot !== "1" || finitBientot(f)) && (!lieu || lieuType(f) === lieu));
  const over = (f) => f.fields.fin && f.fields.fin < today;
  if (finies === "masquer") list = list.filter((f) => !over(f));
  const key = { fin: (f) => f.fields.fin || "9999", debut: (f) => f.fields.debut || f.fields.fin || "9999", ajout: (f) => f.created || "" }[tri];
  list.sort((a, b) => (over(a) - over(b)) || (tri === "ajout" ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b))));
  if (!list.length) {
    if (!avoir.length) return h("div", { class: "empty card" }, q ? "Aucun résultat." : "Aucune expo à voir. Ajoute-en une, ou pioche dans la veille.");
    return h("div", { class: "empty card stack", style: "gap:10px;align-items:center" }, "Aucune expo avec ces filtres (" + avoir.length + " en tout).",
      h("button", { class: "btn", type: "button", onclick: () => { setExpoPref("ville", "toutes"); setExpoPref("coeur", "0"); setExpoPref("bientot", "0"); setExpoPref("lieu", ""); after(); } }, "Tout afficher"));
  }
  const heart = (f) => h("button", { type: "button", class: "heart-btn" + (f.fields.coeur === "1" ? " on" : ""), "aria-pressed": f.fields.coeur === "1" ? "true" : "false",
    "aria-label": f.fields.coeur === "1" ? "Retirer des coups de cœur" : "Ajouter aux coups de cœur",
    onclick: async (e) => { e.preventDefault(); e.stopPropagation(); await api("PUT", "fiches/" + f.id, { fields: { coeur: f.fields.coeur === "1" ? "" : "1" } }); after(); } },
    f.fields.coeur === "1" ? "♥" : "♡");
  const card = (f) => {
    const fld = f.fields;
    const img = f.cover ? thumb(f.cover) : remoteThumb(fld.visuel || "", fld.institution || f.title);
    const when = fld.debut && fld.debut === fld.fin ? "le " + fmtDate(fld.debut) + (fld.heure ? " à " + fld.heure.replace(":", "h") : "")
      : fld.debut && fld.debut > today ? "à partir du " + fmtDate(fld.debut) + (fld.fin ? " · jusqu'au " + fmtDate(fld.fin) : "")
      : fld.fin ? "jusqu'au " + fmtDate(fld.fin) : "";
    const who = splitNames(fld.artistes).slice(0, 3).join(", ");
    if (taille === "liste") { const it = itemFor("expo", f); it.prepend(heart(f)); it.classList.add("with-heart"); return it; }
    return h("a", { class: "expo-card" + (over(f) ? " over" : ""), href: "#/fiche/" + f.id },
      h("div", { class: "expo-img" }, img, h("div", { class: "expo-badge" }, endBadge(fld.fin)), heart(f)),
      h("div", { class: "expo-text" },
        h("div", { class: "t" }, f.title),
        who ? h("div", { class: "feed-by" }, who) : null,
        h("div", { class: "quiet small" }, [fld.institution, canonPlace(fld.ville) || "ville à préciser"].filter(Boolean).join(" · ")),
        when ? h("div", { class: "small" }, when) : null));
  };
  const groupOf = (f) => over(f) ? "Terminées" : { aucun: "", mois: (() => { const d = f.fields.fin || f.fields.debut; if (!d) return "Dates à préciser";
    const t = new Date(d.slice(0, 7) + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return "Jusqu'en " + t; })(),
    ville: canonPlace(f.fields.ville) || "Ville à préciser", pays: canonPlace(f.fields.pays) || "Pays à préciser" }[groupe];
  const groups = [];
  for (const f of list) { const g = groupOf(f); let grp = groups.find((x) => x[0] === g); if (!grp) groups.push(grp = [g, []]); grp[1].push(f); }
  if (groupe === "ville" || groupe === "pays") groups.sort((a, b) => (a[0] === "Terminées") - (b[0] === "Terminées") || a[0].localeCompare(b[0], "fr"));
  return h("div", { class: "stack", style: "gap:18px" }, groups.map(([g, items]) => h("div", { class: "stack", style: "gap:10px" },
    g ? h("div", { class: "label" }, g + " · " + items.length) : null,
    h("div", { class: taille === "liste" ? "list" : "expo-feed" }, items.map(card)))));
}

// Onglets en haut de chaque rubrique de la Bibliothèque : les fiches, les citations (et Letterboxd pour les films).
async function biblioSeg(kind, on) {
  const n = (await getAll("citations")).filter((c) => c.section === kind).length;
  const tabs = [["fiches", kind === "film" ? "Mes films" : "Fiches", listHref(kind)]];
  if (kind === "film") tabs.push(["letterboxd", "Letterboxd", "#/letterboxd"]);
  tabs.push(["citations", "Citations · " + n, "#/citations/" + kind]);
  return h("div", { class: "seg" }, tabs.map(([k, l, href]) => h("button", { type: "button", class: k === on ? "on" : "",
    onclick: () => { if (k !== on) location.hash = href; } }, l)));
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
    await biblioSeg("film", "letterboxd"),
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
  const save = (v) => debounce("f-" + f.id + "-" + key, () => api("PUT", "fiches/" + f.id, { fields: { [key]: v } }).then(() => toast("Enregistré")));
  let input;
  if (type === "people") return peopleEditor(f, key, label, options);
  if (type === "select") input = h("select", { onchange: (e) => save(e.target.value) }, options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return h("option", { value: v, selected: v === val }, l || "—");
  }));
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
  const artists = f.kind === "expo" && (f.fields.type === "collective" || f.media.some((x) => x.artist)) ? splitNames(f.fields.artistes) : [];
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
    cartelCaption(f, m),
    h("div", { class: "status" }, ocrStatus(m)));
}

// ---------- cartels et œuvres ----------
// Le texte d'un cartel (lu sur le téléphone) sert de légende à la photo de l'œuvre à laquelle il est lié.

const cartelLines = (c, n) => (c && c.ocr ? c.ocr.split("\n").map((l) => l.trim()).filter((l) => l.length > 1).slice(0, n || 2) : []);
function cartelOf(f, m) { return m.cartel ? f.media.find((x) => x.id === m.cartel && x.type === "cartel") : null; }
function cartelCaption(f, m) {
  const c = cartelOf(f, m);
  return c ? h("div", { class: "caption" }, cartelLines(c, 2).join(" · ") || "Cartel lié") : null;
}
// Un cartel : un peu de texte (25 à 500 signes, 12 lignes au plus). Au-delà, c'est plutôt un texte de salle.
const looksLikeCartel = (m) => {
  if (m.kind === "pdf" || m.type !== "autre") return false;
  const t = (m.ocr || "").replace(/[ \t]+/g, " ").trim();
  return t.length >= 25 && t.length <= 500 && t.split("\n").filter((l) => l.trim()).length <= 12;
};

// Propose pour chaque œuvre le cartel le plus probable : celui photographié juste avant ou juste après,
// pas déjà pris, avec un bonus quand le cartel nomme un artiste de l'expo.
function proposeCartels(f) {
  const order = f.media.map((m) => m.id);
  const pos = (m) => order.indexOf(m.id);
  const cartels = f.media.filter((m) => m.type === "cartel");
  const used = new Set(f.media.filter((m) => m.type === "oeuvre" && cartelOf(f, m)).map((m) => m.cartel));
  const out = {};
  const artists = splitNames(f.fields.artistes).map(fold);
  for (const o of f.media.filter((m) => m.type === "oeuvre" && !cartelOf(f, m))) {
    const ranked = cartels.filter((c) => !used.has(c.id)).map((c) => {
      const d = pos(c) - pos(o);
      let score = Math.abs(d) + (d > 0 ? 0.25 : 0);
      if (o.artist && fold(c.ocr || "").includes(fold(o.artist))) score -= 2;
      return [score, c];
    }).sort((a, b) => a[0] - b[0]);
    if (ranked.length && ranked[0][0] <= 3) { out[o.id] = ranked[0][1]; used.add(ranked[0][1].id); }
  }
  return out;
}
function cartelArtist(f, c) {
  const t = fold(c.ocr || "");
  return splitNames(f.fields.artistes).find((a) => t.includes(fold(a))) || "";
}
async function linkCartel(f, o, c) {
  const data = { cartel: c ? c.id : "" };
  if (c && !o.artist) { const a = cartelArtist(f, c); if (a) data.artist = a; }
  await api("PUT", "media/" + f.id + "/" + o.id, data);
}

async function openCartels(ficheId, rerender) {
  const f = await api("GET", "fiches/" + ficheId);
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); rerender(); };
  const again = () => openCartels(ficheId, rerender);
  const guess = f.media.filter(looksLikeCartel);
  const oeuvres = f.media.filter((m) => m.type === "oeuvre");
  const cartels = f.media.filter((m) => m.type === "cartel");
  const props = proposeCartels(f);
  const mini = (m, cls) => h("span", { class: "thumb " + (cls || ""), "data-media": m.id });
  const row = (o) => {
    const linked = cartelOf(f, o);
    const prop = !linked && props[o.id];
    const c = linked || prop;
    const picker = h("div", { class: "cartel-strip", hidden: true });
    const showPicker = () => {
      const order = f.media.map((m) => m.id);
      const sorted = cartels.slice().sort((a, b) => Math.abs(order.indexOf(a.id) - order.indexOf(o.id)) - Math.abs(order.indexOf(b.id) - order.indexOf(o.id)));
      picker.replaceChildren(...sorted.map((x) => h("button", { type: "button", class: "cartel-choice" + (linked && linked.id === x.id ? " on" : ""),
        onclick: async () => { await linkCartel(f, o, x); again(); } }, mini(x), h("span", { class: "small" }, cartelLines(x, 2).join(" · ") || "Cartel sans texte"))),
        h("button", { type: "button", class: "cartel-choice none", onclick: async () => { await linkCartel(f, o, null); again(); } }, "Aucun cartel"));
      picker.hidden = !picker.hidden;
    };
    return h("div", { class: "card cartel-row stack", style: "gap:8px" },
      h("div", { class: "row", style: "flex-wrap:nowrap;align-items:flex-start;gap:10px" },
        mini(o, "big"),
        h("div", { class: "stack", style: "gap:6px;flex:1;min-width:0" },
          c ? h("div", { class: "row", style: "flex-wrap:nowrap;gap:8px;align-items:flex-start" }, mini(c),
            h("div", { class: "small" + (linked ? "" : " quiet") }, h("div", { class: "label" }, linked ? "Cartel lié" : "Proposé"), cartelLines(c, 3).join(" · ") || "Cartel sans texte"))
            : h("div", { class: "quiet small" }, "Pas de cartel trouvé à côté de cette photo."),
          h("div", { class: "row", style: "gap:6px" },
            prop ? h("button", { class: "btn primary", type: "button", onclick: async () => { await linkCartel(f, o, prop); again(); } }, "Lier") : null,
            cartels.length ? h("button", { class: "btn", type: "button", onclick: showPicker }, linked || prop ? "Autre cartel" : "Choisir un cartel") : null,
            linked ? h("button", { class: "btn ghost", type: "button", onclick: async () => { await linkCartel(f, o, null); again(); } }, "Délier") : null))),
      picker);
  };
  const nProps = Object.keys(props).length;
  viewer.replaceChildren(h("div", { class: "side cover-side" },
    h("div", { class: "row between" }, h("strong", {}, "Cartels et œuvres"), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
    h("div", { class: "quiet small" }, "L'app lit le texte des cartels sur ton téléphone. Elle propose pour chaque œuvre le cartel photographié juste avant ou juste après. Le texte du cartel devient la légende de la photo."),
    guess.length ? (() => {
      const keep = new Set(guess.map((m) => m.id));
      return h("div", { class: "note stack", style: "gap:8px" },
        h("span", {}, guess.length + (guess.length > 1 ? " photos ressemblent à des cartels (un peu de texte). Décoche celles qui n'en sont pas." : " photo ressemble à un cartel (un peu de texte).")),
        h("div", { class: "cartel-strip" }, guess.map((m) => h("label", { class: "cartel-choice on" },
          h("span", { class: "thumb", "data-media": m.id }),
          h("span", { class: "row", style: "gap:6px;flex-wrap:nowrap;align-items:flex-start" },
            h("input", { type: "checkbox", checked: true, onchange: (e) => { if (e.target.checked) keep.add(m.id); else keep.delete(m.id); e.target.closest(".cartel-choice").classList.toggle("on", e.target.checked); } }),
            h("span", { class: "small" }, cartelLines(m, 2).join(" · ")))))),
        h("div", {}, h("button", { class: "btn primary", type: "button", onclick: async () => { for (const id of keep) await api("PUT", "media/" + f.id + "/" + id, { type: "cartel" }); again(); } }, "Classer en cartels")));
    })() : null,
    !oeuvres.length ? h("div", { class: "empty" }, "Classe d'abord tes photos d'œuvres dans « Œuvres » (sous la vignette, ou avec « Sélectionner »).") : null,
    nProps > 1 ? h("div", {}, h("button", { class: "btn primary", type: "button", onclick: async () => { for (const o of oeuvres) if (props[o.id]) await linkCartel(f, o, props[o.id]); again(); } }, "Accepter les " + nProps + " propositions")) : null,
    oeuvres.length && !cartels.length && !guess.length ? h("div", { class: "quiet small" }, "Aucun cartel dans cette fiche pour l'instant.") : null,
    oeuvres.map(row)));
  viewer.hidden = false;
}

// ---------- note en cœurs (0 à 5, demi-cœurs) ----------
// Distincte du « coup de cœur » rouge d'À voir : couleur de l'app, et toujours affichée « 3,5 / 5 ».

function heartsDisplay(v, cls) {
  const n = parseFloat(v) || 0;
  return h("span", { class: "hearts " + (cls || ""), "aria-label": "Note : " + String(n).replace(".", ",") + " sur 5" },
    [1, 2, 3, 4, 5].map((i) => h("span", { class: "h" + (n >= i ? " full" : n >= i - 0.5 ? " half" : "") }, "♥")));
}
function heartsInput(f, after) {
  const cur = parseFloat(f.fields.note_expo) || 0;
  const set = async (v) => { await api("PUT", "fiches/" + f.id, { fields: { note_expo: v ? String(v) : "" } }); toast(v ? "Note : " + String(v).replace(".", ",") + " / 5" : "Note retirée"); after(); };
  return h("div", { class: "rating" },
    h("div", { class: "hearts big" }, [1, 2, 3, 4, 5].map((i) => h("span", { class: "h" + (cur >= i ? " full" : cur >= i - 0.5 ? " half" : "") }, "♥",
      h("button", { type: "button", class: "half-l", "aria-label": String(i - 0.5).replace(".", ",") + " cœurs", onclick: () => set(i - 0.5 === cur ? 0 : i - 0.5) }),
      h("button", { type: "button", class: "half-r", "aria-label": i + (i > 1 ? " cœurs" : " cœur"), onclick: () => set(i === cur ? 0 : i) })))),
    h("span", { class: "rating-val" }, cur ? String(cur).replace(".", ",") + " / 5" : "Pas encore notée"));
}

// ---------- présentation de l'expo ----------

// En-tête d'une exposition : l'image en grand, avec le titre, le lieu, les dates, À voir / Vue et le cœur posés dessus.
// Un voile sombre en bas de l'image garde le texte lisible, même sur une photo très claire. Sans image : un fond uni.
function fitTitle(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
function expoHero(f, parts) {
  const fld = f.fields;
  const lieu = [fld.institution, canonPlace(fld.ville) || canonPlace(fld.pays)].filter(Boolean).join(" · ");
  const dates = fld.debut && fld.fin && fld.debut !== fld.fin ? fmtDate(fld.debut) + " – " + fmtDate(fld.fin) : fld.fin ? "jusqu'au " + fmtDate(fld.fin) : fld.debut ? fmtDate(fld.debut) : "";
  const remote = !parts.coverMedia ? safeUrl(fld.couverture_url || fld.visuel || "") : "";
  const hero = h("div", { class: "expo-hero" + (parts.coverMedia || remote ? "" : " noimg") });
  const img = h("div", { class: "hero-img", "aria-hidden": "true" });
  if (parts.coverMedia) img.dataset.media = parts.coverMedia.id;
  else if (remote && remote.startsWith("https://")) {
    const probe = new Image(); probe.referrerPolicy = "no-referrer";
    probe.onload = () => { img.style.backgroundImage = "url(\"" + remote.replace(/"/g, "%22") + "\")"; };
    probe.onerror = () => hero.classList.add("noimg");
    probe.src = remote;
  }
  parts.title.classList.add("hero-title");
  hero.append(img, h("div", { class: "hero-veil" }),
    h("div", { class: "hero-top row between" },
      parts.coverMedia ? h("button", { class: "hero-btn", type: "button", "aria-label": "Voir l'image en grand", onclick: parts.openCover }, "⤢") : h("span"),
      parts.heart),
    h("div", { class: "hero-body stack" },
      parts.title,
      lieu ? h("div", { class: "hero-lieu" }, lieu) : null,
      h("div", { class: "hero-meta row" }, dates ? h("span", {}, dates) : null, parts.extras),
      h("div", { class: "hero-actions row" }, parts.status)));
  return hero;
}

function expoPresentation(f, save, inHero) {
  const fld = f.fields;
  const lieu = [fld.institution, canonPlace(fld.ville), canonPlace(fld.pays)].filter(Boolean).join(" · ");
  const dates = fld.debut && fld.fin && fld.debut !== fld.fin ? "du " + fmtDate(fld.debut) + " au " + fmtDate(fld.fin) : fld.fin ? "jusqu'au " + fmtDate(fld.fin) : fld.debut ? "le " + fmtDate(fld.debut) : "";
  const text = h("div", { class: "resume serif clamp" }, fld.resume || "");
  const more = h("button", { class: "btn ghost", type: "button", hidden: (fld.resume || "").length < 360, onclick: () => { text.classList.toggle("clamp"); more.textContent = text.classList.contains("clamp") ? "Lire la suite" : "Réduire"; } }, "Lire la suite");
  const box = h("div", { class: "card stack presentation", style: "gap:8px" });
  const edit = () => {
    const ta = h("textarea", { rows: 6, "aria-label": "Résumé de l'exposition", placeholder: "Colle ici le texte de présentation du site du lieu" }, fld.resume || "");
    const src = h("input", { type: "url", value: fld.source || "", placeholder: "Adresse de la page (facultatif)", "aria-label": "Adresse de la source", autocapitalize: "off" });
    box.replaceChildren(h("div", { class: "label" }, "Présentation"), ta, src,
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: async () => {
        const u = safeUrl(src.value);
        await save({ fields: { resume: ta.value.trim(), source: u && u.startsWith("https://") ? u : "" } }); viewFiche(f.id);
      } }, "Enregistrer"), h("button", { class: "btn", type: "button", onclick: () => viewFiche(f.id) }, "Annuler")));
  };
  box.append(...[
    h("div", { class: "row between" }, h("div", { class: "label" }, "Présentation"), h("button", { class: "btn ghost", type: "button", onclick: edit }, fld.resume ? "Modifier" : "Ajouter un résumé")),
    lieu && !inHero ? h("div", { class: "t" }, lieu) : null,
    dates && !inHero ? h("div", { class: "quiet small" }, dates) : null,
    fld.resume ? text : h("div", { class: "quiet small" }, "La veille remplit le résumé depuis le site du lieu quand elle le trouve. Tu peux aussi l'ajouter toi-même."),
    fld.resume ? more : null,
    /^https:\/\//.test(fld.source || "") ? h("a", { class: "small", href: fld.source, target: "_blank", rel: "noopener noreferrer" }, "Source : " + siteHost(fld.source) + " ↗") : null].filter(Boolean));
  return box;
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
      fiche && m.type === "oeuvre" && cartelOf(fiche, m) ? h("div", { class: "card stack", style: "gap:6px" }, h("div", { class: "label" }, "Cartel"),
        h("div", { class: "serif", style: "white-space:pre-wrap" }, cartelOf(fiche, m).ocr || "Cartel sans texte"),
        h("div", { class: "row" }, h("button", { class: "btn ghost", type: "button", onclick: () => { close(); openViewer(owner, cartelOf(fiche, m), fiche, rerender); } }, "Voir la photo du cartel"))) : null,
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
  const collective = f.kind === "expo" && (f.fields.type === "collective" || f.media.some((m) => m.artist));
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
  // Lier à un artiste : on tape le nom (ou on le choisit dans les suggestions) ; il s'ajoute aux artistes de l'expo.
  const artistInput = h("input", { type: "text", list: "dl-selbar-artistes", autocomplete: "off", placeholder: "Nom de l'artiste", "aria-label": "Nom de l'artiste" });
  const suggestions = splitNames(f.fields.artistes).concat(peopleCache.filter((p) => p.cats.includes("artiste")).map((p) => p.name));
  const linkArtist = async (name) => {
    if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
    const known = splitNames(f.fields.artistes);
    const same = known.find((x) => fold(x) === fold(name));
    const finalName = same || name;
    if (name && !same) await api("PUT", "fiches/" + f.id, { fields: { artistes: joinNames(known.concat([name])) } });
    if (name && f.fields.type !== "collective" && known.length && !same) await api("PUT", "fiches/" + f.id, { fields: { type: "collective" } });
    mediaGroup[f.id] = "artiste";
    await apply({ artist: finalName }, finalName ? n + (n > 1 ? " fichiers liés à " : " fichier lié à ") + finalName : "Artiste retiré");
  };
  return h("div", { class: "selbar" },
    h("div", { class: "row between" }, h("strong", {}, n + (n > 1 ? " sélectionnés" : " sélectionné")),
      h("div", { class: "row" },
        h("button", { class: "btn ghost", type: "button", onclick: () => { f.media.forEach((m) => mediaSel.ids.add(m.id)); rerender(); } }, "Tout"),
        h("button", { class: "btn primary", type: "button", onclick: () => { mediaSel.fiche = null; mediaSel.ids.clear(); rerender(); } }, "Terminer"))),
    h("div", { class: "row" },
      h("select", { "aria-label": "Classer dans le type", onchange: (e) => { if (e.target.value) apply({ type: e.target.value }, "Classé dans « " + TYPE_LABELS[e.target.value] + " »"); } },
        h("option", { value: "" }, "Type…"), KINDS[f.kind].media.map((t) => h("option", { value: t }, TYPE_LABELS[t]))),
      h("button", { class: "btn danger", type: "button", onclick: async () => {
        if (!n) { toast("Sélectionne d'abord des fichiers"); return; }
        if (!confirm("Supprimer définitivement " + n + (n > 1 ? " fichiers" : " fichier") + " de l'app ?")) return;
        for (const id of ids) await api("DELETE", "media/" + f.id + "/" + id);
        mediaSel.ids.clear(); toast(n > 1 ? "Fichiers supprimés" : "Fichier supprimé"); rerender();
      } }, "Supprimer")),
    f.kind === "expo" ? h("div", { class: "row", style: "flex-wrap:nowrap" }, artistInput,
      h("button", { class: "btn primary", type: "button", onclick: () => { const v = artistInput.value.trim(); if (!v) { artistInput.focus(); return; } linkArtist(v); } }, "Lier"),
      h("datalist", { id: "dl-selbar-artistes" }, suggestions.filter((x, i) => suggestions.findIndex((y) => fold(y) === fold(x)) === i).map((x) => h("option", { value: x })))) : null,
    f.kind === "expo" && f.media.some((m) => mediaSel.ids.has(m.id) && m.artist) ? h("button", { class: "btn ghost", type: "button", onclick: () => linkArtist("") }, "Retirer l'artiste des fichiers choisis") : null);
}

async function viewFiche(id) {
  await flushSaves();
  setTab("archive");
  let f;
  try { f = await api("GET", "fiches/" + id); }
  catch (e) { app.replaceChildren(h("div", { class: "empty" }, "Fiche introuvable.")); return; }
  // Pas de rafraîchissement automatique pendant que tu modifies la présentation : ton brouillon resterait perdu.
  const rerender = () => { if (location.hash === "#/fiche/" + id && viewer.hidden && !document.querySelector(".presentation textarea")) viewFiche(id); };
  if (mediaSel.fiche && mediaSel.fiche !== id) { mediaSel.fiche = null; mediaSel.ids.clear(); }
  const kind = f.kind;
  const placeKind = kind === "expo" || kind === "spectacle";
  const allFiches = placeKind ? await api("GET", "fiches") : [];
  if (FIELDS[kind === "expo" ? "expoVue" : kind].some((d) => d[2] === "people")) peopleCache = await api("GET", "personnes?tout=1");
  const def = KINDS[kind];
  const save = (data) => api("PUT", "fiches/" + id, data).then(() => toast("Enregistré"));
  const title = kind === "expo"
    ? h("textarea", { class: "title-input", rows: 1, "aria-label": "Titre", spellcheck: "false",
        oninput: (e) => { fitTitle(e.target); debounce("title-" + id, () => save({ title: e.target.value.replace(/\s*\n\s*/g, " ") })); },
        onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } } }, f.title)
    : h("input", { class: "title-input", value: f.title, "aria-label": "Titre",
    oninput: (e) => debounce("title-" + id, () => save({ title: e.target.value })) });
  if (kind === "expo") requestAnimationFrame(() => fitTitle(title));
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
    const tabs = h("div", { class: "seg" }, [["medias", "Photos et documents · " + f.media.length], ["notes", "Mon avis"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    const nOeuvres = f.media.filter((m) => m.type === "oeuvre").length, nLinked = f.media.filter((m) => m.type === "oeuvre" && cartelOf(f, m)).length;
    const nGuess = f.media.filter(looksLikeCartel).length;
    const cartelBtn = nOeuvres || nGuess || f.media.some((m) => m.type === "cartel") ? h("button", { class: "card row between cartel-entry", type: "button", onclick: () => openCartels(id, rerender) },
      h("span", {}, h("span", { class: "t" }, "Cartels et œuvres"), h("span", { class: "quiet small", style: "display:block" },
        nOeuvres ? nLinked + " sur " + nOeuvres + (nOeuvres > 1 ? " œuvres ont leur cartel" : " œuvre a son cartel") : nGuess + (nGuess > 1 ? " photos ressemblent à des cartels" : " photo ressemble à un cartel"))),
      h("span", {}, "Lier ›")) : null;
    body = tab === "notes" ? [tabs, h("div", { class: "card stack", style: "gap:10px" }, h("div", { class: "label" }, "Ma note"),
        f.status === "vue" ? heartsInput(f, () => viewFiche(id)) : h("div", { class: "quiet small" }, "Tu pourras noter l'expo une fois vue. Note déjà ici ce que tu en attends.")),
      h("div", { class: "label" }, "Mes commentaires"), notesArea(f, "notes", "Ce que tu en as pensé, ce qui t'a marquée, des liens…")]
      : [tabs, mediaSections(f, rerender, upload("autre", f.status === "vue" ? "Ajoute tes photos de l'expo : vues, œuvres, cartels, le livret ou le catalogue en PDF" : "Ajoute l'affiche, le livret ou des documents ; tes photos de visite s'ajouteront ici aussi"),
        "Chaque fichier arrive dans « Autres » (un PDF dans « Livret ») : choisis son type sous la vignette. Une photo avec du texte peut être un cartel : « Cartels et œuvres » les repère et les lie aux œuvres."), cartelBtn];
  } else if (kind === "livre") {
    const tab = ficheTab[id] || "extraits";
    const pages = f.media.filter((m) => !["couverture", "fiche-lecture"].includes(m.type)).sort((a, b) => (parseInt(a.page, 10) || 1e9) - (parseInt(b.page, 10) || 1e9));
    const lectures = f.media.filter((m) => m.type === "fiche-lecture");
    const cites = await citationsFor(f);
    const tabs = h("div", { class: "seg wrap" }, [["extraits", "Extraits · " + pages.length], ["lecture", "Fiches de lecture · " + lectures.length], ["citations", "Citations · " + cites.length], ["critique", "Critique"], ["notes", "Notes"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    if (tab === "lecture") body = [tabs, upload("fiche-lecture", "Ajoute tes fiches de lecture en PDF (ou en photo)"),
      lectures.length ? h("div", { class: "list" }, lectures.map((m) => h("div", { class: "item" },
        h("button", { class: "thumb" + (m.kind === "pdf" ? " pdf" : ""), type: "button", "aria-label": "Ouvrir " + (m.name || "la fiche"), "data-media": m.id,
          style: "width:56px;border:0;padding:0", onclick: () => openViewer(id, m, f, rerender) }, m.kind === "pdf" ? h("span", { class: "pdf-tag" }, "PDF") : null),
        h("div", { class: "grow" }, h("div", { class: "t" }, (m.name || "Fiche de lecture").replace(/\.pdf$/i, "")),
          h("div", { class: "quiet small" }, [m.kind === "pdf" ? (m.pages || "?") + (m.pages > 1 ? " pages" : " page") : "", fmtDate(m.added)].filter(Boolean).join(" · "))),
        m.kind === "pdf" ? h("button", { class: "btn ghost", type: "button", onclick: () => openPdf(m) }, "Ouvrir") : null)))
        : h("div", { class: "empty card" }, "Pas encore de fiche de lecture.")];
    else if (tab === "citations") body = [tabs, citationForm(kind, f.title, f.id, rerender),
      cites.length ? h("div", { class: "stack", style: "gap:8px" }, cites.map((c) => citationCard(c, rerender))) : h("div", { class: "empty card" }, "Pas encore de citation pour ce livre."),
      h("a", { class: "small", href: "#/citations/livre" }, "Toutes les citations de Livres ›")];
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
  const expoHeart = kind === "expo" ? h("button", { type: "button", class: "heart-btn hero-heart" + (f.fields.coeur === "1" ? " on" : ""), "aria-pressed": f.fields.coeur === "1" ? "true" : "false",
    "aria-label": f.fields.coeur === "1" ? "Retirer des coups de cœur" : "Ajouter aux coups de cœur",
    onclick: async () => { await api("PUT", "fiches/" + id, { fields: { coeur: f.fields.coeur === "1" ? "" : "1" } }); viewFiche(id); } }, f.fields.coeur === "1" ? "♥" : "♡") : null;
  const header = kind === "expo" ? [expoHero(f, { coverMedia, title, status, expoType, heart: expoHeart,
      openCover: () => openViewer(id, coverMedia, f, rerender),
      extras: [f.status === "a-voir" ? endBadge(f.fields.fin) : null,
        f.status === "vue" && f.fields.visite ? h("span", {}, "vue en " + f.fields.visite.slice(0, 4)) : null,
        f.fields.note_expo ? h("button", { type: "button", class: "rating-chip", onclick: () => { ficheTab[id] = "notes"; viewFiche(id); } }, heartsDisplay(f.fields.note_expo), String(f.fields.note_expo).replace(".", ",")) : null] }),
    coverBtn && !coverMedia ? h("div", { class: "row" }, coverBtn) : null] : null;
  app.replaceChildren(h("div", { class: "stack" },
    backLink(listHref(kind), def.many),
    header || h("div", { class: "row", style: "align-items:flex-start;flex-wrap:nowrap;gap:14px" },
      coverMedia ? h("button", { class: "thumb cover", type: "button", "aria-label": "Voir la couverture", "data-media": coverMedia.id, onclick: () => openViewer(id, coverMedia, f, rerender) })
        : f.fields.couverture_url || f.fields.visuel ? h("div", { class: "cover-remote" + (f.fields.visuel && !f.fields.couverture_url ? " wide" : "") }, remoteThumb(f.fields.couverture_url || f.fields.visuel, f.fields.institution || "")) : null,
      h("div", { class: "stack", style: "gap:8px;flex:1;min-width:0" }, title,
      h("div", { class: "row" }, status, expoType,
        kind === "expo" ? h("button", { type: "button", class: "heart-btn inline" + (f.fields.coeur === "1" ? " on" : ""), "aria-pressed": f.fields.coeur === "1" ? "true" : "false",
          "aria-label": f.fields.coeur === "1" ? "Retirer des coups de cœur" : "Ajouter aux coups de cœur",
          onclick: async () => { await api("PUT", "fiches/" + id, { fields: { coeur: f.fields.coeur === "1" ? "" : "1" } }); viewFiche(id); } }, f.fields.coeur === "1" ? "♥ Coup de cœur" : "♡ Coup de cœur") : null,
        kind === "expo" && f.status === "a-voir" ? endBadge(f.fields.fin) : null,
        kind === "expo" && f.status === "vue" && f.fields.visite ? h("span", { class: "year" }, f.fields.visite.slice(0, 4)) : null,
        kind === "expo" && f.fields.note_expo ? h("button", { type: "button", class: "rating-chip", onclick: () => { ficheTab[id] = "notes"; viewFiche(id); } }, heartsDisplay(f.fields.note_expo), String(f.fields.note_expo).replace(".", ",")) : null,
        h("span", { class: "quiet small mono" }, f.label)),
      BIBLIO_KINDS.includes(kind) ? h("label", { class: "fil-date quiet small" }, "Dans le fil le ",
        h("input", { type: "date", value: feedDate(f), "aria-label": "Date dans le fil", onchange: (e) => { if (e.target.value) save({ fields: { fil: e.target.value } }); } })) : null,
      coverBtn ? h("div", {}, coverBtn) : null)),
    kind === "expo" ? expoPresentation(f, save, true) : null,
    chips,
    placeKind ? placeLists(allFiches) : null,
    kind === "film" || kind === "serie" ? h("div", {}, h("button", { class: "btn", type: "button", onclick: () => openCastSearch(f, rerender) },
      f.fields.acteurs ? "Mettre à jour les acteurs et actrices" : "Trouver les acteurs et actrices")) : null,
    BIBLIO_KINDS.includes(kind) && kind !== "livre" ? await citationsLink(f) : null,
    h("details", { class: "card", open: id in infoOpen ? infoOpen[id] : !f.fields[firstKey], ontoggle: (e) => { infoOpen[id] = e.target.open; } },
      h("summary", {}, "Informations"),
      kind === "expo" ? h("div", { class: "field", style: "margin-top:12px" }, h("label", {}, "Exposition"), expoType) : null,
      h("div", { class: "fields", style: "margin-top:12px" }, fieldsDefs.map((d) => fieldInput(f, d)))),
    body,
    h("div", { style: "margin-top:24px" }, h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("Supprimer définitivement cette fiche et tous ses fichiers ?")) return;
      await api("DELETE", "fiches/" + id); location.hash = kind === "film" ? "#/liste/film" : listHref(kind);
    } }, "Supprimer la fiche"))));
  pollIfPending(f.media, rerender, async () => (await api("GET", "fiches/" + id)).media);
}

// ---------- couverture ----------

const COVER_KINDS = ["livre", "film", "serie", "doc", "podcast"];
const COVER_SOURCE = { livre: "Open Library, Google Livres et Wikipédia", podcast: "Apple Podcasts et Wikipédia", film: "Wikipédia et Apple", serie: "Wikipédia et Apple", doc: "Wikipédia et Apple" };

function openCoverSearch(f, rerender) {
  const q = h("input", { type: "search", value: f.title, "aria-label": "Titre à chercher" });
  const results = h("div", { class: "cover-grid" });
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); rerender(); };
  const run = async () => {
    results.replaceChildren(h("div", { class: "quiet small" }, "Recherche…"));
    try {
      const found = await searchCovers(f.kind, q.value || f.title, f.fields);
      const picks = found.map((c) => {
        const img = h("img", { alt: "", loading: "lazy", referrerpolicy: "no-referrer" });
        const btn = h("button", { class: "cover-pick", type: "button", onclick: async () => {
          results.replaceChildren(h("div", { class: "quiet small" }, "Enregistrement de l'image…"));
          try { const r = await saveCover(f.id, c); toast(r.remote ? "Couverture ajoutée (affichée avec internet)" : "Couverture ajoutée"); close(); }
          catch (e) { toast(e.message); run(); }
        } }, img, h("span", { class: "small" }, c.label), h("span", { class: "quiet small" }, c.src));
        // Une image qui ne se charge pas n'est pas proposée.
        img.addEventListener("error", () => { btn.remove(); if (!results.querySelector(".cover-pick")) results.replaceChildren(h("div", { class: "empty" }, "Aucune image disponible. Essaie avec moins de mots, ou ajoute ta propre photo.")); });
        img.src = c.thumb;
        return btn;
      });
      results.replaceChildren(...(picks.length ? picks : [h("div", { class: "empty" }, "Rien trouvé. Essaie avec moins de mots, ou ajoute ta propre photo.")]));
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

// ---------- citations ----------

const CITE_PAGE = { livre: "Page", podcast: "Minute", film: "Minute", serie: "Épisode", doc: "Minute", musique: "Morceau" };

async function citationsFor(f) {
  return (await getAll("citations")).filter((c) => c.section === f.kind && (c.fiche === f.id || fold(c.ouvrage).trim() === fold(f.title).trim()))
    .sort(citeOrder);
}
function citeOrder(a, b) { return (parseInt(a.page, 10) || 1e9) - (parseInt(b.page, 10) || 1e9) || (a.created || "").localeCompare(b.created || ""); }

async function citationsLink(f) {
  const n = (await citationsFor(f)).length;
  return h("a", { class: "card row between", href: "#/citations/" + f.kind, onclick: () => { citeQuery[f.kind] = f.title; } },
    h("span", { class: "t" }, "Citations · " + n), h("span", {}, n ? "Voir ›" : "Ajouter ›"));
}

// Formulaire : titre de l'ouvrage en haut, puis la citation et sa page. Le titre reste pour enchaîner plusieurs citations.
function citationForm(kind, ouvrage, ficheId, after) {
  const titles = Array.from(new Set(ouvrageTitles[kind] || []));
  const title = h("input", { type: "text", value: ouvrage || citeLastTitle[kind] || "", list: "dl-ouvrages", placeholder: "Titre de l'ouvrage", "aria-label": "Titre de l'ouvrage", readonly: ficheId ? true : null });
  const text = h("textarea", { rows: 4, placeholder: "La citation", "aria-label": "Citation" });
  const page = h("input", { type: "text", inputmode: kind === "livre" ? "numeric" : null, placeholder: CITE_PAGE[kind] || "Page", "aria-label": CITE_PAGE[kind] || "Page", class: "page-input" });
  const add = async () => {
    if (!text.value.trim()) { text.focus(); return; }
    const o = title.value.trim();
    let fiche = ficheId || "";
    if (!fiche && o) { const match = (await getAll("fiches")).find((x) => x.kind === kind && fold(x.title).trim() === fold(o)); if (match) fiche = match.id; }
    await prSave("citations", { section: kind, ouvrage: o, fiche, text: text.value.trim(), page: page.value.trim() });
    citeLastTitle[kind] = o;
    toast("Citation ajoutée"); after();
  };
  return h("div", { class: "card stack cite-form", style: "gap:10px" },
    title, h("datalist", { id: "dl-ouvrages" }, titles.map((t) => h("option", { value: t }))),
    text,
    h("div", { class: "row", style: "flex-wrap:nowrap" }, page, h("button", { class: "btn primary", type: "button", onclick: add }, "Ajouter la citation")));
}

function citationCard(c, after, showTitle) {
  const view = () => h("div", { class: "cite" },
    showTitle && c.ouvrage ? h("div", { class: "quiet small" }, c.ouvrage) : null,
    h("blockquote", {}, c.text),
    h("div", { class: "row between" }, h("span", { class: "quiet small" }, c.page ? (CITE_PAGE[c.section] === "Page" ? "p. " + c.page : (CITE_PAGE[c.section] || "") + " " + c.page) : ""),
      h("div", { class: "row", style: "gap:2px" },
        h("button", { class: "btn ghost", type: "button", onclick: () => copyText(c.text + (c.page ? " (" + (CITE_PAGE[c.section] === "Page" ? "p. " : "") + c.page + ")" : "")) }, "Copier"),
        h("button", { class: "btn ghost", type: "button", onclick: () => box.replaceChildren(edit()) }, "Modifier"))));
  const edit = () => {
    const ta = h("textarea", { rows: 4, "aria-label": "Citation" }, c.text);
    const o = h("input", { type: "text", value: c.ouvrage || "", "aria-label": "Titre de l'ouvrage", placeholder: "Titre de l'ouvrage" });
    const pg = h("input", { type: "text", value: c.page || "", "aria-label": "Page", placeholder: CITE_PAGE[c.section] || "Page", class: "page-input" });
    return h("div", { class: "stack", style: "gap:8px" }, o, ta,
      h("div", { class: "row" }, pg,
        h("button", { class: "btn primary", type: "button", onclick: async () => { Object.assign(c, { text: ta.value.trim(), ouvrage: o.value.trim(), page: pg.value.trim() }); await prSave("citations", c); toast("Enregistré"); after(); } }, "Enregistrer"),
        h("button", { class: "btn", type: "button", onclick: () => box.replaceChildren(view()) }, "Annuler"),
        h("button", { class: "btn danger", type: "button", onclick: async () => { if (!confirm("Supprimer cette citation ?")) return; await prDelete("citations", c.id); after(); } }, "Supprimer")));
  };
  const box = h("div", { class: "card" }, view());
  return box;
}

let citeQuery = {}, citeLastTitle = {}, ouvrageTitles = {};
async function viewCitations(kind) {
  if (!BIBLIO_KINDS.includes(kind)) { location.hash = "#/bibliotheque"; return; }
  setTab("archive");
  const [all, fiches] = await Promise.all([getAll("citations"), api("GET", "fiches")]);
  const mine = all.filter((c) => c.section === kind);
  ouvrageTitles[kind] = fiches.filter((f) => f.kind === kind).map((f) => f.title).concat(mine.map((c) => c.ouvrage).filter(Boolean));
  const again = () => { if (location.hash === "#/citations/" + kind && viewer.hidden) viewCitations(kind); };
  const results = h("div", { class: "stack", style: "gap:14px" });
  const fill = () => {
    const q = fold((citeQuery[kind] || "").trim());
    const shown = mine.filter((c) => !q || fold(c.text + " " + c.ouvrage + " " + c.page).includes(q));
    const groups = {}, names = {};
    for (const c of shown) { const k = fold(c.ouvrage || "").trim(); names[k] = names[k] || c.ouvrage || "Sans titre"; (groups[k] = groups[k] || []).push(c); }
    const keys = Object.keys(groups).sort((a, b) => names[a].localeCompare(names[b], "fr"));
    results.replaceChildren(...(keys.length ? keys.map((k) => {
      const fiche = fiches.find((f) => f.kind === kind && fold(f.title).trim() === k);
      return h("div", { class: "stack", style: "gap:8px" },
        h("div", { class: "row between" }, h("div", { class: "t" }, names[k] + " · " + groups[k].length), fiche ? h("a", { class: "small", href: "#/fiche/" + fiche.id }, "Fiche ›") : null),
        groups[k].sort(citeOrder).map((c) => citationCard(c, again)));
    }) : [h("div", { class: "empty card" }, q ? "Aucun résultat." : "Pas encore de citation.")]));
  };
  const search = h("input", { type: "search", class: "search", placeholder: "Chercher un mot, un titre", value: citeQuery[kind] || "",
    oninput: (e) => { citeQuery[kind] = e.target.value; fill(); } });
  const pick = h("input", { type: "file", accept: ".docx,.pdf,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document", hidden: true,
    onchange: async () => { const file = pick.files[0]; pick.value = ""; if (file) openCitationImport(kind, file, again); } });
  fill();
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/bibliotheque", "Bibliothèque"),
    h("div", { class: "row between" }, h("h1", {}, KINDS[kind].many), h("button", { class: "btn", type: "button", onclick: () => pick.click() }, "Importer un fichier"), pick),
    await biblioSeg(kind, "citations"),
    citationForm(kind, "", "", again),
    h("div", { class: "quiet small" }, "Tu peux aussi importer un fichier Word (.docx), PDF ou texte : chaque paragraphe devient une citation, et « p. 12 » à la fin donne la page."),
    mine.length ? search : null,
    results));
}

async function openCitationImport(kind, file, after) {
  let text;
  try { toast("Lecture du fichier…"); text = await fileText(file); }
  catch (e) { toast(e.message); return; }
  const base = (file.name || "").replace(/\.[a-z0-9]+$/i, "");
  let items = splitCitations(text, "");
  const keep = new Set(items.map((_, i) => i));
  const title = h("input", { type: "text", value: items.some((c) => c.ouvrage) ? "" : base, placeholder: "Titre de l'ouvrage (si le fichier n'en donne pas)", "aria-label": "Titre de l'ouvrage par défaut" });
  const list = h("div", { class: "stack", style: "gap:8px" });
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); after(); };
  const draw = () => list.replaceChildren(...items.map((c, i) => h("label", { class: "card row import-item", style: "align-items:flex-start;flex-wrap:nowrap" },
    h("input", { type: "checkbox", checked: keep.has(i), onchange: (e) => { if (e.target.checked) keep.add(i); else keep.delete(i); count.textContent = keep.size + " à importer"; } }),
    h("div", { class: "stack", style: "gap:4px;min-width:0" },
      h("div", { class: "quiet small" }, [c.ouvrage || title.value || "Sans titre", c.page ? "p. " + c.page : ""].filter(Boolean).join(" · ")),
      h("div", { class: "serif" }, c.text.length > 400 ? c.text.slice(0, 400) + "…" : c.text)))));
  const count = h("span", { class: "quiet small" }, items.length + " à importer");
  title.addEventListener("input", draw);
  viewer.replaceChildren(h("div", { class: "side cover-side" },
    h("div", { class: "row between" }, h("strong", {}, "Importer des citations"), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
    h("div", { class: "quiet small" }, file.name + " · " + items.length + " citation" + (items.length > 1 ? "s" : "") + " trouvée" + (items.length > 1 ? "s" : "") + ". Décoche ce qui n'en est pas. Une ligne courte sans point (un titre) devient le titre de l'ouvrage des citations qui suivent."),
    title,
    h("div", { class: "row between" }, count, h("button", { class: "btn primary", type: "button", onclick: async () => {
      const fiches = (await api("GET", "fiches")).filter((f) => f.kind === kind);
      let n = 0;
      for (const [i, c] of items.entries()) {
        if (!keep.has(i)) continue;
        const o = c.ouvrage || title.value.trim();
        const match = fiches.find((f) => fold(f.title).trim() === fold(o).trim());
        await prSave("citations", { section: kind, ouvrage: o, fiche: match ? match.id : "", text: c.text, page: c.page });
        n++;
      }
      toast(n + (n > 1 ? " citations importées" : " citation importée")); close();
    } }, "Importer")),
    items.length ? list : h("div", { class: "empty" }, "Aucun texte trouvé dans ce fichier.")));
  draw();
  viewer.hidden = false;
}

// ---------- acteurs et actrices (Wikidata) ----------

function openCastSearch(f, rerender) {
  const q = h("input", { type: "search", value: f.title, "aria-label": "Titre à chercher" });
  const results = h("div", { class: "stack", style: "gap:8px" });
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); rerender(); };
  const run = async () => {
    results.replaceChildren(h("div", { class: "quiet small" }, "Recherche…"));
    try {
      const works = await searchScreenWork(q.value || f.title);
      results.replaceChildren(...(works.length ? works.map((w) => h("button", { class: "card cast-pick", type: "button", onclick: async () => {
        results.replaceChildren(h("div", { class: "quiet small" }, "Récupération de la distribution…"));
        try {
          const d = await screenDetails(w);
          const fields = {};
          const known = splitNames(f.fields.acteurs);
          const merged = known.concat(d.acteurs.filter((a) => !known.some((k) => fold(k) === fold(a))));
          if (merged.length) fields.acteurs = joinNames(merged);
          if (f.kind === "film" && !f.fields.realisateur && d.realisation.length) fields.realisateur = joinNames(d.realisation);
          if (f.kind === "serie" && !f.fields.createur && (d.creation.length || d.realisation.length)) fields.createur = joinNames(d.creation.length ? d.creation : d.realisation);
          if (f.kind === "film" && !f.fields.annee && d.annee) fields.annee = d.annee;
          await api("PUT", "fiches/" + f.id, { fields });
          toast(d.acteurs.length ? d.acteurs.length + " acteurs et actrices ajoutés" : "Pas de distribution connue pour ce titre");
          close();
        } catch (e) { toast(e.message); run(); }
      } }, h("div", { class: "t" }, w.label), h("div", { class: "quiet small" }, w.desc || "")))
        : [h("div", { class: "empty" }, "Rien trouvé. Essaie avec le titre original.")]));
    } catch (e) { results.replaceChildren(h("div", { class: "note" }, "Pas de réponse (" + e.message + "). Il faut une connexion internet.")); }
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  viewer.replaceChildren(h("div", { class: "side cover-side" },
    h("div", { class: "row between" }, h("strong", {}, "Trouver les acteurs et actrices"), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
    h("div", { class: "quiet small" }, "Seul le titre tapé ici est envoyé à Wikidata, l'encyclopédie libre. Choisis le bon " + (f.kind === "serie" ? "titre" : "film") + " : les noms principaux s'ajoutent à la fiche" + (f.kind === "film" ? ", avec la réalisation et l'année si elles manquent." : ".")),
    h("div", { class: "row", style: "flex-wrap:nowrap" }, q, h("button", { class: "btn primary", type: "button", onclick: run }, "Chercher")),
    results));
  viewer.hidden = false;
  run();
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

let inboxTab = "fichiers";
function inboxSeg(nItems, nNotes) {
  return h("div", { class: "seg" }, [["fichiers", "Fichiers · " + nItems], ["notes", "Notes · " + nNotes]].map(([k, l]) =>
    h("button", { type: "button", class: k === inboxTab ? "on" : "", onclick: () => { if (k !== inboxTab) { inboxTab = k; inboxSel = null; viewInbox(); } } }, l)));
}

// Notes du jour : une page par jour pour noter ce sur quoi tu tombes (noms, références, liens).
function linksIn(text) {
  const out = [];
  for (const m of (text || "").matchAll(/\bhttps?:\/\/[^\s<>"«»]+|\bwww\.[^\s<>"«»]+/gi)) {
    const u = safeUrl(m[0].replace(/[.,;:!?)\]]+$/, ""));
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

async function viewJournal(nItems) {
  const entries = (await getAll("journal")).sort((a, b) => b.id.localeCompare(a.id));
  const today = todayIso();
  if (!entries.some((e) => e.id === today)) entries.unshift({ id: today, body: "" });
  const day = (e) => {
    const ta = h("textarea", { rows: e.id === today ? 6 : Math.min(12, Math.max(3, (e.body || "").split("\n").length + 1)), "aria-label": "Notes du " + fmtDate(e.id),
      placeholder: e.id === today ? "Ce sur quoi tu tombes aujourd'hui : un nom, une référence, un lien…" : "" }, e.body || "");
    const links = h("div", { class: "chips" });
    const drawLinks = () => links.replaceChildren(...linksIn(ta.value).map((u) => h("a", { class: "chip", href: u, target: "_blank", rel: "noopener noreferrer" }, siteHost(u) + " ↗")));
    ta.addEventListener("input", () => { drawLinks(); debounce("j" + e.id, async () => {
      e.body = ta.value;
      if (e.body.trim()) await prSave("journal", e); else await delOne("journal", e.id);
      toast("Enregistré");
    }); });
    drawLinks();
    return h("div", { class: "card stack journal", style: "gap:8px" },
      h("div", { class: "label" }, e.id === today ? "Aujourd'hui · " + fmtDate(e.id) : new Date(e.id + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })),
      ta, links);
  };
  app.replaceChildren(h("div", { class: "stack" },
    h("div", {}, h("h1", {}, "À ranger"), h("div", { class: "quiet" }, "Capture sans réfléchir, range ensuite.")),
    inboxSeg(nItems, entries.filter((e) => e.body).length),
    entries.map(day)));
}

async function viewInbox() {
  setTab("capture");
  if (inboxTab === "notes") { await viewJournal((await api("GET", "inbox")).length); return; }
  const [items, fiches, journal] = await Promise.all([api("GET", "inbox"), api("GET", "fiches"), getAll("journal")]);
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
    h("div", {}, h("h1", {}, "À ranger"), h("div", { class: "quiet" }, "Capture sans réfléchir, range ensuite.")),
    h("div", { class: "row between" }, inboxSeg(items.length, journal.length),
      items.length ? h("button", { class: "btn" + (inboxSel ? " primary" : ""), type: "button", onclick: () => { inboxSel = inboxSel ? null : new Set(); rerender(); } },
        inboxSel ? "Terminer" : "Sélectionner") : null),
    inboxSel ? null : dropZone("Photos de cartels, de pages, livrets en PDF…", (files) => uploadFiles(files, (file) => "inbox?name=" + encodeURIComponent(file.name), () => { rerender(); refreshInboxCount(); })),
    inboxSel ? null : h("div", { class: "quiet small" }, "« Prendre une photo » l'enregistre seulement dans l'app, pas dans ta photothèque."),
    fiches.length ? null : h("div", { class: "note" }, "Crée d'abord une fiche (une expo, un livre…) pour pouvoir y ranger tes fichiers."),
    items.length ? items.map(row) : h("div", { class: "empty" }, "Tout est rangé."),
    bar));
  if (!items.length) inboxSel = null;
  pollIfPending(items, rerender, () => api("GET", "inbox"));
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
    h("div", { class: "quiet small" }, "Les noms viennent de ce que tu as vu, lu ou écouté (pas des listes à voir, à lire ou en cours), et de projets & recherches (artistes à creuser, à envisager, à contacter)."),
    shown.length ? h("div", { class: "list" }, shown.map((p) => h("a", { class: "item", href: "#/personne/" + encodeURIComponent(p.name) },
      h("div", { class: "grow" }, h("div", { class: "t" }, p.name), h("div", { class: "quiet small" }, p.cats.map((c) => catName[c]).join(" · "))),
      h("span", { class: "badge" }, p.fiches.length + " mention" + (p.fiches.length > 1 ? "s" : "")))))
      : h("div", { class: "empty card" }, "Personne pour l'instant.")));
}

async function viewPerson(name) {
  setTab("archive");
  const people = await api("GET", "personnes?tout=1");
  const p = people.find((x) => fold(x.name) === fold(name));
  const roles = { artiste: "Expositions et arts vivants", commissaire: "Commissariat", auteur: "Livres", musicien: "Musique", acteur: "Films et séries", realisation: "Réalisation", invite: "Podcasts",
    creuser: "À creuser", envisager: "À envisager", contacter: "Rencontres" };
  const groups = {};
  (p ? p.fiches : []).forEach((f) => (groups[f.role] = groups[f.role] || []).push(f));
  app.replaceChildren(h("div", { class: "stack" }, backLink("#/personnes", "Personnes"), h("h1", {}, name),
    Object.keys(groups).length ? Object.entries(groups).map(([role, list]) => h("div", {}, h("div", { class: "label" }, roles[role] + " · " + list.length),
      h("div", { class: "list" }, list.map((f) => h("a", { class: "item", href: f.href || "#/fiche/" + f.id },
        h("div", { class: "grow t" }, f.title), f.kind && statusLabel(f.kind, f.status) ? h("span", { class: "badge" }, statusLabel(f.kind, f.status)) : null)))))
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
          // Partage annulé : la sauvegarde n'est pas comptée comme faite.
          if (!(await shareOrDownload(new File([zip], name, { type: "application/zip" })))) { toast("Sauvegarde annulée"); return; }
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

const APP_VERSION = "16";

async function route() {
  clearTimeout(pollTimer);
  await flushSaves();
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
    else if (page === "citations" && arg) await viewCitations(arg);
    else if (page === "fil") await viewFil();
    else if (page === "creuser") await viewCreuser();
    else if (page === "rencontres") await viewRencontres();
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
