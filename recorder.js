// Records each match for game design analysis and sends it to the Worker in
// server/. It only watches: nothing here changes a battle.
//
// Sent: drawings made for the match, a timeline of both armies, the rules in
// force and the outcome. The Worker adds the IP address, rough location and
// browser type it sees on the connection.
// Drawings from the practice page go to a table of their own, with the soldier
// the player meant to draw. The Worker adds no address or location to those.
// The name a player goes by is sent by scores.js, for the leaderboards.
// Never sent: a browser fingerprint, Teach examples or the notebook.
;(()=>{
 // Addresses where one Worker serves both the game and the API. GitHub Pages
 // cannot run the API, so the game there calls the first of them. Anywhere else,
 // such as a preview or a fork, nothing is sent and the game runs as before.
 const homes=['https://stickman.kapy.bar','https://stick-man.filda.workers.dev','https://stick-man-fork.filda.workers.dev']
 const api=homes.includes(location.origin)?location.origin:location.origin==='https://toktokfly.github.io'?homes[0]:null
 if(!api||new URLSearchParams(location.search).has('samples'))return
 const session=window.inkAccount?.session
 const storage=()=>session?sessionStorage:localStorage
 const key='ink-siege-recorder-v1'
 // Leave room in localStorage for the player's own drawing examples.
 const queueBytes=1_000_000,drawingBytes=150_000,eventLimit=4000,sampleFrames=120
 // token is a random id for this browser. queue holds matches not yet saved.
 function load(){
  try{
   const saved=JSON.parse(storage().getItem(key))
   return {token:session?.token||saved.token||null,queue:Array.isArray(saved.queue)?saved.queue:[]}
  }catch{return {token:session?.token||null,queue:[]}}
 }
 function change(edit){
  const data=load()
  edit(data)
  let text=JSON.stringify(data)
  while(text.length>queueBytes&&data.queue.length){data.queue.shift();text=JSON.stringify(data)}
  storage().setItem(key,text)
 }
 // Without storage every visit would look like a new player, so stay off.
 try{change(()=>{})}catch{return}

 // ---- Sending ----
 async function request(method,path,token,body,keepalive=false){
  const headers={}
  if(token)headers.Authorization='Bearer '+token
  if(body)headers['Content-Type']='application/json'
  const response=await fetch(api+path,{method,headers,keepalive,body})
  const result=await response.json().catch(()=>({}))
  if(!response.ok)throw Object.assign(Error(result.error||'Server error'),{status:response.status})
  return result
 }
 async function signIn(){
  const {token}=load()
  if(token)return token
  const created=(await request('POST','/v1/players')).token
  change(data=>{data.token=created})
  return created
 }
 const body=({endedAt,...report})=>JSON.stringify({...report,endedAgo:Math.max(0,Date.now()-endedAt)})
 async function signed(send){
  for(let retry=false;;retry=true){
   const token=await signIn()
   try{return await send(token)}
   catch(error){
    // The database no longer knows this token, for example after a reset.
    if(session||error.status!==401||retry)throw error
    change(data=>{data.token=null})
   }
  }
 }
 const put=report=>signed(token=>request('PUT','/v1/reports/'+report.id,token,body(report)))
 // One tab at a time, so two tabs cannot create two players.
 let last=Promise.resolve()
 function alone(task){
  if(navigator.locks)return navigator.locks.request(key,task)
  last=last.then(task,task)
  return last
 }
 const flush=()=>alone(async()=>{
  for(const report of load().queue){
   try{await put(report)}
   catch(error){
    // Never acceptable, so drop it. Anything else can be retried later.
    if(error.status!==400&&error.status!==413)throw error
   }
   // Keep a newer version that was queued while this one was on its way.
   change(data=>{data.queue=data.queue.filter(r=>r.id!==report.id||r.ended!==report.ended||r.frames!==report.frames)})
  }
 }).catch(()=>{})
 function enqueue(report){
  try{change(data=>{data.queue=[...data.queue.filter(r=>r.id!==report.id),report]})}catch{}
 }

 // ---- For scores.js ----
 // Signed in on demand. Rejects with a status when the Worker refuses.
 const call=(method,path,data)=>alone(()=>signed(token=>request(method,path,token,data&&JSON.stringify(data))))
 // Without creating a player for somebody who only looks.
 const look=path=>request('GET',path,load().token)
 // The latest finished match, and whether it has arrived.
 let latest=null
 async function saved(id){
  await flush()
  return !load().queue.some(r=>r.id===id)
 }

 // ---- Practice ----
 // Drawings wait in a list of their own, so that they never push out a match.
 const practiceKey='ink-siege-practice-queue-v1',practiceBytes=300_000,lineBytes=20_000,batchBytes=50_000
 function waiting(){
  try{
   const saved=JSON.parse(storage().getItem(practiceKey))
   return Array.isArray(saved)?saved:[]
  }catch{return []}
 }
 function keepWaiting(list){
  while(list.length&&JSON.stringify(list).length>practiceBytes)list.shift()
  try{storage().setItem(practiceKey,JSON.stringify(list))}catch{}
 }
 // The oldest ones first, as many as fit in a request that may outlive the page.
 function batch(){
  const some=[]
  let bytes=0
  for(const d of waiting()){
   bytes+=JSON.stringify(d).length
   if(some.length&&bytes>batchBytes||some.length===20)break
   some.push(d)
  }
  return some
 }
 const practiceBody=some=>JSON.stringify({drawings:some.map(({at,...d})=>({...d,ago:Math.max(0,Date.now()-at)}))})
 const flushPractice=()=>alone(async()=>{
  for(let some;(some=batch()).length;){
   try{await signed(token=>request('POST','/v1/practice',token,practiceBody(some)))}
   catch(error){if(error.status!==400&&error.status!==413)throw error}
   const sent=new Set(some.map(d=>d.id))
   keepWaiting(waiting().filter(d=>!sent.has(d.id)))
  }
 }).catch(()=>{})
 // done is one finished attempt from practice.js.
 function practice(done){
  if(JSON.stringify(done.lines).length>lineBytes)return
  keepWaiting([...waiting(),{...done,id:crypto.randomUUID(),view:[innerWidth,innerHeight],reader:rules.readerCode,at:Date.now()}])
  if(waiting().length>=10)flushPractice()
 }
 // A page that is going away cannot wait for an answer. Whatever is not known to
 // have arrived is sent again later, and the Worker keeps one copy.
 function sendPractice(leaving=false){
  if(!leaving)return flushPractice()
  const {token}=load(),some=batch()
  if(token&&some.length)request('POST','/v1/practice',token,practiceBody(some),true).catch(()=>{})
 }

 // ---- Rules in force ----
 // Read from the running game, so a tuning change starts a new ruleset by itself.
 function digest(text){
  let a=0xdeadbeef,b=0x41c6ce57
  for(let i=0;i<text.length;i++){
   const c=text.charCodeAt(i)
   a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)
  }
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909)
  b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909)
  return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0')
 }
 const source=text=>[...document.scripts].find(s=>s.textContent.includes(text))?.textContent||''
 const economy=typeof EconomyBattle!=='undefined'
 const rules={
  stats:stats.map(({hint,...s})=>s),
  damage:stats.map((_,a)=>stats.map((_,d)=>damage(a,d))),
  counters,
  formations:formations.map(({description,title,...f})=>f),
  // Who gets a formation's attack and armor. Absent in matches from when it was the
  // whole army.
  bonus:typeof inFormation==='undefined'?null:'members',
  strongAgainst:typeof strongAgainst==='undefined'?null:strongAgainst,
  aiPaces:typeof aiPaces==='undefined'?null:aiPaces,
  // Each map of the main game has its own, see snapshot().
  repairRate:typeof repairRate==='undefined'?null:repairRate,
  tower,
  // Who orders the player's army. Absent in matches from when there were buttons.
  autoOrders:typeof wedgeReach==='undefined'?null:{order:'charge',wedgeReach,formation:'most troops'},
  hammer:typeof hammerCooldown==='undefined'?null:{duration:hammerDuration,cooldown:hammerCooldown,anvilKinds,hammerKinds},
  economy:economy?{prices,upgrades}:null,
  // Changes in code that the numbers above cannot show, such as a multiplier
  // inside a function. Whole script blocks, so new helpers are covered too.
  battleCode:economy?digest(source('class Battle ')+EconomyBattle):null,
  readerCode:digest(source('const soldierModel=')+source('function checkFigure('))
 }

 // The other game keeps its rules in a file, whose text a script cannot see.
 if(!economy)fetch('battle.js').then(async r=>{if(r.ok)rules.battleCode=digest(await r.text())}).catch(()=>{})

 // ---- Drawings ----
 // One entry per sketch. Pausing mid-drawing submits it early, so refused
 // attempts at the same sketch are counted instead of stored again.
 let sketches=new WeakMap(),loose=[],firstTouch=null,pen=null,touches=[]
 const pad=document.getElementById('pad')
 pad.addEventListener('pointerdown',e=>{
  pen=e.pointerType||pen
  // The game's own handler has already added this line.
  if(strokes.length<=1)firstTouch=performance.now()
  touches.length=Math.max(0,strokes.length-1)
  touches.push(performance.now())
 })
 // A new soldier was drawn over one that was not read, from line number n on.
 function restart(n){firstTouch=touches[n]??null}
 pad.addEventListener('keydown',()=>{
  if(!strokes.length){pen='keyboard';firstTouch=performance.now()}
 })
 // used is the troop that was deployed, or -1 when the sketch was refused.
 function sketch(lines,result,used){
  if(!lines.length)return
  let entry=sketches.get(lines)
  if(!entry){
   entry={frame:0,tries:0}
   sketches.set(lines,entry)
   ;(live?live.drawings:loose).push(entry)
  }
  entry.tries++
  entry.frame=live?battle.frame:0
  entry.read=result.error?-1:result.kind
  entry.used=used
  if(result.error)entry.error??=String(result.error).slice(0,80)
  entry.ms=firstTouch===null?null:Math.round(performance.now()-firstTouch)
  entry.color=color
  entry.lines=lines.map(line=>line.map(p=>p.map(Math.round)))
 }

 // It waited in line for ink, and now goes to the field.
 function deployed(lines,kind){
  const entry=sketches.get(lines)
  if(entry)entry.used=kind
 }

 // ---- Timeline ----
 // Seat 0 is the host, or the player against the AI. A guest sees the field
 // mirrored, so every side is turned back to its seat before it is stored.
 let live=null
 function open(b,link){
  const seat=link?.seat||0
  const starters=b.team.map(u=>{
   if(!sketches.has(u.strokes))sketch(u.strokes,{kind:u.kind},u.kind)
   return sketches.get(u.strokes)
  }).filter(Boolean)
  const before=new Set([...loose,...starters])
  loose=[]
  const picked=id=>document.getElementById(id)?.selectedOptions?.[0]?.value||null
  live={
   battle:b,seat,start:performance.now(),events:[],units:new Map(),serial:0,nextSample:b.frame,
   formation:[...b.formation].fill(0),mode:[null,null],hammer:[0,0],level:[0,0],
   // The same entries, because a sketch may be finished after the battle begins.
   drawings:[...before].map(d=>Object.assign(d,{frame:b.frame})),
   report:{
    // After a reload, a player goes on with the report of the same round.
    id:link?.report??crypto.randomUUID(),proof:link?.proof,mode:link?'duel':economy?'economy':'solo',seat,
    room:link?link.code+':'+link.round:null,
    difficulty:link?null:b.difficulty,pace:link||economy?null:picked('pace')
   }
  }
  alone(signIn).catch(()=>{})
 }
 function watch(b,link){
  if(live&&live.battle!==b)close('abandoned')
  if(!live){
   // Somebody can come back to a duel that has just ended.
   if(!b||b.winner!==undefined&&!link)return
   open(b,link)
  }
  const {seat,events}=live,frame=b.frame
  const add=(...event)=>{if(events.length<eventLimit)events.push([frame,...event])}
  // In a room, clouds hide soldiers of the other side from this page. Such a soldier
  // is recorded when it is first seen, and its end only by the report of its owner.
  const clouded=link&&b.map?.sight&&b.winner===undefined
  const present=new Set()
  for(const u of b.units){
   const id=u.id??u
   present.add(id)
   if(live.units.has(id))continue
   const unit={side:u.side^seat,kind:u.kind,number:live.serial++}
   live.units.set(id,unit)
   add('recruit',unit.side,unit.kind,unit.number,...(u.road==null?[]:[u.road]))
  }
  for(const [id,unit] of live.units){
   if(present.has(id)||clouded&&unit.side!==seat)continue
   live.units.delete(id)
   add('lost',unit.side,unit.kind,unit.number)
  }
  const modes=[b.mode,b.otherMode]
  for(const own of [0,1]){
   const side=own^seat
   for(let army=own;army<b.formation.length;army+=2){
    if(b.formation[army]!==live.formation[army])add('formation',side,live.formation[army]=b.formation[army],...(army>1?[army>>1]:[]))
   }
   if(modes[own]!==live.mode[own])add('order',side,live.mode[own]=modes[own])
   const hammer=b.hammerReady?.[own]||0
   if(hammer>live.hammer[own])add('hammer',side)
   live.hammer[own]=hammer
   const level=b.level?.[own]||0
   if(level!==live.level[own])add('mine',side,live.level[own]=level)
  }
  const done=b.winner!==undefined
  if(frame>=live.nextSample||done){
   live.nextSample=frame+sampleFrames
   const army=[0,1].map(()=>stats.map(()=>0))
   for(const u of b.units)army[u.side^seat][u.kind]++
   const seats=pair=>seat?[pair[1],pair[0]]:[...pair]
   add('state',seats(b.hp),army,...(b.gold?[seats(b.gold)]:[]))
  }
  if(done)close('finished')
 }
 // The rules with the map of this match. Absent in matches from before there were
 // maps, which count for the first one.
 function rulesOf({map}){
  if(!map)return rules
  const {name,about,...numbers}=map
  return {...rules,repairRate:map.repair,map:numbers}
 }
 function snapshot(ended){
  const {battle:b,seat,drawings,report,events,start}=live
  const seats=pair=>seat?[pair[1],pair[0]]:[...pair]
  // Later drawings lose their lines first if a match somehow has too many.
  let bytes=0
  const kept=drawings.map(d=>{
   bytes+=JSON.stringify(d.lines).length
   return bytes>drawingBytes?{...d,lines:null}:d
  })
  return {
   ...report,ended,
   winner:b.winner===undefined?null:b.winner===2?2:b.winner^seat,
   hp:seats(b.hp),recruits:seats(b.count),frames:b.frame,
   seconds:Math.round((performance.now()-start)/1000),
   pen,view:[innerWidth,innerHeight],
   rules:rulesOf(b),timeline:events,drawings:kept,endedAt:Date.now()
  }
 }
 function close(ended){
  enqueue(snapshot(ended))
  if(ended==='finished')latest=live.report.id
  live=null
  // The next battle may start from the same sketches.
  flush()
 }
 // A closed tab counts as abandoned. If the player comes back and the match
 // goes on, the finished version replaces this one.
 function stash(send){
  if(!live)return
  const report=snapshot('abandoned')
  enqueue(report)
  const {token}=load(),text=body(report)
  // Browsers cap what may outlive a page at 64 KB. The rest goes next visit.
  if(send&&token&&text.length<60_000)request('PUT','/v1/reports/'+report.id,token,text,true).catch(()=>{})
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stash(false)})
 window.addEventListener('pagehide',e=>stash(!e.persisted))

 window.recorder={watch,sketch,deployed,restart,practice,sendPractice,call,look,saved,get latest(){return latest},notice:
  'We save matches, drawings, your IP address and rough location to improve the game, stop cheating and match nearby players. Names, scores and cities are public.'}
 flush()
 if(waiting().length)flushPractice()
})()
