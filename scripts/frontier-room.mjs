import {createRequire} from 'node:module'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.env.AXIS_PLAYWRIGHT||'playwright-core')
const port=32000+Math.floor(Math.random()*8000)
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:port,NODE_ENV:'production',DATA_DIR:mkdtempSync(tmpdir()+'/axis-browser-')},stdio:['ignore','ignore','inherit']})
const url='http://127.0.0.1:'+port
const errors=[]
const rush=process.argv.includes('--rush')
let browser
mkdirSync('qa-room',{recursive:true})
const save=(page,name)=>page.screenshot({path:'qa-room/'+name+'.jpg',quality:84})
async function open(path,width,height){
 const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000})
 page.setDefaultTimeout(9000)
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('console',m=>{if(m.type()==='error'&&/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text()))errors.push(m.text())})
 await page.route(/^https:/,r=>r.abort())
 await page.addInitScript(()=>{
   window.vitals={lcp:0,shift:0,slowestInteraction:0}
   for(const type of ['largest-contentful-paint','layout-shift','event']){
     new PerformanceObserver(list=>{
       for(const entry of list.getEntries()){
         if(type==='largest-contentful-paint')window.vitals.lcp=entry.startTime
         if(type==='layout-shift'&&!entry.hadRecentInput)window.vitals.shift+=entry.value
         if(type==='event'&&entry.interactionId)window.vitals.slowestInteraction=Math.max(window.vitals.slowestInteraction,entry.duration)
       }
     }).observe({type,buffered:true,durationThreshold:16})
   }
   window.testPeers=[]
   const WS=window.WebSocket
   window.WebSocket=class extends WS{
     constructor(...args){
       super(...args)
       this.addEventListener('message',e=>{
         const data=JSON.parse(e.data)
         if(data.type==='FRONTIER')window.round=data
       })
     }
     send(data){
       if(!window.lag)return super.send(data)
       setTimeout(()=>{if(this.readyState===WS.OPEN)super.send(data)},window.lag)
     }
   }
   const Base=window.RTCPeerConnection
   window.RTCPeerConnection=class extends Base{
     constructor(...args){super(...args);window.testPeers.push(this)}
   }
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
     const ctx=new AudioContext()
     return ctx.createMediaStreamDestination().stream
   }})
 })
 if(!path)await page.addInitScript(()=>{localStorage.ito_user_profile=JSON.stringify({name:'Test pilot',avatarId:'astronaut_01',avatarUrl:'/avatars/astronaut_01.png',interests:[]})})
 await page.goto(url+'/'+path)
 return page
}
try{
 for(let attempt=0;attempt<100;attempt++){
   if(server.exitCode!==null)throw Error('Local room server exited before startup')
   const ready=await fetch(url,{method:'HEAD'}).catch(()=>null)
   if(ready?.ok)break
   if(attempt===99)throw Error('Room server did not become ready')
   await delay(100)
 }
 browser=await chromium.launch({channel:'chrome'})
 if(process.argv.includes('--lab')){
   for(let i=0;i<4;i++){
     const mobile=await open('',360,800)
     await mobile.waitForSelector('#landing-page.active',{timeout:25000})
     await delay(1400)
     const bytes=await mobile.evaluate(()=>performance.getEntriesByType('resource').reduce((n,e)=>n+e.transferSize,0))
     await mobile.tap('#btn-hero-play')
     await mobile.waitForSelector('#btn-select-multi')
     await delay(600)
     console.log('360x800 localhost',bytes,await mobile.evaluate(()=>window.vitals))
     await mobile.context().close()
   }
 }
 if(process.argv.includes('--shared')){
   for(const format of ['3','413']){
     const screen=await open('',1366,768)
     await screen.waitForSelector('#landing-page.active',{timeout:25000})
     await screen.click('#btn-hero-play')
     await screen.click('#btn-select-multi')
     await screen.selectOption('#race-format',format)
     await screen.selectOption('#frontier-mode',format==='413'?'Expedition':'Cosmic Heist')
     await screen.click('#btn-choice-pc-screen')
     await screen.waitForFunction(()=>/^[A-Z0-9]{4}$/.test(document.querySelector('#lobby-room-code').textContent))
     const code=await screen.textContent('#lobby-room-code')
     const phones=[]
     for(let n=1;n<=Number(format[0]);n++){
       const pad=await open('controller?room='+code,844,390)
       phones.push(pad)
       await pad.fill('#username-input','Pilot '+n)
       await pad.click('#btn-auth-join')
       await pad.waitForSelector('#view-lobby.active')
       if(await pad.isVisible('#btn-toggle-ready'))await pad.click('#btn-toggle-ready')
     }
     await screen.click('#btn-lobby-start')
     await screen.waitForSelector('#round-time')
     await Promise.all(phones.map(async pad=>{
       const rect=await pad.locator('#dpad-up').boundingBox()
       await pad.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2)
       await pad.mouse.down()
     }))
     await screen.waitForFunction(()=>window.round.pilots.every(p=>p.distance>3))
     await Promise.all(phones.map(pad=>pad.mouse.up()))
     await screen.waitForFunction(()=>window.round.pilots.every(p=>p.speed===0))
     assert(await screen.evaluate(()=>{
       const clock=document.querySelector('#round-time').getBoundingClientRect()
       const headers=[...document.querySelectorAll('.driver-panel header')]
       return headers.length===window.round.pilots.length&&headers.every(h=>h.getBoundingClientRect().top>=clock.bottom)
     }))
     const teams=await screen.evaluate(()=>window.round.pilots.map(p=>p.team))
     assert.deepEqual(teams,format==='3'?['1','2','3']:['Alpha','Bravo','Alpha','Bravo'])
     await save(screen,'shared-'+format)
     console.log('Verified concurrent shared driving',teams)
     if(format==='413'){
       const crew=[phones[0],phones[2]]
       async function drive(pad){
         await pad.evaluate(()=>{
           window.pilotTimer=setInterval(()=>{
             const c=window.ctrl,p=window.round.pilots[c.playerNumber-1]
             const dx=p.target.x-p.x,dz=p.target.z-p.z
             const heading=Math.atan2(dx,dz)-p.yaw
             const turn=Math.atan2(Math.sin(heading),Math.cos(heading))
             c.activeDirections.clear()
             if(!p.target.detour&&Math.hypot(dx,dz)<6){
               c.sendRoverStop();clearInterval(window.pilotTimer);window.pilotTimer=null;return
             }
             if(Math.abs(turn)>.12)c.activeDirections.add(turn>0?'left':'right')
             if(Math.abs(turn)<.46)c.activeDirections.add('up')
             c.sendRoverMoveState()
           },60)
         })
         await pad.waitForFunction(()=>window.pilotTimer===null,null,{timeout:50000})
         await pad.waitForFunction(()=>window.round.pilots[window.ctrl.playerNumber-1].speed===0)
       }
       await Promise.all(crew.map(drive))
       await Promise.all(crew.map(async pad=>{
         await pad.tap('#btn-action-a');await pad.tap('#btn-action-c')
         await pad.waitForFunction(()=>window.round.pilots[window.ctrl.playerNumber-1].crew.hint.includes('Ping'))
       }))
       await Promise.all(crew.map(drive))
       await Promise.all(crew.map(pad=>pad.getByText('Ping',{exact:true}).click()))
       await delay(800)
       await save(crew[0],'terminal')
       await Promise.all(crew.map(async pad=>{
         const clue=await pad.evaluate(()=>window.round.pilots[window.ctrl.playerNumber-1].crew.hint.split('sent ')[1])
         assert(['Sun','Moon','Star'].includes(clue))
         await pad.getByText(clue,{exact:true}).tap()
       }))
       await screen.waitForFunction(()=>[0,2].every(i=>window.round.pilots[i].crew.hint.includes('Excavate')))
       console.log('Verified team photo, complementary clues and simultaneous link')
     }
     for(const page of [...phones,screen])await page.context().close()
   }
 }
 const host=await open('',1366,768)
 await host.waitForSelector('#landing-page.active',{timeout:25000})
 await save(host,'home')
 await host.click('#nav-btn-profile')
 for(const tab of ['profile-record','matches','achievements','settings']){
   await host.click('[data-tab="tab-'+tab+'"]')
   await delay(300)
   await save(host,tab)
 }
 await host.click('#driver-preferences summary')
 await host.locator('#driver-preferences select').first().selectOption('Ochre')
 await host.click('#btn-profile-modal-close')
 await host.click('#nav-btn-settings')
 await delay(400)
 await save(host,'graphics')
 await host.click('#btn-pc-settings-close')
 await host.click('#btn-hero-play')
 await host.click('#btn-select-multi')
 await host.selectOption('#frontier-mode',rush?'Rover Rush':'Expedition')
 if(rush)await host.selectOption('#rush-laps','1')
 await host.click('#btn-choice-this-device')
 await host.waitForFunction(()=>/^[A-Z0-9]{4}$/.test(document.querySelector('#lobby-room-code').textContent))
 const room=await host.textContent('#lobby-room-code')
 await save(host,'lobby')
 const startBox=await host.locator('#btn-lobby-start').boundingBox()
 assert(startBox&&startBox.y+startBox.height<=768)
 await host.click('.qr-bracket-box')
 await host.waitForSelector('#qr-enlarged-modal.active')
 assert.equal(await host.textContent('#qr-enlarged-room-code'),room)
 await host.click('#btn-qr-enlarged-close')
 const phone=await open('controller?room='+room,844,390)
 await save(phone,'join')
 if(await phone.isVisible('#username-input')){
   assert.equal(await phone.inputValue('#roomcode-input'),room)
   await phone.fill('#username-input','Survey')
   await phone.click('#btn-auth-join')
 }
 await phone.waitForSelector('#view-lobby.active')
 await save(phone,'guest')
 await phone.selectOption('#garage-select','Atlas')
 if(await phone.isVisible('#btn-toggle-ready'))await phone.click('#btn-toggle-ready')
 await host.click('#btn-lobby-start')
 await host.waitForSelector('#round-time')
 await phone.waitForSelector('#pilot-camera canvas',{timeout:15000})
 for(const lag of [100,200]){
   await phone.evaluate(ms=>window.lag=ms,lag)
   const pad=await phone.locator('#dpad-up').boundingBox()
   const start=Date.now()
   await phone.mouse.move(pad.x+pad.width/2,pad.y+pad.height/2)
   await phone.mouse.down()
   await phone.waitForFunction(()=>window.round.pilots[1].speed>0)
   console.log('First movement with outbound delay',lag,Date.now()-start)
   await delay(600)
   await phone.mouse.up()
   await phone.waitForFunction(()=>window.round.pilots[1].speed===0)
 }
 await phone.evaluate(()=>window.lag=0)
 await host.keyboard.down('w')
 await delay(1300)
 await host.keyboard.up('w')
 await save(host,'drive')
 await save(phone,'controller')
 assert.equal(await phone.getAttribute('#pilot-camera canvas','data-seat'),'2')
 assert((await phone.textContent('#rover-info')).includes('Atlas'))
 for(const p of [host,phone]){
   await p.getByRole('button',{name:'Join voice'}).click()
   await p.getByRole('button',{name:'Leave voice'}).waitFor()
 }
 await phone.waitForFunction(()=>window.testPeers.some(p=>p.connectionState==='connected'))
 await phone.getByRole('button',{name:'Mute',exact:true}).click()
 assert(await phone.evaluate(()=>!window.testPeers[0].getSenders()[0].track.enabled))
 for(const p of [phone,host])await p.getByRole('button',{name:'Leave voice'}).click()
 const observer=await open('controller?spectator=1',844,390)
 await observer.fill('#roomcode-input',room)
 await observer.fill('#username-input','Spectator')
 await observer.click('#btn-auth-join')
 await observer.waitForSelector('#follow-seat option[value="1"]',{state:'attached'})
 await observer.selectOption('#follow-seat','1')
 await observer.waitForSelector('#pilot-camera canvas')
 assert.equal(await observer.getAttribute('#pilot-camera canvas','data-seat'),'1')
 await observer.selectOption('#follow-seat','0')
 await observer.waitForSelector('#race-radar')
 const quiz=await open('quiz.html',360,800)
 await delay(900)
 await save(quiz,'quiz')
 if(rush){
   await host.evaluate(()=>{
     const held=new Set()
     const cycle=setInterval(()=>{
       const p=window.round.pilots[0]
       const angle=Math.atan2(p.target.x-p.x,p.target.z-p.z)-p.yaw
       const turn=Math.atan2(Math.sin(angle),Math.cos(angle))
       for(const [code,flag] of Object.entries({KeyA:turn>.14,KeyD:turn<-.14,KeyW:Math.abs(turn)<.45,ShiftLeft:true})){
         const down=flag&&!window.round.results
         if(held.has(code)===down)continue
         if(down)held.add(code);else held.delete(code)
         document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true}))
       }
       if(window.round.results)clearInterval(cycle)
     },70)
   })
   await host.waitForSelector('#skip-sweep, .frontier-dialog[open]',{timeout:140000})
   if(await host.isVisible('#skip-sweep'))await host.click('#skip-sweep')
   await host.waitForSelector('.frontier-dialog[open]')
   await save(host,'results')
   assert.equal(await host.evaluate(()=>window.round.pilots[0].score),9)
   await host.getByText('Watch finish',{exact:true}).click()
   await host.click('#skip-replay')
   await host.getByText('Rematch lobby',{exact:true}).click()
   await host.waitForSelector('#lobby-screen.active')
   await phone.waitForSelector('#view-lobby.active')
   await host.click('#btn-lobby-exit-nav')
   await host.waitForSelector('#landing-page.active')
 }
 assert.deepEqual(errors,[])
 console.log('Verified',rush?'Rush, replay and return':'Expedition','with controller seat 2 and quiz landing')
} finally{
 if(browser)for(const ctx of browser.contexts())for(const page of ctx.pages())await save(page,'last-'+browser.contexts().indexOf(ctx)).catch(()=>{})
 await browser?.close()
 server.kill()
}
