import {loadTopicPool} from './topics.js?v=0.9.1';
export function drawTopic(player,category,pool,random=Math.random){
 player.history??={};
 player.lastTopics??={};
 let used=player.history[category]??=[];
 let available=pool.filter(t=>!used.includes(t.id));
 if(!available.length){
  used=player.history[category]=[];
  available=pool.filter(t=>t.id!==player.lastTopics[category]);
  if(!available.length)available=pool;
 }
 const topic=available[Math.floor(random()*available.length)];
 used.push(topic.id);
 player.lastTopics[category]=topic.id;
 return {...topic,category};
}


export const courses = [[20,'ちょっとそこまで'],[50,'気ままなお散歩'],[100,'寄り道のつもりが'],[200,'とんだ珍道中'],[300,'まだ帰れそうにない'],[500,'帰り道を忘れた'],[666,'帰れずの六百六十六歩']];
export const categories=[{name:'親睦・自己紹介',icon:'💬',weight:25},{name:'シチュエーション',icon:'🎭',weight:25},{name:'変身・言動変化',icon:'🐾',weight:20},{name:'特殊・巻き込み',icon:'🤝',weight:15},{name:'理不尽',icon:'💥',weight:10},{name:'ラッキー',icon:'🍀',weight:5},{name:'下ネタ',icon:'🌙',weight:0},{name:'称号',icon:'🏷️',weight:0},{name:'なりきり',icon:'🎭',weight:0}];

export function normalizeRoomCode(room=''){return room.trim();}

export function createGame(room,names,length,random=Math.random,adultMode="off"){
 if(!["off","on","only"].includes(adultMode))throw Error("下ネタ設定が不正です。");
 room=normalizeRoomCode(room);
 names=names.map(x=>x.trim()).filter(Boolean);
 if(!room||names.length<1||names.length>15||new Set(names).size!==names.length||names.some(x=>x.length>40)||!Number.isInteger(length)||length<10||length>666){
  throw Error('合言葉、重複のない参加者名（1〜15人、各40文字以内）、マス数を確認してください。');
 }
 const board=Array.from({length:length-1},()=>{
  if(adultMode==="only"||adultMode==="on"&&random()<.2){const v=random();return v<.65?6:v<.80?7:8;}
  let v=random()*100;
  return categories.findIndex(c=>(v-=c.weight)<0);
 });
 return {
  version:2,
  adultMode,
  startRolesRequired:adultMode==="only",
  room,
  length,
  board,
  players:names.map((name,id)=>({id,name,pos:0,rank:null,skip:0,iconType:null,iconValue:null})),
  hostId:0,
  started:false,
  turn:0,
  phase:'lobby',
  die:null,
  from:0,
  landed:null,
  topic:null,
  again:false,
  journey:[],
  journeyPartial:false,
  effects:[],
  createdAt:Date.now(),
  updatedAt:Date.now(),
 };
}

export function resolveTopic(s,t,random=Math.random){
 if(!t)return null;
 const p=s.players[s.turn],others=s.players.filter(x=>x.id!==p.id);
 const pick=a=>a[Math.floor(random()*a.length)];
 const rules={
  '一番近い人':x=>Math.abs(x.pos-p.pos),
  '一番遠い人':x=>-Math.abs(x.pos-p.pos),
  '一番前にいる人':x=>-x.pos,
  '一番後ろにいる人':x=>x.pos
 };
 let target;
 let text=t.text.replace(/一番近い人|一番遠い人|一番前にいる人|一番後ろにいる人|前のターンの人|次のターンの人/g,k=>{
  if(!others.length)return 'みんな';
  if(!target){
   if(rules[k]){
    let min=Math.min(...others.map(rules[k]));
    target=pick(others.filter(x=>rules[k](x)===min));
   }else{
    let dir=k==='前のターンの人'?-1:1;
    for(let j=1;j<s.players.length;j++){
     const x=s.players[(s.turn+dir*j+s.players.length)%s.players.length];
     if(x.id!==p.id){target=x;break;}
    }
    target??=pick(others);
   }
  }
  return target?.name||'みんな';
 });
 return {...t,text,targetId:target?.id??null};
}


