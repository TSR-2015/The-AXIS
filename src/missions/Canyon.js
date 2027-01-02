// Measurements in world metres. Render and simulation share all portal bounds.
export const passages=[
  {x:0,z:20,half:10.5,width:7,roof:3.5},
  ...[-1,1].flatMap(side=>[35,69].map(d=>({x:d*side,z:d*side,half:7.5,width:6,roof:5.5})))
]
export function blocked(x,z,radius=1.05,y=0){
  return passages.some(t=>{
    if(Math.abs(x-t.x)>t.half+radius)return false
    const across=Math.abs(z-t.z)
    return Math.abs(across-t.width)<1.5+radius&&y<t.roof+3||
      across<t.width+1.5&&y>=t.roof-.3&&y<t.roof+3
  })
}
export function clearSite(site){
  for(const t of passages){
    if(Math.abs(site.x-t.x)>t.half+1.5)continue
    const d=site.z-t.z
    if(Math.abs(Math.abs(d)-t.width)<3)site.z=t.z+Math.sign(d)*(t.width-3)
  }
  return site
}

// A two-metre grid with extra clearance for turning. Cache only the latest
// route per seat and invalidate it when the destination or bridge changes.
const paths=new WeakMap()
const cell=(x,z)=>Math.round(x/2)+54+109*(Math.round(z/2)+54)
const point=i=>({x:i%109*2-108,z:Math.floor(i/109)*2-108})
export function route(p,target,closed){
  const wall=(x,z)=>blocked(x,z,1.4)||closed&&Math.abs(Math.abs(x)-11)<=1.1&&Math.abs(z)<=7
  function visible(a,b){
    const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z))
    for(let i=1;i<n;i++)if(wall(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false
    return true
  }
  if(visible(p,target))return target
  const end=cell(target.x,target.z)
  let map=paths.get(p)
  if(!map||end!==map.end||closed!==map.closed){
    const next=new Int16Array(109*109).fill(-1)
    const queue=[end]
    next[end]=end
    for(let i=0;i<queue.length;i++){
      const at=queue[i]
      for(const j of [at+1,at-1,at+109,at-109]){
        if(next[j]!==-1||Math.abs(at%109-j%109)>1)continue
        const {x,z}=point(j)
        if(wall(x,z))continue
        next[j]=at;queue.push(j)
      }
    }
    map={end,closed,next}
    paths.set(p,map)
  }
  let cursor=cell(p.x,p.z)
  if(map.next[cursor]<0){
    cursor=[cursor+1,cursor-1,cursor+109,cursor-109].find(i=>map.next[i]>=0)
    if(cursor==null)return target
  }
  let best=point(cursor)
  for(let i=0;i<48&&cursor!==end;i++){
    cursor=map.next[cursor]
    const waypoint=point(cursor)
    if(!visible(p,waypoint))break
    best=waypoint
  }
  return {...best,name:'Detour',detour:true}
}
