import * as T from 'three'
import {passages} from '../missions/Canyon.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Bake stationary scenery into one draw per finish. The driving plane stays
// open through the bridge, arches and extraction masts.
export function arena(scene){
  const batches=new Map()
  function box(color,x,y,z,w,h,d,angle=0){
    const geometry=new T.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z)
    if(!batches.has(color))batches.set(color,[])
    batches.get(color).push(geometry)
  }
  const metal=0x53433b,light=0xffbe64,white=0xf3d8b3
  function tower(x,z,color){
    const y=scene.getTerrainHeight(x,z)
    for(const side of [-1,1]){
      box(metal,x+side*1.6,y+7,z,.52,17,.52,side*.12)
      box(white,x+side*3,y+1,z,1.5,4,1.5)
      box(color,x+side*3,y+2.6,z,1.6,.5,1.6)
    }
    for(let i=0;i<6;i++){
      box(metal,x,y+i*2.4,z,5-i*.52,.23,.52)
      box(metal,x,y+i*2.4+1,z,4.4-i*.42,.14,.25,i%2?.64:-.64)
    }
    box(color,x,y+15.7,z,2,.9,1)
    box(metal,x,y+17,z,.15,3,.15)
    box(light,x,y+18.6,z,.45,.5,.45)
  }
  tower(-92,0,0x80cced)
  tower(92,0,0xf27342)
  tower(0,-92,light)
  tower(0,92,white)
  const shale=[0x713c29,0x935338,0x59362b,0x824a33]
  for(const t of passages){
    for(const side of [-1,1]){
      const z=t.z+side*t.width
      box(shale[2],t.x,t.roof-6,z,t.half*2,12,2.6)
      for(let i=0;i<11;i++){
        const y=t.roof-i*.67
        box(shale[i%4],t.x,y,z,t.half*2-.5+Math.sin(i),.72,3+.35*Math.cos(i*5),.018*Math.sin(i))
      }
      for(const k of [-1,0,1]){
        const x=t.x+k*(t.half-.2)
        box(metal,x,t.roof-5,z-side*1.6,.4,10,.33)
        box(light,x,t.roof-2,z-side*1.8,.3,1.2,.12)
        box(light,x,t.roof-.3,t.z,.16,.12,3)
      }
    }
    for(let i=0;i<4;i++)box(shale[i],t.x,t.roof+.38+i*.73,t.z,2*t.half-i*.55,.83,2*t.width+3-i*.62,.012*i)
  }
  const cable=new T.CylinderGeometry(.045,.045,1,6)
  const cord=new T.MeshStandardMaterial({color:0xe78e29,metalness:.5,roughness:.42})
  scene.towLines=Array.from({length:4},()=>{
    const line=new T.Mesh(cable,cord)
    line.visible=false;scene.group.add(line)
    return line
  })
  scene.gates=new T.Group()
  const beam=new T.BoxGeometry(.3,.7,12)
  const lamp=new T.MeshBasicMaterial({color:0xff6025})
  for(const x of [-11,11]){
    const gate=new T.Mesh(beam,lamp)
    gate.position.set(x,1,0)
    scene.gates.add(gate)
  }
  scene.impactRing=new T.Mesh(new T.RingGeometry(13,14,64),new T.MeshBasicMaterial({color:0xff4320,side:T.DoubleSide,transparent:true,depthTest:false}))
  scene.impactRing.rotation.x=-Math.PI/2
  scene.gates.visible=scene.impactRing.visible=false
  scene.group.add(scene.gates,scene.impactRing)
  for(const side of [-1,1]){
    for(let x=-12;x<=12;x+=3){
      box(metal,x,.25,side*5,.18,1.2,.18)
      box(light,x,.9,side*5,.3,.25,.3)
    }
    box(metal,0,.7,side*5,24,.15,.14)
  }
  for(let i=-12;i<=12;i++)box(0x825139,i,-.12,0,.94,.26,10)
  // Tilted solar wings and the broken bus mark the survey target.
  box(white,0,.66,3,2.8,1.1,1.7,.18)
  for(const side of [-1,1]){
    box(0x25364a,3.2*side,.5,3,3.4,.15,2,side*-.25)
    for(let k=0;k<4;k++)box(metal,side*(1.6+k),.95-k*.25,3,.06,.08,2.1)
  }
  for(const [color,parts] of batches){
    const material=new T.MeshStandardMaterial({color,roughness:.7,metalness:.25})
    if(color===light)material.emissive.setHex(0x884311)
    const mesh=new T.Mesh(mergeGeometries(parts),material)
    mesh.castShadow=mesh.receiveShadow=true
    scene.group.add(mesh)
    parts.forEach(g=>g.dispose())
  }
}

export function equipment(rover,name){
  const group=new T.Group()
  const panel=new T.MeshStandardMaterial({color:0xe2c9aa,metalness:.3,roughness:.43})
  const rail=new T.MeshStandardMaterial({color:0xe28b34,metalness:.45,roughness:.4})
  const block=(x,y,z,w,h,d,mat=panel)=>{
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    part.position.set(x,y,z);group.add(part);return part
  }
  if(name==='Titan'){
    for(const side of [-1,1])block(side*1.05,1.45,0,.13,.22,2.5,rail)
    block(0,1.6,-.45,1.8,.56,.94)
  }else if(name==='Nova'){
    const lens=new T.Mesh(new T.SphereGeometry(.44,16,10),panel)
    lens.position.set(0,1.95,-.3)
    group.add(lens)
    block(0,2,-.74,.5,.18,.08,rail)
  }else if(name==='Atlas'){
    block(.58,1.65,0,.24,.32,1.8,rail).rotation.x=.26
    block(.58,2,0,.22,.22,1.6).rotation.x=-.26
  }else{
    rover.cameraMast.scale.y=1.38
  }
  const load=block(0,1.42,-1.03,1.1,.27,.28,rail)
  const beacon=block(0,.65,-1.24,.8,.08,.08,new T.MeshBasicMaterial({color:0x76efea}))
  rover.detail.add(group)
  return {load,beacon}
}
