"""Synchronise uniquement les données publiques du Lodestone, par profil."""
import copy
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parent
DIR = ROOT / "data/lodestone"
PROFILES = ("profil1", "profil2", "profil3")
DOMAIN = "https://fr.finalfantasyxiv.com"
SLOTS = {0:"Arme principale",1:"Arme secondaire",2:"Tête",3:"Torse",4:"Mains",
         6:"Jambes",7:"Pieds",8:"Boucles d’oreilles",9:"Collier",10:"Bracelets",
         11:"Bague 1",12:"Bague 2",13:"Cristal de job"}

def now():
    return datetime.now(timezone.utc).isoformat()

def read(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)

def empty(pid, lid):
    return dict(profilId=pid, lodestoneId=lid, syncStatus="non_configure" if not lid else "erreur_cache",
                lastChecked=None, updated=None, name="", world="", portrait="", activeJob=None,
                averageIlvl=None, freeCompany=None, grandCompany=None, title=None,
                jobs={}, gear_by_job={}, gear_status="Aucune collecte", recentChanges=[],
                privacy={"profile":"unknown","jobs":"unknown","gear":"unknown","freeCompany":"unknown","grandCompany":"unknown","title":"unknown"})

def clean_item(item):
    item = copy.deepcopy(item)
    name = str(item.get("name", ""))
    item["hq"] = bool(item.get("hq") or "\ue03c" in name or "\ue03d" in name)
    item["name"] = re.sub(r"[\ue03c\ue03d]", "", name).strip()
    return item

def clean_gear(source):
    result = {}
    if not isinstance(source, dict): return result
    for job, value in source.items():
        if not job.strip() or not isinstance(value, dict): continue
        g = copy.deepcopy(value)
        g["items"] = [clean_item(i) for i in g.get("items", []) if isinstance(i,dict)]
        g["history"] = [{**h,"items":[clean_item(i) for i in h.get("items",[]) if isinstance(i,dict)]}
                        for h in g.get("history", [])[:20] if isinstance(h,dict)]
        result[job] = g
    return result

def cached(pid, lid):
    old = read(DIR / f"{pid}.json")
    if str(old.get("lodestoneId", "")) != lid:
        old = {}
    # Les anciennes données ne correspondent qu'au personnage original.
    if not old and pid == "profil1" and lid == "63154780":
        old = read(ROOT / "character.json")
        if old.get("lodestoneId") not in (None, lid):
            old = {}
    result = {**empty(pid,lid), **old, "profilId":pid,"lodestoneId":lid}
    result["gear_by_job"] = clean_gear(result.get("gear_by_job"))
    result["recentChanges"] = result.get("recentChanges",[])[:20]
    return result

def normalize(s):
    return ''.join(c for c in unicodedata.normalize("NFD", s.casefold()) if not unicodedata.combining(c))

def txt(root, selector):
    x = root.select_one(selector)
    return x.get_text(" ", strip=True) if x else ""

def public_field(root, selectors):
    value = txt(root, selectors)
    return value or None

def icon_key(im):
    return urlsplit(im.get("src","")).path if im else ""

def job_rows(j):
    return j.select(".character__job li, .character__job__list li, li.character__job, li.character__job__list")

def parse_jobs(j):
    jobs = {}
    for li in job_rows(j):
        level = txt(li, ".character__job__level")
        if not re.fullmatch(r"\d+",level): continue
        label = txt(li, ".character__job__name")
        if not label:
            im = li.select_one("img[alt]")
            label = im.get("alt","").strip() if im else ""
        if label:
            jobs[label] = int(level)
    return jobs

