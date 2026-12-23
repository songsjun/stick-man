// Pictures and short videos of a finished match, for sharing. Everything is made
// in the player's own browser and nothing is uploaded.
//
// The battle is not filmed. watch() keeps where the soldiers stood during the last
// few seconds, and during the seconds with the most kills. That costs next to
// nothing while the player draws, and paintBattle() can paint it again in any size.
// It works for two-player matches too, which cannot be run again here because their
// server decides them.
;(()=>{
 const chinese=/^zh/i.test(new URLSearchParams(location.search).get('lang')||navigator.language)
 const say=(zh,en)=>chinese?zh:en
 const home='https://stickman.kapy.bar/'
 // The same address as a QR code, one number in base 36 for each row.
 const code='jvn27 a7dxd ejkv1 ekpjx ejvx9 a5pa9 jvfy7 24g0 eahxn 2yisi fsqow gn58 jm0hj 3ulm9 720ye cv20h 308vz 2adx jv4uv a709f ejpix ek4in ekmom a6b6c jvu0v'
  .split(' ').map(row=>parseInt(row,36).toString(2).padStart(25,'0'))

 // ---- Remembering ----
 // In frames of the game, 60 a second: a look every 4, the last 5 seconds of them.
 // The best moment is the 4 seconds with the most kills and what follows at once.
 const step=4,memory=300,burst=240,after=36
 let take=null
 function look(b,kills){
  const twins=new Map()
  const units=b.units.map(u=>{
   const twin={...u,key:u.id??u,seenAt:undefined}
   twins.set(u,twin)
   return twin
  })
  return {
   frame:b.frame,kills,units,byKey:new Map(units.map(u=>[u.key,u])),hp:[...b.hp],formation:[...b.formation],since:take.since,
   arrows:b.arrows.filter(a=>twins.has(a.target)).map(a=>({side:a.side,start:a.start,target:a.target.id??a.target}))
  }
 }
 // Runs inside the battle, so nothing that goes wrong here may stop it.
 let broken=false
 function watch(b){
  if(broken)return
  try{remember(b)}catch(error){broken=true;take=null;console.error(error)}
 }
 function remember(b){
  if(take?.battle!==b)take={battle:b,ring:[],best:[],most:0,due:0,next:0,low:500,form:0,since:0,army:new Map()}
  if(take.over||b.frame<1800)return
  take.low=Math.min(take.low,b.hp[1])
  const over=b.winner!==undefined
  if(b.frame<take.next&&!over)return
  take.next=b.frame+step
  if(b.formation[0]!==take.form){take.form=b.formation[0];take.since=b.frame}
  // The player's own drawings, for the picture.
  for(const u of b.units)if(!u.side&&u.rig)take.army.set(u.id??u,{kind:u.kind,rig:u.rig,color:u.color})
  const kills=b.count[1]-b.units.filter(u=>u.side).length,{ring}=take
  ring.push(look(b,kills))
  while(ring[0].frame<b.frame-memory)ring.shift()
  const recent=kills-(ring.findLast(s=>s.frame<=b.frame-burst)??ring[0]).kills
  if(recent>take.most){take.most=recent;take.due=b.frame+after}
  if(take.due&&(b.frame>=take.due||over)){take.best=[...ring];take.due=0}
  take.over=over
 }
 const lowest=b=>take?.battle===b?Math.max(0,take.low):500

 // ---- Painting a remembered moment ----
 // What stands on screen at a frame between two looks.
 function scene(shots,frame,zoom){
  let i=shots.findLastIndex(s=>s.frame<=frame)
  if(i<0)i=0
  const a=shots[i],b=shots[i+1]??a,t=b===a?0:Math.min(1,(frame-a.frame)/(b.frame-a.frame))
  const units=a.units.map(u=>{
   const v=b.byKey.get(u.key)
   if(!v)return {...u}
   const soon=k=>v[k]!=null&&v[k]<=frame
   return {...u,x:u.x+(v.x-u.x)*t,walk:u.walk+(v.walk-u.walk)*t,
    ...(soon('strike')&&{strike:v.strike,aim:v.aim}),...(soon('hurt')&&{hurt:v.hurt,hp:v.hp})}
  })
  const find=new Map(units.map(u=>[u.key,u]))
  return {
   zoom,frame,units,hp:a.hp,formation:a.formation,kills:a.kills,
   arrows:a.arrows.filter(r=>find.has(r.target)).map(r=>({...r,target:find.get(r.target)})),
   glow:{formation:a.formation[0],since:performance.now()-Math.max(0,frame-a.since)/.06}
  }
 }
 // A canvas that is not on the page has no size of its own, which the game's painters read.
 function sheet(w,h,ratio){
  const canvas=document.createElement('canvas')
  Object.defineProperties(canvas,{clientWidth:{value:w},clientHeight:{value:h}})
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  const c=canvas.getContext('2d')
  c.scale(ratio,ratio);c.lineCap='round';c.lineJoin='round'
  return c
 }
 const fonts=',"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif'
 // Rounded where the browser can.
 function plate(c,x,y,w,h,r,color){
  c.fillStyle=color;c.beginPath()
  if(c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h)
  c.fill()
 }
 // One line of text, made smaller until it fits.
 function write(c,text,x,y,size,{color=ink,align='left',width=1000,edge,font='Show'}={}){
  c.textAlign=align;c.textBaseline='alphabetic'
  do c.font=size+'px '+font+fonts
  while(c.measureText(text).width>width&&(size-=2)>14)
  if(edge){c.lineWidth=size*.2;c.strokeStyle=edge;c.strokeText(text,x,y)}
  c.fillStyle=color;c.fillText(text,x,y)
 }
 function qr(c,x,y,size){
  const dot=size/29
  c.fillStyle='#fff';c.fillRect(x,y,size,size)
  c.fillStyle='#000'
  code.forEach((row,j)=>[...row].forEach((on,i)=>{
   // Neighbours overlap a little, so that no light seams appear between them.
   if(on==='1')c.fillRect(x+(i+2)*dot,y+(j+2)*dot,dot+.4,dot+.4)
  }))
 }
 // Everything is laid out on a page 1080 wide. ratio makes it smaller.
 const W=1080
 function studio(H,ratio,battleHeight){
  const c=sheet(W,H,ratio),field=sheet(W,battleHeight,ratio),land=sheet(W,battleHeight,ratio),top=170
  // scenery() picks a size for the screen. Keep a copy in the size needed here.
  const wide=sheet(W,battleHeight,1).canvas
  scenery(wide,true)
  land.drawImage(wide,0,0,W,battleHeight)
  const zoom=1.1*W/11/(battleHeight*.089)
  return {c,H,
   paint(shots,frame,fall){
    c.fillStyle='#b9e6fa';c.fillRect(0,0,W,H)
    c.drawImage(land.canvas,0,top,W,battleHeight)
    const b=scene(shots,frame,zoom)
    if(fall!==undefined){b.fall=fall;b.hp=shots.at(-1).hp}
    paintBattle(field,b)
    c.drawImage(field.canvas,0,top,W,battleHeight)
    c.fillStyle='#fffdf4';c.fillRect(0,0,W,top)
    path(c,[[0,top],[W,top]],null,ink,6)
    c.save();c.translate(48,118);c.rotate(-.03)
    c.lineJoin='round'
    write(c,'INK',0,0,92,{color:'#fffdf4',edge:ink})
    const wide=c.measureText('INK ').width
    write(c,'SIEGE',wide,0,92,{color:'#ffce35',edge:ink})
    c.restore()
    return b
   },
   // The paper under the battle.
   card(info,bottom=0){
    const y=top+battleHeight
    c.fillStyle='#fffefa';c.fillRect(0,y,W,H-y)
    for(let x=27;x<W;x+=54)path(c,[[x,y],[x,H]],null,'#9bc7ea42',2)
    for(let z=y+27;z<H;z+=54)path(c,[[0,z],[W,z]],null,'#9bc7ea42',2)
    path(c,[[0,y],[W,y]],null,ink,6)
    return y
   }
  }
 }
 const counted=kills=>say('杀敌 '+kills,kills+(kills===1?' kill':' kills'))
 // The final words, for the picture and for the end of the video.
 function verdict(s,y,info,army){
  const {c,H}=s,room=H-y
  const title=info.razed?say('攻破红色城堡！','Red castle destroyed!'):info.winner===0?say('守住了，胜利！','Victory!'):info.winner===2?say('平局','Draw'):say('奋战到底','A brave fight')
  write(c,info.name,54,y+76,46,{width:560,color:'#205adb'})
  write(c,title,W-54,y+76,46,{width:380,align:'right',color:info.winner===0?'#1b7a4c':'#7d3a0c'})
  write(c,counted(info.kills),54,y+212,128,{width:560})
  write(c,say('用时 ','in ')+window.scores.lasting(info.frames),W-54,y+206,62,{align:'right',width:400,color:'#516077'})
  if(info.rank){
   plate(c,40,y+242,W-80,86,20,'#ffda54')
   write(c,info.rank,W/2,y+303,52,{align:'center',width:W-130})
  }
  const line=y+(info.rank?350:262),size=170
  qr(c,W-54-size,H-54-size,size)
  write(c,home.replace(/^https:..|\/$/g,''),W-54-size-26,H-66,38,{align:'right',width:480,color:'#205adb'})
  write(c,say('你能超过我吗？','Can you beat me?'),W-54-size-26,H-122,44,{align:'right',width:600})
  // The soldiers this player drew: a row of their own, or beside the address.
  const row=room>700,some=row?army:army.slice(-3),span=row?W-108:390,foot=row?H-54-size-40:H-54
  const each=Math.min(150,span/Math.max(1,some.length)),tall=Math.min(185,foot-line)
  some.forEach((u,i)=>puppet(c,u.rig,54+each*(i+.5),foot,tall*.9,u.color||ink,0,0,1,blue))
 }
 const drawn=()=>[...(take?.army.values()??[])].slice(-7)
 const blobOf=(canvas,type)=>new Promise((done,fail)=>canvas.toBlob(b=>b?done(b):fail(Error('No picture')),type))
 const lastShot=()=>take.ring.at(-1)

 // ---- The picture: the busiest moment ----
 function picture(info){
  const s=studio(1440,1,640),shots=take.best.length?take.best:take.ring
  // The height of the fight, just before the last soldiers of it fell.
  const frame=shots.reduce((a,b)=>b.units.length>=a.units.length?b:a).frame
  s.paint(shots,frame)
  verdict(s,s.card(),info,drawn())
  return blobOf(s.c.canvas,'image/png')
 }

 // ---- The video ----
 const rate=30
 // Best moment, the end, and the result. One piece when they touch.
 function script(){
  const {ring,best}=take,end=lastShot().frame
  const tail=ring.filter(s=>s.frame>=end-150),cuts=[]
  if(best.length&&best.at(-1).frame>=tail[0].frame)cuts.push([...best,...ring.filter(s=>s.frame>best.at(-1).frame)])
  else if(best.length)cuts.push(best,tail)
  else cuts.push(tail)
  const frames=[]
  cuts.forEach((shots,i)=>{
   for(let f=shots[0].frame;f<=shots.at(-1).frame;f+=60/rate)frames.push({shots,frame:f,label:cuts.length>1&&i===0?say('最猛的几秒','Best moment'):say('最后几秒','The end')})
  })
  const last=cuts.at(-1),razed=lastShot().hp.includes(0)
  if(razed)for(let i=1;i<=50;i++)frames.push({shots:last,frame:end,fall:Math.min(1,i/rate/1.35),label:''})
  for(let i=0;i<2.4*rate;i++)frames.push({shots:last,frame:end,fall:razed?1:undefined,result:Math.min(1,i/8)})
  return frames
 }
 function film(s,shot,info,army){
  const b=s.paint(shot.shots,shot.frame,shot.fall)
  const y=s.card()
  if(shot.result!==undefined){
   s.c.save();s.c.globalAlpha=shot.result
   verdict(s,y,info,army)
   s.c.restore()
   return
  }
  const {c,H}=s
  if(shot.label)write(c,shot.label,W-48,112,50,{align:'right',width:460,color:'#205adb'})
  write(c,info.name,54,y+92,56,{width:W-108,color:'#205adb'})
  write(c,counted(shot.fall===undefined?b.kills:info.kills),54,y+300,170,{width:W-108})
  const bar=(z,hp,color,name)=>{
   write(c,name,54,z-14,36,{color:'#516077'})
   plate(c,54,z,W-108,38,19,'#dfe6ee')
   if(hp)plate(c,54,z,Math.max(38,(W-108)*hp/500),38,19,color)
  }
  bar(y+400,b.hp[0],'#2867ec',say('我的城堡','My castle'))
  bar(y+520,b.hp[1],'#ee5943',say('敌方城堡','Enemy castle'))
  write(c,home.replace(/^https:..|\/$/g,''),W/2,H-52,40,{align:'center',color:'#205adb'})
 }
 // H.264 in MP4 is what phones and social apps take. Baseline has no frames out of order.
 const videoSize={width:720,height:1280}
 async function encoderSettings(){
  if(typeof VideoEncoder==='undefined')return null
  for(const codec of ['avc1.42E01F','avc1.42001F','avc1.4D401F','avc1.64001F']){
   const settings={codec,...videoSize,bitrate:4_000_000,framerate:rate,avc:{format:'avc'}}
   try{if((await VideoEncoder.isConfigSupported(settings)).supported)return settings}catch{}
  }
  return null
 }
 async function video(info,progress,stopped){
  const settings=await encoderSettings()
  if(!settings)throw Error('No encoder')
  const s=studio(1920,videoSize.width/W,980),frames=script(),army=drawn()
  const samples=[]
  let config,failure
  const encoder=new VideoEncoder({
   output(chunk,meta){
    config??=meta?.decoderConfig?.description
    const data=new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    samples.push({data,key:chunk.type==='key'})
   },
   error(e){failure=e}
  })
  try{
   encoder.configure(settings)
   for(let i=0;i<frames.length;i++){
    film(s,frames[i],info,army)
    const image=new VideoFrame(s.c.canvas,{timestamp:Math.round(i*1e6/rate),duration:Math.round(1e6/rate)})
    encoder.encode(image,{keyFrame:i%(rate*2)===0})
    image.close()
    progress(i/frames.length)
    // Let the page breathe, and never pile up more than a few frames.
    do await new Promise(r=>setTimeout(r,0))
    while(encoder.encodeQueueSize>6&&!failure)
    if(failure)throw failure
    if(stopped())return null
   }
   await encoder.flush()
   if(failure)throw failure
  }finally{if(encoder.state!=='closed')encoder.close()}
  if(!config||samples.length!==frames.length)throw Error('Incomplete video')
  return new Blob([mp4(samples,new Uint8Array(config.buffer??config,config.byteOffset??0,config.byteLength),videoSize,rate)],{type:'video/mp4'})
 }
 // The smallest MP4 file that holds one video track, with the index in front so
 // that it starts at once. ISO/IEC 14496-12 and -15.
 function mp4(samples,avcC,{width,height},fps){
  const bytes=parts=>{
   const all=parts.map(p=>typeof p==='string'?new TextEncoder().encode(p):p instanceof Uint8Array?p:new Uint8Array(p))
   const out=new Uint8Array(all.reduce((n,p)=>n+p.length,0))
   let at=0
   for(const p of all){out.set(p,at);at+=p.length}
   return out
  }
  const u16=n=>[n>>8&255,n&255],u32=n=>[n>>>24,n>>16&255,n>>8&255,n&255],zeros=n=>Array(n).fill(0)
  const box=(type,...parts)=>{
   const body=bytes(parts)
   return bytes([u32(body.length+8),type,body])
  }
  const full=(type,flags,...parts)=>box(type,u32(flags),...parts)
  const scale=fps*512,each=512,length=samples.length*each
  const matrix=[...u32(65536),...zeros(12),...u32(65536),...zeros(12),...u32(0x40000000)]
  const keys=samples.flatMap((s,i)=>s.key?u32(i+1):[])
  const head=box('ftyp','isom',u32(512),'isomiso2avc1mp41')
  const index=start=>box('moov',
   full('mvhd',0,zeros(8),u32(scale),u32(length),u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(2)),
   box('trak',
    full('tkhd',3,zeros(8),u32(1),zeros(4),u32(length),zeros(8),u16(0),u16(0),u16(0),u16(0),matrix,u32(width*65536),u32(height*65536)),
    box('mdia',
     full('mdhd',0,zeros(8),u32(scale),u32(length),u16(0x55c4),u16(0)),
     full('hdlr',0,zeros(4),'vide',zeros(12),'Ink Siege\0'),
     box('minf',
      full('vmhd',1,zeros(8)),
      box('dinf',full('dref',0,u32(1),full('url ',1))),
      box('stbl',
       full('stsd',0,u32(1),box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),u32(0x480000),u32(0x480000),zeros(4),u16(1),zeros(32),u16(24),u16(65535),box('avcC',avcC))),
       full('stts',0,u32(1),u32(samples.length),u32(each)),
       full('stss',0,u32(keys.length/4),keys),
       full('stsc',0,u32(1),u32(1),u32(samples.length),u32(1)),
       full('stsz',0,u32(0),u32(samples.length),samples.flatMap(s=>u32(s.data.length))),
       full('stco',0,u32(1),u32(start)))))))
  const start=head.length+index(0).length+8
  return bytes([head,index(start),box('mdat',...samples.map(s=>s.data))])
 }

 // ---- Sharing ----
 const style=document.createElement('style')
 style.textContent=`
 dialog:has(.share){padding:14px 16px 16px}
 .share>p{margin:0 0 6px}
 .share>p:empty{display:none}
 .share nav{display:flex;gap:6px}
 .share nav button{flex:1;margin:0!important;min-height:38px;font-size:16px;padding:4px}
 .share [aria-pressed=true]{background:var(--blue);color:white}
 .share .stagePicture{height:min(46dvh,430px);margin:9px 0 0;display:grid;place-items:center}
 .share :is(img,video){max-width:100%;max-height:min(46dvh,430px);border:2px solid var(--ink);border-radius:10px;display:block;-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto}
 .share progress{width:80%;accent-color:var(--blue)}
 .share .pair{display:flex;gap:8px}
 .share .pair>*{flex:1;min-width:0}
 .share .sites{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;margin:10px 0 0;font-size:15px}
 .share .sites a{color:#174db1}
 .share .quiet{box-shadow:none;border-width:2px;min-height:38px;font-size:17px}
 .share small{display:block;margin-top:6px;font-size:12px;color:#516077}
 .share .how{font-size:14px;color:inherit;margin:2px 0 8px;text-align:center}
 .share .how:empty{display:none}`
 document.head.append(style)
 function words(info){
  const time=window.scores.lasting(info.frames)
  return say('我在 INK SIEGE 用 '+time+'消灭了 '+info.kills+' 个敌人'+(info.rank?'，'+info.rank:'')+(/！$/.test(info.rank)?'':'。')+'你能超过我吗？',
   'I beat '+info.kills+(info.kills===1?' enemy':' enemies')+' in '+time+' in INK SIEGE'+(info.rank?' · '+info.rank:'')+(/!$/.test(info.rank)?'':'.')+' Can you beat me?')
 }
 function button(describe){
  if(!take||!take.ring.length)return null
  const btn=document.createElement('button')
  btn.className='blue';btn.textContent=say('分享战绩','Share')
  btn.onclick=()=>open(describe())
  return btn
 }
 // On an iPhone or iPad a download lands in Files. Only the share sheet and a long press
 // on the picture lead to Photos. An iPad says it is a Mac, but no Mac has a touch screen.
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1
 const android=/Android/.test(navigator.userAgent)
 let urls=[]
 // Takes the place of the result in the same dialog and gives it back afterwards.
 function open(info){
  const box=$('dialogBody'),kept=[...box.childNodes],made={}
  urls.forEach(u=>URL.revokeObjectURL(u));urls=[]
  let kind='picture',closed=false,failed=false,serial=0
  const root=document.createElement('div')
  root.className='share'
  // The first line of a dialog is where a friend's wish for a rematch appears.
  root.innerHTML='<p></p><nav></nav><div class="stagePicture"></div><div class="actions"></div><div class="sites"></div><small></small>'
  const [,nav,stage,actions,sites,note]=root.children
  const match=battle
  const gone=()=>closed||!root.isConnected||battle!==match
  function leave(){
   closed=true
   const news=root.firstChild.textContent
   if(news)kept.find(el=>el.tagName==='P').textContent=news
   if(root.isConnected)box.replaceChildren(...kept)
  }
  const act=(text,style,fn)=>{
   const btn=document.createElement('button')
   btn.textContent=text;btn.className=style;btn.onclick=fn
   return btn
  }
  function tabs(){
   nav.replaceChildren(...[['picture',say('图片','Picture')],['video',say('短视频','Video')]].map(([value,text])=>{
    const btn=act(text,'',()=>{if(kind!==value||failed){kind=value;show()}})
    btn.setAttribute('aria-pressed',kind===value)
    return btn
   }))
  }
  function links(){
   const text=words(info),e=encodeURIComponent
   const all=[['X','https://x.com/intent/post?text='+e(text)+'&url='+e(home)],
    ['Facebook','https://www.facebook.com/sharer/sharer.php?u='+e(home)],
    ['WhatsApp','https://wa.me/?text='+e(text+' '+home)],
    [say('微博','Weibo'),'https://service.weibo.com/share/share.php?url='+e(home)+'&title='+e(text)]]
   sites.replaceChildren(...(chinese?all.reverse():all).map(([name,href])=>{
    const a=document.createElement('a')
    a.textContent=name;a.href=href;a.target='_blank';a.rel='noopener noreferrer'
    return a
   }))
   note.textContent=say('这些链接只能带文字，图片和视频要先存好再贴上。','These links carry text only. Save the picture or video first, then add it to your post.')
  }
  async function show(){
   const turn=++serial,mine=()=>turn===serial&&!gone()
   failed=false
   tabs();actions.replaceChildren(back())
   if(!made[kind]){
    const bar=document.createElement('progress')
    bar.setAttribute('aria-label',say('正在制作','Making it'))
    stage.replaceChildren(bar)
    try{
     const blob=kind==='picture'?await picture(info):await video(info,v=>bar.value=v,()=>!mine())
     if(!blob||!mine())return
     const url=URL.createObjectURL(blob)
     urls.push(url)
     made[kind]={url,blob,file:new File([blob],'ink-siege.'+(kind==='picture'?'png':'mp4'),{type:blob.type})}
    }catch(error){
     if(!mine())return
     failed=true
     const p=document.createElement('p')
     p.textContent=error.message==='No encoder'?say('这个浏览器做不了视频，请分享图片。','This browser can’t make videos. Share the picture instead.')
      :say('没做出来，点上面的按钮再试一次。','That didn’t work. Tap the button above to try again.')
     stage.replaceChildren(p)
     return
    }
   }
   if(!mine())return
   const {url,file}=made[kind]
   const view=document.createElement(kind==='picture'?'img':'video')
   view.src=url
   if(kind==='picture')view.alt=words(info)
   else Object.assign(view,{muted:true,loop:true,autoplay:true,playsInline:true,controls:true})
   stage.replaceChildren(view)
   const how=document.createElement('small')
   how.className='how';how.setAttribute('role','status')
   const still=kind==='picture',sheet=navigator.canShare?.({files:[file]})
   const download=()=>{
    const a=document.createElement('a')
    a.href=url;a.download=file.name;a.click()
    if(android)how.textContent=say('已保存，在相册的“下载”（Download）文件夹里。','Saved. Look in the Download folder of your gallery.')
   }
   // Only the file: with a text or a title beside it, an iPhone leaves out Save Image and
   // some apps drop the picture. The picture itself shows the address. The buttons stay
   // usable, because iOS 15 never says that the sheet was closed after Save Image.
   let tapped=-1e9
   const share=()=>{
    // A second tap while the sheet is still opening is refused by the browser. That is no failure.
    if(performance.now()-tapped<1500)return
    tapped=performance.now()
    navigator.share({files:[file]}).catch(failure)
   }
   const failure=error=>{
    if(error.name==='AbortError'||!how.isConnected)return
    how.textContent=!apple?say('没能打开分享，请先保存。','Sharing didn’t open. Save it instead.')
     :still?say('菜单没打开。长按上面的图片，也能存到相册。','The menu didn’t open. Touch and hold the picture to save it to Photos.')
     :say('菜单没打开，改存到“文件”。在那里点共享，再选“存储视频”。','The menu didn’t open, so it goes to Files. Tap Share there and choose Save Video.')
    if(apple&&!still)download()
   }
   const pair=row()
   if(sheet)pair.append(act(say('发送到…','Share to…'),'gold',share))
   if(!apple)pair.append(act(say('保存','Save'),sheet?'':'gold',download))
   else if(sheet){
    pair.append(act(say('存到相册','Save to Photos'),'',share))
    how.textContent=still?say('点开后选“存储图像”，或长按图片。','Then choose Save Image, or touch and hold the picture.')
     :say('点开后选“存储视频”。','Then choose Save Video.')
   }else{
    pair.append(act(say('存到“文件”','Save to Files'),'gold',download))
    how.textContent=still?say('想存到相册，请长按上面的图片。','To save it to Photos, touch and hold the picture.')
     :say('想存到相册：先存到“文件”，在那里点共享，再选“存储视频”。','For Photos: save it to Files, tap Share there and choose Save Video.')
   }
   actions.replaceChildren(pair,how,row(copy(),back()))
  }
  function row(...buttons){
   const div=document.createElement('div')
   div.className='pair'
   div.append(...buttons)
   return div
  }
  const copy=()=>act(say('复制文字链接','Copy text'),'quiet',async e=>{
   const btn=e.currentTarget
   try{await navigator.clipboard.writeText(words(info)+' '+home);btn.textContent=say('已复制','Copied')}
   catch{btn.textContent=say('复制不了','Can’t copy')}
  })
  const back=()=>act(say('返回','Back'),'quiet',leave)
  box.replaceChildren(root)
  dialog.scrollTop=0
  links();show()
 }
 window.film={watch,lowest,button,picture,video,script,mp4,get take(){return take}}
})()
