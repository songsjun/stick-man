// The player's name, the two leaderboards and what a finished match shows.
// The Worker decides every place on a board, see server/src/scores.js. Where no
// Worker can be reached, the game shows kills and time and leaves the rest out.
;(()=>{
 const recorder=window.recorder
 const style=document.createElement('style')
 style.textContent=`
 #lounge .nameField{margin:10px 0 0;font-size:14px;line-height:1.3}
 #lounge .nameField input{margin-top:4px;-webkit-user-select:text;user-select:text;text-overflow:ellipsis}
 #lounge .nameField small{display:block;margin-top:3px;color:#516077;font-size:12px}
 #lounge .nameField .bad{color:#b3480f}
 #lounge:has(.nameField) button{margin-top:11px}
 #lounge:has(.nameField) #notice{font-size:13px;line-height:1.35;margin-top:11px}
 @media(max-width:500px){.lobby #lounge:has(.nameField){padding:14px 20px 16px}}
 /* The first screen fits small phones without scrolling. */
 @media(max-width:500px) and (max-height:700px){
  #lounge:has(.nameField) button{margin-top:8px;min-height:46px;padding-block:6px}
  #lounge:has(.nameField) button.quiet{min-height:36px}
  #lounge:has(.nameField) #notice{font-size:12px;line-height:1.3;margin-top:8px}
 }
 @media(max-width:500px) and (max-height:620px){
  .lobby #lounge:has(.nameField){padding:4px 20px 10px}
  .lobby #lounge:has(.nameField):not(:has(#roomCode)) h2{display:none}
 }
 .result{text-align:center}
 .result .tally{font:clamp(20px,5.6vw,25px)/1.2 Show,sans-serif;color:var(--ink);margin:2px 0 4px}
 .result .place{font:clamp(18px,5vw,22px)/1.25 Show,sans-serif;color:#1c55c9;margin:0 0 4px}
 .result .record{background:#ffda54;color:var(--ink);border-radius:9px;padding:3px 8px}
 .result .goal{font-size:15px;color:#7d3a0c;margin:6px 0 0}
 .result .aside{font-size:13px;margin:4px 0 0}
 .ranks{list-style:none;margin:6px 0 0;padding:0;font-size:15px;text-align:left}
 .ranks li{display:grid;grid-template-columns:1.9em minmax(0,1fr) auto 2.5em;gap:0 6px;align-items:center;padding:3px 7px;border-radius:8px;line-height:1.15}
 .ranks li>:first-child{grid-row:span 2;font:16px Show,sans-serif;color:#516077}
 /* A city and a dinosaur take two lines on a phone. */
 .ranks .who{grid-row:span 2;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
 .ranks li>:nth-child(3){text-align:right;font:16px Show,sans-serif}
 .ranks li>:nth-child(4){text-align:right;color:#516077;font-size:14px}
 .ranks small{grid-column:3/5;text-align:right;font-size:11px;color:#6c7a8f}
 .ranks li:not(:has(small))>*{grid-row:1}
 @media(max-width:380px){.ranks .who{font-size:13.5px}}
 .ranks .me{background:#fff0b3;box-shadow:inset 0 0 0 2px #ffbf1f}
 .ranks .gap{justify-content:center;display:block;text-align:center;padding:0;color:#8a97a8}
 dialog:has(.result){padding:18px 18px 20px}
 dialog:has(.result) h2{margin:2px 0 4px}
 dialog:has(.result)>#dialogBody>p:first-of-type{margin:0 0 4px;font-size:13px}
 dialog:has(.result) button{margin-top:9px}
 #dialogBody:has(>.result)>button:nth-last-of-type(-n+2){display:inline-block;width:calc(50% - 4px)}
 #dialogBody:has(>.result)>button:last-of-type{margin-left:8px}
 #boards select{display:block;width:100%;margin-top:8px;min-height:38px;font:16px Text;color:var(--ink);background:#e6f1ff;border:2px solid;border-radius:10px;padding:4px 8px}
 #boards nav{display:flex;gap:6px;margin-top:8px}
 #boards nav button{flex:1;margin:0;min-height:38px;font-size:16px;padding:4px}
 #boards nav [aria-pressed=true]{background:var(--blue);color:white}
 #boards .ranks{min-height:210px}
 @media(max-height:660px){#boards:has(select) .ranks{min-height:150px}}
 #boards label{display:block;margin-top:10px;font-size:14px}
 `
 document.head.append(style)
 const make=(tag,name,text)=>{
  const el=document.createElement(tag)
  if(name)el.className=name
  if(text!==undefined)el.textContent=text
  return el
 }

 // ---- Names ----
 const key='ink-siege-name-v1'
 const dinosaurs=(
  'Dilophosaurus T-Rex Triceratops Stegosaurus Brachiosaurus Diplodocus Velociraptor Ankylosaurus '+
  'Spinosaurus Allosaurus Iguanodon Parasaurolophus Corythosaurus Maiasaura Deinonychus Ornithomimus '+
  'Gallimimus Troodon Pachycephalosaurus Styracosaurus Pachyrhinosaurus Albertosaurus Edmontosaurus '+
  'Centrosaurus Chasmosaurus Daspletosaurus Gorgosaurus Carnotaurus Baryonyx Therizinosaurus Microraptor '+
  'Sinosauropteryx Oviraptor Protoceratops Psittacosaurus Mamenchisaurus Plateosaurus Coelophysis '+
  'Compsognathus Eoraptor Brontosaurus Camarasaurus Argentinosaurus Giganotosaurus Carcharodontosaurus '+
  'Ceratosaurus Cryolophosaurus Kentrosaurus Tuojiangosaurus Euoplocephalus'
 ).split(' ')
 // sent is the name the Worker has, given the one made up here. chosen: the player
 // typed it. A draft has no city yet, because the Worker could not be asked.
 let me={name:'',given:'',sent:null,chosen:false,draft:true}
 try{me={...me,...JSON.parse((window.inkAccount?.session?sessionStorage:localStorage).getItem(key))}}catch{}
 const keep=change=>{
  Object.assign(me,change)
  try{(window.inkAccount?.session?sessionStorage:localStorage).setItem(key,JSON.stringify(me))}catch{}
 }
 const pick=list=>list[Math.floor(Math.random()*list.length)]
 // 26 letters fit on the smallest phones and the Worker accepts 32, so a long city
 // gets one of the shorter animals. The Worker takes no dots, which could make a web
 // address, and no brackets, commas or slashes: "Biel/Bienne" becomes Biel.
 function usual(city){
  const short=city?.replace(/[(,/].*|\./g,'').trim(),place=short?short+' ':''
  for(const most of [26,32]){
   const fits=dinosaurs.filter(animal=>(place+animal).length<=most)
   if(fits.length)return place+pick(fits)
  }
  return pick(dinosaurs)
 }
 // Names made up here were once in Chinese for some players. Those get a new one.
 // A name that a player typed stays, in any language.
 if(/\p{Script=Han}/u.test(me.given)){
  const name=usual()
  keep({given:name,draft:true,...(!me.chosen&&{name})})
 }
 if(!me.name){const name=usual();keep({name,given:name})}
 let refused=false
 const fields=new Set()
 const refresh=()=>{
  for(const f of fields){if(!f.isConnected)fields.delete(f);else f.update()}
 }
 if(me.draft&&recorder)recorder.look('/v1/place').then(({city})=>{
  const given=city?usual(city):me.given
  keep({given,draft:false,...(!me.chosen&&{name:given})});refresh()
  // The boards show the old one until the Worker has this one.
  if(me.sent)send()
 },()=>{})
 // True once the Worker has the name.
 async function send(){
  if(!recorder||me.sent===me.name)return !!recorder
  const name=me.name
  try{
   await recorder.call('PUT','/v1/name',{name})
   keep({sent:name});return true
  }catch(error){
   if(error.status===422&&me.name===name){
    // Back to the last good one. A typed name that is refused never shows anywhere.
    refused=me.chosen
    // Even a name made up here could be refused, because of a city. A dinosaur alone is not.
    if(!me.chosen)keep({given:usual()})
    keep({name:me.chosen&&me.sent||me.given,chosen:me.chosen&&!!me.sent&&me.sent!==me.given})
    refresh()
   }
   return false
  }
 }
 // The page around the field can change while somebody types, for example when a
 // friend is ready. pause() keeps what is there and field() goes on with it.
 let unfinished=null
 function pause(){
  const input=document.activeElement
  if(!input?.closest('.nameField'))return
  unfinished=input.value
  input.onblur=null
 }
 function field(){
  const label=make('label','nameField','Your name')
  const input=make('input'),note=make('small')
  input.maxLength=32;input.autocomplete='off';input.spellcheck=false;input.enterKeyHint='done'
  input.setAttribute('autocapitalize','off')
  label.append(input,note)
  label.update=()=>{
   if(document.activeElement!==input)input.value=me.name
   note.className=refused?'bad':''
   note.textContent=refused?'That name can’t be used. Try another.'
    :'Public. Use a nickname, not your real name.'
  }
  // A tap empties the field. Leaving it empty brings the old name back.
  input.onfocus=()=>{input.value='';input.placeholder=me.name}
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();input.blur()}}
  input.onblur=()=>{
   const name=input.value.replace(/\s+/g,' ').trim()
   if(name&&name!==me.name){
    refused=false
    keep({name,chosen:true})
    send()
   }
   input.value=me.name;label.update()
  }
  fields.add(label);label.update()
  if(unfinished!==null){
   const text=unfinished
   unfinished=null
   queueMicrotask(()=>{input.focus();input.value=text})
  }
  return label
 }

 // ---- Words ----
 const clock=frames=>{
  const s=Math.round(frames/60)
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
 }
 function lasting(frames){
  const s=Math.round(frames/60),m=Math.floor(s/60)
  return (m?m+'m ':'')+s%60+'s'
 }
 const nth=n=>'#'+n
 const where=s=>s.scope==='city'?s.city:'Worldwide'
 function rankLine(s,map){
  const place=where(s)
  return (maps.length>1?map.name+' · ':'')+place+' rank '+nth(s.rank)+(s.record==='board'?' · New record!':'')
 }
 function goalLine({name,kills,frames}){
  const who=name??'the player ahead'
  if(kills)return kills+' more '+(kills>1?'kills':'kill')+' to pass '+who
  const s=(Math.floor(frames/6)+1)/10
  return 'Same kills. '+s+'s faster passes '+who
 }
 function rows(list){
  const ol=make('ol','ranks')
  for(const r of list){
   const li=make('li',r.me?'me':'')
   const who=make('span','who',r.name??'Nameless dino')
   li.append(make('span','',r.rank),who,make('span','',r.kills+(r.kills===1?' kill':' kills')),make('span','',clock(r.frames)))
   if(r.difficulty)li.append(make('small','',r.difficulty+' · '+r.pace))
   ol.append(li)
  }
  return ol
 }

 // ---- The end of a match ----
 const wait=ms=>new Promise(done=>setTimeout(done,ms))
 // What the picture and the video say about this match.
 let summary=null
 function result(match){
  const box=$('dialogBody'),buttons=[...box.querySelectorAll(':scope>button')]
  const kills=match.count[1]-match.units.filter(u=>u.side).length,frames=Math.max(0,match.frame-1800)
  const razed=match.winner===0&&match.hp[1]===0
  summary={name:me.name,kills,frames,winner:match.winner,razed,rank:''}
  const panel=make('div','result')
  panel.append(make('p','tally',kills+(kills===1?' kill in ':' kills in ')+lasting(frames)))
  const news=make('div');news.setAttribute('role','status')
  panel.append(news)
  buttons[0].before(panel)
  const share=window.film?.button(()=>({...summary,name:me.name}))
  if(share)buttons[0].after(share)
  const tell=(...items)=>news.replaceChildren(...items)
  if(!razed){
   // No rank without a destroyed castle, so show how near it was.
   const low=window.film?.lowest(match)??match.map.castle
   tell(make('p','goal',match.winner===0
    ?'You won on time! Destroy the red castle to get on the leaderboard. Its lowest was '+low+' HP.'
    :low<match.map.castle?'The red castle was down to '+low+' HP. Destroy it to get on the leaderboard!'
    :'Destroy the red castle to get on the leaderboard!'))
   return
  }
  const id=recorder?.latest
  if(!id)return
  tell(make('p','aside','Finding your rank…'))
  find(id,match).then(s=>{
   if(!s.counted){
    tell(make('p','aside',s.reason==='waiting'
     ?'This counts once your friend’s record arrives too.'
     :'This match was not counted.'))
    return
   }
   summary.rank=rankLine(s,match.map)
   const place=make('p','place',summary.rank)
   if(s.record==='board')place.classList.add('record')
   place.append(make('small','',' of '+s.total))
   const items=[place]
   if(s.record==='own')items.push(make('p','goal','Your new personal best!'))
   if(s.near.length>1)items.push(rows(s.near))
   if(s.goal)items.push(make('p','goal',goalLine(s.goal)))
   if(s.best)items.push(make('p','aside','Your best: '+s.best.kills+' kills in '+lasting(s.best.frames)+', '+nth(s.best.rank)))
   if(!s.listed)items.push(make('p','aside','You are hidden, so nobody else sees this.'))
   tell(...items)
  }).catch(()=>tell(make('p','aside','The leaderboard can’t be reached. Your score is kept here and sent later.')))
 }
 async function find(id,match){
  if(!await recorder.saved(id))throw Error('Not sent')
  await send()
  // The other player's report of a duel usually arrives within a few seconds.
  for(let i=0;;i++){
   const s=await recorder.call('GET','/v1/scores/'+id)
   if(s.reason!=='waiting'||i===5||battle!==match)return s
   await wait(2000)
  }
 }

 // ---- The boards, from the menu ----
 let board='solo',scope='city'
 function open(){
  // Each map has boards of its own. Start with the one the player chose.
  let map=chosenMap()
  modal('<div id="boards"><h2>'+title+'</h2>'+(maps.length>1?'<select aria-label="Map"></select>':'')+'<nav class="kind"></nav><nav class="scope"></nav><div role="status"></div></div>',[['Close',()=>{},'blue']])
  const root=$('boards'),list=root.querySelector('[role=status]')
  let asked=0
  const select=root.querySelector('select')
  if(select){
   select.append(...maps.map(m=>new Option(m.name,m.id)))
   select.value=map.id
   select.onchange=()=>{map=findMap(select.value);show()}
  }
  const tabs=(nav,options,chosen,choose)=>nav.replaceChildren(...options.map(([value,text])=>{
   const btn=make('button','',text)
   btn.setAttribute('aria-pressed',value===chosen)
   btn.onclick=()=>{choose(value);show()}
   return btn
  }))
  let city=''
  async function show(){
   tabs(root.querySelector('.kind'),[['solo','Against AI'],['duel','Two players']],board,v=>board=v)
   tabs(root.querySelector('.scope'),[['city',city||'My city'],['world','Worldwide']],scope,v=>scope=v)
   const n=++asked
   const line=text=>list.replaceChildren(make('p','',text))
   line('Loading…')
   try{
    const b=await recorder.look('/v1/boards/'+board+'/'+scope+(map===maps[0]?'':'?map='+map.id))
    if(n!==asked)return
    if(b.city&&!city){city=b.city;root.querySelector('.scope button').textContent=city}
    if(b.needed&&b.total)return line(b.city+' has '+b.total+' of the '+b.needed+' players it needs for a board of its own.')
    if(!b.rows.length)return line('Nobody is here yet. Destroy the red castle and be the first!')
    const ol=rows(b.rows)
    if(b.own)ol.append(make('li','gap','⋯'),...rows([b.own]).children)
    list.replaceChildren(ol,make('p','','Players: '+b.total+'. More kills first, then the shorter battle.'))
   }catch{
    if(n===asked)line('The leaderboard can’t be reached now.')
   }
  }
  // Anyone may leave the boards. Their scores come back when they tick it again.
  const label=make('label'),listed=make('input')
  listed.type='checkbox';listed.checked=me.listed!==false
  label.append(listed,' Let others see me on the leaderboards')
  listed.onchange=async()=>{
   listed.disabled=true
   try{await recorder.call('PUT','/v1/name',{listed:listed.checked});keep({listed:listed.checked})}
   catch{listed.checked=!listed.checked}
   listed.disabled=false;show()
  }
  root.append(label)
  show()
 }
 const title='Leaderboard'
 window.scores={field,pause,result,open,title,ranked:!!recorder,lasting}
})()
