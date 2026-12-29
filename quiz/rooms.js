import {CUSTOM_LIMIT} from './limits.js';
import {randomInt,randomUUID} from 'node:crypto';
import {bank,shuffle,validate} from './questions.js';

function send(ws,data) {
  if(ws?.readyState===1) ws.send(JSON.stringify(data));
}
function stats(p) {
  Object.assign(p,{score:0,correct:0,streak:0,best:0,time:0,missed:0,rank:1,quick:false});
}
function grade(q,values) {
  if(!Array.isArray(values)||!values.length||values.length>8||values.some(x=>typeof x!=='string'||!x.trim()||x.length>300)) throw Error('Invalid answer');
  if(!['multiple','order'].includes(q.type)&&values.length!==1) throw Error('Choose one answer');
  if(q.type==='typed') return q.answer.some(x=>x.trim().toLowerCase()===values[0].trim().toLowerCase());
  if(q.type==='number') return Math.abs(+q.answer[0]- +values[0])<=q.tolerance;
  if(new Set(values).size!==values.length||values.some(x=>!q.options.includes(x))) throw Error('Unknown answer');
  if(q.type==='order'&&values.length!==q.options.length) throw Error('Order every option');
  return q.type!=='poll' && values.length===q.answer.length && values.every((x,i)=>q.type==='order'?x===q.answer[i]:q.answer.includes(x));
}

