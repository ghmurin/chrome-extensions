importScripts('engine.js','learn.js','groups.js')
const indexReady=fetch('public_suffix_list.dat').then(r=>r.text()).then(suffixIndex)
let activeGroups={}
async function families(c,seen){
 return canLearn(c)?groupsFor(seen,await indexReady):{}
}
const dbReady=fetch('cn.txt').then(r=>r.text()).then(ranges)
const settings=chrome.proxy.settings,store=chrome.storage.local
const ready=store.get(null).then(v=>({
 cfg:v.cfg||{on:false,type:'PROXY',host:'127.0.0.1',port:'',rules:{}},
 seen:Object.fromEntries(Object.entries(v).filter(([k])=>k.startsWith('$')))
}))
let chain=Promise.resolve()
function queue(fn){
 const task=chain.then(()=>ready).then(fn)
 chain=task.catch(console.error)
 return task
}
async function status(){
 return (await settings.get({incognito:false})).levelOfControl
}
const owned='controlled_by_this_extension'
async function apply(cfg,seen){
 if(!cfg.on){activeGroups={};await settings.clear({scope:'regular'});return}
 const groups=await families(cfg,seen)
 const data=build(cfg,await dbReady,seen,groups)
 if(!['controllable_by_this_extension',owned].includes(await status()))throw Error('代理被其他扩展或策略控制，请先停用其他代理扩展')
 await settings.set({value:{mode:'pac_script',pacScript:{data,mandatory:true}},scope:'regular'})
 if(await status()!==owned)throw Error('未取得代理控制权')
 activeGroups=groups
}
async function reset(s){
 const expired=Object.keys(s.seen).filter(k=>s.seen[k].until<=Date.now())
 if(expired.length)await store.remove(expired)
 for(const k of expired)delete s.seen[k]
 if(s.cfg.on)await apply(s.cfg,s.seen)
}
const restored=ready.then(async s=>{
 if(s.cfg.on)activeGroups=await families(s.cfg,s.seen)
})
chrome.runtime.onStartup.addListener(()=>queue(reset))
chrome.runtime.onInstalled.addListener(()=>queue(reset))
chrome.runtime.onMessage.addListener((m,sender,send)=>{
 queue(async s=>{
  if(m.op){
   const c=structuredClone(s.cfg)
   let seen={...s.seen}
   if(m.op==='save'){
    Object.assign(c,m.values)
    if(c.host!==s.cfg.host||c.port!==s.cfg.port||c.type!==s.cfg.type)seen={}
    recent.length=0;starts.clear()
   }
   if(m.op==='clear'){seen={};recent.length=0;starts.clear()}
   if(m.op==='rule'){
    const k='$'+m.host
    if(m.mode&&(localHost(m.host)||m.host===c.host))throw Error('本地或代理主机固定直连')
    if(m.mode)c.rules[k]=m.mode
    else delete c.rules[k]
    delete seen[k]
   }
   if(c.on||s.cfg.on)await apply(c,seen)
   const removed=Object.keys(s.seen).filter(k=>!seen[k])
   if(removed.length)await store.remove(removed)
   await store.set({cfg:c})
   s.cfg=c;s.seen=seen;since=Date.now()
  }
  await restored
  return {...s,groups:activeGroups,control:await status(),samples:recent.filter(v=>m.tab==null||m.tab===v.tab).slice(0,80)}
 }).then(send,e=>send({error:e.message}))
 return true
})
const filter={urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']}
// Coalesce promotions from a burst of page resources. Revoke stale rules immediately.
let promotionTimer
function publishSoon(){
 if(promotionTimer)return
 promotionTimer=setTimeout(()=>queue(async s=>{
  promotionTimer=null
  if(s.cfg.on&&await status()===owned)await apply(s.cfg,s.seen)
 }),650)
}
function record(d,failed){
 if(d.incognito||d.tabId<0||d.fromCache)return
 if(!failed&&(!d.ip||d.statusCode<200||d.statusCode>=400))return
 const h=new URL(d.url).hostname.replace(/\.$/,'')
 if(localHost(h)||ipv4(h)>=0||h.includes(':'))return
 queue(async s=>{
  const k='$'+h,c=s.cfg,old=s.seen[k],now=Date.now()
  if(d.timeStamp&&d.timeStamp<since)return
  if(!c.on||!canLearn(c)||c.rules[k]||h===c.host)return
  await restored
  const db=await dbReady
  const family=inherited(h,activeGroups,now)
  const isolated=old?.isolated&&old.until>now
  let next
  if(family&&!isolated&&!(stable(old)&&old.until>now)){
   // An inherited result must not vote for its own parent.
   if(!failed&&evidence(d.ip,db)===family)return
   next={mode:'X',n:0,last:now,until:now+24*HOUR,isolated:true}
  }else{
   next=observe(old,d.ip,now,db,failed)
   if(isolated&&next)next.isolated=true
   if(family&&!next)next={mode:'X',n:0,last:now,until:now+24*HOUR,isolated:true}
  }
  if(next===old||(!old&&!next)||await status()!==owned)return
  const removed=[]
  if(!next)removed.push(k)
  else if(!old&&Object.keys(s.seen).length>=1000){
   const victim=Object.keys(s.seen).sort((a,b)=>s.seen[a].until-s.seen[b].until)[0]
   removed.push(victim)
  }
  const rebuild=(!!next?.isolated!==!!old?.isolated)||(stable(old)&&!stable(next))||removed.some(key=>stable(s.seen[key]))
  if(rebuild){
   const updated={...s.seen}
   for(const key of removed)delete updated[key]
   if(next)updated[k]=next
   await apply(c,updated)
  }
  if(removed.length)await store.remove(removed)
  for(const key of removed)delete s.seen[key]
  if(next){
   await store.set({[k]:next})
   s.seen[k]=next
  }
  if(!rebuild){
   const changed=JSON.stringify(await families(c,s.seen))!==JSON.stringify(activeGroups)
   if(changed||(!stable(old)&&stable(next)))publishSoon()
  }
 })
}
// Keep only transient per-request timings. No paths or query strings.
let since=0
const starts=new Map(),recent=[]
chrome.webRequest.onBeforeRequest.addListener(d=>{
 if(d.incognito||d.tabId<0)return
 if(starts.size>=2048)starts.delete(starts.keys().next().value)
 starts.set(d.requestId,d.timeStamp)
},filter)
function sample(d){
 const t=starts.get(d.requestId)
 starts.delete(d.requestId)
 if(t==null||d.incognito||d.fromCache||d.tabId<0||t<since)return
 const h=new URL(d.url).hostname
 ready.then(s=>{
  if(!s.cfg.on||t<since)return
  recent.unshift({host:h,type:d.type,tab:d.tabId,ms:Math.round(d.timeStamp-t),time:d.timeStamp,
   result:d.error||d.statusCode,ip:d.ip||''})
  if(recent.length>300)recent.pop()
 })
}
chrome.webRequest.onCompleted.addListener(d=>{sample(d);record(d,false)},filter)
chrome.webRequest.onErrorOccurred.addListener(d=>{
 sample(d)
 if(/^net::ERR_(CONNECTION_(TIMED_OUT|RESET|REFUSED|CLOSED)|TIMED_OUT|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|TUNNEL_CONNECTION_FAILED|SOCKS_CONNECTION_FAILED)$/.test(d.error))record(d,true)
},filter)
