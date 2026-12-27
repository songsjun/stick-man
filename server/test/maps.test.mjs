// The maps in battle.js. Needs no Worker.
import test from 'node:test'
import assert from 'node:assert/strict'
import rules from '../../battle.js'
import { countKills, realmOf } from '../src/scores.js'
const {aiSeconds,Battle,maps,findMap,stats,inSight}=rules
const small={id:'small',name:'Small',about:'For tests',troops:[1,2,3],castle:200,repair:7,razing:{},prep:30,roads:1,sight:null,ink:null}
const two=findMap('two-roads'),duel=map=>new Battle([],null,'Duel',undefined,map)
const until=(b,frame)=>{while(b.frame<frame&&b.winner===undefined)b.step()}
const levels=['Easy','Normal','Hard','Expert']

test('every map can be stored, found and played by the AI',()=>{
 assert.equal(new Set(maps.map(m=>m.id)).size,maps.length)
 assert.equal(findMap(undefined),maps[0])
 assert.equal(findMap(null),maps[0])
 assert.equal(findMap('nowhere'),undefined)
 for(const map of [...maps,small]){
  // Part of an address and of the realm of a score.
  assert.match(map.id,/^[a-z][a-z0-9-]{0,29}$/)
  assert.ok(map.troops.length&&map.troops.every(k=>stats[k]))
  for(const level of levels){
   const b=new Battle([{kind:map.troops[0]}],undefined,level,'Blitz',map),sent=new Set()
   for(let i=0;i<9000&&b.winner===undefined;i++){b.step();for(const u of b.units)sent.add(u.kind)}
   // Where soldiers cost ink, a battle can be over before the AI has sent many.
   assert.ok(b.count[1]>(map.ink?5:10))
   for(const kind of sent)assert.ok(map.troops.includes(kind),map.id+' '+level+' '+kind)
  }
 }
})

test('a map has its own castles and troops, and the first one is the usual',()=>{
 const b=new Battle([],null,'Duel',undefined,small)
 assert.deepEqual(b.hp,[200,200])
 assert.equal(b.recruit({kind:4}),false)
 assert.equal(b.recruit({kind:2}),true)
 assert.equal(b.units.length,1)
 b.units=[];b.frame=1859;b.hp=[150,198];b.step()
 assert.deepEqual(b.hp,[157,200])
 assert.equal(new Battle([],null).map,maps[0])
})

test('the scores of each map stay apart, the old ones belong to the first map',()=>{
 const env={LIVE_SITES:'a.example, b.example'}
 assert.equal(realmOf('b.example',env),'live')
 assert.equal(realmOf('b.example',env,maps[0]),'live')
 assert.equal(realmOf('b.example',env,small),'live/small')
 assert.equal(realmOf('test.example',env,small),'test.example/small')
 assert.equal(realmOf(null,env,small),null)
})

test('soldiers only meet those on their own road',()=>{
 const b=duel({...two,ink:null})
 b.recruit({kind:2,road:0});b.recruit({kind:2,road:1},1);b.frame=1799
 until(b,1800+8*60)
 assert.deepEqual(b.units.map(u=>[u.road,u.hp]),[[0,100],[1,100]])
 assert.ok(b.units[0].x>b.units[1].x)
 const c=duel({...two,ink:null})
 c.recruit({kind:2,road:1});c.recruit({kind:2,road:1},1);c.frame=1799
 until(c,1800+8*60)
 assert.ok(!c.units.length||c.units.every(u=>u.hp<100))
})

test('each road has formations of its own',()=>{
 const b=duel({...two,ink:null})
 b.recruit({kind:5,road:0});b.recruit({kind:2,road:1});b.frame=1799;until(b,1862)
 assert.deepEqual(b.formation,[0,0,0,0])
 b.recruit({kind:2,road:0});until(b,1922)
 assert.deepEqual(b.formation,[6,0,0,0])
})

test('a Stickman hits castles with 60 percent on two roads, and castles never recover',()=>{
 const hits=map=>{const b=duel({...map,ink:null,castle:1000,repair:0});b.recruit({kind:0,road:0});b.units[0].x=15.9;b.frame=1799;until(b,1802);return 1000-b.hp[1]}
 // Alone at the castle, it goes in Wedge.
 assert.equal(hits(findMap('field')),21)
 assert.equal(hits(two),13)
 assert.equal(two.repair,0)
})