// Titles and roles are room-local. Names are snapshotted when acquired.
const pickOne=(pool,random=Math.random)=>pool[Math.floor(random()*pool.length)];
const titleNames=p=>Array.isArray(p?.titles)?p.titles:[];
function putTitles(s,p,names){
 p.titles=[...new Set(names)].slice(0,2);
 p.titleHistory??=[];
 for(const name of p.titles)if(!p.titleHistory.includes(name))p.titleHistory.push(name);
 addNote(s,p.name+'：称号 '+(p.titles.map(x=>'【'+x+'】').join('')||'なし'));
}
function drawTitles(pool,tier,count,exclude=[],random=Math.random){
 let list=pool.filter(x=>(!tier||x.tier===tier)&&!exclude.includes(x.text));
 if(list.length<count&&tier)throw Error('指定された種類の称号が不足しています。');
 if(list.length<count)list=pool.filter(x=>!exclude.includes(x.text));
 const result=[];while(list.length&&result.length<count){const i=Math.floor(random()*list.length);result.push(list.splice(i,1)[0].text);}
 return result;
}
function roleCard(r,until,owner){return {name:r.name,text:r.text,until,owner};}
function putRoles(s,p,roles){p.roles=roles.map(x=>({...x}));addNote(s,p.name+'：役柄 '+(p.roles.map(x=>x.name+'（'+x.text+'）').join('／')||'なし'));}
function expireRoleTurn(s,p){for(const x of s.players)if(x.roles)x.roles=x.roles.filter(r=>!(r.until==='turn'&&r.owner===p.id));}
function expireRoleRoll(p){if(p.roles)p.roles=p.roles.filter(r=>r.until!=='roll');}
export function assignInitialRole(p,pool,random=Math.random){if(p.initialRole)return false;const r=pickOne(pool,random);p.initialRole=true;p.roles=[roleCard(r,'lasting',p.id)];return true;}
function prepareSpecial(s,p,topic,pool,random){
 const a=topic.action,cat=topic.category,candidates=eligible(s,p);
 const targeted=cat===7?['swap','push','pair'].includes(a):['swap','pair'].includes(a);
 let gift=[];
 if(cat===7){
  if(['gain','dishonor','legendary','double','pair'].includes(a))gift=drawTitles(pool,a==='dishonor'?'dishonor':a==='legendary'?'legendary':null,a==='double'?(titleNames(p).length?1:2):1,a==='double'?titleNames(p):[],random);
 }else{
  if(['gain','lost','curse','double','pair'].includes(a)){
   const r=pickOne(pool,random);gift=[r];if(a==='double'){const other=pool.filter(x=>x.id!==r.id);if(other.length)gift.push(pickOne(other,random));}
  }else if(a==='all')gift=[p,...candidates].map(x=>({id:x.id,role:pickOne(pool,random)}));
 }
 const special={category:cat,action:a,gift};
 if(targeted||cat===7&&a==='clear'){
  if(targeted&&!candidates.length){addNote(s,'対象になる参加者がいないため効果なし');return;}
  s.pendingAdult={owner:p.id,mode:'choose',need:targeted?1:0,topicId:topic.id,special};
  return;
 }
 applySpecial(s,p,null,special);
}
function applySpecial(s,p,target,special){
 const {category,action:a,gift}=special;
 if(category===7){
  if(a==='clear'){putTitles(s,p,[]);return;}
  if(a==='swap'){const old=[...titleNames(p)];putTitles(s,p,titleNames(target));putTitles(s,target,old);return;}
  if(a==='push'){if(!titleNames(p).length){addNote(s,'譲渡できる称号がありません。');return;}putTitles(s,target,titleNames(p));putTitles(s,p,[]);return;}
  if(a==='pair'){putTitles(s,p,gift);putTitles(s,target,gift);return;}
  if(a==='double'){putTitles(s,p,[...titleNames(p).slice(0,1),...gift]);return;}
  putTitles(s,p,gift);return;
 }
 if(a==='clear'){putRoles(s,p,[]);return;}
 if(a==='swap'){const old=p.roles||[],next=target.roles||[];
  const retime=(roles,owner)=>roles.map(r=>({...r,owner:r.until==='turn'?owner:r.owner}));
  putRoles(s,p,retime(next,p.id));putRoles(s,target,retime(old,target.id));return;}
 if(a==='all'){for(const entry of gift){const x=s.players.find(x=>x.id===entry.id&&x.rank==null&&!x.away);if(x)putRoles(s,x,[roleCard(entry.role,'turn',x.id)]);}return;}
 const until=a==='curse'?'lasting':a==='lost'?'roll':'turn';
 const roles=gift.map(r=>roleCard(r,until,p.id));
 putRoles(s,p,roles);
 if(a==='pair')putRoles(s,target,roles);
}

