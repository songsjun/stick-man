// The newest version of the game for a page that stays open for days. When the main
// menu shows, it looks for newer files and loads the page again if there are any.
;(()=>{
 // Embedded in a game portal, or opened from a file: nothing to compare with.
 if(window!==window.top||!location.protocol.startsWith('http'))return
 const guard='ink-siege-fresh-v1'
 const files=[location.pathname,...[...document.querySelectorAll('script[src]')].map(s=>new URL(s.src)).filter(u=>u.origin===location.origin).map(u=>u.pathname)]
 // A proxy that compresses marks a tag as weak.
 const tags=cache=>Promise.all(files.map(async file=>{
  const r=await fetch(file,{cache})
  return r.ok&&r.headers.get('ETag')?.replace(/^W\//,'')||null
 }))
 // What this page was made of: the copies in the browser's cache, even old ones.
 const mine=tags('force-cache').catch(()=>null)
 let last=0
 // idle tells whether nothing would be lost by loading the page again.
 async function check(idle){
  if(Date.now()-last<60000||!idle())return
  last=Date.now()
  try{
   const old=await mine,now=await tags('no-cache')
   if(!old||now.some(t=>!t)||old.some(t=>!t)||now.join()===old.join()||!idle())return
   // Once for each version, whatever the network answers.
   if(sessionStorage.getItem(guard)===now.join())return
   sessionStorage.setItem(guard,now.join())
   location.reload()
  }catch{}
 }
 window.fresh={check}
})()
