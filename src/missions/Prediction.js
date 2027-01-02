import {blocked} from './Canyon.js'

// Only visual poses are predicted. Authoritative snapshots replace the
// baseline on every tick, including after stops and server corrections.
export class Prediction {
  constructor(){this.pending=[];this.sequence=0}
  send(keys,now=performance.now()){
    const sequence=++this.sequence
    this.pending.push({sequence,keys:{...keys},now})
    if(this.pending.length>8)this.pending.shift()
    return sequence
  }
  pose(data,now=performance.now()){
    while(this.pending.length&&this.pending[0].sequence<=data.ack)this.pending.shift()
    if(data.done||!this.pending.length)return data
    let {x,z,yaw,speed}=data
    for(let i=0;i<this.pending.length;i++){
      const item=this.pending[i],k=item.keys
      const dt=Math.max(0,Math.min(now,this.pending[i+1]?.now??now)-Math.max(item.now,now-220))*.001
      const goal=k.brake?0:(Number(!!k.forward)-Number(!!k.backward))*(k.boost?11:7)
      const limit=dt*(k.brake?20:9)
      speed+=Math.max(-limit,Math.min(limit,goal-speed))
      yaw+=(Number(!!k.left)-Number(!!k.right))*dt*1.8
      const nx=x+Math.sin(yaw)*speed*dt,nz=z+Math.cos(yaw)*speed*dt
      if(Math.max(Math.abs(nx),Math.abs(nz))<=108&&!blocked(nx,nz)){x=nx;z=nz}
    }
    return {x,z,yaw}
  }
}
