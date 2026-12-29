"use strict";
// Veille des expositions : fil d'actualité lu dans veille/expositions.json (informations publiques, mises à jour chaque jour).
// Les miniatures viennent des sites des lieux. Tes choix (ajoutées, masquées) restent sur l'appareil.

const VEILLE_REPO = "https://github.com/laureenpicaut-boop/archive-vivante";
const veilleSet = (k) => { try { return new Set(JSON.parse(localStorage.getItem("av-veille-" + k) || "[]")); } catch (e) { return new Set(); } };
const saveVeilleSet = (k, set) => { try { localStorage.setItem("av-veille-" + k, JSON.stringify([...set])); } catch (e) { /* ignoré */ } };

const veilleUi = { tab: "fil", inst: "", since: null };

// Sans affiche ni œuvre, la photo de l'artiste phare : `portrait` donne le titre exact de sa page Wikipédia, choisi à la main dans la veille.
// Seuls ces titres publics partent, les mêmes pour tout le monde. Les adresses trouvées sont gardées un mois sur l'appareil.
async function fillPortraits(expos) {
  const need = expos.filter((e) => !e.visuel && e.portrait);
  if (!need.length) return;
  let memo = {};
  try { memo = JSON.parse(localStorage.getItem("av-veille-portraits") || "{}"); } catch (e) { /* ignoré */ }
  const recent = Date.now() - 30 * 864e5;
  const ask = [...new Set(need.map((e) => e.portrait))].filter((t) => !memo[t] || memo[t].le < recent).slice(0, 50);
  if (ask.length) {
    try {
      const d = await getJson("https://fr.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=640&pilimit=50&titles=" + encodeURIComponent(ask.join("|")));
      const q = d.query || {}, next = {}, img = {};
      for (const x of [...(q.normalized || []), ...(q.redirects || [])]) next[x.from] = x.to;
      for (const p of Object.values(q.pages || {})) img[p.title] = p.thumbnail ? p.thumbnail.source : "";
      for (const t of ask) { let k = t; for (let i = 0; i < 3 && next[k]; i++) k = next[k]; memo[t] = { url: img[k] || "", le: Date.now() }; }
      localStorage.setItem("av-veille-portraits", JSON.stringify(memo));
    } catch (e) { /* hors connexion : la lettre du lieu reste affichée */ }
  }
  for (const e of need) if (memo[e.portrait] && memo[e.portrait].url) e.visuel = memo[e.portrait].url;
}

async function loadVeille() {
  const get = (f) => fetch("veille/" + f, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("veille indisponible"); return r.json(); });
  const [data, conf] = await Promise.all([get("expositions.json"), get("institutions.json")]);
  const insts = {};
  for (const i of conf.institutions) insts[i.id] = i;
  const muted = veilleSet("muettes"), hidden = veilleSet("masquees"), today = todayIso();
  const expos = data.expositions.filter((e) => insts[e.inst] && !(e.fin && e.fin < today));
  await Promise.race([fillPortraits(expos), new Promise((ok) => setTimeout(ok, 2500))]);
  return { maj: data.maj, insts, expos, shown: expos.filter((e) => !muted.has(e.inst) && !hidden.has(e.id)), muted, hidden };
}

// Nouvelles depuis la dernière ouverture du fil. À la toute première ouverture, rien n'est marqué « Nouveau ».
// Un événement repéré après son exposition compte comme une trouvaille à part.
const lateEvents = (list) => list.flatMap((e) => upcomingEvents(e).filter((x) => x.vu_le > e.vu_le).map((x) => ({ e, x })));
function veilleNew(v, since) { return since ? v.shown.filter((e) => e.vu_le > since).concat(lateEvents(v.shown).filter(({ x }) => x.vu_le > since)) : []; }

