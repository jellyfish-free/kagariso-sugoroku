import {presets,iconSrc} from './icons.js?v=0.9.0';
import {courses,categories} from './engine.js?v=0.9.0';
import {loadTopicPool} from './topics.js?v=0.9.0';

const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
const palette=['#a94e45','#3f7663','#426f99','#8861a0','#9c6c31','#546061','#a14e7d','#4f777e','#796d3d','#61519a','#b35b26','#267c84','#a34b58','#607f38','#775c47'];
const sessionKey='kagariso-sugoroku-session-v040';
const API_BASE=(window.SUGOROKU_API_BASE||'').replace(/\/$/,'');
const apiUrl=path=>`${API_BASE}${path}` || path;

let state=null;
let animating=false, seenJourney=null, polling=false,lastFocused=false, actionRevision=0;
let session=loadSession();
let pollTimer=0;
let busy=false;
let lastBoardSignature='';
let creditsFrame=0, creditsPaused=false, creditsLast=0, creditsOffset=0;

function saveSession(data){session=data;try{sessionStorage.setItem(sessionKey,JSON.stringify(data));localStorage.setItem(sessionKey,JSON.stringify(data));}catch{}$('resume').hidden=!data;}
function loadSession(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||localStorage.getItem(sessionKey));}catch{return null;}}
function clearSession(){const old=session;session=null;try{sessionStorage.removeItem(sessionKey);const saved=JSON.parse(localStorage.getItem(sessionKey));if(saved?.token===old?.token&&saved?.epoch===old?.epoch&&saved?.name===old?.name)localStorage.removeItem(sessionKey);}catch{}$('resume').hidden=true;stopPolling();}

async function api(path,{method='GET',body}={}){
  const res=await fetch(apiUrl(path),{
    method,
    headers:{'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined
  });
  const data=await res.json().catch(()=>({ok:false,error:'サーバー応答を読み取れませんでした。'}));
  if(!res.ok||data.ok===false){const e=Error(data.error||'通信に失敗しました。');e.status=res.status;throw e;}
  return data;
}

function selfPlayer(){return state?.players?.find(p=>p.name===session?.name) || null;}
function currentPlayer(){return state?.players?.[state?.turn] || null;}
function isHost(){const me=selfPlayer();return !!me && me.id===state?.hostId;}
function isMyTurn(){const me=selfPlayer(), current=currentPlayer();return !!me && !!current && me.id===current.id && !me.away;}

function setTab(mode){
  const create=mode==='create';
  $('tabCreate').classList.toggle('active',create);
  $('tabJoin').classList.toggle('active',!create);
  $('createForm').hidden=!create;
  $('joinForm').hidden=create;
  $('setupError').textContent='';
}

for(const [n,t] of courses){const o=el('option','',`${n}マス　${t}`);o.value=n;$('course').append(o);}const custom=el('option','','自由設定');custom.value='custom';$('course').append(custom);$('course').value='50';$('course').onchange=()=>{$('customLabel').hidden=$('course').value!=='custom';};
$('adultMode').onchange=()=>{$('adultSetupNote').hidden=$('adultMode').value==='off';};
$('tabCreate').onclick=()=>setTab('create');
$('tabJoin').onclick=()=>setTab('join');
$('resume').onclick=()=>resumeSession();

$('createForm').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  try{
    busy=true; $('setupError').textContent='';
    const length=Number($('course').value==='custom' ? $('custom').value : $('course').value);
    const result=await api('/api/create',{method:'POST',body:{passphrase:$('createRoom').value,name:$('createName').value,length,adultMode:$('adultMode').value}});
    saveSession({...result.session,pauseRevision:Number(result.state.pauseRevision||0)});
    state=result.state;
    busy=false;startPolling();
    render();
  }catch(err){$('setupError').textContent=err.message;}finally{busy=false;}
};

$('joinForm').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  try{
    busy=true; $('setupError').textContent='';
    const result=await api('/api/join',{method:'POST',body:{passphrase:$('joinRoom').value,name:$('joinName').value}});
    saveSession({...result.session,pauseRevision:Number(result.state.pauseRevision||0)});
    state=result.state;
    busy=false;startPolling();
    render();
  }catch(err){$('setupError').textContent=err.message;}finally{busy=false;}
};

async function resumeSession(fromLog=false){
  if(!session)return;
  try{
    const data=await api('/api/resume',{method:'POST',body:session});
    if(session.epoch!=null && session.epoch!==String(data.state.createdAt||0)){clearSession();state=null;throw Error('このルームは新しいゲームに切り替わりました。');}
    state=data.state;
    if(!selfPlayer()){throw Error('この参加者名は現在ルームにいません。');}
    if(fromLog===true && Number(session.pauseRevision||0)!==Number(state.pauseRevision||0)){returnToMainSaved();return;}
    saveSession({...session,...data.session,epoch:String(state.createdAt||0),pauseRevision:Number(state.pauseRevision||0)});
    $('setupError').textContent='';
    busy=false;startPolling();
    render();
  }catch(err){
    if([403,404,409].includes(err.status))clearSession();
    state=null;stopPolling();showSetup();
    $('setupError').textContent=err.message;
    $('resume').hidden=!session;
  }
}

