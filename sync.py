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
    if im and im.get('alt','').strip() and re.fullmatch(r'\d+',level): jobs.setdefault(im['alt'].strip(),int(level))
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
for el in s.select('.character__class__name, .character__class__icon, .character__class_icon, .character__class__data, .character__class__level'):
    labels.append(el.get_text(' ',strip=True))
    for im in el.select('img'):
        labels.extend([im.get('alt',''),im.get('title','')])
# Match the active job icon to the class/job page, not an empty alt label.
from urllib.parse import urlsplit
current=s.select_one('.character__class_icon img, .character__class__icon img')
def icon_key(im):
    return urlsplit(im.get('src','')).path if im else ''
key=icon_key(current)
active=[]
if key:
    for li in j.select('li'):
        if not any(icon_key(im)==key for im in li.select('img')): continue
        n=txt(li,'.character__job__name')
        if n in jobs: active.append(n)
        else:
            active.extend(im.get('alt','').strip() for im in li.select('img[alt]') if im.get('alt','').strip() in jobs)
active=list(dict.fromkeys(active))
if not active:
    active=[n for n in jobs if n.strip() and any(re.search(r'(?<!\w)'+re.escape(norm(n))+r'(?!\w)',norm(label)) for label in labels)]
print('Classes actives détectées :',repr(active))
items=[]
slots={0:'Arme principale',1:'Arme secondaire',2:'Tête',3:'Torse',4:'Mains',6:'Jambes',7:'Pieds',8:'Boucles d’oreilles',9:'Collier',10:'Bracelets',11:'Bague',12:'Bague',13:'Cristal de job'}
links=s.select('.character__view [data-lazy_load_url*="/equipment/tooltip/"]')
print(f'{len(links)} emplacements équipés détectés')
for el in links if len(active)==1 else []:
    endpoint=el['data-lazy_load_url']
    slot=int(endpoint.rstrip('/').split('/')[-1])
    im=el.select_one('img.character__item_icon__img')
    icon=urljoin(base,im.get('src','')) if im and im.get('src') else ''
    try:
        r=requests.get(urljoin(base,endpoint),timeout=20,headers={'User-Agent':'Personal FF14 dashboard (public profile sync)','X-Requested-With':'XMLHttpRequest','Referer':base})
        r.raise_for_status()
        detail=BeautifulSoup(r.text,'html.parser')
        title=txt(detail,'.db-tooltip__item__name, .db-tooltip__item__name__text, .character__item__name, .db-tooltip__item__title')
        text=detail.get_text(' ',strip=True)
        match=re.search(r"Niveau d[’' ]objet\s*[:：]?\s*(\d+)",text,re.I)
        category=txt(detail,'.db-tooltip__item__category, .character__item__category') or slots.get(slot,'Équipement')
        if not title:
            print(f'Emplacement {slot}: nom introuvable')
            continue
        items.append({'name':title,'icon':icon,'ilvl':int(match.group(1)) if match else None,'category':category})
    except requests.RequestException as exc:
        print(f'Emplacement {slot}: {exc}')
if len(active)==1 and items and len(items)==len(links):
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