test('ink pays for soldiers, comes back in battle and ends the preparation',()=>{
 const b=duel(two)
 for(let i=0;i<two.ink.start;i++)assert.equal(b.recruit({kind:3,road:i%2}),true)
 assert.equal(b.recruit({kind:3}),false)
 until(b,600);assert.equal(b.inkOf(0),0)
 for(let i=0;i<two.ink.start;i++)assert.equal(b.recruit({kind:3,road:i%2},1),true)
 b.step();assert.equal(b.frame,1800-3*60)
 until(b,1800+two.ink.every*60-1);assert.equal(b.affords(0),false)
 until(b,1800+two.ink.every*60);assert.equal(b.affords(0),true)
 assert.equal(b.recruit({kind:3,road:0}),true);assert.equal(b.affords(0),false)
 const saver=duel(two);until(saver,1800+60*60)
 assert.equal(saver.inkOf(0),two.ink.start,'the opening ink is kept, but nothing is added on top')
 while(saver.inkOf(0)>=two.ink.most)saver.recruit({kind:3},0);
 until(saver,saver.frame+30*60)
 assert.equal(saver.inkOf(0),two.ink.most)
})

test('clouds hide what is far from the castle and the soldiers, until the end',()=>{
 const b=duel({...two,ink:null})
 b.recruit({kind:2,road:0});b.recruit({kind:1,road:1},1)
 assert.equal(inSight(b,0,1,16),false);assert.equal(inSight(b,0,1,4.9),true)
 b.units[0].x=9
 assert.equal(inSight(b,0,0,13.9),true);assert.equal(inSight(b,0,0,14.1),false)
 assert.equal(inSight(b,0,1,13),false,'a soldier only sees its own road')
 b.winner=0;assert.equal(inSight(b,0,1,16),true)
 assert.equal(inSight(duel(findMap('field')),0,0,16),true)
})

test('the AI on two roads pays with ink, uses both roads and never looks into the clouds',()=>{
 for(const level of levels){
  const b=new Battle([{kind:2,road:0}],undefined,level,'Blitz',two),roads=new Set()
  for(let i=0;i<6000&&b.winner===undefined;i++){
   b.step();b.hp=[1000,1000]
   for(const u of b.units)if(u.side)roads.add(u.road)
   if(b.mind)for(const seen of b.mind.seen)for(const [u,s] of seen)if(s.frame===b.frame)assert.ok(inSight(b,1,u.road,u.x)||u.hp<=0)
   if(i%400===0)b.recruit({kind:i/400%7,road:i/400%2})
  }
  assert.ok(b.count[1]<=two.ink.start+(b.frame-1800)/60/two.ink.every+1,level+' '+b.count[1])
  assert.equal(roads.size,2,level)
 }
})

test('where soldiers cost ink the AI is never faster than Steady, elsewhere as fast as chosen',()=>{
 const count=(level,pace,seconds)=>{
  const b=new Battle(Array(5).fill({kind:2,road:0}),undefined,level,pace,two)
  while(b.frame<1800+seconds*60){b.step();b.hp=[1000,1000]}
  return b.count[1]
 }
 for(const level of ['Normal','Hard','Expert'])for(const pace of ['Steady','Quick','Blitz'])assert.equal(count(level,pace,60),two.ink.start+60/5,level+' '+pace)
 assert.ok(count('Normal','Relaxed',60)<=two.ink.start+Math.ceil(60/7));assert.ok(count('Easy','Steady',60)<=two.ink.start+Math.ceil(60/7))
 for(const level of levels)assert.equal(aiSeconds('Quick',findMap('field'),level),3)
})

test('the board believes an AI that sends a soldier for every ink, and no more',()=>{
 const report=(foes,frames=12000)=>({mode:'solo',ended:'finished',seat:0,winner:0,pace:'Steady',hp:[10,0],frames,seconds:frames/60,recruits:[1,foes],drawings:[{used:0}],
  timeline:[[1,'recruit',0,2,0],...Array.from({length:foes},(_,i)=>[2+i,'recruit',1,2,i+1])]})
 const real=two.ink.start+Math.floor((12000-1800)/60/two.ink.every)
 assert.equal(countKills(report(real),two),0);assert.equal(countKills(report(5+12000/60/two.ink.every+1),two),null)
 assert.equal(countKills(report(46)),null,'the first map keeps its limit')
})

test('a longer preparation begins earlier, and the battle at frame 1800 all the same',()=>{
 const count=map=>{const b=new Battle([],undefined,'Normal','Steady',map);const from=b.frame;while(b.frame<1800)b.step();return [from,b.count[1]]}
 assert.deepEqual(count({...two,prep:30}),[0,6]);assert.deepEqual(count({...two,prep:45}),[-900,8]);assert.deepEqual(count(findMap('field')),[0,6])
 const report=t=>({mode:'solo',ended:'finished',seat:0,winner:0,pace:'Steady',hp:[10,0],frames:3000,seconds:60,recruits:[1,1],drawings:[{used:0}],
  timeline:[[t,'recruit',0,2,0],[t+1,'recruit',1,2,1]]})
 assert.equal(countKills(report(-900),{...two,prep:45}),0);assert.equal(countKills(report(-900)),null);assert.equal(countKills(report(0)),0)
})
