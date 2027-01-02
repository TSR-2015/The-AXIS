// Rendering benchmark only. No server messages or writes to player profiles.
import {createRequire} from 'node:module'
import {createServer} from 'vite'
import {mkdirSync} from 'node:fs'
const {chromium}=createRequire(import.meta.url)(process.env.AXIS_PLAYWRIGHT||'playwright-core')
const vite=await createServer({server:{host:'127.0.0.1',port:5194}})
await vite.listen()
const browser=await chromium.launch({channel:'chrome'})
mkdirSync('qa-bench',{recursive:true})
try{
 const page=await browser.newPage({viewport:{width:1366,height:768}})
 await page.route(/^https:/,r=>r.abort())
 page.on('pageerror',e=>console.log(e.message))
 await page.goto(vite.resolvedUrls.local[0])
 await page.waitForSelector('#landing-page.active')
 for(const quality of [1,2,3])for(const views of [1,4]){
  const metrics=await page.evaluate(async({quality,views})=>{
   const {MarsRoverSceneInstance:scene}=await import('/src/scene/MarsRoverScene.js')
   const {MarsRoverMissionInstance:m}=await import('/src/missions/MarsRoverMission.js')
   const {createRound,act,objective}=await import('/src/missions/FrontierRound.js')
   const engine=window.__engine
   const renderer=engine.renderer
   engine.menuCovered=true
   engine.setQuality(quality)
   m.setMultiplayerPlayers(Array.from({length:4},(_,i)=>({name:'Pilot '+(i+1),playerNumber:i+1})))
   m.viewSeat=views===1?1:0
   m.variant=true
   const r=createRound('Cosmic Heist',4,null,12)
   m.round=r
   scene.init(engine.scene)
   document.querySelector('#landing-page').classList.remove('active')
   document.body.append(engine.container)
   engine.container.style.visibility='visible'
   engine.onWindowResize()
   renderer.info.autoReset=false
   const frames=[]
   const textures=new Set()
   scene.group.traverse(o=>{
    if(o.material)for(const v of Object.values(o.material))if(v?.isTexture)textures.add(v)
   })
   let previous=performance.now(),calls=0,worst=-1
   const driver=r.pilots[0]
   const sample=r.cargo[0]
   for(let i=-20;i<200;i++){
    await new Promise(requestAnimationFrame)
    const start=performance.now(),t=Math.max(i,0)/200
    const x=sample.x+40*Math.max(0,1-t*1.6)**2
    driver.x=x;driver.z=sample.z
    if(i===125){act(r,driver,'sample');scene.animateTestTubeScoop(1,0xcb7544)}
    r.event=i>=150?'Dust storm':''
    for(const p of m.active){
      const d=r.pilots[p.num-1]
      p.roverX=p.num===1?x:p.num===2?7:d.x
      p.roverZ=p.num===1?sample.z:p.num===2?24*t-10:d.z
      p.roverRotation=p.num===1?-Math.PI/2:0
      p.speed=p.num===1?Math.max(0,10-16*t):6
      p.telemetry={...d,target:objective(r,d),cargo:d.cargo.length,effects:[]}
    }
    renderer.info.reset()
    scene.update(1/60,t*4)
    scene.renderSplitScreen(renderer,engine.scene)
    if(i>=0){frames.push(start-previous);calls=Math.max(calls,renderer.info.render.calls)}
    previous=start
   }
   worst=frames.indexOf(Math.max(...frames))
   frames.sort((a,b)=>a-b)
   const bytes=[...textures].reduce((s,t)=>s+(t.image?.width||0)*(t.image?.height||0)*4*(t.generateMipmaps?4/3:1),0)
   const out={quality,views,median:frames[99],p95:frames[189],over33:frames.filter(f=>f>33.34).length,worst,calls,sceneTextureMiB:bytes/1048576,cargo:driver.cargo.length,dpr:renderer.getPixelRatio()}
   renderer.info.autoReset=true
   return out
  },{quality,views})
  console.log(JSON.stringify(metrics))
  await page.screenshot({path:'qa-bench/tier-'+quality+'-'+views+'.jpg'})
  await page.evaluate(async()=>{const {MarsRoverSceneInstance:s}=await import('/src/scene/MarsRoverScene.js');s.cleanup()})
 }
}finally{await browser.close();await vite.close()}
