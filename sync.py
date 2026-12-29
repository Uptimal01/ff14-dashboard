"""Synchronise uniquement les données publiques du Lodestone, par profil."""
import copy
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs

ROOT = Path(__file__).resolve().parent
DIR = ROOT / "data/lodestone"
PROFILES = ("profil1", "profil2", "profil3")
COLLECTIONS = {"mounts": "mount", "minions": "minion"}
MAX_COLLECTION_TOTAL = 10000
MAX_ACHIEVEMENT_PAGES = 15
MAX_PROGRESS_DAYS = 180
CATALOG_URL = "https://ffxivcollect.com"
# Au plus 48 nouveaux noms par exécution, mutualisés entre les profils.
# Les identifiants et totaux sont disponibles dès la première collecte.
MAX_NEW_COLLECTION_NAMES = 48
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

def empty_collection(status="pending", checked=None):
    return {"status":status,"total":None,"items":[],"lastChecked":checked,"updated":None}

def empty_achievements(status="pending", checked=None):
    return {"status":status,"total":None,"reportedTotal":None,"points":None,"items":[],"pages":0,"lastChecked":checked,"updated":None}

def empty(pid, lid):
    return dict(profilId=pid, lodestoneId=lid, syncStatus="non_configure" if not lid else "erreur_cache",
                lastChecked=None, updated=None, name="", world="", portrait="", activeJob=None,
                averageIlvl=None, freeCompany=None, grandCompany=None, title=None,
                jobs={}, gear_by_job={}, gear_status="Aucune collecte", recentChanges=[],
                achievements=empty_achievements("pending" if lid else "not_configured"), progressHistory=[],
                collections={k:empty_collection("pending" if lid else "not_configured") for k in COLLECTIONS},
                privacy={"profile":"unknown","jobs":"unknown","gear":"unknown","freeCompany":"unknown","grandCompany":"unknown","title":"unknown"})

def adaptive_ilvl(name, description=""):
    """Les pièces évolutives affichent leur iLvl nominal, pas leur iLvl effectif."""
    name = normalize(name)
    desc = normalize(description).replace("’", "'")
    # Compatibilité avec les anciennes collectes, sans description du tooltip.
    known = (("halone" in name or "azeyma" in name or "menphina" in name or "aetheryte" in name or "etherite" in name or "etheree" in name)
             and ("oreille" in name or "earring" in name))
    return known or bool(re.search(r"niveau d[' ]objet.{0,120}(?:varie|varient|s.adapte)|(?:attributes and item level|item level and attributes) vary", desc))

def clean_item(item):
    item = copy.deepcopy(item)
    name = str(item.get("name", ""))
    item["hq"] = bool(item.get("hq") or "\ue03c" in name or "\ue03d" in name)
    item["name"] = re.sub(r"[\ue03c\ue03d]", "", name).strip()
    if item.get("adaptiveIlvl") is True or adaptive_ilvl(item["name"]):
        item["adaptiveIlvl"] = True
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

def collection_tooltip_path(kind, lid, item_id):
    return f"/lodestone/character/{lid}/{kind}/tooltip/{item_id}"

def official_icon(value):
    """Only public HTTPS images hosted by Square Enix. Store the URL, not the image."""
    if not isinstance(value,str) or not value.strip(): return ""
    try:
        u=urlsplit(urljoin(DOMAIN,value))
        host=u.hostname or ""
        if u.scheme=="https" and not u.username and not u.password and (host=="finalfantasyxiv.com" or host.endswith(".finalfantasyxiv.com") or host=="ffxiv.com" or host.endswith(".ffxiv.com")):
            return u.geturl()
    except ValueError: pass
    return ""

