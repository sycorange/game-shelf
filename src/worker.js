// Quintet (dice game) has its own module; its rooms are the QuintetRoom Durable Object.
import {handleQuintet,QuintetRoom} from './quintet.js';
export {QuintetRoom};
// Game Shelf server: serves the static site and a small JSON API for Lantern Lake friends features.
// Needs a D1 database bound with the variable name DB.
const H={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:H});
const weekKey=()=>String(Math.floor((Date.now()/864e5+3)/7));
const NAME_RE=/^[A-Za-z0-9 _.'-]{2,16}$/;
const LAKE_RE=/^[A-Za-z0-9 _.'!&-]{2,24}$/;
const WORDS=['PERCH','BASS','PIKE','TROUT','CARP','SMELT','EEL','GAR','SHAD','CHUB','DACE','BREAM','ROACH','TENCH','WALLEYE','MUSKIE','BOBBER','LURE','REEL','DOCK','COVE','REED','LILY','LOON','OTTER','HERON','CANOE','PADDLE','LANTERN','MOON'];
const MAX_SAVE=1000000,XFER_MS=30*60*1000,XABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const GROUP_MAX=10,GROUPS_PER_DAY=10,MAX_MEMBERS=50,MAX_LAKES=10,TEXT_DAYS=7,PHOTOS_PER_DAY=5,TEXTS_PER_DAY=400;
let ready=false;
async function init(db){
  if(ready)return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,key TEXT NOT NULL,name TEXT NOT NULL,lname TEXT UNIQUE,stats TEXT,cabin TEXT,wk TEXT,wkn INTEGER DEFAULT 0,seen INTEGER,created INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS catches(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,name TEXT,fish TEXT,w REAL,v TEXT,water TEXT,ts INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS catches_ts ON catches(ts)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS records(fish TEXT PRIMARY KEY,pid TEXT,name TEXT,w REAL,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pbest(pid TEXT,fish TEXT,w REAL,ts INTEGER,PRIMARY KEY(pid,fish))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS weekly(week TEXT,pid TEXT,name TEXT,w REAL,ts INTEGER,PRIMARY KEY(week,pid))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY AUTOINCREMENT,to_pid TEXT,from_pid TEXT,from_name TEXT,kind TEXT,item TEXT,n INTEGER,msg TEXT,ts INTEGER,claimed INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS mail_to ON mail(to_pid,claimed)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lakes(code TEXT PRIMARY KEY,name TEXT,owner TEXT,created INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS members(code TEXT,pid TEXT,joined INTEGER,PRIMARY KEY(code,pid))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS members_pid ON members(pid)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS texts(id INTEGER PRIMARY KEY AUTOINCREMENT,a TEXT,b TEXT,body TEXT,photo TEXT,ts INTEGER,seen INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS texts_b ON texts(b,seen)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS texts_ab ON texts(a,b,id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS texts_ts ON texts(ts)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pinday(day TEXT,pid TEXT,score INTEGER,ts INTEGER,PRIMARY KEY(day,pid))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pinday_top ON pinday(day,score)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pinwin(day TEXT PRIMARY KEY,pid TEXT,name TEXT,score INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS xfer(code TEXT PRIMARY KEY,data TEXT,exp INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS evbest(ev TEXT,pid TEXT,name TEXT,w REAL,ts INTEGER,PRIMARY KEY(ev,pid))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS evwin(ev TEXT PRIMARY KEY,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS mon(week TEXT PRIMARY KEY,maxhp REAL,dead INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS monhit(week TEXT,pid TEXT,dmg REAL,PRIMARY KEY(week,pid))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS guest(id INTEGER PRIMARY KEY AUTOINCREMENT,to_pid TEXT,from_pid TEXT,from_name TEXT,st INTEGER,note TEXT,day TEXT,ts INTEGER,UNIQUE(to_pid,from_pid,day))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS guest_to ON guest(to_pid,id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS likes(week TEXT,to_pid TEXT,from_pid TEXT,PRIMARY KEY(week,to_pid,from_pid))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yardwin(week TEXT PRIMARY KEY,pid TEXT,n INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chal(id INTEGER PRIMARY KEY AUTOINCREMENT,a TEXT,an TEXT,b TEXT,bn TEXT,fish TEXT,stake INTEGER,ts INTEGER,acc INTEGER,ends INTEGER,aw REAL DEFAULT 0,bw REAL DEFAULT 0,st TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chal_a ON chal(a,st)`),db.prepare(`CREATE INDEX IF NOT EXISTS chal_b ON chal(b,st)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS bugs(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,name TEXT,msg TEXT,errs TEXT,ua TEXT,ver TEXT,scr TEXT,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cloud(pid TEXT PRIMARY KEY,data TEXT,ts INTEGER,dev TEXT,kind TEXT,day INTEGER,coins REAL,up INTEGER)`),
  ]);
  try{await db.prepare('ALTER TABLE players ADD COLUMN pub INTEGER DEFAULT 1').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE players ADD COLUMN pin TEXT').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE players ADD COLUMN host TEXT').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE players ADD COLUMN sup INTEGER DEFAULT 0').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE players ADD COLUMN hts INTEGER').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE cloud ADD COLUMN fish INTEGER').run()}catch(e){/* already there */}
  try{await db.prepare('ALTER TABLE cloud ADD COLUMN sp INTEGER').run()}catch(e){/* already there */}
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS cloudhist(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,data TEXT,ts INTEGER,dev TEXT,kind TEXT,day INTEGER,coins REAL,fish INTEGER,sp INTEGER,saved INTEGER)'),
    db.prepare('CREATE INDEX IF NOT EXISTS cloudhist_p ON cloudhist(pid,id)')]);
  await db.prepare('CREATE TABLE IF NOT EXISTS cfg(k TEXT PRIMARY KEY,v TEXT)').run();
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS museum(slot TEXT PRIMARY KEY,fish TEXT,v TEXT,pid TEXT,name TEXT,w REAL,ts INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS mnote(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,body TEXT,ts INTEGER,seen INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS mnote_p ON mnote(pid,seen)'),db.prepare('CREATE INDEX IF NOT EXISTS museum_p ON museum(pid)')]);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS gchat(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,owner TEXT,created INTEGER,last INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS gmem(gid INTEGER,pid TEXT,seen INTEGER DEFAULT 0,joined INTEGER,PRIMARY KEY(gid,pid))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS gmem_pid ON gmem(pid)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS gmsg(id INTEGER PRIMARY KEY AUTOINCREMENT,gid INTEGER,a TEXT,body TEXT,photo TEXT,ts INTEGER,sys INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS gmsg_g ON gmsg(gid,id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS gmsg_a ON gmsg(a,ts)`)]);
  try{await db.prepare('CREATE TABLE IF NOT EXISTS pinfail(k TEXT PRIMARY KEY,n INTEGER,ts INTEGER)').run()}catch(e){}
  // Secret Santa (v185): one row per gift. to_pid is empty until the gift is paired with another angler's gift of the same size.
  try{await db.prepare('CREATE TABLE IF NOT EXISTS wnss(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,name TEXT,pub INTEGER DEFAULT 1,tier INTEGER,note INTEGER DEFAULT 0,ts INTEGER,to_pid TEXT,got INTEGER DEFAULT 0,day TEXT)').run();await db.prepare('CREATE INDEX IF NOT EXISTS wnss_to ON wnss(to_pid,got)').run();await db.prepare('CREATE INDEX IF NOT EXISTS wnss_pid ON wnss(pid,ts)').run()}catch(e){}
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS kvc(k TEXT PRIMARY KEY,v TEXT,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS houses(pid TEXT PRIMARY KEY,name TEXT,ts INTEGER,n INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS invites(id INTEGER PRIMARY KEY AUTOINCREMENT,to_pid TEXT,from_pid TEXT,from_name TEXT,ts INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS invites_to ON invites(to_pid)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blocks(a TEXT,b TEXT,ts INTEGER,PRIMARY KEY(a,b))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT,from_pid TEXT,from_name TEXT,to_pid TEXT,to_name TEXT,reason TEXT,where_ TEXT,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pushsub(endpoint TEXT PRIMARY KEY,pid TEXT,sub TEXT,prefs TEXT,ts INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pushsub_pid ON pushsub(pid)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS pushq(pid TEXT,k TEXT,due INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS pushq_due ON pushq(due)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS arc(k TEXT,g TEXT,pid TEXT,name TEXT,s REAL,ts INTEGER,PRIMARY KEY(k,g,pid))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS arc_s ON arc(k,g,s)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hostping(dev TEXT PRIMARY KEY,host TEXT,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sess(pid TEXT PRIMARY KEY,sid TEXT,kind TEXT,ts INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS grec(fish TEXT PRIMARY KEY,pid TEXT,w REAL,ts INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS evbest_w ON evbest(ev,w)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS weekly_w ON weekly(week,w)`)]);
  // One-time fill of the global record table from everyone's personal bests (a single full read, ever).
  if(!(await db.prepare("SELECT 1 FROM kvc WHERE k='grec:v1'").first())){
    await db.prepare(`INSERT OR REPLACE INTO grec(fish,pid,w,ts) SELECT fish,pid,w,ts FROM (SELECT b.fish,b.pid,b.w,b.ts,ROW_NUMBER() OVER (PARTITION BY b.fish ORDER BY b.w DESC,b.ts ASC) AS rn FROM pbest b JOIN players p ON p.id=b.pid WHERE COALESCE(p.pub,1)=1) WHERE rn=1`).run();
    await db.prepare("INSERT OR REPLACE INTO kvc(k,v,ts) VALUES('grec:v1','1',?)").bind(Date.now()).run()}
  ready=true;
}
const rid=n=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return [...a].map(b=>b.toString(16).padStart(2,'0')).join('')};
const rnd=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n};
const xcode=()=>Array.from({length:6},()=>XABC[rnd(XABC.length)]).join('');
// ==LOGIN PIN== a 6-digit PIN lets a player sign in on a new device with their angler name.
// Stored as a salted PBKDF2 hash. Wrong guesses are limited per name and network (5 per 15 minutes)
// and per name per day (30), so a stranger can't lock someone out and can't guess a PIN in any useful time.
const PIN_RE=/^[0-9]{6}$/,PIN_TRIES=5,PIN_WIN=15*60000,PIN_DAY=30;
const hex=a=>[...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function pinHash(pin,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:4000},k,256))}
async function pinMake(pin){const salt=rid(8);return salt+':'+await pinHash(pin,salt)}
async function pinCheck(pin,stored){if(!stored||!stored.includes(':'))return false;const [salt,h]=stored.split(':');const g=await pinHash(pin,salt);let d=0;for(let i=0;i<Math.max(g.length,h.length);i++)d|=(g.charCodeAt(i)||0)^(h.charCodeAt(i)||0);return d===0}
async function pinRoute(req,db,b,now){
  const name=clean(b.name,16).toLowerCase(),pin=String(b.pin||'');if(!name||!PIN_RE.test(pin))return json({error:'bad-login'},400);
  const ip=(req.headers.get('CF-Connecting-IP')||'x').slice(0,64),kN=`n:${name}|${ip}`,kD=`d:${name}|${Math.floor(now/864e5)}`;
  const [fn,fd]=await Promise.all([db.prepare('SELECT n,ts FROM pinfail WHERE k=?').bind(kN).first(),db.prepare('SELECT n FROM pinfail WHERE k=?').bind(kD).first()]);
  const nN=fn&&now-fn.ts<PIN_WIN?fn.n:0;
  if(nN>=PIN_TRIES)return json({error:'locked:'+Math.ceil((fn.ts+PIN_WIN-now)/60000)},429);
  if(fd&&fd.n>=PIN_DAY)return json({error:'locked-day'},429);
  const p=await db.prepare('SELECT id,key,name,pin FROM players WHERE lname=?').bind(name).first();
  if(p&&!p.pin)return json({error:'no-pin'},404);
  if(p&&await pinCheck(pin,p.pin)){await db.prepare('DELETE FROM pinfail WHERE k=?').bind(kN).run();return json({id:p.id,key:p.key,name:p.name})}
  await db.batch([db.prepare('INSERT INTO pinfail(k,n,ts) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN ?-pinfail.ts<? THEN pinfail.n+1 ELSE 1 END,ts=CASE WHEN ?-pinfail.ts<? THEN pinfail.ts ELSE excluded.ts END').bind(kN,now,now,PIN_WIN,now,PIN_WIN),
    db.prepare('INSERT INTO pinfail(k,n,ts) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=pinfail.n+1').bind(kD,now)]);
  if(Math.random()<.05)await db.prepare('DELETE FROM pinfail WHERE ts<?').bind(now-2*864e5).run();
  return json({error:'bad-pin:'+Math.max(0,PIN_TRIES-nN-1)},401)}
const clean=(s,max)=>String(s||'').replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,max);
const prOf=me=>{try{return Math.max(0,Math.min(10,(JSON.parse(me.stats||'{}').pr|0)))}catch(e){return 0}};
async function auth(db,b){
  if(!b||typeof b.id!=='string'||typeof b.key!=='string')throw new Error('auth');
  const p=await db.prepare('SELECT * FROM players WHERE id=?').bind(b.id).first();
  if(!p||p.key!==b.key)throw new Error('auth');
  return p;
}
async function body(req){try{const t=await req.text();if(t.length>MAX_SAVE+5000)throw 0;return JSON.parse(t)}catch(e){throw new Error('bad-request')}}
// A "scope" is either the public Everyone lake ('all') or a private lake code the player belongs to.
async function scopeOf(db,me,lake){
  const code=String(lake||'all').toUpperCase();
  if(code==='ALL')return {code:'all',sql:'(SELECT id FROM players WHERE COALESCE(pub,1)=1 OR id=?)',args:[me.id]};
  const m=await db.prepare('SELECT 1 FROM members WHERE code=? AND pid=?').bind(code,me.id).first();
  if(!m)throw new Error('not-member');
  return {code,sql:'(SELECT pid FROM members WHERE code=?)',args:[code]};
}
// Shared results cache. Leaderboards are the same for everyone in a lake, so they're built at most once per
// few minutes and then served to every player from one cached row instead of re-reading whole tables per sync.
async function cached(db,key,ttl,fn){const now=Date.now();
  try{const r=await db.prepare('SELECT v,ts FROM kvc WHERE k=?').bind(key).first();if(r&&now-r.ts<ttl)return JSON.parse(r.v)}catch(e){}
  const v=await fn();try{await db.prepare('INSERT INTO kvc(k,v,ts) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,ts=excluded.ts').bind(key,JSON.stringify(v),now).run()}catch(e){}return v}
const MIN=60000;
async function recordsFor(db,sc){
  if(sc.code==='all')return cached(db,'rec:all',10*MIN,async()=>(await db.prepare('SELECT g.fish,g.pid,p.name,g.w FROM grec g JOIN players p ON p.id=g.pid WHERE COALESCE(p.pub,1)=1').all()).results);
  return cached(db,'rec:'+sc.code,4*MIN,async()=>(await db.prepare(`SELECT fish,pid,name,w FROM (SELECT b.fish,b.pid,p.name,b.w,ROW_NUMBER() OVER (PARTITION BY b.fish ORDER BY b.w DESC,b.ts ASC) AS rn FROM pbest b JOIN players p ON p.id=b.pid WHERE b.pid IN ${sc.sql}) WHERE rn=1`).bind(...sc.args).all()).results)}
const scKey=sc=>sc.code==='all'?'all':sc.code;
const pubScope={code:'all',sql:'(SELECT id FROM players WHERE COALESCE(pub,1)=1)',args:[]};
async function weeklyTop(db,wk,sc){const r=await db.prepare(`SELECT pid,name,w FROM weekly WHERE week=? AND w>0 AND pid IN ${sc.sql} ORDER BY w DESC LIMIT 10`).bind(wk,...sc.args).all();return r.results}
async function myLakes(db,me){
  const r=await db.prepare('SELECT l.code,l.name,l.owner,(SELECT COUNT(*) FROM members m2 WHERE m2.code=l.code) AS n FROM members m JOIN lakes l ON l.code=m.code WHERE m.pid=? ORDER BY m.joined').bind(me.id).all();
  return r.results.map(x=>({code:x.code,name:x.name,n:x.n,own:x.owner===me.id}));
}
async function sharesLake(db,a,b){const r=await db.prepare('SELECT 1 FROM members m1 JOIN members m2 ON m1.code=m2.code WHERE m1.pid=? AND m2.pid=? LIMIT 1').bind(a,b).first();return !!r}

// Who can text whom: anyone on the public Everyone lake, plus people who share a private lake with you.
async function canSee(db,me,pid){
  const t=await db.prepare('SELECT id,name,COALESCE(pub,1) AS pub FROM players WHERE id=?').bind(String(pid||'')).first();
  if(!t||t.id===me.id)return null;
  if(t.pub||(await sharesLake(db,me.id,t.id)))return t;
  return null;
}
function cleanPhoto(p){
  if(!p||typeof p!=='object')return null;
  const w=+p.w;if(typeof p.f!=='string'||!(w>0&&w<5000))return null;
  return JSON.stringify({f:clean(p.f,24),w:+w.toFixed(2),v:clean(p.v,10),wx:clean(p.wx,10),ph:clean(p.ph,6),water:clean(p.water,10),coat:clean(p.coat,10),lk:clean(p.lk,32)});
}
const dayStart=(now,tz)=>{const o=Math.max(-840,Math.min(840,(+tz)|0))*6e4;return Math.floor((now-o)/864e5)*864e5+o};
// Daily pinball challenge. Days run midnight to midnight, US Eastern time.
const PIN_MAX=3000000;
function nyParts(ms){const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));const o={};for(const p of f)o[p.type]=p.value;return o}
const pinDay=ms=>{const o=nyParts(ms);return `${o.year}-${o.month}-${o.day}`};
const pinLeft=ms=>{const o=nyParts(ms);return (86400-((+o.hour)*3600+(+o.minute)*60+(+o.second)))*1000};
async function pinAward(db,now){const y=pinDay(now-(864e5-pinLeft(now))-60000);
  if(await db.prepare('SELECT 1 FROM pinwin WHERE day=?').bind(y).first())return;
  const top=await db.prepare('SELECT d.pid,p.name,d.score FROM pinday d JOIN players p ON p.id=d.pid WHERE d.day=? ORDER BY d.score DESC,d.ts ASC LIMIT 1').bind(y).first();
  if(!top)return;
  const ins=await db.prepare('INSERT OR IGNORE INTO pinwin(day,pid,name,score) VALUES(?,?,?,?)').bind(y,top.pid,top.name,top.score).run();
  if(ins.meta&&ins.meta.changes===1)await db.prepare('INSERT INTO mail(to_pid,from_pid,from_name,kind,item,n,msg,ts) VALUES(?,?,?,?,?,?,?,?)').bind(top.pid,'pinball','Big Catch Pinball','prize','pinball',1,`Top score yesterday: ${Number(top.score).toLocaleString('en-US')}`,now).run()}
async function pinBoard(db,me,now){await pinAward(db,now);const day=pinDay(now);
  const [top,mine,champ]=await Promise.all([
    db.prepare('SELECT d.pid,p.name,COALESCE(p.pub,1) AS pub,d.score FROM pinday d JOIN players p ON p.id=d.pid WHERE d.day=? ORDER BY d.score DESC,d.ts ASC LIMIT 10').bind(day).all(),
    db.prepare('SELECT score,ts FROM pinday WHERE day=? AND pid=?').bind(day,me.id).first(),
    db.prepare('SELECT pid,name,score,day FROM pinwin ORDER BY day DESC LIMIT 1').first()]);
  let rank=0;if(mine){const r=await db.prepare('SELECT COUNT(*) AS c FROM pinday WHERE day=? AND (score>? OR (score=? AND ts<?))').bind(day,mine.score,mine.score,mine.ts).first();rank=(r.c|0)+1}
  const players=await db.prepare('SELECT COUNT(*) AS c FROM pinday WHERE day=?').bind(day).first();
  return {day,left:pinLeft(now),players:players.c|0,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',score:x.score,me:x.pid===me.id})),me:mine?{score:mine.score,rank}:null,champ:champ?{name:champ.name,score:champ.score,day:champ.day,me:champ.pid===me.id}:null}}
// ==EXTRAS== Halloween contest, weekly lake monster, guestbooks and yard likes, 1v1 challenges, bug reports and owner tools.
const HW_EV='hw26',HW_END=Date.UTC(2026,10,1,6,30,0); // moved up: 1:30 AM Eastern, November 1 2026 (same moment as the game)
const HW_PRIZE=[100000,50000,25000];
const MON_NAMES=['Old Gnasher','Big Bertha','The Reed Lake Ripper','Moss-Back Mike','Queen Muskellunge','The Midnight Snapper','Lord Whiskers','Sir Chomps-a-Lot'];
const monName=wk=>MON_NAMES[(+wk)%MON_NAMES.length];
const MON_REWARD=20000,YARD_REWARD=25000,CHAL_MS=24*36e5,CHAL_STAKES=[100,500,1000,5000,10000];
const dayKey=now=>new Date(now).toISOString().slice(0,10);
// Owner tools belong to the angler named OWNER_NAME (not case sensitive).
const OWNER_NAME='sycorange';
// Beta Tester frame: every angler whose account was made before lanternlake.app went live (24 Oct 2026, 07:50 UTC).
const BETA_CUT=1792828200000;
async function ownerId(db){const r=await db.prepare('SELECT id FROM players WHERE lname=?').bind(OWNER_NAME).first();return r?r.id:null}
const sysMail=(db,to,kind,item,msg,now)=>db.prepare('INSERT INTO mail(to_pid,from_pid,from_name,kind,item,n,msg,ts) VALUES(?,?,?,?,?,?,?,?)').bind(to,'lake','Lantern Lake',kind,item,1,msg,now);
async function evPart(db,me,b,now){
  if(b.ev&&b.ev.id===HW_EV&&now<HW_END){const w=+b.ev.w;if(w>0&&w<500)await db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=excluded.w,name=excluded.name,ts=excluded.ts WHERE excluded.w>evbest.w').bind(HW_EV,me.id,me.name,w,now).run()}
  if(now>=HW_END){const ins=await db.prepare('INSERT OR IGNORE INTO evwin(ev,ts) VALUES(?,?)').bind(HW_EV,now).run();
    if(ins.meta&&ins.meta.changes===1){const top=await db.prepare('SELECT pid,w FROM evbest WHERE ev=? ORDER BY w DESC,ts ASC LIMIT 3').bind(HW_EV).all();
      const st=top.results.map((x,i)=>sysMail(db,x.pid,'evprize',`${i+1}|${HW_PRIZE[i]}`,`Ghost Gar contest: you placed #${i+1} with ${(+x.w).toFixed(2)} lb`,now));if(st.length)await db.batch(st)}}
  if(now>HW_END+14*864e5)return null;
  const [top,mine]=await Promise.all([cached(db,'ev:'+HW_EV,2*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 10').bind(HW_EV).all()).results})),
    db.prepare('SELECT w,ts FROM evbest WHERE ev=? AND pid=?').bind(HW_EV,me.id).first()]);
  let rank=0;if(mine){const r=await db.prepare('SELECT COUNT(*) AS c FROM evbest WHERE ev=? AND (w>? OR (w=? AND ts<?))').bind(HW_EV,mine.w,mine.w,mine.ts).first();rank=(r.c|0)+1}
  return {id:HW_EV,ended:now>=HW_END,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:x.w,me:x.pid===me.id})),me:mine?{w:mine.w,rank}:null}}
// Harvest Basket: one lake-wide basket for the Harvest Festival (Nov 2 to Nov 30, Eastern). Points add up per angler in evbest.
// The goal is set once, from how many anglers played in the week before it started.
const HVB_EV='hv26b',HVB_END=Date.UTC(2026,11,1,5,0,0); // midnight Eastern, December 1 2026
async function hvbPart(db,me,b,now){
  if(now>HVB_END+14*864e5)return null;
  let g=await db.prepare("SELECT v FROM cfg WHERE k='hvb:goal'").first();
  if(!g){const n=await db.prepare('SELECT COUNT(*) AS c FROM players WHERE seen>?').bind(now-7*864e5).first();const goal=Math.max(10000,Math.round((n.c|0)*500/1000)*1000);
    await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('hvb:goal',?)").bind(String(goal)).run();g=await db.prepare("SELECT v FROM cfg WHERE k='hvb:goal'").first()}
  const add=now<HVB_END?Math.min(20000,Math.max(0,Math.floor(+b.hvb||0))):0;
  if(add>0)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=evbest.w+excluded.w,name=excluded.name,ts=excluded.ts').bind(HVB_EV,me.id,me.name,add,now),db.prepare("DELETE FROM kvc WHERE k='hvb:tot'")]);
  const [tot,top,mine]=await Promise.all([cached(db,'hvb:tot',MIN,async()=>await db.prepare('SELECT COALESCE(SUM(w),0) AS s,COUNT(*) AS n FROM evbest WHERE ev=?').bind(HVB_EV).first()),
    cached(db,'hvb:top',2*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 5').bind(HVB_EV).all()).results})),
    db.prepare('SELECT w FROM evbest WHERE ev=? AND pid=?').bind(HVB_EV,me.id).first()]);
  // The Thanksgiving Feast (v165): past the first goal the basket keeps filling toward a second, much bigger goal, set once
  // from how much the lake had given when it was first needed (15x that, at least 10x the first goal).
  let g2=await db.prepare("SELECT v FROM cfg WHERE k='hvb:goal2'").first();
  if(!g2&&(+tot.s||0)>=+g.v){const v=Math.max(+g.v*10,Math.ceil((+tot.s||0)*15/10000)*10000);await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('hvb:goal2',?)").bind(String(v)).run();g2=await db.prepare("SELECT v FROM cfg WHERE k='hvb:goal2'").first()}
  return {goal:+g.v,goal2:g2?+g2.v:0,total:Math.round(+tot.s||0),n:tot.n|0,mine:Math.round(mine?mine.w:0),ended:now>=HVB_END,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:Math.round(x.w),me:x.pid===me.id}))}}
// Santa's Sack: one lake-wide sack for the Winterlight Festival. It works like the Harvest Basket: points add up per angler in evbest,
// and the goal is set once, from how many anglers played in the week before the first gift (2,500 points each, 25,000 at least).
// ==WINTER DATES== The festival starts at midnight on December 1 by each player's own clock, so the sack opens when December 1 begins
// anywhere in the world (10:00 UTC on November 30) and closes at the same moment as WN_TO in the game: 1:30 AM Eastern, January 4 2027.
const WNB_EV='wn26s',WNB_FROM=Date.UTC(2026,10,30,10,0,0),WNB_END=Date.UTC(2027,0,4,6,30,0);
const wnbStarted=now=>(WNB_FROM>0&&now>=WNB_FROM)||globalThis.LL_TEST_WINTER===1; // the test harness can open the sack before its start; nothing on the live site can
async function wnbPart(db,me,b,now){
  if(!wnbStarted(now)||now>WNB_END+14*864e5)return null;
  let g=await db.prepare("SELECT v FROM cfg WHERE k='wnb:goal'").first();
  if(!g){const n=await db.prepare('SELECT COUNT(*) AS c FROM players WHERE seen>?').bind(now-7*864e5).first();const goal=Math.max(25000,Math.round((n.c|0)*2500/1000)*1000);
    await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('wnb:goal',?)").bind(String(goal)).run();g=await db.prepare("SELECT v FROM cfg WHERE k='wnb:goal'").first()}
  const add=now<WNB_END?Math.min(20000,Math.max(0,Math.floor(+b.wnb||0))):0;
  if(add>0)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=evbest.w+excluded.w,name=excluded.name,ts=excluded.ts').bind(WNB_EV,me.id,me.name,add,now),db.prepare("DELETE FROM kvc WHERE k='wnb:tot'")]);
  const [tot,top,mine]=await Promise.all([cached(db,'wnb:tot',MIN,async()=>await db.prepare('SELECT COALESCE(SUM(w),0) AS s,COUNT(*) AS n FROM evbest WHERE ev=?').bind(WNB_EV).first()),
    cached(db,'wnb:top',2*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 5').bind(WNB_EV).all()).results})),
    db.prepare('SELECT w FROM evbest WHERE ev=? AND pid=?').bind(WNB_EV,me.id).first()]);
  // Santa's Workshop (v184): once the sack is full a second goal opens on top of it. It is set once, the first time it is needed:
  // "base" is what the lake had given at that moment, and the size is 8x the sack (20,000 points per active angler), or more if the
  // lake has been giving faster than that (its pace so far, carried to the end of the festival, plus a quarter).
  let ws=await db.prepare("SELECT v FROM cfg WHERE k='wnb:ws'").first();
  if(!ws&&(+tot.s||0)>=+g.v&&now<WNB_END){const T=Math.round(+tot.s||0),D=Math.max(1,(now-WNB_FROM)/864e5),R=Math.max(3,(WNB_END-now)/864e5),size=Math.max(+g.v*8,Math.ceil(T/D*R*1.25/10000)*10000);
    await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('wnb:ws',?)").bind(T+'|'+size).run();ws=await db.prepare("SELECT v FROM cfg WHERE k='wnb:ws'").first()}
  const wsv=ws?String(ws.v).split('|').map(Number):null;
  return {goal:+g.v,ws:wsv&&wsv[1]>0?{base:wsv[0]||0,goal:wsv[1]}:null,total:Math.round(+tot.s||0),n:tot.n|0,mine:Math.round(mine?mine.w:0),ended:now>=WNB_END,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:Math.round(x.w),me:x.pid===me.id}))}}
// Secret Santa (v185). A gift waits (to_pid NULL) until another angler gives one of the same size; then each goes to the other.
// A gift that has waited 18 hours, or is still waiting when the festival ends, is answered by Santa himself so nobody is left out.
const SS_WAIT=18*3600e3;
async function ssList(db,me,now){
  const mine=(await db.prepare('SELECT id,tier,ts FROM wnss WHERE pid=? AND to_pid IS NULL ORDER BY id LIMIT 3').bind(me.id).all()).results||[];
  for(const g of mine){if(now-g.ts>SS_WAIT||now>=WNB_END){const u=await db.prepare("UPDATE wnss SET to_pid='santa' WHERE id=? AND to_pid IS NULL").bind(g.id).run();
    if(u.meta&&u.meta.changes===1)await db.prepare("INSERT INTO wnss(pid,name,pub,tier,note,ts,to_pid) VALUES('santa','Santa Claus',1,?,7,?,?)").bind(g.tier,now,me.id).run()}}
  const got=(await db.prepare('SELECT id,pid,name,pub,tier,note FROM wnss WHERE to_pid=? AND got=0 ORDER BY id LIMIT 20').bind(me.id).all()).results||[];
  const wait=await db.prepare('SELECT COUNT(*) AS c FROM wnss WHERE pid=? AND to_pid IS NULL').bind(me.id).first();
  return {gifts:got.map(g=>({id:g.id,from:g.pub?g.name:'A hidden angler',tier:g.tier,note:g.note|0,santa:g.pid==='santa'})),waiting:wait?wait.c|0:0}}
async function ssGive(db,me,b,now){
  if(!wnbStarted(now)||now>=WNB_END)return {error:'closed'};const tier=b.tier|0;if(![1,2,3].includes(tier))return {error:'bad-tier'};
  // one gift per calendar day, by the player's own date. That date must be within a day of the server's, so it can't be made up.
  const day=String(b.day||''),ok=[-1,0,1].map(k=>new Date(now+k*864e5).toISOString().slice(0,10));if(!ok.includes(day))return {error:'bad-day'};
  const had=await db.prepare('SELECT COUNT(*) AS c FROM wnss WHERE pid=? AND day=?').bind(me.id,day).first();if((had.c|0)>=1)return {error:'daily'};
  await db.prepare('INSERT INTO wnss(pid,name,pub,tier,note,ts,day) VALUES(?,?,?,?,?,?,?)').bind(me.id,me.name,(me.pub??1)?1:0,tier,Math.max(0,Math.min(7,b.note|0)),now,day).run();
  const my=await db.prepare('SELECT id FROM wnss WHERE pid=? AND to_pid IS NULL ORDER BY id DESC LIMIT 1').bind(me.id).first();
  const cands=(await db.prepare('SELECT id,pid FROM wnss WHERE to_pid IS NULL AND tier=? AND pid!=? ORDER BY id LIMIT 5').bind(tier,me.id).all()).results||[];let paired=false;
  for(const c of cands){if(!my||await blockedEither(db,me.id,c.pid))continue;
    const u=await db.prepare('UPDATE wnss SET to_pid=? WHERE id=? AND to_pid IS NULL').bind(me.id,c.id).run(); // only one giver can claim a waiting gift
    if(u.meta&&u.meta.changes===1){await db.prepare('UPDATE wnss SET to_pid=? WHERE id=?').bind(c.pid,my.id).run();paired=true;break}}
  return {ok:true,paired,...(await ssList(db,me,now))}}
async function ssOpen(db,me,b){
  const row=await db.prepare('SELECT id,pid,name,pub,tier,note FROM wnss WHERE id=? AND to_pid=? AND got=0').bind(b.gift|0,me.id).first();if(!row)return {error:'gone'};
  const u=await db.prepare('UPDATE wnss SET got=1 WHERE id=? AND got=0').bind(row.id).run();if(!u.meta||u.meta.changes!==1)return {error:'gone'};
  return {ok:true,gift:{id:row.id,from:row.pub?row.name:'A hidden angler',tier:row.tier,note:row.note|0,santa:row.pid==='santa'}}}
// Prize Turkey Show (v165): each angler's best show score (weight + plumage) until midnight Eastern after Thanksgiving.
const HVT_EV='hv26t',HVT_END=Date.UTC(2026,10,27,5,0,0);
async function hvtPart(db,me,b,now){
  if(now>HVT_END+14*864e5)return null;
  const v=Math.min(170,Math.max(0,+b.hvt||0));
  if(v>0&&now<HVT_END)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=MAX(evbest.w,excluded.w),name=excluded.name,ts=CASE WHEN excluded.w>evbest.w THEN excluded.ts ELSE evbest.ts END').bind(HVT_EV,me.id,me.name,v,now),db.prepare("DELETE FROM kvc WHERE k='hvt:top'")]);
  const [top,mine]=await Promise.all([cached(db,'hvt:top',2*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 5').bind(HVT_EV).all()).results})),
    db.prepare('SELECT w,ts FROM evbest WHERE ev=? AND pid=?').bind(HVT_EV,me.id).first()]);
  let rank=0;if(mine){const r=await db.prepare('SELECT COUNT(*) AS c FROM evbest WHERE ev=? AND (w>? OR (w=? AND ts<?))').bind(HVT_EV,mine.w,mine.w,mine.ts).first();rank=(r.c|0)+1}
  return {ended:now>=HVT_END,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:Math.round(x.w*10)/10,me:x.pid===me.id})),me:mine?{w:mine.w,rank}:null}}
// Species Mastery board (v167): each angler's total mastery stars.
async function mstPart(db,me,b,now){
  const v=Math.max(0,Math.min(2000,Math.floor(+b.ms||0)));
  if(v>0)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=excluded.w,name=excluded.name,ts=excluded.ts').bind('mst',me.id,me.name,v,now),db.prepare("DELETE FROM kvc WHERE k='mst:top'")]);
  const [top,mine]=await Promise.all([cached(db,'mst:top',5*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 5').bind('mst').all()).results})),
    db.prepare('SELECT w,ts FROM evbest WHERE ev=? AND pid=?').bind('mst',me.id).first()]);
  let rank=0;if(mine){const r=await db.prepare('SELECT COUNT(*) AS c FROM evbest WHERE ev=? AND (w>? OR (w=? AND ts<?))').bind('mst',mine.w,mine.w,mine.ts).first();rank=(r.c|0)+1}
  return {top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:x.w|0,me:x.pid===me.id})),me:mine?{w:mine.w|0,rank}:null}}
async function monPart(db,me,b,now,wk){
  let m=await db.prepare('SELECT maxhp,dead FROM mon WHERE week=?').bind(wk).first();
  if(!m){const n=await db.prepare('SELECT COUNT(*) AS c FROM players WHERE seen>?').bind(now-7*864e5).first();const maxhp=Math.max(3000,2500*(n.c|0));
    await db.prepare('INSERT OR IGNORE INTO mon(week,maxhp,dead) VALUES(?,?,0)').bind(wk,maxhp).run();m=await db.prepare('SELECT maxhp,dead FROM mon WHERE week=?').bind(wk).first()}
  const dmg=Math.min(5000,Math.max(0,+b.mdmg||0));
  if(dmg>0&&!m.dead)await db.prepare('INSERT INTO monhit(week,pid,dmg) VALUES(?,?,?) ON CONFLICT(week,pid) DO UPDATE SET dmg=monhit.dmg+excluded.dmg').bind(wk,me.id,dmg).run();
  const [tot,mine]=await Promise.all([cached(db,'mon:'+wk,MIN,async()=>await db.prepare('SELECT COALESCE(SUM(dmg),0) AS s,COUNT(*) AS n FROM monhit WHERE week=?').bind(wk).first()),db.prepare('SELECT dmg FROM monhit WHERE week=? AND pid=?').bind(wk,me.id).first()]);
  let dead=m.dead;
  if(!dead&&tot.s>=m.maxhp){const up=await db.prepare('UPDATE mon SET dead=? WHERE week=? AND dead=0').bind(now,wk).run();
    if(up.meta&&up.meta.changes===1){dead=now;const who=await db.prepare('SELECT pid FROM monhit WHERE week=? AND dmg>0').bind(wk).all();const st=who.results.map(x=>sysMail(db,x.pid,'monster',`${MON_REWARD}|${monName(wk)}`,`${monName(wk)} is beaten! Your share of the bounty.`,now));if(st.length)await db.batch(st)}}
  return {name:monName(wk),max:m.maxhp,hp:Math.max(0,Math.round(m.maxhp-tot.s)),mine:Math.round(mine?mine.dmg:0),n:tot.n|0,dead:!!dead}}
async function yardPart(db,me,b,now,wk){const lw=String(+wk-1);
  if(!(await db.prepare('SELECT 1 FROM yardwin WHERE week=?').bind(lw).first())){const top=await db.prepare('SELECT to_pid,COUNT(*) AS n FROM likes WHERE week=? GROUP BY to_pid ORDER BY n DESC LIMIT 1').bind(lw).first();
    if(top){const ins=await db.prepare('INSERT OR IGNORE INTO yardwin(week,pid,n) VALUES(?,?,?)').bind(lw,top.to_pid,top.n).run();if(ins.meta&&ins.meta.changes===1)await sysMail(db,top.to_pid,'yard',`${YARD_REWARD}|${lw}`,`Your yard got the most likes last week (${top.n})!`,now).run()}}
  const [nw,likes]=await Promise.all([db.prepare('SELECT COUNT(*) AS c,MAX(id) AS last FROM guest WHERE to_pid=? AND id>?').bind(me.id,Math.max(0,+b.gbSeen||0)).first(),db.prepare('SELECT COUNT(*) AS c FROM likes WHERE week=? AND to_pid=?').bind(wk,me.id).first()]);
  let from='';if(nw.c){const r=await db.prepare('SELECT from_name FROM guest WHERE to_pid=? ORDER BY id DESC LIMIT 1').bind(me.id).first();from=r?r.from_name:''}
  return {n:nw.c|0,last:nw.last||0,from,likes:likes.c|0}}
async function chalPart(db,me,b,now){
  const rows=(await db.prepare("SELECT * FROM chal WHERE (a=? OR b=?) AND (st IN ('pend','live') OR ts>?) ORDER BY id DESC LIMIT 30").bind(me.id,me.id,now-4*864e5).all()).results;const st=[];
  const W=b.chw&&typeof b.chw==='object'?b.chw:{};
  for(const c of rows){
    if(c.st==='pend'&&c.ts<now-CHAL_MS){const up=await db.prepare("UPDATE chal SET st='exp' WHERE id=? AND st='pend'").bind(c.id).run();if(up.meta&&up.meta.changes===1)st.push(sysMail(db,c.a,'chal',`refund|${c.stake}|${c.bn}|${c.fish}`,`${c.bn} didn’t answer your challenge in time`,now));c.st='exp';continue}
    if(c.st==='live'){const w=+W[c.id];if(w>0&&w<5000&&now<=c.ends){const col=c.a===me.id?'aw':'bw';if(w>c[col]){st.push(db.prepare(`UPDATE chal SET ${col}=? WHERE id=? AND ${col}<?`).bind(w,c.id,w));c[col]=w}}
      if(c.ends<now){const up=await db.prepare("UPDATE chal SET st='done' WHERE id=? AND st='live'").bind(c.id).run();
        if(up.meta&&up.meta.changes===1){if(c.aw>c.bw)st.push(sysMail(db,c.a,'chal',`win|${c.stake*2}|${c.bn}|${c.fish}`,`You beat ${c.bn}: ${(+c.aw).toFixed(2)} lb vs ${(+c.bw).toFixed(2)} lb`,now));
          else if(c.bw>c.aw)st.push(sysMail(db,c.b,'chal',`win|${c.stake*2}|${c.an}|${c.fish}`,`You beat ${c.an}: ${(+c.bw).toFixed(2)} lb vs ${(+c.aw).toFixed(2)} lb`,now));
          else{st.push(sysMail(db,c.a,'chal',`tie|${c.stake}|${c.bn}|${c.fish}`,'Your challenge ended in a tie',now));st.push(sysMail(db,c.b,'chal',`tie|${c.stake}|${c.an}|${c.fish}`,'Your challenge ended in a tie',now))}}c.st='done'}}}
  if(st.length)await db.batch(st);
  return rows.map(c=>{const amA=c.a===me.id;return {id:c.id,mine:amA?'a':'b',other:amA?c.bn:c.an,fish:c.fish,stake:c.stake,st:c.st,ts:c.ts,ends:c.ends||0,me:amA?c.aw:c.bw,them:amA?c.bw:c.aw}})}
async function syncExtras(db,me,b,now,wk){const out={};
  try{out.ev=await evPart(db,me,b,now)}catch(e){}
  try{out.mon=await monPart(db,me,b,now,wk)}catch(e){}
  try{if(b.hvq)out.hvb=await hvbPart(db,me,b,now)}catch(e){}
  try{if(b.wnq)out.wnb=await wnbPart(db,me,b,now)}catch(e){}
  try{if(b.wnsq)out.wns=await ssList(db,me,now)}catch(e){}
  try{if(b.hvtq)out.hvt=await hvtPart(db,me,b,now)}catch(e){}
  try{if(b.msq)out.mst=await mstPart(db,me,b,now)}catch(e){}
  try{out.gb=await yardPart(db,me,b,now,wk)}catch(e){}
  try{const iv=(await db.prepare('SELECT id,from_pid,from_name,ts FROM invites WHERE to_pid=? AND ts>? ORDER BY id DESC LIMIT 5').bind(me.id,now-15*60000).all()).results||[];if(iv.length){out.inv=iv;await db.prepare('DELETE FROM invites WHERE to_pid=? AND id<=?').bind(me.id,iv[0].id).run()}if(Math.random()<.02)await db.prepare('DELETE FROM invites WHERE ts<?').bind(now-864e5).run()}catch(e){}
  try{out.chal=await chalPart(db,me,b,now)}catch(e){}
  try{out.owner=(await ownerId(db))===me.id}catch(e){}
  try{out.musv=await musVer(db);const n=await db.prepare('SELECT id,body,ts FROM mnote WHERE pid=? AND seen=0 ORDER BY id LIMIT 10').bind(me.id).all();
    if(n.results.length){out.mnotes=n.results;await db.prepare('UPDATE mnote SET seen=1 WHERE pid=? AND id<=?').bind(me.id,n.results[n.results.length-1].id).run()}}catch(e){}
  return out}
// The Mountain Road (Headwaters launch): the whole lake clears the road together. Points work like town projects: $1,000 = 1.
// The goal is set once from how many anglers played in the week before. The road opens when the goal is met, or HD_DAYS after
// the first angler looked at it, whichever comes first, so it always opens. me is null for anglers without a name (read-only).
const HD_DAYS=10,HD_G=[20000,1000];
async function hdRoadState(db,me,give,now,later){
  const cg=async k=>{const r=await db.prepare('SELECT v FROM cfg WHERE k=?').bind(k).first();return r?+r.v:0},ci=(k,v)=>db.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind(k,String(v)).run();
  const C={};for(const x of (await db.prepare("SELECT k,v FROM cfg WHERE k IN ('hd:road:start','hd:road:goal','hd:road:done')").all()).results)C[x.k.slice(8)]=+x.v;
  let start=C.start||0,goal=C.goal||0,done=C.done||0;if(!start){await ci('hd:road:start',now);start=await cg('hd:road:start')}
  if(!goal){const n=await db.prepare('SELECT COUNT(*) AS c FROM players WHERE seen>?').bind(now-7*864e5).first();await ci('hd:road:goal',Math.max(HD_G[0],Math.round((n.c|0)*HD_G[1]/500)*500));goal=await cg('hd:road:goal')}
  if(me&&give&&!done){const pts=Math.min(5000,Math.max(0,Math.floor(+give.pts||0)));
    if(pts>0)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=evbest.w+excluded.w,name=excluded.name,ts=excluded.ts').bind('hd:road',me.id,me.name,pts,now),db.prepare("DELETE FROM kvc WHERE k IN ('hd:tot','hd:top')")])}
  const [tot,top]=await Promise.all([cached(db,'hd:tot',MIN,async()=>await db.prepare("SELECT COALESCE(SUM(w),0) AS s,COUNT(*) AS n FROM evbest WHERE ev='hd:road'").first()),
    cached(db,'hd:top',2*MIN,async()=>({results:(await db.prepare("SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev='hd:road' ORDER BY e.w DESC,e.ts ASC LIMIT 5").all()).results}))]);
  const ends=start+HD_DAYS*864e5;
  if(!done&&((+tot.s||0)>=goal||now>=ends)){const ins=await ci('hd:road:done',now);done=await cg('hd:road:done');
    if(ins.meta&&ins.meta.changes===1&&later)try{await later(async()=>{const c=await dcCfg(db);await dcPost(db,'news',{embeds:[{color:0x6f9a6a,title:'⛰️ The Mountain Road is open!',description:`${(tot.n|0).toLocaleString()} anglers cleared the road past Fork River. The Headwaters are open: a lodge, Miller’s Run and Beaver Meadow.`+dcLink(c)}]})})}catch(e){}}
  const mine=me?await db.prepare("SELECT w FROM evbest WHERE ev='hd:road' AND pid=?").bind(me.id).first():null;
  return {goal,total:Math.round(+tot.s||0),n:tot.n|0,done,ends,mine:Math.round(mine?mine.w:0),top:top.results.map(x=>({name:(me&&x.pid===me.id)||x.pub?x.name:'Hidden angler',w:Math.round(x.w),me:!!me&&x.pid===me.id}))}}
async function extraRoutes(p,db,me,b,now,url,ctx){const later=f=>{if(ctx)ctx.waitUntil(f());else return f()};
  if(p==='hdroad')return json(await hdRoadState(db,me,b.give&&typeof b.give==='object'?b.give:null,now,later));
  // The Lodge guest book: who has stopped in this week. Opening the Lodge signs it once a week.
  if(p==='hdguest'){const ev='hdg:'+weekKey();if(b.sign){const ins=await db.prepare('INSERT OR IGNORE INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?)').bind(ev,me.id,me.name,1,now).run();if(ins.meta&&ins.meta.changes===1)await db.prepare('DELETE FROM kvc WHERE k=?').bind(ev).run()}
    const r=await cached(db,ev,2*MIN,async()=>{const [l,c]=await Promise.all([db.prepare('SELECT e.name FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? AND COALESCE(p.pub,1)=1 ORDER BY e.ts DESC LIMIT 40').bind(ev).all(),db.prepare('SELECT COUNT(*) AS c FROM evbest WHERE ev=?').bind(ev).first()]);return {names:l.results.map(x=>x.name),n:c.c|0}});
    if(Math.random()<.02)await db.prepare("DELETE FROM evbest WHERE ev LIKE 'hdg:%' AND ev<>?").bind(ev).run();
    return json(r)}
  // Mythic purchases: announce each piece once on Discord.
  if(p==='mythbuy'){const N={phoenix:'Phoenix Prow',r_phoenix:'Flame Feather rod',b_phoenix:'Phoenix Egg bobber'},it=String(b.item||'');if(!N[it])return json({error:'item'},400);
    const ins=await db.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind('mb:'+me.id+':'+it,String(now)).run();
    if(ins.meta&&ins.meta.changes===1&&(me.pub??1)!==0)await later(async()=>{const c=await dcCfg(db);await dcPost(db,'catches',{embeds:[{color:0xff5a1a,title:`🔥 ${me.name} bought the ${N[it]}!`,description:`A Mythic piece of the Phoenix Collection.`+dcLink(c)}]})});
    return json({ok:true})}
  // Prestige: announce each new level once on Discord.
  if(p==='prestige'){const lv=Math.max(1,Math.min(10,b.lv|0)),R=['','I','II','III','IV','V','VI','VII','VIII','IX','X'];
    const ins=await db.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind('pr:'+me.id+':'+lv,String(now)).run();
    if(ins.meta&&ins.meta.changes===1&&(me.pub??1)!==0)await later(async()=>{const c=await dcCfg(db);await dcPost(db,'catches',{embeds:[{color:lv>=10?0xc070e0:lv>=7?0xffd05a:lv>=4?0xdfe8f4:0xe0904a,title:`★ ${me.name} reached Prestige ${R[lv]}!`,description:`A fresh lake and a ${lv>=10?'rainbow':lv>=7?'gold':lv>=4?'silver':'bronze'} star. Every sale is worth +${lv*10}% for good.`+dcLink(c)}]})});
    return json({ok:true})}
  // Town projects: the whole lake rebuilds the bandstand, then the old cannery. Points: $1,000 = 1, materials by rarity.
  if(p==='tp'){const PJ=['band','cannery','ferry'],state={},TPG={band:[10000,600],cannery:[15000,900],ferry:[20000,1200]};
    const goalOf=async k=>{let g=await db.prepare('SELECT v FROM cfg WHERE k=?').bind('tp:'+k+':goal').first();
      if(!g){const n=await db.prepare('SELECT COUNT(*) AS c FROM players WHERE seen>?').bind(now-7*864e5).first();const goal=Math.max(TPG[k][0],Math.round((n.c|0)*TPG[k][1]/500)*500);
        await db.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind('tp:'+k+':goal',String(goal)).run();g=await db.prepare('SELECT v FROM cfg WHERE k=?').bind('tp:'+k+':goal').first()}return +g.v};
    const doneOf=async k=>{const r=await db.prepare('SELECT v FROM cfg WHERE k=?').bind('tp:'+k+':done').first();return r?+r.v:0};
    let cur=null;for(const k of PJ){const dn=await doneOf(k);state[k]={done:dn};if(!dn&&!cur)cur=k}
    const give=b.give&&typeof b.give==='object'?b.give:null;
    if(give&&give.p===cur){const pts=Math.min(5000,Math.max(0,Math.floor(+give.pts||0)));
      if(pts>0)await db.batch([db.prepare('INSERT INTO evbest(ev,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(ev,pid) DO UPDATE SET w=evbest.w+excluded.w,name=excluded.name,ts=excluded.ts').bind('tp:'+cur,me.id,me.name,pts,now),db.prepare('DELETE FROM kvc WHERE k=?').bind('tp:tot:'+cur)])}
    for(const k of PJ){if(state[k].done||k!==cur){if(state[k].done)state[k].goal=await goalOf(k);continue}
      const goal=await goalOf(k),[tot,top]=await Promise.all([cached(db,'tp:tot:'+k,MIN,async()=>await db.prepare('SELECT COALESCE(SUM(w),0) AS s,COUNT(*) AS n FROM evbest WHERE ev=?').bind('tp:'+k).first()),
        cached(db,'tp:top:'+k,2*MIN,async()=>({results:(await db.prepare('SELECT e.pid,e.name,e.w,COALESCE(p.pub,1) AS pub FROM evbest e LEFT JOIN players p ON p.id=e.pid WHERE e.ev=? ORDER BY e.w DESC,e.ts ASC LIMIT 5').bind('tp:'+k).all()).results}))]);
      let done=0;if((+tot.s||0)>=goal){await db.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind('tp:'+k+':done',String(now)).run();done=await doneOf(k)}
      Object.assign(state[k],{goal,total:Math.round(+tot.s||0),n:tot.n|0,done,top:top.results.map(x=>({name:x.pid===me.id||x.pub?x.name:'Hidden angler',w:Math.round(x.w),me:x.pid===me.id}))})}
    for(const k of PJ){const m=await db.prepare('SELECT w FROM evbest WHERE ev=? AND pid=?').bind('tp:'+k,me.id).first();state[k].mine=Math.round(m?m.w:0)}
    return json({cur:PJ.find(k=>!state[k].done)||null,...state})}
  if(p==='guest/sign'){const to=String(b.to||'');if(!to||to===me.id)return json({error:'bad-target'},400);
    const t=await db.prepare('SELECT id FROM players WHERE id=?').bind(to).first();if(!t)return json({error:'no-player'},404);
    const r=await db.prepare('INSERT OR IGNORE INTO guest(to_pid,from_pid,from_name,st,note,day,ts) VALUES(?,?,?,?,?,?,?)').bind(to,me.id,me.name,Math.max(0,Math.min(11,b.st|0)),clean(b.note,80),dayKey(now),now).run();
    if(!(r.meta&&r.meta.changes===1))return json({error:'already-signed'},409);
    await later(()=>pushTo(db,to,'yard',{title:'📖 New guestbook note',body:`${me.name} signed your guestbook.`,tag:'guest'}));
    if(Math.random()<.05)await db.prepare('DELETE FROM guest WHERE ts<?').bind(now-60*864e5).run();return json({ok:true})}
  if(p==='guest/like'){const to=String(b.to||'');if(!to||to===me.id)return json({error:'bad-target'},400);const wk=weekKey();
    const li=await db.prepare('INSERT OR IGNORE INTO likes(week,to_pid,from_pid) VALUES(?,?,?)').bind(wk,to,me.id).run();
    if(li.meta&&li.meta.changes===1)await later(()=>pushTo(db,to,'yard',{title:'❤ Your yard got a like',body:`${me.name} liked your yard.`,tag:'like'}));
    if(Math.random()<.03)await db.prepare('DELETE FROM likes WHERE CAST(week AS INTEGER)<?').bind(+wk-8).run();
    const n=await db.prepare('SELECT COUNT(*) AS c FROM likes WHERE week=? AND to_pid=?').bind(wk,to).first();return json({ok:true,n:n.c|0})}
  if(p==='yard/top'){const wk=weekKey();
    const data=await cached(db,'yotw:'+wk,5*MIN,async()=>{const [top,hall]=await Promise.all([
      db.prepare('SELECT l.to_pid AS id,p.name,COUNT(*) AS n FROM likes l JOIN players p ON p.id=l.to_pid WHERE l.week=? AND COALESCE(p.pub,1)=1 GROUP BY l.to_pid ORDER BY n DESC LIMIT 10').bind(wk).all(),
      db.prepare('SELECT y.week,y.pid AS id,y.n,p.name FROM yardwin y LEFT JOIN players p ON p.id=y.pid ORDER BY CAST(y.week AS INTEGER) DESC LIMIT 8').all()]);
      return {top:top.results||[],hall:hall.results||[]}});
    const mine=await db.prepare('SELECT COUNT(*) AS c FROM likes WHERE week=? AND to_pid=?').bind(wk,me.id).first();
    return json({top:data.top,hall:data.hall,lw:String(+wk-1),mine:mine.c|0,ends:((+wk+1)*7-3)*864e5})}
  if(p==='yard/random'){const r=await db.prepare('SELECT id,name FROM players WHERE COALESCE(pub,1)=1 AND cabin IS NOT NULL AND id<>? AND seen>? ORDER BY RANDOM() LIMIT 1').bind(me.id,now-7*864e5).first();
    if(!r)return json({error:'none'},404);return json({id:r.id,name:r.name})}
  if(p==='guest/list'){const wk=weekKey(),lw=String(+wk-1);
    const [rows,likes,win]=await Promise.all([db.prepare('SELECT id,from_pid,from_name,st,note,ts FROM guest WHERE to_pid=? ORDER BY id DESC LIMIT 40').bind(me.id).all(),db.prepare('SELECT COUNT(*) AS c FROM likes WHERE week=? AND to_pid=?').bind(wk,me.id).first(),
      db.prepare('SELECT y.pid,y.n,p.name FROM yardwin y LEFT JOIN players p ON p.id=y.pid WHERE y.week=?').bind(lw).first()]);
    let liked=false;if(b.to){liked=!!(await db.prepare('SELECT 1 FROM likes WHERE week=? AND to_pid=? AND from_pid=?').bind(wk,String(b.to),me.id).first())}
    return json({entries:rows.results,likes:likes.c|0,best:win?{name:win.name,n:win.n,me:win.pid===me.id}:null,liked})}
  if(p==='chal/new'){const to=String(b.to||''),stake=b.stake|0,fish=clean(b.fish,24);if(!to||to===me.id||!CHAL_STAKES.includes(stake)||!fish)return json({error:'bad-challenge'},400);
    const t=await db.prepare('SELECT id,name FROM players WHERE id=?').bind(to).first();if(!t)return json({error:'no-player'},404);
    const open=await db.prepare("SELECT COUNT(*) AS c FROM chal WHERE (a=? OR b=?) AND st IN ('pend','live')").bind(me.id,me.id).first();if((open.c|0)>=6)return json({error:'too-many'},429);
    const r=await db.prepare("INSERT INTO chal(a,an,b,bn,fish,stake,ts,acc,ends,aw,bw,st) VALUES(?,?,?,?,?,?,?,0,0,0,0,'pend')").bind(me.id,me.name,t.id,t.name,fish,stake,now).run();
    return json({ok:true,id:r.meta&&r.meta.last_row_id})}
  if(p==='chal/answer'){const c=await db.prepare("SELECT * FROM chal WHERE id=? AND b=? AND st='pend'").bind(b.cid|0,me.id).first();if(!c||c.ts<now-CHAL_MS)return json({error:'no-challenge'},404);
    if(b.accept){const up=await db.prepare("UPDATE chal SET st='live',acc=?,ends=? WHERE id=? AND st='pend'").bind(now,now+CHAL_MS,c.id).run();if(!(up.meta&&up.meta.changes===1))return json({error:'no-challenge'},404);return json({ok:true,stake:c.stake,ends:now+CHAL_MS})}
    const up=await db.prepare("UPDATE chal SET st='decl' WHERE id=? AND st='pend'").bind(c.id).run();if(up.meta&&up.meta.changes===1)await sysMail(db,c.a,'chal',`refund|${c.stake}|${c.bn}|${c.fish}`,`${c.bn} passed on your challenge`,now).run();return json({ok:true})}
  const own=p.startsWith('owner/')?(await ownerId(db))===me.id:false;
  if(p.startsWith('owner/')&&!own)return json({error:'not-owner'},403);
  // Owner: change the Mountain Road goal, or open the road now.
  if(p==='owner/hdroad'){if(+b.goal>0)await db.batch([db.prepare("INSERT OR REPLACE INTO cfg(k,v) VALUES('hd:road:goal',?)").bind(String(Math.max(100,Math.floor(+b.goal)))),db.prepare("DELETE FROM kvc WHERE k IN ('hd:tot','hd:top')")]);
    if(b.open)await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('hd:road:done',?)").bind(String(now)).run();return json(await hdRoadState(db,me,null,now,later))}
  if(p==='owner/stats'){const d=now-864e5,q=(sql,...a)=>db.prepare(sql).bind(...a).first();
    const r=await Promise.all([q('SELECT COUNT(*) AS c FROM players'),q('SELECT COUNT(*) AS c FROM players WHERE seen>?',d),q('SELECT COUNT(*) AS c FROM players WHERE seen>?',now-7*864e5),q('SELECT COUNT(*) AS c FROM catches WHERE ts>?',d),q('SELECT COUNT(*) AS c FROM texts WHERE ts>?',d),q('SELECT COUNT(*) AS c FROM cloud WHERE up>?',d),q('SELECT COUNT(*) AS c FROM bugs'),q('SELECT COUNT(*) AS c FROM guest WHERE ts>?',d),q("SELECT COUNT(*) AS c FROM chal WHERE st IN ('pend','live')"),q('SELECT COUNT(*) AS c FROM mail WHERE ts>?',d)]);
    const [players,a24,a7,c24,t24,cl24,bugs,g24,chal,m24]=r.map(x=>x?x.c|0:0);return json({players,a24,a7,c24,t24,cl24,bugs,g24,chal,m24})}
  // Site move: who is still playing on the old workers.dev address, and a one-tap text nudge to them.
  if(p==='owner/move'){const wk=now-7*864e5,NEW='lanternlake.app';
    const named=(await db.prepare("SELECT CASE WHEN host=? THEN 'new' WHEN host LIKE '%.workers.dev' THEN 'old' ELSE 'other' END AS h,COUNT(*) AS c FROM players WHERE hts>? GROUP BY h").bind(NEW,wk).all()).results;
    const old=(await db.prepare("SELECT id,name,hts FROM players WHERE hts>? AND host LIKE '%.workers.dev' AND id<>? ORDER BY hts DESC LIMIT 200").bind(wk,me.id).all()).results;
    const devs=(await db.prepare("SELECT CASE WHEN host=? THEN 'new' WHEN host LIKE '%.workers.dev' THEN 'old' ELSE 'other' END AS h,COUNT(*) AS c FROM hostping WHERE ts>? GROUP BY h").bind(NEW,wk).all()).results;
    const n=(a,k)=>{const x=a.find(r=>r.h===k);return x?x.c|0:0};
    const nudged=await db.prepare("SELECT v FROM kvc WHERE k='move:nudge'").first();
    return json({named:{new:n(named,'new'),old:n(named,'old')},devs:{new:n(devs,'new'),old:n(devs,'old')},old:old.map(r=>({id:r.id,name:r.name,ts:r.hts})),nudged:nudged?JSON.parse(nudged.v):null})}
  if(p==='owner/nudge'){const text=clean(b.body,280);if(text.length<5)return json({error:'empty'},400);
    const ids=[...new Set((Array.isArray(b.to)?b.to:[]).map(String))].filter(x=>x&&x!==me.id).slice(0,200);if(!ids.length)return json({error:'no-player'},400);
    const ok=(await db.prepare(`SELECT id FROM players WHERE id IN (${ids.map(()=>'?').join(',')}) AND host LIKE '%.workers.dev'`).bind(...ids).all()).results.map(r=>r.id);
    if(ok.length)await db.batch(ok.map(id=>db.prepare('INSERT INTO texts(a,b,body,photo,ts) VALUES(?,?,?,?,?)').bind(me.id,id,text,null,now)).concat([db.prepare("INSERT OR REPLACE INTO kvc(k,v,ts) VALUES('move:nudge',?,?)").bind(JSON.stringify({n:ok.length,ts:now}),now)]));
    return json({ok:true,sent:ok.length})}
  // Supporter badge: granted by hand from Owner tools after a donation (only the server can set it).
  if(p==='owner/sups'){const r=await db.prepare('SELECT id,name,seen FROM players WHERE sup=1 ORDER BY lname LIMIT 500').all();return json({sups:r.results})}
  if(p==='owner/sup'){const name=clean(b.name,16).toLowerCase();if(!name)return json({error:'bad-name'},400);
    const t=await db.prepare('SELECT id,name,stats FROM players WHERE lname=?').bind(name).first();if(!t)return json({found:false});
    let st={};try{st=JSON.parse(t.stats||'{}')||{}}catch(e){}st.sup=b.on?1:0;
    await db.prepare('UPDATE players SET sup=?,stats=? WHERE id=?').bind(b.on?1:0,JSON.stringify(st).slice(0,4000),t.id).run();return json({found:true,name:t.name,on:!!b.on})}
  if(p==='owner/dc'){const c=await dcCfg(db),mask=u=>u?u.replace(/\/[\w-]{20,100}$/,'/••••••'):'';return json({raids:mask(c.raids),catches:mask(c.catches),news:mask(c.news),role:c.role||''})}
  if(p==='owner/dcset'){const st=[];for(const k of ['raids','catches','news']){if(b[k]===undefined)continue;const v=String(b[k]||'').trim();if(v&&!DC_RE.test(v))return json({error:'bad-webhook',which:k},400);st.push(db.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('dc:'+k,v))}
    if(b.role!==undefined){const r=String(b.role||'').replace(/\D/g,'').slice(0,25);st.push(db.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('dc:role',r))}
    st.push(db.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('dc:site',url.origin+'/lantern-lake/'));await db.batch(st);DCC=null;return json({ok:true})}
  if(p==='owner/dctest'){const ch=['raids','catches','news'].includes(b.ch)?b.ch:'news';DCC=null;const r=await dcPost(db,ch,{embeds:[{color:0x4aa8d0,title:'🎣 Test from Lantern Lake',description:`This channel will get ${ch==='raids'?'raid alerts':ch==='catches'?'new lake records':'patch notes'} from the game.`}]});return json({ok:!!r})}
  if(p==='owner/dcnews'){const v=Math.max(0,b.v|0),n=clean(b.n,40),items=(Array.isArray(b.items)?b.items:[]).slice(0,8).map(x=>String(x||'').slice(0,400));if(!items.length)return json({error:'empty'},400);
    const c=await dcCfg(db);const r=await dcPost(db,'news',{embeds:[{color:0xff7a3d,title:`📰 Update ${v}: ${n}`,description:(items.map(x=>'• '+x).join('\n')).slice(0,3800)+(c.site?`\n\n[Play now](${c.site})`:'')}]});return json({ok:!!r})}
  if(p==='owner/bugs'){const r=await db.prepare('SELECT id,name,msg,errs,ua,ver,scr,ts FROM bugs ORDER BY id DESC LIMIT 60').all();return json({bugs:r.results})}
  if(p==='owner/pinreset'){const n=clean(b.name,16).toLowerCase();const r=await db.prepare('UPDATE players SET pin=NULL WHERE lname=?').bind(n).run();
    await db.prepare("DELETE FROM pinfail WHERE k LIKE ?").bind('%:'+n+'|%').run();return json({ok:true,found:!!(r.meta&&r.meta.changes)})}
  // Owner gift: lands in the player's Friends mailbox as one claimable bundle.
  if(p==='owner/gift'){const n=clean(b.name,16).toLowerCase();const t=await db.prepare('SELECT id,name FROM players WHERE lname=?').bind(n).first();if(!t)return json({found:false});
    const int=(v,max)=>Math.max(0,Math.min(max,Math.floor(Number(v)||0)));const PK=['luck','haste','gold','magnet','giant','coffee','charm'];
    const pots=(Array.isArray(b.pots)?b.pots:[]).map(String).filter(k=>PK.includes(k)).slice(0,8);
    const g=[int(b.coins,50000000),int(b.hrs,12),int(b.cc,10000),pots.join(','),b.plaque?1:0];if(!g[0]&&!g[1]&&!g[2]&&!pots.length&&!g[4])return json({error:'empty'},400);
    await sysMail(db,t.id,'gift',g.join('|'),clean(b.msg,120)||'A gift from Lantern Lake',now).run();return json({found:true,name:t.name})}
  if(p==='owner/reports'){const r=await db.prepare('SELECT id,from_name,to_pid,to_name,reason,where_ AS wh,ts FROM reports ORDER BY id DESC LIMIT 80').all();return json({reports:r.results||[]})}
  if(p==='owner/repdel'){await db.prepare('DELETE FROM reports WHERE id=?').bind(b.rid|0).run();return json({ok:true})}
  if(p==='owner/bugdel'){await db.prepare('DELETE FROM bugs WHERE id=?').bind(b.bid|0).run();return json({ok:true})}
  // Owner: a player's current cloud save and earlier saves, and a one-time restore code for any of them.
  if(p==='owner/saves'){const t=await db.prepare('SELECT id,name FROM players WHERE lname=?').bind(String(b.name||'').trim().toLowerCase()).first();if(!t)return json({found:false});
    const [cur,h]=await Promise.all([db.prepare('SELECT ts,kind,day,coins,fish,sp FROM cloud WHERE pid=?').bind(t.id).first(),db.prepare('SELECT id,ts,kind,day,coins,fish,sp,saved FROM cloudhist WHERE pid=? ORDER BY id DESC LIMIT 10').bind(t.id).all()]);
    return json({found:true,pid:t.id,name:t.name,cur,list:h.results})}
  if(p==='owner/restorecode'){const pid=String(b.pid||'');const r=b.hid==='cur'?await db.prepare('SELECT data FROM cloud WHERE pid=?').bind(pid).first():await db.prepare('SELECT data FROM cloudhist WHERE pid=? AND id=?').bind(pid,Math.floor(+b.hid||0)).first();
    if(!r)return json({error:'not-found'},404);
    let code=xcode();for(let i=0;i<5&&await db.prepare('SELECT 1 FROM xfer WHERE code=?').bind(code).first();i++)code=xcode();
    await db.prepare('INSERT OR REPLACE INTO xfer(code,data,exp) VALUES(?,?,?)').bind(code,r.data,now+XFER_MS*4).run();
    return json({code,exp:now+XFER_MS*4})}
  if(p==='owner/backup'){const [pl,cl]=await Promise.all([db.prepare('SELECT id,name,created,seen,COALESCE(pub,1) AS pub,stats FROM players ORDER BY created').all(),db.prepare('SELECT c.pid,p.name,c.ts,c.day,c.coins,c.data FROM cloud c LEFT JOIN players p ON p.id=c.pid').all()]);
    return json({made:now,players:pl.results,cloud:cl.results})}
  return null}
async function bugRoute(db,b,now){const n=await db.prepare('SELECT COUNT(*) AS c FROM bugs WHERE ts>?').bind(now-36e5).first();if((n.c|0)>40)return json({error:'busy'},429);
  let name='',pid='';if(typeof b.id==='string'&&typeof b.key==='string'){const p=await db.prepare('SELECT id,key,name FROM players WHERE id=?').bind(b.id).first();if(p&&p.key===b.key){pid=p.id;name=p.name}}
  await db.prepare('INSERT INTO bugs(pid,name,msg,errs,ua,ver,scr,ts) VALUES(?,?,?,?,?,?,?,?)').bind(pid,name||'Anonymous',clean(b.msg,1500),String(b.errs||'').slice(0,4000),clean(b.ua,300),clean(b.ver,20),clean(b.scr,40),now).run();return json({ok:true})}



// ==DISCORD== the game posts raids, big records and patch notes to the owner's Discord through webhooks.
// Webhook links are secret, so they live in the cfg table (set from Owner tools), never in the code.
const DC_RE=/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,25}\/[\w-]{20,100}$/;
const DC_FISH={"pickerel": "Chain Pickerel", "grasscarp": "Grass Carp", "eel": "American Eel", "koi": "Ghost Koi", "tench": "Golden Tench", "bowfin": "Bowfin", "whitefish": "Lake Whitefish", "spotgar": "Spotted Gar", "tiger": "Tiger Muskie", "bluepike": "Blue Pike", "flathead": "Flathead Catfish", "shovelnose": "Shovelnose Sturgeon", "steelhead": "Steelhead", "golden": "Golden Trout", "alligar": "Alligator Gar", "muskie": "Muskellunge", "paddle": "Paddlefish", "atlsalmon": "Atlantic Salmon", "sturgeon": "Lake Sturgeon", "aurora": "Aurora Trout", "cobia": "Cobia", "tarpon": "Tarpon", "blackdrum": "Black Drum", "tuna": "Atlantic Bluefin Tuna", "swordfish": "Swordfish", "orfe": "Golden Orfe", "stormkoi": "Storm Koi", "lamprey": "Silver Lamprey", "thundermusk": "Thunderhead Muskie", "grayling": "Arctic Grayling", "boltsturg": "Thunderbolt Sturgeon", "sculpin": "Deepwater Sculpin", "frostchar": "Frost Char", "cod": "Atlantic Cod", "marlin": "Blue Marlin", "lakebeast": "The Lake Beast", "cometrout": "Comet Trout", "eclipseray": "Eclipse Ray", "lunarlev": "Lunar Leviathan", "soulcarp": "Soul Carp", "obsidiangar": "Obsidian Gar", "cerberus": "Cerberus Catfish", "prismtrout": "Prism Trout", "thundereel": "Thunder Eel", "skywhale": "Sky Whale", "ghostgar": "Ghost Gar", "witcheel": "Witch’s Eel", "bonepike": "Skeleton Pike"};
const WATER_N={pond:'Dock Pond',lake:'Reed Lake',river:'Fork River',deep:'Deepwater Basin',bay:'Misty Bay',mill:'Miller’s Run',meadow:'Beaver Meadow',falls:'Silver Falls',steam:'Steam Hollow',tarn:'Mirror Tarn'};
let DCC=null,DCT=0;
async function dcCfg(db){if(DCC&&Date.now()-DCT<60000)return DCC;try{const r=await db.prepare("SELECT k,v FROM cfg WHERE k LIKE 'dc:%'").all();DCC={};for(const x of r.results)DCC[x.k.slice(3)]=x.v}catch(e){DCC={}}DCT=Date.now();return DCC}
async function dcPost(db,ch,body,wait){const c=await dcCfg(db),u=c[ch];if(!u||!DC_RE.test(u))return null;
  try{const r=await fetch(u+(wait?'?wait=true':''),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({username:'Lantern Lake',avatar_url:c.site?c.site+'icon.png':undefined,allowed_mentions:{parse:[]}},body))});
    if(!wait||!r.ok)return r.ok?'ok':null;const j=await r.json();return j.id||null}catch(e){return null}}
async function dcEdit(db,ch,id,body){const c=await dcCfg(db),u=c[ch];if(!u||!DC_RE.test(u)||!/^\d+$/.test(String(id)))return;
  try{await fetch(`${u}/messages/${id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({allowed_mentions:{parse:[]}},body))})}catch(e){}}
const dcLink=c=>c.site?`\n[Open Lantern Lake](${c.site})`:'';

// ==MUSEUM== one plaque per species (main hall) and per species+variant (rare wing), held by the heaviest donated fish.
const MUS_W={"bluegill":[1.5,"C"],"pumpkin":[1.0,"C"],"shiner":[0.8,"C"],"bullhead":[3.0,"C"],"carp":[35.0,"U"],"warmouth":[1.2,"U"],"lmb":[11.0,"U"],"redear":[2.5,"U"],"pickerel":[6.0,"R"],"grasscarp":[60.0,"R"],"eel":[8.0,"R"],"koi":[20.0,"L"],"tench":[8.0,"L"],"perch":[2.0,"C"],"crappie":[3.0,"C"],"rockbass":[1.6,"C"],"sucker":[5.0,"C"],"walleye":[13.0,"U"],"pike":[35.0,"U"],"smb":[8.0,"U"],"whitebass":[5.0,"U"],"bowfin":[14.0,"R"],"whitefish":[12.0,"R"],"spotgar":[10.0,"R"],"tiger":[40.0,"L"],"bluepike":[15.0,"L"],"rainbow":[10.0,"C"],"chub":[1.2,"C"],"channel":[40.0,"C"],"fallfish":[3.0,"C"],"brown":[22.0,"U"],"gar":[28.0,"U"],"sauger":[6.0,"U"],"brook":[6.0,"U"],"flathead":[110.0,"R"],"shovelnose":[8.0,"R"],"steelhead":[25.0,"R"],"golden":[5.0,"L"],"alligar":[300.0,"L"],"laker":[50.0,"C"],"cisco":[4.0,"C"],"roundwf":[4.0,"C"],"smelt":[0.6,"C"],"burbot":[18.0,"U"],"chinook":[60.0,"U"],"coho":[30.0,"U"],"siscowet":[40.0,"U"],"muskie":[65.0,"R"],"paddle":[140.0,"R"],"atlsalmon":[30.0,"R"],"sturgeon":[250.0,"L"],"aurora":[8.0,"L"],"croaker":[4.0,"C"],"spot":[1.5,"C"],"scup":[4.0,"C"],"weakfish":[18.0,"C"],"striper":[70.0,"U"],"bluefish":[25.0,"U"],"fluke":[22.0,"U"],"reddrum":[90.0,"U"],"cobia":[120.0,"R"],"tarpon":[250.0,"R"],"blackdrum":[110.0,"R"],"tuna":[1000.0,"L"],"swordfish":[1100.0,"L"],"mudminnow":[0.3,"U"],"orfe":[7.0,"R"],"stormkoi":[24.0,"L"],"drum":[20.0,"U"],"lamprey":[1.0,"R"],"thundermusk":[55.0,"L"],"mooneye":[2.0,"U"],"grayling":[4.0,"R"],"boltsturg":[200.0,"L"],"kiyi":[1.0,"U"],"sculpin":[0.4,"R"],"frostchar":[20.0,"L"],"mackerel":[4.0,"U"],"cod":[60.0,"R"],"marlin":[900.0,"L"],"lakebeast":[2400.0,"L"],"moonjelly":[60.0,"C"],"cratereel":[90.0,"C"],"dustminnow":[12.0,"C"],"selenekoi":[200.0,"U"],"orbitperch":[70.0,"U"],"cometrout":[260.0,"R"],"eclipseray":[500.0,"R"],"lunarlev":[6000.0,"L"],"cinderminnow":[8.0,"C"],"magmabass":[60.0,"C"],"embereel":[90.0,"U"],"brimpike":[120.0,"U"],"soulcarp":[260.0,"R"],"obsidiangar":[400.0,"R"],"cerberus":[3000.0,"L"],"puffguppy":[10.0,"C"],"cumuluscarp":[120.0,"C"],"kitefish":[40.0,"U"],"stormray":[300.0,"U"],"prismtrout":[150.0,"R"],"thundereel":[400.0,"R"],"skywhale":[15000.0,"L"],"jacksun":[2.4,"U"],"acornsun":[2.2,"U"],"mapletrout":[9,"R"],"cranberry":[0.6,"U"],"mooncarp":[60,"L"],"greatgobbler":[300,"L"],"gingerbream":[2.4,"U"],"candypike":[28,"R"],"tinseltrout":[7,"U"],"snowshiner":[0.7,"U"],"stpickerel":[55,"L"],"pineperch":[2.5,"C"],"covechub":[4,"C"],"steeplebass":[10,"U"],"isleshiner":[1,"U"],"mayorpike":[28,"R"],"hollowchar":[16,"R"],"kelpbass":[14,"C"],"garibaldi":[2,"C"],"opaleye":[6,"U"],"sheephead":[36,"U"],"giantseabass":[560,"R"],"kelpwyrm":[400,"L"],"snook":[44,"C"],"mangsnap":[17,"C"],"silvertarpon":[280,"U"],"archerfish":[1.5,"U"],"sawfish":[700,"R"],"saltjaw":[900,"L"],"parrotfish":[20,"C"],"triggerfish":[4,"C"],"napoleon":[400,"U"],"trevally":[170,"U"],"manta":[3000,"R"],"reefqueen":[1200,"L"],"stormmack":[8,"C"],"bonito":[18,"C"],"stormsword":[1100,"U"],"wahoo":[180,"U"],"bluemarlin":[1800,"R"],"thunderhead":[3000,"L"],"arcticcod":[3,"C"],"capelin":[0.2,"C"],"halibut":[60,"U"],"wolffish":[40,"U"],"greenshark":[2200,"R"],"auroraeel":[260,"L"],"ruintang":[3,"C"],"pillargoby":[0.5,"C"],"statuegrouper":[600,"U"],"mosaicray":[300,"U"],"crownpike":[180,"R"],"drownedking":[4000,"L"],"ghostgar":[40.0,"R"],"witcheel":[14.0,"L"],"bonepike":[30.0,"R"],"blackdace":[0.3,"C"],"comshiner":[0.6,"C"],"hornychub":[1.0,"U"],"stonecat":[1.2,"U"],"tigertrout":[8.0,"U"],"rbdarter":[0.4,"R"],"splake":[14.0,"R"],"millghost":[30.0,"L"],"fathead":[0.25,"C"],"stickleback":[0.2,"C"],"pearldace":[0.4,"U"],"redbelly":[0.25,"U"],"lnsucker":[7.0,"U"],"madtom":[0.3,"R"],"cutthroat":[12.0,"R"],"dambreaker":[60.0,"L"],"longdace":[0.3,"C"],"mtwhitefish":[4.0,"C"],"slimysculpin":[0.3,"U"],"kokanee":[4.0,"U"],"pinksalmon":[8.0,"U"],"sockeye":[12.0,"R"],"bulltrout":[20.0,"R"],"mistbow":[24.0,"L"],"mosquitofish":[0.1,"C"],"sailfin":[0.3,"C"],"bluetilapia":[6.0,"U"],"pupfish":[0.1,"U"],"jewelcichlid":[0.6,"U"],"convict":[0.8,"R"],"feralgold":[8.0,"R"],"oldsulphur":[40.0,"L"],"lakechub":[0.8,"C"],"pygmywhite":[0.5,"C"],"arcticchar":[8.0,"U"],"sunapee":[6.0,"U"],"dollyvarden":[10.0,"U"],"sheefish":[30.0,"R"],"marbletrout":[30.0,"R"],"mirrorking":[50.0,"L"]}; // id -> [max normal weight, rarity]
const MUS_V=['','golden','albino','giant'],VAR_N={golden:'Golden',albino:'Albino',giant:'Giant'};
async function musVer(db){try{const r=await db.prepare("SELECT v FROM kvc WHERE k='mus:v'").first();return r?+r.v:0}catch(e){return 0}}
// ==LIVE LAKE== one Durable Object room per lake scope and water. Players connect with a WebSocket while they fish;
// the room relays boats, catches and emotes, and now and then a raid monster surfaces for everyone in the room.
// The Headwaters have live rooms too (v178). Lake monster raids and calls for help stay on the five lake waters.
const LIVE_BASE=['pond','lake','river','deep','bay'],LIVE_HD=['mill','meadow','falls','steam','tarn'],LIVE_WATERS=[...LIVE_BASE,...LIVE_HD];
const RAID_PER={pond:60,lake:150,river:250,deep:500,bay:900};
const RAID_NAMES=['The Lake Leviathan','Old Ironjaw','Mother Muskie','The Bottom Dweller','Captain Whiskers','The Thing in the Reeds'];
const RAID_MS=180000,RAID_GAP=25*60000;
// The Big Hatch (v178): the Headwaters' own raid. No monster: a shared count of fish landed, where a fish on the matching fly counts double.
const HATCH_PER=40,HATCH_PAY={mill:8000,meadow:10000,falls:16000,steam:20000,tarn:30000};
async function liveRoute(req,env,url,db){
  if((req.headers.get('Upgrade')||'').toLowerCase()!=='websocket')return json({error:'expected-websocket'},426);
  if(!env.LAKE)return json({error:'no-live'},503);
  const q=url.searchParams,water=q.get('water');if(!LIVE_WATERS.includes(water))return json({error:'bad-water'},400);
  const me=await auth(db,{id:q.get('id')||'',key:q.get('key')||''});
  let sc;try{sc=await scopeOf(db,me,q.get('lake'))}catch(e){sc=await scopeOf(db,me,'all')}
  const room=`${sc.code}:${water}`,stub=env.LAKE.get(env.LAKE.idFromName(room));
  const fw=new URL('https://lake/ws');fw.searchParams.set('pid',me.id);fw.searchParams.set('name',me.name);fw.searchParams.set('water',water);
  fw.searchParams.set('boat',String(Math.max(0,Math.min(7,q.get('boat')|0))));fw.searchParams.set('wear',clean(q.get('wear'),8));fw.searchParams.set('cid',clean(q.get('cid'),12));fw.searchParams.set('g',q.get('g')==='f'?'f':'m');fw.searchParams.set('pt',clean(q.get('pt'),12));fw.searchParams.set('rd',clean(q.get('rd'),14));fw.searchParams.set('bb',clean(q.get('bb'),14));fw.searchParams.set('pr',String(prOf(me)));fw.searchParams.set('room',room);
  return stub.fetch(new Request(fw.toString(),{headers:req.headers}));
}
export class LakeRoom{
  constructor(ctx,env){this.ctx=ctx;this.env=env;try{ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))}catch(e){}}
  peers(except){return this.ctx.getWebSockets().filter(w=>w!==except).map(w=>{try{return w.deserializeAttachment()}catch(e){return null}}).filter(Boolean)}
  bcast(o,except){const m=JSON.stringify(o);for(const w of this.ctx.getWebSockets())if(w!==except){try{w.send(m)}catch(e){}}}
  async fetch(req){const u=new URL(req.url),q=u.searchParams;
    // a call for help from a raid in another spot on the same lake: pass it to everyone fishing here
    if(u.pathname==='/help'){let o={};try{o=await req.json()}catch(e){}const n=this.ctx.getWebSockets().length;if(n)this.bcast({t:'help',...o});return new Response(JSON.stringify({n}))}
    const me={pid:q.get('pid'),name:q.get('name'),boat:q.get('boat')|0,wear:q.get('wear')||'',g:q.get('g')==='f'?'f':'m',pt:String(q.get('pt')||'').slice(0,12),rd:String(q.get('rd')||'').replace(/[^a-z0-9_]/g,'').slice(0,14),bb:String(q.get('bb')||'').replace(/[^a-z0-9_]/g,'').slice(0,14),pr:Math.max(0,Math.min(10,q.get('pr')|0)),cid:q.get('cid')||Math.random().toString(36).slice(2,8),at:Date.now()};
    for(const w of this.ctx.getWebSockets()){let a=null;try{a=w.deserializeAttachment()}catch(e){}if(a&&a.pid===me.pid){try{w.close(4000,'replaced')}catch(e){}}}
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];this.ctx.acceptWebSocket(server);server.serializeAttachment(me);
    const water=q.get('water');if(water)await this.ctx.storage.put('water',water);const room=q.get('room');if(room)await this.ctx.storage.put('room',room);
    server.send(JSON.stringify({t:'hello',me:me.cid,peers:this.peers(server).filter(p=>p.pid!==me.pid),raid:await this.raidView()}));
    this.bcast({t:'join',p:me},server);await this.maybeRaid();
    return new Response(null,{status:101,webSocket:client})}
  async webSocketMessage(ws,msg){if(typeof msg!=='string'||msg.length>600)return;if(msg==='ping'){try{ws.send('pong')}catch(e){}return}
    let o;try{o=JSON.parse(msg)}catch(e){return}let a;try{a=ws.deserializeAttachment()}catch(e){}if(!a)return;
    if(o.t==='st'){a.boat=Math.max(0,Math.min(7,o.boat|0));a.wd=String(a.name||'').toLowerCase()===OWNER_NAME?Math.max(0,Math.min(2,o.wd|0)):0;a.wear=String(o.wear||'').slice(0,8);if(o.g)a.g=o.g==='f'?'f':'m';a.pt=String(o.pt||'').replace(/[^a-z0-9]/g,'').slice(0,12);a.rd=String(o.rd||'').replace(/[^a-z0-9_]/g,'').slice(0,14);a.bb=String(o.bb||'').replace(/[^a-z0-9_]/g,'').slice(0,14);ws.serializeAttachment(a);this.bcast({t:'st',pid:a.pid,cid:a.cid,wd:a.wd,boat:a.boat,wear:a.wear,g:a.g||'m',pt:a.pt,rd:a.rd,bb:a.bb},ws)}
    else if(o.t==='catch'){const w=+o.w;if(!(w>0&&w<5000)||typeof o.f!=='string')return;const c={t:'catch',pid:a.pid,cid:a.cid,f:o.f.slice(0,24),w:+w.toFixed(2),v:String(o.v||'').slice(0,8),r:String(o.r||'').slice(0,1)};
      const R=await this.ctx.storage.get('raid');if(R&&!R.done&&Date.now()<R.ends){const dmg=R.k==='hatch'?(o.m?2:1):w;R.hp=Math.max(0,R.hp-dmg);R.hits[a.pid]=(R.hits[a.pid]||0)+dmg;R.names[a.pid]=a.name;c.raid={hp:Math.round(R.hp),max:R.max};
        if(R.hp<=0){R.done=true;await this.ctx.storage.put('raid',R);this.bcast(c);await this.raidEnd(true);return}await this.ctx.storage.put('raid',R)}
      this.bcast(c)}
    else if(o.t==='help'){await this.callHelp(ws,a)}
    else if(o.t==='emo'){const e=o.e|0;if(e>=0&&e<12)this.bcast({t:'emo',pid:a.pid,cid:a.cid,e},ws)}}
  // One call per player per raid, and at most one every 20 seconds per room, sent to the other spots on this lake.
  async callHelp(ws,a){const R=await this.ctx.storage.get('raid'),now=Date.now();if(!R||R.done||R.k==='hatch'||now>=R.ends||a.help===R.ends)return;
    const last=(await this.ctx.storage.get('helpAt'))||0;if(now-last<20000){try{ws.send(JSON.stringify({t:'helpsent',n:-1}))}catch(e){}return}
    a.help=R.ends;ws.serializeAttachment(a);await this.ctx.storage.put('helpAt',now);
    const room=(await this.ctx.storage.get('room'))||'',water=(await this.ctx.storage.get('water'))||'lake',scope=room.slice(0,room.lastIndexOf(':'));if(!scope)return;
    const msg={from:a.name,pid:a.pid,water,name:R.name,hp:Math.round(R.hp),max:R.max,ends:R.ends};let n=0;
    await Promise.all(LIVE_BASE.filter(w=>w!==water).map(async w=>{try{const st=this.env.LAKE.get(this.env.LAKE.idFromName(`${scope}:${w}`));const r=await st.fetch(new Request('https://lake/help',{method:'POST',body:JSON.stringify(msg)}));const j=await r.json();n+=j.n|0}catch(e){}}));
    try{ws.send(JSON.stringify({t:'helpsent',n}))}catch(e){}this.bcast({t:'helpcalled',from:a.name},ws)}
  async webSocketClose(ws){this.left(ws)}
  async webSocketError(ws){this.left(ws)}
  left(ws){let a=null;try{a=ws.deserializeAttachment()}catch(e){}try{ws.close(1000,'bye')}catch(e){}if(a)this.bcast({t:'leave',pid:a.pid,cid:a.cid},ws)}
  async raidView(){const R=await this.ctx.storage.get('raid');if(!R||R.done||Date.now()>=R.ends)return null;return {name:R.name,hp:Math.round(R.hp),max:R.max,ends:R.ends,k:R.k||''}}
  async maybeRaid(){const n=this.peers().length,now=Date.now();if(n<2)return;const R=await this.ctx.storage.get('raid');if(R&&!R.done&&now<R.ends)return;
    const next=(await this.ctx.storage.get('raidNext'))||0,al=await this.ctx.storage.getAlarm();if(al)return;
    await this.ctx.storage.setAlarm(Math.max(now,next)+(3+Math.random()*5)*60000)}
  async alarm(){const now=Date.now(),R=await this.ctx.storage.get('raid');
    if(R&&!R.done){if(now>=R.ends-500){R.done=true;await this.ctx.storage.put('raid',R);await this.raidEnd(false)}else await this.ctx.storage.setAlarm(R.ends);return}
    const ps=this.peers();if(ps.length<2)return;const water=(await this.ctx.storage.get('water'))||'lake';
    const hatch=LIVE_HD.includes(water),max=hatch?HATCH_PER*ps.length:Math.round((RAID_PER[water]||150)*ps.length);const raid={name:hatch?'The Big Hatch':RAID_NAMES[Math.floor(Math.random()*RAID_NAMES.length)],hp:max,max,ends:now+RAID_MS,hits:{},names:{},done:false};if(hatch)raid.k='hatch';
    await this.ctx.storage.put('raid',raid);this.bcast({t:'raid',raid:{name:raid.name,hp:max,max,ends:raid.ends,k:raid.k||''}});await this.ctx.storage.setAlarm(raid.ends);
    try{const room=(await this.ctx.storage.get('room'))||'';if(room.startsWith('all:')&&this.env.DB){const c=await dcCfg(this.env.DB),role=/^\d{5,25}$/.test(c.role||'')?c.role:'';
      const id=await dcPost(this.env.DB,'raids',{content:role?`<@&${role}>`:undefined,allowed_mentions:{roles:role?[role]:[]},embeds:[hatch?{color:0xd8c86a,title:`🪰 The Big Hatch at ${WATER_N[water]||water}`,description:`${ps.length} anglers are fishing it right now in the Headwaters. Land ${max} fish together in 3 minutes and the Hatch King rises.${dcLink(c)}`}:{color:0xff7a3d,title:`🛟 Raid! ${raid.name} on ${WATER_N[water]||water}`,description:`${ps.length} anglers are fighting it right now. You have 3 minutes to jump in and help.${dcLink(c)}`}]},true);
      if(id){raid.dc=id;await this.ctx.storage.put('raid',raid)}}}catch(e){}}
  async raidEnd(win){const R=await this.ctx.storage.get('raid');await this.ctx.storage.put('raidNext',Date.now()+RAID_GAP);try{await this.ctx.storage.deleteAlarm()}catch(e){}
    const top=Object.entries(R.hits).sort((x,y)=>y[1]-x[1]).slice(0,5).map(([pid,w])=>({name:R.names[pid]||'?',w:Math.round(w)}));
    const water=(await this.ctx.storage.get('water'))||'lake',hatch=R.k==='hatch';
    this.bcast({t:'raidend',win,name:R.name,k:R.k||'',hits:Object.keys(R.hits),top,reward:!win?0:hatch?(HATCH_PAY[water]||8000)*Math.max(1,Math.min(4,Object.keys(R.hits).length)):Math.round(R.max*20)});
    if(R.dc&&this.env.DB){
      try{await dcEdit(this.env.DB,'raids',R.dc,{content:'',embeds:[{color:win?0x3fb950:0x8b949e,title:hatch?`${win?'🏆 The Hatch King rose':'🌫️ The hatch thinned out'} at ${WATER_N[water]||water}`:`${win?'🏆 Won':'🌊 Got away'}: ${R.name} on ${WATER_N[water]||water}`,description:hatch?(win?`${Object.keys(R.hits).length} anglers fished it to the end.${top.length?' Most fish: '+top.slice(0,3).map(x=>`**${x.name}** (${x.w})`).join(', ')+'.':''}`:'Not enough fish this time. Another hatch could come off any minute.'):win?`${Object.keys(R.hits).length} anglers landed it.${top.length?' Top haulers: '+top.slice(0,3).map(x=>`**${x.name}** (${x.w} lb)`).join(', ')+'.':''}`:`It escaped this time. The next raid could start any minute.`}]})}catch(e){}}
    await this.maybeRaid()}
}

// ==PUSH ALERTS== Web Push (RFC 8291 aes128gcm + VAPID). The signing key is made once by the server and kept in D1,
// so there is nothing secret to paste anywhere. Alerts: timed (crops ready, fruit ripe) via the cron, and social (likes, guestbook, visits, texts).
const b64u=buf=>{let s='';const a=new Uint8Array(buf);for(let i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const ub64=s=>{s=String(s).replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const t=atob(s),a=new Uint8Array(t.length);for(let i=0;i<t.length;i++)a[i]=t.charCodeAt(i);return a};
const cat=(...a)=>{const n=a.reduce((s,x)=>s+x.length,0),o=new Uint8Array(n);let i=0;for(const x of a){o.set(x,i);i+=x.length}return o};
const enc=new TextEncoder();
let VAPID=null;
async function vapid(db){if(VAPID)return VAPID;
  let r=await db.prepare("SELECT v FROM kvc WHERE k='vapid'").first();
  if(!r){const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);const jwk=await crypto.subtle.exportKey('jwk',kp.privateKey);
    await db.prepare("INSERT OR IGNORE INTO kvc(k,v,ts) VALUES('vapid',?,?)").bind(JSON.stringify(jwk),9e15).run();r=await db.prepare("SELECT v FROM kvc WHERE k='vapid'").first()}
  const jwk=JSON.parse(r.v),priv=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const pub=cat(new Uint8Array([4]),ub64(jwk.x),ub64(jwk.y));VAPID={priv,pub,pubB64:b64u(pub)};return VAPID}
async function hkdf(salt,ikm,info,len){const k=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,len*8))}
// Encrypts one message for one browser subscription ({endpoint, keys:{p256dh, auth}}). Exported for the tests.
async function pushEncrypt(sub,payload){const ua=ub64(sub.keys.p256dh),auth=ub64(sub.keys.auth);
  const eph=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),asPub=new Uint8Array(await crypto.subtle.exportKey('raw',eph.publicKey));
  const uaKey=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]),shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:uaKey},eph.privateKey,256));
  const ikm=await hkdf(auth,shared,cat(enc.encode('WebPush: info\0'),ua,asPub),32),salt=crypto.getRandomValues(new Uint8Array(16));
  const cek=await hkdf(salt,ikm,enc.encode('Content-Encoding: aes128gcm\0'),16),nonce=await hkdf(salt,ikm,enc.encode('Content-Encoding: nonce\0'),12);
  const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,cat(enc.encode(payload),new Uint8Array([2]))));
  const rs=new Uint8Array([0,0,16,0]);return cat(salt,rs,new Uint8Array([asPub.length]),asPub,ct)}
async function vapidJwt(db,endpoint){const V=await vapid(db),aud=new URL(endpoint).origin,h=b64u(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'}))),c=b64u(enc.encode(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+12*3600,sub:'https://lanternlake.app'})));
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},V.priv,enc.encode(h+'.'+c));return {jwt:h+'.'+c+'.'+b64u(sig),k:V.pubB64}}
// Sends to every device a player has subscribed, if they want this kind of alert and aren't playing right now.
async function pushTo(db,pid,kind,msg,opts){try{const rows=(await db.prepare('SELECT endpoint,sub,prefs FROM pushsub WHERE pid=?').bind(pid).all()).results||[];if(!rows.length)return 0;
  if(!(opts&&opts.evenOnline)){const p=await db.prepare('SELECT seen FROM players WHERE id=?').bind(pid).first();if(p&&Date.now()-(p.seen||0)<150000)return 0}
  let n=0;for(const r of rows){let pr={};try{pr=JSON.parse(r.prefs||'{}')}catch(e){}if(pr[kind]===false)continue;let sub;try{sub=JSON.parse(r.sub)}catch(e){continue}
    try{const body=await pushEncrypt(sub,JSON.stringify(msg)),{jwt,k}=await vapidJwt(db,sub.endpoint);
      const res=await fetch(sub.endpoint,{method:'POST',headers:{'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'86400',Urgency:'normal',Topic:String(msg.tag||kind).replace(/[^A-Za-z0-9_-]/g,'').slice(0,32)||'ll',Authorization:`vapid t=${jwt}, k=${k}`},body});
      if(res.status===404||res.status===410)await db.prepare('DELETE FROM pushsub WHERE endpoint=?').bind(r.endpoint).run();else if(res.ok)n++}catch(e){}}
  return n}catch(e){return 0}}
async function pushRoutes(p,db,me,b,now){
  if(p==='push/key'){const V=await vapid(db);return json({key:V.pubB64})}
  if(p==='push/sub'){const s=b.sub;if(!s||typeof s.endpoint!=='string'||!/^https:\/\//.test(s.endpoint)||s.endpoint.length>800||!s.keys||typeof s.keys.p256dh!=='string'||typeof s.keys.auth!=='string')return json({error:'bad-sub'},400);
    const prefs={};for(const k of ['garden','yard','texts','weather'])prefs[k]=!(b.prefs&&b.prefs[k]===false);
    const cnt=await db.prepare('SELECT COUNT(*) AS c FROM pushsub WHERE pid=?').bind(me.id).first();if((cnt.c|0)>=5)await db.prepare('DELETE FROM pushsub WHERE pid=? AND endpoint IN (SELECT endpoint FROM pushsub WHERE pid=? ORDER BY ts LIMIT 1)').bind(me.id,me.id).run();
    await db.prepare('INSERT INTO pushsub(endpoint,pid,sub,prefs,ts) VALUES(?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET pid=excluded.pid,sub=excluded.sub,prefs=excluded.prefs,ts=excluded.ts').bind(s.endpoint,me.id,JSON.stringify({endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}),JSON.stringify(prefs),now).run();return json({ok:true})}
  if(p==='push/unsub'){await db.prepare('DELETE FROM pushsub WHERE pid=? AND endpoint=?').bind(me.id,String(b.endpoint||'')).run();return json({ok:true})}
  if(p==='push/test'){const n=await pushTo(db,me.id,'test',{title:'Lantern Lake',body:'Alerts are on. We’ll let you know when something needs you. 🎣',tag:'test'},{evenOnline:true});return json({ok:true,sent:n})}
  return null}
// Timed alerts the game schedules for itself (crops ready, fruit ripe). Replaces that kind's previous alert.
async function pushSchedule(db,pid,list){if(!Array.isArray(list))return;const has=await db.prepare('SELECT 1 FROM pushsub WHERE pid=? LIMIT 1').bind(pid).first();if(!has)return;
  for(const a of list.slice(0,8)){const k=a&&PUSHQ_MSG[a.k]?a.k:null;if(!k)continue;await db.prepare('DELETE FROM pushq WHERE pid=? AND k=?').bind(pid,k).run();
    const due=+a.due;if(isFinite(due)&&due>Date.now()&&due<Date.now()+7*864e5)await db.prepare('INSERT INTO pushq(pid,k,due) VALUES(?,?,?)').bind(pid,k,Math.round(due)).run()}}
const PUSHQ_MSG={crop:{title:'🌱 Your garden is ready',body:'Your crops are ready to harvest.',kind:'garden'},fruit:{title:'🍎 Fruit is ripe',body:'Your trees are full of fruit. Come pick it!',kind:'garden'},
  'wx:storm':{title:'⛈️ A thunderstorm is rolling in',body:'Storm fish are about to bite. It only lasts about 12 minutes.',kind:'weather'},'wx:snow':{title:'❄️ Snow is starting',body:'Snow fish are about to bite. It only lasts about 12 minutes.',kind:'weather'},
  'wx:fog':{title:'🌫️ Fog is settling in',body:'Fog fish are about to bite. It only lasts about 12 minutes.',kind:'weather'},'wx:rain':{title:'🌧️ Rain is on the way',body:'Rain fish are about to bite.',kind:'weather'}};
async function pushCron(env){const db=env.DB;if(!db)return;await init(db);const now=Date.now();
  const due=(await db.prepare('SELECT rowid AS id,pid,k FROM pushq WHERE due<=? LIMIT 300').bind(now+5*60000).all()).results||[];
  for(const d of due){await db.prepare('DELETE FROM pushq WHERE rowid=?').bind(d.id).run();const M=PUSHQ_MSG[d.k];if(M)await pushTo(db,d.pid,M.kind,{title:M.title,body:M.body,tag:d.k})}}

// ==OPEN HOUSE== A host opens their yard; anyone on their lake can join (up to 8 guests). One live room per host.
const HOUSE_CAP=8,HOUSE_TTL=150000,SAYS=16;
async function blockedEither(db,a,b){const r=await db.prepare('SELECT 1 FROM blocks WHERE (a=? AND b=?) OR (a=? AND b=?) LIMIT 1').bind(a,b,b,a).first();return !!r}
async function houseRoute(req,env,url,db){
  if((req.headers.get('Upgrade')||'').toLowerCase()!=='websocket')return json({error:'expected-websocket'},426);
  if(!env.YARD)return json({error:'no-live'},503);
  const q=url.searchParams,me=await auth(db,{id:q.get('id')||'',key:q.get('key')||''}),host=String(q.get('host')||'');
  const h=await db.prepare('SELECT pid,ts FROM houses WHERE pid=?').bind(host).first();
  if(host!==me.id){if(!h||Date.now()-h.ts>HOUSE_TTL)return json({error:'closed'},404);if(!(await canSee(db,me,host)))return json({error:'private'},403);if(await blockedEither(db,me.id,host))return json({error:'blocked'},403)}
  const fw=new URL('https://yard/ws');fw.searchParams.set('pid',me.id);fw.searchParams.set('name',me.name);fw.searchParams.set('host',host);
  for(const k of ['wear','g','pet'])fw.searchParams.set(k,String(q.get(k)||'').slice(0,120));fw.searchParams.set('pr',String(prOf(me)));
  return env.YARD.get(env.YARD.idFromName('house:'+host)).fetch(new Request(fw.toString(),{headers:req.headers}))}
// Lantern Harbor: the shared town. Rooms hold up to 30 anglers; the client tries room 1, then 2, and so on.
async function townRoute(req,env,url,db){
  if((req.headers.get('Upgrade')||'').toLowerCase()!=='websocket')return json({error:'expected-websocket'},426);
  if(!env.YARD)return json({error:'no-live'},503);
  const q=url.searchParams,me=await auth(db,{id:q.get('id')||'',key:q.get('key')||''}),room=Math.max(1,Math.min(20,parseInt(q.get('room')||'1',10)||1));
  const fw=new URL('https://yard/ws');fw.searchParams.set('pid',me.id);fw.searchParams.set('name',me.name);fw.searchParams.set('host','town'+room);
  for(const k of ['wear','g','pet'])fw.searchParams.set(k,String(q.get(k)||'').slice(0,120));fw.searchParams.set('pr',String(prOf(me)));
  return env.YARD.get(env.YARD.idFromName('town:'+room)).fetch(new Request(fw.toString(),{headers:req.headers}))}
export class YardRoom{
  constructor(ctx,env){this.ctx=ctx;this.env=env;try{ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))}catch(e){}}
  socks(except){return this.ctx.getWebSockets().filter(w=>w!==except)}
  att(w){try{return w.deserializeAttachment()}catch(e){return null}}
  bcast(o,except){const m=JSON.stringify(o);for(const w of this.socks(except)){try{w.send(m)}catch(e){}}}
  async count(){const host=await this.ctx.storage.get('host');if(!host||!this.env.DB||String(host).startsWith('town'))return;const n=this.socks().map(w=>this.att(w)).filter(a=>a&&!a.host).length;try{await this.env.DB.prepare('UPDATE houses SET n=? WHERE pid=?').bind(n,host).run()}catch(e){}}
  async fetch(req){const q=new URL(req.url).searchParams,host=q.get('host'),pid=q.get('pid'),town=String(host).startsWith('town'),isHost=!town&&pid===host;await this.ctx.storage.put('host',host);
    const bans=(await this.ctx.storage.get('bans'))||{};if(!isHost&&bans[pid]&&bans[pid]>Date.now())return new Response(JSON.stringify({error:'removed'}),{status:403});
    for(const w of this.socks()){const a=this.att(w);if(a&&a.pid===pid){try{w.close(4000,'replaced')}catch(e){}}}
    const guests=this.socks().map(w=>this.att(w)).filter(a=>a&&!a.host&&a.pid!==pid).length;if(!isHost&&guests>=(town?30:HOUSE_CAP))return new Response(JSON.stringify({error:'full'}),{status:409});
    let pet=null;try{const p=JSON.parse(q.get('pet')||'null');if(p&&typeof p.k==='string')pet={k:String(p.k).slice(0,8),coat:p.coat|0,acc:String(p.acc||'').slice(0,8),name:String(p.name||'').slice(0,16)}}catch(e){}
    const me={pid,name:String(q.get('name')||'').slice(0,20),host:isHost,cid:Math.random().toString(36).slice(2,8),wear:String(q.get('wear')||'').slice(0,8),g:q.get('g')==='f'?'f':'m',pet,pr:Math.max(0,Math.min(10,q.get('pr')|0)),x:town?160:isHost?null:140,y:town?440:246,f:-1,at:Date.now(),town,z:''};
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];this.ctx.acceptWebSocket(server);server.serializeAttachment(me);
    const reqs=town?((await this.ctx.storage.get('reqs'))||[]):undefined;server.send(JSON.stringify({t:'hello',me:me.cid,peers:this.socks(server).map(w=>this.att(w)).filter(a=>a&&a.pid!==pid),reqs}));
    this.bcast({t:'join',p:me},server);await this.count();return new Response(null,{status:101,webSocket:client})}
  async webSocketMessage(ws,msg){if(typeof msg!=='string'||msg.length>500)return;let o;try{o=JSON.parse(msg)}catch(e){return}const a=this.att(ws);if(!a)return;
    if(o.t==='mv'){const now=Date.now();if(a.lt&&now-a.lt<120&&!(a.town&&String(o.z||'')!==(a.z||'')))return;a.lt=now;a.x=a.town?Math.max(0,Math.min(2900,+o.x||0)):Math.max(-830,Math.min(400,+o.x||0));a.y=a.town?Math.max(380,Math.min(490,+o.y||0)):Math.max(230,Math.min(400,+o.y||0));a.f=o.f<0?-1:1;if(a.town)a.z=/^[a-z]{0,10}$/.test(String(o.z||''))?String(o.z||''):'';ws.serializeAttachment(a);const mv={t:'mv',cid:a.cid,x:a.x,y:a.y,f:a.f,m:o.m?1:0};if(a.town)mv.z=a.z;this.bcast(mv,ws)}
    else if(o.t==='req'&&a.town){const now=Date.now();if(a.rq&&now-a.rq<55000)return;const i=o.i|0,j=o.j|0;if(i<0||i>=12||j<0||j>=10)return;a.rq=now;ws.serializeAttachment(a);let toName='';if(o.to){const t=this.socks().map(x=>this.att(x)).find(x=>x&&x.cid===String(o.to));if(t)toName=t.name}
      const r={t:'req',name:a.name,toName,i,j,ts:now};const L=((await this.ctx.storage.get('reqs'))||[]).concat([r]).slice(-5);await this.ctx.storage.put('reqs',L);this.bcast(r)}
    else if(o.t==='emo'){const e=o.e|0;if(e>=0&&e<12)this.bcast({t:'emo',cid:a.cid,e},ws)}
    else if(o.t==='say'){const i=o.i|0;const now=Date.now();if(a.st&&now-a.st<1500)return;a.st=now;ws.serializeAttachment(a);if(i>=0&&i<SAYS)this.bcast({t:'say',cid:a.cid,i},ws)}
    else if(o.t==='game'){const g=o.g&&typeof o.g==='object'?o.g:null;if(!g)return;const out={k:String(g.k||'').slice(0,10)};for(const k of ['sx','sy','ex','ey','h','dur','i','on','score'])if(isFinite(g[k]))out[k]=+g[k];if(typeof g.col==='string')out.col=g.col.slice(0,9);if(g.hoop)out.hoop=1;if(typeof g.msg==='string')out.msg=g.msg.slice(0,30);this.bcast({t:'game',cid:a.cid,g:out},ws)}
    else if(o.t==='kick'&&a.host){const bans=(await this.ctx.storage.get('bans'))||{},now=Date.now();for(const k in bans)if(bans[k]<now)delete bans[k];
      for(const w of this.socks()){const b=this.att(w);if(b&&b.cid===o.cid&&!b.host){bans[b.pid]=now+864e5;try{w.send(JSON.stringify({t:'removed'}))}catch(e){}try{w.close(4001,'removed')}catch(e){}this.bcast({t:'leave',cid:b.cid},w)}}
      await this.ctx.storage.put('bans',bans);await this.count()}
    else if(o.t==='close'&&a.host){this.bcast({t:'closed'},ws);for(const w of this.socks(ws)){try{w.close(4002,'closed')}catch(e){}}}}
  async webSocketClose(ws){await this.left(ws)}
  async webSocketError(ws){await this.left(ws)}
  async left(ws){const a=this.att(ws);try{ws.close(1000,'bye')}catch(e){}if(a){this.bcast({t:'leave',cid:a.cid},ws);if(a.host)this.bcast({t:'hostaway'},ws)}await this.count()}}
async function houseRoutes(p,db,me,b,now,ctx){
  if(p==='house/open'){await db.prepare('INSERT INTO houses(pid,name,ts,n) VALUES(?,?,?,0) ON CONFLICT(pid) DO UPDATE SET name=excluded.name,ts=excluded.ts').bind(me.id,me.name,now).run();return json({ok:true})}
  if(p==='house/close'){await db.prepare('DELETE FROM houses WHERE pid=?').bind(me.id).run();return json({ok:true})}
  if(p==='house/list'){const r=await db.prepare(`SELECT h.pid,h.name,h.n FROM houses h JOIN players pl ON pl.id=h.pid WHERE h.ts>? AND h.pid<>? AND (COALESCE(pl.pub,1)=1 OR EXISTS(SELECT 1 FROM members m1 JOIN members m2 ON m1.code=m2.code WHERE m1.pid=? AND m2.pid=h.pid))
      AND NOT EXISTS(SELECT 1 FROM blocks WHERE (a=? AND b=h.pid) OR (a=h.pid AND b=?)) ORDER BY h.n DESC,h.ts DESC LIMIT 20`).bind(now-HOUSE_TTL,me.id,me.id,me.id,me.id).all();
    if(Math.random()<.05)await db.prepare('DELETE FROM houses WHERE ts<?').bind(now-36e5).run();return json({houses:r.results||[]})}
  if(p==='house/invite'){const h=await db.prepare('SELECT ts FROM houses WHERE pid=?').bind(me.id).first();if(!h||now-h.ts>HOUSE_TTL)return json({error:'closed'},409);
    const to=[...new Set((Array.isArray(b.to)?b.to:[]).map(String))].filter(x=>x!==me.id).slice(0,10);let n=0;
    for(const t of to){if(!(await canSee(db,me,t))||(await blockedEither(db,me.id,t)))continue;const k='inv:'+me.id+':'+t,o=await db.prepare('SELECT ts FROM kvc WHERE k=?').bind(k).first();if(o&&now-o.ts<10*60000)continue;
      await db.prepare('INSERT INTO kvc(k,v,ts) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET ts=excluded.ts').bind(k,'1',now).run();await db.prepare('INSERT INTO invites(to_pid,from_pid,from_name,ts) VALUES(?,?,?,?)').bind(t,me.id,me.name,now).run();n++;
      const job=pushTo(db,t,'yard',{title:'🏡 You’re invited over!',body:`${me.name} opened their house. Come hang out!`,tag:'inv-'+me.id},{evenOnline:false});if(ctx)ctx.waitUntil(job);else await job}
    return json({ok:true,sent:n})}
  // block / report
  if(p==='block/add'){const t=String(b.pid||'');if(!t||t===me.id)return json({error:'bad'},400);await db.prepare('INSERT OR IGNORE INTO blocks(a,b,ts) VALUES(?,?,?)').bind(me.id,t,now).run();return json({ok:true})}
  if(p==='block/del'){await db.prepare('DELETE FROM blocks WHERE a=? AND b=?').bind(me.id,String(b.pid||'')).run();return json({ok:true})}
  if(p==='block/list'){const r=await db.prepare('SELECT bl.b AS pid,pl.name FROM blocks bl LEFT JOIN players pl ON pl.id=bl.b WHERE bl.a=? ORDER BY bl.ts DESC LIMIT 200').bind(me.id).all();return json({blocked:r.results||[]})}
  if(p==='report'){const t=String(b.pid||'');const pl=await db.prepare('SELECT id,name FROM players WHERE id=?').bind(t).first();if(!pl||t===me.id)return json({error:'bad'},400);
    const recent=await db.prepare('SELECT COUNT(*) AS c FROM reports WHERE from_pid=? AND ts>?').bind(me.id,now-864e5).first();if((recent.c|0)>=10)return json({error:'slow-down'},429);
    await db.prepare('INSERT INTO reports(from_pid,from_name,to_pid,to_name,reason,where_,ts) VALUES(?,?,?,?,?,?,?)').bind(me.id,me.name,pl.id,pl.name,clean(b.reason,200),clean(b.where,20),now).run();return json({ok:true})}
  return null}

async function route(req,env,url,ctx){
  const db=env.DB,p=url.pathname.replace(/^\/api\//,''),now=Date.now();
  if(p==='ping')return json({ok:true,week:weekKey(),v:7,live:!!env.LAKE});
  if(p==='live')return liveRoute(req,env,url,db);
  if(p==='town')return townRoute(req,env,url,db);
  if(p==='house')return houseRoute(req,env,url,db);
  if(p==='hdroad'&&req.method==='GET')return json(await hdRoadState(db,null,null,now,f=>{if(ctx)ctx.waitUntil(f());else return f()}));
  // Radio app: look up a Spotify track's name (public oEmbed, no key), cached for 30 days.
  if(p==='spname'){const id=String(url.searchParams.get('id')||''),k=String(url.searchParams.get('k')||'track');
    if(!/^[A-Za-z0-9]{22}$/.test(id)||!['track','episode'].includes(k))return json({error:'bad-id'},400);
    const r=await cached(db,'sp:'+k+':'+id,30*864e5,async()=>{try{const x=await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/${k}/${id}`,{headers:{'user-agent':'LanternLake/1.0'}});if(!x.ok)return {title:''};const j=await x.json();return {title:String(j.title||'').slice(0,120)}}catch(e){return {title:''}}});
    return json(r)}
  if(req.method!=='POST')return json({error:'not-found'},404);
  const b=await body(req);
  if(p==='hello'){
    const name=clean(b.name,16);
    if(!NAME_RE.test(name))return json({error:'bad-name'},400);
    const taken=await db.prepare('SELECT id FROM players WHERE lname=?').bind(name.toLowerCase()).first();
    if(taken)return json({error:'name-taken'},409);
    const id=rid(12),key=rid(16),pub=b.pub===false?0:1;
    await db.prepare('INSERT INTO players(id,key,name,lname,seen,created,pub) VALUES(?,?,?,?,?,?,?)').bind(id,key,name,name.toLowerCase(),now,now,pub).run();
    return json({id,key,name});
  }
  // Site move tracker: each copy of the game says once a day which address it runs on (random device id only, no account).
  if(p==='hostping'){const dev=clean(b.dev,16);if(dev.length<4)return json({error:'bad-request'},400);
    await db.prepare('INSERT INTO hostping(dev,host,ts) VALUES(?,?,?) ON CONFLICT(dev) DO UPDATE SET host=excluded.host,ts=excluded.ts').bind(dev+'@'+clean(url.hostname,40),clean(url.hostname,40),now).run();
    if(Math.random()<.02)await db.prepare('DELETE FROM hostping WHERE ts<?').bind(now-60*864e5).run();
    return json({ok:true})}
  // Save transfer: a short one-time code that holds a save for 30 minutes. No account needed.
  if(p==='xfer/put'){
    const d=String(b.data||'');if(d.length<20||d.length>MAX_SAVE)return json({error:'bad-save'},400);
    await db.prepare('DELETE FROM xfer WHERE exp<?').bind(now).run();
    let code=xcode();for(let i=0;i<5&&await db.prepare('SELECT 1 FROM xfer WHERE code=?').bind(code).first();i++)code=xcode();
    await db.prepare('INSERT OR REPLACE INTO xfer(code,data,exp) VALUES(?,?,?)').bind(code,d,now+XFER_MS).run();
    return json({code,exp:now+XFER_MS});
  }
  if(p==='xfer/get'){
    const code=String(b.code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(code.length!==6)return json({error:'bad-code'},400);
    const r=await db.prepare('SELECT data,exp FROM xfer WHERE code=?').bind(code).first();
    if(!r||r.exp<now)return json({error:'no-code'},404);
    await db.prepare('DELETE FROM xfer WHERE code=?').bind(code).run();
    return json({data:r.data});
  }
  if(p==='bug')return bugRoute(db,b,now);
  if(p==='login')return pinRoute(req,db,b,now);
  const me=await auth(db,b);
  // Being signed in on a device proves it's you, so setting a new PIN never needs the old one.
  if(p==='pin/set'){const pin=String(b.pin||'');if(!PIN_RE.test(pin))return json({error:'bad-pin-format'},400);
    if(/^(\d)\1{5}$/.test(pin)||'0123456789'.includes(pin)||'9876543210'.includes(pin))return json({error:'pin-too-easy'},400);
    await db.prepare('UPDATE players SET pin=? WHERE id=?').bind(await pinMake(pin),me.id).run();return json({ok:true})}
  if(p==='pin/clear'){await db.prepare('UPDATE players SET pin=NULL WHERE id=?').bind(me.id).run();return json({ok:true})}
  if(p==='museum/list'){const list=await cached(db,'mus:list',60000,async()=>(await db.prepare('SELECT slot,fish,v,pid,name,w,ts FROM museum').all()).results);return json({list,ver:await musVer(db)})}
  if(p==='museum/donate'){const fish=String(b.fish||''),v=String(b.v||''),w=+b.w,info=MUS_W[fish],fname=clean(b.name,40)||fish;
    if(!info||!MUS_V.includes(v)||(fish==='lakebeast'&&v))return json({error:'bad-fish'},400);
    if(!(w>0)||w>info[0]*(v==='giant'?1.65:2.05))return json({error:'bad-weight'},400);
    if((me.pub??1)===0)return json({error:'private'},403);
    const day=await db.prepare('SELECT COUNT(*) AS c FROM museum WHERE pid=? AND ts>?').bind(me.id,now-864e5).first();if((day.c|0)>=60)return json({error:'slow-down'},429);
    const slot=fish+'|'+v,prev=await db.prepare('SELECT pid,name,w FROM museum WHERE slot=?').bind(slot).first();
    if(prev&&!(w>prev.w))return json({error:'beaten',cur:prev},409);
    const r=await db.prepare('INSERT INTO museum(slot,fish,v,pid,name,w,ts) VALUES(?,?,?,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET pid=excluded.pid,name=excluded.name,w=excluded.w,ts=excluded.ts WHERE excluded.w>museum.w').bind(slot,fish,v,me.id,me.name,w,now).run();
    if(!(r.meta&&r.meta.changes>0))return json({error:'beaten'},409);
    const st=[db.prepare("INSERT INTO kvc(k,v,ts) VALUES('mus:v',?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,ts=excluded.ts").bind(String(now),now),db.prepare("DELETE FROM kvc WHERE k='mus:list'")];
    if(prev&&prev.pid!==me.id)st.push(db.prepare('INSERT INTO mnote(pid,body,ts) VALUES(?,?,?)').bind(prev.pid,`${me.name} took your ${v?VAR_N[v]+' ':''}${fname} plaque with a ${w.toFixed(2)} lb catch (yours was ${(+prev.w).toFixed(2)} lb). Catch a bigger one to win it back!`,now));
    if(Math.random()<.05)st.push(db.prepare('DELETE FROM mnote WHERE ts<?').bind(now-14*864e5));
    await db.batch(st);
    if(ctx)ctx.waitUntil((async()=>{const c=await dcCfg(db);await dcPost(db,'catches',{embeds:[{color:0xc9a227,title:`🏛️ New museum plaque by ${me.name}`,description:`**${v?VAR_N[v]+' ':''}${fname}**: ${w.toFixed(2)} lb${prev?` (beat ${prev.name}'s ${(+prev.w).toFixed(2)} lb)`:' (first one!)'}`+dcLink(c)}]})})());
    return json({ok:true,prev:prev?{name:prev.name,w:prev.w,mine:prev.pid===me.id}:null})}
  // Arcade high scores: weekly boards for Bobber Toss, Whack-a-Gar and Pinball (higher is better) and a daily board for
  // Putt of the Day (fewest strokes, everyone plays the same hole). Last week's #1 on each board earns a trophy in their game.
  if(p.startsWith('arcade/')){const G={toss:[1,1000],gar:[1,300],pin:[1,5e6],putt:[1,7]},utc=new Date(now).toISOString().slice(0,10),keyOf=g=>g==='putt'?'d:'+utc:weekKey();
    const topOf=async(k,g)=>(await db.prepare(`SELECT pid,name,s FROM arc WHERE k=? AND g=? ORDER BY s ${g==='putt'?'ASC':'DESC'},ts ASC LIMIT 10`).bind(k,g).all()).results;
    if(p==='arcade/score'){const g=String(b.g||''),lim=G[g],sc=Math.round(+b.s);if(!lim||!(sc>=lim[0]&&sc<=lim[1]))return json({error:'bad-score'},400);const k=keyOf(g);
      const prev=(await topOf(k,g))[0];
      await db.prepare(`INSERT INTO arc(k,g,pid,name,s,ts) VALUES(?,?,?,?,?,?) ON CONFLICT(k,g,pid) DO UPDATE SET s=excluded.s,ts=excluded.ts,name=excluded.name WHERE excluded.s${g==='putt'?'<':'>'}arc.s`).bind(k,g,me.id,me.name,sc,now).run();
      const better=g==='putt'?'<':'>',rank=1+((await db.prepare(`SELECT COUNT(*) AS c FROM arc WHERE k=? AND g=? AND s${better}?`).bind(k,g,sc).first()).c|0);
      const record=g!=='putt'&&rank===1&&(!prev||(prev.pid!==me.id&&sc>prev.s));
      if(record&&ctx)ctx.waitUntil((async()=>{const c=await dcCfg(db),nm={toss:'Bobber Toss',gar:'Whack-a-Gar',pin:'Pinball'}[g];await dcPost(db,'catches',{embeds:[{color:0xff3ad8,title:`🕹️ New ${nm} record by ${me.name}`,description:`**${sc.toLocaleString('en-US')}** points at the Lantern Pier Arcade${prev?` (beat ${prev.name}'s ${Number(prev.s).toLocaleString('en-US')})`:''}`+dcLink(c)}]})})());
      return json({ok:true,rank,record})}
    if(p==='arcade/top'){const g=String(b.g||'');if(!G[g])return json({error:'bad-game'},400);const k=keyOf(g),top=await topOf(k,g);
      const mine=await db.prepare('SELECT s FROM arc WHERE k=? AND g=? AND pid=?').bind(k,g,me.id).first();let rank=null;
      if(mine)rank=1+((await db.prepare(`SELECT COUNT(*) AS c FROM arc WHERE k=? AND g=? AND s${g==='putt'?'<':'>'}?`).bind(k,g,mine.s).first()).c|0);
      return json({top,me:mine?{s:mine.s,rank}:null,key:k})}
    if(p==='arcade/champs'){const lw=String(+weekKey()-1),out={};for(const g of ['toss','gar','pin']){const t=(await topOf(lw,g))[0];if(t)out[g]={pid:t.pid,name:t.name,s:t.s,wk:lw}}return json({champs:out})}
    return json({error:'not-found'},404)}
  {const pr=await pushRoutes(p,db,me,b,now);if(pr)return pr}
  {const hr=await houseRoutes(p,db,me,b,now,ctx);if(hr)return hr}
  {const xr=await extraRoutes(p,db,me,b,now,url,ctx);if(xr)return xr}
  // One session at a time: pressing Play claims the session; saves and syncs from any older session are refused with 'taken'.
  if(p==='sess/claim'){const sid=clean(b.sid,16);if(sid.length<6)return json({error:'bad-request'},400);
    await db.prepare('INSERT INTO sess(pid,sid,kind,ts) VALUES(?,?,?,?) ON CONFLICT(pid) DO UPDATE SET sid=excluded.sid,kind=excluded.kind,ts=excluded.ts').bind(me.id,sid,clean(b.kind,12),now).run();
    return json({ok:true})}
  if(b.sid&&(p==='sync'||p==='cloud/put')){const cur=await db.prepare('SELECT sid,kind,ts FROM sess WHERE pid=?').bind(me.id).first();
    if(cur&&cur.sid!==clean(b.sid,16))return json({error:'taken',kind:cur.kind,ts:cur.ts},409)}
  // Cloud save: the latest copy of this player's game, so their devices stay in sync.
  if(p==='cloud/put'){
    const d=String(b.data||'');if(d.length<20||d.length>MAX_SAVE)return json({error:'bad-save'},400);
    const ts=Math.min(now+60000,Number(b.ts)||now),dev=clean(b.dev,16);
    const fish=b.fish==null?null:Math.max(0,Math.floor(+b.fish||0)),sp=b.sp==null?null:Math.max(0,Math.floor(+b.sp||0));
    const cur=await db.prepare('SELECT ts,dev,kind,day,coins,up,fish,sp FROM cloud WHERE pid=?').bind(me.id).first();
    // Safety net: never let a device overwrite a newer save from another device it hasn't seen yet.
    // 'base' is the cloud version (server 'up' time) this device last uploaded or loaded.
    if(b.base!=null&&cur&&cur.dev!==dev&&(Number(cur.up)||0)>(Number(b.base)||0))return json({error:'stale',ts:cur.ts,dev:cur.dev,kind:cur.kind,day:cur.day,coins:cur.coins,up:cur.up,fish:cur.fish,sp:cur.sp},409);
    // Downgrade guard: a save with far less progress can't replace this one unless the player confirmed it.
    if(cur&&!b.force&&fish!=null&&cur.fish!=null&&cur.fish>=200&&(fish<cur.fish*.5||(cur.sp!=null&&sp!=null&&sp<cur.sp-10)))
      return json({error:'downgrade',ts:cur.ts,dev:cur.dev,kind:cur.kind,day:cur.day,coins:cur.coins,up:cur.up,fish:cur.fish,sp:cur.sp},409);
    // Save history: keep the old copy when a different device takes over, when progress drops, or about once an hour.
    const st=[];
    if(cur){const last=await db.prepare('SELECT MAX(saved) AS s FROM cloudhist WHERE pid=?').bind(me.id).first();
      if(b.force||cur.dev!==dev||(fish!=null&&cur.fish!=null&&fish<cur.fish*.9)||now-(Number(last&&last.s)||0)>=36e5){
        st.push(db.prepare('INSERT INTO cloudhist(pid,data,ts,dev,kind,day,coins,fish,sp,saved) SELECT pid,data,ts,dev,kind,day,coins,fish,sp,? FROM cloud WHERE pid=?').bind(now,me.id));
        // keep the 7 newest plus the one with the most fish
        st.push(db.prepare('DELETE FROM cloudhist WHERE pid=? AND id NOT IN (SELECT id FROM cloudhist WHERE pid=? ORDER BY id DESC LIMIT 7) AND id NOT IN (SELECT id FROM cloudhist WHERE pid=? ORDER BY COALESCE(fish,0) DESC,id DESC LIMIT 1)').bind(me.id,me.id,me.id))}}
    st.push(db.prepare('INSERT INTO cloud(pid,data,ts,dev,kind,day,coins,up,fish,sp) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(pid) DO UPDATE SET data=excluded.data,ts=excluded.ts,dev=excluded.dev,kind=excluded.kind,day=excluded.day,coins=excluded.coins,up=excluded.up,fish=excluded.fish,sp=excluded.sp')
      .bind(me.id,d,ts,dev,clean(b.kind,12),Number(b.day)|0,Number(b.coins)||0,now,fish,sp));
    await db.batch(st);
    return json({ok:true,ts,up:now});
  }
  // Earlier saves: the player's own save history, newest first.
  if(p==='cloud/hist'){
    const r=await db.prepare('SELECT id,ts,kind,day,coins,fish,sp,saved FROM cloudhist WHERE pid=? ORDER BY id DESC LIMIT 10').bind(me.id).all();
    return json({list:r.results})}
  if(p==='cloud/histget'){
    const r=await db.prepare('SELECT data,ts,day,coins,fish FROM cloudhist WHERE pid=? AND id=?').bind(me.id,Math.floor(+b.hid||0)).first();
    if(!r)return json({error:'not-found'},404);return json(r)}
  if(p==='cloud/get'){
    const r=await db.prepare('SELECT data,ts,dev,kind,day,coins,up,fish,sp FROM cloud WHERE pid=?').bind(me.id).first();
    if(!r)return json({none:true});
    if(b.meta)return json({ts:r.ts,dev:r.dev,kind:r.kind,day:r.day,coins:r.coins,up:r.up,fish:r.fish,sp:r.sp});
    return json(r);
  }
  if(p==='rename'){
    const name=clean(b.name,16);
    if(!NAME_RE.test(name))return json({error:'bad-name'},400);
    const taken=await db.prepare('SELECT id FROM players WHERE lname=? AND id<>?').bind(name.toLowerCase(),me.id).first();
    if(taken)return json({error:'name-taken'},409);
    await db.batch([db.prepare('UPDATE players SET name=?,lname=? WHERE id=?').bind(name,name.toLowerCase(),me.id),
      db.prepare('UPDATE weekly SET name=? WHERE pid=?').bind(name,me.id)]);
    return json({ok:true,name});
  }
  if(p==='privacy'){await db.prepare('UPDATE players SET pub=? WHERE id=?').bind(b.pub?1:0,me.id).run();return json({ok:true,pub:!!b.pub})}
  if(p==='lake/create'){
    const name=clean(b.name,24);if(!LAKE_RE.test(name))return json({error:'bad-lake-name'},400);
    const mine=await db.prepare('SELECT COUNT(*) AS c FROM members WHERE pid=?').bind(me.id).first();if((mine.c|0)>=MAX_LAKES)return json({error:'too-many-lakes'},400);
    let code='';for(let i=0;i<20;i++){const c=WORDS[rnd(WORDS.length)]+'-'+(10+rnd(90));if(!(await db.prepare('SELECT 1 FROM lakes WHERE code=?').bind(c).first())){code=c;break}}
    if(!code)return json({error:'try-again'},500);
    await db.batch([db.prepare('INSERT INTO lakes(code,name,owner,created) VALUES(?,?,?,?)').bind(code,name,me.id,now),db.prepare('INSERT INTO members(code,pid,joined) VALUES(?,?,?)').bind(code,me.id,now)]);
    return json({ok:true,code,name,lakes:await myLakes(db,me)});
  }
  if(p==='lake/join'){
    const code=clean(b.code,20).toUpperCase().replace(/\s+/g,'');
    const lake=await db.prepare('SELECT code,name FROM lakes WHERE code=?').bind(code).first();if(!lake)return json({error:'no-lake'},404);
    const already=await db.prepare('SELECT 1 FROM members WHERE code=? AND pid=?').bind(code,me.id).first();
    if(!already){
      const mine=await db.prepare('SELECT COUNT(*) AS c FROM members WHERE pid=?').bind(me.id).first();if((mine.c|0)>=MAX_LAKES)return json({error:'too-many-lakes'},400);
      const n=await db.prepare('SELECT COUNT(*) AS c FROM members WHERE code=?').bind(code).first();if((n.c|0)>=MAX_MEMBERS)return json({error:'lake-full'},400);
      await db.prepare('INSERT INTO members(code,pid,joined) VALUES(?,?,?)').bind(code,me.id,now).run();
    }
    return json({ok:true,code:lake.code,name:lake.name,lakes:await myLakes(db,me)});
  }
  if(p==='lake/leave'){
    const code=clean(b.code,20).toUpperCase();
    await db.prepare('DELETE FROM members WHERE code=? AND pid=?').bind(code,me.id).run();
    const left=await db.prepare('SELECT COUNT(*) AS c FROM members WHERE code=?').bind(code).first();
    if(!(left.c|0))await db.prepare('DELETE FROM lakes WHERE code=?').bind(code).run();
    else await db.prepare('UPDATE lakes SET owner=(SELECT pid FROM members WHERE code=? ORDER BY joined LIMIT 1) WHERE code=? AND owner=?').bind(code,code,me.id).run();
    return json({ok:true,lakes:await myLakes(db,me)});
  }
  if(p==='sync'){
    const wk=weekKey(),st=[],gi=[];
    if(Array.isArray(b.alerts)){const al=b.alerts;if(ctx)ctx.waitUntil(pushSchedule(db,me.id,al).catch(()=>{}));else await pushSchedule(db,me.id,al).catch(()=>{})}
    const isBeta=(Number(me.created)||0)<BETA_CUT,isSup=!!me.sup,isAdm=me.lname===OWNER_NAME,so=b.stats&&typeof b.stats==='object'?Object.assign({},b.stats,isBeta?{beta:1}:{},{sup:isSup?1:0,adm:isAdm?1:0}):null;
    const stats=so?JSON.stringify(so).slice(0,4000):me.stats;
    const wkn=String(b.wk)===wk?Math.max(0,Math.min(1e6,b.wkn|0)):0;
    const hasCab=typeof b.cabin==='string'&&b.cabin.length<160000;
    st.push(db.prepare('UPDATE players SET stats=?,wk=?,wkn=?,seen=?,host=?,hts=?'+(hasCab?',cabin=?':'')+' WHERE id=?').bind(...[stats,wk,wkn,now,clean(url.hostname,40),now].concat(hasCab?[b.cabin]:[]),me.id));
    for(const c of (Array.isArray(b.catches)?b.catches:[]).slice(0,20)){
      const w=+c.w;if(!(w>0&&w<5000)||typeof c.fish!=='string')continue;
      st.push(db.prepare('INSERT INTO catches(pid,name,fish,w,v,water,ts) VALUES(?,?,?,?,?,?,?)').bind(me.id,me.name,clean(c.fish,24),w,clean(c.v,10),clean(c.water,10),Math.min(now,+c.ts||now)));
    }
    if(b.best&&typeof b.best==='object')for(const [fish,w0] of Object.entries(b.best).slice(0,120)){
      const w=+w0;if(!(w>0&&w<5000))continue;
      st.push(db.prepare('INSERT INTO pbest(pid,fish,w,ts) VALUES(?,?,?,?) ON CONFLICT(pid,fish) DO UPDATE SET w=excluded.w,ts=excluded.ts WHERE excluded.w>pbest.w').bind(me.id,clean(fish,24),w,now));
      if((me.pub??1)!==0)gi.push(st.length),st.push(db.prepare('INSERT INTO grec(fish,pid,w,ts) VALUES(?,?,?,?) ON CONFLICT(fish) DO UPDATE SET pid=excluded.pid,w=excluded.w,ts=excluded.ts WHERE excluded.w>grec.w').bind(clean(fish,24),me.id,w,now));
    }
    const wb=+b.wkBest;if(String(b.wk)===wk&&wb>0&&wb<5000)st.push(db.prepare('INSERT INTO weekly(week,pid,name,w,ts) VALUES(?,?,?,?,?) ON CONFLICT(week,pid) DO UPDATE SET w=excluded.w,name=excluded.name,ts=excluded.ts WHERE excluded.w>weekly.w').bind(wk,me.id,me.name,wb,now));
    if(Math.random()<.02){st.push(db.prepare('DELETE FROM kvc WHERE ts<? AND k NOT LIKE ?').bind(now-7*864e5,'grec:%'));st.push(db.prepare('DELETE FROM catches WHERE ts<?').bind(now-14*864e5));st.push(db.prepare('DELETE FROM mail WHERE claimed=1 AND ts<?').bind(now-30*864e5))}
    const res=await db.batch(st);
    // a new lake-wide record clears the cached record list so it shows up on the next sync
    if(gi.some(i=>res[i]&&res[i].meta&&res[i].meta.changes>0))try{await db.prepare("DELETE FROM kvc WHERE k='rec:all'").run()}catch(e){}
    {const bestE=Object.entries(b.best||{}).slice(0,120).filter(([,w0])=>{const w=+w0;return w>0&&w<5000});const won=[];let k=0;
      for(const i of gi){const fish=clean(bestE[k]&&bestE[k][0],24);k++;if(res[i]&&res[i].meta&&res[i].meta.changes>0&&DC_FISH[fish])won.push([DC_FISH[fish],+bestE[k-1][1]])}
      if(won.length&&ctx)ctx.waitUntil((async()=>{const c=await dcCfg(db);await dcPost(db,'catches',{embeds:[{color:0xffd05a,title:`🏆 New lake record${won.length>1?'s':''} by ${me.name}`,description:won.slice(0,5).map(([n,w])=>`**${n}**: ${(+w).toFixed(2)} lb`).join('\n')+dcLink(c)}]})})())}
    const X=await syncExtras(db,me,b,now,wk);
    let sc;try{sc=await scopeOf(db,me,b.lake)}catch(e){sc=await scopeOf(db,me,'all')}
    const lw=String(+wk-1);
    const scc=sc.code==='all'?pubScope:sc,k=scKey(sc);
    const [mail,records,comm,top,ltop,lakes]=await Promise.all([
      db.prepare('SELECT id,from_name,kind,item,n,msg,ts FROM mail WHERE to_pid=? AND claimed=0 ORDER BY id LIMIT 30').bind(me.id).all(),
      recordsFor(db,scc),
      cached(db,`comm:${k}:${wk}`,3*MIN,async()=>await db.prepare(`SELECT COALESCE(SUM(wkn),0) AS total,COUNT(*) AS players FROM players WHERE wk=? AND wkn>0 AND id IN ${scc.sql}`).bind(wk,...scc.args).first()),
      cached(db,`wt:${k}:${wk}`,3*MIN,()=>weeklyTop(db,wk,scc)),cached(db,`wt:${k}:${lw}`,60*MIN,()=>weeklyTop(db,lw,scc)),myLakes(db,me)]);
    const players=Math.max(1,comm.players|0);
    return json({...X,week:wk,lake:sc.code,lakes,pub:(me.pub??1)!==0,hasPin:!!me.pin,beta:isBeta,sup:isSup,mail:mail.results,records,
      community:{week:wk,lake:sc.code,total:comm.total|0,players,goal:2000+1500*players},
      weekly:{week:wk,top},lastWeekly:{week:lw,lake:sc.code,top:ltop},next:((+wk+1)*7-3)*864e5});
  }
  if(p==='players'){
    const sc=await scopeOf(db,me,b.lake),scc=sc.code==='all'?pubScope:sc;
    const rows=await cached(db,'pl:'+scKey(sc),2*MIN,async()=>(await db.prepare(`SELECT id,name,stats,seen FROM players WHERE stats IS NOT NULL AND id IN ${scc.sql} ORDER BY seen DESC LIMIT 300`).bind(...scc.args).all()).results);
    if(!rows.some(x=>x.id===me.id)&&me.stats)rows.unshift({id:me.id,name:me.name,stats:me.stats,seen:me.seen});
    return json({players:rows.map(x=>({id:x.id,name:x.name,seen:x.seen,stats:(()=>{try{return JSON.parse(x.stats)}catch(e){return {}}})()}))});
  }
  if(p==='news'){
    const sc=await scopeOf(db,me,b.lake);
    const rows=await cached(db,'news:'+scKey(sc),2*MIN,async()=>(await db.prepare(`SELECT pid,name,fish,w,v,water,ts FROM catches WHERE ts>? AND pid IN ${sc.sql} ORDER BY ts DESC LIMIT 60`).bind(now-36*36e5,...sc.args).all()).results);
    return json({catches:rows});
  }
  if(p==='cabin'){
    const t=await db.prepare('SELECT id,name,cabin,COALESCE(pub,1) AS pub FROM players WHERE id=?').bind(String(b.target||'')).first();
    if(!t||!t.cabin)return json({error:'no-cabin'},404);
    if(!t.pub&&t.id!==me.id&&!(await sharesLake(db,me.id,t.id)))return json({error:'private'},403);
    if(t.id!==me.id&&ctx)ctx.waitUntil((async()=>{const k='pv:'+t.id+':'+me.id,o=await db.prepare('SELECT ts FROM kvc WHERE k=?').bind(k).first();if(o&&now-o.ts<3*36e5)return;
      await db.prepare('INSERT INTO kvc(k,v,ts) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET ts=excluded.ts').bind(k,'1',now).run();await pushTo(db,t.id,'yard',{title:'🏡 You have a visitor',body:`${me.name} is visiting your place.`,tag:'visit'})})());
    const yw=await db.prepare('SELECT (SELECT pid FROM yardwin WHERE week=?) AS champ,(SELECT COUNT(*) FROM yardwin WHERE pid=?) AS wins').bind(String(+weekKey()-1),t.id).first();
    const hh=await db.prepare('SELECT ts FROM houses WHERE pid=?').bind(t.id).first();
    return json({name:t.name,cabin:t.cabin,champ:!!(yw&&yw.champ===t.id),wins:yw?yw.wins|0:0,house:!!(hh&&now-hh.ts<HOUSE_TTL)&&!(await blockedEither(db,me.id,t.id))});
  }
  if(p==='mail'){
    if(!['pot','mat','cos'].includes(b.kind))return json({error:'bad-kind'},400);if(b.kind==='cos'&&!/^[a-z0-9_]{1,16}$/.test(String(b.item||'')))return json({error:'bad-item'},400);
    const n=b.kind==='cos'?1:Math.max(1,Math.min(5,b.n|0)),item=clean(b.item,16),to=String(b.to||'');
    if(to===me.id)return json({error:'self'},400);
    const dest=await db.prepare('SELECT id,COALESCE(pub,1) AS pub FROM players WHERE id=?').bind(to).first();if(!dest)return json({error:'no-player'},404);
    if(!((dest.pub&&(me.pub??1))||(await sharesLake(db,me.id,to))))return json({error:'private'},403);
    const sent=await db.prepare('SELECT COUNT(*) AS c FROM mail WHERE from_pid=? AND ts>?').bind(me.id,now-864e5).first();
    if((sent.c|0)>=10)return json({error:'daily-limit'},429);
    await db.prepare('INSERT INTO mail(to_pid,from_pid,from_name,kind,item,n,msg,ts) VALUES(?,?,?,?,?,?,?,?)').bind(to,me.id,me.name,b.kind,item,n,clean(b.msg,80),now).run();
    return json({ok:true});
  }
  if(p==='claim'){
    const row=await db.prepare('SELECT id,from_name,kind,item,n FROM mail WHERE id=? AND to_pid=? AND claimed=0').bind(b.mail|0,me.id).first();
    if(!row)return json({error:'gone'},404);
    const u=await db.prepare('UPDATE mail SET claimed=1 WHERE id=? AND claimed=0').bind(row.id).run();
    if(!u.meta||u.meta.changes!==1)return json({error:'gone'},404);
    return json({ok:true,mail:row});
  }
  if(p==='wn/santa'){const r=b.a==='give'?await ssGive(db,me,b,now):b.a==='open'?await ssOpen(db,me,b):await ssList(db,me,now);return r.error?json({error:r.error},r.error==='daily'?429:r.error==='gone'?404:400):json(r)}
  if(p==='pin/board')return json(await pinBoard(db,me,now));
  if(p==='pin/submit'){
    const sc=Math.floor(+b.score);if(!(sc>=0&&sc<=PIN_MAX))return json({error:'bad-score'},400);
    const day=pinDay(now),cur=await db.prepare('SELECT score,ts FROM pinday WHERE day=? AND pid=?').bind(day,me.id).first();
    if(cur&&now-cur.ts<15000)return json(await pinBoard(db,me,now));
    if(!cur)await db.prepare('INSERT INTO pinday(day,pid,score,ts) VALUES(?,?,?,?)').bind(day,me.id,sc,now).run();
    else if(sc>cur.score)await db.prepare('UPDATE pinday SET score=?,ts=? WHERE day=? AND pid=?').bind(sc,now,day,me.id).run();
    if(Math.random()<.05)await db.prepare('DELETE FROM pinday WHERE day<?').bind(pinDay(now-30*864e5)).run();
    return json(await pinBoard(db,me,now));
  }
  if(p.startsWith('texts/')){
    const cutoff=now-TEXT_DAYS*864e5;
    if(p==='texts/poll'){
      const after=Math.max(0,+b.after||0);
      const [un,fresh]=await Promise.all([
        db.prepare('SELECT COUNT(*) AS c FROM texts WHERE b=? AND seen=0 AND ts>?').bind(me.id,cutoff).first(),
        db.prepare('SELECT t.id,t.a,p.name,t.body,t.photo,t.ts FROM texts t JOIN players p ON p.id=t.a WHERE t.b=? AND t.id>? AND t.ts>? ORDER BY t.id DESC LIMIT 10').bind(me.id,after,cutoff).all()]);
      const top=await db.prepare('SELECT COALESCE(MAX(id),0) AS m FROM texts').first();
      const gafter=Math.max(0,+b.gafter||0);
      const [gun,gfresh,gtop]=await Promise.all([
        db.prepare('SELECT COUNT(x.id) AS c FROM gmem m JOIN gmsg x ON x.gid=m.gid AND x.id>m.seen AND x.a<>m.pid AND x.ts>? WHERE m.pid=?').bind(cutoff,me.id).first(),
        db.prepare('SELECT x.id,x.gid,x.a,p.name,g.name AS gname,x.body,x.photo,x.ts,x.sys FROM gmem m JOIN gmsg x ON x.gid=m.gid AND x.id>? AND x.a<>m.pid JOIN gchat g ON g.id=x.gid LEFT JOIN players p ON p.id=x.a WHERE m.pid=? ORDER BY x.id DESC LIMIT 10').bind(gafter,me.id).all(),
        db.prepare('SELECT COALESCE(MAX(id),0) AS m FROM gmsg').first()]);
      return json({unread:(un.c|0)+(gun.c|0),fresh:fresh.results.reverse(),top:top.m|0,gfresh:gfresh.results.reverse(),gtop:gtop.m|0});
    }
    if(p==='texts/dir'){
      const r=await db.prepare(`SELECT id,name,seen FROM players WHERE id<>? AND stats IS NOT NULL AND (COALESCE(pub,1)=1 OR id IN (SELECT m2.pid FROM members m1 JOIN members m2 ON m1.code=m2.code WHERE m1.pid=?)) ORDER BY lname LIMIT 500`).bind(me.id,me.id).all();
      return json({people:r.results});
    }
    if(p==='texts/inbox'){
      const r=await db.prepare(`SELECT x.o,x.mid,x.un,t.a,t.body,t.photo,t.ts,p.name FROM (SELECT CASE WHEN a=? THEN b ELSE a END AS o,MAX(id) AS mid,SUM(CASE WHEN b=? AND seen=0 THEN 1 ELSE 0 END) AS un FROM texts WHERE (a=? OR b=?) AND ts>? GROUP BY o) x JOIN texts t ON t.id=x.mid JOIN players p ON p.id=x.o ORDER BY x.mid DESC LIMIT 60`).bind(me.id,me.id,me.id,me.id,cutoff).all();
      const threads=r.results.map(x=>({id:x.o,name:x.name,un:x.un|0,mine:x.a===me.id,body:x.body,photo:!!x.photo,ts:x.ts}));
      const gs=(await db.prepare(`SELECT g.id,g.name,g.created,m.seen,(SELECT COUNT(*) FROM gmem m2 WHERE m2.gid=g.id) AS n,(SELECT MAX(id) FROM gmsg WHERE gid=g.id) AS mid FROM gmem m JOIN gchat g ON g.id=m.gid WHERE m.pid=? LIMIT 30`).bind(me.id).all()).results;
      if(gs.length){const ids=gs.map(g=>g.mid).filter(Boolean),last=ids.length?(await db.prepare(`SELECT x.id,x.gid,x.a,x.body,x.photo,x.ts,x.sys,p.name FROM gmsg x LEFT JOIN players p ON p.id=x.a WHERE x.id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all()).results:[];
        const un=(await db.prepare('SELECT m.gid,COUNT(x.id) AS c FROM gmem m JOIN gmsg x ON x.gid=m.gid AND x.id>m.seen AND x.a<>m.pid AND x.ts>? WHERE m.pid=? GROUP BY m.gid').bind(cutoff,me.id).all()).results;
        for(const g of gs){const l=last.find(x=>x.gid===g.id),u=un.find(x=>x.gid===g.id);
          threads.push({id:'g:'+g.id,group:true,n:g.n|0,name:g.name,un:u?u.c|0:0,mine:!!l&&l.a===me.id,from:l&&!l.sys&&l.a!==me.id?l.name:'',body:l?l.body:'Group created',photo:!!(l&&l.photo),ts:l?l.ts:g.created})}
        threads.sort((a,b)=>b.ts-a.ts)}
      return json({threads});
    }
    // ----- group texts: up to 10 anglers, made from people you can already text
    const gmember=async gid=>await db.prepare('SELECT g.id,g.name,g.owner,m.seen FROM gmem m JOIN gchat g ON g.id=m.gid WHERE m.gid=? AND m.pid=?').bind(gid|0,me.id).first();
    const gsys=(gid,body)=>db.prepare('INSERT INTO gmsg(gid,a,body,photo,ts,sys) VALUES(?,?,?,NULL,?,1)').bind(gid,me.id,body,now);
    if(p==='texts/gnew'){const name=clean(b.name,30)||'Group chat';const ids=[...new Set((Array.isArray(b.members)?b.members:[]).map(String))].filter(x=>x!==me.id).slice(0,GROUP_MAX-1);
      if(ids.length<2)return json({error:'need-two'},400);
      const made=await db.prepare('SELECT COUNT(*) AS c FROM gchat WHERE owner=? AND created>?').bind(me.id,now-864e5).first();if((made.c|0)>=GROUPS_PER_DAY)return json({error:'slow-down'},429);
      const ok=[];for(const id of ids){const s=await canSee(db,me,id);if(s)ok.push(s)}if(ok.length<2)return json({error:'need-two'},400);
      const r=await db.prepare('INSERT INTO gchat(name,owner,created,last) VALUES(?,?,?,?)').bind(name,me.id,now,now).run();const gid=r.meta.last_row_id||(await db.prepare('SELECT MAX(id) AS id FROM gchat WHERE owner=?').bind(me.id).first()).id;
      await db.batch([db.prepare('INSERT INTO gmem(gid,pid,seen,joined) VALUES(?,?,0,?)').bind(gid,me.id,now),...ok.map(s=>db.prepare('INSERT OR IGNORE INTO gmem(gid,pid,seen,joined) VALUES(?,?,0,?)').bind(gid,s.id,now)),gsys(gid,`${me.name} started the group`)]);
      return json({ok:true,gid,name})}
    if(p==='texts/gthread'){const g=await gmember(b.gid);if(!g)return json({error:'not-member'},404);const after=Math.max(0,+b.after||0);
      const [msgs,mem]=await Promise.all([db.prepare('SELECT x.id,x.a,x.body,x.photo,x.ts,x.sys,p.name FROM gmsg x LEFT JOIN players p ON p.id=x.a WHERE x.gid=? AND x.ts>? AND x.id>? ORDER BY x.id DESC LIMIT 150').bind(g.id,cutoff,after).all(),
        db.prepare('SELECT p.id,p.name,p.seen FROM gmem m JOIN players p ON p.id=m.pid WHERE m.gid=? ORDER BY p.lname').bind(g.id).all()]);
      const top=msgs.results.length?msgs.results[0].id:g.seen;if(top>g.seen)await db.prepare('UPDATE gmem SET seen=? WHERE gid=? AND pid=?').bind(top,g.id,me.id).run();
      return json({name:g.name,gid:g.id,owner:g.owner===me.id,members:mem.results.map(x=>({id:x.id,name:x.name,seen:x.seen,me:x.id===me.id})),msgs:msgs.results.reverse().map(x=>({id:x.id,mine:x.a===me.id&&!x.sys,from:x.name||'?',fromId:x.a,sys:!!x.sys,body:x.body,photo:x.photo?JSON.parse(x.photo):null,ts:x.ts}))})}
    if(p==='texts/gsend'){const g=await gmember(b.gid);if(!g)return json({error:'not-member'},404);
      const text=clean(b.body,280),photo=b.photo?cleanPhoto(b.photo):null;if(!text&&!photo)return json({error:'empty'},400);if(b.photo&&!photo)return json({error:'bad-photo'},400);
      const since=dayStart(now,b.tz);
      const [c1,c2]=await Promise.all([db.prepare('SELECT COUNT(*) AS c FROM texts WHERE a=? AND ts>=?').bind(me.id,since).first(),db.prepare('SELECT COUNT(*) AS c FROM gmsg WHERE a=? AND ts>=? AND sys=0').bind(me.id,since).first()]);
      if((c1.c|0)+(c2.c|0)>=TEXTS_PER_DAY)return json({error:'slow-down'},429);
      const pc=photo?await db.prepare('SELECT COUNT(*) AS c FROM gmsg WHERE a=? AND gid=? AND ts>=? AND photo IS NOT NULL').bind(me.id,g.id,since).first():{c:0};
      if(photo&&(pc.c|0)>=PHOTOS_PER_DAY)return json({error:'photo-limit',photos:pc.c|0},429);
      const r=await db.prepare('INSERT INTO gmsg(gid,a,body,photo,ts,sys) VALUES(?,?,?,?,?,0)').bind(g.id,me.id,text,photo,now).run();
      const id=r.meta.last_row_id||(await db.prepare('SELECT MAX(id) AS id FROM gmsg WHERE gid=? AND a=?').bind(g.id,me.id).first()).id;
      const st=[db.prepare('UPDATE gchat SET last=? WHERE id=?').bind(now,g.id),db.prepare('UPDATE gmem SET seen=? WHERE gid=? AND pid=?').bind(id,g.id,me.id)];
      if(Math.random()<.05)st.push(db.prepare('DELETE FROM gmsg WHERE ts<?').bind(cutoff));await db.batch(st);
      return json({ok:true,id,ts:now,photos:(pc.c|0)+(photo?1:0)})}
    if(p==='texts/gadd'){const g=await gmember(b.gid);if(!g)return json({error:'not-member'},404);
      const n=await db.prepare('SELECT COUNT(*) AS c FROM gmem WHERE gid=?').bind(g.id).first(),room=GROUP_MAX-(n.c|0);if(room<=0)return json({error:'group-full'},400);
      const add=[];for(const id of [...new Set((Array.isArray(b.members)?b.members:[]).map(String))].slice(0,room)){const s=await canSee(db,me,id);if(s&&!(await db.prepare('SELECT 1 FROM gmem WHERE gid=? AND pid=?').bind(g.id,s.id).first()))add.push(s)}
      if(!add.length)return json({ok:true,added:0});
      await db.batch([...add.map(s=>db.prepare('INSERT OR IGNORE INTO gmem(gid,pid,seen,joined) VALUES(?,?,0,?)').bind(g.id,s.id,now)),gsys(g.id,`${me.name} added ${add.map(s=>s.name).join(', ')}`)]);return json({ok:true,added:add.length})}
    if(p==='texts/grename'){const g=await gmember(b.gid);if(!g)return json({error:'not-member'},404);const name=clean(b.name,30);if(!name)return json({error:'bad-name'},400);
      await db.batch([db.prepare('UPDATE gchat SET name=? WHERE id=?').bind(name,g.id),gsys(g.id,`${me.name} renamed the group “${name}”`)]);return json({ok:true,name})}
    if(p==='texts/gleave'){const g=await gmember(b.gid);if(!g)return json({ok:true});
      await db.batch([db.prepare('DELETE FROM gmem WHERE gid=? AND pid=?').bind(g.id,me.id),gsys(g.id,`${me.name} left the group`)]);
      const n=await db.prepare('SELECT COUNT(*) AS c FROM gmem WHERE gid=?').bind(g.id).first();
      if(!(n.c|0))await db.batch([db.prepare('DELETE FROM gmsg WHERE gid=?').bind(g.id),db.prepare('DELETE FROM gchat WHERE id=?').bind(g.id)]);
      return json({ok:true})}
    if(p==='texts/thread'){
      const w=String(b.with||''),after=Math.max(0,+b.after||0);
      const who=await db.prepare('SELECT id,name,seen FROM players WHERE id=?').bind(w).first();if(!who)return json({error:'no-player'},404);
      const r=await db.prepare('SELECT id,a,body,photo,ts FROM texts WHERE ((a=? AND b=?) OR (a=? AND b=?)) AND ts>? AND id>? ORDER BY id DESC LIMIT 120').bind(me.id,w,w,me.id,cutoff,after).all();
      await db.prepare('UPDATE texts SET seen=1 WHERE a=? AND b=? AND seen=0').bind(w,me.id).run();
      return json({name:who.name,seen:who.seen,msgs:r.results.reverse().map(x=>({id:x.id,mine:x.a===me.id,body:x.body,photo:x.photo?JSON.parse(x.photo):null,ts:x.ts}))});
    }
    if(p==='texts/send'){
      const to=await canSee(db,me,b.to);if(!to)return json({error:'no-player'},404);if(await blockedEither(db,me.id,to.id))return json({error:'blocked'},403);
      const text=clean(b.body,280),photo=b.photo?cleanPhoto(b.photo):null;
      if(!text&&!photo)return json({error:'empty'},400);
      if(b.photo&&!photo)return json({error:'bad-photo'},400);
      const since=dayStart(now,b.tz);
      const cnt=await db.prepare('SELECT COUNT(*) AS c,SUM(CASE WHEN photo IS NOT NULL THEN 1 ELSE 0 END) AS ph FROM texts WHERE a=? AND ts>=?').bind(me.id,since).first();
      if((cnt.c|0)>=TEXTS_PER_DAY)return json({error:'slow-down'},429);
      // Photos are limited per person: 5 a day to each friend you text.
      const pc=photo?await db.prepare('SELECT COUNT(*) AS c FROM texts WHERE a=? AND b=? AND ts>=? AND photo IS NOT NULL').bind(me.id,to.id,since).first():{c:0};
      if(photo&&(pc.c|0)>=PHOTOS_PER_DAY)return json({error:'photo-limit',photos:pc.c|0},429);
      const st=[db.prepare('INSERT INTO texts(a,b,body,photo,ts) VALUES(?,?,?,?,?)').bind(me.id,to.id,text,photo,now)];
      if(ctx)ctx.waitUntil(pushTo(db,to.id,'texts',{title:`💬 ${me.name}`,body:text?text.slice(0,120):'📷 Sent you a photo',tag:'text-'+me.id}));
      if(Math.random()<.05)st.push(db.prepare('DELETE FROM texts WHERE ts<?').bind(cutoff));
      await db.batch(st);
      const row=await db.prepare('SELECT MAX(id) AS id FROM texts WHERE a=? AND b=?').bind(me.id,to.id).first();
      return json({ok:true,id:row.id|0,ts:now,photos:(pc.c|0)+(photo?1:0)});
    }
  }
  return json({error:'not-found'},404);
}
export default {
  async scheduled(ev,env,ctx){ctx.waitUntil(pushCron(env).catch(()=>{}))},
  async fetch(req,env,ctx){
    const url=new URL(req.url);
    if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
    if(url.pathname.startsWith('/api/quintet/'))return handleQuintet(req,env,url);
    if(!env.DB)return json({error:'no-db'},503);
    try{await init(env.DB);return await route(req,env,url,ctx)}
    catch(e){const m=String(e&&e.message||e);return json({error:m},m==='auth'?401:m==='bad-request'?400:m==='not-member'?403:500)}
  }
};
