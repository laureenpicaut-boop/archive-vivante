"use strict";
// Archive vivante (iPhone) : stockage local et traitements.
// Tout reste dans le navigateur de l'appareil (IndexedDB). Aucune requête réseau
// n'emporte tes données : la lecture du texte (Tesseract) et des PDF (pdf.js) tourne sur le téléphone.

const DB_NAME = "archive-vivante";
// projets & recherches : tâches, dossiers (sections d'Écritures, projets de Curating), notes et textes, sites (Call)
const PR_STORES = ["taches", "dossiers", "notes", "sites", "citations", "artistes", "journal"];
const DB_VERSION = 4;
let dbPromise;

function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("fiches")) db.createObjectStore("fiches", { keyPath: "id" });
        if (!db.objectStoreNames.contains("inbox")) db.createObjectStore("inbox", { keyPath: "id" });
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs");
        if (!db.objectStoreNames.contains("letterboxd")) db.createObjectStore("letterboxd", { keyPath: "key" });
        for (const st of PR_STORES) if (!db.objectStoreNames.contains(st)) db.createObjectStore(st, { keyPath: "id" });
      };
      req.onsuccess = () => {
        const db = req.result;
        // Si une nouvelle version de l'app doit agrandir la base, cette page-ci la libère.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(stores, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let result;
    Promise.resolve(fn(t)).then((r) => { result = r; }, reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("transaction annulée"));
  });
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAll = (store) => tx([store], "readonly", (t) => reqP(t.objectStore(store).getAll()));
const getOne = (store, key) => tx([store], "readonly", (t) => reqP(t.objectStore(store).get(key)));
const putOne = (store, value, key) => tx([store], "readwrite", (t) => { t.objectStore(store).put(value, key); });
const delOne = (store, key) => tx([store], "readwrite", (t) => { t.objectStore(store).delete(key); });
const clearStore = (store) => tx([store], "readwrite", (t) => { t.objectStore(store).clear(); });

function newId() {
  const a = new Uint8Array(6); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
const nowIso = () => new Date().toISOString().slice(0, 19);
const todayIso = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// ---------- les rubriques ----------
// statuses : [clé, libellé sur la fiche, libellé dans la liste]

const KINDS = {
  expo: { one: "Exposition", many: "Expositions", newLabel: "Nouvelle expo", placeholder: "Titre de l'exposition",
    statuses: [["a-voir", "À voir", "À voir"], ["vue", "Vue", "Vues"]],
    media: ["vue", "oeuvre", "cartel", "texte-salle", "livret", "catalogue", "autre"] },
  livre: { one: "Livre", many: "Livres", newLabel: "Nouveau livre", placeholder: "Titre du livre",
    statuses: [["a-lire", "À lire", "À lire"], ["en-cours", "En cours", "En cours"], ["lu", "Lu", "Lus"]],
    media: ["page", "fiche-lecture", "couverture", "autre"] },
  podcast: { one: "Podcast", many: "Podcasts", newLabel: "Nouveau podcast", placeholder: "Titre de l'épisode ou de l'émission",
    statuses: [["a-ecouter", "À écouter", "À écouter"], ["en-cours", "En cours", "En cours"], ["ecoute", "Écouté", "Écoutés"]],
    media: ["couverture", "capture", "autre"] },
  film: { one: "Film", many: "Films", newLabel: "Nouveau film", placeholder: "Titre du film",
    statuses: [["a-voir", "À voir", "À voir"], ["vu", "Vu", "Vus"]],
    media: ["affiche", "capture", "autre"] },
  serie: { one: "Série", many: "Séries", newLabel: "Nouvelle série", placeholder: "Titre de la série",
    statuses: [["a-voir", "À voir", "À voir"], ["en-cours", "En cours", "En cours"], ["vu", "Vue", "Vues"]],
    media: ["affiche", "capture", "autre"] },
  doc: { one: "Documentaire", many: "Documentaires", newLabel: "Nouveau documentaire", placeholder: "Titre du documentaire",
    statuses: [["a-voir", "À voir", "À voir"], ["vu", "Vu", "Vus"]],
    media: ["affiche", "capture", "autre"] },
  spectacle: { one: "Spectacle", many: "Arts vivants", newLabel: "Nouveau spectacle", placeholder: "Titre du spectacle ou de la performance",
    statuses: [["a-voir", "À voir", "À voir"], ["vu", "Vu", "Vus"]],
    media: ["photo", "programme", "captation", "autre"] },
  musique: { one: "Artiste", many: "Musique", newLabel: "Nouvel artiste", placeholder: "Prénom et nom de l'artiste",
    statuses: [], media: ["photo", "pochette", "autre"] },
};
const BIBLIO_KINDS = ["livre", "podcast", "film", "serie", "doc", "musique"];

// ---------- préférences (sur cet appareil) ----------

const PREF_DEFAULTS = { theme: "beige", accent: "bleu", font: "systeme", size: "normale", quality: "allegee", lastBackup: "", veilleVue: "" };
function getPref(k) { try { return localStorage.getItem("av-" + k) || PREF_DEFAULTS[k]; } catch (e) { return PREF_DEFAULTS[k]; } }
function setPref(k, v) { try { localStorage.setItem("av-" + k, v); } catch (e) { /* ignoré */ } }

// ---------- photos et PDF ----------

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
const isImage = (file) => (file.type || "").startsWith("image/") || /\.(heic|heif|jpe?g|png|tiff?|webp|gif)$/i.test(file.name || "");

async function canvasToJpeg(c, q) {
  return new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", q || 0.8));
}

async function makeDisplayCopy(file) {
  // Version allégée (2000 px max, JPEG) pour l'affichage et la lecture du texte.
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return (await canvasToJpeg(c, 0.8)) || file;
  } catch (e) {
    return file; // format non décodable ici : on garde le fichier tel quel
  }
}

