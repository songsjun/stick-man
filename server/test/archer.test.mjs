import test from 'node:test'
import assert from 'node:assert/strict'
import rules from '../../battle.js'
const {Battle}=rules

test('archers need a screen against swords and still threaten spears on either side',()=>{
 for(const side of [0,1]){
  for(const [army,enemy,win] of [
   [[4,4,4,4,4],2,false], [[3,4,4,3,4],2,true],
   [[4,4,4,4,4],1,true], [[4,4,4,4,4],6,false]
  ]){
   const b=new Battle([],null,'Duel')
   for(const kind of army)b.spawn(side,{kind})
   for(const kind of army)b.spawn(1-side,{kind:enemy})
   b.frame=1799
   while(b.frame<4700&&b.units.some(u=>u.side)&&b.units.some(u=>!u.side))b.step()
   assert.ok(b.units.length&&b.units.every(u=>u.side===(win?side:1-side)))
  }
 }
})

test('archer range and reload apply to castle shots',()=>{
 const b=new Battle([{kind:4}],null)
 const archer=b.units[0]
 b.frame=1799
 archer.x=11.59
 b.step();b.step()
 assert.equal(b.hp[1],500)
 b.step()
 assert.equal(b.hp[1],489)
 assert.equal(archer.cool,63)
})

test('Hollow Square reduces archer damage taken by 30 percent',()=>{
 const b=new Battle([{kind:4},{kind:5},{kind:6}],null)
 b.frame=1800
 b.form(10)
 b.spawn(1,{kind:2})
 const archer=b.units[0]
 archer.x=16
 b.step()
 assert.equal(archer.hp,52-14)
})
