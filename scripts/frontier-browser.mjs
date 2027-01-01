import {createRequire} from 'node:module'
import {mkdirSync} from 'node:fs'
const {chromium}=createRequire(import.meta.url)(process.env.AXIS_PLAYWRIGHT||'playwright-core')
const folder=process.argv[2]||'qa'
mkdirSync(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const server=await (await import('vite')).createServer({server:{host:'127.0.0.1',port:5193}})
await server.listen()
try{
const page=await browser.newPage()
page.on('pageerror',e=>console.log(e.message))
await page.route(/^https:/,r=>r.abort())
await page.goto(server.resolvedUrls.local[0])
await page.waitForSelector('#landing-page.active',{timeout:25000})
const snap=async name=>{
 await page.waitForTimeout(500)
 await page.screenshot({path:folder+'/'+name+'.jpg',quality:82,timeout:15000})
}
for(const [width,height] of [[1366,768],[360,800],[768,1024],[844,390],[1920,1080]]){
 await page.setViewportSize({width,height})
 await snap('home-'+width)
}
console.log(await page.evaluate(()=>[performance.getEntriesByType('resource').reduce((n,x)=>n+x.transferSize,0),window.__engine.renderer.info.render.calls]))
await page.setViewportSize({width:1366,height:768})
await page.click('#btn-hero-play')
await snap('play')
await page.click('#btn-select-multi')
await snap('format')
await page.reload()
await page.waitForSelector('#landing-page.active')
await page.evaluate(()=>window.__gameState.changeState('PROGRESS'))
await snap('archive')
await page.evaluate(()=>window.__gameState.changeState('MARS_ROVER'))
for(const count of [1,4]){
if(count===4)await page.evaluate(async()=>{
 const {MultiplayerInstance:net}=await import('/src/network/MultiplayerManager.js')
 const game=window.__gameState
 game.changeState('PROGRESS')
 document.querySelector('#race-format').value='4'
 net.localDriver=false
 net.players=Array.from({length:4},(_,i)=>({playerNumber:i+1,name:'Driver '+(i+1),connected:true}))
 game.isMultiplayer=true
 game.changeState('MARS_ROVER')
})
await snap(count===1?'rover':'four')
console.log(await page.evaluate(async()=>{
 const renderer=window.__engine.renderer,gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
 const samples=[]
 let last=performance.now()
 for(let i=0;i<40;i++){await new Promise(requestAnimationFrame);const now=performance.now();samples.push(now-last);last=now}
 samples.sort((a,b)=>a-b)
 return [debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),renderer.info.render.calls,renderer.info.memory,samples[20],samples[37]]
}))
}
}finally{await browser.close();await server.close()}
