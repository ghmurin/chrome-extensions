// Conservative PSL handling: skip all private namespaces, wildcard and
// exception zones, and roots that contain delegated suffixes.
function suffixIndex(text){
 const known=new Set(),blocked=new Set()
 let priv=false
 for(let line of text.split(/\r?\n/)){
  if(line.includes('BEGIN PRIVATE DOMAINS'))priv=true
  if(!line||line.startsWith('//'))continue
  const raw=line.trim().replace(/^(!|\*\.)/,'')
  const name=new URL('https://'+raw).hostname
  const restricted=priv||raw!==line.trim()
  if(!restricted)known.add(name)
  if(restricted)blocked.add(name)
  const labels=name.split('.')
  for(let i=1;i<labels.length;i++)blocked.add(labels.slice(i).join('.'))
 }
 return {known,blocked}
}
function baseOf(h,idx){
 if(!idx||!/^([a-z0-9-]+\.)+[a-z]+$/.test(h))return null
 const parts=h.split('.')
 for(let i=1;i<parts.length;i++){
  const suffix=parts.slice(i).join('.')
  if(idx.known.has(suffix)){
   const root=parts.slice(i-1).join('.')
   return idx.blocked.has(root)?null:root
  }
 }
 return null
}
function groupsFor(seen,idx,now=Date.now()){
 const buckets=new Map(),result={}
 for(const [key,r] of Object.entries(seen)){
  if(r.until<=now||r.mode==='X')continue
  const host=key.slice(1),root=baseOf(host,idx)
  if(!root)continue
  if(!buckets.has(root))buckets.set(root,{P:[],D:[],modes:new Set()})
  const b=buckets.get(root)
  b.modes.add(r.mode)
  if(host!==root&&!r.fail&&!r.isolated&&(r.mode==='P'||stable(r)))b[r.mode].push(r.until)
 }
 for(const [root,b] of buckets){
  if(b.modes.size!==1)continue
  const mode=b.P.length?'P':'D',dates=b[mode]
  if(dates.length>=3)result['$'+root]=[dates.sort((a,b)=>b-a)[2],mode,dates.length]
 }
 return result
}
function inherited(h,groups,t){
 for(var i=h.indexOf('.');i!==-1;i=h.indexOf('.',i+1)){
  var g=groups['$'+h.slice(i+1)]
  if(g&&g[0]>t)return g[1]
 }
 return ''
}