async function refreshState(showError=false){
  if(!session||!state||busy||polling)return;
  polling=true; const currentSession=session, revision=actionRevision;
  try{
    const data=await api('/api/resume',{method:'POST',body:session});
    if(!state||session!==currentSession||revision!==actionRevision||busy)return;
    if(Number(session.pauseRevision||0)!==Number(data.state.pauseRevision||0)){returnToMainSaved();return;}
    if(animating)return;
    if(session.epoch!==String(data.state.createdAt||0)){clearSession();state=null;showSetup();$('setupError').textContent='このルームは新しいゲームに切り替わりました。';return;}
    state=data.state;
    if(!selfPlayer()){
      $('setupError').textContent='ルームから退出しました。';
      clearSession();
      state=null;
      showSetup();
      return;
    }
    render();
  }catch(err){
    if([403,404,409].includes(err.status)&&session===currentSession){clearSession();state=null;showSetup();$('setupError').textContent=err.message;}else if(showError){$('setupError').textContent=err.message;showSetup();}
  }finally{polling=false;}
}

function startPolling(){stopPolling(); pollTimer=setInterval(()=>refreshState(false),2500); $('resume').hidden=true;}
function stopPolling(){if(pollTimer){clearInterval(pollTimer);pollTimer=0;}}

async function postAction(action,payload={}){
  if(!session||busy||animating)return false;
  actionRevision++; busy=true;
  try{
    const res=await api('/api/action',{method:'POST',body:{...session,action,payload}});
    state=res.state;
    busy=false;
    if(action==='suspendRoom'){returnToMainSaved();return true;}
    render();
    return true;
  }catch(err){
    if([403,404,409].includes(err.status)){clearSession();state=null;showSetup();$('setupError').textContent=err.message;return false;}
    if($('hostNotice'))$('hostNotice').textContent=err.message;
    $('notice').textContent=err.message;
    $('lobbyNotice').textContent=err.message;
    return false;
  }finally{busy=false;}
}

$('startGame').onclick=()=>postAction('start');
$('resumeRoom').onclick=()=>postAction('resumeRoom');
for(const id of ['pauseLobby','pauseGame'])$(id).onclick=()=>{if(confirm('全員の進行状況を保存し、全員をメイン画面へ戻しますか？'))postAction('suspendRoom');};
function returnToMainSaved(){actionRevision++;stopPolling();state=null;showSetup();$('setupError').textContent='ホストがゲームを保存して中断しました。前回の続きへ戻る、または同じ合言葉と名前で再入室できます。';window.scrollTo(0,0);}
$('closeRoom').onclick=async()=>{if(confirm('このルームを終了しますか？')){if(await postAction('closeRoom')){clearSession(); state=null; showSetup();}}};
$('leaveLobby').onclick=leaveRoom;
$('leaveGame').onclick=leaveRoom;
for(const id of ['suspendGame','suspendLobby'])$(id).onclick=()=>{if(busy||animating)return;if(!confirm('参加情報を残してメイン画面へ戻りますか？'))return;stopPolling();state=null;showSetup();};
async function leaveRoom(){
  if(!session)return;
  if(!confirm('ゲームから脱退しますか？ 駒と参加登録が削除され、開始済みのゲームには戻れません。'))return;
  if(busy||animating)return;busy=true;
  try{await api('/api/leave',{method:'POST',body:session});}catch(e){$('notice').textContent=e.message;$('lobbyNotice').textContent=e.message;return;}finally{busy=false;}
  clearSession(); state=null; showSetup();
}

$('selfAway').onclick=()=>{const me=selfPlayer();if(me)postAction(me.away?'selfReturn':'selfAway');};
$('roll').onclick=()=>postAction('roll');
$('keepDie').onclick=()=>postAction('roll',{choice:'keep'});
$('rerollDie').onclick=()=>postAction('roll',{choice:'reroll'});
$('next').onclick=()=>postAction('next');
$('copy').onclick=copyTopic;
$('hostTarget').onchange=updateHostSelectors;
$('hostSkip').onclick=()=>{const target=$('hostTarget').value;if(target)postAction('hostSkip',{targetName:target});};
$('hostAway').onclick=()=>{const target=$('hostTarget').value;if(target)postAction('hostAway',{targetName:target});};
$('hostReturn').onclick=()=>{const target=$('hostTarget').value;if(target)postAction('hostReturn',{targetName:target});};
$('hostKick').onclick=()=>{const target=$('hostTarget').value;if(target&&confirm(`${target}を退出させますか？`))postAction('hostKick',{targetName:target});};
$('hostTransfer').onclick=()=>{const target=$('hostTransferTarget').value;if(target)postAction('transferHost',{targetName:target});};

function showSetup(){
  seenJourney=null; lastFocused=false; hideChat();
  $('setup').hidden=false;
  $('adultMode').value='off';$('adultSetupNote').hidden=true;
  for(const id of ['createRoom','createName','joinRoom','joinName']) $(id).value='';
  for(const id of ['hostLobbyActions','hostGameActions']) $(id).open=false;
  $('lobby').hidden=true;
  $('game').hidden=true;
  stopCredits(); if($('iconDialog').open)$('iconDialog').close(); if($('finishDialog').open)$('finishDialog').close(); document.body.append($('chatDock'));
  $('resume').hidden=!session;
}
function showLobby(){ $('setup').hidden=true; $('lobby').hidden=false; $('game').hidden=true; }
function showGame(){ $('setup').hidden=true; $('lobby').hidden=true; $('game').hidden=false; }

