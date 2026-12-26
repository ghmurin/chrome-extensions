function ipv4(ip){
 if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))return -1;
 var a=ip.split('.'),n=0;
 for(var i=0;i<4;i++){if(+a[i]>255)return -1;n=n*256+(+a[i])}
 return n
}
function ranges(txt){
 return txt.trim().split(/\s+/).map(line=>{
  let [ip,len]=line.split('/'),start=ipv4(ip);
  if(start<0||!(+len>0&&+len<=32))throw Error('地址库损坏')
  return [start,start+2**(32-len)-1]
 }).sort((a,b)=>a[0]-b[0]).reduce((a,r)=>{
  let last=a[a.length-1];
  if(last&&last[1]+1>=r[0])last[1]=Math.max(last[1],r[1]);else a.push(r)
  return a
 },[])
}
function mainland(ip,db){
 var n=ipv4(ip),l=0,h=db.length-1;
 while(l<=h){
  var i=(l+h)>>1;
  if(n<db[i][0])h=i-1;else if(n>db[i][1])l=i+1;else return true
 }
 return false
}
function localHost(h){
 return h==='localhost'||/\.localhost$/.test(h)||h==='::1'||h==='[::1]'||
 (ipv4(h)>=0&&/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h))
}
function FindProxyForURL(url,host){
 var h=host.toLowerCase().replace(/\.$/,''),k='$'+h,t=Date.now();
 if(localHost(h)||h===endpoint)return 'DIRECT';
 if(rules[k])return rules[k]==='D'?'DIRECT':proxy;
 if(saved[k]&&saved[k][0]>t)return saved[k][1]==='P'?proxy:'DIRECT';
 var family=isolated[k]>t?'':inherited(h,groups,t);
 if(family)return family==='P'?proxy:'DIRECT';
 if(memo[k]&&memo[k][0]>t)return memo[k][1];
 var ip=h;
 if(ipv4(h)<0){
  try{ip=dnsResolve(h)}catch(e){ip=null}
 }
 var route=mainland(ip,db)?'DIRECT':proxy;
 if(!memo[k]){
  if(fifo.length===4096){delete memo[fifo[pos]];fifo[pos]=k;pos=(pos+1)%4096}
  else fifo.push(k)
 }
 memo[k]=[t+(ipv4(ip)<0||/^198\.(18|19)\./.test(ip)?60000:21600000),route];
 return route
}
function build(c,db,seen,groups={}){
 const {type,host,port,rules}=c;
 if(!['PROXY','SOCKS5','HTTPS'].includes(type)||!/^[a-z0-9.-]+$/.test(host)||!Number.isInteger(port)||port<1||port>65535)throw Error('请检查代理类型、主机和端口')
 const saved={},isolated={};
 for(const [k,r] of Object.entries(seen))if(r.isolated)isolated[k]=r.until
 if(host==='127.0.0.1'||host==='localhost'){
  for(const [k,v] of Object.entries(seen))if(stable(v)&&v.until>Date.now()&&evidence(v.ip,db)===v.mode)saved[k]=[v.until,v.mode]
 }
 return 'var memo={},fifo=[],pos=0,db='+JSON.stringify(db)+',rules='+JSON.stringify(rules)+',saved='+JSON.stringify(saved)+',groups='+JSON.stringify(groups)+',isolated='+JSON.stringify(isolated)+',endpoint='+JSON.stringify(host)+',proxy='+JSON.stringify(type+' '+host+':'+port)+';\n'+[ipv4,mainland,localHost,inherited,FindProxyForURL].join('\n')
}
