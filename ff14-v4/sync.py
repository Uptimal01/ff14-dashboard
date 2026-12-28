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
Path('character.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
