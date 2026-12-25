// Optional Badly Drawn Army accounts. Guest data stays in its own browser profile.
;(()=>{
 const hosts=['stickman.kapy.bar','stick-man.filda.workers.dev','stick-man-fork.filda.workers.dev']
 if(!hosts.includes(location.hostname)||location.protocol!=='https:')return
 const key='ink-siege-session-v1'
 const nameKey='ink-siege-name-v1'
 function clear(){
  for(const item of [key,nameKey,'ink-siege-recorder-v1','ink-siege-practice-queue-v1'])sessionStorage.removeItem(item)
 }
 let session
 try{
  session=JSON.parse(sessionStorage.getItem(key))
  if(session&&session.expires<=Date.now()){clear();session=null}
 }catch{}
 async function request(action,data){
  const headers={'Content-Type':'application/json'}
  if(action==='logout')headers.Authorization='Bearer '+session.token
  const response=await fetch('/v1/account/'+action,{method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(12000)})
  const result=await response.json()
  if(!response.ok)throw Error(response.status===429?'Too many attempts. Try again in a minute.':result.error||'Please try again.')
  return result
 }
 function commit({token,expires,name}){
  clear()
  sessionStorage.setItem(nameKey,JSON.stringify({name,given:name,chosen:true,sent:name,draft:false}))
  sessionStorage.setItem(key,JSON.stringify({token,expires}))
  location.reload()
 }
 function savedCode(result){
  modal('<h2>Save your login code</h2><p>Use this code to log in on another computer. Keep it private. There’s no recovery if you lose it.</p><input id="privateCode" aria-label="Private login code" readonly><button id="copyCode">Copy code</button>',[['I saved it · Continue',()=>commit(result),'blue']],true)
  const field=$('privateCode')
  field.value=result.code.match(/.{4}/g).join('-')
  field.onclick=()=>field.select()
  dialog.addEventListener('close',()=>{field.value='';$('dialogBody').replaceChildren()},{once:true})
  $('copyCode').onclick=async()=>{
   try{await navigator.clipboard.writeText(field.value);$('copyCode').textContent='Copied'}
   catch{field.select();$('copyCode').textContent='Select and copy the code'}
  }
 }
 function open(signup){
  const label=signup?'Sign up':'Log in'
  const intro=signup?'Create a new leaderboard profile. Use a public nickname. You’ll get a private login code instead of a password. Guest scores stay separate.':'Enter the private code you saved when you signed up. Log out before leaving a shared computer.'
  modal('<h2>'+label+'</h2><p>'+intro+'</p><form id="accountForm"><label>'+(signup?'Public nickname':'Private login code')+
   '<input id="accountInput" spellcheck="false" autocomplete="off" required '+(signup?'maxlength="32"':'type="password" maxlength="64"')+'></label><p id="authError" role="alert"></p><button class="blue">'+label+'</button></form>',[[signup?'Already registered? Log in':'Create an account',()=>open(!signup)]])
  const field=$('accountInput'),form=$('accountForm'),submit=form.querySelector('button')
  field.focus()
  form.onsubmit=async e=>{
   e.preventDefault()
   if(submit.disabled)return
   submit.disabled=true
   $('authError').textContent=''
   try{
    sessionStorage.setItem('ink-siege-welcome-v2','1')
    const result=await request(signup?'signup':'login',signup?{name:field.value.trim()}:{code:field.value})
    if(!dialog.open||!form.isConnected)return
    field.value=''
    if(signup)savedCode(result)
    else commit(result)
   }catch(error){
    if(form.isConnected)$('authError').textContent=error.name==='SecurityError'?'Enable browser storage to log in.':error.message
   }finally{submit.disabled=false}
  }
 }
 function buttons(){
  const row=document.createElement('div')
  row.className='accountButtons'
  function add(label,fn,style=''){
   const b=document.createElement('button')
   b.type='button';b.textContent=label;b.className=style;b.onclick=fn;row.append(b)
  }
  if(session){
   add('Log out',async e=>{
    e.currentTarget.disabled=true
    try{await request('logout',{})}catch{}
    clear()
    location.reload()
   })
  }else{
   add('Log in',()=>open(false))
   add('Sign up',()=>open(true),'blue')
  }
  return row
 }
 window.inkAccount={session,buttons}
})()