def active_job(s, j, jobs):
    current = s.select_one(".character__class_icon img, .character__class__icon img")
    key = icon_key(current)
    active = set()
    if key:
        for li in job_rows(j):
            if any(icon_key(im)==key for im in li.select("img")):
                n = txt(li,".character__job__name")
                if n in jobs: active.add(n)
                active.update(im.get("alt","").strip() for im in li.select("img[alt]") if im.get("alt","").strip() in jobs)
    if len(active)==1: return next(iter(active))
    if len(active)>1: return None
    labels = []
    for el in s.select(".character__class__name, .character__class__icon, .character__class_icon, .character__class__data, .character__class__level"):
        labels.append(el.get_text(" ",strip=True))
        for im in el.select("img"):
            labels.extend([im.get("alt",""), im.get("title","")])
    active = {n for n in jobs if n and any(re.search(r'(?<!\w)'+re.escape(normalize(n))+r'(?!\w)',normalize(l)) for l in labels)}
    return next(iter(active)) if len(active)==1 else None

def explicit_private(root):
    # N'interprète pas une page vide / un mauvais sélecteur comme une section privée.
    messages = root.select(".parts__privacy, .character__privacy, .parts__error, .character__job__message, .character__private")
    return any(re.search(r"priv[ée]e?|non publi|masqu[ée]|private", x.get_text(" ",strip=True), re.I) for x in messages)

def session():
    import requests
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry
    s = requests.Session()
    s.headers.update({"User-Agent":"Personal FF14 dashboard (public profile sync)"})
    retry = Retry(total=2, connect=2, read=2, status=2, backoff_factor=1,
                  status_forcelist=[429,500,502,503,504], allowed_methods=["GET"],
                  respect_retry_after_header=True)
    s.mount("https://",HTTPAdapter(max_retries=retry))
    return s

def get(s, url, *, tooltip=False, referer=None):
    from bs4 import BeautifulSoup
    headers = {"X-Requested-With":"XMLHttpRequest","Referer":referer} if tooltip else {}
    r = s.get(url,timeout=(10,25),headers=headers)
    r.raise_for_status()
    return BeautifulSoup(r.text,"html.parser")

