// Deterministic steering benchmark. Results compare controller tuning only.
import {classes,createRound,navigation,tick} from '../src/missions/FrontierRound.js'
const rows=Object.fromEntries(classes.map(name=>[name,{wins:0,times:[],failed:0}]))
for(let seed=0;seed<360;seed+=18){
  for(let offset=0;offset<4;offset++){
    const r=createRound('Rover Rush',4,null,seed,null,process.argv.includes('--circuit')?5:1)
    r.pilots.forEach((p,i)=>p.rover=classes[(i+offset)%4])
    while(!r.results){
      for(const p of r.pilots){
        const t=navigation(r,p)
        const diff=Math.atan2(t.x-p.x,t.z-p.z)-p.yaw
        const a=Math.atan2(Math.sin(diff),Math.cos(diff))
        p.keys={forward:Math.abs(a)<.48,left:a>.075,right:a<-.075,brake:Math.abs(a)>.65,boost:Math.abs(a)<.13}
        p.last=r.time
      }
      tick(r,.05)
    }
    const winners=r.results.filter(t=>t.place===1&&t.finished)
    for(const p of r.pilots){
      if(winners.some(w=>w.team===p.team))rows[p.rover].wins+=1/winners.length
      if(!winners.length)rows[p.rover].failed++
      if(p.done)rows[p.rover].times.push(r.time)
    }
  }
}
for(const [name,row] of Object.entries(rows)){
  row.times.sort((a,b)=>a-b)
  console.log(name,'wins / 80',row.wins.toFixed(2),'winning time median',row.times[Math.floor(row.times.length/2)]?.toFixed(1),'no finish',row.failed)
}
