import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {WebSocket} from 'ws';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {viewports,REGION_IDS} from '../src/missions/RoverRace.js';
const port=31000+Math.floor(Math.random()*10000);
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:port,DATA_DIR:mkdtempSync(tmpdir()+'/axis-')},stdio:['ignore','ignore','inherit']});
const clients=[];
after(()=>{for(const c of clients)c.terminate();server.kill()});
before(async()=>{
  for(let i=0;i<100;i++){
    try {await fetch('http://localhost:'+port+'/api/server-info');return} catch{await delay(100)}
  }
  throw Error('Startup failed');
});
async function connect(){
  const ws=new WebSocket('ws://localhost:'+port+'/ws');
  clients.push(ws);
  ws.post=(type,data={})=>ws.send(JSON.stringify({type,...data}));
  ws.next=(type,check=()=>true,timeout=8500)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.off('message',receive);reject(Error('Timeout '+type))},timeout);
    function receive(raw){
      const m=JSON.parse(raw);
      if(m.type!==type||!check(m))return;
      clearTimeout(timer);ws.off('message',receive);resolve(m);
    }
    ws.on('message',receive);
  });
  await once(ws,'open');return ws;
}
test('pixel coverage for odd dimensions',()=>{
  for(let n=1;n<=4;n++) for(const [w,h] of [[431,823],[1919,1079]]) {
    const views=viewports(n,w,h);
    assert.equal(views.length,n);
    assert.equal(views.reduce((s,v)=>s+v.width*v.height,0),w*h);
  }
});
test('driver ownership, simultaneous input, checkpoints and team finish',async()=>{
  for(const [capacity,alpha] of [[2,""],[3,""],[4,""],[4,"13"]]){
    const host=await connect();
    host.post('ROOM_CREATE');
    const {roomId}=await host.next('ROOM_CREATED');
    host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity,alpha});
    await host.next('CONTROLLERS_VIEW_CHANGED');
    const phones=[];
    for(let i=1;i<=capacity;i++){
      const phone=await connect();phones.push(phone);
      const playerId='driver'+i;
      phone.post('ROOM_JOIN',{roomId,playerId,payload:{name:playerId}});
      assert.equal((await phone.next('JOIN_SUCCESS')).player.playerNumber,i);
      phone.post('SET_STATE',{roomId,playerId,state:{isReady:true}});
      await host.next('DEVICE_STATE_CHANGE',m=>m.deviceId===playerId&&m.state.isReady);
    }
    const extra=await connect();
    extra.post('ROOM_JOIN',{roomId,playerId:'extra',payload:{name:'extra'}});
    assert.equal((await extra.next('ERROR')).code,'ROOM_FULL');
    host.post('SET_CONTROLLERS_VIEW',{roomId,view:'MISSION_CONTROL',missionId:'MARS_ROVER'});
    await host.next('CONTROLLERS_VIEW_CHANGED');
    const seen=phones.map((_,i)=>host.next('ROVER_MOVE_STATE',m=>m.playerNumber===i+1));
    phones.forEach((p,i)=>p.post('ROVER_MOVE_STATE',{roomId,playerId:'driver'+(i+1),payload:{keys:{up:true}}}));
    await Promise.all(seen);
    for(let i=0;i<3;i++){
      host.post('ROVER_CHECKPOINT',{roomId,payload:{playerNumber:alpha?1+2*(i%2):capacity,zoneId:REGION_IDS[i],score:5000*(i+1)}});
      await host.next('SCORE_UPDATE');
    }
    host.post('MISSION_COMPLETE',{roomId,payload:{playerNumber:alpha?3:capacity}});
    const result=await host.next('MISSION_COMPLETE');
    assert.equal(result.players.filter(p=>p.completed).length,alpha?2:1);
  }
});
test('55 active quiz players, concurrency, timing, reconnect and rewards',async()=>{
  const host=await connect();
  host.post('Q_CREATE',{user:'host',count:1,seconds:5,manual:true});
  const {pin}=await host.next('Q_JOINED');
  const phones=[];
  for(const size of [1,10,25,40,55]){
    const batch=await Promise.all(Array.from({length:size-phones.length},connect));
    const start=performance.now();
    await Promise.all(batch.map(async (phone,i)=>{
      phone.user='student'+(i+phones.length);
      phone.post('Q_JOIN',{pin,user:phone.user});
      phone.token=(await phone.next('Q_JOINED')).token;
    }));
    phones.push(...batch);
    const rss=readFileSync('/proc/'+server.pid+'/status','utf8').match(/VmRSS:.*/)[0];
    console.log(size,'join batch ms',Math.round(performance.now()-start),rss);
  }
  const extra=await connect();
  extra.post('Q_JOIN',{pin,user:'overflow'});
  await extra.next('Q_ERROR');
  host.post('Q_START',{pin});
  const active=await host.next('Q_STATE',m=>m.phase==='QUESTION_ACTIVE');
  assert(!active.answer&&!active.question.answer);
  const data={index:0,pin,values:['Mercury']};
  await Promise.all(phones.map(async p=>{p.post('Q_ANSWER',data);await p.next('Q_ACCEPTED')}));
  phones[0].post('Q_ANSWER',data);await phones[0].next('Q_ERROR');
  const replacement=await connect();
  replacement.post('Q_JOIN',{pin,user:phones[0].user,token:phones[0].token});
  assert((await replacement.next('Q_STATE')).accepted);
  const result=await host.next('Q_STATE',m=>m.phase==='ANSWER_REVEAL');
  assert.equal(result.submitted,55);assert(result.players.every(p=>p.correct===1&&p.score<=1000));
  replacement.post('Q_ANSWER',data);await replacement.next('Q_ERROR');
  await host.next('Q_STATE',m=>m.phase==='LEADERBOARD');
  host.post('Q_NEXT',{pin,index:0});
  await host.next('Q_STATE',m=>m.phase==='PODIUM');
  host.post('Q_HISTORY',{user:phones[0].user});
  assert.equal((await host.next('Q_HISTORY')).history.length,1);
});
