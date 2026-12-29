/* Tests de la logique du frontend sans navigateur ni Firebase réel. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const base=path.resolve(__dirname,'..');
class Node{
  constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};this.value='';this.hidden=false;this.disabled=false;this._text='';this.checked=false;this.attrs={};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=[...children];this._text='';if(this.tagName==='SELECT')this.value='';}
  set textContent(t){this._text=String(t);this.children=[];}
  get textContent(){return this._text+this.children.map(v=>v.textContent??String(v)).join('');}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){delete this.attrs[k];delete this[k];}
  querySelector(selector){if(selector==='input')return this.elements?.find(e=>e.tagName==='INPUT');if(selector==='button')return this.elements?.find(e=>e.tagName==='BUTTON');return null;}
  querySelectorAll(){return [];}
  blur(){}
}
const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
const nodes={};for(const m of html.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"/gi))nodes[m[2]]=new Node(m[1],m[2]);
for(const k of ['custom','mounts','minions','gear','login','goal'])nodes[k+'Form'].elements=[new Node('input'),new Node('button')];
nodes.gearForm.elements=[nodes.gearNote,new Node('button')];
const nav=[...html.matchAll(/data-page="([^"]+)"/g)].map(m=>{const n=new Node('button');n.dataset.page=m[1];return n;});
const panels=[...html.matchAll(/<([a-z]+)[^>]*data-screen="([^"]+)"/g)].map(m=>{const n=new Node(m[1]);n.dataset.screen=m[2];return n;});
const storage={'ff14-dashboard-v1':JSON.stringify({profile:{gil:'41',whm:'50'},gear:{Arme:'Bâton'}})};
// Deterministic public fixtures: the test never reads real player or Firebase configuration.
const fixtures={
  './config/characters.json':{profil1:{lodestoneId:'123'},profil2:{lodestoneId:''},profil3:{lodestoneId:''}},
  './config/firebase.json':{},'./config/lodestone-sync.json':{},
  './data/lodestone/profil1.json':{profilId:'profil1',lodestoneId:'123',name:'Joueur test',syncStatus:'ok',activeJob:'Mage blanc',jobs:{'Mage blanc':50,'Botaniste':40},
    gear_by_job:{'Mage blanc':{items:[{name:'Canne des flammes',hq:true,slot:0,ilvl:60}],history:[]}}},
  './data/lodestone/profil2.json':{profilId:'profil2',lodestoneId:'',syncStatus:'non_configure'},
  './data/lodestone/profil3.json':{profilId:'profil3',lodestoneId:'',syncStatus:'non_configure'}
};
const context=vm.createContext({console,Intl,URL,Date,Blob,document:{body:new Node('body'),getElementById:id=>nodes[id],createElement:t=>new Node(t),querySelectorAll:q=>q.includes('data-page')?nav:q==='[data-screen]'?panels:[]},
  localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v;},removeItem:k=>{delete storage[k];}},fetch:async url=>{const k=url.split('?')[0];return {ok:Object.hasOwn(fixtures,k),status:404,json:async()=>JSON.parse(JSON.stringify(fixtures[k]))};},
  setInterval:()=>0,setTimeout:()=>0,confirm:()=>true,scrollTo(){}});
const run=s=>vm.runInContext(s,context);
(async()=>{
  run(fs.readFileSync(path.join(base,'guides.js'),'utf8'));
  run(fs.readFileSync(path.join(base,'app.js'),'utf8'));
  await new Promise(r=>setImmediate(r));
  assert(nodes.remoteName.textContent.includes('Joueur test'));
  assert.equal(nodes.players.children.length,3);
  assert(nodes.gil.disabled);
  assert.equal(run('officialJob("Mage blanc")'),50);
  assert.equal(run('officialJob("Botaniste")'),40);
  assert.equal(run('officialJob("Paladin")'),null);
  run('$("gearJob").value="Mage blanc";renderGear()');
  assert(nodes.autoGear.textContent.includes('HQ'));
  run('switchProfile("profil2")');
  assert.equal(run('officialJob("Mage blanc")'),null);
  assert(!nodes.autoGear.textContent.includes('Canne des flammes'));
  run('switchProfile("profil1")');
  assert(nodes.legacyBlock.hidden===false);
  assert(nodes.legacyImport.disabled);
  assert.equal(JSON.parse(storage['ff14-dashboard-v1']).profile.gil,'41');
  const day=Date.UTC(2026,11,28,15),week=Date.UTC(2026,11,29,8);
  assert.equal(run('period("daily",'+day+')-period("daily",'+(day-1)+')'),1);
  assert.equal(run('period("weekly",'+week+')-period("weekly",'+(week-1)+')'),1);
  const legacy=JSON.parse(run('JSON.stringify(sanitize(legacyData()))'));
  assert.equal(legacy.gil,41);assert.equal(legacy.manualLevels['Mage blanc'],50);assert(legacy.gearNotes['Mage blanc'].includes('Bâton'));
  // Fake auth only: the UI is gated by ownerProfile. Real Firestore rules must be tested after configuration.
  run('fb={db:{doc:()=>({}),onSnapshot:()=>()=>{},setDoc:async(ref,payload)=>{globalThis.lastWrite=payload;}}};currentUser={uid:"test"};ownerProfile="profil1";manual=emptyManual();ready=true;renderAll()');
  assert(!nodes.gil.disabled);assert.equal(run('hasAccess()'),true);
  // Version 6.3 : catalogue public, correspondances implicites et explicites.
  assert.equal(run('guideCatalog.length'),28);
  assert.equal(run('guideById.size'),28);
  assert(run('guideCatalog.every(g=>g.steps.length>=2&&g.sources.every(s=>safeUrl(s.url)))'));
  assert(run('groups.every(g=>defaultTasks(g).every(t=>Boolean(linkedGuide(t))))'));
  assert.equal(run('linkedGuide({name:"Expédition du servant 2"}).id'),'retainers');
  assert.equal(run('linkedGuide({name:"Mission aléatoire : épopée"}).id'),'roulette-msq');
  assert.equal(run('linkedGuide({name:"Servant 2",guideId:"sylphs"}).id'),'sylphs');
  assert.equal(run('linkedGuide({name:"Servant 2",guideId:""})'),null);
  assert.equal(run('sanitizeTasks([{id:1,name:"x",guideId:"retainers"}])[0].guideId'),'retainers');
  assert.equal(run('Object.hasOwn(sanitizeTasks([{id:1,name:"x",guideId:"invalid"}])[0],"guideId")'),false);
  assert.equal(run('guideLevel(guideById.get("retainers")).status'),'met');
  assert.equal(run('guideLevel(guideById.get("khloe")).status'),'below');
  assert.equal(run('guideLevel(guideById.get("story")).status'),'variable');
  assert(run('guideMatches(guideById.get("amaljaa"),"Amalj aa","Peuples alliés","met")'));
  assert(!run('guideMatches(guideById.get("amaljaa"),"Amalj aa","Servants","met")'));
  run('openGuide("retainers","missions")');
  assert.equal(run('page'),'guides');
  assert(nodes.guideDetail.textContent.includes('Chevalier servant'));
  assert(nodes.guideDetail.textContent.includes('Niveau atteint'));
  assert.equal(nodes.guideBack.hidden,false);
  nodes.guideBack.onclick();
  assert.equal(run('page'),'missions');
  run('openGuide("khloe","missions")');
  assert(nodes.guideDetail.textContent.includes('Aventures imaginaires'));
  nodes.guideSearch.value='bruit introuvable zz';nodes.guideSearch.oninput();
  assert(nodes.guideList.textContent.includes('Aucun guide'));
  assert(nodes.guideDetail.hidden);
  nodes.guideClear.onclick();
  assert.equal(nodes.guideList.children.length,28);
  assert(!nodes.guideDetail.hidden);
  run('prepareGuideTask(guideById.get("retainers"))');
  assert.equal(run('page'),'admin');
  assert.equal(nodes.routineName.value,'Expéditions de servants');
  assert.equal(nodes.routineGuide.value,'retainers');
  assert.equal(nodes.routineMinutes.value,'60');
  assert.equal(run('manual.dailyTasks.length'),8,'préremplir une tâche ne doit pas l’enregistrer avant confirmation');
  nodes.routineCancel.onclick();

  await run('savePatch({gil:123})');
  assert.equal(run('lastWrite.gil'),123);assert.equal(run('Object.keys(lastWrite).length'),1);
  // V6.2 : les anciens index restent des identifiants stables ; les listes vides sont valides.
  assert.equal(run('sanitize({daily:{key:period("daily"),done:[0,4]}}).dailyTasks.length'),8);
  assert.deepEqual(JSON.parse(run('JSON.stringify(sanitize({daily:{key:period("daily"),done:[0,4]}}).daily.done)')),[0,4]);
  assert.equal(run('sanitize({dailyTasks:[]}).dailyTasks.length'),0);
  assert.equal(run('sanitizeTasks([{id:0,name:"Test"},{id:0,name:"Duplicata"},{id:99,name:"Invalide"}]).length'),1);
  assert.equal(run('sanitizeTasks(Array.from({length:60},(_,id)=>({id,name:"T"+id}))).length'),50);
  // Fake snapshot after every write; verify form controls and patch fields.
  run('fb.db.setDoc=async(ref,payload)=>{globalThis.lastWrite=payload;manual=sanitize({...manual,...payload});renderAll();}');
  run('manual=sanitize({daily:{key:period("daily"),done:[4]}});renderAll();selectRoutineGroup("daily")');
  assert.equal(nodes.routinesAdmin.hidden,false);
  assert.equal(nodes.routineList.children.length,8);
  nodes.routineName.value='Servant 2';nodes.routineCategory.value='Servants';nodes.routineDetail.value='Récolte';nodes.routineMinutes.value='60';nodes.routineGuide.value='retainers';
  await nodes.routineForm.onsubmit({preventDefault(){}});
  assert.equal(run('manual.dailyTasks.length'),9);
  assert.equal(run('manual.dailyTasks[8].name'),'Servant 2');
  assert.equal(run('manual.dailyTasks[8].timerMinutes'),60);
  assert.equal(run('manual.dailyTasks[8].guideId'),'retainers');
  assert.equal(run('Object.keys(lastWrite).sort().join()'),'daily,dailyTasks,dailyTimers');
  assert.deepEqual(JSON.parse(run('JSON.stringify(manual.daily.done)')),[4]);
  run('editTask(manual.dailyTasks[8])');
  nodes.routineName.value='Servant 2 — matériaux';
  await nodes.routineForm.onsubmit({preventDefault(){}});
  assert.equal(run('manual.dailyTasks[8].name'),'Servant 2 — matériaux');
  assert.equal(run('manual.dailyTasks[8].id'),8);
  await run('setTaskTimer(groups[0],8,60)');
  assert(run('manual.dailyTimers[8]-Date.now()>3590000'));
  assert.equal(run('Object.keys(lastWrite).join()'),'dailyTimers');
  assert.equal(run('secondsLabel(3600000)'),'01:00:00');
  run('updateTimerViews(Date.now()+3600001)');
  assert(nodes.app.textContent.includes('Terminé !'));
  const end=run('manual.dailyTimers[8]');
  // Reordering keeps completed tasks and timers with their IDs.
  await run('saveRoutineTasks(groups[0],[...manual.dailyTasks].reverse())');
  assert.equal(run('manual.dailyTasks[0].id'),8);
  assert.equal(run('manual.dailyTimers[8]'),end);
  assert.equal(run('manual.dailyTasks[0].guideId'),'retainers');
  assert.deepEqual(JSON.parse(run('JSON.stringify(manual.daily.done)')),[4]);
  run('manual=sanitize({...manual,daily:{key:period("daily")-1,done:[4]}})');
  assert.equal(run('manual.daily.done.length'),0);
  assert.equal(run('manual.dailyTimers[8]'),end,'timer survives rollover');
  await run('savePatch({daily:{key:period("daily"),done:[8]}})');
  await run('saveRoutineTasks(groups[0],manual.dailyTasks.filter(t=>t.id!==8))');
  assert.equal(run('manual.daily.done.length'),0);
  assert.equal(run('Object.hasOwn(manual.dailyTimers,"8")'),false);
  await run('saveRoutineTasks(groups[1],[])');
  assert.equal(run('manual.weeklyTasks.length'),0);
  assert.equal(run('manual.dailyTasks.length'),8);
  await run('saveRoutineTasks(groups[1],defaultTasks(groups[1]),{reset:true})');
  assert.equal(run('manual.weeklyTasks.length'),3);
  run('selectRoutineGroup("daily")');
  nodes.routineName.value='Privé';
  await nodes.routineForm.onsubmit({preventDefault(){}});
  assert(nodes.app.textContent.includes('Privé'));
  run('switchProfile("profil3")');
  assert.equal(nodes.routinesAdmin.hidden,true);
  assert.equal(nodes.routineName.value,'');
  assert(!nodes.app.textContent.includes('Privé'));
  assert.equal(run('timerViews.length'),0);
  assert.equal(run('guideLevel(guideById.get("khloe")).status'),'unknown');
  run('openGuide("retainers","missions")');
  assert(nodes.guideDetail.textContent.includes('Niveau non disponible'));
  assert(!nodes.guideDetail.textContent.includes('Ajouter à ma routine'));
  run('show("home")');

  assert(nodes.gil.disabled);assert.equal(run('hasAccess()'),false);
  // V6.5 — collections officielles indépendantes des suivis Firestore.
  run(`remote.profil1={...remote.profil1,lodestoneId:"123",name:"Joueur A",collections:{
    mounts:{status:"ok",total:2,items:[{id:"a".repeat(40),name:"Monture commune"},{id:"b".repeat(40),name:"Monture A"}]},
    minions:{status:"ok",total:0,items:[]}}};
    remote.profil2={...remote.profil2,lodestoneId:"456",name:"Joueur B",collections:{
    mounts:{status:"names_pending",total:2,items:[{id:"a".repeat(40),name:"Monture commune"},{id:"c".repeat(40),name:""}]},
    minions:{status:"private",total:null,items:[]}}};
    renderAll();switchProfile("profil1");show("mounts");
    $("comparemounts").value="profil2";$("comparemounts").onchange()`);
  assert.equal(run('officialCollection("profil1","mounts").total'),2);
  assert.equal(run('officialCollection("profil1","minions").total'),0);
  assert.equal(run('officialCollection("profil2","minions").total'),null);
  assert.equal(run('compareCollections(officialCollection("profil1","minions"),officialCollection("profil2","minions"))'),null);
  assert.equal(run('compareCollections(officialCollection("profil1","mounts"),officialCollection("profil2","mounts")).common'),1);
  assert(nodes.officialmountsList.textContent.includes('Monture A'));
  assert(nodes.officialmountsList.textContent.includes('Nom en attente'));
  assert(nodes.comparemountsSummary.textContent.includes('En commun'));
  assert.equal(nodes.officialmountsList.children.length,3);
  nodes.filtermounts.value='right';nodes.filtermounts.onchange();
  assert.equal(nodes.officialmountsList.children.length,1);
  assert(nodes.officialmountsList.textContent.includes('Joueur B'));
  nodes.clearmounts.onclick();
  nodes.searchmounts.value='commune';nodes.searchmounts.oninput();
  assert.equal(nodes.officialmountsList.children.length,1);
  assert(nodes.officialmountsList.textContent.includes('Monture commune'));
  nodes.clearmounts.onclick();
  run('remote.profil2.collections.mounts.status="incomplete";renderOfficialCollections()');
  assert(nodes.filtermounts.disabled,'incomplete lists must not claim missing mounts');
  assert(nodes.comparemountsSummary.textContent.includes('Comparaison indisponible'));
  assert(!nodes.officialmountsList.textContent.includes('Nom en attente'));
  assert(nodes.collectionOverview.textContent.includes('Privée'));
  // Le popup Google est simulé : la connexion seule ne donne aucun droit.
  run(`globalThis.callbacks={};globalThis.popupCalls=0;fb={
    authorization:{},provider:{},auth:{signInWithPopup:async()=>{popupCalls++;}},
    db:{doc:(_,collection,id)=>collection+'/'+id,onSnapshot:(ref,_,callback)=>{callbacks[ref]=callback;return ()=>{delete callbacks[ref];};}},
    store:{}};handleAuthUser(null)`);
  await run('$("loginForm").onsubmit({preventDefault(){},target:$("loginForm")})');
  assert.equal(run('popupCalls'),1);
  run('handleAuthUser({uid:"google-user"})');
  assert.equal(run('hasAccess()'),false);
  run('callbacks["members/google-user"]({metadata:{fromCache:true},exists:()=>true,data:()=>({profilId:"profil1"})})');
  assert.equal(run('ownerProfile'),null,'cached membership must not authorize');
  run('callbacks["members/google-user"]({metadata:{fromCache:false},exists:()=>false})');
  assert.equal(run('membershipStatus'),"unassigned");
  assert(nodes.gil.disabled);
  run('callbacks["members/google-user"]({metadata:{fromCache:false},exists:()=>true,data:()=>({profilId:"profil2"})})');
  assert.equal(run('profile'),"profil2");
  run('callbacks["players/profil2"]({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({gil:42})})');
  assert.equal(run('hasAccess()'),true);
  assert.equal(run('manual.gil'),42);
  run('switchProfile("profil1")');
  assert(nodes.gil.disabled,'other owner profile cannot be edited');
  // No cached data from a friend; confirmed shared projection is read-only.
  run('callbacks["sharedPlayers/profil1"]({metadata:{fromCache:true},exists:()=>true,data:()=>({gil:555})})');
  assert.equal(run('canView()'),false);
  run('callbacks["sharedPlayers/profil1"]({metadata:{fromCache:false},exists:()=>true,data:()=>({gil:555,poetics:222,mounts:[{name:"Chocobo",done:true}],minions:[{name:"Mascotte",done:false}],dailyTimers:{"4":Date.now()+60000},note:"PRIVATE",gearNotes:{"Mage blanc":"SECRET"}})})');
  assert.equal(run('canView()'),true);
  assert.equal(run('hasAccess()'),false);
  assert.equal(nodes.gil.value,555);
  assert.equal(nodes.poetics.value,222);
  assert(nodes.gil.disabled);
  assert(nodes.mountsList.textContent.includes('Chocobo'));
  assert(nodes.minionsList.textContent.includes('Mascotte'));
  assert(nodes.mountsList.children[0].children[0].disabled);
  assert.equal(nodes.mountsList.children[0].children.length,2);
  assert.equal(nodes.sharingPanel.hidden,true);
  assert.equal(run('manual.note'),'');
  assert.equal(run('Object.keys(manual.gearNotes).length'),0);
  assert(run('timerViews.length')>0);
  assert.equal(await run('savePatch({gil:1})'),false);
  run('callbacks["sharedPlayers/profil1"]({metadata:{fromCache:false},exists:()=>false})');
  assert(!run('canView()'));
  assert.equal(nodes.gil.value,'');
  run('switchProfile("profil2")');
  run('callbacks["players/profil2"]({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({gil:42})})');
  // Batch shares only approved fields and preserves private note/backup.
  run(`globalThis.writes=[];fb.db.writeBatch=()=>({
    set:(ref,patch,options)=>writes.push({ref,patch,options}),
    delete:ref=>writes.push({ref,deleted:true}),
    commit:async()=>{const p=writes.find(x=>x.ref==="players/profil2");manual=sanitize({...manual,...p.patch});renderAll();}
  });manual=sanitize({gil:42,note:"Private",gearNotes:{"Mage blanc":"Private gear"}});ready=true;renderAll()`);
  assert.equal(run('manual.sharingEnabled'),false);
  await run('savePatch({sharingEnabled:true})');
  assert.equal(run('writes.length'),2);
  assert.equal(run('writes[1].ref'),'sharedPlayers/profil2');
  assert.equal(run('writes[1].patch.gil'),42);
  assert.equal(run('Object.hasOwn(writes[1].patch,"note")'),false);
  assert.equal(run('Object.hasOwn(writes[1].patch,"gearNotes")'),false);
  assert.equal(run('manual.note'),'Private');
  run('writes=[]');
  await run('savePatch({gil:101})');
  assert.equal(run('writes[1].patch.gil'),101);
  assert.equal(run('Object.keys(writes[1].patch).join()'),'gil');
  run('writes=[]');
  await run('savePatch({sharingEnabled:false})');
  assert.equal(run('writes[1].deleted'),true);
  assert.equal(run('manual.sharingEnabled'),false);
  // Accepted dispatch is not yet proof of newly collected data.
  run(`syncEndpoint="https://example.workers.dev/sync";currentUser.getIdToken=async()=>"short-lived-token";globalThis.syncRequest=null;
    fetch=async(url,options)=>{syncRequest={url,options};return {ok:true,json:async()=>({accepted:true})};};renderSync()`);
  assert.equal(nodes.syncLodestone.disabled,false);
  await run('requestLodestoneSync()');
  assert.equal(run('syncRequest.options.headers.Authorization'),'Bearer short-lived-token');
  assert(run('syncPollUntil>Date.now()'));
  assert(nodes.syncLodestone.disabled);
  assert(nodes.syncProgress.textContent.includes('Demande acceptée'));
  run('callbacks["members/google-user"]({metadata:{fromCache:false},exists:()=>false})');
  assert.equal(run('hasAccess()'),false,'revoked membership blocks access');
  assert.equal(run('manual'),null,'revoked membership clears private data');
  run('handleAuthUser(null)');
  assert.equal(run('currentUser'),null);
  // V6.6: catalogue, images et mesures publiques (aucune écriture Firestore).
  run(`switchProfile("profil1");remote.profil1={
      ...remote.profil1,activeJob:"Mage blanc",jobs:{"Mage blanc":50,"Botaniste":50},averageIlvl:90,
      achievements:{status:"ok",total:1,items:[{id:"12",name:"Haut fait vérifié"}]},
      progressHistory:[{date:"2026-12-28",jobs:{"Mage blanc":49},mounts:2},{date:"2026-12-29",jobs:{"Mage blanc":50},mounts:3}]
    };collectionCatalog={mounts:{status:"ok",items:[{id:1,name:"Monture A",image:"https://ffxivcollect.com/images/mounts/large/1.png",sources:[{type:"Quête",text:"Lancer une quête"}]}]}};
    renderAll();show("mounts")`);
  assert.equal(run('catalogMatch("mounts","Monture A").id'),1);
  assert.equal(run('collectionImage("javascript:alert(1)")'),'');
  assert.equal(run('collectionImage("https://evil.invalid/test.png")'),'');
  assert(nodes.catalogmountsList.textContent.includes('Lancer une quête'));
  assert(nodes.officialmountsList.textContent.includes('Lancer une quête'));
  nodes.catalogmountsSearch.value='introuvable';nodes.catalogmountsSearch.oninput();
  assert(nodes.catalogmountsList.textContent.includes('Aucun résultat'));
  run('show("progress")');
  assert(nodes.progressStats.textContent.includes('90'));
  assert(nodes.historyChart.textContent.includes('49'));
  assert(nodes.historyChart.textContent.includes('50'));
  assert(nodes.historyNote.textContent.includes('+1'));
  assert.equal(nodes.historyTable.children.length,2);
  run('show("achievements")');
  assert(nodes.achievementList.textContent.includes('Haut fait vérifié'));
  assert.equal(run('officialAchievements().total'),1);
  run('remote.profil1.achievements.status="private";renderAchievements()');
  assert.equal(run('officialAchievements().total'),null);
  assert(!nodes.achievementList.textContent.includes('Haut fait vérifié'));
  assert(nodes.achievementStatus.textContent.includes('privés'));
  assert(run('gearDifferences([{slot:0,name:"Bâton B"}],[{slot:0,name:"Bâton A"}])[0].includes("Bâton A → Bâton B")'));
  run('switchProfile("profil3");show("progress")');
  assert(!nodes.historyChart.textContent.includes('49'));
  assert(nodes.historyNote.textContent.includes('Aucune observation'));
  assert(nodes.gil.disabled);
  // V6.7: points officiels, titres et dates, filtres, comparaison par ID et protection des listes privées.
  run(`switchProfile("profil1");remote.profil1.achievements={status:"ok",total:2,reportedTotal:2,points:495,items:[
      {id:"12",name:'Haut fait Personnage "Test historique" accompli.'},
      {id:"13",name:"Défi",category:"Combats",obtainedAt:"2026-12-29T04:30:00+00:00"}]};
    remote.profil1.progressHistory=[{date:"2026-12-28",achievementPoints:480},{date:"2026-12-29",achievementPoints:495}];
    remote.profil2={...remote.profil2,lodestoneId:"456",name:"Ami",achievements:{status:"ok",total:2,reportedTotal:2,points:300,items:[{id:"12",name:"Autre nom",category:"Personnage"},{id:"14",name:"Trésor",category:"Objets"}]}};
    show("achievements")`);
  assert.equal(run('officialAchievements().points'),495);
  assert(nodes.achievementMetrics.textContent.includes('495'));
  assert(nodes.achievementList.textContent.includes('Test historique'));
  assert(!nodes.achievementList.textContent.includes('accompli'));
  assert(nodes.achievementList.textContent.includes('Combats'));
  nodes.achievementCategory.value='Combats';nodes.achievementCategory.onchange();
  assert.equal(nodes.achievementList.children.length,1);
  assert(nodes.achievementList.textContent.includes('Défi'));
  nodes.achievementClear.onclick();
  nodes.achievementCompare.value='profil2';nodes.achievementCompare.onchange();
  assert(nodes.achievementCompareSummary.textContent.includes('En commun'));
  assert.equal(run('compareAchievements(officialAchievements(),officialAchievements("profil2")).common'),1);
  nodes.achievementSide.value='right';nodes.achievementSide.onchange();
  assert(nodes.achievementList.textContent.includes('Trésor'));
  assert(!nodes.achievementList.textContent.includes('Défi'));
  run('remote.profil2.achievements.status="private";renderAchievements()');
  assert(nodes.achievementCompareSummary.textContent.includes('Comparaison indisponible'));
  assert(!nodes.achievementList.textContent.includes('Trésor'));
  assert(!nodes.achievementMetrics.textContent.includes('300'));
  run('show("progress")');nodes.historyMetric.value='achievementPoints';nodes.historyMetric.onchange();
  assert(nodes.historyChart.textContent.includes('495'));
  assert(nodes.historyNote.textContent.includes('+15'));
  run('remote.profil1.achievements.status="private";renderProgress()');
  assert(!nodes.historyChart.textContent.includes('495'));
  // V6.8 — average by gear slot, scaling item handling, local owner-only observation.
  run(`globalThis.testGear=[0,2,3,4,6,7,8,9,10,11,12].map(slot=>({slot,ilvl:95,name:"Équipement",category:slot===0?"Arme à deux mains d’élémentaliste":""}));`);
  assert.equal(run('calculateGearIlvl([...testGear,{slot:13,ilvl:30}],"Mage blanc").value'),95);
  assert.equal(run('calculateGearIlvl(testGear.map(x=>({...x,category:x.slot===0?"Arme à une main":""})),"Mage blanc").value'),null);
  assert.equal(run('calculateGearIlvl(testGear.slice(0,-1),"Mage blanc").value'),null);
  assert.equal(run('calculateGearIlvl(testGear.map(x=>x.slot===8?{...x,adaptiveIlvl:true,ilvl:690}:x),"Mage blanc").value'),null);
  assert.equal(run('calculateGearIlvl(testGear.map(x=>x.slot===8?{...x,name:"Boucle d’oreille de Halone",ilvl:690}:x),"Mage blanc").value'),null);
  assert.equal(run('calculateGearIlvl(testGear.map(x=>({...x,category:""})).concat({slot:1,ilvl:80}),"Botaniste").value'),93);
  run(`globalThis.botGear=[19,29,10,15,6,20,25,5,5,5,5,11].map((ilvl,i)=>({slot:[0,1,2,3,4,6,7,8,9,10,11,12][i],ilvl,name:"Objet"}));`);
  assert.equal(run('calculateGearIlvl(botGear,"Botaniste").value'),12);
  run(`remote.profil1={...remote.profil1,activeJob:"Mage blanc",averageIlvl:null,privacy:{gear:"public"},gear_by_job:{
    "Mage blanc":{items:testGear.map(x=>x.slot===8?{...x,name:"Boucle d’oreille de Halone",ilvl:690}:x),history:[]},
    "Botaniste":{items:botGear,history:[]}}};
    fb={};currentUser={uid:"ilvl-test"};ownerProfile="profil1";manual=emptyManual();ready=true;renderAll();show("gear");$("gearJob").value="Mage blanc";renderGear();`);
  assert(nodes.autoGear.textContent.includes("nominal (adaptatif)"));
  assert(nodes.autoGear.textContent.includes("Objet adaptatif"));
  assert.equal(nodes.localIlvlPanel.hidden,false);
  nodes.localIlvlValue.value='87';nodes.localIlvlForm.onsubmit({preventDefault(){}});
  assert(nodes.localIlvlStatus.textContent.includes('87'));
  run('show("progress")');
  assert(nodes.progressStats.textContent.includes('Dernier iLvl saisi en jeu87'));
  assert(nodes.progressIlvlNote.textContent.includes('Objet adaptatif'));
  assert(!nodes.progressStats.textContent.includes('Moy.'));
  run('remote.profil1.jobs["Mage blanc"]=51;renderProgress()');
  assert(nodes.progressIlvlNote.textContent.includes('a changé'));
  run('remote.profil1.averageIlvl=88;renderProgress()');
  assert(nodes.progressStats.textContent.includes('iLvl officiel actif88'));
  assert(nodes.progressStats.textContent.includes('Dernier iLvl saisi en jeu87'));
  run('currentUser={uid:"autre-compte"};renderGear();renderProgress()');
  assert(!nodes.progressStats.textContent.includes('Dernier iLvl saisi en jeu87'));
  run('currentUser={uid:"ilvl-test"};renderGear();renderProgress();$("gearJob").value="Botaniste";renderGear()');
  assert(nodes.autoGear.textContent.includes('iLvl calculé (non officiel) : 12'));
  assert(!nodes.localIlvlStatus.textContent.includes('87'));
  run('$("gearJob").value="Mage blanc";renderGear();$("localIlvlClear").onclick()');
  assert.equal(run('localIlvl(data(),"Mage blanc")'),null);
  run('remote.profil1.privacy.gear="private";renderProgress()');
  assert(!nodes.progressStats.textContent.includes('iLvl officiel actif88'));
  assert.equal(run('gearIlvl(data(),"Mage blanc").value'),null);
  console.log('OK : v6.8 — calcul par emplacement, objet adaptatif détecté, lecture locale et confidentialité.');
  console.log('OK : v6.7 — dates, catégories, points, comparaison et confidentialité.');
  console.log('OK : v6.6 — catalogue, sources, images filtrées, hauts faits privés, observations graphiques et isolation.');
  console.log('OK : trois profils, HQ, migration, resets UTC, popup Google simulé, autorisation UID confirmée, accès refusé aux autres profils et révocation réactive. Routines personnalisables, édition, minuteurs, réorganisation, échéances et isolation des profils. Guide 6.3 : 28 fiches, recherche, filtres, association, navigation, ancien format et protection par profil.');
})().catch(error=>{console.error(error);process.exit(1)});
