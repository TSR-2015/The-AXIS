import {teamOf} from './RoverRace.js'
import {blocked,clearSite,route} from './Canyon.js'
import {terminal,crewAction,updateTow} from './Crew.js'

export const modes = {
  Classic: 'Photograph, scoop all three regions for 5,000 each, then reach the hut.',
  Expedition: '10 min · Photograph the wreck, scan both relays, then bank samples at base.',
  'Rover Rush': '4 min · Cross the gates in order. Both teammates must finish. Progress decides timeout.',
  'Cosmic Heist': '6 min · Bank three finds at a time, four for Titan. Only returned cargo counts.',
  'Last Signal': '9 min · Repair relays and extract at base. Unextracted drivers score zero.'
}
const durations = {Expedition:600,'Rover Rush':240,'Cosmic Heist':360,'Last Signal':540}
export const powers=['Turbo Drive','Energy Shield','Quantum Scanner','EMP Pulse','Repair Nanobots','Solar Charge','Emergency Drone','Traction Booster','Signal Jammer','Cargo Protection']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const limit=x=>Math.max(-108,Math.min(108,x))
export const classes=['Pathfinder','Titan','Nova','Atlas']
export function capacity(p){return p.rover==='Titan'?4:3}
export function range(r,p){
  const baseline=p.rover==='Nova'?15:p.rover==='Pathfinder'?12:9
  return baseline*(r.shift?.7:1)*(p.effects[powers[2]]>r.time?2:1)
}
export const shifts=['Low gravity','Double deposits','Eclipse','Extreme heat','Moving extraction','New signal','Tunnel shortcut']
export function createRound(mode,count,pair,seed,theme,laps=1){
  if(!Object.hasOwn(durations,mode))return null
  const pilots=Array.from({length:count},(_,i)=>{
    const n=i+1,team=teamOf(n,pair)||String(n)
    const angle=pair?(team==='Alpha'?0:Math.PI):i*2*Math.PI/count
    const base={x:Math.round(84*Math.cos(angle)),z:Math.round(84*Math.sin(angle)),name:'Base'}
    const first=pair&&Array.from({length:i},(_,j)=>teamOf(j+1,pair)).every(t=>t!==team)
    const lane=pair?(first?-4:4)*Math.sign(base.x):0
    return {n,team,base,rover:classes[i],x:base.x,z:base.z+lane,yaw:-angle-Math.PI/2,speed:0,distance:0,
      keys:{},last:0,score:0,at:0,progress:0,cargo:[],banked:0,assists:0,battery:100,hull:100,
      inventory:[],effects:{},cooldown:0,readyAt:0,done:false,history:[]}
  })
  const ring=(i,total,r,name)=>{
    const a=i*2*Math.PI/total+(seed%360)*Math.PI/180
    return clearSite({x:Math.round(r*Math.cos(a)),z:Math.round(r*Math.sin(a)),name})
  }
  const sites=Array.from({length:8},(_,i)=>ring(i,8,48,'Relay '+(i+1)))
  const cargo=Array.from({length:24},(_,i)=>({...ring(i,24,24+i%3*15,'Sample'),value:[10,25,50,100,250,25][i%6],id:i}))
  const caches=powers.map((name,i)=>({...ring(i,10,68,name),at:0}))
  const impact=ring(seed%8,8,30,'Meteor')
  const phase=shifts.includes(theme)&&!(theme===shifts[1]&&mode==='Last Signal')?theme:shifts[0]
  return {mode,seed,phase,laps:laps===5?5:1,pilots,sites,cargo,caches,impact,time:0,duration:durations[mode],event:'',shift:false,results:null}
}

