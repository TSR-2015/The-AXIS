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
let browser
mkdirSync('qa-room',{recursive:true})
const save=(page,name)=>page.screenshot({path:'qa-room/'+name+'.jpg',quality:84})
async function open(path,width,height){
 const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000})
 page.setDefaultTimeout(9000)
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await page.route(/^https:/,r=>r.abort())
 await page.addInitScript(()=>{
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
 browser=await chromium.launch({channel:'chrome'})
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
 await host.selectOption('#frontier-mode','Expedition')
 await host.click('#btn-choice-this-device')
 await host.waitForFunction(()=>/^[A-Z0-9]{4}$/.test(document.querySelector('#lobby-room-code').textContent))
 const room=await host.textContent('#lobby-room-code')
 await save(host,'lobby')
 console.log('Start button',await host.locator('#btn-lobby-start').boundingBox())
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
 assert.deepEqual(errors,[])
 console.log('Verified Expedition, controller seat 2 and quiz landing')
} finally{
 if(browser)for(const ctx of browser.contexts())for(const page of ctx.pages())await save(page,'last-'+browser.contexts().indexOf(ctx)).catch(()=>{})
 await browser?.close()
 server.kill()
}
