import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crewState} from '../src/missions/Crew.js'
import {createRound,objective,navigation,act,tick,rank,powers,shifts} from '../src/missions/FrontierRound.js'
import {blocked} from '../src/missions/Canyon.js'
import {Prediction} from '../src/missions/Prediction.js'
test('prediction is bounded, honors acknowledgements and cannot write the server pose',()=>{
  const state={x:45,z:0,yaw:0,speed:7,ack:0}
  const buffer=new Prediction()
  const id=buffer.send({forward:true,left:true},0)
  const predicted=buffer.pose(state,200)
  assert(predicted.x>45&&predicted.z>0&&predicted.yaw>0)
  assert.equal(state.x,45)
  assert(buffer.pose(state,2000).z<=7*.22)
  state.ack=id;assert.equal(buffer.pose(state,210),state)
})

function arrive(p,t){p.x=t.x;p.z=t.z}
test('a five-lap circuit counts each base once and waits for both team members',()=>{
  const r=createRound('Rover Rush',4,[1,3],11,null,5)
  for(const driver of [r.pilots[0],r.pilots[2]]){
    for(let i=0;i<45;i++){
      assert(!r.results);arrive(driver,objective(r,driver));tick(r,.05)
      assert.equal(driver.score,i+1)
    }
  }
  assert.equal(r.results[0].score,90)
})
test('all shift themes expire cleanly and never alter Classic',()=>{
  for(const theme of shifts){
    const r=createRound('Expedition',2,null,41,theme),p=r.pilots[0]
    const base=p.base
    p.progress=3;p.x=0;p.z=20
    r.time=375;tick(r,.05)
    assert.equal(r.special,theme)
    assert.equal(r.shift,theme==='Low gravity')
    assert(r.event.includes(theme)||r.shift)
    if(theme==='Moving extraction')assert.notEqual(p.base,base)
    if(theme==='Extreme heat'){p.z=32;tick(r,.05);assert(p.battery<100)}
    if(theme==='Tunnel shortcut')assert(p.effects[powers[0]]>r.time)
    if(theme==='New signal')assert.equal(r.cargo.filter(c=>c.temporary).length,1)
    if(theme==='Double deposits'){
      const c=objective(r,p);arrive(p,c);act(r,p,'sample');r.time++
      arrive(p,p.base);act(r,p,'sample');assert.equal(p.score,2*c.value)
    }
    r.time=420;tick(r,.05)
    assert(!r.special&&!r.shift);assert.equal(p.base,base)
    assert(!r.cargo.some(c=>c.temporary))
    assert.equal(createRound('Classic',2,null,41,theme),null)
  }
})
test('tunnel shells obstruct entry from the side, leaving both portals open',()=>{
  assert(blocked(0,13));assert(!blocked(0,20));assert(blocked(0,20,.25,4))
  for(let seed=0;seed<360;seed++){
    const r=createRound('Rover Rush',4,null,seed)
    for(const site of [...r.cargo,...r.caches,...r.sites])assert(!blocked(site.x,site.z))
    for(const p of r.pilots)for(p.progress=0;p.progress<8;p.progress++){
      const t=objective(r,p);assert(!blocked(t.x,t.z))
    }
  }
})
test('paired clues require two different drivers in range within five seconds',()=>{
  const r=createRound('Expedition',4,[1,3],42),[p,,q]=r.pilots
  p.progress=q.progress=1
  act(r,p,'link0')
  assert.equal(p.linkUntil,undefined)
  for(const driver of [p,q])arrive(driver,objective(r,driver))
  assert(Math.hypot(p.x-q.x,p.z-q.z)>20)
  act(r,q,'ping')
  assert.match(crewState(r,p,objective(r,p)).hint,/sent Sun/)
  act(r,p,'link1')
  assert.equal(p.linkUntil,0)
  r.time=3;act(r,p,'link0')
  r.time=8.1;act(r,q,'link1')
  assert.equal(q.progress,1)
  r.time=9;act(r,p,'link0')
  assert.equal(q.progress,2);assert.equal(p.combo,1)
  act(r,p,'link0');assert.equal(p.combo,1)
})
test('a reconnect restores the requirement, expiry enables solo work',()=>{
  const r=createRound('Expedition',4,[1,3],42),[p,,q]=r.pilots
  p.progress=q.progress=1;arrive(p,objective(r,p))
  q.offline=0;r.time=59;act(r,p,'sample');assert.equal(p.progress,1)
  delete q.offline;r.time=61;act(r,p,'sample');assert.equal(p.progress,1)
  q.offline=61;r.time=121;act(r,p,'sample');assert.equal(p.progress,2)
  assert.equal(p.score,0)
})
test('pass transfers a unique item and tow releases on steering',()=>{
  const r=createRound('Cosmic Heist',4,[1,3],24),[p,,q]=r.pilots
  const item=objective(r,p);arrive(p,item);act(r,p,'sample');r.time++
  act(r,p,'pass');assert.equal(item.owner,1)
  arrive(q,p);act(r,p,'pass');assert.equal(item.owner,3);assert.equal(p.cargo.length,0)
  q.battery=10;q.x+=8;r.time++
  act(r,p,'tow');const x=q.x;tick(r,.05);assert(q.x<x)
  q.keys.left=true;q.last=r.time;tick(r,.05);assert(!q.towedBy)
  arrive(q,q.base);act(r,q,'sample');act(r,q,'sample')
  assert.equal(q.score,item.value);assert.equal(p.score,0)
})
test('every pairing has distinct mirrored lanes and equal travel to the wreck',()=>{
  for(const pair of [[1,2],[1,3],[1,4]]){
    const {pilots}=createRound('Expedition',4,pair,5)
    assert.equal(new Set(pilots.map(p=>[p.x,p.z].join(','))).size,4)
    for(const p of pilots){
      assert.equal(Math.hypot(p.x,p.z),Math.hypot(84,4))
      assert(pilots.some(q=>q.x===-p.x&&q.z===-p.z&&q.team!==p.team))
    }
  }
})
test('the bridge blocks entry only during collapse and the tunnel stays open',()=>{
  const r=createRound('Rover Rush',2,null,37),p=r.pilots[0]
  function cross(z,time){
    Object.assign(p,{x:14,z,yaw:-Math.PI/2,keys:{forward:true}})
    r.time=time
    for(let i=0;i<90;i++){p.last=r.time;tick(r,.05)}
    return p.x
  }
  assert.equal(cross(0,90),11)
  assert(cross(20,95)<-11)
  assert(cross(0,111)<-11)
})
test('the warned strike hits once, respects shielding, and opens one deposit',()=>{
  const r=createRound('Cosmic Heist',2,null,18),[p,q]=r.pilots
  r.time=179.89;tick(r,.05)
  arrive(p,r.hazard.impact);arrive(q,r.hazard.impact)
  q.inventory=[powers[1]];act(r,q,'use')
  tick(r,.1);tick(r,.1)
  assert.equal(p.hull,75);assert.equal(q.hull,100)
  assert.equal(r.cargo.filter(c=>c.id===502).length,1)
})
test('paired expedition bonuses require a deposit and cannot be claimed twice',()=>{
  const r=createRound('Expedition',4,[1,3],42)
  const [p,,q]=r.pilots
  for(const action of ['photo','link','sample']){
    for(const d of [p,q]){
      arrive(d,objective(r,d));act(r,d,action==='link'?(d===p?'link0':'link1'):action);r.time++
    }
  }
  assert.equal(p.combo,3)
  assert.equal(p.score,0)
  const site=objective(r,p)
  arrive(p,site);act(r,p,'sample');r.time++
  arrive(p,p.base);act(r,p,'sample');act(r,p,'sample')
  assert.equal(p.combo,2)
  assert.equal(p.score,site.value+Math.round(site.value*.1))
})
test('EMP warns the rival first, excludes teammates and prevents immediate repeats',()=>{
  const r=createRound('Cosmic Heist',4,[1,3],7),[p,q,mate]=r.pilots
  arrive(q,p);p.inventory=[powers[3],powers[3]]
  act(r,p,'use')
  assert(q.empStart>r.time);assert.equal(mate.emp,undefined)
  r.time=6;act(r,p,'use')
  assert(q.emp<r.time)
})
for(const pair of [null,[1,3]]){
  const start=mode=>createRound(mode,pair?4:2,pair,42)
  test('Rover Rush requires all team finishes '+pair,()=>{
    const r=start('Rover Rush')
    for(const p of r.pilots.filter(p=>p.team===r.pilots[0].team)){
      assert.equal(r.results,null)
      for(let i=0;i<9;i++){
        arrive(p,objective(r,p));tick(r,.05)
      }
    }
    assert.equal(r.results[0].score,pair?18:9)
  })
  for(const mode of ['Expedition','Cosmic Heist'])test(mode+' unique deposits '+pair,()=>{
    const r=start(mode),[p,q]=r.pilots
    if(pair)r.pilots[2].offline=-61
    if(mode==='Expedition')for(const a of ['photo','sample','sample']){
      arrive(p,objective(r,p));act(r,p,a);r.time++
    }
    const target=objective(r,p)
    act(r,p,'sample');assert.equal(p.cargo.length,0)
    arrive(p,target);arrive(q,target)
    act(r,p,'sample');act(r,q,'sample')
    assert.equal(p.cargo.length,1);assert.equal(p.score,0)
    assert(!q.cargo.includes(target))
    r.time++;arrive(p,p.base);act(r,p,'sample');act(r,p,'sample')
    assert.equal(p.score,target.value)
    r.time=r.duration;tick(r,.05)
    assert.equal(r.results[0].score,target.value)
  })
  test('Last Signal counts only extracted relays '+pair,()=>{
    const r=start('Last Signal'),[p,q]=r.pilots
    for(const d of [p,q]){
      arrive(d,objective(r,d));act(r,d,'sample')
    }
    r.time++;arrive(p,p.base);act(r,p,'sample')
    r.time=r.duration;tick(r,.1)
    assert.equal(q.score,0);assert.equal(r.results[0].score,1)
  })
}
test('ties, stale input, shift expiry and pickup cooldown',()=>{
  const r=createRound('Expedition',2,null,18),[p,q]=r.pilots
  assert.equal(rank(r)[1].place,1)
  p.at=3;q.at=2
  assert.equal(rank(r)[0].team,q.team)
  p.keys={forward:true}
  r.time=359.99;tick(r,.05)
  assert.equal(p.speed,0);assert(r.shift)
  const count=r.cargo.length
  tick(r,.1);assert.equal(r.cargo.length,count)
  p.inventory=powers.slice(0,2);act(r,p,'use');act(r,p,'use')
  assert.equal(p.inventory.length,1)
  r.time=420;tick(r,.05);assert(!r.shift)
  assert.equal(createRound('Classic',2,null,0),null)
})
for(const mode of ['Rover Rush','Expedition','Last Signal','Cosmic Heist']){
  test(mode+' is reachable using actual drive input across seeds',()=>{
    for(const seed of [0,43,101,229,334]){
      const r=createRound(mode,2,null,seed)
      const p=r.pilots[0]
      for(let i=0;i<r.duration*20&&!r.results&&!p.done;i++){
        const t=navigation(r,p)
        const heading=Math.atan2(t.x-p.x,t.z-p.z)-p.yaw
        const turn=Math.atan2(Math.sin(heading),Math.cos(heading))
        p.keys={left:turn>.055,right:turn<-.055,forward:Math.abs(turn)<.4,brake:Math.abs(turn)>.65}
        p.last=r.time
        tick(r,.05)
        if(mode!=='Rover Rush'&&Math.hypot(p.x-t.x,p.z-t.z)<7)act(r,p,t.name==='Wreck'?'photo':'sample')
        if(p.banked)break
      }
      assert(p.score>0,mode+' seed '+seed)
      if(mode==='Rover Rush'||mode==='Last Signal')assert(p.done)
    }
  })
}