let pdfjsPromise;
function loadPdfjs() {
  if (!pdfjsPromise) {
    const base = new URL("./vendor/pdfjs/", location.href).href;
    pdfjsPromise = import(base + "pdf.min.mjs").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
      return { lib, base };
    });
  }
  return pdfjsPromise;
}

// Lit un PDF sur l'appareil : image de la première page + texte de toutes les pages.
async function readPdf(file) {
  const { lib, base } = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({ data, standardFontDataUrl: base + "standard_fonts/", cMapUrl: base + "cmaps/",
    cMapPacked: true, wasmUrl: base + "wasm/", isEvalSupported: false });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 1600 / Math.max(v1.width, v1.height)) });
    const c = document.createElement("canvas");
    c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
    const thumbBlob = await canvasToJpeg(c, 0.82);
    const texts = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const tc = await p.getTextContent();
      const t = tc.items.map((it) => (it.str || "") + (it.hasEOL ? "\n" : "")).join("").replace(/[ \t]+\n/g, "\n").trim();
      if (t) texts.push(t);
    }
    return { thumb: thumbBlob, text: texts.join("\n\n"), pages: doc.numPages };
  } finally {
    task.destroy();
  }
}

// Range un fichier dans la base. Photo : version allégée seule, ou original + allégée selon le réglage.
async function storeFile(file) {
  const id = newId();
  const base = { id, name: (file.name || "fichier").slice(0, 200), size: file.size, type: "autre",
    ocr: "", ocr_status: "en-attente", star: false, page: "", added: nowIso() };
  if (isPdf(file)) {
    await putOne("blobs", file, id + ":o");
    const m = Object.assign(base, { kind: "pdf", mime: "application/pdf" });
    try {
      const r = await readPdf(file);
      if (r.thumb) await putOne("blobs", r.thumb, id + ":d");
      m.pages = r.pages;
      if (r.text) { m.ocr = r.text; m.ocr_status = "fait"; m.ocr_source = "pdf"; }
      // PDF sans texte (scan) : on lit l'image de la première page.
    } catch (e) {
      m.ocr_status = "erreur"; m.ocr_error = "PDF illisible ici : " + ((e && e.message) || e);
    }
    return m;
  }
  const display = await makeDisplayCopy(file);
  const keepOriginal = getPref("quality") === "originale" || display === file;
  if (keepOriginal) await putOne("blobs", file, id + ":o");
  if (display !== file) await putOne("blobs", display, id + ":d");
  const m = Object.assign(base, { kind: "image", mime: keepOriginal ? (file.type || "image/jpeg") : "image/jpeg",
    hasOriginal: keepOriginal });
  if (!keepOriginal) { m.name = m.name.replace(/\.[a-z0-9]{1,5}$/i, "") + ".jpg"; m.size = display.size; }
  return m;
}

