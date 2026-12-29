"use strict";
// projets & recherches : To do list, Écritures, Curating, Call. Tout reste sur l'appareil, comme le reste de l'archive.

const TODO_CATS = [["ecritures", "Écritures"], ["curating", "Curating"], ["call", "Call"], ["contacter", "Artistes à contacter"], ["autre", "Autre"]];
const NOTE_TAGS = [["artiste", "Artiste"], ["reflexion", "Réflexion"], ["expo", "Expo"], ["auteur", "Auteur"], ["projet", "Projet"]];
const SITE_TYPES = [["candidature", "Candidatures"], ["residence", "Résidences"], ["poste", "Postes"]];
const SPACES = {
  ecritures: { name: "Écritures", one: "section", add: "+ Section", placeholder: "Nom de la section", empty: "Pas encore de section.",
    seed: ["Sociologie de l'art", "Textes artistes", "Essais / Articles / Blogs"] },
  curating: { name: "Curating", one: "projet", add: "+ Projet", placeholder: "Nom du projet", empty: "Pas encore de projet.", seed: [] },
};
const catName = (list, k) => (list.find(([x]) => x === k) || [, ""])[1];
const plural = (n, one, many) => n + " " + (n > 1 ? many : one);

// Crée une seule fois les trois sections proposées d'Écritures (si tu les supprimes, elles ne reviennent pas).
async function seedSpaces() {
  if (getPref("seeded") === "1") return;
  const dossiers = await prList("dossiers");
  if (!dossiers.some((d) => d.space === "ecritures")) {
    let order = 0;
    for (const name of SPACES.ecritures.seed) await prSave("dossiers", { space: "ecritures", name, order: order++, seed: true });
  }
  setPref("seeded", "1");
}

function taskRow(t, after) {
  return h("div", { class: "task" + (t.done ? " done" : "") },
    h("button", { class: "check", type: "button", "aria-pressed": t.done ? "true" : "false", "aria-label": t.done ? "Remettre à faire" : "Marquer comme fait",
      onclick: async () => { t.done = !t.done; t.doneAt = t.done ? nowIso() : ""; await prSave("taches", t); after(); } }, t.done ? "✓" : ""),
    h("div", { class: "grow" }, h("div", {}, t.text), t.cat ? h("div", { class: "quiet small" }, catName(TODO_CATS, t.cat)) : null),
    t.done ? h("button", { class: "btn ghost danger-text", type: "button", "aria-label": "Supprimer la tâche",
      onclick: async () => { await prDelete("taches", t.id); after(); } }, "×") : null);
}

function taskAdder(after, cat) {
  const input = h("input", { type: "text", placeholder: "Nouvelle tâche", "aria-label": "Nouvelle tâche" });
  const sel = h("select", { "aria-label": "Catégorie" }, TODO_CATS.map(([k, l]) => h("option", { value: k, selected: k === (cat || "autre") }, l)));
  const add = async () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    await prSave("taches", { text, cat: sel.value, done: false });
    toast("Ajouté"); after();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  return h("div", { class: "row adder" }, input, sel, h("button", { class: "btn primary", type: "button", onclick: add }, "Ajouter"));
}