def collect(s, pid, lid, old):
    if not re.fullmatch(r"\d+", lid):
        raise ValueError("ID Lodestone invalide : chiffres uniquement")
    base = f"{DOMAIN}/lodestone/character/{lid}/"
    p = get(s, base)
    name = txt(p,".frame__chara__name")
    if not name: raise RuntimeError("Profil inaccessible ou structure du Lodestone modifiée")
    j = get(s,base+"class_job/")
    jobs = parse_jobs(j)
    private_jobs = not jobs and explicit_private(j)
    if not jobs and not private_jobs:
        raise RuntimeError("Niveaux introuvables : vérifier les sélecteurs du Lodestone")
    d = {**empty(pid,lid), "name":name,"world":txt(p,".frame__chara__world"),"jobs":jobs,
         "gear_by_job":clean_gear(old.get("gear_by_job",{})), "recentChanges":old.get("recentChanges",[])[:20]}
    portrait = p.select_one(".character__detail__image img")
    if portrait and portrait.get("src"): d["portrait"] = urljoin(base, portrait["src"])
    d["title"] = public_field(p,".frame__chara__title, .character__title")
    d["freeCompany"] = public_field(p,".character__freecompany__name, .character__freecompany__name a")
    d["grandCompany"] = public_field(p,".character__grandcompany__name, .character__grandcompany")
    for field in ("title","freeCompany","grandCompany"):
        d["privacy"][field] = "public" if d[field] else "unknown"
    d["privacy"]["profile"] = "public"
    d["privacy"]["jobs"] = "private" if private_jobs else "public"
    d["activeJob"] = active_job(p,j,jobs)
    ilvl = txt(p,".character__itemlevel, .character__item_level, .character__average_item_level, .character__ilvl")
    match = re.search(r"\d+",ilvl)
    if match: d["averageIlvl"] = int(match.group())
    d["updated"] = d["lastChecked"] = now()
    changes = []
    for job, level in jobs.items():
        prior = old.get("jobs",{}).get(job)
        if isinstance(prior,int) and level>prior:
            changes.append({"kind":"level","job":job,"from":prior,"to":level,"updated":d["updated"]})
        elif prior is None and old.get("updated"):
            changes.append({"kind":"job","job":job,"to":level,"updated":d["updated"]})
    links = p.select('.character__view [data-lazy_load_url*="/equipment/tooltip/"]')
    items = []
    failures = []
    if d["activeJob"]:
        for el in links:
            endpoint=el.get("data-lazy_load_url","")
            try:
                url = urljoin(base,endpoint)
                if urlsplit(url).hostname != urlsplit(DOMAIN).hostname: raise ValueError("URL non autorisée")
                slot = int(urlsplit(url).path.rstrip("/").split("/")[-1])
                im=el.select_one("img.character__item_icon__img")
                icon=urljoin(base,im.get("src","")) if im and im.get("src") else ""
                detail=get(s,url,tooltip=True,referer=base)
                title=txt(detail,".db-tooltip__item__name, .db-tooltip__item__name__text, .character__item__name, .db-tooltip__item__title")
                if not title: raise RuntimeError("Nom d’objet introuvable")
                match=re.search(r"Niveau d[’' ]objet\s*[:：]?\s*(\d+)",detail.get_text(" ",strip=True),re.I)
                category=txt(detail,".db-tooltip__item__category, .character__item__category") or SLOTS.get(slot,"Équipement")
                items.append(clean_item({"name":title,"icon":icon,"ilvl":int(match.group(1)) if match else None,
                                         "category":category,"slot":slot,"slotName":SLOTS.get(slot,"Équipement")}))
            except Exception as exc:
                failures.append(str(exc)[:200])
            finally:
                time.sleep(0.45)
    job = d["activeJob"]
    if job and links and len(items)==len(links) and not failures:
        previous=d["gear_by_job"].get(job,{})
        history=previous.get("history",[])
        if previous.get("items")!=items:
            history=([{"updated":d["updated"],"items":items}]+history)[:20]
            changes.append({"kind":"gear","job":job,"updated":d["updated"],"items":len(items)})
        d["gear_by_job"][job]={"items":items,"updated":d["updated"],"history":history}
        d["gear_status"]="Équipement enregistré : "+job
        d["privacy"]["gear"]="public"
    else:
        d["privacy"]["gear"]="private" if not links and explicit_private(p) else "unknown"
        if d["privacy"]["gear"] == "private":
            d["gear_by_job"] = {}
        if failures:
            # Une erreur de requête tooltip doit préserver l'intégralité de la dernière collecte valide.
            raise RuntimeError("Collecte équipement incomplète : "+failures[0])
        d["gear_status"]="Équipement non identifié ; anciennes données conservées."
    d["recentChanges"]=(changes + d["recentChanges"])[:20]
    d["syncStatus"]="ok"
    return d

def sync_profile(pid,lid,s=None):
    old=cached(pid,lid)
    checked = now()
    if not lid:
        result = {**empty(pid,lid),"lastChecked":checked}
    else:
        try:
            result=collect(s,pid,lid,old)
        except Exception as exc:
            result={**old,"syncStatus":"erreur_cache","lastChecked":checked,
                    "syncError":f"{type(exc).__name__}: {str(exc)[:250]}"}
            print(f"{pid}: {result['syncError']}")
    write(DIR/f"{pid}.json",result)
    if pid=="profil1": write(ROOT/"character.json",result)
    print(f"{pid}: {result['syncStatus']}")
    return result

def main():
    config=read(ROOT/"config/characters.json")
    if not all(isinstance(config.get(pid),dict) for pid in PROFILES):
        raise ValueError("config/characters.json doit contenir les 3 profils")
    results=[]
    with session() as s:
        for i,pid in enumerate(PROFILES):
            lid=str(config[pid].get("lodestoneId") or "").strip()
            if i and lid: time.sleep(4)
            results.append(sync_profile(pid,lid,s))
    write(DIR/"index.json",{p["profilId"]:{k:p[k] for k in ("profilId","lodestoneId","name","world","syncStatus","lastChecked","updated")} for p in results})

if __name__=="__main__": main()