def parse_collection(root, key, lid):
    """Identifiants officiels indépendants du joueur et lien vers l'icône publique."""
    kind = COLLECTIONS[key]
    content = root.select_one(".character__content.selected, .character__content")
    if not content:
        raise ValueError("Section de collection introuvable")
    total_el = content.select_one(".minion__sort__total span")
    if not total_el:
        message = content.get_text(" ",strip=True)
        if explicit_private(content) or re.search(r"priv[ée]e?|non publi|n.a pas rendu.{0,60}public|not publicly|not public|private",message,re.I):
            return "private", None, []
        raise ValueError("Total de collection absent")
    total_text = re.sub(r"[\s,]", "", total_el.get_text(strip=True))
    if not total_text.isdigit() or int(total_text)>MAX_COLLECTION_TOTAL:
        raise ValueError("Total de collection invalide")
    total = int(total_text)
    pattern = re.compile(re.escape(collection_tooltip_path(kind,lid,""))+r"([0-9a-f]{40})/?",re.I)
    found = {}
    rows = content.select(f"li.{kind}__list_icon[data-tooltip_href]")
    for row in rows:
        endpoint = row.get("data-tooltip_href","")
        u = urlsplit(urljoin(DOMAIN, endpoint))
        if u.scheme!="https" or u.netloc!=urlsplit(DOMAIN).netloc or u.query or u.fragment:
            continue
        match=pattern.fullmatch(u.path)
        if match:
            item_id=match.group(1).lower()
            found[item_id]={"id":item_id,"name":""}
            im=row.select_one("img")
            if im:
                icon=official_icon(im.get("data-src") or im.get("data-original") or im.get("src") or "")
                if icon: found[item_id]["icon"]=icon
    # Un total fiable peut être affiché même si la liste est incomplète.
    # Ne jamais déduire les objets manquants d'une liste partielle.
    complete=len(found)==total and len(rows)==total
    return ("ok" if complete else "incomplete"),total,list(found.values())

def collection_page(s, url, *, referer=None, tooltip=False):
    """Ne suit pas une redirection vers une autre fiche ou une page de connexion."""
    from bs4 import BeautifulSoup
    headers={"X-Requested-With":"XMLHttpRequest","Referer":referer} if tooltip else {}
    r=s.get(url, timeout=(10,20),headers=headers)
    r.raise_for_status()
    final=urlsplit(r.url)
    expected=urlsplit(url)
    if final.scheme!="https" or final.netloc!=expected.netloc or final.path.rstrip("/")!=expected.path.rstrip("/") or (expected.query and parse_qs(final.query)!=parse_qs(expected.query)):
        raise ValueError("Page Lodestone redirigée")
    return BeautifulSoup(r.text,"html.parser")

class CollectionNames:
    def __init__(self, previous=(), budget=MAX_NEW_COLLECTION_NAMES):
        self.cache = {}
        self.remaining = budget
        self.failures = 0
        for d in previous:
            collections=d.get("collections",{})
            if not isinstance(collections,dict): continue
            for kind in COLLECTIONS:
                group=collections.get(kind,{})
                if not isinstance(group,dict): continue
                items=group.get("items",[])
                if not isinstance(items,list): continue
                for item in items:
                    if not isinstance(item,dict): continue
                    i,n=item.get("id"),item.get("name")
                    if isinstance(i,str) and re.fullmatch(r"[0-9a-f]{40}",i) and isinstance(n,str) and n.strip() and len(n)<=160:
                        self.cache[(kind,i)]=n.strip()

    def name(self, s, key, lid, item_id, page):
        cache_key=(key,item_id)
        if cache_key in self.cache: return self.cache[cache_key]
        if self.remaining<=0 or self.failures>=3: return ""
        self.remaining-=1
        kind=COLLECTIONS[key]
        try:
            url=DOMAIN+collection_tooltip_path(kind,lid,item_id)
            details=collection_page(s,url,tooltip=True,referer=page)
            name=txt(details,f"h4.{kind}__header__label")
            if not name or len(name)>160: raise ValueError("Nom de collection introuvable")
            self.cache[cache_key]=name
            return name
        except Exception:
            self.failures+=1
            return ""
        finally:
            time.sleep(0.45)

