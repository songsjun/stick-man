// The player's name, the two leaderboards and what a finished match shows.
// The Worker decides every place on a board, see server/src/scores.js. Where no
// Worker can be reached, the game shows kills and time and leaves the rest out.
;(()=>{
 const chinese=/^zh/i.test(new URLSearchParams(location.search).get('lang')||navigator.language)
 const say=(zh,en)=>chinese?zh:en
 const recorder=window.recorder
 const style=document.createElement('style')
 style.textContent=`
 #lounge .nameField{margin:10px 0 0;font-size:14px;line-height:1.3}
 #lounge .nameField input{margin-top:4px;-webkit-user-select:text;user-select:text}
 #lounge .nameField small{display:block;margin-top:3px;color:#516077;font-size:12px}
 #lounge .nameField .bad{color:#b3480f}
 #lounge:has(.nameField) button{margin-top:11px}
 #lounge:has(.nameField) #notice{font-size:13px;line-height:1.35;margin-top:11px}
 @media(max-width:500px){.lobby #lounge:has(.nameField){padding:14px 20px 16px}}
 .result{text-align:center}
 .result .tally{font:clamp(20px,5.6vw,25px)/1.2 Show,sans-serif;color:var(--ink);margin:2px 0 4px}
 .result .place{font:clamp(18px,5vw,22px)/1.25 Show,sans-serif;color:#1c55c9;margin:0 0 4px}
 .result .record{background:#ffda54;color:var(--ink);border-radius:9px;padding:3px 8px}
 .result .goal{font-size:15px;color:#7d3a0c;margin:6px 0 0}
 .result .aside{font-size:13px;margin:4px 0 0}
 .ranks{list-style:none;margin:6px 0 0;padding:0;font-size:15px;text-align:left}
 .ranks li{display:grid;grid-template-columns:2.6em minmax(0,1fr) auto 3.1em;gap:6px;align-items:center;padding:3px 7px;border-radius:8px;line-height:1.15}
 .ranks li>:first-child{font:16px Show,sans-serif;color:#516077}
 .ranks li>:nth-child(3){font:16px Show,sans-serif}
 .ranks li>:last-child{text-align:right;color:#516077;font-size:14px}
 .ranks .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .ranks small{display:block;font-size:11px;color:#6c7a8f}
 .ranks .me{background:#fff0b3;box-shadow:inset 0 0 0 2px #ffbf1f}
 .ranks .gap{justify-content:center;display:block;text-align:center;padding:0;color:#8a97a8}
 dialog:has(.result){padding:18px 18px 20px}
 dialog:has(.result) h2{margin:2px 0 4px}
 dialog:has(.result)>#dialogBody>p:first-of-type{margin:0 0 4px;font-size:13px}
 dialog:has(.result) button{margin-top:9px}
 #boards nav{display:flex;gap:6px;margin-top:8px}
 #boards nav button{flex:1;margin:0;min-height:38px;font-size:16px;padding:4px}
 #boards nav [aria-pressed=true]{background:var(--blue);color:white}
 #boards .ranks{min-height:210px}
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
 // Written as Cloudflare spells them, without accents. Any other city keeps its own spelling.
 const cityNames=new Map([...(
  'Edmonton埃德蒙顿,Calgary卡尔加里,Red Deer红鹿市,Lethbridge莱斯布里奇,St. Albert圣艾伯特,Sherwood Park舍伍德公园,Banff班夫,Jasper贾斯珀,Canmore坎莫尔,Fort McMurray麦克默里堡,Grande Prairie大草原城,Medicine Hat梅迪辛哈特,Vancouver温哥华,Richmond列治文,Burnaby本拿比,Surrey素里,Coquitlam高贵林,Victoria维多利亚,Kelowna基洛纳,Whitehorse白马市,Yellowknife黄刀镇,Saskatoon萨斯卡通,Regina里贾纳,Winnipeg温尼伯,Toronto多伦多,Markham万锦,Mississauga密西沙加,Scarborough士嘉堡,North York北约克,Richmond Hill列治文山,Brampton布兰普顿,Hamilton汉密尔顿,Kitchener基奇纳,Waterloo滑铁卢,Guelph圭尔夫,Kingston金斯顿,Windsor温莎,London伦敦,Ottawa渥太华,Gatineau加蒂诺,Montreal蒙特利尔,Laval拉瓦尔,Quebec魁北克城,Halifax哈利法克斯,Moncton蒙克顿,Fredericton弗雷德里克顿,'+
  'New York纽约,Brooklyn布鲁克林,Queens皇后区,Flushing法拉盛,Boston波士顿,Cambridge剑桥,Philadelphia费城,Pittsburgh匹兹堡,Washington华盛顿,Baltimore巴尔的摩,Atlanta亚特兰大,Miami迈阿密,Orlando奥兰多,Tampa坦帕,Chicago芝加哥,Detroit底特律,Ann Arbor安娜堡,Cleveland克利夫兰,Columbus哥伦布,Cincinnati辛辛那提,Indianapolis印第安纳波利斯,Minneapolis明尼阿波利斯,St Louis圣路易斯,Kansas City堪萨斯城,Dallas达拉斯,Houston休斯敦,Austin奥斯汀,San Antonio圣安东尼奥,Plano普莱诺,Denver丹佛,Salt Lake City盐湖城,Phoenix凤凰城,Las Vegas拉斯维加斯,Los Angeles洛杉矶,Irvine尔湾,Pasadena帕萨迪纳,San Diego圣迭戈,San Francisco旧金山,San Jose圣何塞,Oakland奥克兰,Fremont弗里蒙特,Palo Alto帕洛阿尔托,Mountain View山景城,Cupertino库比蒂诺,Sacramento萨克拉门托,Portland波特兰,Seattle西雅图,Bellevue贝尔维尤,Redmond雷德蒙德,Honolulu檀香山,Anchorage安克雷奇,'+
  'Mexico City墨西哥城,Sao Paulo圣保罗,Rio de Janeiro里约热内卢,Buenos Aires布宜诺斯艾利斯,Santiago圣地亚哥,Lima利马,Bogota波哥大,Manchester曼彻斯特,Birmingham伯明翰,Liverpool利物浦,Leeds利兹,Edinburgh爱丁堡,Glasgow格拉斯哥,Oxford牛津,Dublin都柏林,Paris巴黎,Lyon里昂,Marseille马赛,Berlin柏林,Munich慕尼黑,Hamburg汉堡,Frankfurt法兰克福,Frankfurt am Main法兰克福,Cologne科隆,Dusseldorf杜塞尔多夫,Vienna维也纳,Zurich苏黎世,Geneva日内瓦,Amsterdam阿姆斯特丹,Rotterdam鹿特丹,The Hague海牙,Brussels布鲁塞尔,Copenhagen哥本哈根,Stockholm斯德哥尔摩,Oslo奥斯陆,Helsinki赫尔辛基,Reykjavik雷克雅未克,Madrid马德里,Barcelona巴塞罗那,Lisbon里斯本,Rome罗马,Milan米兰,Venice威尼斯,Florence佛罗伦萨,Athens雅典,Istanbul伊斯坦布尔,Warsaw华沙,Prague布拉格,Budapest布达佩斯,Moscow莫斯科,Cairo开罗,Cape Town开普敦,Johannesburg约翰内斯堡,Nairobi内罗毕,Dubai迪拜,Doha多哈,Tel Aviv特拉维夫,'+
  'Beijing北京,Shanghai上海,Guangzhou广州,Shenzhen深圳,Chengdu成都,Chongqing重庆,Tianjin天津,Wuhan武汉,Hangzhou杭州,Nanjing南京,Suzhou苏州,Xi\'an西安,Xian西安,Changsha长沙,Zhengzhou郑州,Qingdao青岛,Jinan济南,Dalian大连,Shenyang沈阳,Harbin哈尔滨,Changchun长春,Xiamen厦门,Fuzhou福州,Hefei合肥,Nanchang南昌,Kunming昆明,Guiyang贵阳,Nanning南宁,Haikou海口,Sanya三亚,Taiyuan太原,Shijiazhuang石家庄,Lanzhou兰州,Xining西宁,Yinchuan银川,Urumqi乌鲁木齐,Lhasa拉萨,Hohhot呼和浩特,Ningbo宁波,Wenzhou温州,Wuxi无锡,Dongguan东莞,Foshan佛山,Zhuhai珠海,Zhongshan中山,Hong Kong香港,Kowloon九龙,Macau澳门,Macao澳门,Taipei台北,New Taipei City新北,Taoyuan桃园,Taichung台中,Tainan台南,Kaohsiung高雄,Hsinchu新竹,'+
  'Tokyo东京,Osaka大阪,Kyoto京都,Yokohama横滨,Nagoya名古屋,Fukuoka福冈,Sapporo札幌,Seoul首尔,Busan釜山,Incheon仁川,Singapore新加坡,Kuala Lumpur吉隆坡,George Town乔治市,Johor Bahru新山,Bangkok曼谷,Chiang Mai清迈,Hanoi河内,Ho Chi Minh City胡志明市,Manila马尼拉,Jakarta雅加达,New Delhi新德里,Mumbai孟买,Bengaluru班加罗尔,Sydney悉尼,Melbourne墨尔本,Brisbane布里斯班,Perth珀斯,Adelaide阿德莱德,Canberra堪培拉,Gold Coast黄金海岸,Auckland奥克兰,Wellington惠灵顿,Christchurch基督城'
 ).matchAll(/([^,\u4e00-\u9fff]+)([\u4e00-\u9fff]+)/g)].map(([,en,zh])=>[en,zh]))
 const cityName=city=>{
  if(!city)return ''
  return chinese&&cityNames.get(city.normalize('NFD').replace(/\p{M}/gu,''))||city
 }
 const dinosaurs=[...('双脊龙Dilophosaurus,霸王龙T-Rex,三角龙Triceratops,剑龙Stegosaurus,腕龙Brachiosaurus,梁龙Diplodocus,迅猛龙Velociraptor,甲龙Ankylosaurus,棘龙Spinosaurus,异特龙Allosaurus,禽龙Iguanodon,副栉龙Parasaurolophus,盔龙Corythosaurus,慈母龙Maiasaura,恐爪龙Deinonychus,似鸟龙Ornithomimus,似鸡龙Gallimimus,伤齿龙Troodon,肿头龙Pachycephalosaurus,戟龙Styracosaurus,厚鼻龙Pachyrhinosaurus,艾伯塔龙Albertosaurus,埃德蒙顿龙Edmontosaurus,尖角龙Centrosaurus,开角龙Chasmosaurus,惧龙Daspletosaurus,蛇发女怪龙Gorgosaurus,食肉牛龙Carnotaurus,重爪龙Baryonyx,镰刀龙Therizinosaurus,小盗龙Microraptor,中华龙鸟Sinosauropteryx,窃蛋龙Oviraptor,原角龙Protoceratops,鹦鹉嘴龙Psittacosaurus,马门溪龙Mamenchisaurus,板龙Plateosaurus,腔骨龙Coelophysis,美颌龙Compsognathus,始盗龙Eoraptor,雷龙Brontosaurus,圆顶龙Camarasaurus,阿根廷龙Argentinosaurus,南方巨兽龙Giganotosaurus,鲨齿龙Carcharodontosaurus,角鼻龙Ceratosaurus,冰脊龙Cryolophosaurus,钉状龙Kentrosaurus,沱江龙Tuojiangosaurus,包头龙Euoplocephalus').matchAll(/([\u4e00-\u9fff]+)([\w-]+)/g)].map(([,zh,en])=>say(zh,en))
 // sent is the name the Worker has, given the one made up here. chosen: the player
 // typed it. A draft has no city yet, because the Worker could not be asked.
 let me={name:'',given:'',sent:null,chosen:false,draft:true}
 try{me={...me,...JSON.parse(localStorage.getItem(key))}}catch{}
 const keep=change=>{
  Object.assign(me,change)
  try{localStorage.setItem(key,JSON.stringify(me))}catch{}
 }
 const pick=list=>list[Math.floor(Math.random()*list.length)]
 function usual(city){
  // The Worker takes no dots, which could make a web address.
  const animal=pick(dinosaurs),place=cityName(city).replace(/\./g,'')
  const gap=chinese&&/[\u4e00-\u9fff]$/.test(place)?'':' '
  // The Worker accepts 32 Latin letters, and a Chinese character counts as two.
  const name=place?place+gap+animal:animal
  return [...name].reduce((n,c)=>n+(c>'\u2e80'?2:1),0)>32?animal:name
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
  const label=make('label','nameField',say('你的名字','Your name'))
  const input=make('input'),note=make('small')
  input.maxLength=32;input.autocomplete='off';input.spellcheck=false;input.enterKeyHint='done'
  input.setAttribute('autocapitalize','off')
  label.append(input,note)
  label.update=()=>{
   if(document.activeElement!==input)input.value=me.name
   note.className=refused?'bad':''
   note.textContent=refused?say('这个名字不能用，换一个试试','That name can’t be used. Try another.')
    :say('大家都能看到，请用昵称，别用真名','Everyone can see it. Use a nickname, not your real name.')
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
 const levels={Easy:'简单',Normal:'普通',Hard:'困难',Expert:'专家',Relaxed:'悠闲',Steady:'平稳',Quick:'快速',Blitz:'闪电'}
 const word=name=>chinese&&levels[name]||name
 const clock=frames=>{
  const s=Math.round(frames/60)
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
 }
 function lasting(frames){
  const s=Math.round(frames/60),m=Math.floor(s/60)
  return say((m?m+'分':'')+s%60+'秒',(m?m+'m ':'')+s%60+'s')
 }
 const nth=n=>chinese?'第'+(['一','二','三'][n-1]??' '+n):'#'+n
 const where=s=>s.scope==='city'?cityName(s.city):say('全网','Worldwide')
 function rankLine(s){
  const place=where(s)
  return say(place+'排名'+nth(s.rank),place+' rank '+nth(s.rank))+(s.record==='board'?say('，刷新了新纪录！',' · New record!'):'')
 }
 function goalLine({name,kills,frames}){
  const who=name??say('前一名','the player ahead')
  if(kills)return say('再多杀 '+kills+' 个就超过 '+who,kills+' more '+(kills>1?'kills':'kill')+' to pass '+who)
  const s=(Math.floor(frames/6)+1)/10
  return say('杀敌一样多，再快 '+s+' 秒就超过 '+who,'Same kills. '+s+'s faster passes '+who)
 }
 function rows(list){
  const ol=make('ol','ranks')
  for(const r of list){
   const li=make('li',r.me?'me':'')
   const who=make('span','who',r.name??say('无名恐龙','Nameless dino'))
   if(r.difficulty)who.append(make('small','',word(r.difficulty)+' · '+word(r.pace)))
   li.append(make('span','',r.rank),who,make('span','',say('杀 '+r.kills,r.kills+(r.kills===1?' kill':' kills'))),make('span','',clock(r.frames)))
   ol.append(li)
  }
  return ol
 }

 // ---- The end of a match ----
 const wait=ms=>new Promise(done=>setTimeout(done,ms))
 const labels={'Victory!':'胜利！','Your castle lost':'城堡失守','Draw!':'平局',Rematch:'再来一局','Edit army':'改军队','Main menu':'主菜单'}
 function translate(box){
  if(chinese)for(const el of box.querySelectorAll(':scope>h2,:scope>button'))el.textContent=labels[el.textContent]??el.textContent
 }
 // What the picture and the video say about this match.
 let summary=null
 function result(match){
  const box=$('dialogBody'),buttons=[...box.querySelectorAll(':scope>button')]
  translate(box)
  const kills=match.count[1]-match.units.filter(u=>u.side).length,frames=Math.max(0,match.frame-1800)
  const razed=match.winner===0&&match.hp[1]===0
  summary={name:me.name,kills,frames,winner:match.winner,razed,rank:''}
  const panel=make('div','result')
  panel.append(make('p','tally',say('本次用时'+lasting(frames)+'，杀敌 '+kills,kills+(kills===1?' kill in ':' kills in ')+lasting(frames))))
  const news=make('div');news.setAttribute('role','status')
  panel.append(news)
  buttons[0].before(panel)
  const share=window.film?.button(()=>({...summary,name:me.name}))
  if(share)buttons[0].after(share)
  const tell=(...items)=>news.replaceChildren(...items)
  if(!razed){
   // No rank without a destroyed castle, so show how near it was.
   const low=window.film?.lowest(match)??500
   tell(make('p','goal',match.winner===0
    ?say('时间到，你赢了！摧毁红色城堡才能上榜，它最低剩过 '+low+' 血。','You won on time! Destroy the red castle to get on the leaderboard. Its lowest was '+low+' HP.')
    :low<500?say('红色城堡最低剩过 '+low+' 血。摧毁它就能上榜！','The red castle was down to '+low+' HP. Destroy it to get on the leaderboard!')
    :say('摧毁红色城堡就能上榜！','Destroy the red castle to get on the leaderboard!')))
   return
  }
  const id=recorder?.latest
  if(!id)return
  tell(make('p','aside',say('正在算排名…','Finding your rank…')))
  find(id,match).then(s=>{
   if(!s.counted){
    tell(make('p','aside',s.reason==='waiting'
     ?say('等朋友那边也交上记录，这局才会上榜。','This counts once your friend’s record arrives too.')
     :say('这局没有计入排行榜。','This match was not counted.')))
    return
   }
   summary.rank=rankLine(s)
   const place=make('p','place',summary.rank)
   if(s.record==='board')place.classList.add('record')
   place.append(make('small','',say('　共 '+s.total+' 人',' of '+s.total)))
   const items=[place]
   if(s.record==='own')items.push(make('p','goal',say('刷新了你的个人纪录！','Your new personal best!')))
   if(s.near.length>1)items.push(rows(s.near))
   if(s.goal)items.push(make('p','goal',goalLine(s.goal)))
   if(s.best)items.push(make('p','aside',say('你的最好成绩：杀敌 '+s.best.kills+'，'+lasting(s.best.frames)+'，'+nth(s.best.rank),'Your best: '+s.best.kills+' kills in '+lasting(s.best.frames)+', '+nth(s.best.rank))))
   if(!s.listed)items.push(make('p','aside',say('你选了不上榜，别人看不到这个成绩。','You are hidden, so nobody else sees this.')))
   tell(...items)
  }).catch(()=>tell(make('p','aside',say('现在连不上排行榜。成绩已存在这台设备上，联网后会补交。','The leaderboard can’t be reached. Your score is kept here and sent later.'))))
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
  modal('<div id="boards"><h2>'+title+'</h2><nav class="kind"></nav><nav class="scope"></nav><div role="status"></div></div>',[[say('关闭','Close'),()=>{},'blue']])
  const root=$('boards'),list=root.querySelector('[role=status]')
  let asked=0
  const tabs=(nav,options,chosen,choose)=>nav.replaceChildren(...options.map(([value,text])=>{
   const btn=make('button','',text)
   btn.setAttribute('aria-pressed',value===chosen)
   btn.onclick=()=>{choose(value);show()}
   return btn
  }))
  let city=''
  async function show(){
   tabs(root.querySelector('.kind'),[['solo',say('人机对战','Against AI')],['duel',say('联机对战','Two players')]],board,v=>board=v)
   tabs(root.querySelector('.scope'),[['city',cityName(city)||say('本地','My city')],['world',say('全网','Worldwide')]],scope,v=>scope=v)
   const n=++asked
   const line=text=>list.replaceChildren(make('p','',text))
   line(say('正在读取…','Loading…'))
   try{
    const b=await recorder.look('/v1/boards/'+board+'/'+scope)
    if(n!==asked)return
    if(b.city&&!city){city=b.city;root.querySelector('.scope button').textContent=cityName(city)}
    if(b.needed&&b.total)return line(say(cityName(b.city)+'已有 '+b.total+' 人上榜，再来 '+(b.needed-b.total)+' 人就开本地榜。',b.city+' has '+b.total+' of the '+b.needed+' players it needs for a board of its own.'))
    if(!b.rows.length)return line(say('还没有人上榜。摧毁红色城堡，你就是第一！','Nobody is here yet. Destroy the red castle and be the first!'))
    const ol=rows(b.rows)
    if(b.own)ol.append(make('li','gap','⋯'),...rows([b.own]).children)
    list.replaceChildren(ol,make('p','',say('共 '+b.total+' 人。杀敌多的在前，一样多时用时短的在前。','Players: '+b.total+'. More kills first, then the shorter battle.')))
   }catch{
    if(n===asked)line(say('现在连不上排行榜。','The leaderboard can’t be reached now.'))
   }
  }
  // Anyone may leave the boards. Their scores come back when they tick it again.
  const label=make('label'),listed=make('input')
  listed.type='checkbox';listed.checked=me.listed!==false
  label.append(listed,' '+say('让别人在排行榜上看到我','Let others see me on the leaderboards'))
  listed.onchange=async()=>{
   listed.disabled=true
   try{await recorder.call('PUT','/v1/name',{listed:listed.checked});keep({listed:listed.checked})}
   catch{listed.checked=!listed.checked}
   listed.disabled=false;show()
  }
  root.append(label)
  show()
 }
 const title=say('排行榜','Leaderboard')
 window.scores={field,pause,result,open,title,ranked:!!recorder,chinese,lasting}
})()
