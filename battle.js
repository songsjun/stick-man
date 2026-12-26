// The rules of a battle. index.html loads this file for matches against the AI, and
// server/src/room.js runs it for matches between two players, so that there is one
// copy of every number. economy/index.html has rules of its own.
const stats=[
 ['Stickman',80,12,.65,.7,1.9,'Leave both hands empty.'],
 ['Spearman',90,17,1,1.9,1.1,'Draw a long spear through one hand.'],
 ['Swordsman',100,20,1,.9,1.2,'Add a short blade and a small crossguard.'],
 ['Shieldmaid',150,8,1.05,.7,.8,'Draw a round shield at a hand. Blocks half of arrow damage.'],
 ['Archer',52,11,1.05,4.4,1,'Draw a curved bow with an arrow across it.'],
 ['Legionary',120,15,1,.85,1,'Draw a short sword in one hand and a round shield in the other.'],
 ['Hoplite',110,15,1.1,1.65,.95,'Draw a long spear in one hand and a round shield in the other.']
].map(([name,hp,hit,interval,range,speed,hint])=>({name,hp,hit,interval,range,speed,hint}))
// Matchup bonuses apply to troops only, never to castle damage.
const counters=[[1,4],[2,3],[0,3],[0,4],[1,2],[0,4],[2,5]]
const damage=(a,d)=>{
 if(a===4&&d===1)return 15
 if(a===4&&d===5)return 8
 if(a===6&&(d===2||d===5))return 21
 if(a===1&&d===5)return 22
 if(a===0&&d===6)return 23
 if(a===4&&d===6)return 12
 if(a===4&&d===3)return Math.ceil(stats[a].hit/2)
 if(a===0&&d===1)return 24
 if(a===0&&d===3)return 8
 if(a===4&&d===2)return 16
 if(a===4&&d===0)return 6
 if(a===0&&d===4)return 28
 if(a===1&&d===2)return 21
 return stats[a].hit
}
// Multipliers are applied at impact, including to newly recruited troops.
const formations=[
 {name:'Line',description:'Start here when you’re unsure. Your soldiers move, hit and defend at normal strength.',attack:1,taken:1,speed:1},
 {name:'Wall',description:'Use this to defend your castle or survive arrows. Soldiers take less damage but move more slowly.',attack:1,taken:.7,speed:.75},
 {name:'Wedge',description:'Use this to break through defenders and smash a castle. Hit troops 30% harder and castles 75% harder, but take 20% more damage.',attack:1.3,siege:1.75,taken:1.2,speed:1},
 {name:'Column',description:'Use this to rush across the field or retreat quickly. Move 75% faster but deal 20% less damage.',attack:.8,taken:1,speed:1.75},
 {name:'Phalanx',title:'Greek Phalanx',requires:[[1,1],[3,1]],description:'Spearmen and Shieldmaids take 20% less damage, and Spearmen reach farther against troops. The army moves 25% slower.',attack:1,taken:.8,speed:.75},
 {name:'Square',title:'Roman Infantry Square',requires:[[2,1],[3,1]],description:'Swordsmen and Shieldmaids close ranks. They take 40% less damage and deal 10% less. The army moves 40% slower.',attack:.9,taken:.6,speed:.6},
 {name:'Maniple',requires:[[5,1],[2,1]],description:'Legionaries and Swordsmen deal 25% more damage but take 8% more. The army moves 30% faster.',attack:1.25,taken:1.08,speed:1.3},
 {name:'Triplex',title:'Triplex Acies',requires:[[2,1],[5,1],[1,1]],description:'Swordsmen, Legionaries and Spearmen deal 18% more damage and take 15% less. The army moves 15% slower.',attack:1.18,taken:.85,speed:.85},
 {name:'Tortoise',title:'Tortoise (Testudo)',requires:[[5,1],[3,1]],description:'Legionaries and Shieldmaids overlap their shields. Arrows hurt them 75% less, and they deal 20% less damage. The army moves 55% slower.',attack:.8,taken:1,missile:.25,speed:.45},
 {name:'ShieldWall',title:'Shield Wall',requires:[[3,1],[6,1]],description:'Shieldmaids and Hoplites take 45% less melee damage and deal 10% less. The army moves 30% slower.',attack:.9,taken:.55,missile:1,speed:.7},
 {name:'Hollow',title:'Hollow Square',requires:[[6,1],[5,1],[4,1]],description:'Hoplites and Legionaries protect the archers in the center. Archers take 30% less damage and gain 0.3 range against troops. The army moves 30% slower.',attack:1,taken:1,speed:.7}
]
// Formation indices this stance counters in troop combat.
const strongAgainst=[[],[3],[1,9],[],[2,3],[2,6],[4,8],[5,8],[10],[4,7],[5,7]]
// A counter breaks through half of formation armor. Tower fire and
// damage to castles use the normal formation rules. The edge of one formation
// over another belongs to the soldiers in the better one, whoever they fight.
function troopModifier(attacker,defender,u,v){
 const armor=protection(defender,v,u===4)
 if(strongAgainst[attacker].includes(defender)&&inFormation(attacker,u))return 1.6*(armor<1?(1+armor)/2:armor)
 if(strongAgainst[defender].includes(attacker)&&inFormation(defender,v))return .75*armor
 return armor
}
const aiPaces={Relaxed:7,Steady:5,Quick:3,Blitz:2}
// A combination helps the soldiers that make it up: all of the required types,
// nobody else. Line, Wall, Wedge and Column need no types and help everyone.
// Speed always counts for the whole army, so that the ranks stay together.
function inFormation(formation,kind){
 const {requires}=formations[formation]
 return !requires||requires.some(([k])=>k===kind)
}
function attackBonus(formation,kind){
 return inFormation(formation,kind)?formations[formation].attack:1
}
function extraReach(formation,kind){
 if(formation===4&&kind===1)return .6
 if(formation===10&&kind===4)return .3
 return 0
}
function protection(formation,kind,missile){
 if(!inFormation(formation,kind))return 1
 if(formation===10&&kind===4)return .7
 const f=formations[formation]
 return missile?(f.missile??f.taken):f.taken
}
// What a formation changes, in numbers taken from the rules above. More is always
// better: +40% armor means 40% less damage taken.
function formationEffects(index){
 const f=formations[index],kinds=f.requires?f.requires.map(([kind])=>kind):stats.map((_,kind)=>kind),out=[]
 const add=(name,value,army=!f.requires)=>{
  const percent=Math.round(value*100)
  if(percent)out.push({text:name+' '+(percent<0?'−':'+')+Math.abs(percent)+'%',good:percent>0,army})
 }
 // One number if all members have it, otherwise one for each type that differs.
 const each=(name,value)=>{
  const values=kinds.map(value)
  if(values.every(v=>v===values[0]))add(name[0].toUpperCase()+name.slice(1),values[0])
  else kinds.forEach((kind,i)=>add(stats[kind].name+' '+name,values[i]))
 }
 if(f.siege)add('Castle attack',f.siege-1)
 each('attack',kind=>attackBonus(index,kind)-1)
 if(f.missile===undefined)each('armor',kind=>1-protection(index,kind))
 else{
  each('melee armor',kind=>1-protection(index,kind))
  each('arrow armor',kind=>1-protection(index,kind,true))
 }
 each('reach',kind=>extraReach(index,kind)/stats[kind].range)
 add('Army speed',f.speed-1,true)
 return out.sort((a,b)=>a.army-b.army||b.good-a.good)
}
const effectText=index=>formationEffects(index).map(e=>e.text).join(' · ')
function formationNeeds(units,side,index){
 return (formations[index].requires||[]).map(([kind,need])=>{
  const have=units.filter(u=>u.side===side&&u.kind===kind&&u.hp>0).length
  return {kind,need,have}
 })
}
function canForm(units,side,index){
 return formationNeeds(units,side,index).every(r=>r.have>=r.need)
}
const anvilKinds=[1,3,6],hammerKinds=[0,2,5]
const hammerDuration=8*60,hammerCooldown=18*60
function hammerMissing(units,side){
 const alive=kinds=>units.some(u=>u.side===side&&u.hp>0&&kinds.includes(u.kind))
 return !alive(anvilKinds)?'Defender':!alive(hammerKinds)?'Attacker':''
}
// What differs from map to map. A new map is a new entry here. Matches store the id,
// so it never changes, and those from before there were maps count for the first one.
// troops: who may fight there. castle: its health, at most. repair: health a castle
// gets back each second. razing: what a soldier's hits on a castle count, if not all.
// walls: a castle falls in so many parts. Each one that falls throws the attackers
// back, so that the attack has to begin again. 1 for a castle that falls at once.
// roads: soldiers only meet those on their own road, and each road has formations and
// five at full strength of its own. The two castles stand at the ends of all roads.
// sight: clouds hide every road, except this near to a side's castle and soldiers.
// ink: every soldier costs one. A side has start before the battle, and in battle gets
// one more every so many seconds as long as it has fewer than most. The preparation is
// over as soon as both have used theirs. null for sight or ink: no such thing.
// Everything else in this file holds on every map.
const maps=[
 {id:'field',name:'Open Field',about:'One road',troops:[0,1,2,3,4,5,6],castle:500,repair:50,walls:1,razing:{},roads:1,sight:null,ink:null},
 {id:'two-roads',name:'Two Roads',about:'Clouds and ink',troops:[0,1,2,3,4,5,6],castle:1000,repair:0,walls:3,razing:{0:.4},roads:2,sight:5,ink:{start:5,every:6,most:4}}
]
// The map with this id, the first one for no id, undefined for one nobody knows.
const findMap=id=>id==null?maps[0]:maps.find(m=>m.id===id)
// How many walls stand at this health, and the health at which the last of them falls.
const wallsLeft=({castle,walls},hp)=>Array.from({length:walls},(_,i)=>i).filter(i=>hp>wallEnd({castle,walls},i)).length
const thrown=5
const wallEnd=({castle,walls},left)=>Math.round(left*castle/walls)
const tower={range:5,interval:90,flight:30,hit:12}
const difficulties={Easy:'One plan',Normal:'Changes plans',Hard:'Counters you',Expert:'Adaptive tactics'}
// Nobody commands an army by hand, so that a player only has to draw. It always
// charges, and the soldiers on the field decide how: Wedge near the enemy castle,
// unless the own castle is in the same danger. Otherwise the combination that the
// most soldiers belong to, then the one of more types, then the first in the list.
const wedgeReach=5
function autoFormation(units,side){
 const storming=s=>units.some(u=>u.side===s&&(s?u.x:16-u.x)<=wedgeReach)
 if(storming(side)&&!storming(1-side))return 2
 let best=0,most=0,types=0
 for(const [i,{requires}] of formations.entries()){
  if(!requires||!canForm(units,side,i))continue
  const troops=units.filter(u=>u.side===side&&u.hp>0&&requires.some(([kind])=>kind===u.kind)).length
  if(troops>most||(troops===most&&requires.length>types)){
   best=i;most=troops;types=requires.length
  }
 }
 return best
}
// The AI builds an army towards one of these plans, in these shares of soldiers.
// Harder opponents know more of them.
const plans=[
 {name:'Rush',from:0,form:0,mix:[0,0,2]},
 {name:'Square',from:0,form:5,mix:[2,3,2]},
 {name:'Maniple',from:0,form:6,mix:[2,5]},
 {name:'Tortoise',from:1,form:8,mix:[5,3,5]},
 {name:'Phalanx',from:1,form:4,mix:[1,3,1]},
 {name:'Shield Wall',from:2,form:9,mix:[6,3,6]},
 {name:'Triplex',from:1,form:7,mix:[2,5,1]},
 {name:'Archers behind shields',from:2,form:0,mix:[4,3,4]},
 {name:'Hollow',from:3,form:10,mix:[5,6,4]}
]
// review: recruits between two looks at the player's army. guess: how wrong the AI
// may judge a plan. stay: how much better another plan must look to change over.
const planners={
 Easy:{knows:0,review:Infinity,guess:9,stay:0,stray:.5},
 Normal:{knows:1,review:5,guess:2,stay:.5,stray:.3},
 Hard:{knows:2,review:4,guess:1.5,stay:.3,stray:.2},
 Expert:{knows:3,review:2,guess:.8,stay:.2,stray:0}
}
// ---- The AI on a map with several roads ----
// What is left of four soldiers after they met four of another kind, less what is left
// of those. Measured in the middle of a road.
const meetings=[
 [0,.5,-.66,-.33,.81,-.3,.5],
 [-.5,0,.33,.59,-.34,.63,-.02],
 [.66,-.33,0,.65,.17,.39,-.45],
 [.33,-.59,-.65,0,.67,-.58,-.57],
 [-.81,.34,-.17,-.67,0,-.63,-.36],
 [.3,-.63,-.39,.58,.63,0,-.58],
 [-.5,.02,.45,.57,.36,.58,0]
]
const worth=[.8,1,1,.9,1,1.1,1.2]
const openings=[[2,5],[2,5,1],[2],[1],[6]]
// How often the AI thinks before it picks a road and a kind. Otherwise it stays on its
// road, and sends anybody. rest: seconds it takes for a soldier on top of its speed.
// Ink limits everybody, so without a rest even a slow AI would be as fast as a player.
const scouts={Easy:{road:.2,kind:.1,rest:5},Normal:{road:.35,kind:.3,rest:3},Hard:{road:.8,kind:.75,rest:0},Expert:{road:1,kind:.95,rest:0}}
// True where a side can see: near its castle and its soldiers, everywhere without
// clouds and after the battle.
function inSight(b,side,road,x){
 const {sight}=b.map
 return !sight||b.winner!==undefined||Math.abs(x-(side?16:0))<=sight||
  b.units.some(u=>u.side===side&&u.road===road&&Math.abs(u.x-x)<=sight)
}
// How well one army should do against another, above 0 is good. Reach counts for
// a lot, because soldiers strike while the others are still walking up.
function matchup(mix,form,foes,foeForm){
 const rate=(A,fa,B,fb)=>{
  let sum=0
  for(const a of A)for(const b of B)sum+=damage(a,b)/stats[a].interval*stats[a].range**1.5*
   attackBonus(fa,a)*troopModifier(fa,fb,a,b)/stats[b].hp
  return sum
 }
 return foes.length?Math.log(rate(mix,form,foes,foeForm)/rate(foes,foeForm,mix,form)):0
}
class Battle {
 constructor(team,drawEnemy=kind=>({kind}),difficulty='Normal',pace='Steady',map=maps[0]){
  this.map=map
  this.difficulty=difficulty
  // Between two players, both armies follow the automatic orders.
  this.duel=difficulty==='Duel'
  this.drawEnemy=drawEnemy
  this.team=team
  this.hp=[map.castle,map.castle]
  this.units=[]
  this.arrows=[]
  this.ready=[0,0]
  this.frame=0
  this.mode='hold'
  this.otherMode=drawEnemy?'charge':'hold'
  this.count=[0,0]
  // One for each side on the first road, then the same for the next road.
  this.formation=Array(2*map.roads).fill(0)
  this.formReady=Array(2*map.roads).fill(0)
  // In frames of refilling, so that it stays a whole number. See affords().
  if(map.ink)this.ink=[0,0].fill(map.ink.start*map.ink.every*60)
  this.hammerReady=[0,0]
  if(drawEnemy){
   this.enemyInterval=60*(aiPaces[pace]||aiPaces.Steady)+(map.roads>1?60*scouts[difficulty].rest:0)
   this.enemyDue=this.enemyInterval
  }
  for(const drawing of team)this.spawn(0,drawing)
  if(drawEnemy){
   for(let i=0;i<team.length;i++){
    this.planEnemy()
    this.spawn(1,this.enemyDrawing)
   }
   this.planEnemy()
  }
 }
 recruit(drawing,side=0){
  if(this.winner!==undefined||!this.map.troops.includes(drawing.kind)||!this.affords(side))return false
  this.spawn(side,drawing)
  return true
 }
 // Whether a side has the ink for a soldier, and how many it could pay for.
 affords(side){return !this.ink||this.inkOf(side)>=1}
 inkOf(side){return this.ink[side]/this.map.ink.every/60}
 on(road){return this.map.roads>1?this.units.filter(u=>u.road===road):this.units}
 // The AI sees no more than a player in its place, and also remembers for a while
 // what it saw. It looks once for each soldier, like somebody who draws.
 surveyRoads(){
  const own=1,mind=this.mind,at=u=>16-u.x
  const roads=mind.seen.map((seen,road)=>{
   const units=this.on(road),mine=units.filter(u=>u.side===own),foes=units.filter(u=>u.side!==own&&inSight(this,own,road,u.x))
   const clear=Math.max(this.map.sight??16,...mine.map(u=>at(u)+(this.map.sight??16)))
   for(const [u,s] of seen){
    s.now=Math.max(0,s.x-(this.frame-s.frame)/60*stats[u.kind].speed*.9)
    // Too long ago, or it would be in sight if it were still there.
    if(this.frame-s.frame>600||s.now<=clear-.5||foes.includes(u))seen.delete(u)
   }
   for(const u of foes)seen.set(u,{x:at(u),now:at(u),frame:this.frame})
   const known=[...seen],sum=list=>list.reduce((n,u)=>n+worth[u.kind],0)
   return {mine,foes:known.map(([u])=>u),own:sum(mine),foe:sum(known.map(([u])=>u)),near:Math.min(16,...known.map(([,s])=>s.now)),clear}
  })
  // The player probably has as many soldiers. Those that nobody saw are in the dark.
  const dark=roads.filter(r=>r.clear<13),rest=roads.reduce((n,r)=>n+r.own-r.foe,0)
  for(const r of roads)r.guess=r.foe+(dark.includes(r)?Math.max(0,rest)/dark.length:0)
  return roads
 }
 planRoads(){
  const {troops,roads:count}=this.map,level=scouts[this.difficulty],any=list=>list[Math.floor(Math.random()*list.length)]
  const mind=this.mind??={seen:Array.from({length:count},()=>new Map()),road:Math.floor(Math.random()*count),opening:any(openings.filter(o=>o.every(k=>troops.includes(k))))}
  const roads=this.surveyRoads()
  if(this.frame>=1800){
   if(Math.random()<level.road){
    // Answer the road that is about to fall, otherwise go where it is easiest.
    let worst=.3,road=-1
    roads.forEach((r,i)=>{
     const lack=r.guess*1.1-r.own,risk=r.guess>0&&lack*(.25+Math.max(0,1-(r.foe?r.near:9)/16))
     if(lack>0&&risk>worst){worst=risk;road=i}
    })
    const lead=roads.map(r=>r.own-r.guess),best=lead.indexOf(Math.max(...lead))
    if(road>=0)mind.road=road
    else if(lead[best]-lead[mind.road]>1)mind.road=best
   }else if(Math.random()<.25)mind.road=Math.floor(Math.random()*count)
  }
  const {foes,mine}=roads[mind.road],thinks=Math.random()<level.kind
  let kind=any(troops)
  if(thinks&&!foes.length)kind=mind.opening[mine.length%mind.opening.length]
  else if(thinks){
   const value=k=>foes.reduce((n,f)=>n+meetings[k][f.kind],0)/foes.length
   kind=troops.reduce((a,k)=>value(k)>value(a)?k:a)
  }
  this.enemyKind=kind
  this.enemyDrawing={...this.drawEnemy(kind),road:mind.road}
 }
 planEnemy(){
  if(this.map.roads>1)return this.planRoads()
  // Only what the player can see too: the soldiers on the field, never a sketch.
  const foes=this.units.filter(u=>!u.side),own=stats.map(()=>0)
  for(const u of this.units)if(u.side)own[u.kind]++
  const {knows,review,guess,stay,stray}=planners[this.difficulty],{troops}=this.map
  if(!this.plan||--this.planLeft<=0){
   // The first plan is any one of them, so that matches start differently.
   const form=autoFormation(this.units,0),seen=this.plan?foes.map(u=>u.kind):[]
   let best=-Infinity,next
   for(const plan of plans){
    if(plan.from>knows||!plan.mix.every(k=>troops.includes(k)))continue
    const worth=matchup(plan.mix,plan.form,seen,form)+Math.random()*guess+(plan===this.plan?stay:0)
    if(worth>best){best=worth;next=plan}
   }
   this.plan=next
   this.planLeft=review
  }
  // Fill the gap in the plan, so a broken combination is completed again first.
  const {mix}=this.plan,share=k=>own[k]/mix.filter(m=>m===k).length
  let kind=mix.reduce((a,k)=>share(k)<share(a)?k:a)
  if(Math.random()<stray)kind=troops[Math.floor(Math.random()*troops.length)]
  this.enemyKind=kind
  this.enemyDrawing=this.drawEnemy(kind)
 }
 commandEnemy(){
  const expert=this.difficulty==='Expert'
  if(this.map.roads>1)return this.lineUp(1)
  // Easy and Normal line up by the same rule as the player's army.
  if(!expert&&this.difficulty!=='Hard')return this.form(autoFormation(this.units,1),1)
  const army=this.units.filter(u=>u.side),opponents=this.units.filter(u=>!u.side)
  if(!army.length)return
  const front=Math.min(...army.map(u=>u.x))
  const gap=opponents.length?front-Math.max(...opponents.map(u=>u.x)):Infinity
  const attacking=army.some(u=>u.x<=stats[u.kind].range)
  // Use Wall in contact and Wedge on an exposed castle. Expert can
  // close open ground in Column and regroup under its own tower.
  const regroup=expert&&army.length<=opponents.length&&front>10&&gap>3&&
   this.hp[1]>=this.hp[0]&&this.frame<1800+2*60
  this.order(regroup?'retreat':'charge',1)
  let formation=0
  if(regroup)formation=1
  else if(attacking&&gap>2)formation=2
  else if(gap<=5.5)formation=1
  else if(expert&&front>5&&gap>7)formation=3
  if(formation===1){
   if(canForm(army,1,5)&&(regroup||opponents.some(u=>u.kind===4)))formation=5
   else if(canForm(army,1,4))formation=4
  }
  if(formation===1||formation===5){
   const arrows=opponents.some(u=>u.kind===4)||front<=tower.range
   const choices=arrows?[8,10,7,5,4]:[9,7,10,4,6]
   formation=choices.find(i=>canForm(army,1,i))??formation
  }else if(formation===3&&canForm(army,1,6))formation=6
  // Expert waits for the player to commit before answering a formation.
  if(expert&&!regroup&&gap<=5.5&&this.frame>=this.formReady[0]){
   const reply=strongAgainst.findIndex((list,i)=>list.includes(this.formation[0])&&canForm(army,1,i))
   if(reply>=0)formation=reply
  }
  this.form(formation,1)
 }
 lineUp(side){
  for(let road=0;road<this.map.roads;road++)this.form(autoFormation(this.on(road),side),side,road)
 }
 hammer(side=0){
  this.hammerReady??=[0,0]
  if(this.frame<1800||this.winner!==undefined||this.frame<this.hammerReady[side]||hammerMissing(this.units,side))return false
  this.order('charge',side)
  this.hammerReady[side]=this.frame+hammerCooldown
  return true
 }
 order(value,side=0){
  if(this.frame>=1800&&this.winner===undefined)this[side?'otherMode':'mode']=value
 }
 form(index,side=0,road=0){
  if(this.frame<1800||this.winner!==undefined||!Number.isInteger(index)||!formations[index])return
  this.formReady??=[0,0]
  const army=side+2*road
  if(this.frame<this.formReady[army]||index===this.formation[army]||!canForm(this.on(road),side,index))return
  this.formation[army]=index
  this.formReady[army]=this.frame+120
 }
 spawn(side,{kind,rig,color,road=0}){
  const i=this.count[side]++
  const lane=i%5, slot=Math.floor(i/5)%5
  const home=side?16-slot*.53:slot*.53
  this.units.push({kind,rig,color,side,lane,home,x:home,hp:stats[kind].hp,cool:0,walk:0,angle:0})
  if(this.map.roads>1)this.units.at(-1).road=road
  if(this.ink)this.ink[side]-=this.map.ink.every*60
 }
 defend(){
  for(const side of [0,1]){
   if(this.frame<this.ready[side])continue
   let target,nearest=tower.range
   for(const unit of this.units){
    if(unit.side===side)continue
    const d=Math.abs(unit.x-(side?16:0))
    if(d<=nearest){nearest=d;target=unit}
   }
   if(!target)continue
   this.ready[side]=this.frame+tower.interval
   this.arrows.push({side,target,start:this.frame})
  }
 }
 step(){
  if(this.winner!==undefined)return
  this.frame++
  if(this.ink){
   const {every,most}=this.map.ink,hurry=1800-3*60-this.frame
   if(hurry>0&&![0,1].some(side=>this.affords(side))){
    this.frame+=hurry
    if(this.enemyDue!=null)this.enemyDue+=hurry
   }
   if(this.frame>1800)this.ink=this.ink.map(n=>n<most*every*60?n+1:n)
  }
  if(this.enemyDue!=null&&this.frame>=this.enemyDue&&this.affords(1)){
   this.spawn(1,this.enemyDrawing)
   this.planEnemy()
   this.enemyDue=this.frame+this.enemyInterval
  }
  if(this.frame===1800)this.mode=this.otherMode='charge'
  if(this.frame<=1800)return
  if((this.drawEnemy||this.duel)&&(this.frame-1801)%60===0){
   this.lineUp(0)
   if(this.drawEnemy)this.commandEnemy()
   else this.lineUp(1)
  }
  this.defend()
  const stood=[...this.hp]
  for(let road=0;road<this.map.roads;road++)this.fight(this.on(road),this.formation.slice(2*road,2*road+2))
  if(this.map.walls>1)this.holdWalls(stood)
  this.arrows=this.arrows.filter(({target,start})=>{
   if(target.hp<=0)return false
   if(this.frame-start<tower.flight)return true
   target.hp-=Math.round((target.kind===3?tower.hit/2:tower.hit)*protection(this.formation[target.side+2*(target.road??0)],target.kind,true))
   target.hurt=this.frame
   return false
  })
  this.units=this.units.filter(u=>u.hp>0)
  // Losses resolve simultaneously. A broken formation loses its bonuses
  // before the next frame, even when reinforcements are due then.
  this.formation.forEach((index,army)=>{
   if(formations[index].requires&&!canForm(this.on(army>>1),army&1,index)){
    this.formation[army]=0
    if(this.formReady)this.formReady[army]=0
   }
  })
  // Score the final hits before a full repair can erase them.
  if(this.frame>=12600||this.hp.includes(0)){
   this.winner=this.hp[0]===this.hp[1]?2:Number(this.hp[1]>this.hp[0])
  }else if(this.frame%60===0){
   this.hp=this.hp.map(hp=>Math.min(this.map.castle,hp+this.map.repair))
  }
 }
 // A wall that falls takes no more than its own health, and throws the attackers who
 // are near the castle, on every road, back to their own.
 holdWalls(stood){
  for(const [side,hp] of stood.entries()){
   const left=wallsLeft(this.map,hp)-1,end=wallEnd(this.map,left)
   if(left<1||this.hp[side]>end)continue
   this.hp[side]=end
   for(const u of this.units)if(u.side!==side&&Math.abs(u.x-(side?16:0))<=thrown)u.x=u.side?16:0
  }
 }
 // One frame on one road: its soldiers, and the formations of both sides there.
 fight(units,formation){
  const tactics=formation.map(i=>formations[i])
  // Pin only opponents in reach of a living anvil. Both armies use the
  // same pre-movement snapshot so simultaneous activations are symmetric.
  const active=[0,1].map(side=>this.hammerReady?.[side]>this.frame+hammerCooldown-hammerDuration&&
   (side?this.otherMode:this.mode)==='charge'&&!hammerMissing(units,side))
  const pinned=new Set(),flanks=new Map()
  for(const u of units){
   u.anvil=active[u.side]&&anvilKinds.includes(u.kind)
   if(u.anvil)for(const v of units){
    if(v.side!==u.side&&Math.abs(u.x-v.x)<=stats[u.kind].range)pinned.add(v)
   }
  }
  for(const u of units){
   u.flanking=false
   if(!active[u.side]||!hammerKinds.includes(u.kind))continue
   let nearest=Infinity
   for(const v of pinned){
    if(v.side===u.side)continue
    const gap=Math.abs(v.x-u.x)
    if(gap<nearest){nearest=gap;flanks.set(u,v)}
   }
  }
  const ranks=[stats.map(()=>0),stats.map(()=>0)]
  const power=new Map()
  const hit=(u,v)=>Math.round(damage(u.kind,v.kind)*power.get(u)*attackBonus(formation[u.side],u.kind)*(v.anvil?.5:1)*(flanks.get(u)===v?2:1)*troopModifier(formation[u.side],formation[v.side],u.kind,v.kind))
  // Resolve strikes together so neither castle wins by array order.
  const strikes=[],moves=[],planned=new Map()
  for(const u of units){
   // Oldest surviving five of each type fight at full strength.
   power.set(u,++ranks[u.side][u.kind]>5?.5:1)
   const s=stats[u.kind],advance=(u.side?this.otherMode:this.mode)==='charge'
   const back=!advance&&(u.side?u.x<u.home:u.x>u.home)
   u.cool=Math.max(0,u.cool-1)
   u.direction=(u.side?-1:1)*(back?-1:1)
   u.moving=false
   const flank=flanks.get(u)
   if(flank){
    const behind=Math.max(0,Math.min(16,flank.x+u.direction*.45))
    if((behind-u.x)*u.direction>.04){
     if(pinned.has(u))flanks.delete(u)
     else{
      u.flanking=u.moving=true
      u.walk+=.32
      moves.push(u)
      continue
     }
    }
   }
   const reach=s.range+extraReach(formation[u.side],u.kind)
   let target,gap=Infinity,best=-Infinity
   for(const v of units){
    if(v.side===u.side)continue
    const d=Math.abs(v.x-u.x)
    if(d>reach)continue
    // Focus vulnerable threats. Reserve damage already due this frame.
    const hp=v.hp-(planned.get(v)||0)
    const priority=(hp<=0?-1000:hp<=hit(u,v)?100:0)
     +stats[v.kind].hit/stats[v.kind].interval-hp*.12-d
     -(u.kind===4&&v.kind===3?20:0)
    const score=priority+(flank===v?200:0)+(counters[u.kind].includes(v.kind)?7:0)
    if(score>best){best=score;gap=d;target=v}
   }
   const castle=u.side?0:16
   if(!back&&(gap<=reach||(advance&&Math.abs(castle-u.x)<=s.range))){
    if(gap>reach)target=null
    if(target)u.direction=Math.sign(target.x-u.x)||u.direction
    if(!u.cool){
     u.cool=Math.round(s.interval*60)
     u.strike=this.frame
     u.aim=target?{x:target.x,lane:target.lane}:{x:castle,lane:2}
     if(target)planned.set(target,(planned.get(target)||0)+hit(u,target))
     strikes.push([u,target])
    }
   }else if(!pinned.has(u)&&(back||advance)){
    moves.push(u)
    u.moving=true
    u.walk+=.19
   }
  }
  // Everyone checks range from the same position snapshot.
  for(const u of moves){
   u.x+=u.direction*stats[u.kind].speed*tactics[u.side].speed*(u.flanking?2.6:1)/60
   u.x=Math.max(0,Math.min(16,u.x))
   if(u.direction===(u.side?1:-1))u.x=u.side?Math.min(u.home,u.x):Math.max(u.home,u.x)
  }
  for(const [u,v] of strikes){
   if(v){v.hp-=hit(u,v);v.hurt=this.frame}
   else{
    const strength=Math.round(stats[u.kind].hit*power.get(u)*(tactics[u.side].siege??attackBonus(formation[u.side],u.kind)))
    this.hp[1-u.side]=Math.max(0,this.hp[1-u.side]-Math.round(strength*(this.map.razing[u.kind]??1)))
   }
  }
 }
}
if(typeof module!=='undefined')module.exports={Battle,stats,maps,findMap,inSight,wallsLeft}