const urlCache = new Map();
async function getBlob(mediaId, variant) {
  if (variant === "original") return (await getOne("blobs", mediaId + ":o")) || getOne("blobs", mediaId + ":d");
  const d = await getOne("blobs", mediaId + ":d");
  if (d) return d;
  const o = await getOne("blobs", mediaId + ":o");
  return o && o.type !== "application/pdf" ? o : null;
}
async function blobUrl(mediaId, variant) {
  const key = mediaId + ":" + (variant === "original" ? "o" : "d");
  if (urlCache.has(key)) return urlCache.get(key);
  const blob = await getBlob(mediaId, variant);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

async function removeBlobs(mediaId) {
  for (const v of ["o", "d"]) {
    const k = mediaId + ":" + v;
    if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
    await delOne("blobs", k);
  }
}

// ---------- lecture du texte des images, une à la fois ----------

const ocrState = { worker: null, starting: null, queue: [], busy: false, error: null, progress: 0 };

async function ocrWorker() {
  if (ocrState.worker) return ocrState.worker;
  if (!ocrState.starting) {
    const base = new URL("./vendor/", location.href).href;
    ocrState.starting = Tesseract.createWorker(["fra", "eng"], 1, {
      workerPath: base + "worker.min.js",
      corePath: base + "core",
      langPath: base + "lang",
      workerBlobURL: false,
      gzip: true,
      logger: (m) => { if (m.status === "recognizing text") ocrState.progress = m.progress; },
    }).then((w) => { ocrState.worker = w; return w; });
  }
  return ocrState.starting;
}

function queueOcr(owner, mediaId) {
  if (!ocrState.queue.some((j) => j.mediaId === mediaId)) ocrState.queue.push({ owner, mediaId });
  runQueue();
}

async function runQueue() {
  if (ocrState.busy) return;
  ocrState.busy = true;
  try {
    while (ocrState.queue.length) {
      const job = ocrState.queue.shift();
      let text = null, err = null;
      try {
        const blob = await getBlob(job.mediaId, "display");
        if (!blob) { err = "image introuvable"; }
        else {
          const w = await ocrWorker();
          const res = await w.recognize(blob);
          text = (res.data.text || "").trim();
        }
      } catch (e) {
        err = String((e && e.message) || e);
        ocrState.error = err;
      }
      await serial(() => updateMediaAnywhere(job.mediaId, (m) => {
        if (err) { m.ocr_status = "erreur"; m.ocr_error = err; }
        else { m.ocr = text; m.ocr_status = text ? "fait" : "vide"; delete m.ocr_error; }
      }));
    }
  } finally {
    ocrState.busy = false; ocrState.progress = 0;
  }
}

// Les écritures dans la base passent l'une après l'autre : deux enregistrements simultanés ne s'écrasent plus.
let writeChain = Promise.resolve();
function serial(fn) {
  const p = writeChain.then(fn, fn);
  writeChain = p.catch(() => {});
  return p;
}

async function updateMediaAnywhere(mediaId, fn) {
  const inboxItem = await getOne("inbox", mediaId);
  if (inboxItem) { fn(inboxItem); await putOne("inbox", inboxItem); return; }
  for (const f of await getAll("fiches")) {
    const m = (f.media || []).find((x) => x.id === mediaId);
    if (m) { fn(m); f.updated = nowIso(); await putOne("fiches", f); return; }
  }
}

async function resumePendingOcr() {
  for (const m of await getAll("inbox")) if (m.ocr_status === "en-attente") queueOcr("inbox", m.id);
  for (const f of await getAll("fiches")) for (const m of f.media || []) if (m.ocr_status === "en-attente") queueOcr(f.id, m.id);
}

// ---------- repères ----------

// Lieu tapé : sans espaces en trop, première lettre en majuscule (« france  » devient « France »).
function canonPlace(v) { const t = (v || "").replace(/\s+/g, " ").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; }
function joinNames(list) { return list.map((s) => s.trim()).filter(Boolean).join(", "); }

function splitNames(v) { return (v || "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean); }
function slugPart(t) { return (t || "").replace(/[^\p{L}\p{N}\- ]/gu, "").trim().replace(/\s+/g, "-"); }
function expoYear(f) { const fld = f.fields || {}; return ((f.status === "vue" ? fld.visite : fld.fin || fld.debut) || "").slice(0, 4); }
function ficheLabel(f) {
  const fld = f.fields || {};
  let parts;
  if (f.kind === "livre") {
    const first = splitNames(fld.auteur)[0] || "";
    parts = [slugPart(first.split(" ").pop()).toUpperCase(), slugPart(f.title), slugPart(fld.annee)];
  } else if (f.kind === "expo") {
    parts = [slugPart(f.title), slugPart(fld.ville), slugPart(expoYear(f))];
  } else if (f.kind === "musique") {
    parts = [slugPart(f.title)];
  } else {
    parts = [slugPart(f.title), slugPart(fld.annee || (fld.date_vu || fld.date || "").slice(0, 4))];
  }
  return parts.filter(Boolean).join("_");
}

const DONE_STATUSES = ["vue", "vu", "lu", "ecoute"];
const PEOPLE_CATS = [["artiste", "Artistes"], ["commissaire", "Commissaires"], ["auteur", "Auteurs"], ["musicien", "Artistes musicaux"],
  ["acteur", "Acteurs et actrices"], ["realisation", "Réalisation"], ["invite", "Invités de podcasts"], ["creuser", "À creuser"], ["envisager", "À envisager"], ["contacter", "À contacter"]];

function peopleIndex(fiches, extra) {
  const idx = {};
  const addRole = (name, role, ref) => {
    const p = idx[fold(name)] = idx[fold(name)] || { name, cats: [], fiches: [] };
    if (!p.cats.includes(role)) p.cats.push(role);
    p.fiches.push(Object.assign({ role }, ref));
  };
  for (const [name, role, ref] of extra || []) addRole(name, role, ref);
  for (const f of fiches) {
    const fld = f.fields || {};
    let roles = [];
    if (f.kind === "livre") roles = splitNames(fld.auteur).map((n) => [n, "auteur"]);
    else if (f.kind === "expo") roles = splitNames(fld.artistes).map((n) => [n, "artiste"]).concat(splitNames(fld.commissaires).map((n) => [n, "commissaire"]));
    else if (f.kind === "musique" && f.title.trim()) roles = [[f.title.trim(), "musicien"]];
    else if (f.kind === "spectacle") roles = splitNames(fld.artistes).concat(splitNames(fld.mise_en_scene)).map((n) => [n, "artiste"]);
    else if (f.kind === "film" || f.kind === "serie" || f.kind === "doc") roles = splitNames(f.kind === "serie" ? fld.createur : fld.realisateur).map((n) => [n, "realisation"])
      .concat(splitNames(fld.acteurs).map((n) => [n, "acteur"]));
    else if (f.kind === "podcast") roles = splitNames(fld.invites).map((n) => [n, "invite"]);
    for (const [name, role] of roles) addRole(name, role, { id: f.id, title: f.title, kind: f.kind, status: f.status, href: "#/fiche/" + f.id });
  }
  return Object.values(idx).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// Recherche sans tenir compte des majuscules ni des accents.
function fold(t) { return (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

function summary(f) {
  const media = f.media || [];
  const cover = media.find((m) => m.star && ["couverture", "affiche"].includes(m.type)) ||
    media.find((m) => ["couverture", "affiche", "pochette", "photo", "vue"].includes(m.type)) || media[0];
  let search = [f.title, Object.entries(f.fields || {}).filter(([k]) => !["veille", "visuel", "veille_complete", "lieu_type", "source"].includes(k)).map(([, v]) => v).join(" "), f.notes, f.critique, media.map((m) => m.ocr || "").join(" ")]
    .join(" ");
  search = fold(search);
  return { id: f.id, kind: f.kind, title: f.title, status: f.status, fields: f.fields || {}, count: media.length,
    label: ficheLabel(f), cover: cover ? cover.id : null, updated: f.updated || "", search };
}

// ---------- « api » locale ----------

async function loadFiche(id) {
  const f = await getOne("fiches", id);
  if (!f) throw new Error("introuvable");
  return f;
}
async function saveFiche(f) { f.updated = nowIso(); await putOne("fiches", f); return f; }

function needsOcr(m) { return m.ocr_status === "en-attente"; }

async function api(method, path, body, raw) {
  const [p, query] = path.split("?");
  const qs = new URLSearchParams(query || "");
  const r = p.split("/").filter(Boolean);
  if (method === "GET") {
    if (p === "fiches") return (await getAll("fiches")).map((f) => Object.assign(summary(f), { created: f.created || "" }));
    if (r[0] === "fiches" && r.length === 2) { const f = await loadFiche(r[1]); f.label = ficheLabel(f); return f; }
    if (p === "inbox") return (await getAll("inbox")).sort((a, b) => a.added.localeCompare(b.added));
    if (p === "personnes") {
      // Les noms viennent des fiches, des artistes à creuser ou à envisager (projets & recherches) et des artistes à contacter.
      const [fiches, artistes, taches, dossiers] = await Promise.all(["fiches", "artistes", "taches", "dossiers"].map(getAll));
      const dname = Object.fromEntries(dossiers.map((d) => [d.id, d.name]));
      const extra = artistes.filter((a) => a.name).map((a) => a.status === "envisager"
        ? [a.name, "envisager", { title: dname[a.dossier] || "Dossier", href: "#/dossier/" + a.dossier }]
        : [a.name, "creuser", { title: "Artistes à creuser", href: "#/creuser" }])
        .concat(taches.filter((t) => t.cat === "contacter" && t.text).map((t) => [t.text, "contacter", { title: t.done ? "Rencontres : contacté" : "Rencontres : à contacter", href: "#/rencontres" }]));
      // L'annuaire ne garde que ce qui a été vu, lu ou écouté : pas les listes « à voir », « à lire », « à écouter », ni « en cours ».
      // « personnes?tout=1 » garde tout, pour les suggestions de noms et la page d'une personne.
      const done = qs.get("tout") === "1" ? fiches : fiches.filter((f) => !KINDS[f.kind] || !KINDS[f.kind].statuses.length || DONE_STATUSES.includes(f.status));
      return peopleIndex(done, extra);
    }
    if (p === "etat") return { ocr_error: ocrState.error, persisted: navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null };
    throw new Error("action inconnue : " + method + " " + path);
  }
  // Le fichier est enregistré d'abord ; la fiche n'est relue qu'ensuite, au moment de l'écrire.
  const stored = method === "POST" && raw && ((r[0] === "fiches" && r[2] === "media") || p === "inbox") ? await storeFile(raw) : null;
  return serial(() => apiWrite(method, path, p, r, qs, body, stored));
}

async function apiWrite(method, path, p, r, qs, body, stored) {
  if (method === "POST") {
    if (p === "fiches") {
      const def = KINDS[body.kind];
      if (!def) throw new Error("type de fiche inconnu");
      const f = { id: newId(), kind: body.kind, title: (body.title || "Sans titre").slice(0, 300),
        status: def.statuses.some(([k]) => k === body.status) ? body.status : (def.statuses.length ? def.statuses[0][0] : ""), fields: Object.assign({}, body.fields || {}),
        themes: [], notes: "", critique: "", media: [], created: nowIso() };
      for (const k of ["pays", "ville"]) if (typeof f.fields[k] === "string") f.fields[k] = canonPlace(f.fields[k]);
      return saveFiche(f);
    }
    if (r[0] === "fiches" && r[2] === "media") {
      const f = await loadFiche(r[1]);
      const m = stored;
      const wanted = qs.get("type") || "autre";
      m.type = m.kind === "pdf" && f.kind === "expo" && wanted === "autre" ? "livret" : KINDS[f.kind].media.includes(wanted) ? wanted : "autre";
      f.media.push(m); await saveFiche(f); if (needsOcr(m)) queueOcr(f.id, m.id);
      return m;
    }
    if (p === "inbox") {
      const m = stored;
      await putOne("inbox", m); if (needsOcr(m)) queueOcr("inbox", m.id);
      return m;
    }
    if (r[0] === "inbox" && r[2] === "ranger") {
      const m = await getOne("inbox", r[1]);
      if (!m) throw new Error("introuvable");
      const f = await loadFiche(body.fiche);
      m.type = KINDS[f.kind].media.includes(body.type) ? body.type : "autre";
      f.media.push(m); await saveFiche(f); await delOne("inbox", m.id);
      return f;
    }
    if (r[0] === "media" && r[3] === "relire") {
      await updateMediaAnywhere(r[2], (m) => { m.ocr_status = "en-attente"; delete m.ocr_source; });
      queueOcr(r[1], r[2]);
      return { ok: true };
    }
  }
  if (method === "PUT") {
    if (r[0] === "fiches" && r.length === 2) {
      const f = await loadFiche(r[1]);
      for (const k of ["title", "status", "notes", "critique"]) if (typeof body[k] === "string") f[k] = body[k];
      if (body.fields) {
        Object.assign(f.fields, body.fields);
        for (const k of ["pays", "ville"]) if (typeof body.fields[k] === "string") f.fields[k] = canonPlace(body.fields[k]);
      }
      return saveFiche(f);
    }
    if (r[0] === "media") {
      let out;
      await updateMediaAnywhere(r[2], (m) => {
        for (const k of ["type", "page", "ocr", "artist", "cartel"]) if (typeof body[k] === "string") m[k] = body[k];
        if ("star" in body) m.star = !!body.star;
        out = m;
      });
      return out;
    }
  }
  if (method === "DELETE") {
    if (r[0] === "media") {
      if (r[1] === "inbox") await delOne("inbox", r[2]);
      else { const f = await loadFiche(r[1]); f.media = f.media.filter((m) => m.id !== r[2]); await saveFiche(f); }
      await removeBlobs(r[2]);
      return { ok: true };
    }
    if (r[0] === "fiches" && r.length === 2) {
      const f = await loadFiche(r[1]);
      for (const m of f.media) await removeBlobs(m.id);
      await delOne("fiches", f.id);
      const lb = (await getAll("letterboxd")).filter((e) => e.fiche === f.id);
      for (const e of lb) { delete e.fiche; await putOne("letterboxd", e); }
      return { ok: true };
    }
  }
  throw new Error("action inconnue : " + method + " " + path);
}

// ---------- fichiers .zip ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// Lit la table d'un zip. Renvoie { nom: () => Promise<Blob> }. Gère les fichiers stockés et compressés (deflate).
async function readZip(file) {
  const dv = async (start, len) => new DataView(await file.slice(start, start + len).arrayBuffer());
  const tailLen = Math.min(file.size, 65557);
  const tail = await dv(file.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Ce fichier n'est pas un zip lisible.");
  const count = tail.getUint16(eocd + 10, true);
  let p = tail.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let n = 0; n < count; n++) {
    const hd = await dv(p, 46);
    if (hd.getUint32(0, true) !== 0x02014b50) throw new Error("Zip abîmé.");
    const method = hd.getUint16(10, true), size = hd.getUint32(20, true);
    const nameLen = hd.getUint16(28, true), extraLen = hd.getUint16(30, true), commLen = hd.getUint16(32, true);
    const localOff = hd.getUint32(42, true);
    const name = dec.decode(await file.slice(p + 46, p + 46 + nameLen).arrayBuffer());
    files[name] = async (mime) => {
      const lh = await dv(localOff, 30);
      const dataStart = localOff + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const chunk = file.slice(dataStart, dataStart + size);
      if (method === 0) return chunk.slice(0, chunk.size, mime || "");
      if (method === 8) {
        if (typeof DecompressionStream === "undefined") throw new Error("Ce téléphone ne sait pas ouvrir ce zip : mets à jour iOS, ou importe les fichiers .csv.");
        const out = await new Response(chunk.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
        return out.slice(0, out.size, mime || "");
      }
      throw new Error("Format de zip non pris en charge.");
    };
    p += 46 + nameLen + extraLen + commLen;
  }
  return files;
}

function extFor(m) {
  const fromName = /\.[a-z0-9]{1,5}$/i.exec(m.name || "");
  if (fromName) return fromName[0].toLowerCase();
  return ({ "image/jpeg": ".jpg", "image/png": ".png", "image/heic": ".heic", "application/pdf": ".pdf" })[m.mime] || ".jpg";
}

// ---------- sauvegarde ----------

async function buildBackup(onProgress) {
  const enc = new TextEncoder();
  const fiches = await getAll("fiches");
  const inbox = await getAll("inbox");
  const letterboxd = await getAll("letterboxd");
  const pr = {};
  for (const st of PR_STORES) pr[st] = await getAll(st);
  const entries = [{ name: "archive.json", data: new Blob([JSON.stringify({ version: 3, exported: nowIso(), fiches, inbox, letterboxd, projets: pr }, null, 2)]) }];
  const allMedia = inbox.concat(...fiches.map((f) => f.media || []), pr.notes.filter((n) => n.media).map((n) => n.media));
  for (const m of allMedia) {
    const o = await getOne("blobs", m.id + ":o");
    const d = await getOne("blobs", m.id + ":d");
    if (o) entries.push({ name: "photos/" + m.id + "-original" + extFor(m), data: o });
    if (d && (!o || m.kind === "pdf")) entries.push({ name: "photos/" + m.id + "-display.jpg", data: d });
  }
  const parts = [], central = [];
  let offset = 0, i = 0;
  for (const e of entries) {
    i += 1; if (onProgress) onProgress(i / entries.length);
    const bytes = new Uint8Array(await e.data.arrayBuffer());
    const nameBytes = enc.encode(e.name);
    const crc = crc32(bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint32(14, crc, true); local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true); local.setUint16(26, nameBytes.length, true);
    parts.push(local.buffer, nameBytes, e.data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true); cd.setUint32(20, bytes.length, true); cd.setUint32(24, bytes.length, true);
    cd.setUint16(28, nameBytes.length, true); cd.setUint32(42, offset, true);
    central.push(cd.buffer, nameBytes);
    offset += 30 + nameBytes.length + bytes.length;
    if (offset > 0xFFFFFFFF) throw new Error("Archive trop grosse pour un seul fichier (plus de 4 Go).");
  }
  const cdSize = central.reduce((s, x) => s + (x.byteLength || x.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob(parts.concat(central, [end.buffer]), { type: "application/zip" });
}

// Restaure une sauvegarde : ajoute les fiches absentes et remplace celles qui sont plus récentes dans la sauvegarde.
async function restoreBackup(file) {
  const files = await readZip(file);
  if (!files["archive.json"]) throw new Error("Ce fichier n'est pas une sauvegarde Archive vivante.");
  const data = JSON.parse(await (await files["archive.json"]()).text());
  let added = 0, updated = 0;
  const existing = new Map((await getAll("fiches")).map((f) => [f.id, f]));
  for (const f of data.fiches || []) {
    const cur = existing.get(f.id);
    if (cur && (cur.updated || "") >= (f.updated || "")) continue;
    if (cur) {
      const keep = new Set((f.media || []).map((m) => m.id));
      for (const m of cur.media || []) if (!keep.has(m.id)) await removeBlobs(m.id);
    }
    for (const m of f.media || []) await restoreMedia(m, files);
    await putOne("fiches", f);
    if (cur) updated += 1; else added += 1;
  }
  const inboxIds = new Set((await getAll("inbox")).map((m) => m.id));
  for (const m of data.inbox || []) { if (inboxIds.has(m.id)) continue; await restoreMedia(m, files); await putOne("inbox", m); }
  for (const e of data.letterboxd || []) { if (!(await getOne("letterboxd", e.key))) await putOne("letterboxd", e); }
  // Sur un téléphone neuf, l'app a déjà créé les sections proposées d'Écritures : on retire celles qui sont vides
  // quand la sauvegarde apporte une section du même nom, pour ne pas les avoir en double.
  const backupDossiers = (data.projets || {}).dossiers || [];
  if (backupDossiers.length) {
    const linked = new Set();
    for (const st of PR_STORES) for (const it of await getAll(st)) if (it.dossier) linked.add(it.dossier);
    for (const d of await getAll("dossiers")) {
      if (!d.seed || linked.has(d.id)) continue;
      if (backupDossiers.some((b) => b.id !== d.id && b.space === d.space && fold(b.name) === fold(d.name))) await delOne("dossiers", d.id);
    }
  }
  for (const st of PR_STORES) {
    for (const item of ((data.projets || {})[st] || [])) {
      const cur = await getOne(st, item.id);
      if (cur && (cur.updated || "") >= (item.updated || "")) continue;
      if (item.media) await restoreMedia(item.media, files);
      await putOne(st, item);
      if (cur) updated += 1; else added += 1;
    }
  }
  return { added, updated };
}

async function restoreMedia(m, files) {
  const oKey = Object.keys(files).find((k) => k.startsWith("photos/" + m.id + "-original"));
  const dKey = Object.keys(files).find((k) => k.startsWith("photos/" + m.id + "-display"));
  for (const k of ["o", "d"]) { const u = m.id + ":" + k; if (urlCache.has(u)) { URL.revokeObjectURL(urlCache.get(u)); urlCache.delete(u); } }
  if (oKey) await putOne("blobs", await files[oKey](m.mime || "image/jpeg"), m.id + ":o");
  if (dKey) await putOne("blobs", await files[dKey]("image/jpeg"), m.id + ":d");
  else if (oKey && m.kind !== "pdf") {
    const original = await getOne("blobs", m.id + ":o");
    const d = await makeDisplayCopy(original);
    if (d !== original) await putOne("blobs", d, m.id + ":d");
  }
}

// ---------- Letterboxd ----------

function parseCsv(text) {
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const head = (rows.shift() || []).map((x) => x.trim().replace(/^\uFEFF/, ""));
  return rows.filter((r) => r.some((x) => x.trim())).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] || ""])));
}

// Importe watchlist.csv et watched.csv (dans le zip d'export Letterboxd, ou choisis directement).
// Chaque import remplace le précédent, en gardant le lien vers les fiches déjà créées.
async function importLetterboxd(fileList) {
  const csv = {};
  for (const file of Array.from(fileList)) {
    if (/\.zip$/i.test(file.name) || file.type.includes("zip")) {
      const files = await readZip(file);
      for (const name of Object.keys(files)) {
        const base = name.split("/").pop().toLowerCase();
        if (base === "watchlist.csv" || base === "watched.csv") csv[base] = await (await files[name]()).text();
      }
    } else {
      const base = file.name.toLowerCase();
      if (base === "watchlist.csv" || base === "watched.csv") csv[base] = await file.text();
    }
  }
  if (!csv["watchlist.csv"] && !csv["watched.csv"]) throw new Error("Je ne trouve ni watchlist.csv ni watched.csv dans ce fichier.");
  const old = new Map((await getAll("letterboxd")).map((e) => [e.key, e]));
  const fresh = [];
  for (const [file, list] of [["watchlist.csv", "watchlist"], ["watched.csv", "watched"]]) {
    if (!csv[file]) { for (const e of old.values()) if (e.list === list) fresh.push(e); continue; }
    for (const row of parseCsv(csv[file])) {
      const uri = row["Letterboxd URI"] || "";
      const name = row["Name"] || "";
      if (!name) continue;
      const key = list + ":" + (uri || name + "-" + (row["Year"] || ""));
      const prev = old.get(key);
      fresh.push({ key, list, name, year: row["Year"] || "", date: row["Date"] || "", uri: /^https:\/\//.test(uri) ? uri : "",
        fiche: prev ? prev.fiche : undefined, imported: prev ? prev.imported : nowIso() });
    }
  }
  const newCount = fresh.filter((e) => !old.has(e.key)).length;
  await clearStore("letterboxd");
  for (const e of fresh) await putOne("letterboxd", e);
  return { total: fresh.length, added: newCount };
}

async function letterboxdToFiche(key) {
  const e = await getOne("letterboxd", key);
  if (!e) throw new Error("introuvable");
  if (e.fiche && (await getOne("fiches", e.fiche))) return e.fiche;
  const fields = { annee: e.year };
  if (e.list === "watched" && e.date) fields.date_vu = e.date;
  const f = await api("POST", "fiches", { kind: "film", title: e.name, fields, status: e.list === "watched" ? "vu" : undefined });
  e.fiche = f.id; await putOne("letterboxd", e);
  return f.id;
}

async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignoré */ }
  return false;
}

// ---------- couvertures (seulement quand on touche « Chercher la couverture ») ----------
// Le titre part vers Open Library (livres), Wikipédia (films, séries, documentaires) ou Apple (podcasts).
// L'image choisie est téléchargée une fois et gardée sur l'appareil.

async function getJson(url) {
  const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error("recherche impossible (" + r.status + ")");
  return r.json();
}

// Plusieurs sources interrogées en même temps : si l'une ne répond pas ou n'a pas d'image, les autres prennent le relais.
async function coversOpenLibrary(title, author) {
  const d = await getJson("https://openlibrary.org/search.json?limit=10&fields=title,author_name,first_publish_year,cover_i&title=" + encodeURIComponent(title) + (author ? "&author=" + encodeURIComponent(author) : ""));
  return (d.docs || []).filter((x) => x.cover_i).slice(0, 6).map((x) => ({ src: "Open Library",
    thumb: "https://covers.openlibrary.org/b/id/" + x.cover_i + "-M.jpg", full: "https://covers.openlibrary.org/b/id/" + x.cover_i + "-L.jpg",
    label: [x.title, (x.author_name || [])[0], x.first_publish_year].filter(Boolean).join(" · ") }));
}
async function coversGoogleBooks(title, author) {
  const q = "intitle:" + title + (author ? " inauthor:" + author : "");
  const d = await getJson("https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&q=" + encodeURIComponent(q));
  return (d.items || []).map((x) => x.volumeInfo || {}).filter((v) => v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)).slice(0, 6).map((v) => {
    const t = (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail).replace(/^http:/, "https:").replace("&edge=curl", "");
    return { src: "Google Livres", thumb: t, full: t, label: [v.title, (v.authors || [])[0], (v.publishedDate || "").slice(0, 4)].filter(Boolean).join(" · ") };
  });
}
async function coversWikipedia(query) {
  const d = await getJson("https://fr.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=8&prop=pageimages&piprop=thumbnail|original&pithumbsize=400&gsrsearch=" + encodeURIComponent(query));
  return Object.values((d.query || {}).pages || {}).sort((a, b) => a.index - b.index).filter((p) => p.thumbnail)
    .map((p) => ({ src: "Wikipédia", thumb: p.thumbnail.source, full: (p.original || p.thumbnail).source, label: p.title }));
}
async function coversItunes(title, media, entity) {
  const d = await getJson("https://itunes.apple.com/search?country=FR&limit=8&media=" + media + (entity ? "&entity=" + entity : "") + "&term=" + encodeURIComponent(title));
  return (d.results || []).filter((x) => x.artworkUrl100).map((x) => ({ src: "Apple",
    thumb: x.artworkUrl100.replace("100x100", "300x300"), full: x.artworkUrl100.replace("100x100", "600x600"),
    label: [x.trackName || x.collectionName, x.artistName, (x.releaseDate || "").slice(0, 4)].filter(Boolean).join(" · ") }));
}

async function searchCovers(kind, title, fields) {
  const t = title.trim();
  const author = splitNames((fields || {}).auteur)[0] || "";
  const hint = { film: " film", serie: " série télévisée", doc: " documentaire", podcast: " podcast" }[kind] || " livre";
  const tries = kind === "livre" ? [coversOpenLibrary(t, author), coversGoogleBooks(t, author), coversWikipedia(t + (author ? " " + author : ""))]
    : kind === "podcast" ? [coversItunes(t, "podcast"), coversWikipedia(t + hint)]
    : kind === "serie" ? [coversWikipedia(t + hint), coversItunes(t, "tvShow", "tvSeason")]
    : [coversWikipedia(t + hint), coversItunes(t, "movie")];
  const settled = await Promise.allSettled(tries);
  const out = [], seen = new Set();
  // On alterne les sources pour que la première ligne en montre plusieurs.
  const lists = settled.map((r) => (r.status === "fulfilled" ? r.value : []));
  for (let i = 0; i < 8; i++) for (const l of lists) if (l[i] && !seen.has(l[i].thumb)) { seen.add(l[i].thumb); out.push(l[i]); }
  if (!out.length && settled.every((r) => r.status === "rejected")) throw new Error(settled[0].reason.message);
  return out;
}

// Garde l'image sur le téléphone quand le site le permet ; sinon garde son adresse (affichée avec du réseau).
async function saveCover(ficheId, choice) {
  let blob = null;
  for (const url of [choice.full, choice.thumb]) {
    try {
      const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) continue;
      const b = await r.blob();
      if (b.type.startsWith("image/") && b.size > 1500) { blob = b; break; }
    } catch (e) { /* le site refuse la copie : on essaie la suite */ }
  }
  return serial(async () => {
  const f = await loadFiche(ficheId);
  const type = f.kind === "livre" || f.kind === "podcast" ? "couverture" : "affiche";
  if (!blob) {
    f.fields.couverture_url = /^https:\/\//.test(choice.full) ? choice.full : choice.thumb;
    await saveFiche(f);
    return { remote: true };
  }
  for (const m of f.media) if (m.type === type && m.star) m.star = false;
  const id = newId();
  await putOne("blobs", blob, id + ":d");
  f.media.unshift({ id, kind: "image", name: "couverture.jpg", mime: blob.type, size: blob.size, ocr: "", ocr_status: "vide", page: "", added: nowIso(),
    type, star: true, source: choice.label });
  delete f.fields.couverture_url;
  await saveFiche(f);
  return { remote: false };
  });
}

