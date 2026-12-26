// The maps in battle.js. Needs no Worker.
import test from 'node:test'
import assert from 'node:assert/strict'
import rules from '../../battle.js'
import { realmOf } from '../src/scores.js'
const {Battle,maps,findMap,stats,inSight,wallsLeft}=rules
const small={id:'small',name:'Small',about:'For tests',troops:[1,2,3],castle:200,repair:7,razing:{},walls:1,roads:1,sight:null,ink:null}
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

test('a Stickman hits castles with 40 percent on two roads, and castles never recover',()=>{
 const hits=map=>{const b=duel({...map,ink:null,castle:1000,repair:0});b.recruit({kind:0,road:0});b.units[0].x=15.9;b.frame=1799;until(b,1802);return 1000-b.hp[1]}
 // Alone at the castle, it goes in Wedge.
 assert.equal(hits(findMap('field')),21)
 assert.equal(hits(two),8)
 assert.equal(two.repair,0)
})

test('a wall that falls throws every attacker back, until the last one ends the battle',()=>{
 const b=duel({...two,ink:null})
 for(const road of [0,0,1])b.recruit({kind:2,road})
 b.recruit({kind:3,road:1},1)
 b.frame=1799;b.step();const [near,far,other]=b.units
 near.x=15.5;far.x=8;other.x=13;b.units[3].x=1.5;b.hp[1]=670
 while(b.hp[1]>667)b.step()
 assert.equal(b.hp[1],667);assert.equal(near.x,0);assert.equal(other.x,0);assert.ok(far.x>8);assert.ok(b.units[3].x>.5&&b.units[3].x<2)
 near.x=15.5;b.hp[1]=340;while(b.hp[1]>333)b.step();assert.equal(b.hp[1],333);assert.equal(near.x,0);assert.equal(b.winner,undefined)
 near.x=15.5;b.hp[1]=5;while(b.winner===undefined)b.step();assert.equal(b.hp[1],0);assert.equal(b.winner,0)
 // One blow never takes two walls, and the first map has one.
 assert.deepEqual([1000,668,667,334,333,1,0].map(hp=>wallsLeft(two,hp)),[3,3,2,2,1,1,0]);assert.equal(findMap('field').walls,1)
})

test('ink pays for soldiers, comes back in battle and ends the preparation',()=>{
 const b=duel(two)
 for(let i=0;i<5;i++)assert.equal(b.recruit({kind:3,road:i%2}),true)
 assert.equal(b.recruit({kind:3}),false)
 until(b,600);assert.equal(b.inkOf(0),0)
 for(let i=0;i<5;i++)assert.equal(b.recruit({kind:3,road:i%2},1),true)
 b.step();assert.equal(b.frame,1800-3*60)
 until(b,1800+6*60-1);assert.equal(b.affords(0),false)
 until(b,1800+6*60);assert.equal(b.affords(0),true)
 assert.equal(b.recruit({kind:3,road:0}),true);assert.equal(b.affords(0),false)
 const saver=duel(two);until(saver,1800+60*60)
 assert.equal(saver.inkOf(0),5,'the opening ink is kept, but nothing is added on top')
 saver.recruit({kind:3},0);saver.recruit({kind:3},0);until(saver,saver.frame+30*60)
 assert.equal(saver.inkOf(0),4)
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
  assert.ok(b.count[1]<=5+(b.frame-1800)/360+1,level+' '+b.count[1])
  assert.equal(roads.size,2,level)
 }
})
