// Optional operator access. Never send the operator token in client configuration.
import {timingSafeEqual} from 'node:crypto';
export function operations(app,rooms,quiz,users) {
  const secret=process.env.AXIS_ADMIN_TOKEN;
  if(!secret)return;
  const expected=Buffer.from('Bearer '+secret);
  app.use('/api/operations',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    const supplied=Buffer.from(req.get('Authorization')||'');
    if(supplied.length!==expected.length||!timingSafeEqual(expected,supplied))return res.sendStatus(403);
    next();
  });
  app.get('/api/operations',(req,res)=>{
    const live=Object.values(rooms).filter(r=>r.bigScreenWs && (r.players.length||r.localDriver)).map(r=>({
      code:r.roomId,mode:r.pair?'2v2':'Individual',phase:r.currentMission,capacity:r.activePlayerCount,
      participants:r.players.filter(p=>p.connected&&p.state.role==='active').length+Number(!!r.localDriver),locked:!!r.locked
    }));
    const matches=new Map();
    const badges={};
    for(const u of users()){
      for(const key of [...Object.keys(u.quizBadges||{}),...Object.keys(u.roverBadges||{})])badges[key]=(badges[key]||0)+1;
      for(const m of [...(u.quizHistory||[]),...(u.roverHistory||[])]){
        if(!matches.has(m.match))matches.set(m.match,{date:m.date,title:m.title||(m.team?'2v2':'Individual'),count:0});
        matches.get(m.match).count++;
      }
    }
    res.json({rooms:[...live,...quiz.summary()],history:[...matches.values()].sort((a,b)=>b.date-a.date).slice(0,50),
      badges,uptime:Math.round(process.uptime()),memory:Math.round(process.memoryUsage().rss/1048576)});
  });
  app.post('/api/operations/lock',(req,res)=>{
    const {code,locked}=req.body;
    if(typeof locked!=='boolean'||typeof code!=='string')return res.sendStatus(400);
    if(rooms[code]){
      const r=rooms[code];r.locked=locked;
      r.bigScreenWs?.send(JSON.stringify({type:'LOCK_CHANGED',locked}));
    }else if(!quiz.lock(code,locked))return res.sendStatus(404);
    res.sendStatus(204);
  });
}