export function expireEffects(s,p){
 s.effects=(s.effects||[]).filter(e=>e.owner!==p.id);
}

// Adult-mode effects. Numeric positions are clamped; ranked players cannot move.
function eligible(s,p){return s.players.filter(x=>x.id!==p.id&&x.rank==null&&!x.away);}
function mods(p){return p.adultMods??={};}
function addNote(s,text){(s.rollNotes??=[]).push(text);}
function badBlocked(s,p,back=false){
 const m=mods(p);
 if(back&&m.backShield){addNote(s,p.name+'：戻る効果を無効化');return true;}
 if(m.shield){delete m.shield;addNote(s,p.name+'：お守りで不運を無効化');return true;}
 return false;
}
function moveAdult(s,p,delta){
 if(!p||p.rank!=null||!delta)return;
 if(delta<0&&p.adultMods?.reverse){delete p.adultMods.reverse;delta=-delta;addNote(s,p.name+'：下心買取券で後退が前進に変化');}
 if(delta<0&&badBlocked(s,p,true))return;
 const from=p.pos;p.pos=Math.max(0,Math.min(s.length,p.pos+delta));
 addNote(s,p.name+'：'+from+' → '+p.pos+'マス');
}
function finishAdultRanks(s){
 const p=s.players[s.turn];
 for(const x of [p,...s.players.filter(x=>x!==p)]){
  if(x&&x.rank==null&&x.pos===s.length){
   x.rank=Math.max(0,...s.players.map(y=>y.rank||0))+1;
   if(x===p)s.again=false;
   expireEffects(s,x);expireRoleTurn(s,x);delete x.adultMods;x.roles=[];
   addNote(s,x.name+'：'+x.rank+'位でゴール！');
  }
 }
 if(s.players.every(x=>x.rank!=null)){s.phase='finished';s.effects=[];s.pendingAdult=null;}else s.phase='result';
}
function applyAdult(s,p,targets,actions,random=Math.random){
 const target=targets[0];
 for(const a of actions.split(',').filter(Boolean)){
  if(a==='swap'){
   if(!target)continue;
   const aPos=p.pos,bPos=target.pos;
   // Shielded backward movement prevents the whole swap.
   const back=aPos>bPos?p:bPos>aPos?target:null;
   if(back&&badBlocked(s,back,true))continue;
   p.pos=bPos;target.pos=aPos;addNote(s,p.name+'と'+target.name+'：位置交換（'+aPos+' ↔ '+bPos+'）');continue;
  }
  if(a==='link'){if(target){mods(p).link=target.id;addNote(s,p.name+'の次の出目で'+target.name+'も同じ分だけ進む');}continue;}
  const [who,kind]=a.split(':');
  const group=who==='me'?[p]:who==='target'?targets:who==='both'?[p,...targets]:who==='others'?eligible(s,p):who==='all'?[p,...eligible(s,p)]:[];
  for(const x of group){
   if(x.rank!=null)continue;
   const m=mods(x);
   if(/^-?\d+$/.test(kind)){moveAdult(s,x,Number(kind));continue;}
   if(kind==='meet'){const other=x===p?target:p;if(other)moveAdult(s,x,other.pos-x.pos);continue;}
   if(kind==='skip'||/^rest[45]$/.test(kind)){if(m.skipShield){addNote(s,x.name+'：足止め無効');continue;}if(!badBlocked(s,x)){x.skip=(x.skip||0)+1;const n=kind.startsWith('rest')?Number(kind.slice(4)):0;if(n)m.rest5=(m.rest5||0)+n;addNote(s,x.name+'：1回休み'+(n?'（休み後'+n+'マス進む）':''));}continue;}
   if(kind==='again'){if(x===p)s.again=true;addNote(s,x.name+'：もう一度振る');continue;}
   if(kind.startsWith('bonus'))m.bonus=(m.bonus||0)+Number(kind.slice(5));
   else if(kind==='half'){if(badBlocked(s,x))continue;m.half=true;}
   else m[kind]=true;
   addNote(s,x.name+'：'+({bonus2:'次の出目＋2',bonus3:'次の出目＋3',double:'次の手番に2回振る',half:'次の出目を半分にする',backShield:'次の手番まで後退無効',shield:'次の不運を1回無効',parity:'次の出目が偶数＋3／奇数−3',bonus1:'次の出目＋1',skipShield:'足止め無効',twice:'次の出目2倍',reverse:'次の後退を前進に変更',reroll:'次の出目を振り直せる',minus2:'次の出目−2（最低1）'}[kind]||kind));
  }
 }
}
function beginAdult(s,p,t,random){
 const [mode='',yes='',no='']=t.rule||[];
 const candidates=eligible(s,p);
 if(['near','back','front'].includes(mode)){
  if(!candidates.length){addNote(s,'対象になる参加者がいないため効果なし');return;}
  const score=x=>mode==='near'?Math.abs(x.pos-p.pos):mode==='back'?x.pos:-x.pos;
  const best=Math.min(...candidates.map(score)), tied=candidates.filter(x=>score(x)===best);
  const target=tied[Math.floor(random()*tied.length)];
  s.topic.targetId=target.id;s.topic.text+='\n対象：'+target.name;applyAdult(s,p,[target],yes,random);return;
 }
 if(['contestLow','contestOne','contestSum'].includes(mode)){
  const rolls=[p,...candidates].map(x=>({x,d:1+Math.floor(random()*6)}));
  addNote(s,'追加出目：'+rolls.map(r=>r.x.name+' '+r.d).join('／'));
  if(mode==='contestLow'){const lo=Math.min(...rolls.map(r=>r.d));for(const r of rolls)if(r.d===lo)moveAdult(s,r.x,-3);}
  if(mode==='contestOne')for(const r of rolls)if(r.d===1)applyAdult(s,r.x,[],'me:skip');
  if(mode==='contestSum')applyAdult(s,p,[],rolls.reduce((a,r)=>a+r.d,0)%2===0?'all:3':'all:-2');return;
 }
 if(['diceTax','diceFortune','diceJar','diceCourt'].includes(mode)){
  const die=1+Math.floor(random()*6);addNote(s,'追加出目：'+die);
  applyAdult(s,p,[],mode==='diceTax'?'me:-'+die:mode==='diceFortune'?(die>=4?'me:5':'me:-2'):mode==='diceJar'?(die<=3?'me:skip':'me:6'):(die%2===0?'me:5':'me:-5'));return;
 }
 if(mode==='contest'){
  const entrants=[p,...candidates];const rolls=entrants.map(x=>({x,d:1+Math.floor(random()*6)}));
  addNote(s,'コンテスト：'+rolls.map(r=>r.x.name+' '+r.d).join('／'));
  const hi=Math.max(...rolls.map(r=>r.d)),lo=Math.min(...rolls.map(r=>r.d));
  if(hi===lo){addNote(s,'全員同点のため移動なし');return;}
  for(const r of rolls)if(r.d===hi)moveAdult(s,r.x,5);else if(r.d===lo)moveAdult(s,r.x,-3);
  return;
 }
 if(['yes','sm','choose','chooseYes','vote','group'].includes(mode)){
  const need=mode==='group'?Math.min(2,candidates.length):['choose','chooseYes','vote'].includes(mode)?1:0;
  if(need&&!candidates.length&&mode!=='vote'){addNote(s,'対象になる参加者がいないため効果なし');return;}
  s.pendingAdult={owner:p.id,mode,need,yes,no,topicId:t.id};
  return;
 }
 if(mode)applyAdult(s,p,[],mode,random);
}
export function resolveAdult(s,body){
 const pending=s.pendingAdult,p=s.players[s.turn];
 if(!pending||pending.owner!==p?.id||s.phase!=='result')throw Error('確定待ちのお題がありません。');
 const {mode,need,yes,no}=pending,choice=body.choice;
 const valid=mode==='sm'?['yes','no','pass']:['yes','chooseYes'].includes(mode)?['yes','no','pass']:['yes','pass'];
 if(!valid.includes(choice))throw Error('選択内容が不正です。');
 let targets=[];
 if(choice==='yes'&&need){
  const ids=body.targetIds;
  const candidates=mode==='vote'?[p,...eligible(s,p)]:eligible(s,p);
  if(!Array.isArray(ids)||ids.length!==need||new Set(ids).size!==need||ids.some(id=>!candidates.some(x=>x.id===id)))throw Error('参加者を選択してください。');
  targets=ids.map(id=>candidates.find(x=>x.id===id));
 }
 if(targets.length){s.topic.targetId=targets[0].id;s.topic.text+='\n対象：'+targets.map(x=>x.name).join('、');}
 addNote(s,choice==='pass'?'パス':mode==='sm'?(choice==='yes'?'S':'M'):mode==='yes'||mode==='chooseYes'?(choice==='yes'?'達成':'不達成'):'確定');
 const actions=choice==='yes'?yes:choice==='no'||(choice==='pass'&&mode==='yes')?no:'';
 if(pending.special){if(choice==='yes')applySpecial(s,p,targets[0],pending.special);}else applyAdult(s,p,targets,actions||'');
 s.pendingAdult=null;finishAdultRanks(s);updateAdultJourney(s);
}
function updateAdultJourney(s){
 const j=s.journey?.at(-1),p=s.players[s.turn];
 if(j&&p&&j.playerId===p.id){
  j.to=p.pos;j.rank=p.rank;j.topic=s.topic?{...s.topic}:null;j.notes=[...(s.rollNotes||[])];
 }
}
function cancelAdult(s){
 if(!s.pendingAdult)return;
 addNote(s,'手番終了のためお題をパス');s.pendingAdult=null;finishAdultRanks(s);updateAdultJourney(s);
}
function adultBeforeRoll(s,p,raw){
 const m=mods(p);let die=raw;
 if(m.bonus){die+=m.bonus;delete m.bonus;}
 if(m.twice){die*=2;delete m.twice;}
 if(m.minus2){die=Math.max(1,die-2);delete m.minus2;}
 if(m.half){die=Math.ceil(die/2);delete m.half;}
 if(m.parity){die=Math.max(0,die+(raw%2===0?3:-3));delete m.parity;}
 if(die!==raw)addNote(s,'出目補正：'+raw+' → '+die);
 if(m.link!==undefined){const target=eligible(s,p).find(x=>x.id===m.link);if(target)moveAdult(s,target,die);delete m.link;}
 if(m.double){delete m.double;s.adultExtra=true;}else s.adultExtra=false;
 // Back protection applies until the next actual roll starts.
 delete m.backShield;delete m.skipShield;
 return die;
}

