const $=id=>document.getElementById(id);let session;try{session=JSON.parse(sessionStorage.getItem('sugoroku-log-session')||localStorage.getItem('kagariso-sugoroku-session-v040'));}catch{}let first=0,last=0,busy=false;const seen=new Set();const API='https://kagariso-sugoroku-api.jinchyo-hiromi.workers.dev';
const messages=new Map();let journey=[];let partial=false;
const categories=['親睦・自己紹介','シチュエーション','変身・言動変化','特殊・巻き込み','理不尽','ラッキー','下ネタ','称号','なりきり'];
function entry(name,stamp,body,game=false){const div=document.createElement('article');div.className='log-entry'+(game?' game-log':'');const n=document.createElement('strong');n.textContent=(game?'🎲 ':'')+name;const t=document.createElement('time');t.textContent=stamp?new Date(stamp).toLocaleString('ja-JP'):'時刻記録なし';const p=document.createElement('p');p.textContent=body;div.append(n,t,p);return div;}
function gameEntry(j){const landed=j.landed??j.to;const position=n=>n===0?'START':n+'マス目';return entry(j.name,j.created_at,`出目 ${j.die}｜${position(j.from)} → ${position(landed)}${landed!==j.to?' → '+position(j.to):''}\n${j.topic?'【'+(categories[j.topic.category]||'お題')+'】'+j.topic.text:''}${j.rank?'\n'+j.rank+'位でゴール！':''}${(j.notes||[]).length?'\n'+j.notes.join('\n'):''}`,true);}
function renderLog(){const filter=$('logFilter').value;const old=$('oldJourney');old.replaceChildren();const rows=[];if(filter!=='chat'){const past=journey.filter(j=>!j.created_at);if(past.length||partial){const d=document.createElement('details');const h=document.createElement('summary');h.textContent='以前のマス記録（時刻なし） '+past.length+'件';d.append(h);if(partial){const p=document.createElement('p');p.textContent='一部の古い手番は記録されていません。';d.append(p);}for(const j of past)d.append(gameEntry(j));old.append(d);}journey.forEach((j,i)=>{if(j.created_at)rows.push({time:j.created_at,order:i,node:()=>gameEntry(j)});});}if(filter!=='game')for(const m of messages.values())rows.push({time:m.created_at,order:m.id,node:()=>entry(m.name+(m.titles||[]).map(x=>`【${x}】`).join(''),m.created_at,m.message)});rows.sort((a,b)=>a.time-b.time||a.order-b.order);$('log').replaceChildren(...rows.map(r=>r.node()));$('status').textContent=rows.length||old.children.length?'':'まだ記録はありません。';}
$('logFilter').onchange=renderLog;
async function load(mode){if(!session||busy)return;busy=true;try{const body={...session,includeJourney:true};if(mode==='older')body.before=first;else if(mode==='new')body.after=last;const r=await fetch(API+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'取得できません');let changed=false;for(const m of data.messages){if(messages.has(m.id))continue;messages.set(m.id,m);seen.add(m.id);first=first?Math.min(first,m.id):m.id;last=Math.max(last,m.id);changed=true;}if(Array.isArray(data.journey)&&(JSON.stringify(data.journey)!==JSON.stringify(journey)||mode==='initial')){journey=data.journey;changed=true;}if(partial!==!!data.journeyPartial){partial=!!data.journeyPartial;changed=true;}if(mode==='older'||mode==='initial')$('older').disabled=data.messages.length<100;if(changed||mode==='initial')renderLog();else $('status').textContent=messages.size||journey.length?'':'まだ記録はありません。';if(mode==='initial')window.scrollTo(0,document.body.scrollHeight);}catch(e){$('status').textContent=e.message;}finally{busy=false;}}
$('older').onclick=()=>load('older');$('latest').onclick=async()=>{await load('new');window.scrollTo(0,document.body.scrollHeight);};if(session){$('room').textContent=session.passphrase;load('initial');setInterval(()=>load('new'),3000);}else{$('status').textContent='すごろくからログを開いてください。';$('older').disabled=$('latest').disabled=true;}

$('returnGame').onclick=e=>{
  e.preventDefault();
  if(!session){location.href='index.html';return;}
  try{
    if(window.opener&&!window.opener.closed){
      const original=JSON.parse(window.opener.sessionStorage.getItem('sugoroku-log-session'));
      if(original?.passphrase===session.passphrase&&original?.name===session.name&&original?.epoch===session.epoch&&window.opener.document.body.classList.contains('chat-open')){
        window.opener.focus();window.close();
        if(window.closed)return;
      }
    }
  }catch{}
  try{sessionStorage.setItem('sugoroku-log-return',JSON.stringify(session));}catch{}
  location.replace('index.html?return=log');
};

// Room-wide suspension returns log viewers to the main page as well.
async function checkSuspension(){
 if(!session)return;
 try{const r=await fetch(API+'/api/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(session)});const d=await r.json();
 if(r.ok&&d.ok&&Number(d.state.pauseRevision||0)!==Number(session.pauseRevision||0)){
  sessionStorage.setItem('kagariso-sugoroku-session-v040',JSON.stringify(session));
  location.replace('index.html');
 }}catch{}
}
if(session){checkSuspension();setInterval(checkSuspension,2500);}
