import friendship from './data/friendship.js';
import scenario from './data/scenario.js';
import transformation from './data/transformation.js';
import interaction from './data/interaction.js';
import mishap from './data/mishap.js';
import lucky from './data/lucky.js';
export const pools=[friendship,scenario,transformation,interaction,mishap,lucky];
export function drawTopic(player,category,random=Math.random){
 const pool=pools[category];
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
