import * as THREE from 'three';
import {EngineInstance as engine} from '../core/Engine.js';
import {MarsRoverMissionInstance as mission} from '../missions/MarsRoverMission.js';
import {MarsRoverSceneInstance as mars} from '../scene/MarsRoverScene.js';
import {drawSurveyMap} from '../ui/SurveyMap.js';

// This module is loaded only by an active driver in a This Device room.
// The host alone runs physics, validates checkpoints and commits the finish.
export function mountDriverView(session) {
  const root=document.getElementById('pilot-camera');
  const map=document.getElementById('pilot-map');
  const roster=session.latest.map(d=>({playerNumber:d.num,name:d.name}));
  const alpha=session.latest.filter(d=>d.team==='Alpha').map(d=>d.num).join('');
  mission.setMultiplayerPlayers(roster,alpha);
  mission.viewSeat=session.seat;
  mission.variant=!!session.latest[0]?.telemetry;
  if(mission.visibleDrivers.length!==1)throw Error('Missing assigned seat');

  const renderer=new THREE.WebGLRenderer({powerPreference:'high-performance'});
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));
  engine.renderer=renderer;
  engine.scene=new THREE.Scene();
  engine.quality=1;
  root.replaceChildren(renderer.domElement);
  renderer.domElement.dataset.seat=String(session.seat);
  mars.init(engine.scene);

  const resize=()=>renderer.setSize(Math.max(1,root.clientWidth),Math.max(1,root.clientHeight),false);
  const observer=new ResizeObserver(resize);
  observer.observe(root);
  resize();
  let previous=0,frame,first=true;
  function render(now) {
    frame=requestAnimationFrame(render);
    if(document.hidden||!root.offsetWidth||now-previous<30)return;
    const dt=Math.min(.12,(now-previous)/1000);
    previous=now;
    const blend=first?1:1-Math.exp(-18*dt);
    for(const rosterEntry of session.latest) {
      const snapshot=session.snapshot;
      const pilot=snapshot?.pilots.find(p=>p.n===rosterEntry.num);
      const d=pilot?{...rosterEntry,...pilot,telemetry:pilot,event:snapshot.event,caches:snapshot.caches}:rosterEntry;
      if(d.caches)mission.round={caches:d.caches,event:d.event,hazard:snapshot?.hazard||d.hazard};
      const p=mission.players[d.num];
      if(!p)continue;
      const local=pilot&&d.num===session.seat&&!pilot.done;
      const controls=local?session.controls():null;
      const steer=local?Number(controls.has('left'))-Number(controls.has('right')):0;
      const lead=local&&controls.size ? .08 : 0;
      const yaw=d.yaw+steer*lead*1.8;
      const travel=d.speed*lead;
      p.roverX+=(d.x+Math.sin(yaw)*travel-p.roverX)*blend;
      p.roverZ+=(d.z+Math.cos(yaw)*travel-p.roverZ)*blend;
      const turn=yaw-p.roverRotation;
      p.roverRotation+=Math.atan2(Math.sin(turn),Math.cos(turn))*blend;
      p.speed=d.speed;
      if(p.telemetry&&d.telemetry?.cargo>p.telemetry.cargo)mars.animateTestTubeScoop(p.num,0xd99b5a);
      p.telemetry=d.telemetry;
      p.keys.left=d.steering>0;
      p.keys.right=d.steering<0;
      p.inViewfinder=!!d.photo;
      p.viewfinderMode=d.photo;
      p.inSamplingMode=d.sampling;
      p.visited=new Set(d.visited);
    }
    first=false;
    mars.update(dt,now/1000);
    mars.renderSplitScreen(renderer,engine.scene);
    drawSurveyMap(map,mission,session.seat,mars);
  }
  frame=requestAnimationFrame(render);
  return ()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    mars.cleanup();
    renderer.dispose();
    renderer.forceContextLoss();
    root.replaceChildren();
    engine.renderer=engine.scene=null;
  };
}