function courseTitle(length){return `${courses.find(x=>x[0]===length)?.[1]||'気の向くままに'} · ${length}マス`;}

function render(){
  if(!state||!session){showSetup();return;}
  showChat();
  if(state.roomSuspended||!state.started){seenJourney=state.journey?.length||0;renderLobby();return;}
  const count=state.journey?.length||0;
  const old=seenJourney; seenJourney=count;
  if(old!==null&&count>old&&!animating&&!matchMedia('(prefers-reduced-motion: reduce)').matches){animateJourney(state.journey.slice(old));return;}
  renderGame();
}

function renderLobby(){
  showLobby();
  $('lobbyRoomTitle').textContent=state.room;
  $('lobbyCourseTitle').textContent=courseTitle(state.length);
  $('lobbyAdultMode').textContent=modeLabel();
  $('lobbyCount').textContent=`参加者 ${state.players.length} / 15人`;
  renderPlayerList('lobbyPlayers',false);
  $('lobbyIntro').hidden=!!state.roomSuspended;
  $('startGame').hidden=!isHost()||!!state.roomSuspended;
  $('suspendedNotice').hidden=!state.roomSuspended;
  $('resumeRoom').hidden=!isHost()||!state.roomSuspended;
  $('pauseLobby').hidden=!!state.roomSuspended;
  $('leaveLobby').hidden=!!state.roomSuspended;
  const ready=!state.startRolesRequired||state.players.every(p=>p.initialRole);
  $('startGame').disabled=state.players.length<2||busy||!ready;
  renderRoulette();
  $('hostLobbyActions').hidden=!isHost();
  if(!isHost()) $('hostLobbyActions').open=false;
  $('lobbyNotice').textContent=!state.roomSuspended&&!ready?'全員の役柄が決まるまでお待ちください。':state.roomSuspended?'保存済みのゲームです。':isHost() ? '参加者が2人以上そろったら開始できます。' : 'ホストの開始を待っています。';
}


let roleSpinning=false;
function renderRoulette(){
 const box=$('roleRoulette'),me=selfPlayer();
 box.hidden=state.roomSuspended||state.started||!state.startRolesRequired;
 if(box.hidden)return;
 const count=state.players.filter(p=>p.initialRole).length;
 $('rouletteProgress').textContent='役柄決定 '+count+' / '+state.players.length+'人';
 $('spinRole').disabled=roleSpinning||busy||!!me?.initialRole;
 $('spinRole').textContent=me?.initialRole?'役柄決定済み':'ルーレットを回す';
 if(roleSpinning)return;
 const r=me?.roles?.[0];
 $('rouletteReel').textContent=r?.name||'役柄は何かな？';
 $('rouletteDescription').textContent=r?.text||'';
 $('rouletteNotice').textContent=me?.initialRole?'解除・上書きまで、この役柄で過ごします。':'一度だけ回せます。';
}
$('spinRole').onclick=async()=>{
 if(roleSpinning||busy||selfPlayer()?.initialRole)return;
 const current=session;roleSpinning=true;renderRoulette();
 const wheel=$('rouletteWheel');wheel.classList.add('spinning');
 const samples=['三流ホスト','風紀委員長','深読み探偵','赤い糸の配達員','恋愛ポエマー','煩悩を食べる獣'];
 let names=samples;
 loadTopicPool(10).then(pool=>{names=pool.map(x=>x.name);}).catch(()=>{});
 let i=0;
 const ticker=setInterval(()=>{$('rouletteReel').textContent=names[i++%names.length];},100);
 try{
  await new Promise(r=>setTimeout(r,matchMedia('(prefers-reduced-motion: reduce)').matches?250:1600));
  if(session!==current||!state||state.started)return;
  const ok=await postAction('initialRole');if(!ok)$('rouletteNotice').textContent='取得できませんでした。もう一度お試しください。';
 }finally{clearInterval(ticker);wheel.classList.remove('spinning');roleSpinning=false;if(session===current&&state)renderRoulette();}
};
function boardSignature(){return `${state.length}:${state.board.join(',')}`;}
function buildBoard(){
  if(lastBoardSignature===boardSignature()) return;
  lastBoardSignature=boardSignature();
  const b=$('board');
  b.replaceChildren();
  for(let i=0;i<=state.length;i++){
    const c=state.board[i-1];
    const tile=el('div',`tile ${i===0||i===state.length?'end':'cat'+c}`);
    tile.id=`tile-${i}`;
    tile.style.gridRow=String(Math.floor(i/4)+1);
    tile.style.gridColumn=String(Math.floor(i/4)%2===0?i%4+1:4-i%4);
    tile.append(
      el('span','number',i===0?'START':i===state.length?'GOAL':String(i)),
      el('span','symbol',i===0?'🚪':i===state.length?'🏁':categories[c].icon),
      el('div','pieces')
    );
    if(i<state.length){
      const direction=i%4===3?'down':Math.floor(i/4)%2===0?'right':'left';
      const path=el('span','path-link '+direction,direction==='down'?'↓':direction==='right'?'→':'←');
      path.setAttribute('aria-hidden','true');
      tile.append(path);
    }
    b.append(tile);
  }
}