async function viewProjets() {
  setTab("projets");
  await seedSpaces();
  const [taches, dossiers, notes, sites, artistes] = await Promise.all(["taches", "dossiers", "notes", "sites", "artistes"].map(prList));
  const nCreuser = artistes.filter((a) => a.status === "creuser").length;
  const nContact = taches.filter((t) => t.cat === "contacter" && !t.done).length, nMet = taches.filter((t) => t.cat === "contacter" && t.done).length;
  const open = taches.filter((t) => !t.done).sort((a, b) => (a.created || "").localeCompare(b.created || ""));
  const card = (href, name, sub) => h("a", { class: "card rub pr", href }, h("div", {}, h("div", { class: "t" }, name), h("div", { class: "quiet small" }, sub)));
  const space = (k) => {
    const ds = dossiers.filter((d) => d.space === k);
    const n = notes.filter((x) => ds.some((d) => d.id === x.dossier)).length;
    return plural(ds.length, SPACES[k].one, SPACES[k].one + "s") + " · " + plural(n, "note ou texte", "notes et textes");
  };
  app.replaceChildren(h("div", { class: "stack" },
    h("div", {}, h("h1", {}, "projets & recherches"), h("div", { class: "quiet" }, "Ce que tu écris, prépares et guettes")),
    h("div", { class: "todo-card stack" },
      h("div", { class: "row between" }, h("div", { class: "t" }, "To do"), h("a", { href: "#/todo" }, "Toute la liste ›")),
      open.length ? h("div", { class: "stack", style: "gap:0" }, open.slice(0, 6).map((t) => taskRow(t, viewProjets))) : h("div", { class: "small" }, "Rien à faire pour l'instant."),
      open.length > 6 ? h("a", { class: "small", href: "#/todo" }, "et " + (open.length - 6) + " autres…") : null,
      taskAdder(viewProjets)),
    h("div", { class: "grid" },
      card("#/ecritures", "Écritures", space("ecritures")),
      card("#/curating", "Curating", space("curating")),
      card("#/call", "Call", plural(sites.length, "site suivi", "sites suivis")),
      card("#/creuser", "Artistes à creuser", plural(nCreuser, "nom", "noms")),
      card("#/rencontres", "Rencontres", nContact + " à contacter · " + nMet + (nMet > 1 ? " contactés" : " contacté")))));
}

let todoCat = "";
async function viewTodo() {
  setTab("projets");
  const taches = await prList("taches");
  const shown = taches.filter((t) => !todoCat || t.cat === todoCat);
  const open = shown.filter((t) => !t.done).sort((a, b) => (a.created || "").localeCompare(b.created || ""));
  const done = shown.filter((t) => t.done).sort((a, b) => (b.doneAt || "").localeCompare(a.doneAt || ""));
  const groups = todoCat ? [[todoCat, open]] : TODO_CATS.map(([k]) => [k, open.filter((t) => (t.cat || "autre") === k)]);
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/projets", "projets & recherches"),
    h("h1", {}, "To do"),
    h("div", { class: "seg wrap" }, [["", "Tout"]].concat(TODO_CATS).map(([k, l]) =>
      h("button", { type: "button", class: k === todoCat ? "on" : "", onclick: () => { todoCat = k; viewTodo(); } },
        l + " · " + taches.filter((t) => !t.done && (!k || t.cat === k)).length))),
    taskAdder(viewTodo, todoCat),
    open.length ? groups.filter(([, list]) => list.length).map(([k, list]) => h("div", { class: "group" },
      todoCat ? null : h("div", { class: "label" }, catName(TODO_CATS, k) + " · " + list.length),
      h("div", { class: "card", style: "padding:4px 14px" }, list.map((t) => taskRow(t, viewTodo)))))
      : h("div", { class: "empty card" }, "Rien à faire ici."),
    done.length ? h("details", { class: "card" }, h("summary", {}, "Fait · " + done.length),
      h("div", { style: "margin-top:8px" }, done.map((t) => taskRow(t, viewTodo)))) : null));
}

// ---------- Écritures et Curating ----------

async function viewSpace(key) {
  setTab("projets");
  await seedSpaces();
  const sp = SPACES[key];
  const [dossiers, notes] = await Promise.all([prList("dossiers"), prList("notes")]);
  const list = dossiers.filter((d) => d.space === key).sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, "fr"));
  const adder = h("div", { class: "row", style: "flex-wrap:nowrap" });
  const openAdder = () => {
    const input = h("input", { type: "text", placeholder: sp.placeholder, "aria-label": sp.placeholder });
    const create = async () => {
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      const d = await prSave("dossiers", { space: key, name, order: list.length });
      location.hash = "#/dossier/" + d.id;
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") create(); });
    adder.replaceChildren(input, h("button", { class: "btn primary", type: "button", onclick: create }, "Créer"));
    input.focus();
  };
  adder.append(h("button", { class: "btn primary", type: "button", onclick: openAdder }, sp.add));
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/projets", "projets & recherches"),
    h("div", { class: "row between" }, h("h1", {}, sp.name), adder),
    list.length ? h("div", { class: "list" }, list.map((d) => {
      const mine = notes.filter((n) => n.dossier === d.id);
      const textes = mine.filter((n) => n.kind !== "vrac").length;
      const vrac = mine.length - textes;
      return h("a", { class: "item", href: "#/dossier/" + d.id },
        h("div", { class: "folder", "aria-hidden": "true" }),
        h("div", { class: "grow" }, h("div", { class: "t" }, d.name),
          h("div", { class: "quiet small" }, plural(textes, "texte", "textes") + " · " + plural(vrac, "note en vrac", "notes en vrac"))),
        h("span", { class: "quiet" }, "›"));
    })) : h("div", { class: "empty card" }, sp.empty)));
}

