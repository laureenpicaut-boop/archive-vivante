"use strict";
// Archive vivante, version d'essai : interface. Tout le texte affiché passe par
// textContent (jamais innerHTML), pour que rien de ce qui est saisi ne devienne du code.

const app = document.getElementById("app");
const viewer = document.getElementById("viewer");

const TYPE_LABELS = {
  vue: "Vues d'exposition", oeuvre: "Œuvres", cartel: "Cartels", "texte-salle": "Textes de salle",
  livret: "Livret", page: "Pages", couverture: "Couverture", autre: "Autres",
};
const MEDIA_TYPES = {
  expo: ["vue", "oeuvre", "cartel", "texte-salle", "livret", "autre"],
  livre: ["page", "couverture", "autre"],
};
const STATUS = {
  expo: [["a-voir", "À voir"], ["vue", "Vue"]],
  livre: [["a-lire", "À lire"], ["en-cours", "En cours"], ["lu", "Lu"]],
};
const EXPO_FIELDS = [
  ["institution", "Institution"], ["ville", "Ville"], ["pays", "Pays"],
  ["debut", "Début", "date"], ["fin", "Fin", "date"], ["visite", "Date de visite", "date"],
  ["artistes", "Artistes (séparés par des virgules)"], ["commissaires", "Commissaires"],
];
const LIVRE_FIELDS = [
  ["auteur", "Auteur"], ["annee", "Année"], ["editeur", "Éditeur"],
  ["genre", "Type", "select", ["", "Roman", "Littérature", "Essai sur l'art", "Essai théorique", "Catalogue", "Magazine", "Autre"]],
  ["resume", "Résumé (quatrième de couverture)", "textarea"],
];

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
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function thumb(mediaId, extra) {
  const el = h("div", Object.assign({ class: "thumb" }, extra || {}));
  if (mediaId) el.dataset.media = mediaId;
  return el;
}

// Remplit les vignettes et images après chaque affichage (les photos sont lues dans la base locale).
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

