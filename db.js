"use strict";
// Archive vivante (iPhone) : stockage local et traitements.
// Tout reste dans le navigateur de l'appareil (IndexedDB). Aucune requête réseau
// n'emporte tes données : la lecture du texte (Tesseract) tourne sur le téléphone.

const DB_NAME = "archive-vivante";
const DB_VERSION = 1;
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
      };
      req.onsuccess = () => resolve(req.result);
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

function newId() {
  const a = new Uint8Array(6); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
const nowIso = () => new Date().toISOString().slice(0, 19);

// ---------- photos ----------

async function makeDisplayCopy(file) {
  // Copie légère (2000 px max) pour l'affichage et la lecture du texte. L'original est gardé tel quel.
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return await new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", 0.8));
  } catch (e) {
    return file; // format non décodable ici : on affiche l'original
  }
}

async function storePhoto(file) {
  const id = newId();
  const display = await makeDisplayCopy(file);
  await putOne("blobs", file, id + ":o");
  await putOne("blobs", display, id + ":d");
  return {
    id, name: (file.name || "photo.jpg").slice(0, 200), mime: file.type || "image/jpeg",
    size: file.size, type: "autre", ocr: "", ocr_status: "en-attente", star: false, page: "", added: nowIso(),
  };
}

const urlCache = new Map();
async function blobUrl(mediaId, variant) {
  const key = mediaId + ":" + (variant === "original" ? "o" : "d");
  if (urlCache.has(key)) return urlCache.get(key);
  const blob = await getOne("blobs", key);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}
const getBlob = (mediaId, variant) => getOne("blobs", mediaId + ":" + (variant === "original" ? "o" : "d"));

async function removeBlobs(mediaId) {
  for (const v of ["o", "d"]) {
    const k = mediaId + ":" + v;
    if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
    await delOne("blobs", k);
  }
}

// ---------- lecture du texte, une image à la fois ----------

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
        if (!blob) continue;
        const w = await ocrWorker();
        const res = await w.recognize(blob);
        text = (res.data.text || "").trim();
      } catch (e) {
        err = String((e && e.message) || e);
        ocrState.error = err;
      }
      await updateMediaAnywhere(job.mediaId, (m) => {
        if (err) { m.ocr_status = "erreur"; m.ocr_error = err; }
        else { m.ocr = text; m.ocr_status = text ? "fait" : "vide"; delete m.ocr_error; }
      });
    }
  } finally {
    ocrState.busy = false; ocrState.progress = 0;
  }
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

