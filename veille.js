"use strict";
// Veille des expositions : fil d'actualité lu dans veille/expositions.json (informations publiques, mises à jour chaque jour).
// L'app télécharge ce fichier, elle n'envoie rien : tes choix (ajoutées, masquées) restent sur l'appareil.

const VEILLE_REPO = "https://github.com/laureenpicaut-boop/archive-vivante";
const veilleSet = (k) => { try { return new Set(JSON.parse(localStorage.getItem("av-veille-" + k) || "[]")); } catch (e) { return new Set(); } };
const saveVeilleSet = (k, set) => { try { localStorage.setItem("av-veille-" + k, JSON.stringify([...set])); } catch (e) { /* ignoré */ } };

const veilleUi = { tab: "fil", inst: "", since: null };

async function loadVeille() {
  const get = (f) => fetch("veille/" + f, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("veille indisponible"); return r.json(); });
  const [data, conf] = await Promise.all([get("expositions.json"), get("institutions.json")]);
  const insts = {};
  for (const i of conf.institutions) insts[i.id] = i;
  const muted = veilleSet("muettes"), hidden = veilleSet("masquees"), today = todayIso();
  const expos = data.expositions.filter((e) => insts[e.inst] && !(e.fin && e.fin < today));
  return { maj: data.maj, insts, expos, shown: expos.filter((e) => !muted.has(e.inst) && !hidden.has(e.id)), muted, hidden };
}

// Nouvelles depuis la dernière ouverture du fil. À la toute première ouverture, rien n'est marqué « Nouveau ».
function veilleNew(v, since) { return since ? v.shown.filter((e) => e.vu_le > since) : []; }

async function veilleCard() {
  try {
    const v = await loadVeille();
    const n = veilleNew(v, getPref("veilleVue")).length;
    return h("a", { class: "card row between" + (n ? " accent-card" : ""), href: "#/veille", style: n ? null : "color:var(--ink)" },
      h("span", {}, h("span", { class: "t" }, "Veille des expositions"),
        h("span", { class: "quiet small", style: "display:block" }, n ? n + (n > 1 ? " nouvelles expositions" : " nouvelle exposition") : v.shown.length + " expositions en cours ou à venir")),
      h("span", {}, "Voir ›"));
  } catch (e) { return null; } // pas de réseau et rien en cache : la carte n'apparaît pas
}

const veilleDates = (e) => e.debut && e.fin ? "du " + fmtDate(e.debut) + " au " + fmtDate(e.fin)
  : e.debut ? "à partir du " + fmtDate(e.debut) : e.fin ? "jusqu'au " + fmtDate(e.fin) : "dates à venir";
const eventWhen = (x) => fmtDate(x.date) + (x.heure ? " à " + x.heure.replace(":", "h") : "");
const upcomingEvents = (e) => (e.evenements || []).filter((x) => (x.fin || x.date) >= todayIso());
const extLink = (href, ...kids) => /^https:\/\//.test(href || "") ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, kids) : null;

async function addFromVeille(e, inst) {
  const evs = upcomingEvents(e);
  const notes = [e.resume, evs.length ? "Événements :\n" + evs.map((x) => "- " + eventWhen(x) + " : " + x.titre).join("\n") : "", "Source : " + e.lien].filter(Boolean).join("\n\n");
  const f = await api("POST", "fiches", { kind: "expo", title: e.titre, status: "a-voir", fields: {
    institution: inst.nom + (e.lieu ? " (" + e.lieu + ")" : ""), ville: e.ville || inst.ville, pays: inst.pays, debut: e.debut || "", fin: e.fin || "",
    artistes: joinNames(e.artistes || []), commissaires: joinNames(e.commissaires || []), type: e.type || "", veille: e.id } });
  await api("PUT", "fiches/" + f.id, { notes });
  return f;
}

