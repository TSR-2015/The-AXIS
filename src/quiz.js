import {CUSTOM_LIMIT,PACK_BYTES} from '../quiz/limits.js';
import QRCode from 'qrcode';
import {ProfileInstance as profile} from './managers/ProfileManager.js';
import {AudioInstance as audio} from './managers/AudioManager.js';
import './ui/quiz.css';

const $=s=>document.querySelector(s);
const main=$('main'),notice=$('aside'),params=new URLSearchParams(location.search);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const image=url=>'<img alt="" src="'+esc(/^\/avatars\/[\w.-]+$/.test(url)?url:'/avatars/astronaut_01.png')+'">';
const button=(id,text)=>'<button type="button" data-action="'+id+'">'+text+'</button>';
const homeLink='<a href="/quiz.html">Quiz home</a>';
let invitationOrigin=location.origin;
if(['localhost','127.0.0.1'].includes(location.hostname)){
  fetch('/api/server-info').then(r=>r.json()).then(info=>{
    invitationOrigin=new URL(info.controllerUrl).origin;
    if(state?.host&&state.phase==='LOBBY')render();
  }).catch(()=>{});
}
let socket,pin=params.get('pin'),state,historyData,tab='home',selection=[],end=0,lastSecond,custom=JSON.parse(localStorage.axisQuestions||'[]');
const identity=()=>({...profile.getProfile(),user:profile.userId});
const config=JSON.parse(localStorage.ito_game_settings||'{}');
audio.setMasterVolume((config.masterVolume??85)*(config.sfxVolume??100)/10000);
audio.masterLevel=(config.masterVolume??85)/100;
function mix(){
  audio.setTrack(state?.music===false?null:'orbit');
  $('#sound').textContent=audio.muted?'Sound off':'Sound on';
}
$('#sound').onclick=()=>{audio.toggleMute();mix()};
function post(type,data={}){
  if(socket?.readyState!==1){notice.textContent='Connecting…';return}
  const message=JSON.stringify({type,pin,...data});
  if(type==='Q_CREATE'&&new Blob([message]).size>PACK_BYTES){notice.textContent='Pack exceeds 1 MB. Shorten the questions or split the pack.';return}
  socket.send(message);
}
function join(watch=false){
  post('Q_JOIN',{...identity(),token:sessionStorage['quiz-'+pin],watch});
}
function connect(){
  let url=import.meta.env.VITE_WS_URL||location.origin;
  url=url.replace(/^http/,'ws').replace(/\/$/,'');
  if(!url.startsWith('ws')) url='wss://'+url;
  socket=new WebSocket(url.endsWith('/ws')?url:url+'/ws');
  socket.onopen=()=>{
    notice.textContent='';
    if(pin) join(); else post('Q_HISTORY',{user:profile.userId});
  };
  socket.onclose=e=>{
    if(e.code===4001||e.code===4003){main.innerHTML='Session ended · '+homeLink;audio.setTrack(null);return}
    notice.textContent='Reconnecting…';setTimeout(connect,1500);
  };
  socket.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.type==='Q_ERROR'){
      notice.textContent=m.message;
      if(!state&&pin)home('join');
      return;
    }
    notice.textContent='';
    if(m.type==='Q_HISTORY'){
      historyData=m;
      if(tab==='create')updateLimit();
      if(!state&&['home','badges'].includes(tab)) home(params.has('badges')?'badges':tab);
    }
    if(m.type==='Q_JOINED'){
      pin=m.pin;sessionStorage['quiz-'+pin]=m.token;
      history.replaceState(null,'','?pin='+pin);
    }
    if(m.type==='Q_ACCEPTED'&&state?.index===m.index){
      state.accepted=true;$('#choices').innerHTML='<h3>Answer received ✓</h3>';
    }
    if(m.type!=='Q_STATE')return;
    if(m.phase!==state?.phase)window.scrollTo(0,0);
    if(m.phase==='CLOSED'){location.replace('/quiz.html');return}
    if(m.phase==='QUESTION_ACTIVE'&&state?.phase===m.phase&&state.index===m.index){
      $('#submitted').textContent=m.submitted+' answers';
      return;
    }
    if(state?.phase!==m.phase)audio.stopEffects();
    if(m.phase==='LOBBY'&&state&&m.players.length>state.players.length) audio.playBeep();
    if(m.phase==='ANSWER_REVEAL'&&m.playing) m.result?.correct?audio.playQuizCorrect():audio.playQuizWrong();
    if(m.phase==='PODIUM') audio.playSuccessJingle();
    end=performance.now()+m.deadline-m.now;lastSecond=null;
    state=m;selection=[];mix();render();
  };
}
function home(page='home'){
  main.dataset.page=tab=page;
  window.scrollTo(0,0);
  const {history=[],leaders=[],badges={}}=historyData||{};
  const content={
    home:'<div class="metrics"><span><b>'+history.length+'</b>Quizzes</span><span><b>'+history.filter(h=>h.win).length+'</b>Wins</span><span><b>'+Object.keys(badges).length+'</b>Badges</span></div><div class="actions">'+button('create','Create Quiz')+button('join','Join Quiz')+'</div><div class="links">'+button('history','My Quiz History')+button('leaders','Leaderboards')+button('badges','Achievements')+button('help','How to Play')+'</div>',
    join:'<form id="join"><label>Room PIN<input required name="code" inputmode="numeric" pattern="[0-9]{6}" placeholder="000000"></label><label><input type="checkbox" name="watch"> Spectate</label><button>Join quiz</button></form>',
    history:'<h2>My Quiz History</h2>'+([...history].reverse().map(h=>'<p>'+esc(h.title)+' · #'+h.rank+' · '+h.score+' pts · '+h.correct+'/'+h.total+'</p>').join('')||'No quizzes yet'),
    leaders:'<h2>Top scores</h2>'+(leaders.map((p,i)=>'<p>'+(i+1)+' · '+esc(p.name)+' · '+p.score+'</p>').join('')||'No scores yet'),
    badges:'<h2>Achievements</h2>'+['First Contact','Quick Thinker','Perfect Orbit','Streak Master','Podium Arrival','First Crown','King of All Quiz','Quiz Veteran','Ultimate Champion'].map(b=>'<p>'+ (badges[b]?'★ '+new Date(badges[b]).toLocaleDateString():'◇ Locked')+' · '+b+'</p>').join(''),
    help:'<h2>How to play</h2><p>Share a six-digit PIN or scan the lobby QR code. Choose an answer by tapping or pressing its number. Confirm multiple selections and ordered lists. Faster correct answers earn up to 1,000 points before bonuses. Accuracy mode ignores speed. The organizer controls progression in manual mode.</p>'
  };
  main.innerHTML=(page==='home'?'<div class="crown"><img src="/crown.svg" alt=""></div><h1>K.O.A.Q.</h1><small>KING OF ALL QUIZ</small>':'<small>✦ &nbsp; K.O.A.Q.</small>')+content[page]+(page==='home'?'':homeLink);
}
function updateLimit(reset=false){
  const form=$('#create')?.elements;
  if(!form)return;
  const own=form.pack.value==='Custom';
  form.difficulty.disabled=own;
  const limit=own?custom.length:historyData?.sizes?.[form.difficulty.value];
  if(limit==null)return;
  form.count.max=Math.max(1,limit);
  if(reset||+form.count.value>limit)form.count.value=own?Math.max(1,limit):Math.min(5,limit);
  for(const preset of main.querySelectorAll('[data-preset]')){
    preset.disabled=!limit||Number(preset.dataset.preset)>limit;
  }
  $('#available').textContent=limit+' available'+(own?' · '+CUSTOM_LIMIT+' max':'');
}
function creator(){
  main.dataset.page=tab='create';
  window.scrollTo(0,0);
  main.innerHTML='<h2>Host a quiz</h2><form id="create"><div class="grid">'+
  '<label>Title<input required name="title" maxlength="64" value="Orbital challenge"></label><label>Pack<select name="pack"><option>Space and missions</option><option>Custom</option></select></label>'+
  '<label>Difficulty<select name="difficulty"><option value="">All</option><option>Easy</option><option>Standard</option></select></label>'+
  '<label>Scoring<select name="scoring"><option>standard</option><option>double</option><option>accuracy</option><option>unscored</option></select></label>'+
  '<label>Questions<input type="number" min="1" required name="count" value="5"><span id="available"></span></label><label>Seconds per question<input type="number" min="5" max="180" placeholder="Use pack duration" name="seconds"></label>'+
  '<label>Player seats<input type="number" name="capacity" min="1" max="55" required value="55"></label></div>'+
  '<div id="presets">Quick length '+[5,10,25,'All'].map(n=>'<button type="button" data-preset="'+n+'">'+n+'</button>').join('')+'</div><div class="grid">'+
  ['play:Play as host','random:Shuffle questions','shuffle:Shuffle choices','manual:Manual progression','late:Allow late entry','spectators:Allow spectators','hide:Host-only prompts','music:Music','explain:Explanations'].map(x=>{const [name,label]=x.split(':');return '<label><input type="checkbox" name="'+name+'" '+(['music','shuffle','explain'].includes(name)?'checked':'')+'>'+label+'</label>'}).join('')+
  '</div><details><summary>Custom question editor</summary><div id="editor"></div>'+button('add','Add question')+button('export','Export JSON')+'<label>Import JSON<input type="file" accept=".json" id="import"></label></details><button>Create room</button></form>'+homeLink;
  $('#presets').onclick=e=>{
    const value=e.target.dataset.preset;
    if(!value)return;
    const count=$('#create').elements.count;
    count.value=value==='All'?count.max:value;
    count.focus();
  };
  $('#create').elements.difficulty.onchange=()=>updateLimit();
  $('#create').elements.pack.onchange=e=>{
    updateLimit(true);
    if(e.target.value==='Custom'){
      $('#create').elements.count.value=Math.max(1,custom.length);
      $('#create details').open=true;
    }
  };
  $('#import').onchange=async e=>{
    try{
      const data=JSON.parse(await e.target.files[0].text());
      if(!Array.isArray(data)||data.length>CUSTOM_LIMIT||data.some(q=>!Array.isArray(q?.options)||!Array.isArray(q.answer)))throw Error();
      custom=data;$('#create').elements.pack.value='Custom';editor();
    }catch{notice.textContent='Use a JSON array of up to '+CUSTOM_LIMIT+' questions'}
  };
  editor();
}
function editor(){
  updateLimit($('#create').elements.pack.value==='Custom');
  localStorage.axisQuestions=JSON.stringify(custom);
  $('#editor').innerHTML=custom.map((q,i)=>'<fieldset><legend>Question '+(i+1)+'</legend><select data-key="type">'+
    ['single','multiple','boolean','image','video','audio','order','typed','number','poll'].map(t=>'<option '+(q.type===t?'selected':'')+'>'+t+'</option>').join('')+'</select>'+
    Object.entries({text:'Prompt',options:'Options separated by |',answer:'Answers separated by |',explanation:'Explanation',media:'HTTPS media URL',seconds:'Seconds',tolerance:'Numerical tolerance'}).map(([key,label])=>'<label>'+label+'<input data-key="'+key+'" value="'+esc(Array.isArray(q[key])?q[key].join('|'):q[key])+'"></label>').join('')+
    button('copy'+i,'Duplicate')+button('up'+i,'Move up')+button('delete'+i,'Remove')+'</fieldset>').join('');
}
main.oninput=e=>{
  const key=e.target.dataset.key;
  if(!key)return;
  const i=[...main.querySelectorAll('fieldset')].indexOf(e.target.closest('fieldset'));
  const v=e.target.value;
  custom[i][key]=['options','answer'].includes(key)?v.split('|').map(x=>x.trim()).filter(Boolean):['seconds','tolerance'].includes(key)?Number(v):v;
  localStorage.axisQuestions=JSON.stringify(custom);
};
main.onsubmit=e=>{
  e.preventDefault();
  const f=Object.fromEntries(new FormData(e.target));
  if(e.target.id==='join'){pin=f.code;join(!!f.watch)}
  if(e.target.id==='create'){
    if(f.pack==='Custom'&&!custom.length){notice.textContent='Add a question first';return}
    post('Q_CREATE',{...identity(),...f,capacity:+f.capacity,count:+f.count,seconds:+f.seconds,music:!!f.music,explain:!!f.explain,custom:f.pack==='Custom'?custom:[]});
  }
  if(e.target.id==='free')submit([f.answer]);
};
function submit(values){post('Q_ANSWER',{index:state.index,values})}
const icons=['▲','◆','●','■','★','⬟','✦','⬢'];
function choices(){
  const q=state.question;
  if(!state.playing||state.accepted)return state.accepted?'<h3>Answer received ✓</h3>':q.options.map((x,i)=>'<p>'+icons[i]+' '+esc(x)+'</p>').join('');
  if(['typed','number'].includes(q.type))return '<form id="free"><input name="answer" aria-label="Answer" required maxlength="300"><button>Submit</button></form>';
  const multi=['multiple','order'].includes(q.type);
  return '<div class="answers">'+q.options.map((x,i)=>'<button data-action="pick'+i+'" aria-pressed="'+selection.includes(x)+'" style="--i:'+i+'">'+icons[i]+' '+(i+1)+' · '+esc(x)+(selection.includes(x)?' ✓ '+(selection.indexOf(x)+1):'')+'</button>').join('')+'</div>'+(multi?button('confirm',q.type==='order'?'Confirm order':'Confirm selection'):'');
}
function render(){
  const s=state,q=s.question;
  main.dataset.page=s.phase;
  const invite=invitationOrigin+'/quiz.html?pin='+s.pin;
  const roster=s.players.map((p,i)=>'<div class="pilot">'+image(p.avatar)+esc(p.name)+(s.players.some(x=>x!==p&&x.name===p.name)?' · '+p.id.slice(0,4):'')+' '+(p.online?'':' · Offline')+
    (s.phase==='LOBBY'?(s.host&&p.id!==s.id?button('kick'+p.id,'Remove'):''):' · #'+p.rank+' · '+p.score+' pts')+'</div>').join('');
  const self=s.players.find(p=>p.id===s.id);
  let html='<small>♛ K.O.A.Q. · '+esc(s.title)+'</small>';
  if(s.phase==='LOBBY'){
    html+='<section class="ticket"><div><small>ROOM PIN</small><h2>'+s.pin+'</h2><p>'+s.players.length+' / '+s.capacity+' pilots · '+s.count+(s.count===1?' question · ':' questions · ')+(s.locked?'Locked':'Open')+'</p></div>'+(s.host?'<canvas aria-label="Scan to join"></canvas>':'')+'</section>';
    if(s.host){
      html+='<div class="actions">'+button('start',s.players.length?'Start quiz':'Play solo')+button('invite','Copy invite')+button('lock',s.locked?'Unlock':'Lock room')+'</div><a id="invitation" href="'+esc(invite)+'">'+esc(invite)+'</a>';
      if(!s.players.length)html+='<p>Share the PIN for a group game, or play solo as the host.</p>';
    }
    else html+='<p>Welcome, '+esc(identity().name)+'. Waiting for the organizer.</p>';
    html+='<div class="grid">'+roster+'</div>';
  }else if(s.phase==='COUNTDOWN')html+='<h2>Get ready</h2><output></output>';
  else if(['QUESTION_INTRO','QUESTION_ACTIVE','QUESTION_LOCKED'].includes(s.phase)){
    html+='<progress aria-label="Quiz progress" max="'+s.count+'" value="'+(s.index+1)+'"></progress><p>Question '+(s.index+1)+' / '+s.count+'</p><h2>'+esc(q.text)+'</h2>';
    if(['image','video','audio'].includes(q.type)){
      const tag=q.type==='image'?'img':q.type;
      html+='<'+tag+' controls class="media" src="'+esc(q.media)+'"></'+tag+'>';
    }
    if(s.phase==='QUESTION_ACTIVE') html+='<output></output><p id="submitted">'+s.submitted+' answers</p><section id="choices">'+choices()+'</section>';
    if(s.phase==='QUESTION_LOCKED')html+='<p>Answers locked</p>';
  }else if(s.phase==='ANSWER_REVEAL'){
    html+='<h2>'+esc(q.type==='poll'?'Poll results':s.answer.join(' → '))+'</h2><p>'+esc(s.explanation)+'</p>'+
      (s.playing?'<p>'+(!s.result?'Time expired':q.type==='poll'?'Vote recorded':s.result.correct?'Correct · +'+s.result.points:'Incorrect')+'</p>':'')+
      q.options.map((x,i)=>'<p>'+esc(x)+' <meter max="'+Math.max(1,s.submitted)+'" value="'+s.distribution[i]+'"></meter> '+s.distribution[i]+' ('+Math.round(100*s.distribution[i]/Math.max(1,s.submitted))+'%)</p>').join('')+'<p>'+s.unanswered+' unanswered · '+s.correctCount+' correct · '+(s.submitted-s.correctCount)+' other responses</p>';
  }else{
    const podium=s.phase==='PODIUM';
    html+='<h2>'+(podium?'♛ King of All Quiz':s.phase==='LEADERBOARD'?'Standings':'Final results')+'</h2>';
    if(s.host&&s.phase==='LEADERBOARD'&&s.manual)html+=button('next','Continue');
    if(s.host&&s.phase==='COMPLETED')html+=button('rematch','Rematch');
    html+=podium?s.players.slice(0,3).reverse().map((p,i)=>'<h3 style="animation-delay:'+i*1.4+'s">#'+p.rank+' '+esc(p.name)+' · '+p.score+'</h3>').join(''):'<div class="grid">'+roster+'</div>';
  }
  if(self&&['ANSWER_REVEAL','LEADERBOARD','FINAL_RESULTS','PODIUM','COMPLETED'].includes(s.phase)){
    const ahead=s.players.filter(p=>p.score>self.score).at(-1);
    html+='<p>Your rank #'+self.rank+' · '+self.score+' pts · '+self.streak+' streak'+(ahead?' · '+(ahead.score-self.score)+' pts to next rank':'')+'</p>';
  }
  main.innerHTML=html+'<p>'+button('leave',s.host?'Close room':'Leave room')+'</p>';
  if(main.querySelector('canvas'))QRCode.toCanvas(main.querySelector('canvas'),invite,{width:168});
}
main.onclick=e=>{
  const a=e.target.closest('button')?.dataset.action;
  if(!a)return;
  audio.playClick();
  if(['join','leaders','help','badges','history'].includes(a))return home(a);
  if(a==='create')return creator();
  if(a==='leave'){post(state.host?'Q_CLOSE':'Q_LEAVE');location.assign('/quiz.html');return}
  if(a==='invite'){
    const url=$('#invitation').href;
    Promise.resolve().then(()=>navigator.clipboard.writeText(url)).then(()=>{e.target.textContent='Copied ✓'}).catch(()=>window.prompt('Copy invitation',url));
    return;
  }
  if(a==='start')return post('Q_START',{solo:!state.players.length});
  if(['lock','next','rematch'].includes(a))return post('Q_'+a.toUpperCase(),{index:state.index});
  if(a.startsWith('kick'))return post('Q_KICK',{id:a.slice(4)});
  if(a==='confirm')return submit(selection);
  if(a.startsWith('pick')){
    const q=state.question,x=q.options[+a.slice(4)];
    if(!['multiple','order'].includes(q.type))return submit([x]);
    selection=selection.includes(x)?selection.filter(y=>y!==x):[...selection,x];
    $('#choices').innerHTML=choices();return;
  }
  if(a==='export'){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(custom)],{type:'application/json'}));
    link.download='axis-quiz.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);return;
  }
  const i=Number(a.match(/\d+$/)?.[0]);
  if(a==='add'||a.startsWith('copy')){
    if(custom.length>=CUSTOM_LIMIT){notice.textContent='Maximum '+CUSTOM_LIMIT+' questions';return}
    $('#create').elements.pack.value='Custom';
  }
  if(a==='add')custom.push({type:'single',text:'',options:[],answer:[],seconds:20,explanation:'',tolerance:0});
  if(a.startsWith('copy'))custom.splice(i,0,structuredClone(custom[i]));
  if(a.startsWith('delete'))custom.splice(i,1);
  if(a.startsWith('up')&&i>0)[custom[i-1],custom[i]]=[custom[i],custom[i-1]];
  editor();
};
document.onkeydown=e=>{
  if(!e.repeat&&/^[1-8]$/.test(e.key)&&e.target.tagName!=='INPUT')main.querySelectorAll('.answers button')[+e.key-1]?.click();
};
setInterval(()=>{
  const output=$('output');
  if(!output)return;
  const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
  if(seconds===lastSecond)return;
  lastSecond=seconds;output.value=seconds;
  output.style.setProperty('--angle',360*seconds/(state.question?.seconds||3)+'deg');
  if(seconds>0&&seconds<=5)audio.playTickSound();
  if(!seconds)main.querySelectorAll('#choices button').forEach(b=>b.disabled=true);
},100);
async function init(){
  await profile.init();
  const p=identity();
  $('#profile').innerHTML=image(p.avatarUrl||p.avatar)+esc(p.name);
  home(pin?'join':'home');connect();mix();
}
init();