export async function roll(s,random=Math.random,readPool=loadTopicPool,forcedRaw=null){
 if(s.phase!=='roll')return false;
 const p=s.players[s.turn];
 if(!p||p.rank!==null)return false;
 s.rollNotes=[];s.pendingAdult=null;s.again=false;s.adultExtra=false;
 expireRoleRoll(p);
 s.die=forcedRaw??(1+Math.floor(random()*6));s.from=p.pos;
 if(p.adultMods?.rest5&&!(p.skip>0)){const amount=p.adultMods.rest5;delete p.adultMods.rest5;moveAdult(s,p,amount);}
 const distance=p.adultMods?adultBeforeRoll(s,p,s.die):s.die;
 s.landed=p.pos=Math.min(s.length,p.pos+distance);
 const category=s.board[p.pos-1];
 s.topic=p.pos===0||p.pos===s.length||distance===0?null:resolveTopic(s,drawTopic(p,category,await readPool(category),random),random);
 if(s.topic){
  if(s.topic.category===6){beginAdult(s,p,s.topic,random);if(s.topic.title)putTitles(s,p,[s.topic.title]);}
  else if(s.topic.category===7||s.topic.category===8){const pool=await readPool(s.topic.category===7?9:10);prepareSpecial(s,p,s.topic,pool,random);}
  else{
   const m=s.topic.effect;
   if(m){
    if(m.move&&m.move<0&&p.adultMods?.reverse)moveAdult(s,p,m.move);else if(m.move){if(m.move>0||(!p.adultMods||!badBlocked(s,p,true))){
     p.pos=Math.max(0,Math.min(s.length,p.pos+m.move));
     s.topic.text+='\n'+Math.abs(m.move)+'マス'+(m.move>0?'進む。':'戻る。');
    }}
    if(m.skip&&!p.adultMods?.skipShield&&(!p.adultMods||!badBlocked(s,p))){p.skip=(p.skip||0)+m.skip;s.topic.text+='\n'+m.skip+'回休み。';}
    if(m.again){s.again=true;s.topic.text+='\nもう一度振れる。';}
   }
   if(s.topic.text.includes('自分の次のターン開始まで')){
    s.topic.text=s.topic.text.replace('自分の次のターン開始まで',p.name+'の次のターン開始まで');
    (s.effects??=[]).push({owner:p.id,target:s.topic.targetId,text:s.topic.text});
   }
  }
 }
 if(s.adultExtra){s.again=true;addNote(s,'2回目のサイコロを振れる');}
 if(!s.pendingAdult)finishAdultRanks(s);else s.phase='result';
 recordJourney(s);return true;
}

