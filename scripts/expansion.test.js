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
const directory=mkdtempSync(tmpdir()+"/axis-");
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:port,AXIS_ADMIN_TOKEN:'test-only',DATA_DIR:directory},stdio:['ignore','ignore','inherit']});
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
      const joined=await phone.next('JOIN_SUCCESS');
      assert.equal(joined.room.display,'shared');
      assert.equal(joined.player.playerNumber,i);
      phone.post('SET_STATE',{roomId,playerId,state:{isReady:true}});
      await host.next('DEVICE_STATE_CHANGE',m=>m.deviceId===playerId&&m.state.isReady);
    }
    const extra=await connect();
    extra.post('ROOM_JOIN',{roomId,playerId:'extra',payload:{name:'extra'}});
    assert.equal((await extra.next('ERROR')).code,'ROOM_FULL');
    host.post('SET_CONTROLLERS_VIEW',{roomId,view:'MISSION_CONTROL',missionId:'MARS_ROVER'});
    await host.next('CONTROLLERS_VIEW_CHANGED');
    const seen=phones.map((_,i)=>host.next('ROVER_MOVE_STATE',m=>m.playerNumber===i+1));
    phones.forEach((p,i)=>p.post('ROVER_MOVE_STATE',{roomId,playerId:'driver'+(i+1),payload:{keys:{forward:true}}}));
    assert((await Promise.all(seen)).every(m=>m.keys.forward));
    for(let i=0;i<3;i++){
      host.post('ROVER_CHECKPOINT',{roomId,payload:{playerNumber:alpha?1+2*(i%2):capacity,zoneId:REGION_IDS[i],score:5000*(i+1)}});
      await host.next('SCORE_UPDATE');
    }
    host.post('MISSION_COMPLETE',{roomId,payload:{playerNumber:alpha?3:capacity,totals:[{num:1,photos:1},{num:3,photos:1}]}});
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
    const rss=process.platform==='linux'?readFileSync('/proc/'+server.pid+'/status','utf8').match(/VmRSS:.*/)[0]:'RSS unavailable';
    console.log(size,'join batch ms',Math.round(performance.now()-start),rss);
  }
  const extra=await connect();
  extra.post('Q_JOIN',{pin,user:'overflow'});
  await extra.next('Q_ERROR');
  host.post('Q_START',{pin});
  const active=await host.next('Q_STATE',m=>m.phase==='QUESTION_ACTIVE');
  assert(!active.answer&&!active.question.answer);
  const data={index:0,pin,values:['Mercury']};
  const timings=await Promise.all(phones.map(async p=>{const sent=performance.now();p.post('Q_ANSWER',data);await p.next('Q_ACCEPTED');return performance.now()-sent}));
  timings.sort((a,b)=>a-b);console.log("answer acknowledgement median and p95 ms",timings[27],timings[52]);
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
test('playing organizer consumes a seat, concurrent last seat, host recovery, room lock',async()=>{
  const host=await connect();
  host.post('Q_CREATE',{user:'playing-organizer',play:true,capacity:2});
  const {pin,token}=await host.next('Q_JOINED');
  const entrants=await Promise.all(Array.from({length:8},connect));
  const responses=entrants.map((p,i)=>{
    const ready=once(p,'message');
    p.post('Q_JOIN',{pin,user:'challenger'+i});
    return ready.then(([raw])=>JSON.parse(raw).type);
  });
  const types=await Promise.all(responses);
  assert.equal(types.filter(t=>t==='Q_JOINED').length,1);
  assert.equal(types.filter(t=>t==='Q_ERROR').length,7);
  const guest=entrants[types.indexOf('Q_JOINED')];
  guest.post('Q_START',{pin});
  await guest.next('Q_ERROR');
  host.close();
  const back=await connect();
  back.post('Q_JOIN',{pin,token,user:'playing-organizer'});
  assert.equal((await back.next('Q_STATE')).host,true);
  back.post('Q_LOCK',{pin});
  assert.equal((await guest.next('Q_STATE',s=>s.locked)).players.length,2);
  back.post('Q_CLOSE',{pin});
  await guest.next('Q_STATE',s=>s.phase==='CLOSED');
});

