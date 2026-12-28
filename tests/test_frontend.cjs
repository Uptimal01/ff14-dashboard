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
const context=vm.createContext({console,Intl,URL,Date,Blob,document:{body:new Node('body'),getElementById:id=>nodes[id],createElement:t=>new Node(t),querySelectorAll:q=>q.includes('data-page')?nav:q==='[data-screen]'?panels:[]},
  localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v;}},fetch:async url=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(base,url.split('?')[0]),'utf8'))}),
  setInterval:()=>0,setTimeout:()=>0,confirm:()=>true,scrollTo(){}});
const run=s=>vm.runInContext(s,context);
(async()=>{
  run(fs.readFileSync(path.join(base,'app.js'),'utf8'));
  await new Promise(r=>setImmediate(r));
  assert(nodes.remoteName.textContent.includes('Nululupa Tatalupa'));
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
  run('fb={db:{doc:()=>({}),setDoc:async(ref,payload)=>{globalThis.lastWrite=payload;}}};currentUser={uid:"test"};ownerProfile="profil1";manual=emptyManual();ready=true;renderAll()');
  assert(!nodes.gil.disabled);assert.equal(run('hasAccess()'),true);
  await run('savePatch({gil:123})');
  assert.equal(run('lastWrite.gil'),123);assert.equal(run('Object.keys(lastWrite).length'),1);
  run('switchProfile("profil3")');
  assert(nodes.gil.disabled);assert.equal(run('hasAccess()'),false);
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
  run('switchProfile("profil2")');
  run('callbacks["players/profil2"]({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({gil:42})})');
  run('callbacks["members/google-user"]({metadata:{fromCache:false},exists:()=>false})');
  assert.equal(run('hasAccess()'),false,'revoked membership blocks access');
  assert.equal(run('manual'),null,'revoked membership clears private data');
  run('handleAuthUser(null)');
  assert.equal(run('currentUser'),null);
  console.log('OK : trois profils, HQ, migration, resets UTC, popup Google simulé, autorisation UID confirmée, accès refusé aux autres profils et révocation réactive.');
})().catch(error=>{console.error(error);process.exit(1)});