def collect_collection(s, key, lid, names):
    checked=now()
    url=f"{DOMAIN}/lodestone/character/{lid}/{COLLECTIONS[key]}/"
    try:
        if not re.fullmatch(r"\d+",lid): raise ValueError("ID Lodestone invalide")
        root=collection_page(s,url)
        status,total,items=parse_collection(root,key,lid)
        if status=="private": return empty_collection("private",checked)
        for item in items:
            item["name"]=names.name(s,key,lid,item["id"],url)
        if status=="ok" and any(not item["name"] for item in items):
            status="names_pending"
        return {"status":status,"total":total,"items":items,"lastChecked":checked,"updated":now()}
    except Exception as exc:
        # Si l'accès n'est plus vérifiable, ne republie pas les anciennes possessions.
        print(f"  {key}: {type(exc).__name__}: {str(exc)[:180]}")
        return empty_collection("unavailable",checked)

def collect_collections(s,lid,names):
    return {key:collect_collection(s,key,lid,names) for key in COLLECTIONS}

def catalog_image(value):
    if not isinstance(value,str): return ""
    try:
        u=urlsplit(value)
        return value if u.scheme=="https" and u.hostname=="ffxivcollect.com" and not u.username and not u.password and u.path.startswith("/images/") else ""
    except ValueError: return ""

def parse_catalog(payload):
    rows=payload.get("results") if isinstance(payload,dict) else payload
    if not isinstance(rows,list) or not rows or len(rows)>5000:
        raise ValueError("Catalogue inattendu")
    results={}
    for item in rows:
        if not isinstance(item,dict): continue
        i,n=item.get("id"),item.get("name")
        if not isinstance(i,int) or isinstance(i,bool) or i<=0 or not isinstance(n,str) or not n.strip() or len(n)>160: continue
        sources=[]
        for source in (item.get("sources") if isinstance(item.get("sources"),list) else [])[:20]:
            if not isinstance(source,dict): continue
            label,method=source.get("type"),source.get("text")
            if isinstance(method,str) and method.strip():
                sources.append({"type":label[:100] if isinstance(label,str) else "", "text":method.strip()[:350]})
        row={"id":i,"name":n.strip(),"sources":sources,
             "image":catalog_image(item.get("image")) or catalog_image(item.get("icon")),
             "icon":catalog_image(item.get("icon"))}
        if isinstance(item.get("patch"),str): row["patch"]=item["patch"][:16]
        if isinstance(item.get("tradeable"),bool): row["tradeable"]=item["tradeable"]
        results[i]=row
    if not results: raise ValueError("Catalogue vide")
    return list(results.values())

def refresh_catalog(s):
    """Catalogue communautaire sans paramètres personnels, cache public séparé.
    Un échec ne change jamais les possessions Lodestone ni le cache précédent."""
    path=DIR/"catalog.json"
    old=read(path)
    result={"source":"FFXIV Collect"}
    for kind in COLLECTIONS:
        prior=old.get(kind,{}) if isinstance(old.get(kind),dict) else {}
        try:
            stamp=datetime.fromisoformat(prior.get("updated",""))
            fresh=bool(prior.get("items")) and (datetime.now(timezone.utc)-stamp).total_seconds()<7*86400
        except (ValueError,TypeError): fresh=False
        if fresh:
            result[kind]=prior
            continue
        try:
            r=s.get(f"{CATALOG_URL}/api/{kind}",params={"language":"fr"}, timeout=(8,20))
            r.raise_for_status()
            items=parse_catalog(r.json())
            result[kind]={"status":"ok","updated":now(),"items":items}
        except Exception as exc:
            print(f"Catalogue {kind}: {type(exc).__name__}")
            result[kind]={**prior,"status":"cache" if prior.get("items") else "unavailable"}
    write(path,result)

