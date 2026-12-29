// Worker autonome. À déployer chez Cloudflare, pas dans le navigateur.
// Le jeton GITHUB_TOKEN n'est jamais écrit dans le dépôt.
const ORIGIN='https://uptimal01.github.io';
const PROJECT='ff14-dashboard';
const REPO='Uptimal01/ff14-dashboard';
const DOC='projects/'+PROJECT+'/databases/(default)/documents/syncControl/lodestone';
const FIRESTORE='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents:commit';
const DISPATCH='https://api.github.com/repos/'+REPO+'/actions/workflows/sync.yml/dispatches';
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store'};
const json=(status,message,accepted=false)=>new Response(JSON.stringify({accepted,message}),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
export default {
  async fetch(request,env){
    const u=new URL(request.url);
    if(u.pathname!=='/sync')return json(404,'Ressource introuvable.');
    if(request.headers.get('Origin')!==ORIGIN)return json(403,'Origine non autorisée.');
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    if(request.method!=='POST')return json(405,'Méthode non autorisée.');
    // Pas de paramètres contrôlant le dépôt, le workflow ou la branche.
    if(u.search)return json(400,'Paramètres non autorisés.');
    if(!env.GITHUB_TOKEN)return json(503,'Le service de synchronisation n’est pas encore configuré.');
    const auth=request.headers.get('Authorization')||'';
    // La signature, le projet Firebase, l'expiration et l'autorisation
    // sont contrôlés par Firestore ; la forme JWT seule ne suffit jamais.
    if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8192)return json(401,'Connexion Google requise.');
    try{
      // Transaction atomique avec l'horodatage du serveur. La règle Firestore
      // approuve le membre ET contrôle le délai global avant tout appel GitHub.
      const gate=await fetch(FIRESTORE,{method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},
        body:JSON.stringify({writes:[{update:{name:DOC,fields:{}},updateTransforms:[{fieldPath:'lastRequest',setToServerValue:'REQUEST_TIME'}]}]}),
        redirect:'error'});
      if(gate.status===401)return json(401,'Reconnecte-toi avec Google.');
      if(gate.status===403||gate.status===409)return json(403,'Compte non autorisé ou délai anti-abus de 10 minutes non écoulé.');
      if(!gate.ok)return json(503,'Vérification Firebase indisponible. Réessaie plus tard.');
      const result=await fetch(DISPATCH,{method:'POST',headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,'Accept':'application/vnd.github+json','Content-Type':'application/json','User-Agent':'ff14-dashboard-sync','X-GitHub-Api-Version':'2022-11-28'},
        body:JSON.stringify({ref:'main'}),redirect:'error'});
      // GitHub peut répondre 204 (ou 200 avec détails selon la version API).
      if(result.status!==204&&result.status!==200)return json(502,'GitHub n’a pas accepté la demande. Vérifie le jeton et réessaie après 10 minutes.');
      return json(200,'Demande de collecte acceptée par GitHub.',true);
    }catch{return json(503,'Service temporairement indisponible. Réessaie plus tard.');}
  }
};
