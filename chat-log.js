const $=id=>document.getElementById(id);let session;try{session=JSON.parse(sessionStorage.getItem('sugoroku-log-session')||localStorage.getItem('kagariso-sugoroku-session-v040'));}catch{}let first=0,last=0,busy=false;const seen=new Set();const API='https://kagariso-sugoroku-api.jinchyo-hiromi.workers.dev';
async function load(mode){if(!session||busy)return;busy=true;try{const body={...session};if(mode==='older')body.before=first;else if(mode==='new')body.after=last;const r=await fetch(API+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'取得できません');const frag=document.createDocumentFragment();for(const m of data.messages){if(seen.has(m.id))continue;seen.add(m.id);first=first?Math.min(first,m.id):m.id;last=Math.max(last,m.id);const div=document.createElement('article');div.className='log-entry';const name=document.createElement('strong');name.textContent=m.name;const time=document.createElement('time');time.textContent=new Date(m.created_at).toLocaleString('ja-JP');const text=document.createElement('p');text.textContent=m.message;div.append(name,time,text);frag.append(div);}if(mode==='older'){$('log').prepend(frag);$('older').disabled=data.messages.length<100;}else{$('log').append(frag);if(mode==='initial'){$('older').disabled=data.messages.length<100;window.scrollTo(0,document.body.scrollHeight);}}$('status').textContent=seen.size?'':'まだ会話はありません。';}catch(e){$('status').textContent=e.message;}finally{busy=false;}}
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
