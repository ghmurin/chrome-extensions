const $=id=>document.getElementById(id),pop=!!$('domain')
let host='',cfg,tabId
function row(parent,text,h){
 const div=document.createElement('div')
 div.className='row entry'
 div.textContent=text
 const btn=document.createElement('button')
 btn.textContent='移除'
 btn.onclick=()=>change({op:'rule',host:h,mode:''})
 div.append(btn);$(parent).append(div)
}
async function change(m={}){
 $('err').textContent=''
 const r=await chrome.runtime.sendMessage({...m,tab:tabId})
 if(r.error){$('err').textContent=r.error;return}
 cfg=r.cfg
 const active=cfg.on&&r.control==='controlled_by_this_extension'
 $('state').textContent=active?'分流已启用':cfg.on?'未取得控制权':'已关闭'
 const entries=Object.entries(r.seen).filter(([k,v])=>v.until>Date.now())
 const direct=entries.filter(([,v])=>v.mode==='D'&&v.n===3).length
 const proxied=entries.filter(([,v])=>v.mode==='P'&&v.n===2).length
 const stable=direct+proxied
 function diagnostics(){
  const box=$('diag');box.replaceChildren()
  for(const v of r.samples){
   const error=typeof v.result==='string'||v.result>=400
   if(pop){
    if((v.ms<1000&&!error)||box.childElementCount>=5)continue
   }else{
    const kind=$('kind').value
    if(!v.host.includes($('filter').value.toLowerCase().trim())||kind==='image'&&v.type!=='image'||kind==='slow'&&v.ms<1000||kind==='err'&&!error)continue
   }
   const item=document.createElement('div')
   item.className='entry'+(error?' bad':'')
   const line=document.createElement('strong')
   line.textContent=v.host+' · '+v.ms+' ms'
   const detail=document.createElement('div')
   detail.textContent=[new Date(v.time).toLocaleTimeString(),v.type,v.result,v.ip].filter(Boolean).join(' · ')
   item.append(line,detail);box.append(item)
  }
  if(!box.childElementCount)box.textContent='暂无匹配记录'
 }
 if(!pop){$('inspect').onclick=()=>change();$('kind').onchange=diagnostics;$('filter').oninput=diagnostics}
 diagnostics()
 const supported=['127.0.0.1','localhost'].includes(cfg.host)
 $('count').textContent=supported?'稳定 '+stable+' · 学习中 '+(entries.length-stable):'仅按 IP 分流'
 function describe(v){
  if(!v)return supported?'等待有效连接记录。':'远程代理模式，不自动学习。'
  const date=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  if(v.mode==='X')return '独立重学至 '+date(v.until)
  const proxy=v.mode==='P',goal=proxy?2:3
  const next=v.last+(proxy?180000:7200000)
  return (proxy?'代理 · ':'直连 · ')+(v.n===goal?'稳定至 '+date(v.until):'学习 '+v.n+'/'+goal+' · '+(next>Date.now()?date(next)+' 后可再计一次':'等待下次有效访问'))+' · '+v.ip
 }
 $('toggle').textContent=cfg.on?'关闭分流':pop?'配置代理':'保持关闭'
 $('toggle').disabled=!cfg.on&&!pop
 $('toggle').onclick=()=>cfg.on?change({op:'save',values:{on:false}}):chrome.runtime.openOptionsPage()
 if(pop){
  const rule=cfg.rules['$'+host],rec=r.seen['$'+host]
  $('domain').textContent=host||'请打开普通网页'
  const current=rec?.until>Date.now()?rec:null
  $('progress').hidden=!active||!!rule||!supported||!host
  $('progress').max=current?.mode==='P'?2:3
  $('progress').value=current?.n||0
  $('note').textContent=!active?'分流未生效。请检查设置。':!host?'请打开普通网页。':rule?'手动规则优先于学习结果。':describe(current)
  if(active&&!rule&&!current?.isolated&&(!current||current.n<$('progress').max)){
   for(const [k,g] of Object.entries(r.groups||{})){
    if(g[0]>Date.now()&&host.endsWith('.'+k.slice(1))){
     $('progress').hidden=true
     $('note').textContent='继承 *.'+k.slice(1)+(g[1]==='P'?' 的代理规则':' 的直连规则')
    }
   }
  }
  for(const b of document.querySelectorAll('[data-mode]')){
   b.disabled=!host
   b.classList.toggle('active',(rule||'')===b.dataset.mode)
  }
 }else{
  if(!m.op||m.op==='save')for(const key of ['host','type','port'])$(key).value=cfg[key]
  $('rules').replaceChildren();$('items').replaceChildren()
  for(const [k,v] of Object.entries(cfg.rules))row('rules',k.slice(1)+(v==='D'?' · 直连':' · 代理'),k.slice(1))
  const families=Object.entries(r.groups||{}).filter(([,v])=>v[0]>Date.now())
  $('families').textContent='已归纳 '+families.length+' 个主域名 · 查看详情'
  $('roots').replaceChildren()
  for(const [key,v] of families){
   const line=document.createElement('div')
   line.className='entry'
   line.textContent='*.'+key.slice(1)+(v[1]==='P'?' · 代理':' · 直连')+' · '+v[2]+' 个子域名'
   $('roots').append(line)
  }
  $('stable').textContent=direct
  $('proxied').textContent=proxied
  $('learning').textContent=entries.length-stable
  $('explain').textContent=supported?'本地代理对端间隔 3 分钟确认 2 次，大陆 IPv4 间隔 2 小时确认 3 次。稳定后 7 天内跳过分流 DNS。三个不同子域名都观察到代理或都已稳定直连时，同主域名的其他子域名可继承。发生冲突则暂停归纳。':'当前主机仅支持 IP 分流和手动规则。使用 127.0.0.1 或 localhost 代理才能学习。'
  function list(){
   $('items').replaceChildren()
   for(const [k,v] of entries.sort((a,b)=>b[1].n-a[1].n||b[1].last-a[1].last)){
    if(k.slice(1).includes($('search').value.toLowerCase().trim()))row('items',k.slice(1)+' · '+describe(v),k.slice(1))
   }
   if(!$('items').childElementCount)$('items').textContent=entries.length?'没有匹配的主机':'暂无记录。启用后正常浏览，再点击刷新。'
  }
  $('search').oninput=list
  list()
 }
}
async function init(){
 if(pop){
  $('settings').onclick=()=>chrome.runtime.openOptionsPage()
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  tabId=tab?.id
  if(/^https?:/.test(tab?.url))host=new URL(tab.url).hostname.replace(/\.$/,'')
 }else{
  $('save').onclick=()=>change({op:'save',values:{on:true,type:$('type').value,host:$('host').value.trim().toLowerCase(),port:Number($('port').value)}})
  $('refresh').onclick=()=>change()
  $('clear').onclick=()=>confirm('删除所有学习进度和稳定记录？手动规则将保留。')&&change({op:'clear'})
 }
 for(const b of document.querySelectorAll('[data-mode]'))b.onclick=async()=>{
  if(!pop){
   try{
    const value=$('newHost').value.trim()
    host=new URL(/^https?:\/\//i.test(value)?value:'https://'+value).hostname.replace(/\.$/,'')
    if(!host)throw Error()
   }catch{$('err').textContent='请输入有效域名';return}
   $('newHost').value=''
  }
  await change({op:'rule',host,mode:b.dataset.mode})
 }
 await change()
}
init().catch(e=>$('err').textContent=e.message)