let dossierTab = {};
let vracTag = "";
async function viewDossier(id) {
  setTab("projets");
  const d = await getOne("dossiers", id);
  if (!d) { app.replaceChildren(h("div", { class: "empty" }, "Introuvable.")); return; }
  const sp = SPACES[d.space];
  const notes = (await prList("notes")).filter((n) => n.dossier === id);
  const tab = dossierTab[id] || "textes";
  const again = () => { if (location.hash === "#/dossier/" + id) viewDossier(id); };
  const name = h("input", { class: "title-input", value: d.name, "aria-label": "Nom",
    oninput: (e) => debounce("dossier" + id, async () => { d.name = e.target.value.trim() || d.name; await prSave("dossiers", d); toast("Enregistré"); }) });
  const textes = notes.filter((n) => n.kind !== "vrac").sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  const vrac = notes.filter((n) => n.kind === "vrac").sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  const envisages = (await prList("artistes")).filter((a) => a.dossier === id).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const tabs = h("div", { class: "seg wrap" }, [["textes", "Textes · " + textes.length], ["vrac", "En vrac · " + vrac.length], ["artistes", "Artistes à envisager · " + envisages.length]].map(([k, l]) =>
    h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => { dossierTab[id] = k; viewDossier(id); } }, l)));
  let body;
  if (tab === "artistes") {
    body = [artistAdder((name, note) => prSave("artistes", { name, note, status: "envisager", dossier: id }).then(again), "Pourquoi pour ce " + (d.space === "ecritures" ? "texte" : "projet") + " (facultatif)"),
      h("div", { class: "quiet small" }, "Ces noms s'ajoutent aussi à ta liste Personnes."),
      envisages.length ? h("div", { class: "stack", style: "gap:8px" }, envisages.map((a) => artistCard(a, again))) : h("div", { class: "empty card" }, "Pas encore d'artiste à envisager ici.")];
  } else if (tab === "textes") {
    const pick = h("input", { type: "file", accept: "application/pdf,.pdf", multiple: true, hidden: true, onchange: async () => {
      const files = Array.from(pick.files); pick.value = "";
      for (const file of files) {
        if (!isPdf(file)) { toast(file.name + " : pas un PDF"); continue; }
        toast("Import de " + file.name + "…");
        try {
          const m = await storeFile(file);
          if (m.ocr_status === "en-attente") m.ocr_status = "vide";
          m.type = "pdf";
          await prSave("notes", { dossier: id, kind: "pdf", title: file.name.replace(/\.pdf$/i, ""), body: "", media: m });
        } catch (e) { toast(file.name + " : " + e.message); }
      }
      again();
    } });
    body = [h("div", { class: "row" },
      h("button", { class: "btn primary", type: "button", onclick: async () => {
        const n = await prSave("notes", { dossier: id, kind: "texte", title: "", body: "" });
        location.hash = "#/texte/" + n.id;
      } }, "Nouveau texte"),
      h("button", { class: "btn", type: "button", onclick: () => pick.click() }, "Ajouter un PDF"), pick),
      textes.length ? h("div", { class: "list" }, textes.map((n) => h("a", { class: "item", href: "#/texte/" + n.id },
        n.kind === "pdf" ? h("span", { class: "thumb pdf", style: "width:44px", "data-media": n.media.id }, h("span", { class: "pdf-tag" }, "PDF")) : h("div", { class: "doc-icon", "aria-hidden": "true" }),
        h("div", { class: "grow" }, h("div", { class: "t" }, n.title || "Sans titre"),
          h("div", { class: "quiet small clip" }, n.kind === "pdf" ? (n.media.pages || "?") + (n.media.pages > 1 ? " pages" : " page") + " · PDF"
            : (n.body || "").slice(0, 120) || "Vide")),
        h("span", { class: "quiet small" }, fmtDate(n.updated)))))
        : h("div", { class: "empty card" }, "Pas encore de texte. Écris-en un ici ou ajoute un PDF.")];
  } else {
    let tag = "";
    const ta = h("textarea", { rows: 3, placeholder: "Un nom, une idée, une référence…", "aria-label": "Note rapide" });
    const tagSeg = h("div", { class: "chips" });
    const drawTags = () => tagSeg.replaceChildren(...NOTE_TAGS.map(([k, l]) => h("button", { type: "button", class: "chip" + (k === tag ? " on" : ""),
      "aria-pressed": k === tag ? "true" : "false", onclick: () => { tag = tag === k ? "" : k; drawTags(); } }, l)));
    drawTags();
    const add = async () => {
      const text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      await prSave("notes", { dossier: id, kind: "vrac", body: text, tag });
      toast("Noté"); again();
    };
    const shown = vrac.filter((n) => !vracTag || n.tag === vracTag);
    body = [h("div", { class: "card stack", style: "gap:10px" }, ta, tagSeg, h("div", {}, h("button", { class: "btn primary", type: "button", onclick: add }, "Ajouter"))),
      vrac.length ? h("div", { class: "seg wrap" }, [["", "Tout"]].concat(NOTE_TAGS).map(([k, l]) =>
        h("button", { type: "button", class: k === vracTag ? "on" : "", onclick: () => { vracTag = k; viewDossier(id); } },
          l + " · " + vrac.filter((n) => !k || n.tag === k).length))) : null,
      shown.length ? h("div", { class: "stack", style: "gap:8px" }, shown.map((n) => {
        const edit = h("textarea", { rows: Math.min(8, Math.max(2, (n.body || "").split("\n").length)), "aria-label": "Note" }, n.body || "");
        edit.addEventListener("input", () => debounce("vrac" + n.id, async () => { n.body = edit.value; await prSave("notes", n); toast("Enregistré"); }));
        return h("div", { class: "card vrac stack", style: "gap:6px" },
          h("div", { class: "row between" },
            h("span", { class: "quiet small" }, [catName(NOTE_TAGS, n.tag), fmtDate(n.created)].filter(Boolean).join(" · ")),
            h("button", { class: "btn ghost danger-text", type: "button", "aria-label": "Supprimer la note", onclick: async () => {
              if (!confirm("Supprimer cette note ?")) return;
              await prDelete("notes", n.id); again();
            } }, "×")),
          edit);
      })) : h("div", { class: "empty card" }, vrac.length ? "Rien avec cette étiquette." : "Pas encore de note. Note ici en vrac les artistes, projets, expos, auteurs et réflexions.")];
  }
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/" + d.space, sp.name),
    name,
    tabs,
    body,
    h("div", { style: "margin-top:24px" }, h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("Supprimer « " + d.name + " » et tout ce qu'il contient ?")) return;
      await prDelete("dossiers", id); location.hash = "#/" + d.space;
    } }, "Supprimer " + (d.space === "ecritures" ? "la section" : "le projet")))));
}