// La carte s'affiche tout de suite et se complète quand la liste arrive : la page Expositions n'attend jamais le réseau.
function veilleCard() {
  const sub = h("span", { class: "quiet small", style: "display:block" }, "Les nouvelles expositions de tes lieux");
  const card = h("a", { class: "card row between", href: "#/veille", style: "color:var(--ink)" },
    h("span", {}, h("span", { class: "t" }, "Veille des expositions"), sub), h("span", {}, "Voir ›"));
  (async () => {
    const v = await loadVeille();
    const n = veilleNew(v, getPref("veilleVue")).length;
    sub.textContent = n ? n + (n > 1 ? " nouvelles trouvailles" : " nouvelle trouvaille") : v.shown.length + " expositions et événements";
    if (n) { card.classList.add("accent-card"); card.style.color = ""; }
    await completeFromVeille(v, await getAll("fiches"));
  })().catch(() => { /* pas de réseau et rien en cache : la carte garde son texte général */ });
  return card;
}

// En revenant d'une fiche, le fil reprend là où on l'avait laissé.
window.addEventListener("scroll", () => { if (location.hash === "#/veille" && veilleUi.ready) veilleUi.y = window.scrollY; }, { passive: true });
window.addEventListener("hashchange", (ev) => {
  veilleUi.ready = false;
  if (location.hash === "#/veille") veilleUi.back = /#\/fiche\//.test(ev.oldURL);
});

const veilleDates = (e) => e.debut && e.fin ? "du " + fmtDate(e.debut) + " au " + fmtDate(e.fin)
  : e.debut ? "à partir du " + fmtDate(e.debut) : e.fin ? "jusqu'au " + fmtDate(e.fin) : "dates à venir";
const eventWhen = (x) => fmtDate(x.date) + (x.heure ? " à " + x.heure.replace(":", "h") : "");
const upcomingEvents = (e) => (e.evenements || []).filter((x) => (x.fin || x.date) >= todayIso());
const extLink = (href, ...kids) => /^https:\/\//.test(href || "") ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, kids) : null;

