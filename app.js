const $ = id => document.getElementById(id);
const el=(tag, text='', cls='')=>{ const x=document.createElement(tag); if(text!==undefined)x.textContent=text; if(cls)x.className=cls; return x; };
const append=(parent,...children)=>parent.append(...children);
const profileIds=['profil1','profil2','profil3'];
// Uniquement les données de jeu expressément partagées. Jamais les notes privées.
const collectionKinds={mounts:{label:'Montures',path:'mount'},minions:{label:'Mascottes',path:'minion'}};
const collectionLabels={ok:'À jour',names_pending:'Noms en cours de récupération',incomplete:'Liste incomplète',private:'Privée',unavailable:'Indisponible',pending:'En attente de collecte',not_configured:'Personnage non configuré'};
const sharedKeys=['goalLevel','daily','weekly','dailyTasks','weeklyTasks','dailyTimers','weeklyTimers','gil','poetics','goals','custom','mounts','minions','manualLevels'];
const projectShared=state=>Object.fromEntries(sharedKeys.filter(k=>Object.hasOwn(state,k)).map(k=>[k,state[k]]));
let syncEndpoint='',syncBusy=false,syncMessage='',syncPollUntil=0,syncBaseline={},syncPolling=false;
const rawRepository='https://raw.githubusercontent.com/Uptimal01/ff14-dashboard/main/';

const profileLabels={profil1:'Joueur 1',profil2:'Ami 1',profil3:'Ami 2'};
const groups=[
  {id:'daily',title:'Routine quotidienne',tasks:[
    ['Mission aléatoire : gain de niveaux','XP · 15–25 min'],['Mission aléatoire : donjons de haut niveau','Poétiques · 15–25 min'],
    ['Mission aléatoire : épopée','XP et poétiques · 15–50 min'],['Livraisons de grande compagnie','Artisanat et récolte · 5–20 min'],
    ['Expéditions de servants','Matériaux · 2 min'],['Quêtes des tribus alliées','Réputation · 10–30 min'],
    ['Mandats (facultatif)','XP · 15 min'],['Avancer dans l’épopée','Déblocages · 30 min']]},
  {id:'weekly',title:'Routine hebdomadaire',tasks:[['Carnet d’objectifs','XP et gils'],['Méga Cactpot','PGS'],['Carnet de Khloe (niveau 60, à débloquer)','XP et récompenses']]}
];
const MAX_ROUTINE_TASKS=50,MAX_TIMER_MINUTES=10080;
let routineEditor={context:'',group:'daily',editingId:null},timerViews=[];
const guideCatalog=Array.isArray(globalThis.FF14_GUIDES)?globalThis.FF14_GUIDES:[];
const guideById=new Map(guideCatalog.map(g=>[g.id,g]));
const defaultGuideIds={daily:['roulette-leveling','roulette-high','roulette-msq','gc-supply','retainers','allied-overview','leves','story'],weekly:['challenge-log','mega-cactpot','khloe']};
let selectedGuideId=null,guideReturnPage=null;
let collectionCatalog={},catalogPages={mounts:0,minions:0},achievementPage=0;
const jobs={"Combat":["Paladin","Guerrier","Chevalier noir","Pistosabreur","Mage blanc","Érudit","Astromancien","Sage","Moine","Chevalier dragon","Ninja","Samouraï","Faucheur","Vipère","Barde","Machiniste","Danseur","Mage noir","Invocateur","Mage rouge","Pictomancien","Mage bleu"],
"Artisanat":["Menuisier","Forgeron","Armurier","Orfèvre","Tanneur","Couturier","Alchimiste","Cuisinier"],"Récolte":["Mineur","Botaniste","Pêcheur"]};
const allJobs=Object.values(jobs).flat();
const screens={missions:'Missions',jobs:'Classes',mounts:'Montures',minions:'Mascottes',gear:'Équipement'};
const limits={custom:200,mounts:500,minions:500};
let profile='profil1', page='home', remote={}, configs={}, manual=null, ownerProfile=null,
  currentUser=null, fb=null, stopSnapshot=null, stopMembership=null, membershipStatus="idle", ready=false, authGeneration=0, refreshGeneration=0, writeCount=0;
