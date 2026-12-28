const $ = id => document.getElementById(id);
const el=(tag, text='', cls='')=>{ const x=document.createElement(tag); if(text!==undefined)x.textContent=text; if(cls)x.className=cls; return x; };
const append=(parent,...children)=>parent.append(...children);
const profileIds=['profil1','profil2','profil3'];
const profileLabels={profil1:'Joueur 1',profil2:'Ami 1',profil3:'Ami 2'};
const groups=[
  {id:'daily',title:'Routine quotidienne',tasks:[
    ['Mission aléatoire : gain de niveaux','XP · 15–25 min'],['Mission aléatoire : donjons de haut niveau','Poétiques · 15–25 min'],
    ['Mission aléatoire : épopée','XP et poétiques · 15–50 min'],['Livraisons de grande compagnie','Artisanat et récolte · 5–20 min'],
    ['Expéditions de servants','Matériaux · 2 min'],['Quêtes des tribus alliées','Réputation · 10–30 min'],
    ['Mandats (facultatif)','XP · 15 min'],['Avancer dans l’épopée','Déblocages · 30 min']]},
  {id:'weekly',title:'Routine hebdomadaire',tasks:[['Carnet d’objectifs','XP et gils'],['Méga Cactpot','PGS'],['Carnet de Khloe (niveau 60, à débloquer)','XP et récompenses']]}
];
const jobs={"Combat":["Paladin","Guerrier","Chevalier noir","Pistosabreur","Mage blanc","Érudit","Astromancien","Sage","Moine","Chevalier dragon","Ninja","Samouraï","Faucheur","Vipère","Barde","Machiniste","Danseur","Mage noir","Invocateur","Mage rouge","Pictomancien","Mage bleu"],
"Artisanat":["Menuisier","Forgeron","Armurier","Orfèvre","Tanneur","Couturier","Alchimiste","Cuisinier"],"Récolte":["Mineur","Botaniste","Pêcheur"]};
const allJobs=Object.values(jobs).flat();
const screens={missions:'Missions',jobs:'Classes',mounts:'Montures',minions:'Compagnons',gear:'Équipement'};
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
function resetFor(group, state=manual){
  const key=period(group.id), value=asObject(state?.[group.id]);
  return {key,done:value.key===key?[...new Set(cap(value.done,group.tasks.length).filter(i=>Number.isInteger(i)&&i>=0&&i<group.tasks.length))]:[]};
}
function emptyManual(){return {displayName:'',accent:'#d5ad60',portraitUrl:'',note:'',goalLevel:50,gil:0,poetics:0,
  daily:resetFor(groups[0],{}),weekly:resetFor(groups[1],{}),goals:[],custom:[],mounts:[],minions:[],
  gearNotes:{},manualLevels:{},hiddenSections:[],hiddenJobs:[]};}
