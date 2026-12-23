// GameDistribution's own code and its advertisements: one before the first battle
// and between battles, always after a press and never during a fight. When it
// cannot be loaded, for example behind an ad blocker, the game goes on without.
;(()=>{
 const {portal}=window
 let showing=false
 window.GD_OPTIONS={
  gameId:'GAME_ID',
  onEvent({name}){
   if(name==='SDK_GAME_PAUSE'){showing=true;portal.pause(true)}
   if(name==='SDK_GAME_START')portal.pause(false)
  }
 }
 const script=document.createElement('script')
 script.id='gamedistribution-jssdk'
 script.src='https://html5.api.gamedistribution.com/main.min.js'
 document.head.append(script)
 let busy=false
 // ask: the next step starts a clock, so wait for a press after an advertisement.
 portal.ad=async(next,ask)=>{
  if(busy)return
  busy=true;showing=false
  try{if(typeof gdsdk!=='undefined'&&typeof gdsdk.showAd==='function')await gdsdk.showAd()}
  catch{}
  busy=false
  portal.pause(false)
  if(ask&&showing)modal('<h2>Ready?</h2><p>The next battle starts with 30 seconds to draw.</p>',[['Start',next,'gold']],true)
  else next()
 }
})()
