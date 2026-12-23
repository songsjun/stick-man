// A page for practising the drawings: pick a soldier, draw it, see at once what it
// was read as and how long it took. No battle and no opponent.
//
// It uses the paper of the game itself. scheduleAuto() and submitSketch() decide
// when a drawing is finished and what it is, exactly as in a match, and hand the
// answer to judge() here instead of to an army.
;(()=>{
 const style=document.createElement('style')
 style.textContent=`
 #practice,#practiceGuide{display:none}
 .practicing #practice{display:flex;flex-direction:column;gap:8px;min-width:0}
 .practicing aside,.practicing #ghost,.practicing #teachInk{display:none!important}
 .practicing #paper{order:-1}
 .practicing #practiceGuide{display:block;font:16px Show,sans-serif;min-height:34px;border-radius:9px;padding:4px 12px;box-shadow:1px 2px var(--ink)}
 #practiceGuide[aria-pressed=true]{background:#ffda54}
 #practicePick{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px}
 #practicePick button{height:44px;min-height:0;min-width:0;padding:0;font:14px Show,sans-serif;border-radius:9px;border-width:2px;box-shadow:0 1px var(--ink)}
 #practicePick canvas{height:38px;width:auto;max-width:100%}
 #practicePick [aria-pressed=true]{background:#cfe2ff;outline:2px solid var(--blue)}
 #practiceMix[aria-pressed=true]{background:var(--blue);color:white}
 #practiceFigure{flex:1;min-height:0;display:flex}
 #practice .lineFigure{width:100%;height:auto;min-height:150px;margin:0}
 #practiceResult{min-height:42px;display:flex;align-items:center;justify-content:space-between;gap:8px;font:14px/1.25 Text,sans-serif}
 #practiceResult b{font-size:20px;line-height:1.1}
 #practiceResult span{text-align:right;white-space:nowrap;color:#516077}
 #practiceResult.right b{color:#1b7a4c}
 #practiceResult.wrong b{color:#b3480f}
 @media(max-width:900px) and (orientation:portrait),(max-height:560px) and (orientation:landscape){
  .practicing #paper{order:0}
  body.practicing #practice{flex:none;padding:9px 12px;gap:6px}
  #practice .lineFigure{height:clamp(92px,19dvh,170px);min-height:0}
 }
 @media(max-height:560px) and (orientation:landscape){
  body.practicing #practice{flex:0 0 46%}
  #practicePick button{height:36px}#practicePick canvas{height:32px}
  #practice .lineFigure{height:100%}
  #practiceResult{min-height:36px}#practiceResult b{font-size:17px}
 }`
 document.head.append(style)

 const panel=document.createElement('section')
 panel.id='practice'
 panel.innerHTML='<div id="practicePick" aria-label="Soldier to draw"></div><div id="practiceFigure"></div><div id="practiceResult" role="status"><b></b><span></span></div>'
 $('paper').before(panel)
 const guideButton=document.createElement('button')
 guideButton.id='practiceGuide'
 guideButton.textContent='Guide'
 guideButton.setAttribute('aria-pressed','true')
 $('actions').prepend(guideButton)
 const title=$('paper').querySelector('h2 span'),usualTitle=title.textContent

 let active=false,meant=0,mixed=false,guide=true,bag=[],held
 // The sketch on the paper: when the pen first touched it, and what a pause has
 // already said about it. started is null once the time would mean nothing.
 // downs holds when the pen came down for each line.
 let started=null,pen=null,refused=null,downs=[]

 // ---- Best and latest times, in this browser ----
 const key='ink-siege-practice-v1'
 let times=stats.map(()=>[])
 try{
  const saved=JSON.parse(localStorage.getItem(key))
  if(Array.isArray(saved)&&saved.length===stats.length)times=saved.map(t=>Array.isArray(t)?t.filter(Number.isFinite):[])
 }catch{}
 // The first number is the best time, then the five latest.
 function keep(kind,ms){
  const [best=Infinity,...latest]=times[kind]
  times[kind]=[Math.min(best,ms),...latest,ms]
  if(times[kind].length>6)times[kind].splice(1,1)
  try{localStorage.setItem(key,JSON.stringify(times))}catch{}
  return ms<best&&best<Infinity
 }
 const seconds=ms=>(ms/1000).toFixed(1)+' s'
 function record(kind){
  const [best,...latest]=times[kind]
  if(!latest.length)return ''
  return 'Best '+seconds(best)+(latest.length>1?'<br>Last '+latest.length+': '+seconds(latest.reduce((a,b)=>a+b)/latest.length):'')
 }

 function say(text,kind=meant,mood=''){
  $('practiceResult').className=mood
  $('practiceResult').firstChild.textContent=text
  $('practiceResult').lastChild.innerHTML=record(kind)
 }
 const a=kind=>(/^[AEIOU]/.test(stats[kind].name)?'an ':'a ')+stats[kind].name
 function aim(kind){
  meant=kind
  title.textContent='Draw '+a(kind)
  $('practiceFigure').innerHTML=lineFigure(kind)
  picks.forEach((btn,k)=>btn.setAttribute('aria-pressed',k===kind))
  $('practiceMix').setAttribute('aria-pressed',mixed)
 }
 // Every soldier comes once before any comes again.
 function deal(){
  if(!bag.length)bag=stats.map((_,k)=>k).sort(()=>Math.random()-.5)
  const i=bag.findIndex(k=>k!==meant)
  return bag.splice(Math.max(0,i),1)[0]
 }
 function wipe(){
  stopAuto();forget()
  strokes=[];pencil=null;penDown=false;problem=null;pointer=null
  started=null
 }
 function choose(kind){
  settle();wipe()
  mixed=kind===null
  if(mixed)bag=[]
  aim(mixed?deal():kind)
  window.verdict?.clear()
  say('Start at the green dot.')
  paint()
 }
 const picks=stats.map((s,k)=>{
  const btn=document.createElement('button')
  btn.innerHTML='<canvas aria-hidden="true"></canvas>'
  btn.ariaLabel=btn.title=s.name
  lineMiniature(btn.firstChild,k)
  btn.onclick=()=>choose(k)
  $('practicePick').append(btn)
  return btn
 })
 const mix=document.createElement('button')
 mix.id='practiceMix'
 mix.textContent='Mix'
 mix.title='A different soldier each time'
 mix.onclick=()=>choose(null)
 $('practicePick').append(mix)
 guideButton.onclick=()=>{
  guide=!guide
  guideButton.setAttribute('aria-pressed',guide)
  paint()
 }

 // ---- A drawing ----
 function begin(type){
  settle()
  started=performance.now();pen=type
 }
 // These run after the paper's own handlers, so the new line is there already.
 function lineBegins(type){
  if(strokes.length===1)begin(type)
  downs.length=strokes.length-1
  downs.push(performance.now())
 }
 pad.addEventListener('pointerdown',e=>{
  if(active&&pointer===e.pointerId)lineBegins(e.pointerType||'mouse')
 })
 pad.addEventListener('keydown',()=>{
  if(active&&penDown&&strokes.at(-1).length===1)lineBegins('keyboard')
 })
 const interrupt=()=>{started=null;downs=[]}
 // The lines from number n on turned out to be a new soldier, over one that was
 // not read.
 function restart(n){
  if(!active)return
  settle();started=downs[n]??null
 }
 $('help').addEventListener('click',interrupt)
 document.addEventListener('visibilitychange',()=>{
  if(!active||!document.hidden)return
  interrupt();settle()
  window.recorder?.sendPractice?.(true)
 })
 window.addEventListener('pagehide',()=>{if(active){settle();window.recorder?.sendPractice?.(true)}})
 function attempt(result){
  return {
   meant,read:result.error?-1:result.kind,uncertain:!!result.uncertain,error:result.error||null,
   tries:(refused?.tries||0)+1,ms:started===null?null:Math.round(performance.now()-started),
   guide,pen,lines:strokes.map(line=>line.map(p=>p.map(Math.round)))
  }
 }
 // The one place where an attempt is over, read as a soldier or given up.
 function finish(done){
  refused=null
  window.recorder?.practice?.(done)
 }
 function settle(){if(refused)finish(refused)}
 function judge(result){
  const done=attempt(result)
  if(result.error){
   refused=done
   say('Not read. Go on, or start again.',meant,'wrong')
   return
  }
  finish(done);wipe()
  window.verdict?.show(result.kind)
  if(result.kind!==done.meant)say('Read as '+a(result.kind),done.meant,'wrong')
  else{
   const best=done.ms!==null&&keep(done.meant,done.ms)
   if(mixed)aim(deal())
   say(stats[done.meant].name+(done.ms===null?'':' in '+seconds(done.ms))+(best?' · new best!':''),done.meant,'right')
  }
  paint()
 }

 function open(){
  if(active)return
  window.sketchBook?.exit()
  stopAuto()
  held={strokes,problem,color}
  active=true
  color=ink
  document.body.classList.add('practicing')
  choose(mixed?null:meant)
  resize()
 }
 function close(){
  if(!active)return
  settle();wipe()
  window.recorder?.sendPractice?.()
  window.verdict?.clear()
  active=false
  document.body.classList.remove('practicing')
  title.textContent=usualTitle
  ;({strokes,problem,color}=held)
  held=null
  paint()
 }
 // The path to draw stays under the pen while Guide is on.
 function underlay(c,w,h){
  if(!guide)return
  c.save()
  c.setLineDash([8,8]);c.globalAlpha=.42
  lineExample(c,meant,w*.18,h*.16,w*.64,h*.68,'#7890ac',5)
  c.restore()
 }
 window.practice={open,close,judge,restart,underlay,get active(){return active}}
})()