export function objective(r,p){
  if(p.done)return {x:p.x,z:p.z,name:'Finished'}
  if(r.mode==='Rover Rush'){
    const k=p.progress%9
    if(k===8)return p.base
    const site=r.sites[k]
    const a=Math.atan2(p.base.z,p.base.x)
    return clearSite({x:site.x*Math.cos(a)-site.z*Math.sin(a),z:site.x*Math.sin(a)+site.z*Math.cos(a),name:'Gate '+(k+1)})
  }
  if(r.mode==='Last Signal'||r.mode==='Expedition'&&p.progress<3){
    if(p.progress===4)return p.base
    if(r.mode==='Expedition'&&!p.progress)return {x:0,z:0,name:'Wreck'}
    const offset=Math.round(Math.atan2(p.base.z,p.base.x)*4/Math.PI)
    return terminal(r,p,r.sites[(8+2*p.progress+offset)%8])
  }
  let free=r.cargo.filter(c=>!c.owner && (!c.shift||r.shift))
  if(p.effects[powers[2]]>r.time&&!(p.empStart<=r.time&&p.emp>r.time)&&!r.event.startsWith('Solar')){
    const rare=free.filter(c=>c.value>=50&&distance(c,p)<=range(r,p)*3)
    if(rare.length)free=rare
  }
  if(!free.length||p.cargo.length>=capacity(p)||p.cargo.length&&r.time>r.duration-60)return p.base
  return free.reduce((a,b)=>distance(a,p)<distance(b,p)?a:b)
}

export function navigation(r,p){return route(p,objective(r,p),r.hazard?.closed)}
export function instructions(r,p,target=navigation(r,p)){
  if(p.done)return 'Finished · waiting for other drivers'
  const key=r.mode==='Rover Rush'?'Lap '+(1+Math.floor(p.progress/9))+'/'+r.laps:target.detour?'Drive':target.name.startsWith('Terminal')?'Link':target.name==='Wreck'?'A + C':'B + C'
  const notice=p.empStart>r.time?'EMP incoming · ':p.emp>r.time?'Scanner offline · ':p.combo?'Combo +10% · ':''
  const value=p.cargo.reduce((v,c)=>v+c.value,0)
  const direction=Math.atan2(target.x-p.x,target.z-p.z)-p.yaw
  const angle=Math.atan2(Math.sin(direction),Math.cos(direction))
  const arrow=Math.abs(angle)<.18?'↑':angle>0?'←':'→'
  return notice+key+' · '+arrow+' '+target.name+' '+Math.round(distance(p,target))+' m · '+(value?'Cargo '+value+' ('+p.cargo.length+'/'+capacity(p)+') · Base '+Math.round(distance(p,p.base))+' m':'Bank '+p.score)
}

function award(r,p,value){
  p.score+=value
  p.at=r.time
}
export function act(r,p,action){
  if(!p||p.done||p.offline!=null||r.results||p.readyAt>r.time)return
  if(crewAction(r,p,action,objective))return
  if(action==='ping'){
    p.ping=r.time+5
    p.readyAt=r.time+.5
    return
  }
  if(action==='assist'){
    const mate=r.pilots.find(q=>q!==p&&q.team===p.team&&distance(q,p)<=10&&!q.done)
    if(!mate||mate.offline!=null||p.battery<25||mate.battery>=90&&mate.hull>=100)return
    const amount=Math.min(p.rover==='Atlas'?35:20,100-mate.battery,p.battery-5)
    p.battery-=amount;mate.battery+=amount
    mate.hull=Math.min(100,mate.hull+(p.rover==='Atlas'?35:15))
    p.assists++;p.readyAt=r.time+5
    return
  }
  if(action==='use'){
    if(p.cooldown>r.time||!p.inventory.length)return
    const power=p.inventory.shift()
    p.cooldown=r.time+5
    if(power===powers[4])p.hull=Math.min(100,p.hull+40)
    else if(power===powers[5])p.battery=Math.min(100,p.battery+40)
    else if(power===powers[3]){
      for(const q of r.pilots)if(q.team!==p.team&&distance(p,q)<35&&!(q.immune>r.time)){
        q.empStart=r.time+1.5;q.emp=r.time+5.5;q.immune=r.time+13.5
      }
    }else p.effects[power]=r.time+12
    return
  }
  if(r.mode==='Rover Rush')return
  const t=objective(r,p)
  if(action==='sample'&&distance(p,p.base)<=9){
    if(r.mode==='Last Signal'&&p.progress){
      award(r,p,p.progress);p.done=true
    }else if(p.cargo.length){
      const value=p.cargo.reduce((v,c)=>v+c.value,0)
      const bonus=p.combo?Math.round(value*.1):0
      p.combo=Math.max(0,(p.combo||0)-1)
      p.bonus=(p.bonus||0)+bonus
      award(r,p,(value+bonus)*(r.special===shifts[1]?2:1))
      p.banked+=p.cargo.length
      p.history.push(...p.cargo.map(c=>c.value))
      p.cargo=[]
    }
    return
  }
  if(distance(p,t)>(t.value?8:range(r,p))||t===p.base||action!==(t.name==='Wreck'?'photo':'sample'))return
  p.readyAt=r.time+.65
  if(t.value){
    t.owner=p.n
    p.cargo.push(t)
  }else{
    p.progress++
    const mate=r.pilots.find(q=>q.team===p.team&&q!==p)
    if(mate&&mate.progress===p.progress&&r.time-mate.scanned<=5){
      p.assists++;mate.assists++
      if(r.mode==='Expedition')for(const driver of [p,mate])driver.combo=(driver.combo||0)+1
      p.battery=mate.battery=100
    }
    p.scanned=r.time
  }
}