def achievement_meta(root):
    """Counters taken from the actual history screen, not calculated from points or pages."""
    content=root.select_one("#anchor_achievement, .character__content.selected, .character__content")
    if not content:return {"reportedTotal":None,"points":None}
    def num(selector):
        node=content.select_one(selector)
        if not node:return None
        m=re.fullmatch(r"([0-9][0-9\s,.\u202f]*)\s*(?:articles?|items?)?",node.get_text(" ",strip=True),re.I)
        if not m:return None
        value=re.sub(r"[\s,.]", "",m.group(1))
        n=int(value) if value.isdigit() else -1
        return n if 0<=n<=1000000 else None
    return {"reportedTotal":num(".parts__total"),"points":num(".achievement__point")}

def achievement_details(a):
    label_node=a.select_one(".entry__activity__txt")
    label=(label_node or a).get_text(" ",strip=True)
    label=re.sub(r"^[-–]\s*","",label).strip()
    if not label:label=a.parent.get_text(" ",strip=True)
    result={"name":label[:240]}
    # French Lodestone identifies the category and title within the activity sentence.
    m=re.fullmatch(r'Haut fait\s+(.+?)\s+["“«]\s*(.+?)\s*["”»]\s+accompli[.!]?',label,re.I)
    if m:
        result["category"]=m.group(1).strip()[:100]
        result["name"]=m.group(2).strip()[:240]
    # The Lodestone displays its date client-side; read only the timestamp, never execute scripts.
    time_node=a.select_one("time.entry__activity__time, time")
    if time_node:
        timestamp=re.search(r"ldst_strftime\(\s*(\d{9,11})\s*,",time_node.get_text(" ",strip=True)+" "+" ".join(x.get_text() for x in time_node.select("script")))
        if timestamp:
            try:
                dt=datetime.fromtimestamp(int(timestamp.group(1)),timezone.utc)
                if 2010<=dt.year<=2100:result["obtainedAt"]=dt.isoformat()
            except (ValueError,OverflowError,OSError):pass
        elif re.fullmatch(r"\d{4}-\d{2}-\d{2}",time_node.get("datetime","")):
            try: result["obtainedDate"]=datetime.fromisoformat(time_node["datetime"]).date().isoformat()
            except ValueError:pass
    im=a.select_one("img")
    icon=official_icon(im.get("src","")) if im else ""
    if icon:result["icon"]=icon
    return result

def parse_achievements(root,lid):
    """Only public achievement links belonging to the requested character."""
    content=root.select_one("#anchor_achievement, .character__content.selected, .character__content") or root
    base=f"{DOMAIN}/lodestone/character/{lid}/achievement/"
    message=content.get_text(" ",strip=True)
    pattern=re.compile(rf"/lodestone/character/{re.escape(lid)}/achievement/detail/(\d+)/?")
    rows={}
    for a in content.select('a[href*="/achievement/detail/"], a[href^="detail/"]'):
        u=urlsplit(urljoin(base,a.get("href","")))
        m=pattern.fullmatch(u.path)
        if u.scheme!="https" or u.hostname!=urlsplit(DOMAIN).hostname or not m: continue
        if m.group(1) in rows:continue
        details=achievement_details(a)
        if not details["name"]:continue
        rows[m.group(1)]={"id":m.group(1),**details}
    if not rows:
        if explicit_private(content) or re.search(r"n.a pas rendu.{0,80}public|hauts faits.{0,50}priv[ée]|not publicly|private|vous n.avez pas accès à cette page",message,re.I):
            return "private", [], []
        # No fake zero on an error or markup change. Only an explicit real counter of zero is accepted.
        if achievement_meta(root)["reportedTotal"]==0:return "ok", [], []
        return "unavailable", [], []
    pages=set()
    for a in root.select('a[href*="page="]'):
        u=urlsplit(urljoin(base,a.get("href","")))
        if u.scheme=="https" and u.hostname==urlsplit(DOMAIN).hostname and u.path.rstrip("/")==f"/lodestone/character/{lid}/achievement":
            for p in parse_qs(u.query).get("page",[]):
                if p.isdigit() and 1<=int(p)<=10000:pages.add(int(p))
    for m in re.finditer(r"(?i)page\s*(\d+)\s*(?:sur|of|/)\s*(\d+)",root.get_text(" ",strip=True)):
        if 1<=int(m.group(2))<=10000:pages.add(int(m.group(2)))
    return "ok",list(rows.values()),sorted(pages)

