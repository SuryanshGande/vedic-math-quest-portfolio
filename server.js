const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,ADMIN=process.env.ADMIN_PASSWORD||'';
const DIR=process.env.DATA_DIR||path.join(__dirname,'data'),FILE=path.join(DIR,'db.json');
if(ADMIN.length<8){console.error('Set ADMIN_PASSWORD (at least 8 characters) first.');process.exit(1)}
fs.mkdirSync(DIR,{recursive:true});
const UP=process.env.UPSTASH_REDIS_REST_URL,UT=process.env.UPSTASH_REDIS_REST_TOKEN;
let db={students:{},sessions:{}},chain=Promise.resolve();
const up=cmd=>fetch(UP,{method:'POST',headers:{Authorization:'Bearer '+UT,'Content-Type':'application/json'},body:JSON.stringify(cmd)}).then(r=>r.json());
const save=()=>{if(UP){chain=chain.then(()=>up(['SET','vmq:db',JSON.stringify(db)])).catch(e=>console.error('save failed',e.message))}else{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)}};
async function init(){if(UP){const r=await up(['GET','vmq:db']);if(r.error)throw new Error(r.error);if(r.result)db=JSON.parse(r.result)}else{try{db=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch{}}}
process.on('SIGTERM',()=>chain.then(()=>process.exit(0)));
const sha=s=>crypto.createHash('sha256').update(s).digest(),same=(a,b)=>crypto.timingSafeEqual(sha(a),sha(b));
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex'),tok=()=>crypto.randomBytes(24).toString('hex');
const today=()=>new Date().toISOString().slice(0,10),admins=new Map(),fails=new Map();
const pub=f=>{const p=path.join(__dirname,'public',f);return fs.readFileSync(fs.existsSync(p)?p:path.join(__dirname,f))};
const ALPHA='abcdefghjkmnpqrstuvwxyz23456789',genPw=()=>Array.from({length:8},()=>ALPHA[crypto.randomInt(ALPHA.length)]).join('');
const slug=n=>n.toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,12)||'student';
const uname=n=>{let u;do u=slug(n)+crypto.randomInt(100,1000);while(db.students[u]);return u};
const live=s=>s&&s.active&&!(s.expires&&s.expires<today());
const cookies=r=>Object.fromEntries((r.headers.cookie||'').split(';').map(c=>c.trim().split('=')).filter(c=>c[0]));
const ck=(r,n,v,age)=>`${n}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${r.headers['x-forwarded-proto']==='https'?'; Secure':''}`;
function student(r){const s=db.sessions[cookies(r).sid];if(!s||Date.now()-s.t>30*864e5)return null;return live(db.students[s.u])?s.u:null}
const isAdmin=r=>(admins.get(cookies(r).aid)||0)>Date.now();
const send=(res,code,b,type='application/json',h={})=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...h});res.end(type==='application/json'?JSON.stringify(b):b)};
const body=r=>new Promise(ok=>{let d='';r.on('data',c=>{d+=c;if(d.length>1e5)r.destroy()});r.on('end',()=>{try{ok(JSON.parse(d||'{}'))}catch{ok({})}})});
const dropSessions=u=>{let n=0;for(const t in db.sessions)if(db.sessions[t].u===u){delete db.sessions[t];n++}return n};
const blocked=k=>{const f=fails.get(k);return f&&f.n>=5&&Date.now()-f.t<6e5};
const fail=k=>{const f=fails.get(k);fails.set(k,{n:f&&Date.now()-f.t<6e5?f.n+1:1,t:Date.now()})};
const server=http.createServer(async(req,res)=>{
 const p=new URL(req.url,'http://x').pathname,m=req.method,ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
 try{
  if(m==='GET'&&p==='/')return send(res,200,pub(student(req)?'app.html':'login.html'),'text/html');
  if(m==='GET'&&p==='/admin')return send(res,200,pub('admin.html'),'text/html');
  if(p==='/api/login'&&m==='POST'){
   const b=await body(req),u=String(b.username||'').trim().toLowerCase(),k=ip+'|'+u,s=db.students[u];
   if(blocked(k))return send(res,429,{error:'Too many tries. Please wait 10 minutes.'});
   if(!s||!same(hash(String(b.password||''),s.salt),s.hash)){fail(k);return send(res,401,{error:'Wrong username or password.'})}
   fails.delete(k);
   if(!s.active)return send(res,403,{error:'This account is paused. Please ask your teacher.'});
   if(s.expires&&s.expires<today())return send(res,403,{error:'Access has ended. Please ask your teacher.'});
   const kicked=dropSessions(u),t=tok();db.sessions[t]={u,t:Date.now()};s.kicks+=kicked;s.logins++;s.last=new Date().toISOString();save();
   return send(res,200,{ok:1},'application/json',{'Set-Cookie':ck(req,'sid',t,2592000)});
  }
  if(p==='/api/logout'&&m==='POST'){delete db.sessions[cookies(req).sid];save();return send(res,200,{ok:1},'application/json',{'Set-Cookie':ck(req,'sid','',0)})}
  if(p==='/api/progress'){
   const u=student(req);if(!u)return send(res,401,{error:'login'});const s=db.students[u];
   if(m==='PUT'){const b=await body(req);s.stars=[...new Set((Array.isArray(b.stars)?b.stars:[]).filter(n=>Number.isInteger(n)&&n>=0&&n<24))];save()}
   return send(res,200,{name:s.name,stars:s.stars});
  }
  if(p==='/api/admin/login'&&m==='POST'){
   const b=await body(req),k=ip+'|admin';
   if(blocked(k))return send(res,429,{error:'Too many tries. Please wait 10 minutes.'});
   if(!same(String(b.password||''),ADMIN)){fail(k);return send(res,401,{error:'Wrong password.'})}
   fails.delete(k);const t=tok();admins.set(t,Date.now()+432e5);
   return send(res,200,{ok:1},'application/json',{'Set-Cookie':ck(req,'aid',t,43200)});
  }
  if(p.startsWith('/api/admin/')){
   if(!isAdmin(req))return send(res,401,{error:'login'});
   const rest=p.slice(11).split('/');
   if(rest[0]==='students'&&!rest[1]){
    if(m==='GET')return send(res,200,Object.entries(db.students).map(([u,s])=>({username:u,name:s.name,active:s.active,expires:s.expires,last:s.last,logins:s.logins,kicks:s.kicks,stars:s.stars.length})));
    if(m==='POST'){const b=await body(req),out=[];
     for(const x of(Array.isArray(b.students)?b.students:[]).slice(0,200)){
      const name=String(x.name||'').trim().slice(0,60);if(!name)continue;
      const given=String(x.password||'').trim(),password=given.length>=6?given:genPw(),u=uname(name),salt=tok();
      db.students[u]={name,salt,hash:hash(password,salt),active:true,expires:/^\d{4}-\d\d-\d\d$/.test(b.expires||'')?b.expires:'',stars:[],logins:0,kicks:0,last:''};
      out.push({name,username:u,password});
     }
     save();return send(res,200,out)}
   }
   const u=decodeURIComponent(rest[1]||''),s=db.students[u];if(!s)return send(res,404,{error:'Not found'});
   if(m==='PATCH'){const b=await body(req);let np;
    if('active' in b){s.active=!!b.active;if(!s.active)dropSessions(u)}
    if('expires' in b)s.expires=/^\d{4}-\d\d-\d\d$/.test(b.expires||'')?b.expires:'';
    if(b.reset){np=genPw();s.salt=tok();s.hash=hash(np,s.salt);dropSessions(u)}
    save();return send(res,200,{password:np})}
   if(m==='DELETE'){delete db.students[u];dropSessions(u);save();return send(res,200,{ok:1})}
  }
  send(res,404,'Not found','text/plain');
 }catch(e){console.error(e);send(res,500,{error:'Server error'})}
});
init().then(()=>server.listen(PORT,()=>console.log('Vedic Math Quest running on port '+PORT+(UP?' (Upstash storage)':' (file storage)')))).catch(e=>{console.error('Could not load data:',e.message);process.exit(1)});