const fmt=new Intl.DateTimeFormat('fr-CA',{dateStyle:'medium',timeStyle:'short'});
const number=new Intl.NumberFormat('fr-CA');
const formatDate=value=>{const d=new Date(value||'invalid');return Number.isFinite(+d)?fmt.format(d):'Jamais';};
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const asObject=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const str=(x,n)=>typeof x==='string'?x.slice(0,n):'';
const int=(x,min,max, fallback)=>{if(x===''||x===null||x===undefined)return fallback; const n=Number(x);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
const safeUrl=x=>{try{let u=new URL(x);return u.protocol==='https:'?u.href:'';}catch{return '';}};
const cap=(x,n)=>Array.isArray(x)?x.slice(0,n):[];
function period(id,now=Date.now()){
  return id==='daily'?Math.floor((now-15*3600000)/86400000):Math.floor((now-Date.UTC(1970,0,6,8))/604800000);
}
function guideSearchText(value){return normalize(value).replace(/[’']/g,' ').replace(/[^a-z0-9]+/g,' ').trim();}
function linkedGuide(task){
  if(task?.guideId==='')return null;
  if(guideById.has(task?.guideId))return guideById.get(task.guideId);
  const name=guideSearchText(task?.name);
  if(!name)return null;
  const exact=guideCatalog.find(g=>guideSearchText(g.title)===name);
  if(exact)return exact;
  let best=null,score=0;
  for(const g of guideCatalog)for(const alias of g.aliases||[]){
    const term=guideSearchText(alias);
    if(term&&(' '+name+' ').includes(' '+term+' ')&&term.length>score){best=g;score=term.length;}
  }
  return best;
}
function guideLevel(g){
  if(g.level===null)return {status:'variable',text:'Niveau variable'};
  const baseCombat=['Gladiateur','Maraudeur','Pugiliste','Maître d’hast',"Maître d'hast",'Maitre d hast','Archer','Surineur','Élémentaliste','Occultiste','Arcaniste'];
  const combat=[...jobs.Combat.filter(n=>n!=='Mage bleu'),...baseCombat];
  const eligible=g.kind==='Combat'?combat:g.kind==='Artisanat'?jobs.Artisanat:g.kind==='Récolte'?jobs.Récolte:[...allJobs,...baseCombat];
  const levels=eligible.map(name=>officialJob(name)).filter(Number.isInteger);
  if(!levels.length)return {status:'unknown',text:'Niveau non disponible'};
  const value=Math.max(...levels);
  return value>=g.level?{status:'met',text:'Niveau atteint · prérequis à vérifier'}:{status:'below',text:'Niveau relevé '+value+' · requis '+g.level};
}
function guideLevelLabel(g){return g.levelNote||(g.level===null?'Niveau variable':'Niv. '+g.level+(g.kind==='Combat'?' combat':''));}
function guideMatches(g,query,category='all',level='all'){
  if(category!=='all'&&g.category!==category)return false;
  if(level!=='all'&&guideLevel(g).status!==level)return false;
  const hay=guideSearchText([g.title,g.category,g.unlock,g.location,g.prereq,g.rewards,...(g.aliases||[]),...(g.steps||[])].join(' '));
  return guideSearchText(query).split(' ').every(term=>!term||hay.includes(term));
}
function setupGuides(){
  const categories=$('guideCategory'),selector=$('routineGuide');
  for(const name of [...new Set(guideCatalog.map(g=>g.category))].sort((a,b)=>a.localeCompare(b,'fr'))){
    const opt=el('option',name);opt.value=name;categories.append(opt);
  }
  for(const g of [...guideCatalog].sort((a,b)=>a.title.localeCompare(b.title,'fr'))){
    const opt=el('option',g.title+' · '+guideLevelLabel(g));opt.value=g.id;selector.append(opt);
  }
  categories.value='all';$('guideLevel').value='all';selector.value='auto';
}
function openGuide(id,from=page){
  if(!guideById.has(id)){setNotice('Guide indisponible.');return;}
  selectedGuideId=id;guideReturnPage=['home','missions','jobs','mounts','minions','gear'].includes(from)?from:null;
  $('guideSearch').value=guideById.get(id).title;$('guideCategory').value='all';$('guideLevel').value='all';
  show('guides');scrollTo(0,0);
}
function prepareGuideTask(g){
  if(!hasAccess()||!guideById.has(g.id))return;
  show('admin');selectRoutineGroup(g.recommend||'daily');
  $('routineName').value=g.title.slice(0,100);$('routineCategory').value=g.category.slice(0,40);$('routineGuide').value=g.id;
  $('routineMinutes').value=String(g.timerMinutes||0);
  $('routinesAdmin').scrollIntoView?.({block:'start',behavior:'smooth'});
  $('routineName').focus?.();
}
function renderGuides(){
  const list=$('guideList'),detail=$('guideDetail'),matches=guideCatalog.filter(g=>guideMatches(g,$('guideSearch').value,$('guideCategory').value||'all',$('guideLevel').value||'all'));
  $('guideResultCount').textContent=matches.length+' fiche'+(matches.length===1?'':'s');
  $('guideProfile').textContent='Niveaux relevés pour '+labelFor(profile)+'. Le Lodestone n’indique pas tous les déblocages : vérifie les quêtes en jeu.';
  $('guideBack').hidden=!guideReturnPage; $('guideBack').textContent=guideReturnPage==='missions'?'Retour aux missions':'Retour';
  list.replaceChildren();detail.replaceChildren();detail.hidden=!matches.length;
  if(!matches.length){list.append(el('p','Aucun guide trouvé. Essaie un autre mot ou retire un filtre.','empty'));return;}
  if(!matches.some(g=>g.id===selectedGuideId))selectedGuideId=matches[0].id;
  for(const g of matches){
    const b=el('button','','guide-card'+(selectedGuideId===g.id?' selected':''));b.type='button';
    b.setAttribute('aria-pressed',String(selectedGuideId===g.id));b.append(el('strong',g.title),el('small',g.category+' · '+guideLevelLabel(g)));
    const availability=guideLevel(g);b.append(el('span',availability.text,'guide-level '+availability.status));
    b.onclick=()=>{selectedGuideId=g.id;renderGuides();$('guideDetail').scrollIntoView?.({block:'nearest',behavior:'smooth'});};
    list.append(b);
  }
  const g=guideById.get(selectedGuideId),availability=guideLevel(g);
  detail.append(el('div',g.category,'guide-category'),el('h2',g.title));
  const chips=el('div','','guide-meta');chips.append(el('span',guideLevelLabel(g),'pill'),el('span',g.frequency,'pill'),el('span',availability.text,'guide-level '+availability.status));detail.append(chips);
  const section=(title,value)=>{const box=el('div','','guide-fact');box.append(el('h3',title),el('p',value));detail.append(box);};
  section('Déblocage',g.unlock);section('Où aller',g.location);section('Prérequis',g.prereq);
  const steps=el('div','','guide-fact'),ol=el('ol');steps.append(el('h3','Comment faire'));
  for(const text of g.steps)ol.append(el('li',text));steps.append(ol);detail.append(steps);
  section('Récompenses',g.rewards);if(g.tip)section('À retenir',g.tip);
  const sources=el('div','','guide-fact guide-sources');sources.append(el('h3','Sources et détails'));
  for(const source of g.sources||[]){const url=safeUrl(source.url);if(!url)continue;const a=el('a',source.label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';sources.append(a);}
  sources.append(el('small','Consultées le 28 décembre 2026. Les sites externes peuvent contenir des spoilers.'));detail.append(sources);
  if(hasAccess()&&g.recommend){const b=el('button','Ajouter à ma routine '+(g.recommend==='weekly'?'hebdomadaire':'quotidienne'),'action-primary');b.type='button';b.onclick=()=>prepareGuideTask(g);detail.append(b);}
}
function defaultTasks(group){
  const categories=group.id==='daily'?['Combat','Combat','Combat','Artisanat / récolte','Servants','Réputation','Mandats','Épopée']:['Progression','Gold Saucer','Progression'];
  return group.tasks.map(([name,detail],id)=>({id,name,detail,category:categories[id]||'',timerMinutes:group.id==='daily'&&id===4?60:0,guideId:defaultGuideIds[group.id][id]}));
}
function sanitizeTasks(raw){
  const result=[],ids=new Set();
  for(const item of cap(raw,MAX_ROUTINE_TASKS)){
    if(!Number.isInteger(item?.id)||item.id<0||item.id>=MAX_ROUTINE_TASKS||ids.has(item.id))continue;
    const name=str(item.name,100).trim();if(!name)continue;
    ids.add(item.id);
    const task={id:item.id,name,category:str(item.category,40).trim(),detail:str(item.detail,160).trim(),timerMinutes:int(item.timerMinutes,0,MAX_TIMER_MINUTES,0)};
    if(item.guideId===''||guideById.has(item.guideId))task.guideId=item.guideId;
    result.push(task);
  }
  return result;
}
function tasksFor(group,state=manual){
  const raw=state?.[group.id+'Tasks'];
  return Array.isArray(raw)?sanitizeTasks(raw):defaultTasks(group);
}
function timersFor(group,state=manual){
  const raw=asObject(state?.[group.id+'Timers']),result={};
  for(const task of tasksFor(group,state)){
    const end=raw[task.id];
    if(Number.isSafeInteger(end)&&end>0&&end<=8640000000000000)result[task.id]=end;
  }
  return result;
}
function resetFor(group,state=manual){
  const key=period(group.id),value=asObject(state?.[group.id]),ids=new Set(tasksFor(group,state).map(t=>t.id));
  return {key,done:value.key===key?[...new Set(cap(value.done,MAX_ROUTINE_TASKS).filter(i=>ids.has(i)))]:[]};
}
function emptyManual(){return {displayName:'',accent:'#d5ad60',portraitUrl:'',note:'',goalLevel:50,gil:0,poetics:0,
  daily:resetFor(groups[0],{}),weekly:resetFor(groups[1],{}),dailyTasks:defaultTasks(groups[0]),weeklyTasks:defaultTasks(groups[1]),dailyTimers:{},weeklyTimers:{},
  goals:[],custom:[],mounts:[],minions:[],gearNotes:{},manualLevels:{},hiddenSections:[],hiddenJobs:[],sharingEnabled:false};}
function sanitize(raw){
  const d=asObject(raw), legacy=asObject(d.profile), out=emptyManual();
  out.displayName=str(d.displayName,80);out.accent=/^#[0-9a-f]{6}$/i.test(d.accent)?d.accent:out.accent;
  out.portraitUrl=safeUrl(d.portraitUrl).slice(0,500);out.note=str(d.note,1000);
  out.goalLevel=int(d.goalLevel,1,100,50);out.gil=int(d.gil??legacy.gil,0,999999999999,0);
  out.poetics=int(d.poetics??legacy.poetics,0,2000,0);
  for(const g of groups){out[g.id+'Tasks']=tasksFor(g,d);out[g.id]=resetFor(g,d);out[g.id+'Timers']=timersFor(g,d);}
  for(const k of Object.keys(limits))out[k]=cap(d[k],limits[k]).map(x=>({name:str(x?.name,100).trim(),done:x?.done===true})).filter(x=>x.name);
  const targets=new Map();
  for(const g of cap(d.goals,40))if(typeof g?.job==='string'&&g.job.length<=80&&int(g.target,1,100,null))targets.set(g.job,Number(g.target));
  out.goals=[...targets].map(([job,target])=>({job,target}));
  for(const [k,v] of Object.entries(asObject(d.gearNotes)).slice(0,40))
    if(k.length<=80&&typeof v==='string')Object.defineProperty(out.gearNotes,k,{value:v.slice(0,3000),enumerable:true,writable:true,configurable:true});
  // Les 3 anciens raccourcis correspondent à des niveaux saisis par le joueur.
  for(const [k,v] of Object.entries({...legacy,...asObject(d.manualLevels)})){
    let name=({whm:'Mage blanc',bot:'Botaniste',carp:'Menuisier'})[k]||k;
    if(allJobs.includes(name)&&int(v,1,100,null))out.manualLevels[name]=Number(v);
  }
  if(!out.gearNotes['Mage blanc']&&Object.keys(asObject(d.gear)).length){
    out.gearNotes['Mage blanc']=Object.entries(asObject(d.gear)).map(([k,v])=>k+': '+String(v)).join('\n').slice(0,3000);
  }
  out.sharingEnabled=d.sharingEnabled===true;
  out.hiddenSections=[...new Set(cap(d.hiddenSections,20).filter(x=>Object.hasOwn(screens,x)))];
  out.hiddenJobs=[...new Set(cap(d.hiddenJobs,40).filter(x=>typeof x==='string'&&x.length<=80))];
  return out;
}
function legacyData(){try{const raw=localStorage.getItem('ff14-dashboard-v1');return raw?JSON.parse(raw):null;}catch{return null;}}
function hasAccess(){return Boolean(fb&&currentUser&&ownerProfile===profile&&ready&&manual);}
function canView(){return Boolean(fb&&currentUser&&profileIds.includes(ownerProfile)&&ready&&manual);}
function data(){return remote[profile]||{};}
function officialJob(name,d=data()){
  const aliases={'Chevalier dragon':['dragon'],'Vipère':['rodeur vipere','rodeur vipère'],'Pistosabreur':['gunbreaker']};
  const names=[name,...(aliases[name]||[])].map(normalize);
  return Object.entries(asObject(d.jobs)).find(([key,v])=>names.includes(normalize(key))&&Number.isInteger(v))?.[1]??null;
}
function namesForJobs(){const all=[...allJobs];for(const n of Object.keys(asObject(data().jobs)))if(!all.some(j=>officialJob(j,{jobs:{[n]:1}})!==null))all.push(n);return all;}
function labelFor(pid){const d=remote[pid]||{};return pid===profile&&hasAccess()&&manual.displayName?manual.displayName:d.name||profileLabels[pid];}
function setNotice(message,err=false){$('notice').hidden=!message;$('notice').textContent=message;$('notice').classList.toggle('error',err);}
function status(message){$('status').textContent=message;}
function show(screen){
  if(!['home','missions','jobs','mounts','minions','gear','guides','progress','achievements','admin','settings'].includes(screen))screen='home';
  if(hasAccess()&&manual.hiddenSections.includes(screen))screen='home';
  page=screen;
  for(const panel of document.querySelectorAll('[data-screen]'))panel.hidden=!panel.dataset.screen.split(' ').includes(page)||(hasAccess()&&manual.hiddenSections.includes('missions')&&['app','custom'].includes(panel.id));
  document.querySelectorAll('nav button[data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);b.hidden=hasAccess()&&manual.hiddenSections.includes(b.dataset.page);});
  if(page==='admin')renderAdmin();
  if(page==='guides')renderGuides();
  if(page==='progress')renderProgress();
  if(page==='achievements')renderAchievements();
  if(Object.hasOwn(collectionKinds,page))renderCatalog(page);
}
function switchProfile(pid){
  if(!profileIds.includes(pid)||pid===profile)return;
  profile=pid;manual=null;ready=false;setNotice('');try{localStorage.setItem('ff14-profile-selected',pid);}catch{}
  watchManual();show('home');renderAll();
}
function renderPlayers(){
  const box=$('players');box.replaceChildren();
  for(const pid of profileIds){
    const d=remote[pid]||{},name=labelFor(pid), button=el('button','', 'player-card'+(profile===pid?' active':''));
    button.type='button';button.setAttribute('aria-pressed',String(profile===pid));
    const url=safeUrl(pid===profile&&hasAccess()?manual.portraitUrl||d.portrait:d.portrait);
    if(url){const img=el('img','','avatar');img.src=url;img.alt='';button.append(img);}
    else button.append(el('span','✧','avatar-empty'));
    const label=el('span');label.append(el('strong',name),el('small',d.lodestoneId?(d.world||'En attente'):'À configurer'));button.append(label);
    button.onclick=()=>switchProfile(pid);box.append(button);
  }
}
function renderHeader(){
  const d=data(),m=hasAccess()?manual:null, name=d.name||profileLabels[profile];
  $('remoteName').textContent=m?.displayName?m.displayName:name;
  $('remoteWorld').textContent=(m?.displayName&&d.name?d.name+' · ':'')+(d.world||(!d.lodestoneId?'Personnage non configuré':'Serveur non disponible'));
  const portrait=safeUrl(m?.portraitUrl||d.portrait);$('portrait').hidden=!portrait;$('portraitPlaceholder').hidden=Boolean(portrait);
  if(portrait)$('portrait').src=portrait;else $('portrait').removeAttribute('src');
  $('personalNote').hidden=!m?.note;$('personalNote').textContent=m?.note||'';
  document.body.style.setProperty('--accent',m?.accent||'#d5ad60');
  // La couleur principale reste claire pour la lisibilité, même si l'accent choisi est sombre.
  const chips=$('characterMeta');chips.replaceChildren();
  const chip=(s,cls='')=>chips.append(el('span',s,'pill '+cls));
  if(d.privacy?.jobs==='private')chip('Classes privées','warn');
  if(d.privacy?.gear==='private')chip('Équipement privé','warn');
  if(d.activeJob)chip(d.activeJob+(officialJob(d.activeJob)!==null?' · Niv. '+officialJob(d.activeJob):''));
  if(officialActiveIlvl(d,d.activeJob)!==null)chip('iLvl officiel '+d.averageIlvl);
  for(const field of ['title','freeCompany','grandCompany'])if(d[field])chip(d[field]);
  if(!d.lodestoneId)chip('Non configuré','warn');else if(d.syncStatus==='ok')chip('Synchronisé','good');else chip('Données en attente / cache','warn');
  $('officialLink').hidden=!/^\d+$/.test(d.lodestoneId||'');
  if(!$('officialLink').hidden)$('officialLink').href='https://fr.finalfantasyxiv.com/lodestone/character/'+d.lodestoneId+'/';
  $('remoteStatus').textContent=d.syncStatus==='non_configure'?'Renseigne l’identifiant du personnage dans config/characters.json.':
    (d.syncStatus==='erreur_cache'?'Dernière collecte valide : '+formatDate(d.updated)+' · Vérifié : '+formatDate(d.lastChecked)+' · '+(d.syncError||'Synchronisation en attente'):'Dernière collecte : '+formatDate(d.updated));
}
function secondsLabel(ms){
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function updateTimerViews(now=Date.now()){
  for(const v of timerViews){
    const remaining=v.end-now;
    v.label.textContent=v.end?(remaining>0?secondsLabel(remaining)+' restantes':'Terminé !'):'Prêt à démarrer';
    v.label.className='timer-status'+(v.end&&remaining<=0?' timer-ready':'');
    if(v.start)v.start.textContent=v.end&&remaining>0?'Redémarrer':v.end?'Relancer':'Démarrer';
  }
}
function sameRoutineOwner(pid,uid){return hasAccess()&&profile===pid&&currentUser.uid===uid;}
function setTaskTimer(group,id,minutes){
  if(!hasAccess()||!tasksFor(group).some(t=>t.id===id))return;
  const timers=timersFor(group);
  if(minutes===0){delete timers[id];}
  else if(Number.isInteger(minutes)&&minutes>=1&&minutes<=MAX_TIMER_MINUTES){timers[id]=Date.now()+minutes*60000;}
  else return;
  return savePatch({[group.id+'Timers']:timers});
}
function renderRoutines(){
  const app=$('app');app.replaceChildren();timerViews=[];
  const access=hasAccess(),view=canView(),pid=profile,uid=currentUser?.uid;
  for(const g of groups){
    const state=view?manual:{},tasks=tasksFor(g,state),done=resetFor(g,state).done,timers=timersFor(g,state),s=el('section');
    s.append(el('h2',g.title),el('p',view?done.length+' / '+tasks.length+' terminées'+(access?'':' · Lecture seule'):'Suivi personnel non disponible.'));
    const prog=el('progress');prog.max=Math.max(1,tasks.length);prog.value=done.length;s.append(prog);
    if(!tasks.length)s.append(el('p','Aucune tâche.','empty'));
    for(const t of tasks){
      const row=el('div','','routine-task'),l=el('label'),c=el('input');c.type='checkbox';c.checked=done.includes(t.id);c.disabled=!access;
      c.onchange=()=>{if(!sameRoutineOwner(pid,uid)||!tasksFor(g).some(x=>x.id===t.id))return;const r=resetFor(g);r.done=c.checked?[...new Set([...r.done,t.id])]:r.done.filter(x=>x!==t.id);savePatch({[g.id]:r});};
      const span=el('span',t.name),detail=[t.category,t.detail].filter(Boolean).join(' · ');if(detail)span.append(el('small',detail));l.append(c,span);
      const heading=el('div','','routine-task-head');heading.append(l);
      const guide=linkedGuide(t);
      if(guide){const button=el('button','Guide','guide-shortcut');button.type='button';button.setAttribute('aria-label','Guide : '+t.name);button.onclick=()=>openGuide(guide.id,page);heading.append(button);}
      else if(access){const button=el('button','Associer un guide','guide-shortcut');button.type='button';button.onclick=()=>{if(!sameRoutineOwner(pid,uid))return;show('admin');selectRoutineGroup(g.id);const task=tasksFor(g).find(x=>x.id===t.id);if(task)editTask(task);$('routinesAdmin').scrollIntoView?.({block:'start',behavior:'smooth'});};heading.append(button);}
      row.append(heading);
      if(view&&!access&&timers[t.id]){
        const bar=el('div','','routine-timer'),timerLabel=el('span','','timer-status');
        bar.append(timerLabel);row.append(bar);timerViews.push({end:timers[t.id],label:timerLabel});
      }
      if(access&&(t.timerMinutes>0||timers[t.id])){
        const bar=el('div','','routine-timer'),timerLabel=el('span','','timer-status'),start=el('button','Démarrer'),stop=el('button','Effacer');
        start.type=stop.type='button';
        const duration=el('input');duration.type='number';duration.min='1';duration.max=String(MAX_TIMER_MINUTES);duration.step='1';duration.value=t.timerMinutes||60;duration.setAttribute('aria-label','Durée du compte à rebours en minutes pour '+t.name);
        const minutesLabel=el('span','min','timer-unit');
        start.onclick=()=>{if(!sameRoutineOwner(pid,uid))return;const n=int(duration.value,1,MAX_TIMER_MINUTES,null);if(!n){setNotice('Durée invalide : entre 1 et 10 080 minutes.',true);return;}if(timersFor(g)[t.id]>Date.now()&&!confirm('Redémarrer ce compte à rebours ?'))return;setTaskTimer(g,t.id,n);};
        stop.disabled=!timers[t.id];stop.onclick=()=>{if(sameRoutineOwner(pid,uid))setTaskTimer(g,t.id,0);};
        bar.append(timerLabel,duration,minutesLabel,start,stop);row.append(bar);timerViews.push({end:timers[t.id]||0,label:timerLabel,start});
      }
      s.append(row);
    }
    const controls=el('div','','routine-controls'),reset=el('button','Réinitialiser les cases');reset.type='button';reset.disabled=!access;
    reset.onclick=()=>{if(sameRoutineOwner(pid,uid)&&confirm('Réinitialiser les cases de cette liste ? Les tâches et comptes à rebours sont conservés.'))savePatch({[g.id]:{key:period(g.id),done:[]}});};
    if(access)controls.append(reset);
    if(access){const edit=el('button','Personnaliser','action-primary');edit.type='button';edit.onclick=()=>{if(!sameRoutineOwner(pid,uid))return;show('admin');selectRoutineGroup(g.id);$('routinesAdmin').scrollIntoView?.({block:'start',behavior:'smooth'});};controls.append(edit);}
    if(access)s.append(controls);app.append(s);
    $(g.id+'Count').textContent=view?done.length+' / '+tasks.length:'—';
  }
  updateTimerViews();
  for(const k of ['gil','poetics']){
    $(k).disabled=!access;if(!access||document.activeElement!==$(k))$(k).value=view?manual[k]:'';
  }
}
function activeRoutineGroup(){return groups.find(g=>g.id===routineEditor.group)||groups[0];}
function clearRoutineForm(){
  routineEditor.editingId=null;
  $('routineName').value='';$('routineCategory').value='';$('routineDetail').value='';$('routineMinutes').value='0';$('routineGuide').value='auto';$('routineSubmit').textContent='Ajouter la tâche';$('routineCancel').hidden=true;
}
function selectRoutineGroup(id){
  if(!groups.some(g=>g.id===id))return;
  routineEditor.group=id;$('routinePeriod').value=id;clearRoutineForm();renderRoutineAdmin();
}
function editTask(task){
  routineEditor.editingId=task.id;
  $('routineName').value=task.name;$('routineCategory').value=task.category;$('routineDetail').value=task.detail;$('routineMinutes').value=String(task.timerMinutes);$('routineGuide').value=task.guideId===''?'none':guideById.has(task.guideId)?task.guideId:'auto';
  $('routineSubmit').textContent='Enregistrer';$('routineCancel').hidden=false;$('routineName').focus?.();
}
async function saveRoutineTasks(group,tasks,{reset=false}={}){
  if(!hasAccess())return false;
  const field=group.id+'Tasks',clean=sanitizeTasks(tasks),next={...manual,[field]:clean},progress=reset?{key:period(group.id),done:[]}:resetFor(group,next),
    timers=reset?{}:timersFor(group,next);
  return savePatch({[field]:clean,[group.id]:progress,[group.id+'Timers']:timers});
}
function renderRoutineAdmin(){
  const access=hasAccess(),context=access?currentUser.uid+'/'+profile:'';
  $('routinesAdmin').hidden=!access;
  if(routineEditor.context!==context){routineEditor={context,group:'daily',editingId:null};$('routinePeriod').value='daily';clearRoutineForm();}
  if(!access){$('routineList').replaceChildren();return;}
  const g=activeRoutineGroup(),tasks=tasksFor(g),pid=profile,uid=currentUser.uid,list=$('routineList');list.replaceChildren();
  $('routineTotal').textContent=tasks.length+' / '+MAX_ROUTINE_TASKS+' tâches';
  if(routineEditor.editingId!==null&&!tasks.some(t=>t.id===routineEditor.editingId))clearRoutineForm();
  $('routineSubmit').disabled=routineEditor.editingId===null&&tasks.length>=MAX_ROUTINE_TASKS;
  if(!tasks.length)list.append(el('p','Ta liste est vide. Ajoute une première tâche.','empty'));
  for(const [i,t] of tasks.entries()){
    const row=el('div','','routine-admin-row'),info=el('div','','routine-info'),actions=el('div','','routine-row-actions');
    info.append(el('strong',t.name));
    const meta=[t.category,t.detail,t.timerMinutes?'Minuteur : '+t.timerMinutes+' min':'',linkedGuide(t)?'Guide : '+linkedGuide(t).title:''].filter(Boolean).join(' · ');if(meta)info.append(el('small',meta));
    const action=(title,handler,disabled=false,aria=title)=>{const b=el('button',title);b.type='button';b.setAttribute('aria-label',aria+' : '+t.name);b.disabled=disabled;b.onclick=()=>{if(sameRoutineOwner(pid,uid)&&activeRoutineGroup().id===g.id)handler();};actions.append(b);};
    const move=direction=>{const current=tasksFor(g),index=current.findIndex(x=>x.id===t.id),to=index+direction;if(index<0||to<0||to>=current.length)return;[current[index],current[to]]=[current[to],current[index]];saveRoutineTasks(g,current);};
    action('↑',()=>move(-1),i===0,'Monter');action('↓',()=>move(1),i===tasks.length-1,'Descendre');
    action('Modifier',()=>{const task=tasksFor(g).find(x=>x.id===t.id);if(task)editTask(task);});
    action('Supprimer',()=>{if(confirm('Supprimer « '+t.name+' » de cette routine ainsi que son minuteur ?'))saveRoutineTasks(g,tasksFor(g).filter(x=>x.id!==t.id));});
    row.append(info,actions);list.append(row);
  }
}
function officialCollection(pid,kind){
  const d=remote[pid]||{},raw=asObject(asObject(d.collections)[kind]),status=Object.hasOwn(collectionLabels,raw.status)?raw.status:d.lodestoneId?'pending':'not_configured';
  const available=['ok','names_pending','incomplete'].includes(status);
  const total=available&&Number.isInteger(raw.total)&&raw.total>=0&&raw.total<=10000?raw.total:null;
  const items=[],seen=new Set();
  if(available&&total!==null)for(const v of cap(raw.items,10000)){
    if(typeof v?.id!=='string'||!/^[0-9a-f]{40}$/.test(v.id)||seen.has(v.id))continue;
    seen.add(v.id);items.push({id:v.id,name:str(v.name,160).trim(),icon:collectionImage(v.icon)});
  }
  const complete=total!==null&&['ok','names_pending'].includes(status)&&items.length===total;
  return {status,total,items,complete,updated:raw.updated};
}
function compareCollections(a,b){
  if(!a.complete||!b.complete)return null;
  const left=new Map(a.items.map(x=>[x.id,x])),right=new Map(b.items.map(x=>[x.id,x]));
  const rows=[];
  for(const id of new Set([...left.keys(),...right.keys()])){
    const l=left.get(id),r=right.get(id);
    rows.push({id,name:l?.name||r?.name||'',icon:l?.icon||r?.icon||'',side:l&&r?'common':l?'left':'right'});
  }
  return {rows,common:rows.filter(x=>x.side==='common').length,left:rows.filter(x=>x.side==='left').length,right:rows.filter(x=>x.side==='right').length};
}
function collectionDescription(c){
  if(c.status==='private')return 'Collection non publique sur le Lodestone.';
  if(c.status==='unavailable')return 'Impossible de vérifier la collection. Aucun ancien total présenté comme actuel.';
  if(c.status==='incomplete')return 'Total relevé ; liste des identifiants incomplète. Comparaison désactivée.';
  if(c.status==='names_pending')return 'Identifiants confirmés ; certains noms seront obtenus lors de prochaines collectes.';
  if(c.status==='not_configured')return 'Personnage non configuré.';
  if(c.status==='pending')return 'Aucune collecte officielle pour le moment. Lance une synchronisation Lodestone.';
  return 'Données publiques relevées sur le Lodestone.';
}
function renderCollectionOverview(){
  const box=$('collectionOverview');box.replaceChildren();
  for(const pid of profileIds){
    const card=el('article','','collection-overview-card');
    card.append(el('h3',remote[pid]?.name||profileLabels[pid]));
    const counts=el('div','','collection-counts');
    for(const [kind,meta] of Object.entries(collectionKinds)){
      const c=officialCollection(pid,kind),b=el('button','','collection-count-button');
      b.type='button';b.append(el('strong',c.total===null?'—':number.format(c.total)),el('span',meta.label));
      if(c.total===null)b.append(el('small',collectionLabels[c.status]));
      b.onclick=()=>{switchProfile(pid);show(kind);scrollTo(0,0);};
      counts.append(b);
    }
    card.append(counts);box.append(card);
  }
}
function collectionImage(value){
  try{const u=new URL(value),h=u.hostname;
    return u.protocol==='https:'&&!u.username&&!u.password&&(h==='ffxivcollect.com'&&u.pathname.startsWith('/images/')||h==='finalfantasyxiv.com'||h.endsWith('.finalfantasyxiv.com')||h==='ffxiv.com'||h.endsWith('.ffxiv.com'))?u.href:'';
  }catch{return '';}
}
function collectionArt(url,kind){
  const box=el('div','','collection-art'),fallback=el('span',kind==='mounts'?'♞':kind==='minions'?'♡':'✦','collection-art-placeholder'),source=collectionImage(url);
  box.append(fallback);
  if(source){const img=el('img');img.src=source;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>{img.hidden=true;fallback.hidden=false;};img.onload=()=>{fallback.hidden=true;};box.append(img);}
  return box;
}
function catalogueItems(kind){
  const raw=asObject(collectionCatalog[kind]);return cap(raw.items,5000).filter(x=>Number.isSafeInteger(x?.id)&&x.id>0&&typeof x.name==='string'&&x.name.length<=160);
}
const catalogName=name=>normalize(name).replace(/[’‘]/g,"'").replace(/\s+/g,' ');
function catalogMatch(kind,name){
  if(!name)return null;const query=catalogName(name),matches=catalogueItems(kind).filter(x=>catalogName(x.name)===query);
  return matches.length===1?matches[0]:null;
}
function safeLink(label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function acquisitionGuide(kind,name,match){
  const box=el('details','','acquisition-guide');box.append(el('summary','Comment obtenir'));
  const sources=cap(match?.sources,20).filter(x=>typeof x?.text==='string'&&x.text.trim());
  if(sources.length){const ul=el('ul');for(const v of sources)ul.append(el('li',(str(v.type,100)?v.type+' : ':'')+str(v.text,350)));box.append(ul);}
  else box.append(el('p','Méthode non confirmée dans le catalogue. Consulte la source avant de te lancer.','note'));
  if(match){let text=[match.patch?'Patch '+str(match.patch,16):'',match.tradeable===true?'Échangeable':match.tradeable===false?'Non échangeable':''].filter(Boolean).join(' · ');if(text)box.append(el('p',text,'note'));
    box.append(safeLink('Fiche FFXIV Collect ↗','https://ffxivcollect.com/'+kind+'/'+match.id+'?lang=fr'));
  }else box.append(safeLink('Rechercher sur FFXIV Collect ↗','https://ffxivcollect.com/'+kind+'?lang=fr'));
  return box;
}
function renderCatalog(kind){
  const raw=asObject(collectionCatalog[kind]),items=catalogueItems(kind),out=$('catalog'+kind+'List'),query=normalize($('catalog'+kind+'Search').value),group=officialCollection(profile,kind);
  const status=$('catalog'+kind+'State');
  status.textContent=items.length?'Catalogue communautaire · '+number.format(items.length)+' fiches · '+(raw.status==='cache'?'Cache conservé · ':'')+'Récolté : '+formatDate(raw.updated):'Catalogue en attente de la première synchronisation. Les collections officielles restent disponibles.';
  const all=items.filter(x=>!query||normalize(x.name+' '+cap(x.sources,20).map(s=>s?.text||'').join(' ')).includes(query)).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  const maxPage=Math.max(0,Math.ceil(all.length/30)-1);catalogPages[kind]=Math.min(catalogPages[kind],maxPage);
  const offset=catalogPages[kind]*30;
  $('catalog'+kind+'Prev').disabled=offset===0;$('catalog'+kind+'Next').disabled=catalogPages[kind]>=maxPage;
  $('catalog'+kind+'Count').textContent=all.length?(offset+1)+'–'+Math.min(offset+30,all.length)+' sur '+all.length:'Aucun résultat';
  out.replaceChildren();
  if(!all.length){out.append(el('p',items.length?'Aucun résultat pour cette recherche.':'Synchronise le Lodestone pour charger le catalogue.','empty'));return;}
  const owned=new Set(group.items.map(x=>catalogName(x.name)).filter(Boolean));
  for(const x of all.slice(offset,offset+30)){
    const row=el('div','','official-collection-row catalog-row'),info=el('div','','collect-item-info'),title=el('strong',x.name);info.append(title);
    if(owned.has(catalogName(x.name))&&catalogMatch(kind,x.name)?.id===x.id)info.append(el('small','Présent dans la collection officielle','collection-tag common'));
    info.append(acquisitionGuide(kind,x.name,x));row.append(collectionArt(x.image||x.icon,kind),info);out.append(row);
  }
}
function renderOfficialCollection(kind){
  const meta=collectionKinds[kind],a=officialCollection(profile,kind),other=$('compare'+kind);
  const available=profileIds.filter(p=>p!==profile&&remote[p]?.lodestoneId);
  // Conserve l'ami choisi quand on revient sur la page.
  const before=other.value;other.replaceChildren();
  const noChoice=el('option','Aucune comparaison');noChoice.value='';other.append(noChoice);
  for(const pid of available){const option=el('option',remote[pid]?.name||profileLabels[pid]);option.value=pid;other.append(option);}
  if(other.dataset.profile===profile&&other.dataset.initialized==='yes'&&(available.includes(before)||before===''))other.value=before;
  else other.value=available[0]||'';
  other.dataset.profile=profile;
  other.dataset.initialized=available.length?'yes':'no';
  const pidB=other.value,b=pidB?officialCollection(pidB,kind):null;
  const comparison=b?compareCollections(a,b):null;
  const currentLabel=remote[profile]?.name||profileLabels[profile],otherLabel=pidB?(remote[pidB]?.name||profileLabels[pidB]):'';
  $('official'+kind+'Title').textContent=currentLabel+' — '+(a.total===null?'—':number.format(a.total))+' '+meta.label.toLowerCase();
  $('official'+kind+'State').textContent=collectionDescription(a)+(a.updated&&a.total!==null?' Collecte : '+formatDate(a.updated)+'.':'');
  const link=$('official'+kind+'Link'),lid=remote[profile]?.lodestoneId||configs[profile]?.lodestoneId||'';
  link.hidden=!/^\d+$/.test(lid);if(!link.hidden)link.href='https://fr.finalfantasyxiv.com/lodestone/character/'+lid+'/'+meta.path+'/';
  const summary=$('compare'+kind+'Summary');summary.replaceChildren();
  if(pidB){
    if(comparison){
      for(const [label,count] of [['En commun',comparison.common],['Seulement '+currentLabel,comparison.left],['Seulement '+otherLabel,comparison.right]]){
        const tile=el('div','','collection-metric');tile.append(el('strong',number.format(count)),el('span',label));summary.append(tile);
      }
    }else summary.append(el('p','Comparaison indisponible : les deux collections doivent être publiques et entièrement relevées. '+otherLabel+' : '+collectionLabels[b.status]+'.','note'));
  }
  const filter=$('filter'+kind);filter.disabled=!comparison;
  if(!comparison)filter.value='all';
  const query=normalize($('search'+kind).value);
  const mode=filter.value||'all',rows=comparison?comparison.rows:a.items.map(x=>({...x,side:'left'}));
  const visible=rows.filter(x=>(mode==='all'||x.side===mode)&&(!query||normalize(x.name||'Nom en attente').includes(query)))
    .sort((x,y)=>Number(!x.name)-Number(!y.name)||x.name.localeCompare(y.name,'fr')||x.id.localeCompare(y.id));
  const list=$('official'+kind+'List');list.replaceChildren();
  if(!visible.length)list.append(el('p',rows.length?'Aucun résultat pour ces filtres.':a.total===0?'Aucun objet débloqué.':'Aucun objet officiel vérifié à afficher.','empty'));
  for(const x of visible){
    const row=el('div','','official-collection-row'),details=el('div','','collect-item-info');
    const match=catalogMatch(kind,x.name);
    details.append(el('strong',x.name||'Nom en attente'));
    if(x.name)details.append(acquisitionGuide(kind,x.name,match));
    row.append(collectionArt(x.icon||match?.icon||match?.image,kind),details);
    if(comparison){const labels={common:'Commun',left:currentLabel,right:otherLabel};row.append(el('small',labels[x.side],'collection-tag '+x.side));}
    else row.append(el('small','Débloqué','collection-tag common'));
    list.append(row);
  }
  $('official'+kind+'Count').textContent=visible.length+' '+(visible.length===1?'résultat':'résultats')+(comparison?' · collections combinées':' · collection sélectionnée');
}
function renderOfficialCollections(){
  renderCollectionOverview();
  for(const kind of Object.keys(collectionKinds))renderOfficialCollection(kind);
}
function renderLists(){
  for(const k of Object.keys(limits)){
    const list=$(k+'List'),form=$(k+'Form');list.replaceChildren();
    for(const i of form.elements)i.disabled=!hasAccess();
    if(!canView()){list.append(el('div','Suivi non disponible ou non partagé.','empty'));continue;}
    const values=manual[k],access=hasAccess(),pid=profile,uid=currentUser?.uid;
    for(const [idx,item] of values.entries()){
      const row=el('div','','entry'),check=el('input');check.type='checkbox';check.checked=item.done;check.disabled=!access;
      check.onchange=()=>{if(sameRoutineOwner(pid,uid))savePatch({[k]:manual[k].map((x,i)=>i===idx?{...x,done:check.checked}:x)});};
      const span=el('span',item.name);if(item.done)span.style.textDecoration='line-through';
      const b=el('button','×');b.setAttribute('aria-label','Supprimer '+item.name);b.onclick=()=>{if(sameRoutineOwner(pid,uid))savePatch({[k]:manual[k].filter((_,i)=>idx!==i)});};
      row.append(check,span);if(access)row.append(b);list.append(row);
    }
    if(!values.length)list.append(el('div','Aucun élément pour le moment.','empty'));
  }
}
function jobCard(name){
  const row=el('div','','job-card'),v=officialJob(name),legacy=canView()?manual.manualLevels[name]:null,target=canView()?manual.goals.find(x=>x.job===name)?.target||manual.goalLevel:50;
  row.append(el('h3',name),el('b',v===null?'—':number.format(v)),el('p',v===null?(legacy?'Ancien niveau manuel : '+legacy:'Non renseigné sur le Lodestone'):'Niveau officiel'));
  if(v!==null){const p=el('progress');p.max=target;p.value=Math.min(v,target);row.append(p,el('p',v>=target?'Objectif atteint':'Objectif '+target+' · '+(target-v)+' niveau(x)'));}
  return row;
}
function renderJobs(){
  const box=$('classBox');box.replaceChildren();$('globalGoal').textContent='Objectif : niveau '+(canView()?manual.goalLevel:50);
  const hidden=hasAccess()?manual.hiddenJobs:[], used=new Set();
  for(const [cat,names] of Object.entries(jobs)){
    const filtered=names.filter(n=>!hidden.includes(n));if(!filtered.length)continue;
    box.append(el('h3',cat,'job-group'));for(const n of filtered){box.append(jobCard(n));used.add(n);}
  }
  let extra=namesForJobs().filter(n=>!allJobs.includes(n)&&!hidden.includes(n));
  if(extra.length){box.append(el('h3','Autres classes relevées','job-group'));extra.forEach(n=>box.append(jobCard(n)));}
}
function renderGoals(){
  const box=$('dynamicHome');box.replaceChildren();
  const custom=canView()?manual.goals:[];
  const goalList=custom.length?custom:Object.keys(asObject(data().jobs)).map(job=>({job,target:canView()?manual.goalLevel:50}));
  for(const g of goalList.filter(g=>!(hasAccess()&&manual.hiddenJobs.includes(g.job)))){
    const v=officialJob(g.job),row=el('div','','dynamic-row');
    row.append(el('b',g.job+' · '+(v??'—')+' / '+g.target));
    if(v!==null){const p=el('progress');p.max=g.target;p.value=Math.min(v,g.target);row.append(p,el('p',v>=g.target?'Objectif atteint':(g.target-v)+' niveau(x) restants'));}
    else row.append(el('p','Niveau officiel indisponible'));
    box.append(row);
  }
  if(!box.children.length)box.append(el('div','Aucune progression officielle disponible.','empty'));
  const changes=$('changes');changes.replaceChildren();
  for(const c of cap(data().recentChanges,20)){
    let message=c.kind==='level'?c.job+' : niveau '+c.from+' → '+c.to:c.kind==='job'?c.job+' : niveau '+c.to:c.kind==='gear'?c.job+' : équipement actualisé':'Changement relevé';
    changes.append(el('li',formatDate(c.updated)+' — '+message));
  }
  if(!changes.children.length)changes.append(el('li','Aucun changement enregistré depuis la migration.'));
}
function fillSelect(select,names,preferred){
  const previous=select.value;select.replaceChildren();for(const name of names){const option=el('option',name);option.value=name;select.append(option);}
  if(names.includes(previous))select.value=previous;else if(names.includes(preferred))select.value=preferred;
}
const achievementDateFormat=new Intl.DateTimeFormat('fr-CA',{dateStyle:'medium'});
function readAchievementDate(x){
  const iso=str(x?.obtainedAt,40),day=str(x?.obtainedDate,10);
  if(/^\d{4}-\d{2}-\d{2}T/.test(iso)&&Number.isFinite(Date.parse(iso)))return {date:achievementDateFormat.format(new Date(iso)),order:iso};
  if(/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day)))return {date:day,order:day};
  return {date:'',order:''};
}
function achievementLabel(x){
  let name=str(x?.name,240).trim().replace(/^[-–]\s*/,''),category=str(x?.category,100).trim();
  const match=name.match(/^Haut fait\s+(.+?)\s+["“«]\s*(.+?)\s*["”»]\s+accompli[.!]?$/i);
  if(match&&!category){category=match[1].trim();name=match[2].trim();}
  return {name,category};
}
const validAchievementNumber=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;
function officialAchievements(pid=profile){
  const d=remote[pid]||{},a=asObject(d.achievements),status=Object.hasOwn(collectionLabels,a.status)?a.status:d.lodestoneId?'pending':'not_configured';
  const items=[],seen=new Set(),available=['ok','incomplete'].includes(status);
  if(available)for(const x of cap(a.items,10000)){
    const label=achievementLabel(x);
    if(!/^\d+$/.test(x?.id||'')||seen.has(String(x.id))||!label.name)continue;
    seen.add(String(x.id));items.push({id:String(x.id),...label,...readAchievementDate(x),icon:collectionImage(x.icon)});
  }
  const reportedTotal=available?validAchievementNumber(a.reportedTotal):null,points=available?validAchievementNumber(a.points):null;
  const complete=status==='ok'&&a.total===items.length&&(reportedTotal===null||reportedTotal===items.length);
  return {status,items,total:complete?items.length:null,reportedTotal,points,complete,updated:a.updated,pages:a.pages};
}
function compareAchievements(a,b){
  if(!a.complete||!b.complete)return null;
  const l=new Map(a.items.map(x=>[x.id,x])),r=new Map(b.items.map(x=>[x.id,x]));
  const rows=[...new Set([...l.keys(),...r.keys()])].map(id=>{
    const left=l.get(id),right=r.get(id),item=left||right;
    return {...item,category:left?.category||right?.category||'',icon:left?.icon||right?.icon||'',side:left&&right?'common':left?'left':'right',left,right,order:[left?.order||'',right?.order||''].sort().pop()};
  });
  return {rows,common:rows.filter(x=>x.side==='common').length,left:rows.filter(x=>x.side==='left').length,right:rows.filter(x=>x.side==='right').length};
}
function achievementMetric(label,value){const tile=el('div','','collection-metric');tile.append(el('strong',value===null?'—':number.format(value)),el('span',label));return tile;}
function renderAchievements(){
  const a=officialAchievements(),q=normalize($('achievementSearch').value),box=$('achievementList'),link=$('achievementLink'),lid=data().lodestoneId||'',other=$('achievementCompare');
  const valid=profileIds.filter(p=>p!==profile&&/^\d+$/.test(remote[p]?.lodestoneId||''));
  if(other.dataset.pid!==profile)achievementPage=0;
  const before=other.dataset.pid===profile?other.value:'';other.replaceChildren();
  const no=el('option','Aucune comparaison');no.value='';other.append(no);
  for(const pid of valid){const option=el('option',labelFor(pid));option.value=pid;other.append(option);}
  other.value=valid.includes(before)?before:'';other.dataset.pid=profile;
  const pidB=other.value,b=pidB?officialAchievements(pidB):null,comp=b?compareAchievements(a,b):null;
  const stats=$('achievementMetrics');stats.replaceChildren();
  stats.append(achievementMetric('Hauts faits '+(a.complete?'relevés':'annoncés'),a.total??a.reportedTotal),achievementMetric('Points officiels',a.points));
  const summary=$('achievementCompareSummary');summary.replaceChildren();
  if(b){
    stats.append(achievementMetric('Points · '+labelFor(pidB),b.points));
    if(comp){for(const [label,value] of [['En commun',comp.common],['Seulement '+labelFor(profile),comp.left],['Seulement '+labelFor(pidB),comp.right]])summary.append(achievementMetric(label,value));}
    else summary.append(el('p','Comparaison indisponible : les deux historiques doivent être publics et complets. '+labelFor(pidB)+' : '+collectionLabels[b.status]+'.','note'));
  }
  $('achievementStatus').textContent=a.status==='private'?'Hauts faits privés ou non publics sur le Lodestone.':a.status==='incomplete'?'Collecte partielle : '+a.items.length+' hauts faits vérifiés'+(a.reportedTotal!==null?' sur '+a.reportedTotal:' (total inconnu)')+'.':a.complete?number.format(a.total)+' hauts faits relevés.':collectionLabels[a.status]+'. Les données manquantes ne valent pas zéro.';
  if(a.updated)$('achievementStatus').textContent+=' · '+formatDate(a.updated);
  link.hidden=!/^\d+$/.test(lid);if(!link.hidden)link.href='https://fr.finalfantasyxiv.com/lodestone/character/'+lid+'/achievement/';
  const side=$('achievementSide');side.disabled=!comp;if(!comp)side.value='all';
  const rows=comp?comp.rows:a.items.map(x=>({...x,side:'left',left:x}));
  const cats=$('achievementCategory'),previous=cats.value||'all',types=[...new Set(rows.map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  cats.replaceChildren();const all=el('option','Toutes les catégories');all.value='all';cats.append(all);
  for(const c of types){const o=el('option',c+' ('+rows.filter(x=>x.category===c).length+')');o.value=c;cats.append(o);}
  if(rows.some(x=>!x.category)){const o=el('option','Non renseignée');o.value='unknown';cats.append(o);}
  cats.value=previous==='unknown'&&rows.some(x=>!x.category)||types.includes(previous)?previous:'all';
  const category=cats.value,ownership=side.value||'all',sort=$('achievementSort').value||'recent';
  const filtered=rows.filter(x=>(category==='all'||category==='unknown'&&!x.category||x.category===category)&&(ownership==='all'||x.side===ownership)&&(!q||normalize(x.name+' '+x.category).includes(q)));
  filtered.sort((x,y)=>sort==='name'?x.name.localeCompare(y.name,'fr'):sort==='category'?x.category.localeCompare(y.category,'fr')||x.name.localeCompare(y.name,'fr'):(y.order||'').localeCompare(x.order||''));
  const maxPage=Math.max(0,Math.ceil(filtered.length/50)-1);achievementPage=Math.min(achievementPage,maxPage);const first=achievementPage*50;
  $('achievementPrev').disabled=first===0;$('achievementNext').disabled=achievementPage>=maxPage;
  $('achievementCount').textContent=filtered.length+' résultat(s) vérifié(s)'+(filtered.length?' · '+(first+1)+'–'+Math.min(first+50,filtered.length):'');
  box.replaceChildren();
  for(const x of filtered.slice(first,first+50)){
    const row=el('div','','achievement-row'),info=el('div','','achievement-info'),owner=x.side==='right'?pidB:profile,ownerLid=remote[owner]?.lodestoneId||'',title=/^\d+$/.test(ownerLid)?safeLink(x.name,'https://fr.finalfantasyxiv.com/lodestone/character/'+ownerLid+'/achievement/detail/'+x.id+'/'):el('strong',x.name);
    info.append(title);
    const dates=comp&&x.side==='common'?[x.left?.date?labelFor(profile)+' : '+x.left.date:'',x.right?.date?labelFor(pidB)+' : '+x.right.date:''].filter(Boolean):[x.left?.date||x.right?.date||''].filter(Boolean);
    const meta=[x.category,...dates].filter(Boolean);
    if(meta.length)info.append(el('small',meta.join(' · '),'achievement-meta'));
    row.append(collectionArt(x.icon,'achievements'),info);
    if(comp)row.append(el('small',x.side==='common'?'Commun':x.side==='left'?labelFor(profile):labelFor(pidB),'collection-tag '+x.side));
    box.append(row);
  }
  if(!filtered.length)box.append(el('p',rows.length?'Aucun haut fait ne correspond à cette recherche.':'Aucun haut fait vérifié à afficher.','empty'));
}
// Le niveau d'objet est une moyenne par emplacement, et non par objet.
// Les objets adaptatifs gardent leur iLvl nominal dans les infobulles publiques.
const mainAndArmorSlots=[0,2,3,4,6,7,8,9,10,11,12];
const twoHandJobs=new Set([...jobs.Combat.filter(j=>!['Paladin','Mage blanc','Mage noir'].includes(j)),
  'Maraudeur','Pugiliste','Maître d’hast',"Maître d'hast",'Archer','Surineur','Arcaniste','Dragon','Rôdeur vipère'].map(guideSearchText));
function validIlvl(n){return Number.isInteger(n)&&n>=0&&n<=9999;}
function adaptiveGearItem(item){
  const n=normalize(item?.name);
  return item?.adaptiveIlvl===true||(/oreille|earring/.test(n)&&/halone|azeyma|menphina|aetheryte|etherite|etheree/.test(n));
}
function calculateGearIlvl(items,job){
  const unknown=reason=>({value:null,reason});
  if(!Array.isArray(items)||!items.length)return unknown('Aucun équipement synchronisé.');
  const slots=new Map();
  for(const item of items){
    if(item?.slot===13||item?.slot===5)continue; // cristal de job et ancienne ceinture
    if(!Number.isInteger(item?.slot)||![...mainAndArmorSlots,1].includes(item.slot)||slots.has(item.slot))
      return unknown('Emplacements non identifiables.');
    slots.set(item.slot,item);
  }
  if([...slots.values()].some(adaptiveGearItem))
    return unknown('Objet adaptatif : le Lodestone publie son iLvl nominal, pas sa valeur effective.');
  if(!mainAndArmorSlots.every(slot=>slots.has(slot))||[...slots.values()].some(item=>!validIlvl(item.ilvl)))
    return unknown('Équipement incomplet ou iLvl d’une pièce inconnu.');
  const main=slots.get(0),category=guideSearchText(main.category);
  const aDeuxMains=/\b(?:deux mains|2 mains|two handed|two hand)\b/.test(category);
  const aUneMain=/\b(?:une main|1 main|one handed|one hand)\b/.test(category);
  let offhand=slots.get(1)?.ilvl;
  if(offhand===undefined){
    if(aDeuxMains||!aUneMain&&twoHandJobs.has(guideSearchText(job)))offhand=main.ilvl;
    else return unknown('Arme secondaire non relevée : impossible de vérifier la moyenne.');
  }else if(aDeuxMains)return unknown('Emplacements d’arme incohérents.');
  return {value:Math.floor((mainAndArmorSlots.reduce((sum,slot)=>sum+slots.get(slot).ilvl,0)+offhand)/12),reason:''};
}
function officialActiveIlvl(d,job){
  return Boolean(job&&job===d.activeJob)&&d.privacy?.gear!=='private'&&validIlvl(d.averageIlvl)?d.averageIlvl:null;
}
function gearIlvl(d,job){
  if(d.privacy?.gear==='private')return {value:null,reason:'Équipement privé.'};
  return calculateGearIlvl(asObject(d.gear_by_job)[job]?.items,job);
}
// Dernière observation faite par le joueur. Local seulement, jamais écrite dans
// Firebase ou présentée comme une donnée officielle. Isolée par compte et personnage.
function ilvlLocalKey(d,job){
  if(!hasAccess()||!/^\d+$/.test(String(d.lodestoneId||''))||!job||typeof currentUser?.uid!=='string')return null;
  return 'ff14-ilvl-v1:'+JSON.stringify([currentUser.uid,profile,String(d.lodestoneId),job]);
}
function ilvlSnapshot(d,job){
  const items=asObject(d.gear_by_job)[job]?.items;
  return JSON.stringify([officialJob(job,d),cap(items,50).map(x=>[x.slot,x.name,x.ilvl,Boolean(x.hq)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
}
function localIlvl(d,job){
  const key=ilvlLocalKey(d,job);if(!key)return null;
  try{
    const r=JSON.parse(localStorage.getItem(key)||'null');
    if(!r||!validIlvl(r.value)||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date)))return null;
    return {...r,changed:r.snapshot!==ilvlSnapshot(d,job)};
  }catch{return null;}
}
function manualIlvlLabel(r){
  return 'Dernier iLvl saisi en jeu : '+r.value+' · '+formatDate(r.date)+(r.changed?' · Le relevé Lodestone a changé, vérifie en jeu.':' · Observation manuelle.');
}
function renderLocalIlvl(d,job){
  const enabled=Boolean(ilvlLocalKey(d,job))&&(officialJob(job,d)!==null||Boolean(asObject(d.gear_by_job)[job]));
  const r=enabled?localIlvl(d,job):null, input=$('localIlvlValue');
  $('localIlvlPanel').hidden=!enabled;
  if(!enabled||input.dataset.key!==ilvlLocalKey(d,job)||document.activeElement!==input){
    input.value=r?String(r.value):'';input.dataset.key=enabled?ilvlLocalKey(d,job):'';
  }
  $('localIlvlStatus').textContent=r?manualIlvlLabel(r):'Aucun iLvl saisi pour cette classe.';
  $('localIlvlSave').disabled=!enabled;$('localIlvlClear').disabled=!r;
}
function progressSamples(){
  const d=data(),series=cap(d.progressHistory,180),valid=new Map();
  for(const k of series)if(/^\d{4}-\d{2}-\d{2}$/.test(k?.date||''))valid.set(k.date,k);
  return [...valid.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function renderProgress(){
  const d=data(),stats=$('progressStats'),series=$('historyMetric'),a=officialAchievements(),metrics=[
    ['Niveau le plus élevé',Math.max(0,...Object.values(asObject(d.jobs)).filter(v=>Number.isInteger(v)&&v>=1&&v<=100))||null],
    ['Classes relevées',Object.values(asObject(d.jobs)).filter(v=>Number.isInteger(v)&&v>=1&&v<=100).length||null],
    ['Montures',officialCollection(profile,'mounts').total],['Mascottes',officialCollection(profile,'minions').total],
    ['Hauts faits',a.total??a.reportedTotal],['Points de hauts faits',a.points],['iLvl officiel actif',officialActiveIlvl(d,d.activeJob)]
  ];
  const calculated=gearIlvl(d,d.activeJob),observed=localIlvl(d,d.activeJob),official=officialActiveIlvl(d,d.activeJob);
  if(official===null&&calculated.value!==null)metrics.push(['iLvl calculé (non officiel)',calculated.value]);
  if(observed)metrics.push(['Dernier iLvl saisi en jeu',observed.value]);
  $('progressIlvlNote').textContent=[official===null?(calculated.value===null?calculated.reason:'Calcul sur les 12 emplacements, non officiel.'):null,observed?manualIlvlLabel(observed):null].filter(Boolean).join(' · ');
  stats.replaceChildren();for(const [label,value] of metrics){const t=el('div','','progress-stat');t.append(el('small',label),el('strong',value===null?'—':number.format(value)));stats.append(t);}
  const grouped=$('progressGroups');grouped.replaceChildren();
  for(const [label,names] of Object.entries(jobs)){const levels=names.map(n=>officialJob(n,d)).filter(v=>Number.isInteger(v)&&v>=1&&v<=100),card=el('article','','progress-group');
    card.append(el('h3',label),el('p',levels.length?levels.length+' / '+names.length+' métiers relevés · meilleur niveau '+Math.max(...levels):'Niveaux non disponibles.'));
    if(levels.length){const count=levels.filter(v=>v>=100).length,bar=el('progress');bar.max=names.length;bar.value=count;card.append(bar,el('small',count+' métier(s) relevé(s) au niveau 100'));}
    grouped.append(card);
  }
  const samples=progressSamples(),keys=new Set(samples.flatMap(s=>Object.keys(asObject(s.jobs))));
  const common=[['mounts','Montures'],['minions','Mascottes'],['achievements','Hauts faits'],['achievementPoints','Points de hauts faits'],['ilvl','iLvl officiel (classe active)']];
  const options=[...Array.from(keys).sort((a,b)=>a.localeCompare(b,'fr')).map(j=>['job:'+j,j]),...common];
  const before=series.dataset.pid===profile?series.value:'';
  series.replaceChildren();for(const [value,label] of options){const option=el('option',label);option.value=value;series.append(option);}
  series.value=options.some(x=>x[0]===before)?before:options.find(x=>x[0]==='job:'+d.activeJob)?.[0]||options[0]?.[0]||'mounts';series.dataset.pid=profile;
  const chart=$('historyChart'),table=$('historyTable'),note=$('historyNote'),key=series.value;
  const privateMetric=key.startsWith('job:')?d.privacy?.jobs==='private':key==='ilvl'?d.privacy?.gear==='private':['achievements','achievementPoints'].includes(key)?a.status==='private':officialCollection(profile,key).status==='private';
  const values=(privateMetric?[]:samples).map(x=>({date:x.date,value:key.startsWith('job:')?asObject(x.jobs)[key.slice(4)]:x[key]})).filter(x=>Number.isInteger(x.value)&&x.value>=0).slice(-15);
  chart.replaceChildren();table.replaceChildren();
  if(!values.length){note.textContent='Aucune observation pour cette mesure. L’historique se remplit à partir de la version '+(key==='achievementPoints'?'6.7.':'6.6.');chart.append(el('p','Synchronise pour enregistrer le premier point.','empty'));return;}
  const max=key.startsWith('job:')?100:Math.max(1,...values.map(x=>x.value));const delta=values[values.length-1].value-values[0].value;
  note.textContent=values.length+' observation(s) récente(s) · '+(values.length>1?'Variation '+(delta>0?'+':'')+delta:'Première observation')+' · les dates sans collecte sont omises.';
  for(const v of values){const bar=el('div','','history-column'),val=el('strong',String(v.value)),track=el('div','','history-track'),fill=el('div','','history-fill');fill.style.setProperty('--bar-height',Math.max(0,Math.min(100,100*v.value/max))+'%');track.append(fill);
    bar.append(val,track,el('small',v.date.slice(5)));chart.append(bar);
    table.append(el('li',v.date+' : '+number.format(v.value)));
  }
}
function gearDifferences(current,prior){
  const key=x=>String(x?.slot??x?.slotName??x?.category??'');
  const old=new Map(cap(prior,50).map(x=>[key(x),x])),changes=[];
  for(const x of cap(current,50)){const slot=key(x),prev=old.get(slot);old.delete(slot);if(!prev||prev.name!==x.name||prev.ilvl!==x.ilvl||Boolean(prev.hq)!==Boolean(x.hq))changes.push((x.slotName||x.category||'Pièce')+' : '+(prev?prev.name+' → ':'')+x.name);}
  for(const x of old.values())changes.push((x.slotName||x.category||'Pièce')+' : '+x.name+' retiré');
  return changes;
}
function renderGear(){
  const d=data(),select=$('gearJob'), names=namesForJobs();
  if(profile!==select.dataset.pid){select.dataset.pid=profile;select.replaceChildren();}
  fillSelect(select,names,d.activeJob||'Mage blanc');
  const job=select.value, gear=d.privacy?.gear==='private'?null:asObject(d.gear_by_job)[job],box=$('autoGear');box.replaceChildren();
  const official=officialActiveIlvl(d,job),calculated=gearIlvl(d,job);
  if(official!==null)box.append(el('p','iLvl officiel : '+official));
  renderLocalIlvl(d,job);
  $('gearStatus').textContent=d.gear_status||'Aucune collecte pour ce personnage.';
  if(!gear?.items?.length)box.append(el('div','Aucun équipement synchronisé pour cette classe. Équipe-la dans le jeu avant la prochaine collecte.','empty'));
  else{
    box.append(el('p','Dernière collecte : '+formatDate(gear.updated)));
    if(official===null)box.append(el('p',calculated.value===null?'iLvl calculé indisponible · '+calculated.reason:'iLvl calculé (non officiel) : '+calculated.value+' · 12 emplacements','note'));
    for(const item of gear.items){
      const row=el('div','','entry'),info=el('span'),name=el('strong',String(item.name||'').replace(/[\uE03C\uE03D]/g,'').trim());
      if(item.hq||/[\uE03C\uE03D]/.test(item.name||''))name.append(el('span','HQ','hq'));
      const icon=safeUrl(item.icon);if(icon){const img=el('img');img.src=icon;img.alt='';img.width=40;img.height=40;row.append(img);}
      info.append(name,el('span',[item.slotName||item.category,validIlvl(item.ilvl)?'iLvl '+item.ilvl+(adaptiveGearItem(item)?' nominal (adaptatif)':''):null].filter(Boolean).join(' · '),'item-meta'));row.append(info);box.append(row);
    }
    const history=el('details');history.append(el('summary','Historique de l’équipement'));
    const snapshots=cap(gear.history,20);
    for(const [index,h] of snapshots.entries()){
      const record=el('details','','gear-history-record'),pieces=cap(h.items,50),estimate=calculateGearIlvl(pieces,job);
      record.append(el('summary',formatDate(h.updated)+(estimate.value!==null?' · iLvl calculé '+estimate.value:' · iLvl non calculable')));
      const prior=snapshots[index+1],changes=prior?gearDifferences(pieces,prior.items):[];
      if(changes.length){const ul=el('ul');for(const c of changes)ul.append(el('li',c));record.append(el('strong','Changements par rapport au relevé précédent'),ul);}
      record.append(el('p',pieces.map(x=>x.name).join(', ')));history.append(record);
    }
    box.append(history);
  }
  const n=$('gearNote');if(!hasAccess()||document.activeElement!==n)n.value=hasAccess()?manual.gearNotes[job]||'':'';n.disabled=!hasAccess();$('gearForm').querySelector('button').disabled=!hasAccess();
}
function renderAdmin(){
  const access=hasAccess(),m=manual||emptyManual();
  $('adminTitle').textContent='Administration — '+labelFor(profile);
  $('loginForm').hidden=!fb||Boolean(currentUser);
  $('logout').hidden=!currentUser;$('adminForm').hidden=!access;$('goalAdmin').hidden=!access;
  $('sharingPanel').hidden=!access;
  $('shareToggle').disabled=!access||writeCount>0;
  $('shareToggle').textContent=m.sharingEnabled?'Arrêter le partage':'Partager mon suivi';
  $('shareState').textContent=m.sharingEnabled?'Partage actif · lecture seule pour les comptes autorisés.':'Partage désactivé · ton suivi reste privé.';
  $('authMessage').hidden=access;$('authMessage').textContent=!fb?'Firebase n’est pas encore configuré. Le Lodestone reste disponible en mode consultation.':
    !currentUser?'Connecte-toi avec Google pour accéder à tes propres données.':
      membershipStatus==='checking'?'Vérification de l’autorisation du compte…':
      membershipStatus==='unassigned'?'Compte Google connecté, mais pas encore associé à un profil. Demande à l’administrateur Firebase de l’autoriser.':
      membershipStatus==='error'?'Impossible de vérifier l’autorisation. Les données privées restent verrouillées.':
      ownerProfile!==profile?(canView()?'Tu consultes ce profil en lecture seule. Seul son propriétaire peut le modifier.':ready?'Ce joueur ne partage pas son suivi pour le moment.':'Chargement du suivi partagé…'):'Chargement de tes données personnelles…';
  renderRoutineAdmin();
  if(!access){
    for(const field of ['displayName','portraitUrl','goalLevel','note'])$(field).value='';
    $('accent').value='#d5ad60';
    for(const id of ['hiddenSections','hiddenJobs','goalList'])$(id).replaceChildren();
    return;
  }
  const fields=['displayName','accent','portraitUrl','goalLevel','note'];
  for(const key of fields)if(document.activeElement!==$(key))$(key).value=m[key];
  for(const [target,values,selected] of [['hiddenSections',Object.entries(screens),m.hiddenSections],['hiddenJobs',namesForJobs().map(v=>[v,v]),m.hiddenJobs]]){
    const box=$(target);box.replaceChildren();for(const [value,label] of values){const l=el('label'),c=el('input');c.type='checkbox';c.value=value;c.checked=selected.includes(value);l.append(c,el('span',label));box.append(l);}
  }
  fillSelect($('goalJob'),namesForJobs(),data().activeJob||'Mage blanc');
  const list=$('goalList');list.replaceChildren();
  for(const goal of m.goals){const row=el('div','','entry'),b=el('button','Supprimer');row.append(el('span',goal.job+' · niveau '+goal.target),b);b.onclick=()=>savePatch({goals:manual.goals.filter(x=>x.job!==goal.job)});list.append(row);}
}
function renderSettings(){
  const a=hasAccess(),legacy=legacyData();$('export').disabled=!a;$('import').disabled=!a;
  $('legacyBlock').hidden=!legacy||profile!=='profil1'||Boolean(currentUser&&ownerProfile!==profile);$('legacyImport').disabled=!(a&&profile==='profil1');
}
function renderAll(){
  renderPlayers();renderHeader();renderRoutines();renderLists();renderOfficialCollections();renderJobs();renderGoals();renderGear();renderAdmin();renderSettings();
  $('accountStatus').textContent=hasAccess()?'Connecté · '+profile:currentUser?(ownerProfile?(canView()?'Lecture seule · '+labelFor(profile):ready?'Suivi non partagé':'Chargement du profil…'):'Compte Google connecté · accès en attente'):'Mode consultation';
  renderSync();
  show(page);
}
function tick(){
  const now=Date.now(), daily=(period('daily',now)+1)*86400000+15*3600000,
  weekly=Date.UTC(1970,0,6,8)+(period('weekly',now)+1)*604800000;
  const count=n=>{const s=Math.max(0,Math.floor((n-now)/1000));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(' : ');};
  $('clock').textContent=count(daily);$('weeklyClock').textContent=count(weekly);updateTimerViews(now);
}
async function fetchJson(path){
  const response=await fetch(path+'?v='+Math.floor(Date.now()/30000),{cache:'no-cache'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  return response.json();
}
async function fetchPublicData(path){
  if(globalThis.location?.hostname==='uptimal01.github.io'){
    try{return await fetchJson(rawRepository+path.replace(/^\.\//,''));}catch{}
  }
  return fetchJson(path);
}
async function refreshRemote(){
  const generation=++refreshGeneration;$('refreshRemote').disabled=true;
  try{
    const cfg=await fetchPublicData('./config/characters.json');if(generation!==refreshGeneration)return;configs=cfg;
    await Promise.all(profileIds.map(async pid=>{
      const lid=String(configs[pid]?.lodestoneId||'');
      try{
        const d=await fetchPublicData('./data/lodestone/'+pid+'.json');
        if(generation!==refreshGeneration)return;
        if(d.profilId!==pid||String(d.lodestoneId||'')!==lid)throw new Error('En attente de synchronisation du nouvel identifiant');
        const previous=remote[pid];
        // Un ancien fichier Pages ne doit pas annuler une collecte plus récente.
        if(String(previous?.lodestoneId||'')!==lid||!(Date.parse(previous?.lastChecked)>Date.parse(d.lastChecked)))remote[pid]=d;
      }catch(err){
        if(generation!==refreshGeneration)return;
        const old=remote[pid];
        remote[pid]={...(String(old?.lodestoneId||'')===lid?old:{}),profilId:pid,lodestoneId:lid,syncStatus:lid?'erreur_cache':'non_configure',syncError:err.message};
      }
    }));
  }catch(err){setNotice('Impossible de récupérer les données : '+err.message,true);}
  finally{if(generation===refreshGeneration){$('refreshRemote').disabled=false;renderAll();loadCollectionCatalog(generation);}}
}
async function loadCollectionCatalog(generation){
  // Never delay core profile rendering or touch authentication/manual state.
  try{const catalog=await fetchPublicData('./data/lodestone/catalog.json');
    if(generation!==refreshGeneration)return;
    collectionCatalog=asObject(catalog);renderOfficialCollections();
    if(Object.hasOwn(collectionKinds,page))renderCatalog(page);
  }catch{}
}
function renderSync(){
  const approved=Boolean(currentUser&&profileIds.includes(ownerProfile)),configured=profileIds.some(p=>remote[p]?.lodestoneId||configs[p]?.lodestoneId);
  $('syncLodestone').disabled=!configured||!approved||!syncEndpoint||syncBusy||Boolean(syncPollUntil);
  $('syncLodestone').textContent=syncBusy||syncPollUntil?'Synchronisation en cours…':'Synchroniser le Lodestone';
  $('syncProgress').textContent=syncMessage||(!syncEndpoint?'Synchronisation manuelle en attente de configuration.':!approved?'Connecte-toi avec un compte autorisé pour lancer la collecte.':'Collecte de tous les personnages configurés.');
}
async function loadSyncEndpoint(){
  try{
    const cfg=await fetchPublicData('./config/lodestone-sync.json'),u=new URL(cfg.endpoint);
    if(u.protocol==='https:'&&u.hostname.endsWith('.workers.dev')&&!u.username&&!u.password&&u.pathname==='/sync'&&!u.search&&!u.hash)syncEndpoint=u.href;
  }catch{}
  renderSync();
}
async function requestLodestoneSync(){
  if(!currentUser||!profileIds.includes(ownerProfile)||!syncEndpoint||syncBusy||syncPollUntil||!profileIds.some(p=>remote[p]?.lodestoneId||configs[p]?.lodestoneId))return;
  const uid=currentUser.uid,user=currentUser,generation=authGeneration;
  syncBusy=true;syncMessage='Envoi de la demande sécurisée…';renderSync();
  try{
    const token=await user.getIdToken();
    if(generation!==authGeneration||currentUser?.uid!==uid||!profileIds.includes(ownerProfile))throw Error('Connexion modifiée.');
    const configured=profileIds.filter(p=>remote[p]?.lodestoneId||configs[p]?.lodestoneId);
    syncBaseline=Object.fromEntries(configured.map(p=>[p,Date.parse(remote[p]?.lastChecked)||0]));
    const response=await fetch(syncEndpoint,{method:'POST',headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const result=await response.json();
    if(generation!==authGeneration)return;
    if(!response.ok||result.accepted!==true)throw Error(result.message||'La demande a été refusée.');
    // GitHub a seulement accepté le lancement ; attendre les nouveaux fichiers publics.
    syncPollUntil=Date.now()+10*60*1000;
    syncMessage='Demande acceptée. Recherche des nouvelles données (jusqu’à 10 min)…';
  }catch(err){if(generation===authGeneration)syncMessage='Synchronisation non confirmée : '+(err.message||'réessaie plus tard.');}
  finally{syncBusy=false;renderSync();}
}
async function pollLodestone(){
  if(!syncPollUntil||syncPolling)return;
  if(Date.now()>=syncPollUntil){syncPollUntil=0;syncMessage='Aucune nouvelle collecte confirmée dans le délai. Vérifie GitHub Actions ou actualise plus tard.';renderSync();return;}
  syncPolling=true;const generation=authGeneration;
  try{
    await refreshRemote();if(generation!==authGeneration)return;
    const ids=Object.keys(syncBaseline);
    if(ids.length&&ids.every(p=>Date.parse(remote[p]?.lastChecked)>syncBaseline[p])){
      const failed=ids.filter(p=>remote[p]?.syncStatus!=='ok');
      syncPollUntil=0;syncMessage=failed.length?'Collecte vérifiée, mais '+failed.length+' personnage(s) en erreur ou cache. Consulte le statut de chaque profil.':'Nouvelles données Lodestone reçues pour '+ids.length+' personnage(s).';
    }
  }finally{syncPolling=false;renderSync();}
}
async function savePatch(patch){
  if(!hasAccess())return false;
  const pid=profile,uid=currentUser.uid,ref=fb.db.doc(fb.store,'players',pid);
  // update only changed top-level fields; never send remote data.
  writeCount++;$('shareToggle').disabled=true;status('Enregistrement en cours…');
  try{
    const flagChange=Object.hasOwn(patch,'sharingEnabled');
    const sharing=flagChange?patch.sharingEnabled:manual.sharingEnabled;
    const projected=projectShared(patch);
    if(flagChange||sharing&&Object.keys(projected).length){
      const batch=fb.db.writeBatch(fb.store),sharedRef=fb.db.doc(fb.store,'sharedPlayers',pid);
      if(flagChange&&sharing){
        // Première publication : normalise les anciens documents incomplets.
        const full=projectShared(sanitize({...manual,...patch}));
        const privatePatch={...patch,...full};
        batch.set(ref,privatePatch,{mergeFields:Object.keys(privatePatch)});
        batch.set(sharedRef,full);
      }else{
        batch.set(ref,patch,{mergeFields:Object.keys(patch)});
        if(flagChange&&!sharing)batch.delete(sharedRef);
        else batch.set(sharedRef,projected,{mergeFields:Object.keys(projected)});
      }
      await batch.commit();
    }else await fb.db.setDoc(ref,patch,{mergeFields:Object.keys(patch)});
    if(profile===pid&&currentUser?.uid===uid)status('Sauvegarde cloud confirmée.');
    return true;
  }catch(err){
    if(profile===pid&&currentUser?.uid===uid){setNotice('Enregistrement refusé ou indisponible : '+(err.code||err.message),true);status('Modifications non confirmées.');}
    return false;
  }finally{writeCount--;renderAdmin();}
}
function watchManual(){
  if(stopSnapshot){stopSnapshot();stopSnapshot=null;}manual=null;ready=false;
  if(!fb||!currentUser||!profileIds.includes(ownerProfile)){renderAll();return;}
  const pid=profile,uid=currentUser.uid,assigned=ownerProfile,own=assigned===pid;
  const stillCurrent=()=>profile===pid&&currentUser?.uid===uid&&ownerProfile===assigned;
  stopSnapshot=fb.db.onSnapshot(fb.db.doc(fb.store,own?'players':'sharedPlayers',pid),{includeMetadataChanges:true},snapshot=>{
    if(!stillCurrent())return;
    // Ne jamais afficher une projection d'un ami provenant seulement du cache.
    if(snapshot.metadata.fromCache&&(!own||!snapshot.exists())){ready=false;manual=null;renderAll();return;}
    manual=snapshot.exists()?sanitize(own?snapshot.data():projectShared(snapshot.data())):own?emptyManual():null;
    ready=true;renderAll();
    status(own?(snapshot.metadata.hasPendingWrites?'Modifications en attente de confirmation…':snapshot.metadata.fromCache?'Données cloud en cache · hors ligne':'Sauvegarde cloud active · '+(manual.sharingEnabled?'partage activé':'données privées')):manual?'Suivi partagé · lecture seule':'Ce joueur n’a pas partagé son suivi.');
  },err=>{if(stillCurrent()){manual=null;ready=false;setNotice('Accès Firestore indisponible : '+(err.code||err.message),true);renderAll();}});
}
// Seul un document members/{uid} confirmé par Firestore ouvre un profil.
function handleAuthUser(user){
  syncMessage='';syncPollUntil=0;syncBaseline={};
  const generation=++authGeneration;
  if(stopMembership){stopMembership();stopMembership=null;}
  currentUser=user;ownerProfile=null;membershipStatus=user?'checking':'idle';watchManual();
  if(!user)return;
  const {db,store}=fb;
  stopMembership=db.onSnapshot(db.doc(store,'members',user.uid),{includeMetadataChanges:true},snapshot=>{
    if(generation!==authGeneration||currentUser?.uid!==user.uid)return;
    // N'accorde pas un accès initial sur une association lue du cache.
    if(snapshot.metadata.fromCache)return;
    const assigned=snapshot.exists()?snapshot.data()?.profilId:null;
    if(!profileIds.includes(assigned)){
      if(ownerProfile!==null){ownerProfile=null;watchManual();}
      membershipStatus='unassigned';renderAll();
      return;
    }
    membershipStatus='active';
    if(ownerProfile!==assigned){
      ownerProfile=assigned;profile=assigned;watchManual();show('home');setNotice('');
    }else renderAll();
  },err=>{
    if(generation!==authGeneration)return;
    ownerProfile=null;membershipStatus='error';watchManual();
    setNotice('Association du compte indisponible : '+(err.code||err.message),true);renderAll();
  });
}
async function initFirebase(){
  try{
    const config=await fetchJson('./config/firebase.json');
    if(!['apiKey','authDomain','projectId','appId'].every(k=>typeof config[k]==='string'&&config[k].trim())){renderAdmin();return;}
    const cdn='https://www.gstatic.com/firebasejs/13.5.1/';
    const [app,auth,db]=await Promise.all([import(cdn+'firebase-app.js'),import(cdn+'firebase-auth.js'),import(cdn+'firebase-firestore.js')]);
    const instance=app.initializeApp(config),authorization=auth.getAuth(instance),store=db.getFirestore(instance);
    // Session dans cet onglet ; aucun mot de passe ou jeton OAuth n'est stocké par l'application.
    await auth.setPersistence(authorization,auth.browserSessionPersistence);
    const provider=new auth.GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    fb={auth,authorization,db,store,provider};
    auth.onAuthStateChanged(authorization,handleAuthUser);
    renderAll();
  }catch(err){fb=null;setNotice('Firebase n’a pas pu démarrer. Les données Lodestone restent disponibles.',true);renderAll();}
}
function download(data,name){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function importManual(raw){
  if(!hasAccess())return;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Sauvegarde invalide.');
  if(raw.profilId&&raw.profilId!==profile)throw Error('Sauvegarde d’un autre profil.');
  const record=raw.manual||raw;
  if(!['profile','daily','weekly','dailyTasks','weeklyTasks','dailyTimers','weeklyTimers','custom','goalLevel','goals','gearNotes','mounts','minions','displayName'].some(k=>Object.hasOwn(record,k)))throw Error('Données manuelles introuvables.');
  if(confirm('Remplacer les données manuelles du profil '+profile+' ? Les données Lodestone resteront intactes.')){const restored=sanitize(record);delete restored.sharingEnabled;return savePatch(restored);}
}
for(const b of document.querySelectorAll('nav button[data-page]'))b.onclick=()=>{guideReturnPage=null;show(b.dataset.page);scrollTo(0,0);};
$('refreshRemote').onclick=()=>{refreshRemote();if(!syncEndpoint)loadSyncEndpoint();};
$('shareToggle').onclick=async()=>{
  if(!hasAccess()||writeCount)return;
  const enable=!manual.sharingEnabled;
  if(!confirm(enable?'Partager tes gils, poétiques, tâches (avec leurs noms et détails), minuteurs, objectifs, montures, compagnons et niveaux manuels avec les autres comptes autorisés ? Tes notes personnelles et notes d’équipement restent privées.':'Arrêter le partage ? Les autres joueurs ne pourront plus consulter ton suivi manuel.'))return;
  if(await savePatch({sharingEnabled:enable}))setNotice(enable?'Partage activé. Tes amis peuvent consulter ton suivi sans le modifier.':'Partage arrêté.');
};
$('syncLodestone').onclick=requestLodestoneSync;
for(const k of ['gil','poetics'])$(k).onchange=()=>{const value=int($(k).value,0,k==='poetics'?2000:999999999999,null);if(value===null){setNotice('Montant invalide.',true);renderRoutines();}else savePatch({[k]:value});};
for(const k of Object.keys(limits))$(k+'Form').onsubmit=e=>{
  e.preventDefault();if(!hasAccess())return;const input=e.target.querySelector('input'),name=input.value.trim().slice(0,100);
  if(name&&manual[k].length<limits[k]){savePatch({[k]:[...manual[k],{name,done:false}]});input.value='';}
};
$('gearJob').onchange=()=>{$('gearNote').blur();$('localIlvlValue').blur();renderGear();};
$('localIlvlForm').onsubmit=e=>{
  e.preventDefault();
  const d=data(),job=$('gearJob').value,key=ilvlLocalKey(d,job),value=int($('localIlvlValue').value,0,9999,null);
  if(!key||$('localIlvlPanel').hidden)return;
  if(value===null){setNotice('Entre un iLvl entier affiché en jeu.',true);return;}
  try{localStorage.setItem(key,JSON.stringify({value,date:new Date().toISOString(),snapshot:ilvlSnapshot(d,job)}));setNotice('iLvl enregistré sur ce navigateur.');}
  catch{setNotice('Impossible d’enregistrer cet iLvl sur ce navigateur.',true);return;}
  renderGear();renderProgress();
};
$('localIlvlClear').onclick=()=>{
  const d=data(),job=$('gearJob').value,key=ilvlLocalKey(d,job);
  if(!key||$('localIlvlPanel').hidden)return;
  try{localStorage.removeItem(key);setNotice('iLvl saisi effacé sur ce navigateur.');}
  catch{setNotice('Impossible d’effacer cet iLvl.',true);return;}
  $('localIlvlValue').blur();renderGear();renderProgress();
};
$('gearForm').onsubmit=e=>{e.preventDefault();if(hasAccess())savePatch({gearNotes:{...manual.gearNotes,[$('gearJob').value]:$('gearNote').value.slice(0,3000)}});};
$('loginForm').onsubmit=async e=>{
  e.preventDefault();if(!fb||currentUser)return;const button=e.target.querySelector('button');button.disabled=true;setNotice('');
  try{await fb.auth.signInWithPopup(fb.authorization,fb.provider);}
  catch(err){
    const message={
      'auth/popup-closed-by-user':'Connexion annulée. Tu peux réessayer.',
      'auth/popup-blocked':'La fenêtre Google a été bloquée. Autorise les fenêtres contextuelles pour ce site, puis réessaie.',
      'auth/unauthorized-domain':'Le domaine de ce site doit être ajouté aux domaines autorisés dans Firebase Authentication.',
      'auth/operation-not-allowed':'Le fournisseur Google doit être activé dans Firebase Authentication.',
      'auth/network-request-failed':'Impossible de joindre Google. Vérifie ta connexion Internet.'
    }[err?.code]||'Connexion Google impossible pour le moment. Réessaie.';
    setNotice(message,true);
  }
  finally{button.disabled=false;}
};
$('logout').onclick=async()=>{if(fb){try{await fb.auth.signOut(fb.authorization);setNotice('Déconnecté.');}catch{setNotice('Déconnexion impossible.',true);}}};
$('adminForm').onsubmit=e=>{
  e.preventDefault();if(!hasAccess())return;
  const portraitUrl=$('portraitUrl').value.trim();if(portraitUrl&&!safeUrl(portraitUrl)){setNotice('Le portrait doit utiliser une URL HTTPS.',true);return;}
  const checked=id=>[...$(id).querySelectorAll('input:checked')].map(x=>x.value);
  savePatch({displayName:$('displayName').value.trim().slice(0,80),accent:$('accent').value,portraitUrl,note:$('note').value.slice(0,1000),
    goalLevel:int($('goalLevel').value,1,100,50),hiddenSections:checked('hiddenSections'),hiddenJobs:checked('hiddenJobs')});
};
$('routinePeriod').onchange=()=>selectRoutineGroup($('routinePeriod').value);
$('routineCancel').onclick=()=>{clearRoutineForm();renderRoutineAdmin();};
$('routineRestore').onclick=()=>{
  if(!hasAccess())return;const g=activeRoutineGroup();
  if(confirm('Restaurer la liste d’origine ? Les tâches personnalisées, cases cochées et minuteurs de cette routine seront supprimés.')){clearRoutineForm();saveRoutineTasks(g,defaultTasks(g),{reset:true});}
};
$('routineForm').onsubmit=async e=>{
  e.preventDefault();if(!hasAccess())return;
  const g=activeRoutineGroup(),current=tasksFor(g),pid=profile,uid=currentUser.uid,editingId=routineEditor.editingId;
  const name=$('routineName').value.trim().slice(0,100),category=$('routineCategory').value.trim().slice(0,40),detail=$('routineDetail').value.trim().slice(0,160),timerMinutes=int($('routineMinutes').value||'0',0,MAX_TIMER_MINUTES,null);
  if(!name||timerMinutes===null){setNotice('Indique un nom et une durée valide (0 à 10 080 minutes).',true);return;}
  let id=editingId;
  if(id===null){const used=new Set(current.map(t=>t.id));id=Array.from({length:MAX_ROUTINE_TASKS},(_,i)=>i).find(i=>!used.has(i));if(id===undefined){setNotice('Limite de 50 tâches atteinte.',true);return;}}
  else if(!current.some(t=>t.id===id)){setNotice('Cette tâche n’existe plus.',true);clearRoutineForm();return;}
  const task={id,name,category,detail,timerMinutes},chosen=$('routineGuide').value;
  if(chosen==='none')task.guideId='';else if(guideById.has(chosen))task.guideId=chosen;
  const next=editingId===null?[...current,task]:current.map(t=>t.id===id?task:t);
  if(await saveRoutineTasks(g,next)&&sameRoutineOwner(pid,uid)&&activeRoutineGroup().id===g.id&&routineEditor.editingId===editingId&&$('routineName').value.trim()===name){clearRoutineForm();renderRoutineAdmin();}
};
$('goalForm').onsubmit=e=>{e.preventDefault();if(!hasAccess())return;const job=$('goalJob').value,target=int($('goalTarget').value,1,100,null);
  if(job&&target)savePatch({goals:[...manual.goals.filter(x=>x.job!==job),{job,target}].slice(0,40)});};
$('export').onclick=()=>{if(hasAccess())download({version:6.7,profilId:profile,manual},'ff14-'+profile+'-sauvegarde.json');};
$('import').onchange=async e=>{const pid=profile;try{let file=e.target.files[0];if(!file)return;let raw=JSON.parse(await file.text());if(profile!==pid||!hasAccess())throw Error('Le profil a changé.');await importManual(raw);}catch(err){setNotice(err.message||'Sauvegarde invalide.',true);}finally{e.target.value='';}};
$('legacyExport').onclick=()=>{const raw=legacyData();if(raw)download(raw,'ff14-ancienne-sauvegarde.json');};
$('legacyImport').onclick=()=>{if(hasAccess()&&profile==='profil1'){try{importManual(legacyData());}catch(err){setNotice(err.message,true);}}};
try{const selected=localStorage.getItem('ff14-profile-selected');if(profileIds.includes(selected))profile=selected;}catch{}
setupGuides();
for(const [button,id] of [['mountGuide','chocobo-mount'],['minionGuide','minions'],['gearGuide','glamour']])$(button).onclick=()=>openGuide(id,page);
$('guideSearch').oninput=()=>renderGuides();$('guideCategory').onchange=()=>renderGuides();$('guideLevel').onchange=()=>renderGuides();
$('guideClear').onclick=()=>{$('guideSearch').value='';$('guideCategory').value='all';$('guideLevel').value='all';renderGuides();};
$('guideBack').onclick=()=>{const screen=guideReturnPage||'missions';guideReturnPage=null;show(screen);scrollTo(0,0);};
for(const kind of Object.keys(collectionKinds)){
  $('compare'+kind).onchange=()=>renderOfficialCollection(kind);
  $('filter'+kind).onchange=()=>renderOfficialCollection(kind);
  $('search'+kind).oninput=()=>renderOfficialCollection(kind);
  $('clear'+kind).onclick=()=>{$('search'+kind).value='';$('filter'+kind).value='all';renderOfficialCollection(kind);};
}
for(const kind of Object.keys(collectionKinds)){
  $('catalog'+kind+'Search').oninput=()=>{catalogPages[kind]=0;renderCatalog(kind);};
  $('catalog'+kind+'Prev').onclick=()=>{catalogPages[kind]=Math.max(0,catalogPages[kind]-1);renderCatalog(kind);};
  $('catalog'+kind+'Next').onclick=()=>{catalogPages[kind]++;renderCatalog(kind);};
}
$('historyMetric').onchange=renderProgress;
$('achievementSearch').oninput=()=>{achievementPage=0;renderAchievements();};
for(const id of ['achievementCompare','achievementCategory','achievementSide','achievementSort'])$(id).onchange=()=>{achievementPage=0;renderAchievements();};
$('achievementPrev').onclick=()=>{achievementPage=Math.max(0,achievementPage-1);renderAchievements();};
$('achievementNext').onclick=()=>{achievementPage++;renderAchievements();};
$('achievementClear').onclick=()=>{$('achievementSearch').value='';$('achievementCategory').value='all';$('achievementSide').value='all';achievementPage=0;renderAchievements();};
renderAll();tick();setInterval(tick,1000);setInterval(pollLodestone,30000);
let lastPeriods=groups.map(g=>period(g.id)).join(',');
setInterval(()=>{const periods=groups.map(g=>period(g.id)).join(',');if(periods!==lastPeriods){lastPeriods=periods;renderRoutines();}},15000);
refreshRemote();initFirebase();loadSyncEndpoint();