def collect_achievements(s,lid,page_limit=MAX_ACHIEVEMENT_PAGES):
    checked=now(); base=f"{DOMAIN}/lodestone/character/{lid}/achievement/"
    rows={}; page=1; expected=1; completed=0; meta={"reportedTotal":None,"points":None}; mismatch=False
    try:
        while page<=min(expected,page_limit):
            url=base if page==1 else base+f"?page={page}"
            root=collection_page(s,url)
            state,items,pages=parse_achievements(root,lid)
            if state=="private":return empty_achievements("private",checked)
            if state!="ok":
                if page==1:return empty_achievements("unavailable",checked)
                break
            page_meta=achievement_meta(root)
            if page==1:
                meta=page_meta
                if meta["reportedTotal"]==0 and not items:
                    return {**empty_achievements("ok",checked),**meta,"total":0,"pages":1,"updated":now()}
            elif any(meta[k] is not None and page_meta[k] is not None and meta[k]!=page_meta[k] for k in meta):
                mismatch=True
            new={i["id"]:i for i in items if i["id"] not in rows}
            if not new:break
            rows.update(new);completed=page;expected=max([expected,*pages]);page+=1
            if page<=min(expected,page_limit):time.sleep(0.45)
        if not rows:return empty_achievements("unavailable",checked)
        full=completed==expected and not mismatch and (meta["reportedTotal"] is None or meta["reportedTotal"]==len(rows))
        status="ok" if full else "incomplete"
        return {"status":status,"total":len(rows) if full else None,**meta,"items":list(rows.values()),"pages":completed,"lastChecked":checked,"updated":now()}
    except Exception as exc:
        print(f"  achievements: {type(exc).__name__}")
        if rows:return {"status":"incomplete","total":None,**meta,"items":list(rows.values()),"pages":completed,"lastChecked":checked,"updated":now()}
        return empty_achievements("unavailable",checked)

