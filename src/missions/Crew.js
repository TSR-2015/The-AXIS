import {blocked,clearSite} from './Canyon.js'
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
export const partner=(r,p)=>r.pilots.find(q=>q!==p&&q.team===p.team)
const signals=['Sun','Moon','Star']
const code=(r,p)=>((r.seed%3)+(partner(r,p).n<p.n?1:0))%3
const grace=(r,q)=>q.offline==null?Infinity:60-(r.time-q.offline)
export function terminal(r,p,site){
  const q=partner(r,p)
  if(!q||r.mode!=='Expedition'||p.progress!==1)return site
  const angle=Math.atan2(site.z,site.x)
  const side=q.n>p.n?13:-13
  return clearSite({x:site.x-Math.sin(angle)*side,z:site.z+Math.cos(angle)*side,name:'Terminal '+p.n})
}

export function crewState(r,p,target){
  const q=partner(r,p)
  if(!q||p.done)return null
  const tools=[]
  const nearby=distance(p,q)<=10&&!q.done&&q.offline==null
  if(nearby&&p.cargo.length&&q.cargo.length<(q.rover==='Titan'?4:3))tools.push(['pass','Pass cargo'])
  if(nearby&&(q.battery<20||q.hull<80))tools.push(['tow','Tow'])
  let hint=''
  if(r.mode==='Expedition'&&p.progress===1){
    if(q.progress>1||grace(r,q)<=0)hint='Solo override · sample to connect'
    else if(q.offline!=null)hint='Solo override in '+Math.ceil(grace(r,q))+'s'
    else{
      hint='Ping '+signals[code(r,q)]+' to P'+q.n+' · enter their clue'
      if(distance(p,target)<=7){
        signals.forEach((s,i)=>tools.push(['link'+i,s]))
        if(p.linkUntil>r.time)hint='Linked · '+Math.ceil(p.linkUntil-r.time)+'s left'
        if(p.retry>r.time)hint='Wrong signal · ask for a ping'
      }
      if(q.ping>r.time&&q.progress===1)hint+=' · P'+q.n+' sent '+signals[code(r,p)]
    }
  }else if(r.mode==='Expedition'&&p.progress===2){
    hint='Excavate together within 5s for a bonus'
  }else if(q.ping>r.time)hint='P'+q.n+' requests help · '+Math.round(distance(p,q))+' m'
  if(p.towing)hint='Towing P'+p.towing+' · stop to release'
  if(p.towedBy)hint='Towed by P'+p.towedBy+' · steer to release'
  return {tools,hint}
}

export function crewAction(r,p,action,objective){
  const q=partner(r,p)
  if(!q)return false
  if(r.mode==='Expedition'&&p.progress===1&&q.progress<=1&&grace(r,q)>0){
    if(action==='sample')return true
    if(['link0','link1','link2'].includes(action)){
      if(q.offline!=null||distance(p,objective(r,p))>7||p.retry>r.time)return true
      p.readyAt=r.time+.35
      if(action!=='link'+code(r,p)){
        p.linkUntil=0;p.retry=r.time+2
        return true
      }
      p.linkUntil=r.time+5
      if(q.progress===1&&q.linkUntil>r.time&&distance(q,objective(r,q))<=7){
        for(const driver of [p,q]){
          driver.progress=2;driver.linkUntil=0;driver.scanned=r.time
          driver.combo=(driver.combo||0)+1;driver.assists++;driver.battery=100
        }
      }
      return true
    }
  }
  if(!['pass','tow'].includes(action))return false
  if(q.done||q.offline!=null||distance(p,q)>10)return true
  if(action==='pass'&&p.cargo.length&&q.cargo.length<(q.rover==='Titan'?4:3)){
    const item=p.cargo.pop()
    item.owner=q.n;q.cargo.push(item)
    if(!item.transferred){item.transferred=true;p.assists++}
    p.readyAt=r.time+1
  }
  if(action==='tow'&&(q.battery<20||q.hull<80)&&!p.towedBy&&!p.towing&&!q.towing&&!q.towedBy){
    p.towing=q.n;q.towedBy=p.n;p.towEnd=r.time+12
  }
  return true
}

export function updateTow(r,p,dt){
  const q=r.pilots[p.towing-1]
  if(!q)return
  const steering=r.time-q.last<.65&&Object.values(q.keys).some(Boolean)
  if(p.done||q.done||p.offline!=null||q.offline!=null||r.time>=p.towEnd||steering||distance(p,q)>11||p.keys.brake){
    p.towing=q.towedBy=null
    return
  }
  const gap=distance(p,q)
  if(gap<=4)return
  const ratio=Math.min(gap-4,dt*12)/gap
  const x=q.x+(p.x-q.x)*ratio,z=q.z+(p.z-q.z)*ratio
  if(blocked(x,z)||r.hazard.closed&&Math.abs(z)<=6&&Math.abs(q.x)>=11&&Math.abs(x)<11)return
  q.x=x;q.z=z;q.yaw=p.yaw
}