async function viewTexte(id) {
  setTab("projets");
  const n = await getOne("notes", id);
  if (!n) { app.replaceChildren(h("div", { class: "empty" }, "Introuvable.")); return; }
  const d = await getOne("dossiers", n.dossier);
  const save = () => debounce("texte" + id, async () => { await prSave("notes", n); toast("Enregistré"); });
  const title = h("input", { class: "title-input", value: n.title || "", placeholder: "Titre", "aria-label": "Titre",
    oninput: (e) => { n.title = e.target.value; save(); } });
  let main;
  if (n.kind === "pdf") {
    const m = n.media;
    const ta = h("textarea", { class: "big", "aria-label": "Texte du PDF", readonly: true }, m.ocr || "");
    main = [h("div", { class: "row", style: "flex-wrap:nowrap;align-items:flex-start;gap:14px" },
      h("span", { class: "thumb pdf", style: "width:96px", "data-media": m.id }, h("span", { class: "pdf-tag" }, "PDF")),
      h("div", { class: "stack", style: "gap:8px" }, h("div", { class: "quiet small" }, (m.pages || "?") + (m.pages > 1 ? " pages" : " page")),
        h("button", { class: "btn primary", type: "button", onclick: () => openPdf(m) }, "Ouvrir le PDF"),
        h("button", { class: "btn", type: "button", onclick: () => downloadOriginal(m) }, "Enregistrer le PDF"))),
      h("div", { class: "label" }, "Notes"),
      (() => { const t = h("textarea", { rows: 4, placeholder: "Ce que tu en retiens…", "aria-label": "Notes" }, n.body || ""); t.addEventListener("input", () => { n.body = t.value; save(); }); return t; })(),
      m.ocr ? h("div", { class: "label" }, "Texte du PDF") : null, m.ocr ? ta : null,
      m.ocr ? h("div", {}, h("button", { class: "btn", type: "button", onclick: () => copyText(m.ocr) }, "Copier le texte")) : null];
  } else {
    const ta = h("textarea", { class: "big writing", placeholder: "Écris ici…", "aria-label": "Texte" }, n.body || "");
    const count = h("span", { class: "quiet small" });
    const recount = () => { const w = (ta.value.match(/\S+/g) || []).length; count.textContent = plural(w, "mot", "mots"); };
    ta.addEventListener("input", () => { n.body = ta.value; recount(); save(); });
    recount();
    main = [ta, h("div", { class: "row between" }, count, h("button", { class: "btn", type: "button", onclick: () => copyText(ta.value) }, "Copier le texte"))];
  }
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/dossier/" + n.dossier, d ? d.name : "Retour"),
    title, main,
    h("div", { style: "margin-top:24px" }, h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!confirm("Supprimer définitivement ce texte ?")) return;
      await prDelete("notes", id); location.hash = "#/dossier/" + n.dossier;
    } }, "Supprimer"))));
  if (n.kind !== "pdf" && !n.body && !n.title) title.focus();
}