function drawPieces(override){
  document.querySelectorAll('.pieces').forEach(x=>{x.replaceChildren();x.classList.remove('crowded');});
  state.players.forEach((p,i)=>{
    const pos=override?.id===p.id?override.pos:p.pos;
    const hostColor=palette[i%palette.length];
    const token=el('span','piece'+(override?.id===p.id?' hopping':''));
    token.append(avatar(p),el('span','piece-name',p.name));
    token.style.color=hostColor;
    token.title=p.name;
    const tile=$('tile-'+pos);
    if(tile){const pieces=tile.querySelector('.pieces');pieces.append(token);pieces.classList.toggle('crowded',pieces.childElementCount>3);}
  });
}

function focus(pos){
  const w=$('boardWrap'), t=$('tile-'+pos);
  if(!w||!t)return;
  w.scrollTo({
    top:w.scrollTop+t.getBoundingClientRect().top-w.getBoundingClientRect().top-w.clientHeight/2+t.clientHeight/2,
    behavior:state.phase==='finished'?'instant':'smooth'
  });
}

function resultText(){
  const p=currentPlayer();
  if(!p||!state.die)return '';
  return `【${p.name}】${state.die}が出た！ ${state.from} → ${state.landed ?? p.pos}${state.landed!=null&&state.landed!==p.pos?' → '+p.pos:''}マス${p.rank?`（${p.rank}位でゴール）`:`／${categories[state.topic?.category ?? state.board[p.pos-1]]?.name || '移動'}マス`}`;
}

function renderGame(){
  showGame();
  buildBoard();
  $('roomTitle').textContent=state.room;
  $('courseTitle').textContent=courseTitle(state.length);
  $('gameAdultMode').textContent=modeLabel();
  const me=selfPlayer();
  const current=currentPlayer();
  $('gameCount').textContent=`参加者 ${state.players.length} / 15人`;
  renderPlayerList('players',true);
  drawPieces();
  renderEffects();
  $('selfAway').hidden=!me||me.rank!=null||state.phase==='finished';
  $('selfAway').textContent=me?.away?'プレイに復帰':'一時離席';
  $('selfAway').disabled=busy||animating;
  $('selfAway').classList.toggle('return-action',!!me?.away);
  $('turn').textContent=state.phase==='finished' ? '全員ゴール！' : state.phase==='paused' ? '離席中の参加者の復帰待ち' : `${current?.name || ''}のターン`;
  $('die').textContent=state.die?['','⚀','⚁','⚂','⚃','⚄','⚅'][state.die]:'🎲';
  $('result').textContent=state.phase==='result'?resultText():state.phase==='finished'?'お疲れさまでした！':'';
  $('topic').hidden=!(state.phase==='result' && state.topic);
  $('topicCategory').textContent=state.topic?categories[state.topic.category].name:'';
  $('topicText').textContent=state.topic?.text || '';
  $('rollNotes').textContent=(state.rollNotes||[]).join('\n');$('rollNotes').hidden=!(state.rollNotes||[]).length;
  renderAdultDecision();
  const offer=state.offerDie;
  $('rerollChoice').hidden=!(offer&&state.phase==='roll'&&isMyTurn());
  if(offer&&state.phase==='roll'){const face=['','⚀','⚁','⚂','⚃','⚄','⚅'][offer.value];$('die').textContent=face;$('result').textContent='出目 '+offer.value+'：採用するか振り直すか選択中';}
  $('roll').hidden=state.phase!=='roll'||!!offer;
  $('roll').disabled=!(isMyTurn() && !busy);
  $('roll').textContent=isMyTurn() ? 'サイコロを振る' : '他の人のターンです';
  $('next').hidden=state.phase!=='result';
  $('next').disabled=!(isMyTurn() && !busy)||!!state.pendingAdult;
  $('next').textContent=state.again?'もう一度振る':'次の人へ';
  $('copy').hidden=state.phase!=='result';
  $('copy').disabled=busy;
  $('notice').textContent=state.pendingAdult&&!isMyTurn()?'お題の結果を確定するまでお待ちください。':state.phase==='paused'?'参加者が復帰するとゲームを再開します。':state.phase==='roll' && !isMyTurn() ? `${current?.name || ''}が操作中です。` : '';
  $('hostGameActions').hidden=!isHost();
  if(!isHost()) $('hostGameActions').open=false;
  if(isHost()) updateHostSelectors();
  if(me && !lastFocused){focus(me.pos);lastFocused=true;}
  if(state.phase==='finished'){if(!$('finishDialog').open)focus(state.length);showFinish();}
}


