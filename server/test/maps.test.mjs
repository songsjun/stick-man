// The maps in battle.js. Needs no Worker.
import test from 'node:test'
import assert from 'node:assert/strict'
import rules from '../../battle.js'
import { realmOf } from '../src/scores.js'
const {Battle,maps,findMap,stats}=rules
const small={id:'small',name:'Small',about:'For tests',troops:[1,2,3],castle:200,repair:7}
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
   assert.ok(b.count[1]>10)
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
