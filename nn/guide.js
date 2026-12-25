// Animated help: one short introduction and a loop for every combination.
//
// Nothing is filmed. Each scene is a small battle of its own, run by the game's
// Battle, autoFormation, formations and artwork, with the one-line drawings from
// lineSample(). So the help changes together with the game. It never touches the match in play, and
// nothing in here is recorded.
;(()=>{
 const calm=matchMedia('(prefers-reduced-motion: reduce)')
 const style=document.createElement('style')
 style.textContent=`
 .stage{position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;border:3px solid var(--ink);border-radius:14px;background:#cde78b}
 dialog .stage canvas,#manual .stage canvas{position:absolute;inset:0;float:none;width:100%;height:100%;margin:0;background:none;border-radius:0}
 .guideCaption{min-height:2.7em;margin:8px 2px!important;font:17px/1.3 Show,sans-serif;color:var(--ink);text-align:left}
 .guideBar{display:flex;gap:7px;align-items:center}
 dialog .guideBar button{flex:1;margin:0;min-height:42px;padding:4px 8px;font-size:17px}
 .guideTime{height:6px;border-radius:3px;background:#d5e3ee;margin:6px 1px 8px;overflow:hidden}
 .guideTime i{width:100%;height:100%;background:var(--blue);transform-origin:left;transform:scaleX(0)}
 #intro{scroll-margin-top:64px;margin-bottom:14px}
 #intro .stage{max-width:min(100%,calc(48dvh*16/9));margin:auto}
 @media(max-height:520px){#intro .stage{max-width:calc(33dvh*16/9)}.guideCaption{min-height:1.4em;margin:5px 2px!important}dialog .guideBar button{min-height:38px}}
 .stills{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
 #combos{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px;margin:12px 0;text-align:left}
 #combos p{margin:6px 2px;line-height:1.3}
 #combos b{display:block;font:18px Show,sans-serif;color:#205adb}`
 document.head.append(style)
 const title=f=>f.title||f.name

 // ---- What a scene can show. Every one paints itself for a time in seconds. ----
 // Every soldier is drawn along the line that readLine expects, from the green dot.
 function sketch(kinds,seconds,{labels=true,stagger=.35,hold=.5}={}){
  const drawings=kinds.map(k=>({line:dense(lineSample(k)),box:lineBounds(k)}))
  return {paint(c,w,h,t){
   c.fillStyle='#fffefa';c.fillRect(0,0,w,h)
   for(let x=13;x<w;x+=26)path(c,[[x,0],[x,h]],null,'#9bc7ea42',1)
   for(let y=13;y<h;y+=26)path(c,[[0,y],[w,y]],null,'#9bc7ea42',1)
   const columns=kinds.length>4?3:kinds.length,rows=Math.ceil(kinds.length/columns)
   const each=(seconds-hold)/(1+stagger*(kinds.length-1))
   kinds.forEach((kind,i)=>{
    const done=Math.min(1,Math.max(0,t/each-stagger*i))
    const {line,box}=drawings[i],boxW=w/columns,boxH=h/rows,room=boxH-(labels?27:10)
    // One scale for all, so that every soldier has the same height.
    const size=Math.min(...drawings.flatMap(({box})=>[boxW*.86/box.w,(room-4)/box.h]))
    c.save()
    c.translate(boxW*(i%columns+.5)-(box.x+box.w/2)*size,boxH*Math.floor(i/columns)+4+room-(box.y+box.h)*size)
    c.scale(size,size)
    const drawn=Math.ceil(done*line.length)
    if(drawn){
     path(c,line.slice(0,drawn),null,ink,4)
     oval(c,...line[0],5,5,startColor)
     if(done<1)oval(c,...line[drawn-1],5,5,'#ffda54',ink,1.5)
    }
    c.restore()
    if(labels&&done>.6)label(c,stats[kind].name,boxW*(i%columns+.5),boxH*(Math.floor(i/columns)+1)-6,14)
   })
  }}
 }
 function label(c,text,x,y,size,color=ink){
  c.font=size+'px Show,sans-serif';c.textAlign='center'
  c.lineWidth=5;c.strokeStyle='#fffdf4';c.strokeText(text,x,y)
  c.fillStyle=color;c.fillText(text,x,y)
 }
 // A battle without players. The army forms a second after it sets out, so that
 // the change can be seen.
 function fight(own,enemy,{from=5,to=11,castle=500,orders=1}={}){
  let b,land
  const place=(kind,side,x)=>{
   b.recruit({kind,rig:models[kind]},side)
   b.units.at(-1).x=x
  }
  function begin(){
   b=new Battle([],null,'Guide')
   b.frame=1800;b.mode=b.otherMode='charge';b.zoom=1.75;b.ease=true
   b.hp=[500,castle]
   own.forEach((kind,i)=>place(kind,0,from-(i%3)*.45))
   enemy.forEach((kind,i)=>place(kind,1,to+(i%3)*.45))
  }
  return {paint(c,w,h,t){
   if(!b||b.frame>1800+t*60+1)begin()
   while(b.frame<1800+Math.floor(t*60)&&b.winner===undefined){
    b.step()
    if(b.frame>=1800+orders*60&&(b.frame-1800)%60===0)b.form(autoFormation(b.units,0),0)
    // Walk to a new place in the ranks instead of jumping there.
    for(const u of b.units)if(u.rankLane!=null){
     u.seenLane+=(u.rankLane-u.seenLane)*.12
     u.seenDepth+=(u.rankDepth-u.seenDepth)*.12
    }
    if(b.winner!==undefined)b.over=b.frame
   }
   if(b.winner!==undefined)b.fall=Math.min(1,(1800+t*60-b.over)/80)
   if(!land||land.width!==c.canvas.width){
    land=document.createElement('canvas')
    // scenery() reads the size on screen, which a canvas outside the page lacks.
    Object.defineProperties(land,{clientWidth:{value:w},clientHeight:{value:h}})
    scenery(land,true)
   }
   paintBattle(c,b)
   c.save();c.globalCompositeOperation='destination-over';c.drawImage(land,0,0,w,h);c.restore()
   const f=formations[b.formation[0]]
   if(b.formation[0]&&b.winner===undefined)label(c,title(f),w/2,h*.15,Math.max(17,h*.1),'#205adb')
  }}
 }
 // Scenes one after another. Going back starts the scene that is needed again.
 function sequence(parts){
  const length=parts.reduce((n,p)=>n+p.seconds,0)
  return {length,at(t){
   let start=0
   for(const p of parts){
    if(t<start+p.seconds||p===parts.at(-1))return {part:p,time:Math.min(p.seconds,t-start)}
    start+=p.seconds
   }
  }}
 }

 // ---- Playing. One clock for all, and only for what is on screen. ----
 const players=new Set()
 let clock=0,last=0
 function wake(){
  if(!clock&&[...players].some(p=>p.running())){last=performance.now();clock=requestAnimationFrame(tick)}
 }
 function tick(now){
  clock=0
  const passed=Math.min(.1,(now-last)/1000)
  last=now
  for(const p of players){
   if(!p.canvas.isConnected){players.delete(p);continue}
   if(p.running())p.advance(passed)
  }
  if([...players].some(p=>p.running()))clock=requestAnimationFrame(tick)
 }
 const seen=new IntersectionObserver(entries=>{
  for(const e of entries)for(const p of players)if(p.canvas===e.target){p.visible=e.isIntersecting;if(p.visible)p.draw()}
  wake()
 })
 function stopAll(){
  for(const p of players)seen.unobserve(p.canvas)
  players.clear()
  cancelAnimationFrame(clock);clock=0
 }
 dialog.addEventListener('close',stopAll)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()})
 function player(canvas,show,{playing=true,loop=true,start=0,changed}={}){
  let c,time=start
  const p={canvas,visible:false,playing,
   running:()=>p.playing&&p.visible&&!document.hidden&&!calm.matches,
   get time(){return time},
   seek(t){time=t;p.draw()},
   advance(passed){
    time+=passed
    if(time>=show.length){
     if(loop)time%=show.length
     else{time=show.length;p.playing=false}
    }
    p.draw()
   },
   draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w)return
    if(!c||canvas.dataset.size!==w+'x'+h){c=surface(canvas,w,h);canvas.dataset.size=w+'x'+h}
    const {part,time:t}=show.at(time)
    c.clearRect(0,0,w,h)
    part.show.paint(c,w,h,t)
    changed?.(part,time,p)
   }}
  players.add(p);seen.observe(canvas)
  return p
 }
 function stage(name){
  const el=document.createElement('div')
  el.className='stage'
  el.innerHTML='<canvas role="img"></canvas>'
  el.firstChild.ariaLabel=name
  return el
 }

 // ---- Combinations ----
 // Who shows a formation, and against whom. Its own table says how many it needs.
 const casts={
  Phalanx:[[3,3,1,1,1],[2,2,2,2]],Square:[[3,3,2,2],[0,0,0]],Maniple:[[5,5,2],[2,2,2]],
  Triplex:[[2,2,5,5,1],[2,2,2,2]],Tortoise:[[3,3,5,5,5],[4,4,4]],ShieldWall:[[3,3,6,6],[2,2,2]],Hollow:[[6,6,5,5,4],[0,0,0,0]]
 }
 function troops(f){
  const own=(casts[f.name]?.[0]||[]).slice()
  for(const [kind,need] of f.requires)while(own.filter(k=>k===kind).length<need)own.push(kind)
  return own
 }
 const slow=f=>f.speed<=.7
 function combination(f){
  const kinds=f.requires.map(([kind])=>kind)
  return sequence([
   {seconds:2.6,show:sketch(kinds,2.6)},
   {seconds:7,show:fight(troops(f),casts[f.name]?.[1]||[0,0,0],slow(f)?{from:6.2,to:10.5}:{})}
  ])
 }
 const storm=()=>fight([2,2,0,0,0],[],{from:11.3,castle:formations[2].siege?400:220,orders:.8})
 function combinations(box){
  box.replaceChildren()
  const add=(heading,f,show,still)=>{
   const card=document.createElement('div'),screen=stage(heading+' form '+title(f)),text=document.createElement('p')
   text.innerHTML='<b></b><span></span>'
   text.firstChild.textContent=heading
   text.lastChild.textContent=title(f)+' · '+effectText(formations.indexOf(f))
   card.append(screen,text);box.append(card)
   player(screen.firstChild,show,{start:calm.matches?still:0})
  }
  for(const f of formations)if(f.requires)add(f.requires.map(([k,n])=>(n>1?n+' × ':'')+stats[k].name).join(' + '),f,combination(f),5)
  add('Near the red castle',formations[2],sequence([{seconds:7,show:storm()}]),1.2)
 }

 // ---- Introduction, under a minute ----
 function script(){
  const phalanx=formations.find(f=>f.name==='Phalanx'),maniple=formations.find(f=>f.name==='Maniple')
  const combo=(f,lead,draw,battle)=>[
   {seconds:draw,still:draw,text:lead+f.requires.map(([k])=>'a '+stats[k].name).join(' and ')+'...',show:sketch(f.requires.map(([k])=>k),draw)},
   {seconds:battle,still:2.6,text:'...and they form a '+title(f)+' by themselves. The glowing ones get '+effectText(formations.indexOf(f)).split(' · ')[0].toLowerCase()+'.',show:fight(troops(f),casts[f.name][1])}]
  return [
   {seconds:6.5,still:6.5,text:'Draw a soldier in one line: arm, head, body, legs. Straight lines are enough.',show:sketch([0],6.5,{labels:false,hold:1})},
   {seconds:4.5,still:2,text:'Pause, and it joins your army as a soldier.',show:fight([0],[],{from:.5,orders:9})},
   {seconds:9,still:9,text:'Other soldiers start with their weapon or shield. Legionary and Hoplite add a round shield behind the shoulder.',show:sketch([1,2,3,4,5,6],9,{stagger:.45,hold:1})},
   {seconds:8,still:2.5,text:'Your army marches and fights by itself. You keep drawing.',show:fight([2,1,4,0],[0,2,0],{orders:99})},
   ...combo(phalanx,'Some soldiers fight better together. Draw ',3.5,7),
   ...combo(maniple,'Or draw ',3.5,6),
   {seconds:8,still:1.5,text:'Near the red castle they switch to Wedge and tear it down. That wins the battle!',show:storm()}
  ]
 }
 function introduction(box){
  const parts=script(),show=sequence(parts)
  box.replaceChildren()
  if(calm.matches){
   // Without motion: one picture for each step.
   const stills=document.createElement('div')
   stills.className='stills'
   for(const p of parts){
    const card=document.createElement('div'),screen=stage(p.text),text=document.createElement('p')
    text.textContent=p.text
    card.append(screen,text);stills.append(card)
    player(screen.firstChild,sequence([p]),{playing:false,loop:false,start:p.still})
   }
   box.append(stills)
   return
  }
  const screen=stage('Animated introduction'),caption=document.createElement('p'),line=document.createElement('div'),bar=document.createElement('div')
  caption.className='guideCaption';caption.setAttribute('aria-live','polite')
  line.className='guideTime';line.innerHTML='<i></i>'
  bar.className='guideBar'
  const button=(text,fn,cls='')=>{
   const b=document.createElement('button')
   b.type='button';b.textContent=text;b.className=cls;b.onclick=fn
   bar.append(b)
   return b
  }
  const poster='How to play in '+Math.round(show.length)+' seconds'
  let opened=false
  const p=player(screen.firstChild,show,{playing:false,loop:false,start:show.length-6.5,changed(part,time,self){
   const text=opened?part.text:poster
   if(caption.textContent!==text)caption.textContent=text
   line.firstChild.style.transform='scaleX('+(opened?time/show.length:0)+')'
   const label=self.playing?'Pause':opened&&time>=show.length?'Play again':'Play'
   if(play.textContent!==label)play.textContent=label
   again.disabled=skip.disabled=!opened
  }})
  const play=button('Play',()=>{
   if(p.playing)p.playing=false
   else{
    if(!opened||p.time>=show.length)p.seek(0)
    opened=p.playing=true
    // On a small screen, bring picture, caption and buttons into view together.
    box.scrollIntoView({block:'nearest'})
   }
   p.draw();wake()
  },'gold')
  const again=button('Replay',()=>{p.playing=true;p.seek(0);wake()})
  const skip=button('End demo',()=>{p.playing=opened=false;p.seek(show.length-6.5)})
  box.append(screen,caption,line,bar)
  p.draw()
 }

 // The page calls this each time it has written a chapter of the help.
 window.helpScenes={mount(box){
  stopAll()
  const intro=box.querySelector('#intro'),combos=box.querySelector('#combos')
  if(intro)introduction(intro)
  if(combos)combinations(combos)
 }}
})()