function modeLabel(){return '下ネタ：'+({off:'オフ',on:'オン',only:'特化'}[state.adultMode]||'オフ');}
let decisionKey='';
function renderAdultDecision(){
 const box=$('adultDecision'),pending=state.pendingAdult;
 if(!pending||state.phase!=='result'||!isMyTurn()){box.hidden=true;box.replaceChildren();decisionKey='';return;}
 box.hidden=false;
 const p=currentPlayer(), mode=pending.mode;
 const candidates=state.players.filter(x=>x.rank==null&&!x.away&&(mode==='vote'||x.id!==p.id));
 const key=JSON.stringify([state.createdAt,state.journey.length,pending.topicId,candidates.map(x=>[x.id,x.name])]);
 if(key===decisionKey)return;
 decisionKey=key;box.replaceChildren();
 const n=pending.need;
 const selections=[];
 if(n){
  box.append(el('p','mini-note',mode==='vote'?'BANDで相談し、決まった参加者を選んでください。':mode==='group'?'自分以外の対象を選んでください。':'対象の参加者を選んでください。'));
  for(let i=0;i<n;i++){
   const label=el('label','',n===1?'対象':'対象 '+(i+1));
   const select=el('select');const blank=el('option','','選択してください');blank.value='';select.append(blank);
   for(const x of candidates){const option=el('option','',x.name);option.value=x.id;select.append(option);}
   label.append(select);box.append(label);selections.push(select);
  }
 }
 const buttons=el('div','button-row wrap');
 const options=mode==='sm'?[['yes','S'],['no','M'],['pass','パス']]:mode==='yes'||mode==='chooseYes'?[['yes','達成・承諾'],['no','不達成・不承諾'],['pass','パス']]:[['yes','確定'],['pass','パス']];
 const error=el('p','mini-note');
 for(const [choice,label] of options){
  const button=el('button',choice==='yes'?'':'secondary',label);button.type='button';
  button.onclick=()=>{
   const ids=selections.map(x=>x.value);
   if(choice==='yes'&&(ids.some(x=>x==='')||new Set(ids).size!==ids.length)){error.textContent='対象を重複なく選んでください。';return;}
   error.textContent='';postAction('resolveAdult',{choice,targetIds:choice==='yes'?ids.map(Number):[]});
  };
  buttons.append(button);
 }
 box.append(buttons,error);
}

function renderPlayerList(id,showTurn){
  const list=$(id), previousScroll=list.scrollTop;
  list.classList.toggle('many-players',state.players.length>6);
  list.replaceChildren(...state.players.map((p,i)=>playerCard(p,i,p.id===state.hostId,showTurn&&p.id===currentPlayer()?.id)));
  list.scrollTop=previousScroll;
}

function playerCard(p,i,isHostFlag,isCurrentFlag){
  const b=el('button','player');
  b.type='button';
  b.style.borderLeftColor=palette[i%palette.length];
  if(isCurrentFlag&&!p.away&&state.phase!=='paused') b.classList.add('active');
  const meta=el('span','meta');
  const heading=el('span','player-heading');
  heading.append(el('strong','',p.name));
  for(const t of p.titles||[])heading.append(el('span','title-chip',t));
  const status=p.rank!=null?'ゴール済み':p.away?'離席中':p.hostSkipOnce||p.skip>0?'次の手番休み':state.phase!=='paused'&&isCurrentFlag?'手番中':'参加中';
  heading.append(el('span','player-status '+(p.away?'away-status':status==='次の手番休み'?'skip-status':status==='手番中'?'turn-status':''),status));
  b.classList.toggle('player-away',!!p.away&&p.rank==null);
  meta.append(heading,el('span','role',`${p.rank?`${p.rank}位`:`${p.pos}マス`} ${isHostFlag?'／ホスト':''}`.trim()));
  const m=p.adultMods||{};const labels=[m.bonus?'出目＋'+m.bonus:'',m.half?'出目半分':'',m.double?'2回振る':'',m.shield?'不運無効':'',m.backShield?'後退無効':'',m.parity?'偶奇効果':'',m.rest5?'休み後＋'+m.rest5:'',m.link!==undefined?'連動中':'',m.twice?'出目2倍':'',m.reroll?'振り直し':'',m.minus2?'出目−2':'',m.reverse?'後退反転':'',m.skipShield?'足止め無効':''].filter(Boolean);
  if(labels.length)meta.append(el('span','role',labels.join('／')));
  for(const r of p.roles||[])meta.append(el('span','role-chip','🎭 '+r.name));
  if(state.startRolesRequired&&!state.started)meta.append(el('span','role',p.initialRole?'役柄決定済み':'ルーレット待ち'));
  b.append(avatar(p),meta);
  b.onclick=()=>{if(state.started)focus(p.pos);};
  return b;
}

function avatar(p){
  const src=iconSrc(p);
  if(!src) return el('span','text-avatar',p.name.slice(0,2));
  const img=el('img','avatar');
  img.src=src; img.alt='';
  img.onerror=()=>img.replaceWith(el('span','text-avatar',p.name.slice(0,2)));
  return img;
}
function rankName(p){const n=el('span','rank-name');n.append(avatar(p),el('span','',p.name));return n;}
function renderEffects(){const b=$('effects');b.replaceChildren();const roles=state.players.flatMap(p=>(p.roles||[]).map(r=>({p,r})));b.hidden=!(state.effects||[]).length&&!roles.length;if(!b.hidden){b.append(el('strong','','継続中のお題・役柄'));for(const e of state.effects||[])b.append(el('p','',`${state.players.find(p=>p.id===e.owner)?.name || ''}：${e.text}`));for(const {p,r} of roles)b.append(el('p','',p.name+'：'+r.name+'／'+r.text+'（'+(r.until==='lasting'?'解除・上書きまで':r.until==='roll'?'次のサイコロまで':(state.players.find(x=>x.id===r.owner)?.name||p.name)+'の次の手番まで')+'）'));}}