def progress_history(result,old):
    """One actually observed sample per UTC date; no historical estimates."""
    prior=old.get("progressHistory",[])
    samples=[copy.deepcopy(p) for p in prior if isinstance(p,dict) and isinstance(p.get("date"),str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}",p["date"])] if isinstance(prior,list) else []
    # Explicitly private categories are stripped from past observations.
    # Temporary errors retain previous dated observations, never a new value.
    collectable=list(COLLECTIONS)+["achievements"]
    public_jobs=result.get("privacy",{}).get("jobs")=="public"
    gear_privacy=result.get("privacy",{}).get("gear")
    current={k:result.get("collections",{}).get(k,{}) for k in COLLECTIONS}
    current["achievements"]=result.get("achievements",{})
    allowed={k:current[k].get("status") in ("ok","names_pending","incomplete") and isinstance(current[k].get("total"),int) for k in collectable}
    for sample in samples:
        if result.get("privacy",{}).get("jobs")=="private":sample.pop("jobs",None)
        if gear_privacy=="private":sample.pop("ilvl",None)
        for k in collectable:
            if current[k].get("status")=="private":sample.pop(k,None)
        if current["achievements"].get("status")=="private":sample.pop("achievementPoints",None)
    if result.get("syncStatus")=="ok":
        date=now()[:10]
        sample=next((p for p in samples if p["date"]==date),{"date":date})
        if public_jobs:sample["jobs"]={k:v for k,v in result.get("jobs",{}).items() if isinstance(v,int) and 1<=v<=100}
        if gear_privacy=="public" and isinstance(result.get("averageIlvl"),int):sample["ilvl"]=result["averageIlvl"]
        for k in collectable:
            if allowed[k]:sample[k]=current[k]["total"]
        points=current["achievements"].get("points")
        if current["achievements"].get("status") in ("ok","incomplete") and isinstance(points,int) and not isinstance(points,bool) and 0<=points<=1000000:sample["achievementPoints"]=points
        samples=[p for p in samples if p["date"]!=date]+[sample]
    return sorted(samples,key=lambda p:p["date"])[-MAX_PROGRESS_DAYS:]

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
                description=detail.get_text(" ",strip=True)
                match=re.search(r"Niveau d[’' ]objet\s*[:：]?\s*(\d+)",description,re.I)
                category=txt(detail,".db-tooltip__item__category, .character__item__category") or SLOTS.get(slot,"Équipement")
                items.append(clean_item({"name":title,"icon":icon,"ilvl":int(match.group(1)) if match else None,
                                         "category":category,"slot":slot,"slotName":SLOTS.get(slot,"Équipement"),
                                         **({"adaptiveIlvl":True} if adaptive_ilvl(title,description) else {})}))
            except Exception as exc:
                failures.append(str(exc)[:200])
            finally:
                time.sleep(0.45)
    job = d["activeJob"]
    if job and links and len(items)==len(links) and not failures:
        previous=d["gear_by_job"].get(job,{})
        history=previous.get("history",[])
        if [{k:v for k,v in x.items() if k!="adaptiveIlvl"} for x in previous.get("items",[])] != [{k:v for k,v in x.items() if k!="adaptiveIlvl"} for x in items]:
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

def sync_profile(pid,lid,s=None,names=None):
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
    # Les collections sont indépendantes des niveaux et de l'équipement.
    if lid and s is not None and re.fullmatch(r"\d+",lid):
        result["collections"]=collect_collections(s,lid,names if names is not None else CollectionNames([old]))
        for k,v in result["collections"].items(): print(f"{pid}: {k}: {v['status']} ({v['total'] if v['total'] is not None else '—'})")
    if lid and s is not None and re.fullmatch(r"\d+",lid):
        try:
            result["achievements"]=collect_achievements(s,lid)
            a=result["achievements"]; print(f"{pid}: hauts faits: {a['status']} ({len(a.get('items',[]))} relevés; points={a.get('points')})")
        except Exception as exc:
            print(f"{pid}: hauts faits indisponibles ({type(exc).__name__})")
            result["achievements"]=empty_achievements("unavailable",checked)
    elif not lid:
        result["achievements"]=empty_achievements("not_configured",checked)
    if lid and s is not None:
        result["progressHistory"]=progress_history(result,old)
    elif lid:
        result["progressHistory"]=old.get("progressHistory",[])
    write(DIR/f"{pid}.json",result)
    if pid=="profil1": write(ROOT/"character.json",result)
    print(f"{pid}: {result['syncStatus']}")
    return result

def main():
    config=read(ROOT/"config/characters.json")
    if not all(isinstance(config.get(pid),dict) for pid in PROFILES):
        raise ValueError("config/characters.json doit contenir les 3 profils")
    results=[]
    names=CollectionNames([cached(pid,str(config[pid].get("lodestoneId") or "").strip()) for pid in PROFILES])
    with session() as s:
        for i,pid in enumerate(PROFILES):
            lid=str(config[pid].get("lodestoneId") or "").strip()
            if i and lid: time.sleep(4)
            results.append(sync_profile(pid,lid,s,names))
        # External catalogue is optional and isolated from published profile updates.
        try: refresh_catalog(s)
        except Exception as exc: print(f"Catalogue indisponible: {type(exc).__name__}")
    write(DIR/"index.json",{p["profilId"]:{k:p[k] for k in ("profilId","lodestoneId","name","world","syncStatus","lastChecked","updated")} for p in results})

if __name__=="__main__": main()