export function advance(s){
 if(s.phase!=='result'||s.pendingAdult)return false;
 s.offerDie=null;
 if(s.players.every(p=>p.rank!==null)){s.phase='finished';s.effects=[];return true;}
 const p=s.players[s.turn];
 if(!s.again||!p||p.away||p.rank!==null) selectNextTurn(s);
 else expireEffects(s,p);
 s.again=false;
 if(s.phase!=='paused')s.phase='roll';
 s.die=null;s.topic=null;s.landed=null;
 return true;
}
export function selectNextTurn(s){
 if(!s.players.some(p=>p.rank===null&&!p.away)){s.phase='paused';return null;}
 // Each complete circuit consumes at most one pending skip per available player.
 while(true){
  s.turn=(s.turn+1)%s.players.length;
  const p=s.players[s.turn];
  if(!p||p.rank!==null)continue;
  expireEffects(s,p);
  if(p.away)continue;
  if(p.hostSkipOnce){p.hostSkipOnce=false;continue;}
  if(p.skip>0){p.skip--;continue;}
  expireRoleTurn(s,p);s.phase='roll';return p;
 }
}
function endCurrentTurn(s){
 cancelAdult(s);
 if(s.phase==='finished')return;
 s.again=false;s.phase='result';s.topic=null;s.die=null;s.landed=null;
 advance(s);
}

export function recordJourney(s){
 const p=s.players[s.turn];
 (s.journey??=[]).push({
  created_at:Date.now(),
  name:p.name,
  playerId:p.id,
  from:s.from,
  to:p.pos,
  landed:s.landed??p.pos,
  die:s.die,
  rank:p.rank,
  topic:s.topic?{...s.topic}:null,
  notes:[...(s.rollNotes||[])]
 });
}

export function migrateJourney(s){
 s.adultMode??="off";
 s.startRolesRequired??=s.adultMode==='only'&&!s.started;
 if(!Array.isArray(s.journey)){
  s.journey=[];
  s.journeyPartial=s.players?.some?.(p=>p.pos>0) || false;
 }
 if(s.version!==2){
  s.version=2;
  s.started=s.phase!=='lobby';
  s.hostId=s.hostId ?? 0;
  s.effects=s.effects ?? [];
  s.updatedAt=s.updatedAt ?? Date.now();
 }
 return s;
}