function updateHostSelectors(){
  const me=selfPlayer();
  const activePlayers=state.players.filter(p=>p.id!==me?.id);
  for(const [id,players] of [['hostTarget',state.players.filter(p=>p.rank==null)],['hostTransferTarget',activePlayers]]){
    const select=$(id), previous=select.value;
    select.replaceChildren(...players.map(p=>{const o=el('option','',p.name+(p.away?'（離席中）':''));o.value=p.name;return o;}));
    if(players.some(p=>p.name===previous))select.value=previous;
  }
  const target=state.players.find(p=>p.name===$('hostTarget').value);
  $('hostAway').disabled=!target||!!target.away||state.phase==='finished';
  $('hostReturn').disabled=!target||!target.away||state.phase==='finished';
  $('hostSkip').disabled=!target||!!target.away||state.phase==='finished';
}

async function copyTopic(){
  try{
    await navigator.clipboard.writeText(resultText()+(state.topic?`\n【${categories[state.topic.category].name}】\n${state.topic.text}`:'')+((state.rollNotes||[]).length?'\n'+state.rollNotes.join('\n'):''));
    $('notice').textContent='コピーしました。BANDに貼り付けてください。';
  }catch{
    $('notice').textContent='コピーできませんでした。';
  }
}

function updateIconPanel(){
  const me=selfPlayer();
  if(!me)return;
  $('iconPlayer').replaceChildren(el('option','',me.name));
  $('iconPlayer').disabled=true;
  $('iconPreview').replaceChildren(avatar(me));
  $('iconChoice').value=me.iconType==='preset'?me.iconValue:me.iconType||'default';
  $('iconUpload').value='';
}

$('iconSettings').onclick=()=>{updateIconPanel();$('iconNotice').textContent='';$('iconDialog').showModal();};
for(const [v,t] of [['default','名前に応じた初期アイコン'],['text','文字駒'],['upload','アップロード画像'],...presets.map(n=>[n,n])]){const o=el('option','',t);o.value=v;$('iconChoice').append(o);}
$('iconChoice').onchange=()=>{
  const v=$('iconChoice').value;
  if(v==='upload'){ $('iconNotice').textContent='画像ファイルを選択してください。'; return; }
  const iconType=presets.includes(v)?'preset':v;
  const iconValue=presets.includes(v)?v:null;
  postAction('updateIcon',{iconType,iconValue}).then(ok=>{if(ok){$('iconNotice').textContent='変更しました。'; updateIconPanel();}});
};
$('iconUpload').onchange=async()=>{
  const file=$('iconUpload').files[0];
  if(!file)return;
  if(file.size>2*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){
    $('iconNotice').textContent='2MB以内のPNG・JPG・WebPを選んでください。';
    return;
  }
  try{
    const img=await createImageBitmap(file);
    const c=document.createElement('canvas');
    c.width=c.height=192;
    const k=Math.min(192/img.width,192/img.height),w=img.width*k,h=img.height*k;
    c.getContext('2d').drawImage(img,(192-w)/2,(192-h)/2,w,h);
    img.close();
    const data=c.toDataURL('image/webp',.85);
    const ok=await postAction('updateIcon',{iconType:'upload',iconValue:data});
    if(ok){$('iconNotice').textContent='変更しました。'; updateIconPanel();}
  }catch{
    $('iconNotice').textContent='画像を読み込めませんでした。';
  }
};
$('iconClose').onclick=()=>$('iconDialog').close();

function showFinish(){
  const dialog=$('finishDialog');
  $('finishCourse').textContent=courseTitle(state.length);
  const list=$('finishRanks'); list.replaceChildren();
  for(const p of [...state.players].sort((a,b)=>a.rank-b.rank)){
    const li=el('li','finish-rank'+(p.rank===1?' winner':''));
    li.append(el('span','rank-number',p.rank+'位'), rankName(p), el('span','rank-mark',p.rank===1?'🏆':p.rank===2?'🥈':p.rank===3?'🥉':'✦'));
    list.append(li);
  }
  const awards=$('titleAwardList');awards.replaceChildren();
  const show=state.adultMode!=='off';
  $('titleAwards').hidden=!show;
  if(show)for(const p of [...state.players,...(state.departedTitles||[])]){
   const card=el('article','award-card');card.append(el('strong','',p.name+(p.rank==null?'（脱退）':'')));
   card.append(el('p','mini-note','最終称号：'+((p.titles||[]).map(x=>'【'+x+'】').join('')||'なし')));
   const history=el('div','award-chips');
   for(const t of p.titleHistory||[])history.append(el('span','title-chip',t));
   if(!history.children.length)history.append(el('span','mini-note','獲得称号なし'));
   card.append(history);awards.append(card);
  }
  if(!dialog.open){dialog.append($('chatDock'));dialog.showModal(); startCredits();}
}
$('finishDialog').addEventListener('close',()=>document.body.append($('chatDock')));
$('finishDialog').addEventListener('cancel',e=>e.preventDefault());
$('finishHome').onclick=()=>{stopCredits(); clearSession(); state=null; showSetup(); window.scrollTo({top:0,behavior:'auto'});};

