const HOUR=3600000
function canLearn(c){return c.host==='127.0.0.1'||c.host==='localhost'}
function evidence(ip,db){
 if(['127.0.0.1','::1','[::1]'].includes(ip))return 'P'
 return mainland(ip,db)?'D':null
}
function target(mode){return mode==='P'?2:3}
function interval(mode){return mode==='P'?180000:2*HOUR}
function stable(r){return !!r&&r.n===target(r.mode)}
function observe(old,ip,time,db,failed){
 const r=old?.until>time?old:null
 if(failed){
  if(!r)return null
  if(r.fail&&time-r.fail<600000)return null
  return {...r,fail:time}
 }
 const mode=evidence(ip,db)
 if(!mode)return null
 if(r?.mode===mode){
  if(stable(r)||time-r.last<interval(mode))return r.fail?{...r,fail:0}:r
 }
 const n=r?.mode===mode?r.n+1:1
 return {mode,n,ip,last:time,until:time+7*24*HOUR}
}