// ---------- acteurs et réalisation, depuis Wikidata (seulement quand on touche le bouton) ----------

const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
const WD_SCREEN = new Set(["Q11424", "Q24869", "Q506240", "Q202866", "Q24862", "Q93204", "Q5398426", "Q581714", "Q1259759", "Q526877", "Q21191270", "Q117467246", "Q63952888", "Q15416"]);
const wdIds = (claims, prop) => ((claims || {})[prop] || []).map((c) => (((c.mainsnak || {}).datavalue || {}).value || {}).id).filter(Boolean);

async function wdLabels(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const d = await getJson(WD + "action=wbgetentities&props=labels&languages=fr|en&ids=" + ids.slice(i, i + 50).join("|"));
    for (const [id, e] of Object.entries(d.entities || {})) out[id] = ((e.labels || {}).fr || (e.labels || {}).en || {}).value || "";
  }
  return out;
}

async function searchScreenWork(title) {
  const s = await getJson(WD + "action=wbsearchentities&type=item&limit=12&language=fr&uselang=fr&search=" + encodeURIComponent(title.trim()));
  const ids = (s.search || []).map((x) => x.id);
  if (!ids.length) return [];
  const d = await getJson(WD + "action=wbgetentities&props=claims|labels|descriptions&languages=fr|en&ids=" + ids.join("|"));
  return ids.map((id) => d.entities[id]).filter(Boolean)
    .filter((e) => wdIds(e.claims, "P31").some((t) => WD_SCREEN.has(t)) || (e.claims || {}).P161)
    .map((e) => ({ id: e.id, claims: e.claims,
      label: ((e.labels || {}).fr || (e.labels || {}).en || {}).value || e.id,
      desc: ((e.descriptions || {}).fr || (e.descriptions || {}).en || {}).value || "" }));
}