const creditsLines=()=>state.journey.map(j=>`${j.name} ｜ ${j.from} → ${j.landed??j.to}${j.landed!=null&&j.landed!==j.to?' → '+j.to:''}マス（出目 ${j.die}）\n${[j.topic?`【${categories[j.topic.category].name}】${j.topic.text}`:null,j.rank?`${j.rank}位でゴール！`:null,...(j.notes||[])].filter(Boolean).join('\n')||'お題の記録なし'}`);
function stopCredits(){cancelAnimationFrame(creditsFrame);creditsFrame=0;}
function showRanks(){stopCredits();$('creditsStage').hidden=true;$('rankStage').hidden=false;$('finishDialog').classList.remove('credits-mode');$('finishDialog').scrollTop=0;$('finishTitle').focus();}
function startCredits(){
  stopCredits();
  $('rankStage').hidden=true;
  $('creditsStage').hidden=false;
  $('finishDialog').classList.add('credits-mode');
  $('creditsPartial').hidden=!state.journeyPartial;
  const track=$('creditsTrack');
  track.replaceChildren();
  track.append(el('h2','credits-heading','旅の軌跡'),el('p','credits-course',courseTitle(state.length)));
  if(!state.journey.length) track.append(el('p','','記録された手番はありません。'));
  for(const j of state.journey){
    const item=el('article','credits-entry');
    item.append(
      el('small','',`${j.from} → ${j.landed??j.to}${j.landed!=null&&j.landed!==j.to?' → '+j.to:''}マス ｜ 出目 ${j.die}`),
      rankName(state.players.find(p=>p.id===j.playerId)||{name:j.name}),
      el('div','credits-icon',j.rank?'🏁':j.topic?categories[j.topic.category].icon:'🎲'),
      el('p','',[j.topic?.text,j.rank?`${j.rank}位でゴール！`:null,...(j.notes||[])].filter(Boolean).join('\n')||'お題の記録なし')
    );
    track.append(item);
  }
  const stats=el('section','credits-stats');
  stats.append(el('h2','','今回の旅の記録'),el('p','',`サイコロ ${state.journey.length}回 ／ お題 ${state.journey.filter(j=>j.topic).length}件`));
  for(const [i,c] of categories.entries()) stats.append(el('p','',`${c.icon} ${c.name}：${state.journey.filter(j=>j.topic?.category===i).length}回`));
  track.append(stats,el('p','credits-farewell','ただ、サイコロを振っただけなのに。\n笑ったり、困ったり。\n知らなかった一面を知ったり。\n随分と長い寄り道をしました。'),el('h2','credits-heading','どうしてこうなった！'),el('p','credits-farewell','ご一緒いただき、ありがとうございました。\nまた、いつかの珍道中で。'));
  $('creditsView').scrollTop=0; creditsOffset=0; creditsLast=0; creditsPaused=matchMedia('(prefers-reduced-motion: reduce)').matches; $('creditsPause').textContent=creditsPaused?'再生':'一時停止'; creditsFrame=requestAnimationFrame(tickCredits);
}
function tickCredits(t){const v=$('creditsView');if(creditsLast&&!creditsPaused){creditsOffset=Math.max(creditsOffset,v.scrollTop)+Math.min(t-creditsLast,100)*.035*Number($('creditsSpeed').value);v.scrollTop=creditsOffset;if(v.scrollTop>=v.scrollHeight-v.clientHeight-1){showRanks();return;}}creditsLast=t;creditsFrame=requestAnimationFrame(tickCredits);}
$('creditsPause').onclick=()=>{creditsPaused=!creditsPaused;creditsOffset=$('creditsView').scrollTop;$('creditsPause').textContent=creditsPaused?'再生':'一時停止';};
$('creditsSkip').onclick=showRanks;$('creditsReplay').onclick=startCredits;
$('creditsCopy').onclick=async()=>{try{await navigator.clipboard.writeText('【旅の軌跡】\n'+(state.journeyPartial?'※更新後の記録のみ\n':'')+creditsLines().join('\n\n'));$('creditsNotice').textContent='旅の記録をコピーしました。';}catch{$('creditsNotice').textContent='コピーできませんでした。';}};
$('creditsList').onclick=()=>{const panel=$('creditsLog');panel.hidden=!panel.hidden;if(!panel.hidden) panel.textContent=creditsLines().join('\n\n')||'記録なし';};