// ---------- Call ----------

let callType = "";
function siteHost(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; } }
function safeUrl(url) {
  const u = (url || "").trim();
  if (!u) return "";
  const full = /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "https://" + u;
  try { const p = new URL(full); return p.protocol === "https:" || p.protocol === "http:" ? p.href : ""; } catch (e) { return ""; }
}

async function viewCall() {
  setTab("projets");
  const sites = await prList("sites");
  const shown = sites.filter((x) => !callType || x.type === callType).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const form = h("details", { class: "card" }, h("summary", {}, "Ajouter un site"));
  const name = h("input", { type: "text", placeholder: "Nom (ex. CNAP, Villa Médicis)" });
  const url = h("input", { type: "url", placeholder: "Adresse du site", inputmode: "url", autocapitalize: "off" });
  const type = h("select", {}, SITE_TYPES.map(([k, l]) => h("option", { value: k, selected: k === (callType || "candidature") }, l)));
  form.append(h("div", { class: "fields", style: "margin-top:12px" },
    h("label", { class: "field" }, h("span", {}, "Nom"), name),
    h("label", { class: "field" }, h("span", {}, "Adresse"), url),
    h("label", { class: "field" }, h("span", {}, "Type"), type)),
    h("div", { style: "margin-top:10px" }, h("button", { class: "btn primary", type: "button", onclick: async () => {
      const u = safeUrl(url.value);
      if (!name.value.trim() && !u) { name.focus(); return; }
      if (url.value.trim() && !u) { toast("Adresse invalide"); return; }
      await prSave("sites", { name: name.value.trim() || siteHost(u), url: u, type: type.value, note: "", lastVisit: "" });
      toast("Site ajouté"); viewCall();
    } }, "Ajouter")));
  if (!sites.length) form.open = true;
  const card = (x) => {
    const note = h("textarea", { rows: 2, placeholder: "Note : dates limites, ce qu'on y trouve…", "aria-label": "Note" }, x.note || "");
    note.addEventListener("input", () => debounce("site" + x.id, async () => { x.note = note.value; await prSave("sites", x); toast("Enregistré"); }));
    return h("div", { class: "card stack site", style: "gap:8px" },
      h("div", { class: "row between", style: "flex-wrap:nowrap" },
        h("div", { class: "grow" }, h("div", { class: "t" }, x.name),
          h("div", { class: "quiet small" }, [siteHost(x.url), catName(SITE_TYPES, x.type)].filter(Boolean).join(" · "))),
        x.url ? h("button", { class: "btn primary", type: "button", onclick: async () => {
          x.lastVisit = todayIso(); await prSave("sites", x);
          window.open(x.url, "_blank", "noopener");
          viewCall();
        } }, "Ouvrir") : null),
      h("div", { class: "quiet small" }, x.lastVisit ? "Dernière visite : " + fmtDate(x.lastVisit) : "Pas encore visité depuis l'app"),
      note,
      h("div", {}, h("button", { class: "btn ghost danger-text", type: "button", onclick: async () => {
        if (!confirm("Retirer « " + x.name + " » ?")) return;
        await prDelete("sites", x.id); viewCall();
      } }, "Retirer")));
  };
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/projets", "projets & recherches"),
    h("div", {}, h("h1", {}, "Call"), h("div", { class: "quiet" }, "Les sites à surveiller pour les appels, résidences et postes")),
    h("div", { class: "seg wrap" }, [["", "Tout"]].concat(SITE_TYPES).map(([k, l]) =>
      h("button", { type: "button", class: k === callType ? "on" : "", onclick: () => { callType = k; viewCall(); } },
        l + " · " + sites.filter((x) => !k || x.type === k).length))),
    form,
    shown.length ? shown.map(card) : h("div", { class: "empty card" }, sites.length ? "Aucun site de ce type." : "Ajoute les sites que tu consultes souvent.")));
}

