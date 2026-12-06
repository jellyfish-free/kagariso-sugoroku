import friendship from './data/friendship.js?v=0.6.1';
import scenario from './data/scenario.js?v=0.6.1';
import transformation from './data/transformation.js?v=0.6.1';
import interaction from './data/interaction.js?v=0.6.1';
import mishap from './data/mishap.js?v=0.6.1';
import lucky from './data/lucky.js?v=0.6.1';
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
