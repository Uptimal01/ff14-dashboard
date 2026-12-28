import requests, json, re
from bs4 import BeautifulSoup
from datetime import datetime, timezone
from pathlib import Path
base='https://fr.finalfantasyxiv.com/lodestone/character/63154780/'
def get(suffix=''):
    r=requests.get(base+suffix,timeout=40,headers={'User-Agent':'Personal FF14 dashboard (public profile sync)'})
    r.raise_for_status(); return BeautifulSoup(r.text,'html.parser')
def txt(s,selector):
    x=s.select_one(selector); return x.get_text(' ',strip=True) if x else ''
s=get(); name=txt(s,'.frame__chara__name'); world=txt(s,'.frame__chara__world'); portrait=s.select_one('.character__detail__image img')
if not name: raise RuntimeError('Profil inaccessible ou structure modifiée')
j=get('class_job/'); jobs={}
for li in j.select('.character__job li, .character__job__list li'):
    n=txt(li,'.character__job__name'); level=txt(li,'.character__job__level')
    if n and re.fullmatch(r'\d+',level): jobs[n]=int(level)
# Some layouts use a job icon with an alt label instead of a name element.
for li in j.select('li'):
    level=txt(li,'.character__job__level'); im=li.select_one('img[alt]')
    if im and re.fullmatch(r'\d+',level): jobs.setdefault(im['alt'],int(level))
if not jobs: raise RuntimeError('Niveaux introuvables : vérifier les sélecteurs Lodestone')
data={'name':name,'world':world,'portrait':portrait.get('src','') if portrait else '', 'jobs':jobs,'updated':datetime.now(timezone.utc).isoformat()}
# Preserve previous snapshots when the current job or equipment cannot be identified.
path=Path('character.json')
old=json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
data['gear_by_job']=old.get('gear_by_job',{})
from urllib.parse import urljoin
import unicodedata
def norm(x):
    return ''.join(c for c in unicodedata.normalize('NFD',x.casefold()) if not unicodedata.combining(c))
# Identify the active job only from the character's current class display.
labels=[]
for el in s.select('.character__class__name, .character__class__icon, .character__class__data, .character__class__level'):
    labels.append(el.get_text(' ',strip=True))
    for im in el.select('img'):
        labels.extend([im.get('alt',''),im.get('title','')])
active=[]
for n in jobs:
    if any(re.search(r'(?<!\w)'+re.escape(norm(n))+r'(?!\w)',norm(label)) for label in labels): active.append(n)
items=[]
for el in s.select('.character__item'):
    title=txt(el,'.db-tooltip__item__name, .character__item__name')
    if not title: continue
    im=el.select_one('.character__item__icon img, img')
    text=el.get_text(' ',strip=True)
    match=re.search(r"Niveau d[’' ]objet\s*[:：]?\s*(\d+)",text,re.I)
    icon=urljoin(base,im.get('src','')) if im and im.get('src') else ''
    category=txt(el,'.db-tooltip__item__category, .character__item__category')
    items.append({'name':title,'icon':icon,'ilvl':int(match.group(1)) if match else None,'category':category})
if len(active)==1 and items:
    job=active[0]; previous=data['gear_by_job'].get(job,{})
    history=previous.get('history',[])
    if previous.get('items')!=items:
        history=([{'updated':data['updated'],'items':items}]+history)[:20]
    data['gear_by_job'][job]={'items':items,'updated':data['updated'],'history':history}
    data['gear_status']='Équipement enregistré : '+job
else:
    data['gear_status']='Équipement non identifié : '+str(len(active))+' classe(s), '+str(len(items))+' objet(s). Anciennes données conservées.'
print(data['gear_status'])
Path('character.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