// ---------- artistes : à creuser, à envisager, à contacter ----------

function artistAdder(onAdd, notePlaceholder, extra) {
  const name = h("input", { type: "text", placeholder: "Prénom et nom", "aria-label": "Prénom et nom", autocomplete: "off" });
  const note = h("input", { type: "text", placeholder: notePlaceholder, "aria-label": notePlaceholder });
  const add = async () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return; }
    await onAdd(n, note.value.trim());
    toast("Ajouté");
  };
  for (const el of [name, note]) el.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  return h("div", { class: "card stack", style: "gap:8px" }, name, note, extra || null, h("div", {}, h("button", { class: "btn primary", type: "button", onclick: add }, "Ajouter")));
}

function artistCard(a, after, actions) {
  const note = h("textarea", { rows: 2, placeholder: "Notes, liens, œuvres vues…", "aria-label": "Notes sur " + a.name }, a.note || "");
  note.addEventListener("input", () => debounce("art" + a.id, async () => { a.note = note.value; await prSave("artistes", a); toast("Enregistré"); }));
  const links = linksIn(a.note);
  return h("div", { class: "card stack site", style: "gap:6px" },
    h("div", { class: "row between", style: "flex-wrap:nowrap" },
      h("div", { class: "grow" }, h("a", { class: "t", href: "#/personne/" + encodeURIComponent(a.name) }, a.name),
        a.source ? h("div", { class: "quiet small" }, "Découvert·e : " + a.source) : null),
      h("button", { class: "btn ghost danger-text", type: "button", "aria-label": "Retirer " + a.name, onclick: async () => {
        if (!confirm("Retirer « " + a.name + " » ?")) return;
        await prDelete("artistes", a.id); after();
      } }, "×")),
    note,
    links.length ? h("div", { class: "chips" }, links.map((u) => h("a", { class: "chip", href: u, target: "_blank", rel: "noopener noreferrer" }, siteHost(u) + " ↗"))) : null,
    actions || null);
}