async function screenDetails(work) {
  const c = work.claims || {};
  const cast = wdIds(c, "P161").slice(0, 10), dir = wdIds(c, "P57").slice(0, 3), crea = wdIds(c, "P170").concat(wdIds(c, "P1431")).slice(0, 3);
  const labels = await wdLabels(cast.concat(dir, crea));
  const date = ((((c.P577 || [])[0] || {}).mainsnak || {}).datavalue || {}).value;
  return { acteurs: cast.map((i) => labels[i]).filter(Boolean), realisation: dir.map((i) => labels[i]).filter(Boolean),
    creation: crea.map((i) => labels[i]).filter(Boolean), annee: date && date.time ? date.time.slice(1, 5) : "" };
}

// ---------- citations : lire un fichier Word, PDF ou texte ----------

async function fileText(file) {
  const name = (file.name || "").toLowerCase();
  if (isPdf(file)) return (await readPdf(file)).text;
  if (/\.docx$/.test(name)) {
    const files = await readZip(file);
    if (!files["word/document.xml"]) throw new Error("Ce fichier Word est illisible.");
    const xml = await (await files["word/document.xml"]()).text();
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    return Array.from(doc.getElementsByTagNameNS(W, "p")).map((p) => Array.from(p.getElementsByTagNameNS(W, "t")).map((t) => t.textContent).join("")).filter((t) => t.trim()).join("\n\n");
  }
  if (/\.(doc|pages)$/.test(name)) throw new Error("Enregistre d'abord ce fichier en .docx ou en PDF (Fichier, Exporter).");
  return await file.text();
}