export function rank(r){
  const teams=[...new Set(r.pilots.map(p=>p.team))].map(team=>{
    const members=r.pilots.filter(p=>p.team===team)
    return {team,score:members.reduce((v,p)=>v+p.score,0),at:Math.max(...members.map(p=>p.at)),finished:members.every(p=>p.done)}
  }).sort((a,b)=>b.score-a.score||a.at-b.at)
  teams.forEach((t,i)=>{const prev=teams[i-1];t.place=prev&&prev.score===t.score&&prev.at===t.at?prev.place:i+1})
  return teams
}

export function tick(r,dt){
  if(r.results)return
  dt=Math.min(.1,dt)
  r.time=Math.min(r.duration,r.time+dt)
  const s=r.time
  r.special=s>=360&&s<420&&s<r.duration?r.phase:null
  r.shift=r.special===shifts[0]
  r.event=r.shift?'AXIS SHIFT '+Math.ceil(420-s)+'s · gravity −40% · rare ×2 · scan −30%':
    r.special?'AXIS SHIFT · '+r.special+' · '+Math.ceil(420-s)+'s'+
      (r.special===shifts[3]?' · shelter south or recharge':r.special===shifts[6]?' · boost in south tunnel':''):
    r.duration>360&&s>=350&&s<360?r.phase+' in '+Math.ceil(360-s)+'s':
    s>=75&&s<85?'Bridge closing · take the south tunnel':
    s>=85&&s<110?'Bridge closed · detour via south tunnel':
    s>=114&&s<120?'Dust incoming · follow the route lights':
    s>=120&&s<150?'Dust storm · slow down':
    s>=170&&s<180?'Meteor · leave the red circle':
    s>=180&&s<190?'Impact · rare sample exposed':
    s>=205&&s<210?'Solar storm incoming · check landmarks':
    s>=210&&s<230?'Solar storm · follow markers':
    s>=240&&s<280?'Unknown signal · center':''
  r.hazard={closed:s>=85&&s<110,warning:s>=75&&s<85,impact:s>=170&&s<180?r.impact:null}
  if(r.special===shifts[5]&&!r.discovery){
    r.discovery=true
    if(r.mode==='Expedition')r.cargo.push({x:0,z:-20,name:'Beacon',value:250,id:503,temporary:true})
    else for(const p of r.pilots)p.effects[powers[2]]=420
  }
  if(!r.special&&r.discovery)r.cargo=r.cargo.filter(c=>!c.temporary||c.owner)
  if(s>=180&&!r.crater){
    r.crater=true
    r.cargo.push({...r.impact,name:'Meteorite',value:100,id:502})
  }
  if(s>=240&&!r.signal){
    r.signal=true;r.cargo.push({x:0,z:0,name:'Signal',value:250,id:501})
  }
  if(r.shift&&!r.extra){
    r.extra=true
    r.cargo.push(...r.cargo.filter(c=>c.value>=50).map(c=>clearSite({...c,x:-c.z,z:c.x,id:c.id+100,owner:null,shift:true})))
  }
  if(s>=r.duration*.8&&!r.artifact){
    r.artifact=true;r.cargo.push({x:0,z:0,name:'Artifact',value:500,id:500})
  }
  for(const p of r.pilots){
    if(r.special===shifts[4]){
      p.home??=p.base
      const angle=Math.atan2(p.home.z,p.home.x)+.42*Math.sin((s-360)*Math.PI/30)
      p.base={x:84*Math.cos(angle),z:84*Math.sin(angle),name:'Moving base'}
    }else if(p.home){p.base=p.home;delete p.home}
    if(p.done)continue
    const k=s-p.last<.65?p.keys:{}
    const grip=r.event.startsWith('Dust')&&!(p.effects[powers[7]]>s)?.65:1
    const speed=p.battery<=0?3:(p.effects[powers[0]]>s?17:k.boost?11:p.rover==='Pathfinder'?8:p.rover==='Titan'?6:7)*(.6+.004*p.hull)
    const desired=k.brake?0:(+!!k.forward-+!!k.backward)*speed
    const change=dt*(k.brake?20:9)*grip
    p.speed+=Math.max(-change,Math.min(change,desired-p.speed))
    p.yaw+=(+!!k.left-+!!k.right)*dt*1.8*grip
    let x=limit(p.x+Math.sin(p.yaw)*dt*p.speed)
    let z=limit(p.z+Math.cos(p.yaw)*dt*p.speed)
    if(blocked(x,z)){
      if(!blocked(p.x,z))x=p.x
      else if(!blocked(x,p.z))z=p.z
      else {x=p.x;z=p.z}
      p.speed*=.8
    }
    // Keep both exits open for anyone already between the gates.
    if(r.hazard.closed&&Math.abs(z)<=6&&Math.abs(p.x)>=11&&Math.abs(x)<11){
      x=Math.sign(p.x)*11
      p.speed=0
    }
    if(!p.height&&Math.abs(p.speed)>9&&Math.abs(x)<2&&Math.abs(p.x)>=2)p.vertical=2.5
    p.vertical=(p.vertical||0)-dt*3.71*(r.shift?.6:1)
    p.height=Math.max(0,(p.height||0)+dt*p.vertical)
    if(!p.height)p.vertical=0
    const travel=Math.hypot(x-p.x,z-p.z)
    p.distance+=travel;p.x=x;p.z=z
    const charging=Math.hypot(x,Math.abs(z)-92)<7
    const exposed=r.special===shifts[3]&&!(Math.abs(x)<10&&Math.abs(z-20)<5)
    p.battery=distance(p,p.base)<9?100:charging?Math.min(100,p.battery+dt*20):Math.max(0,p.battery-travel*.09-(exposed?dt*.5:0))
    if(r.special===shifts[6]&&Math.abs(z-20)<4&&Math.abs(x)<4&&!p.shortcut){
      p.shortcut=true;p.effects[powers[0]]=Math.min(420,s+12)
    }
    if(s>=180&&!p.impact){
      p.impact=true
      if(distance(p,r.impact)<14&&!(p.effects[powers[1]]>s)){
        p.hull=Math.max(0,p.hull-25)
        if(p.cargo.length&&p.effects[powers[9]]>s)delete p.effects[powers[9]]
        else {const c=p.cargo.pop();if(c)c.owner=null}
      }
    }
    for(const c of r.caches)if(c.at<=s&&p.inventory.length<2&&distance(c,p)<5){
      p.inventory.push(c.name);c.at=s+30
    }
    if(r.mode==='Rover Rush'&&distance(p,objective(r,p))<8){
      p.progress++;award(r,p,1);p.done=p.progress===9*r.laps
      p.effects[powers[0]]=s+2
    }
  }
  for(const p of r.pilots)if(p.towing)updateTow(r,p,dt)
  if(s>=r.duration||r.pilots.every(p=>p.done)||r.mode==='Rover Rush'&&rank(r).some(t=>t.finished))r.results=rank(r)
}