const SOURCES = ["Lecture", "Podcast", "Exposition", "Rencontre", "Conversation", "Réseaux", "Autre"];
let creuserSource = "";
async function viewCreuser() {
  setTab("projets");
  const [artistes, taches] = await Promise.all([prList("artistes"), prList("taches")]);
  const list = artistes.filter((a) => a.status === "creuser" && (!creuserSource || a.source === creuserSource))
    .sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  const src = h("select", { "aria-label": "Où tu en as entendu parler" }, h("option", { value: "" }, "Où ? (facultatif)"), SOURCES.map((x) => h("option", { value: x }, x)));
  const toContact = (a) => taches.find((t) => t.cat === "contacter" && fold(t.text) === fold(a.name));
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/projets", "projets & recherches"),
    h("div", {}, h("h1", {}, "Artistes à creuser"), h("div", { class: "quiet" }, "Les noms entendus, lus ou croisés, à regarder de plus près")),
    artistAdder(async (name, note) => { await prSave("artistes", { name, note, source: src.value, status: "creuser" }); viewCreuser(); }, "Une note, un lien, une œuvre (facultatif)", src),
    artistes.some((a) => a.status === "creuser") ? h("div", { class: "seg wrap" }, [["", "Tout"]].concat(SOURCES.map((x) => [x, x])).map(([k, l]) =>
      h("button", { type: "button", class: k === creuserSource ? "on" : "", onclick: () => { creuserSource = k; viewCreuser(); } },
        l + " · " + artistes.filter((a) => a.status === "creuser" && (!k || a.source === k)).length))) : null,
    list.length ? h("div", { class: "stack", style: "gap:8px" }, list.map((a) => artistCard(a, viewCreuser,
      toContact(a) ? h("a", { class: "small", href: "#/rencontres" }, "Dans Rencontres ›")
        : h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => {
          await prSave("taches", { text: a.name, cat: "contacter", done: false, note: a.note || "" });
          toast("Ajouté·e à Rencontres et à la To do"); viewCreuser();
        } }, "À contacter")))))
      : h("div", { class: "empty card" }, "Pas encore de nom. Note ici les artistes dont on te parle ou sur lesquels tu tombes.")));
}

let rencontresTab = "contacter";
async function viewRencontres() {
  setTab("projets");
  const taches = (await prList("taches")).filter((t) => t.cat === "contacter");
  const todo = taches.filter((t) => !t.done).sort((a, b) => (a.created || "").localeCompare(b.created || ""));
  const met = taches.filter((t) => t.done).sort((a, b) => (b.doneAt || "").localeCompare(a.doneAt || ""));
  const shown = rencontresTab === "contacter" ? todo : met;
  const card = (t) => {
    const note = h("textarea", { rows: 2, placeholder: t.done ? "Comment s'est passée la rencontre, ce qui en ressort…" : "Comment la ou le contacter, par qui, pour quoi…", "aria-label": "Notes sur " + t.text }, t.note || "");
    note.addEventListener("input", () => debounce("rc" + t.id, async () => { t.note = note.value; await prSave("taches", t); toast("Enregistré"); }));
    return h("div", { class: "card stack site", style: "gap:6px" },
      h("div", { class: "task", style: "border:0;padding:0" },
        h("button", { class: "check", type: "button", "aria-pressed": t.done ? "true" : "false", "aria-label": t.done ? "Remettre à contacter" : "Marquer comme contacté·e",
          onclick: async () => { t.done = !t.done; t.doneAt = t.done ? nowIso() : ""; await prSave("taches", t); viewRencontres(); } }, t.done ? "✓" : ""),
        h("div", { class: "grow" }, h("a", { class: "t", href: "#/personne/" + encodeURIComponent(t.text) }, t.text),
          t.done ? h("div", { class: "quiet small" }, "Contacté·e le " + fmtDate(t.doneAt)) : null),
        h("button", { class: "btn ghost danger-text", type: "button", "aria-label": "Retirer", onclick: async () => {
          if (!confirm("Retirer « " + t.text + " » ?")) return;
          await prDelete("taches", t.id); viewRencontres();
        } }, "×")),
      note);
  };
  app.replaceChildren(h("div", { class: "stack" },
    backLink("#/projets", "projets & recherches"),
    h("div", {}, h("h1", {}, "Rencontres"), h("div", { class: "quiet" }, "Les artistes à contacter, puis ceux que tu as rencontrés. Ils apparaissent aussi dans la To do.")),
    artistAdder(async (name, note) => { await prSave("taches", { text: name, cat: "contacter", done: false, note }); rencontresTab = "contacter"; viewRencontres(); }, "Comment, par qui, pour quoi (facultatif)"),
    h("div", { class: "seg" }, [["contacter", "À contacter · " + todo.length], ["fait", "Contactés · " + met.length]].map(([k, l]) =>
      h("button", { type: "button", class: k === rencontresTab ? "on" : "", onclick: () => { rencontresTab = k; viewRencontres(); } }, l))),
    shown.length ? h("div", { class: "stack", style: "gap:8px" }, shown.map(card))
      : h("div", { class: "empty card" }, rencontresTab === "contacter" ? "Personne à contacter pour l'instant." : "Coche un nom quand tu l'as contacté·e : il arrive ici.")));
}
