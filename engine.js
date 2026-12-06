import {drawTopic} from './topics.js?v=0.6.4';
export const courses = [[20,'ちょっとそこまで'],[50,'気ままなお散歩'],[100,'寄り道のつもりが'],[200,'とんだ珍道中'],[300,'まだ帰れそうにない'],[500,'帰り道を忘れた'],[666,'帰れずの六百六十六歩']];
export const categories=[{name:'親睦・自己紹介',icon:'💬',weight:25},{name:'シチュエーション',icon:'🎭',weight:25},{name:'変身・言動変化',icon:'🐾',weight:20},{name:'特殊・巻き込み',icon:'🤝',weight:15},{name:'理不尽',icon:'💥',weight:10},{name:'ラッキー',icon:'🍀',weight:5}];

export function normalizeRoomCode(room=''){return room.trim();}

export function createGame(room,names,length,random=Math.random){
 room=normalizeRoomCode(room);
 names=names.map(x=>x.trim()).filter(Boolean);
 if(!room||names.length<1||names.length>10||new Set(names).size!==names.length||names.some(x=>x.length>40)||!Number.isInteger(length)||length<10||length>666){
  throw Error('合言葉、重複のない参加者名（1〜10人、各40文字以内）、マス数を確認してください。');
 }
 const board=Array.from({length:length-1},()=>{
  let v=random()*100;
  return categories.findIndex(c=>(v-=c.weight)<0);
 });
 return {
  version:2,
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
 const p=s.players[s.turn],others=s.players.filter(x=>x.id!==p.id&&x.rank===null);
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
     if(x.id!==p.id&&x.rank===null){target=x;break;}
    }
    target??=pick(others);
   }
  }
  return target?.name||'みんな';
 });
 return {...t,text,targetId:target?.id??null};
}

const moves={
 'mishap-001':{skip:1},
 'mishap-002':{move:-3},
 'mishap-003':{skip:1},
 'mishap-004':{skip:1},
 'mishap-005':{skip:1},
 'mishap-006':{move:-2},
 'mishap-007':{move:-2},
 'mishap-008':{skip:1},
 'mishap-009':{skip:1},
 'mishap-010':{move:-2},
 'mishap-011':{move:-1},
 'mishap-012':{move:-2},
 'mishap-015':{move:-3},
 'mishap-016':{skip:1},
 'mishap-018':{move:-1},
 'mishap-021':{move:-1},
 'mishap-023':{move:-2},
 'mishap-027':{skip:1},
 'mishap-029':{move:-2},
 'mishap-037':{move:-1},
 'mishap-061':{move:-2},
 'mishap-063':{move:-2},
 'mishap-065':{move:-3},
 'mishap-067':{move:-2},
 'mishap-069':{move:-1},
 'mishap-071':{move:-3},
 'mishap-073':{move:-2},
 'mishap-075':{move:-1},
 'mishap-077':{skip:1},
 'mishap-079':{move:-2},
 'mishap-081':{move:-3},
 'mishap-083':{move:-2},
 'mishap-085':{move:-1},
 'mishap-087':{move:-1},
 'mishap-089':{move:-2},
 'mishap-091':{skip:1},
 'mishap-093':{move:-2},
 'mishap-095':{move:-1},
 'mishap-097':{move:-1},
 'mishap-099':{skip:1},
 'lucky-001':{again:true},
 'lucky-002':{move:2},
 'lucky-003':{move:3},
 'lucky-004':{move:4},
 'lucky-010':{move:1}
};

export function expireEffects(s,p){
 s.effects=(s.effects||[]).filter(e=>e.owner!==p.id);
}

export function roll(s,random=Math.random){
 if(s.phase!=='roll')return false;
 const p=s.players[s.turn];
 if(!p||p.rank!==null)return false;
 s.die=1+Math.floor(random()*6);
 s.from=p.pos;
 s.landed=p.pos=Math.min(s.length,p.pos+s.die);
 s.topic=p.pos===s.length?null:resolveTopic(s,drawTopic(p,s.board[p.pos-1],random),random);
 s.again=false;
 if(s.topic){
  const m=moves[s.topic.id];
  if(m){
   if(m.move){
    p.pos=Math.max(0,Math.min(s.length,p.pos+m.move));
    s.topic.text+='\n'+Math.abs(m.move)+'マス'+(m.move>0?'進む。':'戻る。');
   }
   if(m.skip){
    p.skip=(p.skip||0)+1;
    s.topic.text+='\n1回休み。';
   }
   if(m.again){
    s.again=true;
    s.topic.text+='\nもう一度振れる。';
   }
  }
  if(s.topic.text.includes('自分の次のターン開始まで')){
   s.topic.text=s.topic.text.replace('自分の次のターン開始まで',p.name+'の次のターン開始まで');
   (s.effects??=[]).push({owner:p.id,target:s.topic.targetId,text:s.topic.text});
  }
 }
 if(p.pos===s.length){
  p.rank=s.players.filter(x=>x.rank!==null).length+1;
  s.again=false;
  expireEffects(s,p);
 }
 s.phase=s.players.filter(x=>x.rank===null).length===0?'finished':'result';
 if(s.phase==='finished')s.effects=[];
 recordJourney(s);
 return true;
}

export function advance(s){
 if(s.phase!=='result')return false;
 if(s.players.filter(p=>p.rank===null).length===0){
  s.phase='finished';
  return true;
 }
 if(!s.again){
  selectNextTurn(s);
 }else{
  expireEffects(s,s.players[s.turn]);
 }
 s.again=false;
 s.phase='roll';
 s.die=null;
 s.topic=null;
 s.landed=null;
 return true;
}

export function selectNextTurn(s){
 let guard=0;
 do{
  s.turn=(s.turn+1)%s.players.length;
  const p=s.players[s.turn];
  if(!p||p.rank!==null)continue;
  expireEffects(s,p);
  if(p.skip>0){p.skip--;continue;}
  return p;
 }while(++guard<200);
 return null;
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
  topic:s.topic?{...s.topic}:null
 });
}

export function migrateJourney(s){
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