async function downloadOriginal(m) {
  const blob = await getBlob(m.id, "original");
  if (!blob) { toast("Original introuvable"); return; }
  const file = new File([blob], m.name || ("photo" + extFor(m)), { type: blob.type || m.mime || "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = h("a", { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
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
  const d = new Date(iso + "T12:00:00");
  return isNaN(d) ? iso : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function statusLabel(kind, s) {
  const found = (STATUS[kind] || []).find(([k]) => k === s);
  return found ? found[1] : s;
}

let saveTimers = {};
function debounce(key, fn, ms) {
  clearTimeout(saveTimers[key]);
  saveTimers[key] = setTimeout(fn, ms || 600);
}

// Envoie des fichiers un par un (les photos d'iPhone peuvent être lourdes).
async function uploadFiles(files, pathFor, done) {
  const list = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|tiff?|webp)$/i.test(f.name));
  if (!list.length) { toast("Aucune image dans ce dépôt."); return; }
  let n = 0;
  for (const file of list) {
    n += 1;
    toast("Import " + n + " / " + list.length + "…");
    try { await api("POST", pathFor(file), undefined, file); }
    catch (e) { toast(file.name + " : " + e.message); }
  }
  toast(list.length + (list.length > 1 ? " images ajoutées" : " image ajoutée") + ". Lecture du texte en cours…");
  done();
}

function dropZone(text, onFiles) {
  const input = h("input", { type: "file", accept: "image/*,.heic,.heif", multiple: true, hidden: true,
    onchange: () => { onFiles(input.files); input.value = ""; } });
  const zone = h("div", { class: "drop" },
    h("div", {}, text), h("div", { class: "small", style: "margin-top:6px" }, "ou "),
    h("button", { class: "btn", type: "button", onclick: () => input.click() }, "Choisir des photos"), input);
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

// ---------- vues ----------

async function viewArchive() {
  setTab("archive");
  const [fiches, inbox, people, etat] = await Promise.all([api("GET", "fiches"), api("GET", "inbox"), api("GET", "personnes"), api("GET", "etat")]);
  const expos = fiches.filter((f) => f.kind === "expo");
  const livres = fiches.filter((f) => f.kind === "livre");
  const covers = (list) => list.filter((f) => f.cover).slice(0, 3).map((f) => thumb(f.cover));
  const pad = (arr) => arr.concat([thumb(), thumb(), thumb()]).slice(0, 3);
  const rub = (href, name, sub, list, off) => h(off ? "div" : "a", { class: "card rub" + (off ? " off" : ""), href: off ? null : href },
    h("div", { class: "thumbs3" }, pad(list ? covers(list) : [])),
    h("div", {}, h("div", { class: "t" }, name), h("div", { class: "quiet small" }, sub)));
  const nExpoVues = expos.filter((f) => f.status === "vue").length;
  const nLus = livres.filter((f) => f.status === "lu").length;
  app.replaceChildren(h("div", { class: "stack" },
    h("div", {}, h("h1", {}, "Archive"), h("div", { class: "quiet" }, "Les rubriques et les repères communs")),
    etat.ocr_error ? h("div", { class: "note" }, "Lecture du texte indisponible : " + etat.ocr_error) : null,
    inbox.length ? h("a", { class: "card row between", href: "#/a-ranger", style: "background:var(--accent-soft);border-color:#C9D1FF" },
      h("span", { class: "t" }, inbox.length + (inbox.length > 1 ? " captures à ranger" : " capture à ranger")), h("span", {}, "Ranger ›")) : null,
    h("div", { class: "grid" },
      rub("#/expos", "Expositions", nExpoVues + " vues · " + (expos.length - nExpoVues) + " à voir", expos),
      rub("#/livres", "Bibliothèque", livres.length + " ouvrages · " + nLus + " lus", livres),
      rub(null, "Écoutes", "Pas dans cet essai", null, true),
      rub(null, "Rencontres", "Pas dans cet essai", null, true),
      rub(null, "Inspirations", "Pas dans cet essai", null, true)),
    h("div", { class: "stack", style: "gap:8px" }, h("div", { class: "label" }, "Repères"),
      h("div", { class: "chips" }, h("a", { class: "chip", href: "#/personnes" }, "Personnes · " + people.length),
        h("span", { class: "chip quiet" }, "Lieux et thèmes : plus tard"))),
    h("a", { class: "quiet small", href: "#/reglages" }, "Tes données restent sur cet iPhone. Pense à faire une sauvegarde de temps en temps ›")));
}

function newFicheButton(kind, label) {
  const wrap = h("div", { class: "row" });
  const open = () => {
    const input = h("input", { class: "field-input", placeholder: kind === "expo" ? "Titre de l'exposition" : "Titre de l'ouvrage",
      style: "border:1px solid var(--line);border-radius:8px;padding:9px 10px;min-width:200px;flex:1" });
    const create = async () => {
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      const f = await api("POST", "fiches", { kind, title });
      location.hash = "#/fiche/" + f.id;
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") create(); });
    wrap.replaceChildren(input, h("button", { class: "btn primary", type: "button", onclick: create }, "Créer"));
    input.focus();
  };
  wrap.append(h("button", { class: "btn primary", type: "button", onclick: open }, label));
  return wrap;
}

let listFilter = { expo: "a-voir", livre: "a-lire" };

async function viewList(kind) {
  setTab("archive");
  const fiches = (await api("GET", "fiches")).filter((f) => f.kind === kind);
  const filter = listFilter[kind];
  const seg = h("div", { class: "seg" }, STATUS[kind].map(([k, label]) =>
    h("button", { type: "button", class: k === filter ? "on" : "", onclick: () => { listFilter[kind] = k; viewList(kind); } },
      label + " · " + fiches.filter((f) => f.status === k).length)));
  const shown = fiches.filter((f) => f.status === filter);
  const groups = {};
  for (const f of shown) {
    const key = kind === "expo"
      ? ((f.fields.pays || "Pays ?") + "  ›  " + (f.fields.ville || "Ville ?"))
      : (f.fields.auteur || "Auteur inconnu");
    (groups[key] = groups[key] || []).push(f);
  }
  const keys = Object.keys(groups).sort((a, b) => a.localeCompare(b, "fr"));
  for (const k of keys) {
    groups[k].sort(kind === "expo"
      ? (a, b) => (a.fields.fin || "9999").localeCompare(b.fields.fin || "9999")
      : (a, b) => (a.fields.annee || "").localeCompare(b.fields.annee || ""));
  }
  const item = (f) => h("a", { class: "item", href: "#/fiche/" + f.id },
    thumb(f.cover),
    h("div", { class: "grow" }, h("div", { class: "t" }, f.title),
      h("div", { class: "quiet small" }, kind === "expo"
        ? [f.fields.institution, f.fields.fin ? "jusqu'au " + fmtDate(f.fields.fin) : ""].filter(Boolean).join(" · ")
        : [f.fields.annee, f.fields.editeur, f.count + " photos"].filter(Boolean).join(" · "))),
    kind === "expo" && f.status === "a-voir" ? endBadge(f.fields.fin) : h("span", { class: "badge" }, f.count + " médias"));
  app.replaceChildren(h("div", { class: "stack" },
    h("a", { href: "#/" }, "‹ Archive"),
    h("div", { class: "row between" }, h("h1", {}, kind === "expo" ? "Expositions" : "Bibliothèque"),
      newFicheButton(kind, kind === "expo" ? "Nouvelle exposition" : "Nouvel ouvrage")),
    seg,
    keys.length ? h("div", { class: "list" }, keys.map((k) =>
      h("div", { style: "margin-top:14px" }, h("div", { class: "label" }, k), groups[k].map(item))))
      : h("div", { class: "empty card" }, "Rien ici pour l'instant.")));
}

function fieldInput(f, def) {
  const [key, label, type, options] = def;
  const val = f.fields[key] || "";
  const save = (v) => debounce("f-" + key, () => api("PUT", "fiches/" + f.id, { fields: { [key]: v } }).then(() => toast("Enregistré")));
  let input;
  if (type === "select") input = h("select", { onchange: (e) => save(e.target.value) }, options.map((o) => h("option", { value: o, selected: o === val }, o || "—")));
  else if (type === "textarea") input = h("textarea", { rows: 3, oninput: (e) => save(e.target.value) }, val);
  else input = h("input", { type: type || "text", value: val, oninput: (e) => save(e.target.value) });
  return h("label", { class: "field", style: type === "textarea" ? "grid-column:1/-1" : null }, h("span", {}, label), input);
}

function mediaCard(f, m, rerender) {
  const owner = f.id;
  const types = MEDIA_TYPES[f.kind];
  return h("div", { class: "media" },
    h("button", { class: "thumb", type: "button", "aria-label": "Ouvrir " + (m.name || "l'image"),
      "data-media": m.id, onclick: () => openViewer(owner, m, f, rerender) }),
    h("button", { class: "star" + (m.star ? " on" : ""), type: "button", "aria-label": m.star ? "Retirer de ma sélection" : "Ajouter à ma sélection",
      onclick: async () => { await api("PUT", "media/" + owner + "/" + m.id, { star: !m.star }); rerender(); } }, m.star ? "★" : "☆"),
    h("select", { "aria-label": "Type de l'image", onchange: async (e) => { await api("PUT", "media/" + owner + "/" + m.id, { type: e.target.value }); rerender(); } },
      types.map((t) => h("option", { value: t, selected: t === m.type }, TYPE_LABELS[t]))),
    h("div", { class: "status" }, ocrStatus(m)));
}

function ocrStatus(m) {
  return { "en-attente": "Lecture du texte…", fait: "Texte lu", vide: "Pas de texte trouvé", erreur: "Lecture impossible" }[m.ocr_status] || "";
}

function openViewer(owner, m, fiche, rerender) {
  const ta = h("textarea", { class: "big", "aria-label": "Texte lu dans l'image" }, m.ocr || "");
  ta.addEventListener("input", () => debounce("ocr-" + m.id, () => api("PUT", "media/" + owner + "/" + m.id, { ocr: ta.value }).then(() => toast("Texte enregistré"))));
  const close = () => { viewer.hidden = true; viewer.replaceChildren(); document.removeEventListener("keydown", onKey); if (rerender) rerender(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  const pageInput = fiche && fiche.kind === "livre" ? h("label", { class: "field" }, h("span", {}, "Page"),
    h("input", { value: m.page || "", oninput: (e) => debounce("p-" + m.id, () => api("PUT", "media/" + owner + "/" + m.id, { page: e.target.value })) })) : null;
  viewer.replaceChildren(
    h("div", { class: "imgbox", onclick: (e) => { if (e.target === e.currentTarget) close(); } }, h("img", { "data-img": m.id, alt: m.name || "" })),
    h("div", { class: "side" },
      h("div", { class: "row between" }, h("span", { class: "label" }, TYPE_LABELS[m.type] || "Image"), h("button", { class: "btn", type: "button", onclick: close }, "Fermer")),
      pageInput,
      h("div", { class: "label" }, "Texte lu dans l'image"),
      m.ocr_status === "erreur" ? h("div", { class: "note" }, m.ocr_error || "Lecture impossible") : null,
      ta,
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", onclick: () => copyText(ta.value) }, "Copier le texte"),
        h("button", { class: "btn", type: "button", onclick: () => downloadOriginal(m) }, "Enregistrer l'original"),
        h("button", { class: "btn ghost", type: "button", onclick: async () => { await api("POST", "media/" + owner + "/" + m.id + "/relire"); toast("Nouvelle lecture lancée"); close(); } }, "Relire")),
      h("button", { class: "btn danger", type: "button", onclick: async () => {
        if (!confirm("Mettre cette image à la corbeille ? (dossier « corbeille » de tes données)")) return;
        await api("DELETE", "media/" + owner + "/" + m.id); close();
      } }, "Mettre à la corbeille")));
  viewer.hidden = false;
}

let ficheTab = {};

async function viewFiche(id) {
  setTab("archive");
  let f;
  try { f = await api("GET", "fiches/" + id); }
  catch (e) { app.replaceChildren(h("div", { class: "empty" }, "Fiche introuvable.")); return; }
  const rerender = () => { if (location.hash === "#/fiche/" + id && viewer.hidden) viewFiche(id); };
  const kind = f.kind;
  const save = (data) => api("PUT", "fiches/" + id, data).then(() => toast("Enregistré"));
  const title = h("input", { class: "title-input", value: f.title, "aria-label": "Titre",
    oninput: (e) => debounce("title", () => save({ title: e.target.value })) });
  const status = h("div", { class: "seg" }, STATUS[kind].map(([k, label]) =>
    h("button", { type: "button", class: k === f.status ? "on" : "", onclick: async () => { await save({ status: k }); viewFiche(id); } }, label)));
  const upload = (type) => dropZone(kind === "expo" ? "Glisse ici les photos de l'expo (vues, œuvres, cartels, livret)" : "Glisse ici les photos de pages",
    (files) => uploadFiles(files, (file) => "fiches/" + id + "/media?name=" + encodeURIComponent(file.name) + "&type=" + type, rerender));
  const people = kind === "expo"
    ? (f.fields.artistes || "").split(/[,;\n]/).concat((f.fields.commissaires || "").split(/[,;\n]/))
    : (f.fields.auteur || "").split(/[,;\n]/);
  const chips = h("div", { class: "chips" }, people.map((p) => p.trim()).filter(Boolean).map((p) => h("a", { class: "chip", href: "#/personne/" + encodeURIComponent(p) }, p)));

  let body;
  if (kind === "expo") {
    const tab = ficheTab[id] || "medias";
    const tabs = h("div", { class: "seg" }, [["medias", "Médias · " + f.media.length], ["notes", "Notes de visite"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    if (tab === "notes") {
      body = [tabs, notesArea(f, "notes", "Impressions, idées, liens…")];
    } else {
      const starred = f.media.filter((m) => m.star);
      const sections = MEDIA_TYPES.expo.map((t) => {
        const items = f.media.filter((m) => m.type === t);
        if (!items.length) return null;
        return h("div", { class: "stack", style: "gap:8px" }, h("div", { class: "label" }, TYPE_LABELS[t] + " · " + items.length),
          h("div", { class: "mgrid" }, items.map((m) => mediaCard(f, m, rerender))));
      });
      body = [tabs,
        starred.length ? h("div", { class: "selection stack", style: "gap:8px" }, h("div", { class: "label", style: "color:var(--accent)" }, "Ma sélection · " + starred.length),
          h("div", { class: "mgrid" }, starred.map((m) => mediaCard(f, m, rerender)))) : null,
        upload("autre"),
        h("div", { class: "quiet small" }, "Chaque photo arrive dans « Autres » : choisis son type sous la vignette. L'étoile l'ajoute à ta sélection."),
        sections];
    }
  } else {
    const tab = ficheTab[id] || "extraits";
    const pages = f.media.filter((m) => m.type !== "couverture").sort((a, b) => (parseInt(a.page, 10) || 1e9) - (parseInt(b.page, 10) || 1e9));
    const tabs = h("div", { class: "seg" }, [["extraits", "Extraits · " + pages.length], ["critique", "Critique"], ["notes", "Notes de lecture"]].map(([k, l]) =>
      h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { ficheTab[id] = k; viewFiche(id); } }, l)));
    if (tab === "critique") body = [tabs, notesArea(f, "critique", "Ton avis en quelques lignes…")];
    else if (tab === "notes") body = [tabs, notesArea(f, "notes", "Résumés, réflexions, liens avec d'autres lectures…")];
    else body = [tabs, upload("page"),
      pages.length ? pages.map((m) => h("div", { class: "card extrait" },
        h("button", { class: "thumb", type: "button", "aria-label": "Ouvrir la page", "data-media": m.id, onclick: () => openViewer(id, m, f, rerender) }),
        h("div", { class: "stack", style: "gap:8px;flex:1;min-width:0" },
          h("div", { class: "row between" }, h("strong", {}, m.page ? "Page " + m.page : "Page ?"), h("span", { class: "status" }, ocrStatus(m))),
          h("pre", {}, (m.ocr || "").slice(0, 600) + ((m.ocr || "").length > 600 ? "…" : "")),
          h("div", { class: "row" },
            h("button", { class: "btn ghost", type: "button", onclick: () => copyText(m.ocr || "") }, "Copier le texte"),
            h("button", { class: "btn ghost", type: "button", onclick: () => downloadOriginal(m) }, "Enregistrer l'image"),
            h("button", { class: "btn ghost", type: "button", onclick: () => openViewer(id, m, f, rerender) }, "Ouvrir"))))) :
        h("div", { class: "empty card" }, "Ajoute les photos des pages qui t'ont marquée.")];
  }

  const fieldsDefs = kind === "expo" ? EXPO_FIELDS : LIVRE_FIELDS;
  app.replaceChildren(h("div", { class: "stack" },
    h("a", { href: kind === "expo" ? "#/expos" : "#/livres" }, kind === "expo" ? "‹ Expositions" : "‹ Bibliothèque"),
    h("div", { class: "stack", style: "gap:8px" }, title,
      h("div", { class: "row" }, status, kind === "expo" && f.status === "a-voir" ? endBadge(f.fields.fin) : null,
        h("span", { class: "quiet small", style: "font-family:ui-monospace,Menlo,monospace" }, f.label))),
    chips,
    h("details", { class: "card", open: !f.fields[kind === "expo" ? "ville" : "auteur"] },
      h("summary", { style: "cursor:pointer;font-weight:600" }, "Informations"),
      h("div", { class: "fields", style: "margin-top:12px" }, fieldsDefs.map((d) => fieldInput(f, d)))),
    body,
    h("div", { style: "margin-top:24px" }, h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("Mettre toute cette fiche à la corbeille ?")) return;
      await api("DELETE", "fiches/" + id); location.hash = kind === "expo" ? "#/expos" : "#/livres";
    } }, "Mettre la fiche à la corbeille"))));
  pollIfPending(f.media, rerender);
}

function notesArea(f, key, placeholder) {
  const ta = h("textarea", { class: "big", placeholder, "aria-label": placeholder }, f[key] || "");
  ta.addEventListener("input", () => debounce(key + f.id, () => api("PUT", "fiches/" + f.id, { [key]: ta.value }).then(() => toast("Enregistré"))));
  return ta;
}

async function viewInbox() {
  setTab("capture");
  const [items, fiches] = await Promise.all([api("GET", "inbox"), api("GET", "fiches")]);
  const rerender = () => { if (location.hash === "#/a-ranger" && viewer.hidden) viewInbox(); };
  const sorted = fiches.slice().sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  const row = (m) => {
    const pick = h("select", { "aria-label": "Fiche de destination" },
      h("option", { value: "" }, "Choisir une fiche…"),
      h("optgroup", { label: "Expositions" }, sorted.filter((f) => f.kind === "expo").map((f) => h("option", { value: f.id }, f.title))),
      h("optgroup", { label: "Bibliothèque" }, sorted.filter((f) => f.kind === "livre").map((f) => h("option", { value: f.id }, f.title))));
    const type = h("select", { "aria-label": "Type de l'image" });
    const fillTypes = () => {
      const f = fiches.find((x) => x.id === pick.value);
      const types = f ? MEDIA_TYPES[f.kind] : ["vue", "oeuvre", "cartel", "texte-salle", "livret", "page", "couverture", "autre"];
      type.replaceChildren(...types.map((t) => h("option", { value: t }, TYPE_LABELS[t])));
      if (f && f.kind === "livre") type.value = "page";
    };
    pick.addEventListener("change", fillTypes); fillTypes();
    return h("div", { class: "card row", style: "align-items:flex-start;gap:14px" },
      h("button", { class: "thumb", type: "button", "aria-label": "Ouvrir l'image", style: "width:96px;border:0;padding:0", "data-media": m.id, onclick: () => openViewer("inbox", m, null, rerender) }),
      h("div", { class: "stack", style: "gap:8px;flex:1;min-width:220px" },
        h("div", { class: "quiet small" }, (m.name || "") + " · " + ocrStatus(m)),
        h("div", { class: "small", style: "font-family:var(--serif);white-space:pre-wrap;max-height:4.8em;overflow:hidden" }, (m.ocr || "").slice(0, 240)),
        h("div", { class: "row" }, pick, type,
          h("button", { class: "btn primary", type: "button", onclick: async () => {
            if (!pick.value) { toast("Choisis d'abord une fiche"); return; }
            await api("POST", "inbox/" + m.id + "/ranger", { fiche: pick.value, type: type.value });
            toast("Rangé"); rerender(); refreshInboxCount();
          } }, "Ranger"))));
  };
  app.replaceChildren(h("div", { class: "stack" },
    h("div", {}, h("h1", {}, "À ranger"), h("div", { class: "quiet" }, "Dépose tes photos sans réfléchir, range-les ensuite.")),
    dropZone("Glisse ici des photos (pages, cartels, vues…)", (files) => uploadFiles(files, (file) => "inbox?name=" + encodeURIComponent(file.name), () => { rerender(); refreshInboxCount(); })),
    fiches.length ? null : h("div", { class: "note" }, "Crée d'abord une fiche (exposition ou ouvrage) dans l'Archive pour pouvoir y ranger tes photos."),
    items.length ? items.map(row) : h("div", { class: "empty" }, "Tout est rangé.")));
  pollIfPending(items, rerender);
}

async function viewPeople() {
  setTab("archive");
  const people = await api("GET", "personnes");
  app.replaceChildren(h("div", { class: "stack" }, h("a", { href: "#/" }, "‹ Archive"), h("h1", {}, "Personnes"),
    h("div", { class: "quiet small" }, "Les noms viennent des champs Artistes, Commissaires et Auteur de tes fiches."),
    people.length ? h("div", { class: "list" }, people.map((p) => h("a", { class: "item", href: "#/personne/" + encodeURIComponent(p.name) },
      h("div", { class: "grow" }, h("div", { class: "t" }, p.name)), h("span", { class: "badge" }, p.fiches.length + " fiche" + (p.fiches.length > 1 ? "s" : "")))))
      : h("div", { class: "empty card" }, "Personne pour l'instant.")));
}

async function viewPerson(name) {
  setTab("archive");
  const people = await api("GET", "personnes");
  const p = people.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const roles = { artiste: "Vu·e en exposition", commissaire: "Commissariat", auteur: "Livres" };
  const groups = {};
  (p ? p.fiches : []).forEach((f) => (groups[f.role] = groups[f.role] || []).push(f));
  app.replaceChildren(h("div", { class: "stack" }, h("a", { href: "#/personnes" }, "‹ Personnes"), h("h1", {}, name),
    Object.keys(groups).length ? Object.entries(groups).map(([role, list]) => h("div", {}, h("div", { class: "label" }, roles[role] + " · " + list.length),
      h("div", { class: "list" }, list.map((f) => h("a", { class: "item", href: "#/fiche/" + f.id },
        h("div", { class: "grow t" }, f.title), h("span", { class: "badge" }, statusLabel(f.kind, f.status)))))))
      : h("div", { class: "empty card" }, "Aucune fiche ne mentionne ce nom.")));
}

// ---------- navigation ----------

async function route() {
  clearTimeout(pollTimer);
  const hash = location.hash.replace(/^#\/?/, "");
  const [page, arg] = hash.split("/");
  try {
    if (page === "expos") await viewList("expo");
    else if (page === "livres") await viewList("livre");
    else if (page === "fiche" && arg) await viewFiche(arg);
    else if (page === "a-ranger") await viewInbox();
    else if (page === "personnes") await viewPeople();
    else if (page === "personne" && arg) await viewPerson(decodeURIComponent(arg));
    else if (page === "reglages") await viewSettings();
    else await viewArchive();
  } catch (e) {
    app.replaceChildren(h("div", { class: "note" }, "Un problème est survenu : " + e.message));
  }
  refreshInboxCount();
}

async function viewSettings() {
  setTab("");
  const etat = await api("GET", "etat");
  let est = null;
  try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { /* ignoré */ }
  const mo = (n) => (n / 1048576).toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " Mo";
  const bar = h("div", { class: "progress", hidden: true }, h("div", {}));
  const restoreInput = h("input", { type: "file", accept: ".zip,application/zip", hidden: true, onchange: async () => {
    const file = restoreInput.files[0]; restoreInput.value = "";
    if (!file) return;
    try { const n = await restoreBackup(file); toast(n + " fiche(s) restaurée(s)"); await resumePendingOcr(); }
    catch (e) { toast(e.message); }
  } });
  app.replaceChildren(h("div", { class: "stack" },
    h("h1", {}, "Sauvegarde"),
    h("div", { class: "card stack", style: "gap:8px" },
      h("div", {}, "Tes fiches et tes photos sont enregistrées dans cette app, sur cet appareil uniquement. Rien n'est envoyé sur internet."),
      est ? h("div", { class: "quiet small" }, "Espace utilisé : " + mo(est.usage || 0) + (est.quota ? " sur " + mo(est.quota) + " disponibles pour l'app" : "")) : null,
      h("div", { class: "quiet small" }, etat.persisted ? "Stockage permanent accordé par iOS." : "Stockage permanent pas encore accordé par iOS : ajoute l'app à l'écran d'accueil et fais des sauvegardes régulières.")),
    h("div", { class: "card stack", style: "gap:10px" },
      h("div", { class: "t" }, "Sauvegarder toute l'archive"),
      h("div", { class: "quiet small" }, "Crée un fichier .zip avec toutes tes fiches, les textes lus et les photos originales. Sur iPhone, choisis « Enregistrer dans Fichiers » (iCloud Drive ou l'iPhone)."),
      bar,
      h("button", { class: "btn primary", type: "button", onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true; bar.hidden = false;
        try {
          const zip = await buildBackup((p) => { bar.firstChild.style.width = Math.round(p * 100) + "%"; });
          const name = "archive-vivante-" + new Date().toISOString().slice(0, 10) + ".zip";
          const file = new File([zip], name, { type: "application/zip" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file] }); } catch (err) { if (err.name !== "AbortError") throw err; }
          } else {
            const a = h("a", { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove();
          }
        } catch (err) { toast(err.message); }
        finally { btn.disabled = false; bar.hidden = true; }
      } }, "Créer la sauvegarde")),
    h("div", { class: "card stack", style: "gap:10px" },
      h("div", { class: "t" }, "Restaurer une sauvegarde"),
      h("div", { class: "quiet small" }, "Ajoute les fiches d'un fichier de sauvegarde. Les fiches déjà présentes ne sont pas dupliquées."),
      h("button", { class: "btn", type: "button", onclick: () => restoreInput.click() }, "Choisir un fichier .zip"), restoreInput)));
}

window.addEventListener("hashchange", () => { window.scrollTo(0, 0); route(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
requestPersistence();
resumePendingOcr();
route();
