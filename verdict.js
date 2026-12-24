// Tells the player what a drawing was read as, by eye and by ear, while they
// already draw the next one. Matches and the practice page both use it.
//
// The name stands on the paper behind the ink, so it never hides a line. Every
// soldier sounds like the gear it holds: a Legionary is the Swordsman's blade
// followed by the Shieldmaid's shield, a Hoplite the spear and then the shield.
;(()=>{
 const style=document.createElement('style')
 style.textContent=`
 #join{position:absolute;left:0;top:0;display:flex;align-items:center;gap:7px;pointer-events:none;color:#164cb8;font:27px/1 Show,sans-serif;white-space:nowrap;transform-origin:0 0;opacity:.55;transition:opacity .5s 1.6s}
 #join.fresh{opacity:1;transition:none}
 #join canvas{width:40px;height:48px}
 #join.refused{color:#b3480f;opacity:1}
 #join i{display:grid;place-items:center;width:32px;height:32px;margin:4px 0;border:3px solid;border-radius:50%;font-style:normal}
 @media(max-height:560px) and (orientation:landscape){#join{font-size:21px}#join canvas{width:30px;height:36px}}`
 document.head.append(style)
 const calm=matchMedia('(prefers-reduced-motion: reduce)')
 const board=document.getElementById('join')

 // ---- Sounds. All are over in about half a second. ----
 const blade=({note,rush},t)=>{
  rush(t,3000,7600,.13,.3)
  note(t+.03,1568,.75,.16,'triangle',1550);note(t+.03,2637,.6,.09,'sine',2610)
 }
 const spear=({note,rush},t)=>{
  rush(t,400,3600,.36,1.1)
  note(t+.22,466,.14,.3,'triangle',330)
 }
 const shield=({note,rush},t)=>{
  rush(t,800,260,.1,.5)
  note(t,311,.5,.26,'triangle',196);note(t,622,.2,.1,'sine',392)
 }
 const cues=[
  // Nothing in hand: two light steps.
  ({note},t)=>{note(t,784,.12,.24,'sine',880);note(t+.13,1047,.16,.24,'sine',1175)},
  spear,blade,shield,
  // The string, then an arrow flying off.
  ({note},t)=>{note(t,220,.3,.22,'sawtooth',208);note(t+.17,1700,.55,.15,'sine',260)},
  (tools,t)=>{blade(tools,t);shield(tools,t+.24)},
  (tools,t)=>{spear(tools,t);shield(tools,t+.33)}
 ]
 const refusal=({note},t)=>{note(t,208,.14,.13,'square',196);note(t+.18,156,.22,.13,'square',139)}
 const cue=kind=>soundtrack.cue(cues[kind])

 function write(...content){
  board.replaceChildren(...content)
  board.className='fresh'
  if(!calm.matches)board.animate([{transform:'scale(1.45)'},{transform:'none'}],{duration:220,easing:'ease-out'})
 }
 // The drawing became this soldier. The name fades once it was news, and stays
 // until the next one.
 function show(kind){
  const picture=document.createElement('canvas')
  picture.setAttribute('aria-hidden','true')
  lineMiniature(picture,kind)
  write(picture,stats[kind].name)
  void board.offsetWidth
  board.className=''
  cue(kind)
 }
 function refuse(){
  const mark=document.createElement('i')
  mark.textContent='?'
  write(mark,'Not recognized · Cleared')
  board.className='refused'
  soundtrack.cue(refusal)
 }
 const clear=()=>{board.className='';board.replaceChildren()}
 // A player who goes on drawing has understood.
 document.getElementById('pad').addEventListener('pointerdown',()=>{if(board.className==='refused')clear()})
 document.getElementById('clear').addEventListener('click',()=>{if(board.className==='refused')clear()})
 window.verdict={show,refuse,clear,cue}
})()