test('invalid team selection and spectator steering rejected, reconnect retains seat',async()=>{
  const host=await connect();
  host.post('ROOM_CREATE');
  const {roomId}=await host.next('ROOM_CREATED');
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity:4,alpha:'11'});
  assert.equal((await host.next('ERROR')).code,'INVALID_FORMAT');
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity:2});
  await host.next('CONTROLLERS_VIEW_CHANGED');
  const a=await connect(),b=await connect(),spec=await connect();
  async function enter(phone,playerId,spectator=false,token) {
    phone.post('ROOM_JOIN',{roomId,playerId,payload:{name:playerId,spectator,token}});
    return phone.next('JOIN_SUCCESS');
  }
  const first=await enter(a,'red');
  await enter(b,'blue');
  assert.equal((await enter(spec,'viewer',true)).player.state.role,'spectator');
  b.post('SET_STATE',{roomId,playerId:'blue',state:{isReady:true}});
  await host.next('DEVICE_STATE_CHANGE',m=>m.deviceId==='blue'&&m.state.isReady);
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'MISSION_CONTROL',missionId:'MARS_ROVER'});
  await host.next('CONTROLLERS_VIEW_CHANGED');
  const inputs=[];
  host.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='ROVER_MOVE_STATE')inputs.push(m.playerNumber)});
  for(const playerId of ['viewer','red'])spec.post('ROVER_MOVE_STATE',{roomId,playerId,payload:{keys:{forward:true}}});
  await delay(50);
  assert.deepEqual(inputs,[]);
  a.close();
  await host.next('PLAYER_LEFT');
  const back=await connect();
  const reply=await enter(back,'red',false,first.token);
  assert.equal(reply.player.playerNumber,1);
  assert.equal(reply.player.state.view,'MISSION_CONTROL');
});
for(const file of ['test_airconsole.js','test_multiplayer.js']) {
  test(file,async()=>{
    const child=spawn(process.execPath,['scripts/'+file],{
      env:{...process.env,DATA_DIR:directory,WS_URL:'ws://localhost:'+port+'/ws'},
      timeout:20000
    });
    let log='';
    for(const pipe of [child.stdout,child.stderr])pipe.on('data',chunk=>log+=chunk);
    const [status]=await once(child,'exit');
    assert.equal(status,0,log);
  });
}
test('operations access is restricted and returns aggregate results',async()=>{
  const url='http://localhost:'+port+'/api/operations';
  assert.equal((await fetch(url)).status,403);
  const response=await fetch(url,{headers:{Authorization:'Bearer test-only'}});
  const data=await response.json();
  assert(data.history.some(match=>match.count===55));
  assert(data.rooms.every(room=>!room.secret&&!room.questions));
});
test('custom pack enforces format and hides the key on the wire',async()=>{
  const ws=await connect();
  const q={text:'Select two',type:'multiple',options:['a','b','c'],answer:['a','b'],seconds:5,explanation:'Two correct answers'};
  ws.post('Q_CREATE',{user:'custom',custom:[{...q,answer:['invalid']}]});
  await ws.next('Q_ERROR');
  ws.post('Q_CREATE',{user:'custom',custom:[q],play:true});
  const {pin}=await ws.next('Q_JOINED');
  ws.post('Q_START',{pin});
  const s=await ws.next('Q_STATE',m=>m.phase==='QUESTION_ACTIVE');
  assert.equal(JSON.stringify(s).includes(q.explanation),false);
  ws.post('Q_ANSWER',{pin,index:0,values:['b','a']});
  await ws.next('Q_ACCEPTED');
  assert((await ws.next('Q_STATE',m=>m.phase==='ANSWER_REVEAL')).result.correct);
  ws.post('Q_CLOSE',{pin});
});

test('This Device reserves camera one and restores the guest camera on reconnect',async()=>{
  const host=await connect();
  host.post('ROOM_CREATE');
  const {roomId}=await host.next('ROOM_CREATED');
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity:2,localDriver:true});
  await host.next('CONTROLLERS_VIEW_CHANGED');
  let token;
  for(let i=0;i<2;i++){
    const phone=await connect();
    phone.post('ROOM_JOIN',{roomId,playerId:'personal',payload:{name:'Pilot',token}});
    const joined=await phone.next('JOIN_SUCCESS');
    assert.equal(joined.room.display,'device');
    assert.equal(joined.player.playerNumber,2);
    token=joined.token;
    phone.close();
    await new Promise(resolve=>phone.once('close',resolve));
  }
  host.close();
});
test('Frontier room rejects forged local steering and restores the same round after pause',async()=>{
  const host=await connect(),phone=await connect();
  host.post('ROOM_CREATE');
  const {roomId}=await host.next('ROOM_CREATED');
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity:2,localDriver:true,localId:'testLocal'});
  await host.next('CONTROLLERS_VIEW_CHANGED');
  const playerId='guest';
  phone.post('ROOM_JOIN',{roomId,playerId,payload:{name:'Guest'}});
  await phone.next('JOIN_SUCCESS');
  phone.post('SET_STATE',{roomId,playerId,state:{isReady:true}});
  await host.next('DEVICE_STATE_CHANGE',m=>m.state.isReady);
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'MISSION_CONTROL',missionId:'MARS_ROVER',mode:'Rover Rush'});
  const first=await phone.next('FRONTIER');
  phone.post('ROVER_MOVE_STATE',{roomId,playerId:'testLocal',payload:{keys:{forward:true}}});
  await delay(150);
  phone.post('ROVER_MOVE_STATE',{roomId,playerId,payload:{keys:{forward:true}}});
  const moving=await host.next('FRONTIER',m=>m.pilots[1].speed>0);
  assert.equal(moving.pilots[0].speed,0);
  host.post('GAME_STATE_PAUSE',{roomId});
  await phone.next('GAME_STATE_PAUSE');
  host.post('GAME_STATE_RESUME',{roomId});
  assert.equal((await phone.next('FRONTIER')).match,first.match);
  host.post('SET_CONTROLLERS_VIEW',{roomId,view:'LOBBY',capacity:2});
  await phone.next('CONTROLLERS_VIEW_CHANGED');
});