// Miniature prise sur le site du lieu. Si l'image a disparu ou sans réseau : l'initiale du lieu à la place.
function remoteThumb(url, label) {
  const box = h("div", { class: "thumb remote" }, h("span", { "aria-hidden": "true" }, (label || "").replace(/^(Musée|Galerie|Fondation|Institut|Palais) (du |de la |de l'|des |de )?/, "").charAt(0).toUpperCase()));
  if (/^https:\/\//.test(url || "")) {
    const img = h("img", { alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    img.addEventListener("error", () => img.remove());
    img.src = url;
    box.append(img);
  }
  return box;
}

// Une exposition ou un événement va dans « À voir ». x : l'événement d'une exposition ; sans x, la trouvaille e elle-même.
const veilleKey = (e, x) => x ? e.id + "#" + x.date + "#" + fold(x.titre) : e.id;
// visite : date de visite pour ranger directement dans « Vues » ; sans elle, la fiche va dans « À voir ».
async function addFromVeille(e, inst, x, visite) {
  const evs = x ? [] : upcomingEvents(e);
  const notes = [x ? "Autour de l'exposition « " + e.titre + " »" : "", x && x.heure ? "Heure : " + x.heure.replace(":", "h") : !x && e.heure ? "Heure : " + e.heure.replace(":", "h") : "",
    evs.length ? "Événements :\n" + evs.map((v) => "- " + eventWhen(v) + " : " + v.titre).join("\n") : ""].filter(Boolean).join("\n\n");
  const f = await api("POST", "fiches", { kind: "expo", title: x ? x.titre + " · " + e.titre : e.titre, status: visite ? "vue" : "a-voir", fields: {
    institution: inst.nom + (e.lieu ? " (" + e.lieu + ")" : ""), ville: e.ville || inst.ville, pays: inst.pays, lieu_type: inst.type || "",
    resume: (x ? "" : e.resume) || "", source: (x && x.lien) || e.resume_source || e.lien,
    debut: (x ? x.date : e.debut) || "", fin: (x ? x.fin || x.date : e.fin) || "", heure: (x ? x.heure : e.heure) || "",
    artistes: joinNames(e.artistes || []), commissaires: joinNames(e.commissaires || []), type: e.type || "",
    visuel: (x && x.visuel) || e.visuel || "", veille: veilleKey(e, x), ...(visite ? { visite } : {}) } });
  if (notes) await api("PUT", "fiches/" + f.id, { notes });
  return f;
}

// Les boutons d'une trouvaille : « + À voir » et « Vu ». « Vu » demande la date (aujourd'hui par défaut), qui reste modifiable ensuite.
function addButtons(e, x, v, added, rerender) {
  const key = veilleKey(e, x), box = h("div", { class: "row veille-add" });
  const have = added[key];
  const link = (label) => h("a", { class: "btn", href: "#/fiche/" + have.id }, label);
  const start = () => {
    if (have && have.vue) { box.replaceChildren(link("✓ Vue le " + fmtDate(have.visite))); return; }
    const seen = h("button", { class: "btn", type: "button", onclick: ask }, "Vu");
    if (have) { box.replaceChildren(link("✓ Dans À voir"), seen); return; }
    const add = h("button", { class: "btn primary", type: "button", onclick: async () => {
      add.disabled = true;
      try { added[key] = { id: (await addFromVeille(e, v.insts[e.inst], x)).id }; toast("Dans tes expos à voir"); rerender(); }
      catch (err) { add.disabled = false; toast(err.message); }
    } }, "+ À voir");
    box.replaceChildren(add, seen);
  };
  const ask = () => {
    const date = h("input", { type: "date", value: todayIso(), max: todayIso(), "aria-label": "Date de visite" });
    const ok = h("button", { class: "btn primary", type: "button", onclick: async () => {
      const visite = date.value;
      if (!visite || visite > todayIso()) { toast("Choisis une date passée ou aujourd'hui"); return; }
      ok.disabled = true;
      try {
        if (have) await api("PUT", "fiches/" + have.id, { status: "vue", fields: { visite } });
        added[key] = { id: have ? have.id : (await addFromVeille(e, v.insts[e.inst], x, visite)).id, vue: true, visite };
        toast("Rangée dans tes expos vues"); rerender();
      } catch (err) { ok.disabled = false; toast(err.message); }
    } }, "Ranger dans Vues");
    box.replaceChildren(h("label", { class: "row small" }, "Vue le", date), ok, h("button", { class: "btn ghost", type: "button", onclick: start }, "Annuler"));
  };
  start();
  return box;
}

// Complète une fois les fiches venues de la veille quand la source donne enfin les artistes ou les commissaires.
// Ne remplit que les champs vides, et n'y revient pas ensuite : une correction faite à la main n'est jamais écrasée.
async function completeFromVeille(v, fiches) {
  const byId = Object.fromEntries(v.expos.map((e) => [e.id, e]));
  for (const f of fiches) {
    const fld = f.fields || {}, e = byId[(fld.veille || "").split("#")[0]];
    if (!e) continue;
    const done = splitNames(fld.veille_complete), plus = {};
    for (const k of ["artistes", "commissaires"]) if (!fld[k] && !done.includes(k) && (e[k] || []).length) { plus[k] = joinNames(e[k]); done.push(k); }
    if (!fld.visuel && !done.includes("visuel") && e.visuel) { plus.visuel = e.visuel; done.push("visuel"); }
    else if (/upload\.wikimedia\.org/.test(fld.visuel || "") && e.visuel && !e.portrait) plus.visuel = e.visuel; // l'affiche est arrivée
    // Le résumé vient toujours de la page indiquée en source : les deux vont ensemble.
    const event = fld.veille.includes("#");
    if (!event && !fld.resume && !done.includes("resume") && e.resume) { plus.resume = e.resume; plus.source = e.resume_source || e.lien; done.push("resume"); }
    else if (!event && !fld.source && !done.includes("source")) { plus.source = e.lien; done.push("source"); }
    if (!fld.lieu_type && !done.includes("lieu_type") && v.insts[e.inst].type) { plus.lieu_type = v.insts[e.inst].type; done.push("lieu_type"); }
    if (!Object.keys(plus).length) continue;
    plus.veille_complete = joinNames(done);
    await api("PUT", "fiches/" + f.id, { fields: plus });
  }
}

function veilleItem(e, v, added, since, rerender) {
  const inst = v.insts[e.inst], evs = upcomingEvents(e), solo = e.genre === "evenement";
  const isNew = since && e.vu_le > since;
  const who = (e.artistes || []).slice(0, 4).join(", ") + ((e.artistes || []).length > 4 ? "…" : "");
  const when = solo ? (e.fin && e.fin !== e.debut ? veilleDates(e) : eventWhen({ date: e.debut, heure: e.heure })) : veilleDates(e);
  return h("article", { class: "card stack veille-item", "data-id": e.id },
    h("div", { class: "veille-top" }, remoteThumb(e.visuel, inst.nom),
      h("div", { class: "grow" },
        h("div", { class: "label" }, inst.nom),
        h("h2", {}, e.titre), who && fold(who) !== fold(e.titre) ? h("div", {}, who) : null,
        (e.commissaires || []).length ? h("div", { class: "quiet small" }, "Commissariat : " + e.commissaires.join(", ")) : null,
        h("div", { class: "quiet small" }, [when, e.lieu || (e.ville || inst.ville)].join(" · ")),
        e.a_confirmer ? h("div", { class: "quiet small" }, "Dates à confirmer") : null,
        h("div", { class: "row", style: "gap:6px;margin-top:6px" }, isNew ? h("span", { class: "badge soon" }, "Nouveau") : null,
          solo ? h("span", { class: "badge blue" }, "Événement") : e.debut && e.debut > todayIso() ? h("span", { class: "badge" }, "À venir") : endBadge(e.fin)))),
    e.resume ? h("div", { class: "small" }, e.resume) : null,
    evs.length ? h("details", {}, h("summary", {}, evs.length + (evs.length > 1 ? " événements associés" : " événement associé")),
      h("ul", { class: "veille-ev small" }, evs.map((x) => h("li", {}, h("div", { class: "grow" }, h("strong", {}, eventWhen(x)), " ", extLink(x.lien, x.titre) || x.titre), addButtons(e, x, v, added, rerender))))) : null,
    h("div", { class: "row between" }, addButtons(e, null, v, added, rerender),
      h("div", { class: "row" }, extLink(e.lien, "Source ↗"),
        added[e.id] ? null : h("button", { class: "btn ghost", type: "button", onclick: () => { v.hidden.add(e.id); saveVeilleSet("masquees", v.hidden); toast("Masquée, tu ne la reverras plus dans le fil"); rerender(); } }, "Masquer"))));
}

function veilleEvent(e, x, v, added, since, rerender) {
  const inst = v.insts[e.inst];
  return h("article", { class: "card stack veille-item" },
    h("div", { class: "veille-top" }, remoteThumb(x.visuel || e.visuel, inst.nom),
      h("div", { class: "grow" }, h("div", { class: "label accent" }, eventWhen(x)), h("h2", {}, x.titre), h("div", { class: "quiet small" }, e.titre + " · " + inst.nom),
        since && x.vu_le > since ? h("span", { class: "badge soon" }, "Nouveau") : null)),
    h("div", { class: "row between" }, addButtons(e, x, v, added, rerender), extLink(x.lien, "Source ↗")));
}

async function viewVeille() {
  setTab("archive");
  const head = [backLink("#/expos", "Expositions"), h("div", { class: "row between" }, h("h1", {}, "Veille"), h("a", { class: "btn", href: "#/institutions" }, "Institutions"))];
  let v;
  // Page déjà quittée pendant le chargement : ne pas s'afficher par-dessus la suivante.
  const gone = () => location.hash !== "#/veille";
  if (!app.querySelector(".veille-item")) app.replaceChildren(h("div", { class: "stack" }, head, h("div", { class: "quiet" }, "Chargement du fil…")));
  try { v = await loadVeille(); }
  catch (e) { if (gone()) return; app.replaceChildren(h("div", { class: "stack" }, head, h("div", { class: "empty card" }, "Le fil n'a pas pu être chargé. Vérifie ta connexion et réessaie."))); return; }
  // « Nouveau » reste affiché pendant toute la visite, même si on ouvre une fiche et qu'on revient.
  if (veilleUi.since === null) veilleUi.since = getPref("veilleVue") || "";
  const since = veilleUi.since;
  setPref("veilleVue", v.maj);
  await completeFromVeille(v, await getAll("fiches"));
  const added = {};
  for (const f of await getAll("fiches")) if (f.fields && f.fields.veille) added[f.fields.veille] = { id: f.id, vue: f.status === "vue", visite: f.fields.visite || "" };
  if (gone()) return;
  const body = h("div", { class: "stack" });
  const today = todayIso();
  const TABS = [["fil", "Fil"], ["encours", "En cours"], ["avenir", "À venir"], ["evenements", "Événements"]];
  const seg = h("div", { class: "seg" });
  // Une trouvaille masquée ne revient jamais d'elle-même ; ce lien discret permet de la retrouver et de la remettre.
  const bin = h("div", { class: "veille-bin" });
  let binOpen = false;
  const hiddenRow = (e) => h("div", { class: "card row between veille-hidden" },
    h("div", { class: "grow" }, h("div", { class: "label" }, v.insts[e.inst].nom), h("div", {}, e.titre)),
    h("button", { class: "btn", type: "button", onclick: () => { v.hidden.delete(e.id); saveVeilleSet("masquees", v.hidden); toast("Remise dans le fil"); draw(); } }, "Remettre"));
  const draw = () => {
    const gone = v.expos.filter((e) => v.hidden.has(e.id) && !v.muted.has(e.inst));
    if (!gone.length) binOpen = false;
    bin.replaceChildren(...(gone.length ? [h("button", { type: "button", onclick: () => { binOpen = !binOpen; draw(); } }, binOpen ? "← Retour au fil" : "Masquées (" + gone.length + ")")] : []));
    seg.hidden = pick.hidden = binOpen;
    if (binOpen) { body.replaceChildren(...gone.map(hiddenRow)); return; }
    // Conserve les listes d'événements ouvertes quand le fil se redessine.
    const open = new Set([...body.querySelectorAll("details[open]")].map((d) => d.closest(".veille-item").dataset.id));
    const list = v.expos.filter((e) => !v.muted.has(e.inst) && (!veilleUi.inst || e.inst === veilleUi.inst) && !v.hidden.has(e.id));
    const item = (e) => { const el = veilleItem(e, v, added, since, draw); const d = el.querySelector("details"); if (d && open.has(e.id)) d.open = true; return el; };
    const byStart = (a, b) => (a.debut || "9999").localeCompare(b.debut || "9999"), byEnd = (a, b) => (a.fin || "9999").localeCompare(b.fin || "9999");
    const started = (e) => e.debut ? e.debut <= today : !!e.fin && !e.a_confirmer;
    seg.replaceChildren(...TABS.map(([k, l]) => h("button", { type: "button", class: k === veilleUi.tab ? "on" : "", onclick: () => { veilleUi.tab = k; draw(); } }, l)));
    let out = [];
    if (veilleUi.tab === "encours") out = list.filter((e) => e.genre !== "evenement" && started(e)).sort(byEnd).map(item);
    else if (veilleUi.tab === "avenir") out = list.filter((e) => e.genre !== "evenement" && !started(e)).sort(byStart).map(item);
    else if (veilleUi.tab === "evenements") {
      const solo = (e) => e.genre === "evenement";
      out = list.filter(solo).map((e) => ({ e, k: e.debut + (e.heure || "") })).concat(list.flatMap((e) => upcomingEvents(e).map((x) => ({ e, x, k: x.date + (x.heure || "") }))))
        .sort((a, b) => a.k.localeCompare(b.k)).map(({ e, x }) => x ? veilleEvent(e, x, v, added, since, draw) : item(e));
    } else {
      const days = {};
      const put = (day, start, make) => (days[day.slice(0, 10)] = days[day.slice(0, 10)] || []).push({ start: start || "9999", make });
      for (const e of list) put(e.vu_le, e.debut, () => item(e));
      for (const { e, x } of lateEvents(list)) put(x.vu_le, x.date, () => veilleEvent(e, x, v, added, since, draw));
      out = Object.keys(days).sort().reverse().map((d) => h("section", { class: "stack" }, h("div", { class: "label" }, "Repérées le " + fmtDate(d) + " · " + days[d].length),
        days[d].sort((a, b) => a.start.localeCompare(b.start)).map((it) => it.make())));
    }
    body.replaceChildren(...(out.length ? out : [h("div", { class: "empty card" }, "Rien à afficher ici pour l'instant.")]));
  };
  const used = [...new Set(v.expos.filter((e) => !v.muted.has(e.inst)).map((e) => e.inst))].sort((a, b) => v.insts[a].nom.localeCompare(v.insts[b].nom, "fr"));
  if (!used.includes(veilleUi.inst)) veilleUi.inst = "";
  const pick = h("select", { class: "field-input", "aria-label": "Institution", onchange: (ev) => { veilleUi.inst = ev.target.value; draw(); } },
    h("option", { value: "" }, "Toutes les institutions"), used.map((id) => h("option", { value: id, selected: id === veilleUi.inst }, v.insts[id].nom)));
  draw();
  app.replaceChildren(h("div", { class: "stack" }, head,
    h("div", { class: "quiet small" }, "Dernière recherche : " + fmtDate(v.maj) + ". Vérifie les dates sur la source avant de te déplacer."),
    seg, pick, bin, body));
  if (veilleUi.back) window.scrollTo(0, veilleUi.y || 0);
  veilleUi.back = false; veilleUi.ready = true;
}

// Recherche de lieu : OpenStreetMap (Nominatim, puis Photon s'il ne répond pas), et Wikidata pour le site internet s'il manque.
// La recherche part seulement quand on appuie sur « Chercher », avec les mots tapés et rien d'autre.
const PLACE_TYPES = { musee: "Musée", galerie: "Galerie", fondation: "Fondation", centre: "Centre d'art, lieu d'exposition", autre: "Autre lieu" };
function placeType(kind, name) {
  if (/^fondation\b/.test(fold(name))) return "fondation";
  if (kind === "museum") return "musee";
  if (kind === "gallery" || kind === "art") return /^(frac|centre|palais|crac|cac)\b/.test(fold(name)) ? "centre" : "galerie";
  return ["arts_centre", "exhibition_centre", "theatre", "community_centre"].includes(kind) ? "centre" : "autre";
}
const webUrl = (u) => { const x = (u || "").split(";")[0].trim(); return !x ? "" : /^https?:\/\//.test(x) ? x : "https://" + x; };
async function placesNominatim(q) {
  const d = await getJson("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=12&addressdetails=1&extratags=1&accept-language=fr&q=" + encodeURIComponent(q));
  return d.map((x) => {
    const a = x.address || {}, t = x.extratags || {}, nom = x.name || x.display_name.split(",")[0];
    return { nom, kind: x.type, adresse: [[a.house_number, a.road || a.pedestrian].filter(Boolean).join(" "), a.postcode].filter(Boolean).join(", "),
      ville: a.city || a.town || a.village || a.municipality || "", pays: a.country || "", lat: +x.lat, lon: +x.lon, site: webUrl(t.website || t["contact:website"] || t.url), wd: t.wikidata || "" };
  });
}
async function placesPhoton(q) {
  const d = await getJson("https://photon.komoot.io/api/?limit=12&lang=fr&q=" + encodeURIComponent(q));
  return (d.features || []).map((f) => { const p = f.properties, c = f.geometry.coordinates;
    return { nom: p.name || "", kind: p.osm_value, adresse: [[p.housenumber, p.street].filter(Boolean).join(" "), p.postcode].filter(Boolean).join(", "),
      ville: p.city || p.town || p.village || "", pays: p.country || "", lat: c[1], lon: c[0], site: "", wd: "" }; });
}
async function searchPlaces(q) {
  let list = null, failed = null;
  for (const src of [placesNominatim, placesPhoton]) {
    try { list = await src(q); } catch (e) { failed = e; continue; }
    if (list.length) break;
  }
  if (!list) throw failed;
  const seen = new Set(), rank = (p) => p.type === "autre" ? 1 : 0;
  return list.filter((p) => p.nom).map((p) => ({ ...p, type: placeType(p.kind, p.nom) }))
    .filter((p) => { const k = fold(p.nom) + "|" + fold(p.ville); return !seen.has(k) && seen.add(k); }).sort((a, b) => rank(a) - rank(b)).slice(0, 8);
}
// Site officiel d'après Wikidata. Sans identifiant, on ne retient qu'un lieu du même nom à moins de 3 km : jamais le site d'un homonyme.
async function placeSite(p) {
  let ids = p.wd ? [p.wd] : [];
  if (!ids.length) ids = ((await getJson(WD + "action=wbsearchentities&type=item&limit=7&language=fr&uselang=fr&search=" + encodeURIComponent(p.nom))).search || []).map((x) => x.id);
  if (!ids.length) return "";
  const ents = (await getJson(WD + "action=wbgetentities&props=claims&ids=" + ids.join("|"))).entities || {};
  const val = (e, k) => { const c = ((e.claims || {})[k] || [])[0]; return c && c.mainsnak.datavalue ? c.mainsnak.datavalue.value : null; };
  for (const id of ids) {
    const e = ents[id] || {}, site = val(e, "P856"), pos = val(e, "P625");
    const near = pos && Math.hypot((pos.latitude - p.lat) * 111, (pos.longitude - p.lon) * 111 * Math.cos(p.lat * Math.PI / 180)) < 3;
    if (site && (p.wd || near)) return webUrl(site);
  }
  return "";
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
  const add = h("div", { class: "stack", style: "gap:10px" });
  const knownAs = (n) => known.find((i) => fold(i.nom) === fold(n));
  const request = (p) => {
    const nom = p.nom.trim();
    if (knownAs(nom)) { toast("Déjà dans la liste"); return; }
    const lines = ["Site : " + (p.site || "à trouver"), p.adresse && "Adresse : " + p.adresse, p.ville && "Ville : " + p.ville, p.pays && "Pays : " + p.pays,
      p.lat && "Position : " + p.lat.toFixed(5) + ", " + p.lon.toFixed(5), p.type && "Type : " + p.type].filter(Boolean);
    saveVeilleSet("demandees", new Set([...asked, nom]));
    window.open(VEILLE_REPO + "/issues/new?title=" + encodeURIComponent("Institution : " + nom) + "&body=" + encodeURIComponent(lines.join("\n")), "_blank", "noopener");
    viewInstitutions();
  };
  // Lieu choisi, ou saisi à la main : on vérifie puis on envoie.
  const confirmPlace = (p) => {
    const name = h("input", { class: "field-input", value: p.nom, placeholder: "Nom de l'institution", "aria-label": "Nom de l'institution" });
    const site = h("input", { class: "field-input", type: "url", value: p.site || "", placeholder: "Site internet (facultatif)", "aria-label": "Site internet" });
    const hint = h("div", { class: "quiet small" });
    add.replaceChildren(name, p.lat ? h("div", { class: "small" }, [p.adresse, p.ville, p.pays].filter(Boolean).join(", "), " · ",
      h("a", { href: "https://www.openstreetmap.org/?mlat=" + p.lat + "&mlon=" + p.lon + "#map=17/" + p.lat + "/" + p.lon, target: "_blank", rel: "noopener noreferrer" }, "Voir sur la carte")) : null, site, hint,
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: () => { if (!name.value.trim()) { name.focus(); return; } request({ ...p, nom: name.value, site: site.value.trim() }); } }, "Demander l'ajout"),
        h("button", { class: "btn ghost", type: "button", onclick: searchForm }, "Annuler")));
    if (p.lat && !p.site) {
      hint.textContent = "Recherche du site internet…";
      placeSite(p).catch(() => "").then((u) => { if (u && !site.value) site.value = u; hint.textContent = u ? "" : "Site internet non trouvé : ajoute-le si tu le connais, sinon je le chercherai."; });
    }
  };
  function searchForm() {
    const q = h("input", { class: "field-input grow", type: "search", placeholder: "Nom du lieu, et ville si besoin", "aria-label": "Chercher un lieu" });
    const out = h("div", { class: "stack", style: "gap:8px" });
    const go = h("button", { class: "btn primary", type: "submit" }, "Chercher");
    const manual = () => h("button", { class: "btn ghost", type: "button", onclick: () => confirmPlace({ nom: q.value.trim() }) }, "Saisir à la main");
    const run = async (ev) => {
      ev.preventDefault();
      if (!q.value.trim()) { q.focus(); return; }
      go.disabled = true; out.replaceChildren(h("div", { class: "quiet small" }, "Recherche…"));
      try {
        const list = await searchPlaces(q.value.trim());
        out.replaceChildren(...(list.length ? list.map((p) => {
          const have = knownAs(p.nom);
          return h("button", { class: "card place", type: "button", disabled: !!have, onclick: () => confirmPlace(p) }, h("span", { class: "t" }, p.nom),
            h("span", { class: "quiet small" }, [have ? "Déjà dans la liste" : PLACE_TYPES[p.type], p.adresse, p.ville, p.pays].filter(Boolean).join(" · ")));
        }) : [h("div", { class: "small" }, "Aucun lieu trouvé. Essaie avec la ville, ou un nom plus court.")]), manual(), h("div", { class: "quiet small" }, "Lieux : © contributeurs OpenStreetMap"));
      } catch (e) { out.replaceChildren(h("div", { class: "small" }, "La recherche ne répond pas. Réessaie, ou saisis le lieu à la main."), manual()); }
      go.disabled = false;
    };
    add.replaceChildren(h("form", { class: "row place-search", onsubmit: run }, q, go), out);
  }
  searchForm();
  app.replaceChildren(h("div", { class: "stack" }, back, h("div", {}, h("h1", {}, "Institutions"), h("div", { class: "quiet" }, known.length + " lieux suivis chaque jour")),
    h("div", { class: "card stack", style: "gap:10px" }, h("div", { class: "t" }, "Ajouter une institution"), add,
      h("div", { class: "quiet small" }, "Une page GitHub s'ouvre avec la demande déjà écrite : connecte-toi au compte de l'app et valide. La demande est publique (seulement les informations du lieu). Elle est prise en compte à la recherche suivante."),
      asked.length ? h("div", { class: "small" }, "En attente : " + asked.join(", ")) : null),
    h("div", { class: "quiet small" }, "Décoche un lieu pour ne plus le voir dans ton fil."),
    h("div", { class: "list" }, known.map((i) => {
      const n = v.expos.filter((e) => e.inst === i.id).length;
      return h("label", { class: "item" }, h("input", { type: "checkbox", checked: !v.muted.has(i.id), onchange: (ev) => {
        if (ev.target.checked) v.muted.delete(i.id); else v.muted.add(i.id);
        saveVeilleSet("muettes", v.muted);
      } }), h("div", { class: "grow" }, h("div", { class: "t" }, i.nom), h("div", { class: "quiet small" }, i.ville + " · " + (n ? n + (n > 1 ? " trouvailles" : " trouvaille") : "rien d'annoncé pour l'instant"))));
    }))));
}