// Découpe un texte en citations : un paragraphe = une citation ; « p. 12 » ou « (12) » en fin de paragraphe = la page ;
// une ligne courte sans ponctuation finale ni page, suivie de citations = le titre de l'ouvrage.
function splitCitations(text, defaultTitle) {
  // Paragraphes séparés par une ligne vide si le texte en a ; sinon une ligne = un paragraphe.
  const clean = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
  const paras = (/\n\s*\n/.test(clean) ? clean.split(/\n\s*\n/) : clean.split("\n")).map((x) => x.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  const out = [];
  let ouvrage = defaultTitle || "";
  const pageRe = /[\s,;–—-]*[\(\[]?\s*(?:p\.?|pp\.?|page|pages)\s*(\d+(?:\s*[-–]\s*\d+)?)\s*[\)\]]?\.?$|\s*[\(\[](\d{1,4}(?:\s*[-–]\s*\d+)?)[\)\]]\.?$/i;
  for (const p of paras) {
    const m = pageRe.exec(p);
    const looksTitle = !m && p.length < 90 && !/[.!?…»"”:]$/.test(p);
    if (looksTitle) { ouvrage = p.replace(/^#+\s*/, ""); continue; }
    const body = (m ? p.slice(0, m.index) : p).trim().replace(/^[-–—•]\s*/, "");
    if (body) out.push({ ouvrage, text: body, page: m ? (m[1] || m[2]).replace(/\s+/g, "") : "" });
  }
  return out;
}

// ---------- projets & recherches : petites fonctions de base ----------

async function prList(store) { return getAll(store); }
async function prSave(store, item) { item.updated = nowIso(); if (!item.id) { item.id = newId(); item.created = item.updated; } await putOne(store, item); return item; }
async function prDelete(store, id) {
  const item = await getOne(store, id);
  if (item && item.media) await removeBlobs(item.media.id);
  if (store === "dossiers") {
    for (const n of (await getAll("notes")).filter((x) => x.dossier === id)) await prDelete("notes", n.id);
    for (const a of (await getAll("artistes")).filter((x) => x.dossier === id)) await delOne("artistes", a.id);
  }
  await delOne(store, id);
}