export function quizService({getUser,save,commit,users}) {
  const rooms=new Map();
  function broadcast(r) {
    const q=r.questions[r.index];
    const reveal=['ANSWER_REVEAL','LEADERBOARD','FINAL_RESULTS','PODIUM','COMPLETED'].includes(r.phase);
    const roster=r.players.map(({id,name,avatar,score,rank,correct,streak,ws})=>({id,name,avatar,score,rank,correct,streak,online:!!ws}));
    const shared={type:'Q_STATE',version:++r.version,pin:r.pin,phase:r.phase,title:r.title,locked:r.locked,capacity:r.capacity,
      index:r.index,count:r.questions.length,deadline:r.deadline,now:Date.now(),players:roster,submitted:r.answers.size,manual:r.manual,music:r.music};
    for(const p of new Set([r.host,...r.players,...r.viewers])) {
      const state={...shared,host:p===r.host,id:p.id,playing:r.players.includes(p),accepted:r.answers.has(p.id)};
      if(q && (reveal||['QUESTION_INTRO','QUESTION_ACTIVE','QUESTION_LOCKED'].includes(r.phase))) {
        state.question={text:r.hide&&!state.host&&!reveal?'Watch the host screen':q.text,type:q.type,seconds:q.seconds,
          options:r.phase==='QUESTION_INTRO'?[]:q.options,media:q.media};
        if(reveal) Object.assign(state,{answer:q.answer,explanation:r.explain?q.explanation:'',distribution:q.options.map(x=>[...r.answers.values()].filter(a=>a.values.includes(x)).length),
          correctCount:[...r.answers.values()].filter(x=>x.correct).length,result:r.answers.get(p.id),unanswered:r.players.length-r.answers.size});
      }
      send(p.ws,state);
    }
  }
  function close(r) {
    clearTimeout(r.timer); clearTimeout(r.grace); clearTimeout(r.batch);
    rooms.delete(r.pin);
    r.phase='CLOSED'; broadcast(r);
  }
  function phase(r,name,ms=0,next) {
    clearTimeout(r.timer);
    r.phase=name;
    r.deadline=ms?Date.now()+ms:0;
    broadcast(r);
    if(ms) r.timer=setTimeout(next,ms);
  }
  function intro(r) {
    r.index++;
    r.answers.clear();
    phase(r,'QUESTION_INTRO',1600,()=>phase(r,'QUESTION_ACTIVE',r.questions[r.index].seconds*1000,()=>{
      phase(r,'QUESTION_LOCKED',400,()=>reveal(r));
    }));
  }
  function reveal(r) {
    const q=r.questions[r.index];
    for(const p of r.players) {
      const a=r.answers.get(p.id);
      if(q.type==='poll') continue;
      if(!a) p.missed++;
      if(!a?.correct){p.streak=0;continue;}
      p.correct++;
      p.time+=a.elapsed;
      p.quick ||= a.elapsed<=2000;
      p.best=Math.max(p.best,++p.streak);
      const speed=Math.max(0,1-a.elapsed/(1000*q.seconds));
      const base=r.scoring==='accuracy'?1000:500+500*speed;
      a.points=r.scoring==='unscored'?0:Math.round(base*q.multiplier*(r.scoring==='double'?2:1));
      p.score+=a.points;
    }
    const compare=(a,b)=>b.score-a.score||b.correct-a.correct||(r.scoring==='accuracy'?0:a.time-b.time);
    r.players.sort(compare).forEach((p,i,list)=>p.rank=i&&!compare(list[i-1],p)?list[i-1].rank:i+1);
    phase(r,'ANSWER_REVEAL',4500,()=>phase(r,'LEADERBOARD',r.manual?0:4000,()=>advance(r)));
  }
  function advance(r) {
    if(r.index+1<r.questions.length) return intro(r);
    const scored=r.questions.filter(q=>q.type!=='poll').length;
    for(const p of r.players) {
      const user=getUser(p.user);
      if(!user) continue;
      const history=user.quizHistory??=[];
      if(history.some(x=>x.match===r.match)) continue;
      const eligible=r.players.length>=2 && scored>0 && p.correct>0 && r.scoring!=='unscored';
      const win=eligible&&p.rank===1;
      history.push({match:r.match,title:r.title,date:Date.now(),score:p.score,rank:p.rank,correct:p.correct,total:scored,best:p.best,win});
      const badges=user.quizBadges??={};
      const award=(key,yes)=>{if(yes&&!badges[key]) badges[key]=Date.now()};
      award('First Contact',true); award('First Crown',win); award('Podium Arrival',eligible&&p.rank<=3);
      award('Quick Thinker',p.quick); award('Perfect Orbit',scored&&p.correct===scored);
      award('Streak Master',p.best>=10); award('Ultimate Champion',win&&r.players.length===55);
      award('Quiz Veteran',history.length>=50);award('King of All Quiz',history.filter(x=>x.win).length>=10);
    }
    commit();
    phase(r,'FINAL_RESULTS',2000,()=>phase(r,'PODIUM',6500,()=>phase(r,'COMPLETED')));
  }
  function message(ws,m) {
    try {
      if(!ws.windowStart||Date.now()-ws.windowStart>1000){ws.windowStart=Date.now();ws.requests=0}
      if(++ws.requests>20) throw Error('Slow down');
      const user=String(m.user||'').slice(0,80);
      if(m.type==='Q_HISTORY') {
        const u=getUser(user);
        const leaders=users().flatMap(u=>(u.quizHistory||[]).map(h=>({name:u.profile.name,score:h.score}))).sort((a,b)=>b.score-a.score).slice(0,20);
        return send(ws,{type:'Q_HISTORY',sizes:Object.fromEntries(['','Easy','Standard'].map(d=>[d,bank.filter(q=>!d||q.difficulty===d).length])),history:u?.quizHistory?.slice(-50)||[],badges:u?.quizBadges||{},leaders});
      }
      let r=rooms.get(String(m.pin));
      let p=ws.quiz?.p;
      if(['Q_CREATE','Q_JOIN'].includes(m.type)) {
        if(ws.quiz||!user) throw Error('Invalid session');
        const u=getUser(user)||save({id:user,name:String(m.name||'Explorer').slice(0,24),avatarId:String(m.avatarId||'astronaut_01')});
        p={id:randomUUID(),secret:randomUUID(),name:u.profile.name,avatar:u.profile.avatarUrl,user,ws};
        stats(p);
        if(m.type==='Q_CREATE') {
          const capacity=m.capacity??55;
          if(!Number.isInteger(capacity)||capacity<1||capacity>55) throw Error('Capacity must be 1–55');
          if(m.custom && (!Array.isArray(m.custom)||m.custom.length>CUSTOM_LIMIT)) throw Error('Use at most '+CUSTOM_LIMIT+' questions');
          let questions=m.custom?.length?m.custom.map(validate):bank;
          if(m.difficulty && !m.custom?.length) questions=questions.filter(q=>q.difficulty===m.difficulty);
          if(m.random) questions=shuffle(questions);
          const count=m.count??questions.length;
          if(!Number.isInteger(count)||count<1||count>questions.length) throw Error('Choose a valid question count for this pack');
          questions=questions.slice(0,count).map(q=>validate({...q,seconds:m.seconds||q.seconds,options:m.shuffle||q.type==='order'||!m.custom?.length?shuffle(q.options):q.options}));
          let pin;
          do pin=String(randomInt(100000,1000000)); while(rooms.has(pin));
          r={pin,host:p,title:String(m.title||'Orbital challenge').slice(0,64),questions,capacity,players:m.play?[p]:[],viewers:[],
            manual:!!m.manual,late:!!m.late,spectators:!!m.spectators,hide:!!m.hide,music:m.music!==false,explain:m.explain!==false,
            scoring:m.scoring,phase:'LOBBY',version:0,index:-1,answers:new Map(),locked:false};
          rooms.set(pin,r);
        } else {
          if(!r) throw Error('PIN not found');
          const prior=[r.host,...r.players,...r.viewers].find(x=>x.user===user);
          if(prior) {
            if(m.token!==prior.secret) throw Error('Already joined on another device');
            p=prior;
            if(p.ws) {p.ws.quiz=null;p.ws.close(4001)}
            p.ws=ws;
            if(p===r.host) clearTimeout(r.grace);
          } else {
            if(r.locked||!(r.phase==='LOBBY'||r.late&&['COUNTDOWN','QUESTION_INTRO','QUESTION_ACTIVE'].includes(r.phase))) throw Error('Room locked');
            if(m.watch&&r.spectators&&r.viewers.length<55) r.viewers.push(p);
            else if(!m.watch&&r.players.length<r.capacity) r.players.push(p);
            else throw Error('Room full or spectating disabled');
          }
        }
        ws.quiz={p,r};
        send(ws,{type:'Q_JOINED',pin:r.pin,token:p.secret});
        return broadcast(r);
      }
      if(!r||ws.quiz?.r!==r||p?.ws!==ws) throw Error('Join first');
      if(m.type==='Q_ANSWER') {
        const now=Date.now();
        if(r.phase!=='QUESTION_ACTIVE'||now>=r.deadline||m.index!==r.index||!r.players.includes(p)||r.answers.has(p.id)) throw Error('Answer locked');
        const q=r.questions[r.index];
        const correct=grade(q,m.values);
        r.answers.set(p.id,{values:m.values,correct,points:0,elapsed:Math.max(0,now-r.deadline+q.seconds*1000)});
        send(ws,{type:'Q_ACCEPTED',index:r.index});
        if(!r.batch) r.batch=setTimeout(()=>{r.batch=null;broadcast(r)},100);
        return;
      }
      if(m.type==='Q_LEAVE'&&p!==r.host){
        if(r.phase==='LOBBY') r.players=r.players.filter(x=>x!==p);
        r.viewers=r.viewers.filter(x=>x!==p);
        p.ws=null;ws.quiz=null;broadcast(r);return;
      }
      if(p!==r.host) throw Error('Organizer only');
      if(m.type==='Q_CLOSE') return close(r);
      if(m.type==='Q_LOCK'){r.locked=!r.locked;return broadcast(r)}
      if(m.type==='Q_KICK'&&r.phase==='LOBBY') {
        const target=r.players.find(x=>x.id===m.id&&x!==p);
        if(target){r.players.splice(r.players.indexOf(target),1);target.ws?.close(4003);broadcast(r)}
        return;
      }
      if(m.type==='Q_START'&&r.phase==='LOBBY') {
        if(m.solo===true && !r.players.includes(p)){
          if(r.players.length)throw Error('The roster changed. Check the lobby and start again.');
          r.players.push(p);
        }
        if(!r.players.some(x=>x.ws))throw Error('Wait for a player to connect or start solo in an empty room.');
        r.match=randomUUID();
        return phase(r,'COUNTDOWN',3000,()=>intro(r));
      }
      if(m.type==='Q_NEXT'&&r.phase==='LEADERBOARD'&&m.index===r.index) return advance(r);
      if(m.type==='Q_REMATCH'&&r.phase==='COMPLETED') {
        r.players.forEach(stats);r.answers.clear();r.index=-1;return phase(r,'LOBBY');
      }
      throw Error('Action unavailable in this phase');
    } catch(error){send(ws,{type:'Q_ERROR',message:error.message})}
  }
  function disconnect(ws) {
    if(!ws.quiz)return;
    const {p,r}=ws.quiz;
    p.ws=null;
    if(rooms.get(r.pin)!==r)return;
    if(p===r.host)r.grace=setTimeout(()=>close(r),60000);
    broadcast(r);
  }
  return {message,disconnect,
    summary:()=>[...rooms.values()].map(r=>({code:r.pin,mode:"K.O.A.Q.",phase:r.phase,title:r.title,participants:r.players.length,capacity:r.capacity,locked:r.locked})),
    lock(pin,locked){const r=rooms.get(pin);if(!r)return false;r.locked=locked;broadcast(r);return true}
  };
}