function sanitize(raw){
  const d=asObject(raw), legacy=asObject(d.profile), out=emptyManual();
  out.displayName=str(d.displayName,80);out.accent=/^#[0-9a-f]{6}$/i.test(d.accent)?d.accent:out.accent;
  out.portraitUrl=safeUrl(d.portraitUrl).slice(0,500);out.note=str(d.note,1000);
  out.goalLevel=int(d.goalLevel,1,100,50);out.gil=int(d.gil??legacy.gil,0,999999999999,0);
  out.poetics=int(d.poetics??legacy.poetics,0,2000,0);
  for(const g of groups)out[g.id]=resetFor(g,d);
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
  out.hiddenSections=[...new Set(cap(d.hiddenSections,20).filter(x=>Object.hasOwn(screens,x)))];
  out.hiddenJobs=[...new Set(cap(d.hiddenJobs,40).filter(x=>typeof x==='string'&&x.length<=80))];
  return out;
}
function legacyData(){try{const raw=localStorage.getItem('ff14-dashboard-v1');return raw?JSON.parse(raw):null;}catch{return null;}}
function hasAccess(){return Boolean(fb&&currentUser&&ownerProfile===profile&&ready&&manual);}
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
  if(!['home','missions','jobs','mounts','minions','gear','admin','settings'].includes(screen))screen='home';
  if(hasAccess()&&manual.hiddenSections.includes(screen))screen='home';
  page=screen;
  for(const panel of document.querySelectorAll('[data-screen]'))panel.hidden=!panel.dataset.screen.split(' ').includes(page)||(hasAccess()&&manual.hiddenSections.includes('missions')&&['app','custom'].includes(panel.id));
  document.querySelectorAll('nav button[data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);b.hidden=hasAccess()&&manual.hiddenSections.includes(b.dataset.page);});
  if(page==='admin')renderAdmin();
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
  if(Number.isInteger(d.averageIlvl))chip('iLvl officiel '+d.averageIlvl);
  for(const field of ['title','freeCompany','grandCompany'])if(d[field])chip(d[field]);
  if(!d.lodestoneId)chip('Non configuré','warn');else if(d.syncStatus==='ok')chip('Synchronisé','good');else chip('Données en attente / cache','warn');
  $('officialLink').hidden=!/^\d+$/.test(d.lodestoneId||'');
  if(!$('officialLink').hidden)$('officialLink').href='https://fr.finalfantasyxiv.com/lodestone/character/'+d.lodestoneId+'/';
  $('remoteStatus').textContent=d.syncStatus==='non_configure'?'Renseigne l’identifiant du personnage dans config/characters.json.':
    (d.syncStatus==='erreur_cache'?'Dernière collecte valide : '+formatDate(d.updated)+' · Vérifié : '+formatDate(d.lastChecked)+' · '+(d.syncError||'Synchronisation en attente'):'Dernière collecte : '+formatDate(d.updated));
}
function renderRoutines(){
  const app=$('app');app.replaceChildren();
  for(const g of groups){
    const current=resetFor(g),done=current.done, s=el('section');
    s.append(el('h2',g.title),el('p',hasAccess()?done.length+' / '+g.tasks.length+' terminées':'Connecte-toi pour accéder à ton suivi.'));
    const prog=el('progress');prog.max=g.tasks.length;prog.value=done.length;s.append(prog);
    g.tasks.forEach((t,i)=>{
      const l=el('label'),c=el('input');c.type='checkbox';c.checked=done.includes(i);c.disabled=!hasAccess();
      c.onchange=()=>{const r=resetFor(g);r.done=c.checked?[...new Set([...r.done,i])]:r.done.filter(x=>x!==i);savePatch({[g.id]:r});};
      const span=el('span',t[0]);span.append(el('small',t[1]));l.append(c,span);s.append(l);
    });
    const reset=el('button','Réinitialiser');reset.disabled=!hasAccess();reset.style.marginTop='16px';reset.onclick=()=>{if(confirm('Réinitialiser cette liste ?'))savePatch({[g.id]:{key:period(g.id),done:[]}});};s.append(reset);app.append(s);
    $(g.id+'Count').textContent=hasAccess()?done.length+' / '+g.tasks.length:'—';
  }
  for(const k of ['gil','poetics']){
    $(k).disabled=!hasAccess();if(document.activeElement!==$(k))$(k).value=hasAccess()?manual[k]:'';
  }
}
function renderLists(){
  for(const k of Object.keys(limits)){
    const list=$(k+'List'),form=$(k+'Form');list.replaceChildren();
    for(const i of form.elements)i.disabled=!hasAccess();
    if(!hasAccess()){list.append(el('div','Suivi privé. Connecte-toi à ce profil.','empty'));continue;}
    const values=manual[k];
    for(const [idx,item] of values.entries()){
      const row=el('div','','entry'),check=el('input');check.type='checkbox';check.checked=item.done;
      check.onchange=()=>savePatch({[k]:manual[k].map((x,i)=>i===idx?{...x,done:check.checked}:x)});
      const span=el('span',item.name);if(item.done)span.style.textDecoration='line-through';
      const b=el('button','×');b.setAttribute('aria-label','Supprimer '+item.name);b.onclick=()=>savePatch({[k]:manual[k].filter((_,i)=>idx!==i)});
      row.append(check,span,b);list.append(row);
    }
    if(!values.length)list.append(el('div','Aucun élément pour le moment.','empty'));
  }
}
function jobCard(name){
  const row=el('div','','job-card'),v=officialJob(name),legacy=hasAccess()?manual.manualLevels[name]:null,target=hasAccess()?manual.goals.find(x=>x.job===name)?.target||manual.goalLevel:50;
  row.append(el('h3',name),el('b',v===null?'—':number.format(v)),el('p',v===null?(legacy?'Ancien niveau manuel : '+legacy:'Non renseigné sur le Lodestone'):'Niveau officiel'));
  if(v!==null){const p=el('progress');p.max=target;p.value=Math.min(v,target);row.append(p,el('p',v>=target?'Objectif atteint':'Objectif '+target+' · '+(target-v)+' niveau(x)'));}
  return row;
}
function renderJobs(){
  const box=$('classBox');box.replaceChildren();$('globalGoal').textContent='Objectif : niveau '+(hasAccess()?manual.goalLevel:50);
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
  const custom=hasAccess()?manual.goals:[];
  const goalList=custom.length?custom:Object.keys(asObject(data().jobs)).map(job=>({job,target:hasAccess()?manual.goalLevel:50}));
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
function renderGear(){
  const d=data(),select=$('gearJob'), names=namesForJobs();
  if(profile!==select.dataset.pid){select.dataset.pid=profile;select.replaceChildren();}
  fillSelect(select,names,d.activeJob||'Mage blanc');
  const job=select.value, gear=asObject(d.gear_by_job)[job],box=$('autoGear');box.replaceChildren();
  $('gearStatus').textContent=d.gear_status||'Aucune collecte pour ce personnage.';
  if(!gear?.items?.length)box.append(el('div','Aucun équipement synchronisé pour cette classe. Équipe-la dans le jeu avant la prochaine collecte.','empty'));
  else{
    box.append(el('p','Dernière collecte : '+formatDate(gear.updated)));
    const items=gear.items.filter(x=>Number.isFinite(x.ilvl));
    if(items.length)box.append(el('p','Moyenne des pièces relevées : '+Math.round(items.reduce((a,x)=>a+x.ilvl,0)/items.length)+' · '+items.length+'/'+gear.items.length+' pièces (pas l’iLvl officiel)'));
    for(const item of gear.items){
      const row=el('div','','entry'),info=el('span'),name=el('strong',String(item.name||'').replace(/[\uE03C\uE03D]/g,'').trim());
      if(item.hq||/[\uE03C\uE03D]/.test(item.name||''))name.append(el('span','HQ','hq'));
      const icon=safeUrl(item.icon);if(icon){const img=el('img');img.src=icon;img.alt='';img.width=40;img.height=40;row.append(img);}
      info.append(name,el('span',[item.slotName||item.category,Number.isFinite(item.ilvl)?'iLvl '+item.ilvl:null].filter(Boolean).join(' · '),'item-meta'));row.append(info);box.append(row);
    }
    const history=el('details');history.append(el('summary','Historique de l’équipement'));
    for(const h of cap(gear.history,20))history.append(el('p',formatDate(h.updated)+' — '+cap(h.items,50).map(x=>x.name).join(', ')));
    box.append(history);
  }
  const n=$('gearNote');if(document.activeElement!==n)n.value=hasAccess()?manual.gearNotes[job]||'':'';n.disabled=!hasAccess();$('gearForm').querySelector('button').disabled=!hasAccess();
}
function renderAdmin(){
  const access=hasAccess(),m=manual||emptyManual();
  $('adminTitle').textContent='Administration — '+labelFor(profile);
  $('loginForm').hidden=!fb||Boolean(currentUser);
  $('logout').hidden=!currentUser;$('adminForm').hidden=!access;$('goalAdmin').hidden=!access;
  $('authMessage').hidden=access;$('authMessage').textContent=!fb?'Firebase n’est pas encore configuré. Le Lodestone reste disponible en mode consultation.':
    !currentUser?'Connecte-toi avec Google pour accéder à tes propres données.':
      membershipStatus==='checking'?'Vérification de l’autorisation du compte…':
      membershipStatus==='unassigned'?'Compte Google connecté, mais pas encore associé à un profil. Demande à l’administrateur Firebase de l’autoriser.':
      membershipStatus==='error'?'Impossible de vérifier l’autorisation. Les données privées restent verrouillées.':
      ownerProfile!==profile?'Ce compte n’a pas accès à ce profil. Sélectionne ton propre profil ou déconnecte-toi.':'Chargement de tes données personnelles…';
  if(!access)return;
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
  $('legacyBlock').hidden=!legacy||profile!=='profil1';$('legacyImport').disabled=!(a&&profile==='profil1');
}
function renderAll(){
  renderPlayers();renderHeader();renderRoutines();renderLists();renderJobs();renderGoals();renderGear();renderAdmin();renderSettings();
  $('accountStatus').textContent=hasAccess()?'Connecté · '+profile:currentUser?(ownerProfile?'Compte connecté · autre profil':'Compte Google connecté · accès en attente'):'Mode consultation';
  show(page);
}
function tick(){
  const now=Date.now(), daily=(period('daily',now)+1)*86400000+15*3600000,
  weekly=Date.UTC(1970,0,6,8)+(period('weekly',now)+1)*604800000;
  const count=n=>{const s=Math.max(0,Math.floor((n-now)/1000));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(' : ');};
  $('clock').textContent=count(daily);$('weeklyClock').textContent=count(weekly);
}
async function fetchJson(path){
  const response=await fetch(path+'?v='+Math.floor(Date.now()/30000),{cache:'no-cache'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  return response.json();
}
async function refreshRemote(){
  const generation=++refreshGeneration;$('refreshRemote').disabled=true;
  try{
    const cfg=await fetchJson('./config/characters.json');if(generation!==refreshGeneration)return;configs=cfg;
    await Promise.all(profileIds.map(async pid=>{
      const lid=String(configs[pid]?.lodestoneId||'');
      try{
        const d=await fetchJson('./data/lodestone/'+pid+'.json');
        if(generation!==refreshGeneration)return;
        if(d.profilId!==pid||String(d.lodestoneId||'')!==lid)throw new Error('En attente de synchronisation du nouvel identifiant');
        remote[pid]=d;
      }catch(err){
        if(generation!==refreshGeneration)return;
        const old=remote[pid];
        remote[pid]={...(String(old?.lodestoneId||'')===lid?old:{}),profilId:pid,lodestoneId:lid,syncStatus:lid?'erreur_cache':'non_configure',syncError:err.message};
      }
    }));
  }catch(err){setNotice('Impossible de récupérer les données : '+err.message,true);}
  finally{if(generation===refreshGeneration){$('refreshRemote').disabled=false;renderAll();}}
}
async function savePatch(patch){
  if(!hasAccess())return;
  const pid=profile,uid=currentUser.uid,ref=fb.db.doc(fb.store,'players',pid);
  // update only changed top-level fields; never send remote data.
  writeCount++;status('Enregistrement en cours…');
  try{
    await fb.db.setDoc(ref,patch,{mergeFields:Object.keys(patch)});
    if(profile===pid&&currentUser?.uid===uid)status('Sauvegarde cloud confirmée.');
  }catch(err){
    if(profile===pid&&currentUser?.uid===uid){setNotice('Enregistrement refusé ou indisponible : '+(err.code||err.message),true);status('Modifications non confirmées.');}
  }finally{writeCount--;}
}
function watchManual(){
  if(stopSnapshot){stopSnapshot();stopSnapshot=null;}manual=null;ready=false;
  if(!fb||!currentUser||ownerProfile!==profile){renderAll();return;}
  const pid=profile,uid=currentUser.uid;
  stopSnapshot=fb.db.onSnapshot(fb.db.doc(fb.store,'players',pid),{includeMetadataChanges:true},snapshot=>{
    if(profile!==pid||currentUser?.uid!==uid||ownerProfile!==pid)return;
    if(snapshot.metadata.fromCache&&!snapshot.exists()){ready=false;manual=null;renderAll();return;}
    manual=sanitize(snapshot.exists()?snapshot.data():{});ready=true;renderAll();
    status(snapshot.metadata.hasPendingWrites?'Modifications en attente de confirmation…':snapshot.metadata.fromCache?'Données cloud en cache · hors ligne':'Sauvegarde cloud active · données privées');
  },err=>{if(profile===pid&&currentUser?.uid===uid){manual=null;ready=false;setNotice('Accès Firestore indisponible : '+(err.code||err.message),true);renderAll();}});
}
// Seul un document members/{uid} confirmé par Firestore ouvre un profil.
function handleAuthUser(user){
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
  if(!['profile','daily','weekly','custom','goalLevel','goals','gearNotes','mounts','minions','displayName'].some(k=>Object.hasOwn(record,k)))throw Error('Données manuelles introuvables.');
  if(confirm('Remplacer les données manuelles du profil '+profile+' ? Les données Lodestone resteront intactes.'))return savePatch(sanitize(record));
}
for(const b of document.querySelectorAll('nav button[data-page]'))b.onclick=()=>{show(b.dataset.page);scrollTo(0,0);};
$('refreshRemote').onclick=refreshRemote;
for(const k of ['gil','poetics'])$(k).onchange=()=>{const value=int($(k).value,0,k==='poetics'?2000:999999999999,null);if(value===null){setNotice('Montant invalide.',true);renderRoutines();}else savePatch({[k]:value});};
for(const k of Object.keys(limits))$(k+'Form').onsubmit=e=>{
  e.preventDefault();if(!hasAccess())return;const input=e.target.querySelector('input'),name=input.value.trim().slice(0,100);
  if(name&&manual[k].length<limits[k]){savePatch({[k]:[...manual[k],{name,done:false}]});input.value='';}
};
$('gearJob').onchange=()=>{$('gearNote').blur();renderGear();};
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
$('goalForm').onsubmit=e=>{e.preventDefault();if(!hasAccess())return;const job=$('goalJob').value,target=int($('goalTarget').value,1,100,null);
  if(job&&target)savePatch({goals:[...manual.goals.filter(x=>x.job!==job),{job,target}].slice(0,40)});};
$('export').onclick=()=>{if(hasAccess())download({version:6,profilId:profile,manual},'ff14-'+profile+'-sauvegarde.json');};
$('import').onchange=async e=>{const pid=profile;try{let file=e.target.files[0];if(!file)return;let raw=JSON.parse(await file.text());if(profile!==pid||!hasAccess())throw Error('Le profil a changé.');await importManual(raw);}catch(err){setNotice(err.message||'Sauvegarde invalide.',true);}finally{e.target.value='';}};
$('legacyExport').onclick=()=>{const raw=legacyData();if(raw)download(raw,'ff14-ancienne-sauvegarde.json');};
$('legacyImport').onclick=()=>{if(hasAccess()&&profile==='profil1'){try{importManual(legacyData());}catch(err){setNotice(err.message,true);}}};
try{const selected=localStorage.getItem('ff14-profile-selected');if(profileIds.includes(selected))profile=selected;}catch{}
renderAll();tick();setInterval(tick,1000);
let lastPeriods=groups.map(g=>period(g.id)).join(',');
setInterval(()=>{const periods=groups.map(g=>period(g.id)).join(',');if(periods!==lastPeriods){lastPeriods=periods;renderRoutines();}},15000);
refreshRemote();initFirebase();
