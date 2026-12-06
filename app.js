import {courses,categories,createGame,roll,advance} from './engine.js';
import {drawTopic} from './topics.js';
const $=id=>document.getElementById(id), key='kagariso-sugoroku-v010', palette=['#a94e45','#3f7663','#426f99','#8861a0','#9c6c31','#546061','#a14e7d','#4f777e','#796d3d','#61519a'];let state=null,busy=false;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
function save(){try{localStorage.setItem(key,JSON.stringify(state));}catch{$('notice').textContent='このブラウザに保存できませんでした。';}}
function load(){try{const s=JSON.parse(localStorage.getItem(key));return s?.version===1?s:null;}catch{return null;}}
for(const [n,t] of courses){const o=el('option','',`${n}マス　${t}`);o.value=n;$('course').append(o);}const custom=el('option','','自由設定');custom.value='custom';$('course').append(custom);$('course').value='50';$('course').onchange=()=>{$('customLabel').hidden=$('course').value!=='custom';};
function showGame(){if(state.players.every(p=>p.rank!==null)){state.phase='finished';save();}if(state.phase==='result' && !state.topic && !state.players[state.turn].rank){const p=state.players[state.turn];state.topic=drawTopic(p,state.board[p.pos-1]);save();} $('setup').hidden=true;$('game').hidden=false;buildBoard();render(true);}
function showHome(){if($('finishDialog').open)$('finishDialog').close(); $('game').hidden=true;$('setup').hidden=false;$('resume').hidden=!load();}
$('start').onsubmit=e=>{e.preventDefault();try{const candidate=createGame($('room').value,$('names').value.split('\n'),Number($('course').value==='custom'?$('custom').value:$('course').value));if(load()&&!confirm('この端末の保存済みゲームを新しいゲームで置き換えますか？'))return;state=candidate;$('error').textContent='';save();showGame();}catch(e){$('error').textContent=e.message;}};
$('resume').onclick=()=>{state=load();if(state)showGame();};$('home').onclick=()=>{if(!busy){save();showHome();}};
function buildBoard(){const b=$('board');b.replaceChildren();for(let i=0;i<=state.length;i++){const c=state.board[i-1], tile=el('div',`tile ${i===0||i===state.length?'end':'cat'+c}`);tile.id=`tile-${i}`;tile.style.gridRow=String(Math.floor(i/4)+1);tile.style.gridColumn=String(Math.floor(i/4)%2===0?i%4+1:4-i%4);tile.append(el('span','number',i===0?'START':i===state.length?'GOAL':String(i)),el('span','symbol',i===0?'🚪':i===state.length?'🏁':categories[c].icon),el('div','pieces'));if(i<state.length){const direction=i%4===3?'down':Math.floor(i/4)%2===0?'right':'left';const path=el('span','path-link '+direction, direction==='down'?'↓':direction==='right'?'→':'←');path.setAttribute('aria-hidden','true');tile.append(path);}b.append(tile);} }
function drawPieces(override){document.querySelectorAll('.pieces').forEach(x=>x.replaceChildren());state.players.forEach((p,i)=>{const pos=override?.id===i?override.pos:p.pos;const token=el('span','piece',p.name);token.style.background=palette[i];$('tile-'+pos).querySelector('.pieces').append(token);});}
function focus(pos){const w=$('boardWrap'), t=$('tile-'+pos);if(!t)return;w.scrollTo({top:w.scrollTop+t.getBoundingClientRect().top-w.getBoundingClientRect().top-w.clientHeight/2+t.clientHeight/2,behavior:state.phase==='finished'?'instant':'smooth'});}
function resultText(){const p=state.players[state.turn];return `【${p.name}】${state.die}が出た！ ${state.from} → ${p.pos}マス${p.rank?`（${p.rank}位でゴール）`: `／${categories[state.board[p.pos-1]].name}マス`}`;}
function render(scroll=false){const p=state.players[state.turn];$('roomTitle').textContent=state.room;$('courseTitle').textContent=`${courses.find(x=>x[0]===state.length)?.[1]||'気の向くままに'} · ${state.length}マス`;$('players').replaceChildren();state.players.forEach((p,i)=>{const b=el('button','player',`${p.name} · ${p.rank?`${p.rank}位`:`${p.pos}マス`}`);b.style.borderLeftColor=palette[i];if(i===state.turn)b.classList.add('active');b.onclick=()=>focus(p.pos);$('players').append(b);});drawPieces();$('turn').textContent=state.phase==='finished'?'全員ゴール！':`${p.name}のターン`;$('die').textContent=state.die?['','⚀','⚁','⚂','⚃','⚄','⚅'][state.die]:'🎲';$('result').textContent=state.phase==='result'?resultText():state.phase==='finished'?'お疲れさまでした！':'';$('roll').hidden=state.phase!=='roll';$('next').hidden=state.phase!=='result';$('copy').hidden=state.phase!=='result';$('topic').hidden=state.phase!=='result'||!state.topic;$('topicCategory').textContent=state.topic?categories[state.topic.category].name:'';$('topicText').textContent=state.topic?.text||'';$('notice').textContent='';if(scroll)focus(p.pos);if(state.phase==='finished')showFinish();}
$('roll').onclick=async()=>{if(busy||!roll(state))return;busy=true;save();$('roll').disabled=true;$('die').textContent=['','⚀','⚁','⚂','⚃','⚄','⚅'][state.die];const p=state.players[state.turn];for(let n=state.from+1;n<=p.pos;n++){drawPieces({id:state.turn,pos:n});focus(n);if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(r=>setTimeout(r,180));}busy=false;$('roll').disabled=false;render(true);};
$('next').onclick=()=>{if(!busy&&advance(state)){save();render(true);}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(resultText()+(state.topic?'\n【'+categories[state.topic.category].name+'】\n'+state.topic.text:''));$('notice').textContent='コピーしました。BANDに貼り付けてください。';}catch{$('notice').textContent='コピーできませんでした。お題の文章を長押ししてコピーしてください。';}};
showHome();

function showFinish(){
 const dialog=$('finishDialog');
 $('finishCourse').textContent=$('courseTitle').textContent;
 const list=$('finishRanks');list.replaceChildren();
 for(const p of [...state.players].sort((a,b)=>a.rank-b.rank)){
  const li=el('li','finish-rank'+(p.rank===1?' winner':''));
  li.append(el('span','rank-number',p.rank+'位'),el('span','rank-name',p.name),el('span','rank-mark',p.rank===1?'🏆':p.rank===2?'🥈':p.rank===3?'🥉':'✦'));
  list.append(li);
 }
 if(!dialog.open){focus(state.length);dialog.showModal();}
}
$('finishDialog').addEventListener('cancel',e=>e.preventDefault());
$('finishHome').onclick=()=>{try{localStorage.removeItem(key);}catch{}state=null;showHome();window.scrollTo({top:0,behavior:'auto'});};