function splitNames(v) { return (v || "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean); }
function slugPart(t) { return (t || "").replace(/[^\p{L}\p{N}\- ]/gu, "").trim().replace(/\s+/g, "-"); }
function ficheLabel(f) {
  const fld = f.fields || {};
  let parts;
  if (f.kind === "livre") {
    const first = splitNames(fld.auteur)[0] || "";
    parts = [slugPart(first.split(" ").pop()).toUpperCase(), slugPart(f.title), slugPart(fld.annee)];
  } else {
    parts = [slugPart(f.title), slugPart(fld.ville), slugPart((fld.fin || "").slice(0, 4))];
  }
  return parts.filter(Boolean).join("_");
}

function peopleIndex(fiches) {
  const idx = {};
  for (const f of fiches) {
    const fld = f.fields || {};
    const roles = f.kind === "livre"
      ? splitNames(fld.auteur).map((n) => [n, "auteur"])
      : splitNames(fld.artistes).map((n) => [n, "artiste"]).concat(splitNames(fld.commissaires).map((n) => [n, "commissaire"]));
    for (const [name, role] of roles) {
      const p = idx[name.toLowerCase()] = idx[name.toLowerCase()] || { name, fiches: [] };
      p.fiches.push({ id: f.id, title: f.title, kind: f.kind, status: f.status, role });
    }
  }
  return Object.values(idx).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

function summary(f) {
  const media = f.media || [];
  const cover = media.find((m) => m.type === "couverture" || m.type === "vue") || media[0];
  return { id: f.id, kind: f.kind, title: f.title, status: f.status, fields: f.fields || {}, count: media.length,
    label: ficheLabel(f), cover: cover ? cover.id : null, updated: f.updated || "" };
}

// ---------- « api » locale : mêmes chemins que la version Mac ----------

const KINDS = ["expo", "livre"];
const MEDIA_TYPES_DB = { expo: ["vue", "oeuvre", "cartel", "texte-salle", "livret", "autre"], livre: ["page", "couverture", "autre"] };

async function loadFiche(id) {
  const f = await getOne("fiches", id);
  if (!f) throw new Error("introuvable");
  return f;
}
async function saveFiche(f) { f.updated = nowIso(); await putOne("fiches", f); return f; }

async function api(method, path, body, raw) {
  const [p, query] = path.split("?");
  const qs = new URLSearchParams(query || "");
  const r = p.split("/").filter(Boolean);
  if (method === "GET") {
    if (p === "fiches") return (await getAll("fiches")).map(summary);
    if (r[0] === "fiches" && r.length === 2) { const f = await loadFiche(r[1]); f.label = ficheLabel(f); return f; }
    if (p === "inbox") return (await getAll("inbox")).sort((a, b) => a.added.localeCompare(b.added));
    if (p === "personnes") return peopleIndex(await getAll("fiches"));
    if (p === "etat") return { ocr_error: ocrState.error, persisted: navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null };
  }
  if (method === "POST") {
    if (p === "fiches") {
      if (!KINDS.includes(body.kind)) throw new Error("type de fiche inconnu");
      const f = { id: newId(), kind: body.kind, title: (body.title || "Sans titre").slice(0, 300),
        status: body.kind === "expo" ? "a-voir" : "a-lire", fields: {}, themes: [], notes: "", critique: "", media: [], created: nowIso() };
      return saveFiche(f);
    }
    if (r[0] === "fiches" && r[2] === "media") {
      const f = await loadFiche(r[1]);
      const m = await storePhoto(raw);
      m.type = qs.get("type") || "autre";
      f.media.push(m); await saveFiche(f); queueOcr(f.id, m.id);
      return m;
    }
    if (p === "inbox") {
      const m = await storePhoto(raw);
      await putOne("inbox", m); queueOcr("inbox", m.id);
      return m;
    }
    if (r[0] === "inbox" && r[2] === "ranger") {
      const m = await getOne("inbox", r[1]);
      if (!m) throw new Error("introuvable");
      const f = await loadFiche(body.fiche);
      m.type = MEDIA_TYPES_DB[f.kind].includes(body.type) ? body.type : "autre";
      f.media.push(m); await saveFiche(f); await delOne("inbox", m.id);
      return f;
    }
    if (r[0] === "media" && r[3] === "relire") {
      await updateMediaAnywhere(r[2], (m) => { m.ocr_status = "en-attente"; });
      queueOcr(r[1], r[2]);
      return { ok: true };
    }
  }
  if (method === "PUT") {
    if (r[0] === "fiches" && r.length === 2) {
      const f = await loadFiche(r[1]);
      for (const k of ["title", "status", "notes", "critique"]) if (typeof body[k] === "string") f[k] = body[k];
      if (body.fields) Object.assign(f.fields, body.fields);
      return saveFiche(f);
    }
    if (r[0] === "media") {
      let out;
      await updateMediaAnywhere(r[2], (m) => {
        for (const k of ["type", "page", "ocr"]) if (typeof body[k] === "string") m[k] = body[k];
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
      return { ok: true };
    }
  }
  throw new Error("action inconnue : " + method + " " + path);
}

// ---------- sauvegarde : un fichier .zip (sans compression) ----------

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

async function buildBackup(onProgress) {
  const enc = new TextEncoder();
  const fiches = await getAll("fiches");
  const inbox = await getAll("inbox");
  const entries = [{ name: "archive.json", data: new Blob([JSON.stringify({ version: 1, exported: nowIso(), fiches, inbox }, null, 2)]) }];
  const allMedia = inbox.concat(...fiches.map((f) => f.media || []));
  for (const m of allMedia) {
    const b = await getBlob(m.id, "original");
    if (b) entries.push({ name: "photos/" + m.id + "-original" + extFor(m), data: b });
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

function extFor(m) {
  const fromName = /\.[a-z0-9]{1,5}$/i.exec(m.name || "");
  if (fromName) return fromName[0].toLowerCase();
  return ({ "image/jpeg": ".jpg", "image/png": ".png", "image/heic": ".heic" })[m.mime] || ".jpg";
}

async function restoreBackup(file) {
  const dv = async (start, len) => new DataView(await file.slice(start, start + len).arrayBuffer());
  const tailLen = Math.min(file.size, 65557);
  const tail = await dv(file.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Ce fichier n'est pas une sauvegarde Archive vivante.");
  const count = tail.getUint16(eocd + 10, true);
  let p = tail.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let n = 0; n < count; n++) {
    const h = await dv(p, 46);
    if (h.getUint32(0, true) !== 0x02014b50) throw new Error("Sauvegarde abîmée.");
    const size = h.getUint32(20, true), nameLen = h.getUint16(28, true), extraLen = h.getUint16(30, true), commLen = h.getUint16(32, true);
    const localOff = h.getUint32(42, true);
    const name = dec.decode(await file.slice(p + 46, p + 46 + nameLen).arrayBuffer());
    const lh = await dv(localOff, 30);
    const dataStart = localOff + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    files[name] = file.slice(dataStart, dataStart + size);
    p += 46 + nameLen + extraLen + commLen;
  }
  if (!files["archive.json"]) throw new Error("archive.json manquant dans la sauvegarde.");
  const data = JSON.parse(await files["archive.json"].text());
  let added = 0;
  const existing = new Set((await getAll("fiches")).map((f) => f.id));
  for (const f of data.fiches || []) {
    if (existing.has(f.id)) continue;
    for (const m of f.media || []) await restoreMedia(m, files);
    await putOne("fiches", f); added += 1;
  }
  for (const m of data.inbox || []) { await restoreMedia(m, files); await putOne("inbox", m); }
  return added;
}

async function restoreMedia(m, files) {
  const key = Object.keys(files).find((k) => k.startsWith("photos/" + m.id + "-original"));
  if (!key) return;
  const original = files[key].slice(0, files[key].size, m.mime || "image/jpeg");
  await putOne("blobs", original, m.id + ":o");
  await putOne("blobs", await makeDisplayCopy(original), m.id + ":d");
}

async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignoré */ }
  return false;
}
