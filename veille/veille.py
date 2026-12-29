#!/usr/bin/env python3
"""Outil de la veille (Python seul, sans dépendance).

  python3 veille/veille.py fusionner trouvailles.json   ajoute ou met à jour des expositions, puis vérifie
  python3 veille/veille.py verifier                     vérifie les deux fichiers

trouvailles.json : liste d'expositions au format de expositions.json, sans « id » ni « vu_le ».
Affiche ce qui est nouveau ou modifié. Retire les expositions finies depuis plus de 30 jours.
"""
import datetime as dt, json, pathlib, re, sys, unicodedata

ICI = pathlib.Path(__file__).resolve().parent
EXPOS, INSTS = ICI / "expositions.json", ICI / "institutions.json"
CHAMPS = {"inst", "resume_source", "portrait", "titre", "artistes", "commissaires", "type", "debut", "fin", "lieu", "ville", "resume", "lien", "a_confirmer", "evenements",
          "genre", "heure", "visuel"}


def cle(t):
    t = unicodedata.normalize("NFD", t.lower())
    return re.sub(r"[^a-z0-9]+", "-", "".join(c for c in t if not unicodedata.combining(c))).strip("-")


def lire(p, defaut):
    return json.loads(p.read_text("utf-8")) if p.exists() else defaut


def date_ok(v):
    try:
        return v == "" or dt.date.fromisoformat(v).isoformat() == v
    except (ValueError, TypeError):
        return False


def verifier(d, insts):
    err, ids = [], set()
    connus = {i["id"] for i in insts}
    if len(connus) != len(insts):
        err.append("institution en double")
    for i in insts:
        if i.get("type") not in ("musee", "galerie", "fondation", "centre", "autre"): err.append(f"{i['id']} : type de lieu inconnu")
    for e in d["expositions"]:
        n = e.get("id", "?")
        if n in ids: err.append(f"{n} : id en double")
        ids.add(n)
        if e.get("inst") not in connus: err.append(f"{n} : institution inconnue {e.get('inst')}")
        if not e.get("titre"): err.append(f"{n} : titre vide")
        if not (date_ok(e.get("debut", "")) and date_ok(e.get("fin", ""))): err.append(f"{n} : date invalide")
        elif e.get("debut") and e.get("fin") and e["fin"] < e["debut"]: err.append(f"{n} : fin avant début")
        if e.get("genre", "") not in ("", "evenement"): err.append(f"{n} : genre inconnu")
        if e.get("genre") and not e.get("debut"): err.append(f"{n} : événement sans date")
        if e.get("type", "") not in ("", "personnelle", "collective"): err.append(f"{n} : type inconnu")
        for x in [e] + e.get("evenements", []):
            if not str(x.get("lien", "")).startswith("https://"): err.append(f"{n} : lien manquant ou non https")
            if x.get("visuel") and not x["visuel"].startswith("https://"): err.append(f"{n} : visuel non https")
        for x in e.get("evenements", []):
            if not x.get("titre") or not x.get("date") or not date_ok(x["date"]) or not date_ok(x.get("fin", "")):
                err.append(f"{n} : événement incomplet")
    return err


def fusionner(d, trouvailles, maintenant):
    par_id = {e["id"]: e for e in d["expositions"]}
    for t in trouvailles:
        inconnus = set(t) - CHAMPS
        if inconnus: raise SystemExit(f"Champs inconnus : {sorted(inconnus)} ({t.get('titre')})")
        i = t["inst"] + "--" + cle(t["titre"])[:70]
        if t.get("genre"): i = (i + "-" + t.get("debut", ""))[:120]
        if i not in par_id:
            par_id[i] = {"id": i, "vu_le": maintenant, **t}
            print("NOUVELLE", t["inst"], "|", t["titre"], "|", t.get("debut", ""), "->", t.get("fin", ""), "|", t["lien"])
            continue
        e = par_id[i]
        for k, v in t.items():
            if k == "evenements":
                deja = {(x["date"], cle(x["titre"])) for x in e.get("evenements", [])}
                plus = [x for x in v if (x["date"], cle(x["titre"])) not in deja]
                if plus:
                    e["evenements"] = e.get("evenements", []) + [{**x, "vu_le": maintenant} for x in plus]
                    for x in plus: print("EVENEMENT", e["titre"], "|", x["date"], x.get("heure", ""), "|", x["titre"], "|", x["lien"])
            elif v not in ("", [], None) and v != e.get(k):
                if k in ("debut", "fin"): print("DATE", e["titre"], "|", k, e.get(k, ""), "->", v)
                e[k] = v
        if e.get("visuel"): e.pop("portrait", None)
    limite = (dt.date.fromisoformat(maintenant[:10]) - dt.timedelta(days=30)).isoformat()
    for e in par_id.values():
        e["evenements"] = sorted(e.get("evenements", []), key=lambda x: (x["date"], x.get("heure", "")))
    d["expositions"] = [e for e in par_id.values() if not e.get("fin") or e["fin"] >= limite]
    d["maj"] = maintenant


def main():
    d = lire(EXPOS, {"maj": "", "expositions": []})
    insts = lire(INSTS, {"institutions": []})["institutions"]
    if len(sys.argv) == 3 and sys.argv[1] == "fusionner":
        fusionner(d, json.loads(pathlib.Path(sys.argv[2]).read_text("utf-8")),
                  dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    elif sys.argv[1:] != ["verifier"]:
        raise SystemExit(__doc__)
    err = verifier(d, insts)
    if err: raise SystemExit("Rien n'est enregistré :\n" + "\n".join(err))
    if sys.argv[1] == "fusionner":
        EXPOS.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"OK : {len(d['expositions'])} expositions, {len(insts)} institutions")


main()