async function animateJourney(entries){
 animating=true; showGame(); buildBoard();
 $('roll').disabled=true; $('next').disabled=true; $('copy').disabled=true;
 const roomSession=session;
 try{for(const j of entries.slice(-12)){
  if(!state.players.some(p=>p.id===j.playerId))continue;
  $('turn').textContent=j.name+'の移動中'; $('die').textContent=['','⚀','⚁','⚂','⚃','⚄','⚅'][j.die]||'🎲';
  $('topic').hidden=true; $('result').textContent='';
  const points=[j.from]; for(const end of [j.landed??j.to,j.to]){let n=points.at(-1);while(n!==end){n+=Math.sign(end-n);points.push(n);}}
  for(const pos of points){if(session!==roomSession||!state)return;drawPieces({id:j.playerId,pos});focus(pos);await new Promise(r=>setTimeout(r,200));}
 }}finally{animating=false;if(session===roomSession&&state)renderGame();}
}
let chatTimer=0, chatCursor=0, chatRoom='', chatPending=false, chatSending=false, chatNonce=null;
function hideChat(){clearInterval(chatTimer);chatTimer=0;chatRoom='';chatCursor=0;$('chatFloat').replaceChildren();$('chatDock').hidden=true;document.body.classList.remove('chat-open');}
function showChat(){const key=JSON.stringify([session.passphrase,session.name,state.createdAt]);if(key===chatRoom)return;hideChat();chatRoom=key;$('chatName').textContent=session.name;$('chatDock').hidden=false;document.body.classList.add('chat-open');chatTimer=setInterval(pollChat,3000);pollChat();}
function addChat(messages){const box=$('chatFloat');let changed=false;for(const m of messages){if(m.id<=chatCursor)continue;chatCursor=m.id;const line=el('div','chat-line');line.append(el('b','',m.name));for(const t of m.titles||[])line.append(el('span','title-chip chat-title',t));line.append(document.createTextNode('：'+m.message));box.append(line);while(box.children.length>5)box.firstChild.remove();changed=true;}if(changed)box.scrollTop=box.scrollHeight;}
async function pollChat(){if(!session||!chatRoom||chatPending)return;chatPending=true;const room=chatRoom;try{const r=await api('/api/chat',{method:'POST',body:{...session,after:chatCursor}});if(room===chatRoom){addChat(r.messages);$('chatError').textContent='';}}catch(e){if(room===chatRoom)$('chatError').textContent=e.message;}finally{chatPending=false;}}
let chatComposing=false;
$('chatInput').addEventListener('compositionstart',()=>chatComposing=true);
$('chatInput').addEventListener('compositionend',()=>chatComposing=false);
$('chatInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.isComposing||chatComposing||e.keyCode===229))e.preventDefault();});
$('chatForm').onsubmit=async e=>{e.preventDefault();if(!session||chatSending||chatComposing)return;const input=$('chatInput'),message=input.value.trim();if(!message)return;const room=chatRoom;chatSending=true;$('chatSend').disabled=true;chatNonce??=crypto.randomUUID();try{const r=await api('/api/chat',{method:'POST',body:{...session,message,nonce:chatNonce,after:chatCursor}});if(room===chatRoom){addChat(r.messages);if(input.value.trim()===message)input.value='';$('chatError').textContent='';}chatNonce=null;}catch(e){$('chatError').textContent=e.message;}finally{chatSending=false;$('chatSend').disabled=false;}};
$('chatInput').addEventListener('input',()=>{if(!chatSending)chatNonce=null;});
$('chatLog').onclick=()=>{if(session){sessionStorage.setItem('sugoroku-log-session',JSON.stringify(session));window.open('chat-log.html?v=0.9.0','_blank');}};

// Keep the composer inside the visible viewport when a mobile keyboard opens.
const chatDock=$('chatDock');
function syncChatViewport(){
  const vv=window.visualViewport, root=document.documentElement;
  const height=vv?.height??window.innerHeight, top=vv?.offsetTop??0;
  const offset=vv&&Math.abs(vv.scale-1)<0.05?Math.max(0,window.innerHeight-height-top):0;
  root.style.setProperty('--keyboard-offset',`${offset}px`);
  root.style.setProperty('--visible-height',`${height}px`);
  root.style.setProperty('--viewport-top',`${top}px`);
  document.body.classList.toggle('keyboard-open',offset>100);
  if(!chatDock.hidden&&chatDock.parentElement===document.body)root.style.setProperty('--chat-space',`${Math.ceil(chatDock.getBoundingClientRect().height)+20}px`);
}
window.visualViewport?.addEventListener('resize',syncChatViewport);
window.visualViewport?.addEventListener('scroll',syncChatViewport);
window.addEventListener('resize',syncChatViewport);
if(window.ResizeObserver)new ResizeObserver(syncChatViewport).observe(chatDock);
syncChatViewport();
showSetup();
const returningFromLog=new URLSearchParams(location.search).get('return')==='log';
if(returningFromLog){
  let previous=null;
  try{previous=JSON.parse(sessionStorage.getItem('sugoroku-log-return'));sessionStorage.removeItem('sugoroku-log-return');}catch{}
  history.replaceState(null,'',location.pathname+location.hash);
  if(previous?.passphrase&&previous?.name){session=previous;}
  if(session){$('setupError').textContent='ルームに戻っています…';resumeSession(true);}
}else if(session)$('resume').hidden=false;
window.addEventListener('online',()=>{if(state)refreshState();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)refreshState();});