function veilleItem(e, v, added, since, rerender) {
  const inst = v.insts[e.inst], evs = upcomingEvents(e), fiche = added[e.id];
  const isNew = since && e.vu_le > since;
  const who = (e.artistes || []).slice(0, 4).join(", ") + ((e.artistes || []).length > 4 ? "…" : "");
  const add = h("button", { class: "btn primary", type: "button", onclick: async () => {
    add.disabled = true;
    try { const f = await addFromVeille(e, inst); added[e.id] = f.id; toast("Ajoutée à tes expos à voir"); rerender(); }
    catch (err) { add.disabled = false; toast(err.message); }
  } }, "+ À voir");
  return h("article", { class: "card stack veille-item", "data-id": e.id },
    h("div", { class: "row between", style: "flex-wrap:nowrap;align-items:flex-start" }, h("div", { class: "label" }, inst.nom),
      isNew ? h("span", { class: "badge soon" }, "Nouveau") : e.debut && e.debut > todayIso() ? h("span", { class: "badge" }, "À venir") : endBadge(e.fin)),
    h("div", {}, h("h2", {}, e.titre), who && fold(who) !== fold(e.titre) ? h("div", {}, who) : null,
      h("div", { class: "quiet small" }, [veilleDates(e), e.lieu || (e.ville || inst.ville)].join(" · ")),
      e.a_confirmer ? h("div", { class: "quiet small" }, "Dates à confirmer") : null),
    e.resume ? h("div", { class: "small" }, e.resume) : null,
    evs.length ? h("details", {}, h("summary", {}, evs.length + (evs.length > 1 ? " événements associés" : " événement associé")),
      h("ul", { class: "veille-ev small" }, evs.map((x) => h("li", {}, h("strong", {}, eventWhen(x)), " ", extLink(x.lien, x.titre) || x.titre)))) : null,
    h("div", { class: "row between" },
      fiche ? h("a", { class: "btn", href: "#/fiche/" + fiche }, "✓ Dans À voir") : add,
      h("div", { class: "row" }, extLink(e.lien, "Source ↗"),
        fiche ? null : h("button", { class: "btn ghost", type: "button", onclick: () => { v.hidden.add(e.id); saveVeilleSet("masquees", v.hidden); toast("Masquée du fil"); rerender(); } }, "Masquer"))));
}

async function viewVeille() {
  setTab("archive");
  const head = [backLink("#/expos", "Expositions"), h("div", { class: "row between" }, h("h1", {}, "Veille"), h("a", { class: "btn", href: "#/institutions" }, "Institutions"))];
  let v;
  try { v = await loadVeille(); }
  catch (e) { app.replaceChildren(h("div", { class: "stack" }, head, h("div", { class: "empty card" }, "Le fil n'a pas pu être chargé. Vérifie ta connexion et réessaie."))); return; }
  // « Nouveau » reste affiché pendant toute la visite, même si on ouvre une fiche et qu'on revient.
  if (veilleUi.since === null) veilleUi.since = getPref("veilleVue") || "";
  const since = veilleUi.since;
  setPref("veilleVue", v.maj);
  const added = {};
  for (const f of await getAll("fiches")) if (f.fields && f.fields.veille) added[f.fields.veille] = f.id;
  const body = h("div", { class: "stack" });
  const today = todayIso();
  const TABS = [["fil", "Fil"], ["encours", "En cours"], ["avenir", "À venir"], ["evenements", "Événements"]];
  const seg = h("div", { class: "seg" });
  const draw = () => {
    // Conserve les listes d'événements ouvertes quand le fil se redessine.
    const open = new Set([...body.querySelectorAll("details[open]")].map((d) => d.closest(".veille-item").dataset.id));
    const list = v.shown.filter((e) => (!veilleUi.inst || e.inst === veilleUi.inst) && !v.hidden.has(e.id));
    const item = (e) => { const el = veilleItem(e, v, added, since, draw); const d = el.querySelector("details"); if (d && open.has(e.id)) d.open = true; return el; };
    const byStart = (a, b) => (a.debut || "9999").localeCompare(b.debut || "9999"), byEnd = (a, b) => (a.fin || "9999").localeCompare(b.fin || "9999");
    const started = (e) => e.debut ? e.debut <= today : !!e.fin && !e.a_confirmer;
    seg.replaceChildren(...TABS.map(([k, l]) => h("button", { type: "button", class: k === veilleUi.tab ? "on" : "", onclick: () => { veilleUi.tab = k; draw(); } }, l)));
    let out = [];
    if (veilleUi.tab === "encours") out = list.filter(started).sort(byEnd).map(item);
    else if (veilleUi.tab === "avenir") out = list.filter((e) => !started(e)).sort(byStart).map(item);
    else if (veilleUi.tab === "evenements") {
      out = list.flatMap((e) => upcomingEvents(e).map((x) => ({ e, x }))).sort((a, b) => (a.x.date + (a.x.heure || "")).localeCompare(b.x.date + (b.x.heure || "")))
        .map(({ e, x }) => h("div", { class: "card stack", style: "gap:4px" }, h("div", { class: "label accent" }, eventWhen(x)), h("div", { class: "t" }, extLink(x.lien, x.titre) || x.titre),
          h("div", { class: "quiet small" }, e.titre + " · " + v.insts[e.inst].nom)));
    } else {
      const days = {};
      for (const e of list) (days[e.vu_le.slice(0, 10)] = days[e.vu_le.slice(0, 10)] || []).push(e);
      out = Object.keys(days).sort().reverse().map((d) => h("section", { class: "stack" }, h("div", { class: "label" }, "Repérées le " + fmtDate(d) + " · " + days[d].length),
        days[d].sort(byStart).map(item)));
    }
    body.replaceChildren(...(out.length ? out : [h("div", { class: "empty card" }, "Rien à afficher ici pour l'instant.")]));
  };
  const used = [...new Set(v.shown.map((e) => e.inst))].sort((a, b) => v.insts[a].nom.localeCompare(v.insts[b].nom, "fr"));
  if (!used.includes(veilleUi.inst)) veilleUi.inst = "";
  const pick = h("select", { class: "field-input", "aria-label": "Institution", onchange: (ev) => { veilleUi.inst = ev.target.value; draw(); } },
    h("option", { value: "" }, "Toutes les institutions"), used.map((id) => h("option", { value: id, selected: id === veilleUi.inst }, v.insts[id].nom)));
  draw();
  app.replaceChildren(h("div", { class: "stack" }, head,
    h("div", { class: "quiet small" }, "Dernière recherche : " + fmtDate(v.maj) + ". Vérifie les dates sur la source avant de te déplacer."),
    seg, pick, body,
    v.hidden.size ? h("button", { class: "btn ghost", type: "button", onclick: () => { saveVeilleSet("masquees", new Set()); viewVeille(); } }, "Réafficher les expositions masquées") : null));
}

