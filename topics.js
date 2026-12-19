const topicFiles=['friendship','scenario','transformation','interaction','mishap','lucky','adult','title-events','role-events','titles','roles'];
const cache=new Map();
export async function loadTopicPool(category){
 const name=topicFiles[category];
 if(!name)throw Error('お題カテゴリーが不正です。');
 const saved=cache.get(category),now=Date.now();
 if(saved&&now-saved.at<60000)return saved.pool;
 const url=new URL('./data/'+name+'.json',import.meta.url);
 url.searchParams.set('v',String(Math.floor(now/60000)));
 const response=await fetch(url);
 if(!response.ok)throw Error('お題データを読み込めません。');
 const pool=await response.json();
 if(!Array.isArray(pool)||!pool.length)throw Error('お題データが不正です。');
 cache.set(category,{at:now,pool});return pool;
}