async function viewInstitutions() {
  setTab("archive");
  const back = backLink("#/veille", "Veille");
  let v;
  try { v = await loadVeille(); }
  catch (e) { app.replaceChildren(h("div", { class: "stack" }, back, h("div", { class: "empty card" }, "La liste n'a pas pu être chargée. Vérifie ta connexion et réessaie."))); return; }
  const known = Object.values(v.insts).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const asked = [...veilleSet("demandees")].filter((n) => !known.some((i) => fold(i.nom).includes(fold(n))));
  saveVeilleSet("demandees", new Set(asked));
  const name = h("input", { class: "field-input", placeholder: "Nom de l'institution", "aria-label": "Nom de l'institution" });
  const site = h("input", { class: "field-input", type: "url", placeholder: "Site internet (facultatif)", "aria-label": "Site internet" });
  const send = () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return; }
    if (known.some((i) => fold(i.nom) === fold(n))) { toast("Déjà dans la liste"); return; }
    const url = VEILLE_REPO + "/issues/new?title=" + encodeURIComponent("Institution : " + n) + "&body=" + encodeURIComponent("Site : " + (site.value.trim() || "à trouver"));
    saveVeilleSet("demandees", new Set([...asked, n]));
    window.open(url, "_blank", "noopener");
    viewInstitutions();
  };
  app.replaceChildren(h("div", { class: "stack" }, back, h("div", {}, h("h1", {}, "Institutions"), h("div", { class: "quiet" }, known.length + " lieux suivis chaque jour")),
    h("div", { class: "card stack", style: "gap:10px" }, h("div", { class: "t" }, "Ajouter une institution"), name, site,
      h("button", { class: "btn primary", type: "button", onclick: send }, "Demander l'ajout"),
      h("div", { class: "quiet small" }, "Une page GitHub s'ouvre avec la demande déjà écrite : connecte-toi au compte de l'app et valide. La demande est publique (seulement le nom et le site du lieu). Elle est prise en compte à la recherche suivante."),
      asked.length ? h("div", { class: "small" }, "En attente : " + asked.join(", ")) : null),
    h("div", { class: "quiet small" }, "Décoche un lieu pour ne plus le voir dans ton fil."),
    h("div", { class: "list" }, known.map((i) => {
      const n = v.expos.filter((e) => e.inst === i.id).length;
      return h("label", { class: "item" }, h("input", { type: "checkbox", checked: !v.muted.has(i.id), onchange: (ev) => {
        if (ev.target.checked) v.muted.delete(i.id); else v.muted.add(i.id);
        saveVeilleSet("muettes", v.muted);
      } }), h("div", { class: "grow" }, h("div", { class: "t" }, i.nom), h("div", { class: "quiet small" }, i.ville + " · " + (n ? n + (n > 1 ? " expositions" : " exposition") : "rien d'annoncé pour l'instant"))));
    }))));
}
