import {preferences} from '../ui/DriverPreferences.js';
import {crewControls} from '../ui/CrewControls.js';
import {Prediction} from './Prediction.js';
import { voiceControl } from '../network/TeamVoice.js';
import { flags, symbols, teamOf, standings } from './RoverRace.js';
import { HUT, completeSample, canFinish, distanceTo } from './RoverRace.js';
import { AudioInstance } from '../managers/AudioManager.js';
import { MarsRoverSceneInstance } from '../scene/MarsRoverScene.js';
import { InputManagerInstance } from '../core/InputManager.js';

class MarsRoverMission {
  constructor() {
    this.stage = 'INTRO'; // INTRO, EXPLORING, PAUSED, COMPLETE, FAILED
    this.playerCount = 1;
    this.viewSeat = 1;
    this.isPaused = false;

    // Independent player states
    this.players = {
      1: this.createPlayerState(1, 0, 0),
      2: this.createPlayerState(2, 8, -6)
    };

    this.completionTriggered = false;
    this.winnerPlayerNumber = null;

    // Climate sensor shared environment
    this.temperature = -63; // °C
    this.windSpeed = 18; // km/h
    this.dustLevel = 'MODERATE';
    this.radiation = 0.42; // mSv/h
    this.elapsedTime = 0;

    // Audio Timers
    this.windAudioTimer = 0;
    this.driveAudioTimer = 0;

    // Callbacks
    this.onUIUpdate = null;
    this.onNotification = null;
    this.onPhotoCaptured = null;
    this.onSampleCollected = null;
    this.onDiscovery = null;
    this.onMissionComplete = null;
    this.onToggleDataModal = null;

    // Sample Zones Configuration
    this.hut = HUT;
    this.sampleZones = [
      {
        id: 'SAMPLE_SOIL_01',
        type: 'Martian Regolith Soil',
        region: 'Rocky Plain',
        x: 25, z: 25, radius: 8,
        collectedBy: new Set(),
        temp: '-61°C',
        terrain: 'Rocky Soil Bed'
      },
      {
        id: 'SAMPLE_SAND_02',
        type: 'Atmospheric Sky Climate Survey',
        region: 'Sand Dunes',
        x: -55, z: 45, radius: 8,
        collectedBy: new Set(),
        temp: '-66°C',
        terrain: 'Eolian Sand Ridge'
      },
      {
        id: 'SAMPLE_ROCK_03',
        type: 'Hydrated Clay & Water Evidence',
        region: 'Crater Zone',
        x: 55, z: -50, radius: 8,
        collectedBy: new Set(),
        temp: '-59°C',
        terrain: 'Impact Ejecta Rim'
      }
    ];

    // Discovery Locations
    this.discoveryZones = [
      {
        id: 'DISC_DUST_STORM',
        title: 'Dust Storm Trace Detected',
        desc: 'Microscopic atmospheric swirl leaves iron-oxide patterns on sand ridges.',
        x: -40, z: 30, radius: 14,
        foundBy: new Set()
      },
      {
        id: 'DISC_GEOLOGICAL',
        title: 'Unusual Geological Formation',
        desc: 'Stratified sedimentary layers indicate ancient liquid water flow.',
        x: 40, z: -35, radius: 14,
        foundBy: new Set()
      },
      {
        id: 'DISC_RESEARCH_ANOMALY',
        title: 'High-Value Geothermal Subsurface Anomaly',
        desc: 'Thermal core readings indicate localized subsurface heat plume.',
        x: -75, z: -70, radius: 16,
        foundBy: new Set()
      }
    ];
  }

  createPlayerState(num, initX, initZ) {
    return {
      num,
      name: `PLAYER ${num}`,
      roverX: initX,
      roverZ: initZ,
      roverRotation: 0,
      speed: 0,
      targetSpeed: 0,
      steering: 0,
      isBoosting: false,
      isBraking: false,
      battery: 100,
      score: 0,
      visited: new Set(),
      rank: num,
      currentRegion: 'Rocky Plain',

      // Mode states
      inViewfinder: false,
      viewfinderMode: 'sky',
      inSamplingMode: false,
      isCapturing: false,

      // Objectives progress
      skyPhotoCaptured: false,
      groundPhotosCount: 0,
      regolithSoilCollected: false,
      hydratedSoilCollected: false,
      completed: false,
      won: false,

      exploredRegions: new Set(['Rocky Plain']),
      photosCaptured: [],
      samplesCollected: [],
      climateScans: new Set(['Rocky Plain']),

      keys: {
        forward: false,
        backward: false,
        left: false,
        right: false,
        boost: false,
        brake: false
      }
    };
  }

  setMultiplayerPlayers(list=[],alpha='') {
    this.playerCount = Math.max(1,Math.min(4,list.length));
    this.pair = this.playerCount===4 && alpha ? [...alpha].map(Number) : null;
    this.roster = list;
    this.resetDrivers();
  }

  // Only the shared display uses seat zero. Never fall back to an opponent.
  get visibleDrivers() {
    return this.viewSeat===0 ? this.active : this.active.filter(p=>p.num===this.viewSeat);
  }

  get active() { return Object.values(this.players).slice(0,this.playerCount); }

  resetDrivers() {
    this.players={};
    for(let n=1;n<=this.playerCount;n++) {
      const angle=(n-1)*2*Math.PI/this.playerCount;
      const radius=this.isSplitScreen ? 5 : 0;
      const p=this.createPlayerState(n,radius*Math.cos(angle),radius*Math.sin(angle));
      const pilot=this.roster?.find(x=>x.playerNumber===n);
      p.name=pilot?.name || p.name;
      p.avatarUrl=pilot?.avatarUrl;
      p.team=teamOf(n,this.pair);
      const colors=preferences.accessible?['#ef9b17','#56b4e9','#e4d45b','#cc79a7']:flags;
      p.color=colors[p.team ? Number(p.team==='Bravo') : n-1];
      p.symbol=symbols[n-1];
      this.players[n]=p;
    }
  }

  get isSplitScreen() {
    return this.playerCount >= 2;
  }

  startMission() {
    this.stage = 'EXPLORING';
    this.elapsedTime = 0;
    this.isPaused = false;
    this.completionTriggered = false;
    this.winnerPlayerNumber = null;

    this.resetDrivers();
    // Reset sample zones
    this.sampleZones.forEach(z => z.collectedBy = new Set());
    this.discoveryZones.forEach(d => d.foundBy = new Set());

    this.setupKeyListeners();
  }

  setupKeyListeners() {
    if (this._keyHandlerBound) return;
    this._keyHandlerBound = true;
    window.addEventListener('keydown',e=>{
      if(!this.variant||!this.viewSeat||this.isPaused||e.repeat||this.round?.results)return;
      const action={KeyQ:'use',KeyG:'ping',KeyH:'assist'}[e.code];
      if(action)this.submit({action});
    });

    // Connect shared InputManager (handles keyboard + on-screen virtual joystick / touch actions)
    InputManagerInstance.init();

    InputManagerInstance.onMove((state) => {
      if (this.stage !== 'EXPLORING' || (this.isSplitScreen && window.__screenSelectionMode==='pc_screen')) return;
      this.handleRemoteMoveState(1, state);
      // A stationary finger does not produce a stream of pointermove events.
      // Only network controllers need the missed-packet timeout.
      this.players[1].lastMoveTimestamp = 0;
    });

    InputManagerInstance.onAction((action) => {
      if (this.stage !== 'EXPLORING' || (this.isSplitScreen && window.__screenSelectionMode==='pc_screen')) return;
      const p1 = this.players[1];
      if (!p1) return;

      if(this.variant&&action!=='toggle_pause'){
        if(action==='photo_mode')this.intent='photo';
        if(action==='sample_mode')this.intent='sample';
        if(action==='capture_or_collect'&&this.intent){
          this.submit({action:this.intent});
          this.intent=null;
        }
        return;
      }
      if (action === 'photo_mode') this.handleRemotePhotoMode(1);
      if (action === 'sample_mode') this.handleRemoteSampleMode(1);
      if (action === 'capture_or_collect') {
        if (p1.inViewfinder) {
          this.handleRemoteCapturePhoto(1);
        } else if (p1.inSamplingMode) {
          this.handleRemoteCollectSample(1);
        }
      }
      if (action === 'toggle_pause') {
        if (p1.inViewfinder || p1.inSamplingMode) {
          this.handleRemoteExitModes(1);
        } else if (this.onTogglePause) {
          this.onTogglePause();
        }
      }
      if (action === 'toggle_data_modal') {
        if (this.onToggleDataModal) this.onToggleDataModal();
      }
    });

  }

  // =========================================================
  // REMOTE PHONE CONTROLLER DISPATCHERS
  // =========================================================
  handleRemoteMove(playerNum, direction, active) {
    const p = this.players[playerNum];
    if (!p || this.stage !== 'EXPLORING') return;

    // If actively moving and currently in viewfinder/sampling mode, automatically exit back to drive
    if (active && (p.inViewfinder || p.inSamplingMode)) {
      this.handleRemoteExitModes(playerNum);
    }

    if (direction === 'up') p.keys.forward = !!active;
    if (direction === 'down') p.keys.backward = !!active;
    if (direction === 'left') p.keys.left = !!active;
    if (direction === 'right') p.keys.right = !!active;
    if (direction === 'boost') p.keys.boost = !!active;
    if (direction === 'brake') p.keys.brake = !!active;

    p.lastMoveTimestamp = performance.now();
  }

  handleRemoteMoveState(playerNum, keys = {}) {
    const p = this.players[playerNum];
    if (!p || this.stage !== 'EXPLORING') return;

    const isMoving = keys.forward || keys.backward || keys.left || keys.right;
    if (isMoving && (p.inViewfinder || p.inSamplingMode)) {
      this.handleRemoteExitModes(playerNum);
    }

    p.keys.forward = !!keys.forward;
    p.keys.backward = !!keys.backward;
    p.keys.left = !!keys.left;
    p.keys.right = !!keys.right;
    if (keys.boost !== undefined) p.keys.boost = !!keys.boost;
    if (keys.brake !== undefined) p.keys.brake = !!keys.brake;

    p.lastMoveTimestamp = performance.now();
  }

  handleRemoteStop(playerNum) {
    const p = this.players[playerNum];
    if (!p) return;
    p.keys.forward = false;
    p.keys.backward = false;
    p.keys.left = false;
    p.keys.right = false;
    p.keys.boost = false;
    p.keys.brake = false;
    p.lastMoveTimestamp = 0;
  }

  handleRemotePhotoMode(playerNum) {
    const p = this.players[playerNum];
    if (!p || this.stage !== 'EXPLORING') return;

    if (p.inViewfinder) {
      this.handleRemoteExitModes(playerNum);
      return;
    }

    p.inSamplingMode = false;
    p.inViewfinder = true;

    // Determine mode by region
    if (p.currentRegion === 'Sand Dunes') {
      p.viewfinderMode = 'sky';
    } else if (p.currentRegion === 'Research Zone' || p.currentRegion === 'Crater Zone') {
      p.viewfinderMode = 'ground';
    } else {
      p.viewfinderMode = 'sky';
    }

    AudioInstance.playViewfinderOpen();
    AudioInstance.playBeep();

    if (this.onUIUpdate) this.onUIUpdate();
  }

  handleRemoteSampleMode(playerNum) {
    const p = this.players[playerNum];
    if (!p || this.stage !== 'EXPLORING') return;

    if (p.inSamplingMode) {
      this.handleRemoteExitModes(playerNum);
      return;
    }

    // Proximity check
    const nearbyZone = this.sampleZones.find(z => {
      if (z.collectedBy.has(playerNum)) return false;
      const dx = p.roverX - z.x;
      const dz = p.roverZ - z.z;
      return Math.sqrt(dx * dx + dz * dz) <= z.radius;
    });

    if (!nearbyZone) {
      if (this.onNotification) {
        this.onNotification(`P${playerNum}: NO SAMPLE IN RANGE. DRIVE CLOSER TO BEACON.`, 'info');
      }
      return;
    }

    p.inViewfinder = false;
    p.inSamplingMode = true;
    AudioInstance.playArmMotor();

    if (this.onUIUpdate) this.onUIUpdate();
  }

  handleRemoteCapturePhoto(playerNum) {
    const p = this.players[playerNum];
    if (this.stage !== 'EXPLORING' || this.isPaused || !p || !p.inViewfinder || p.isCapturing) return;

    p.isCapturing = true;
    AudioInstance.playCameraShutter();

    let photoName = "";
    if (p.viewfinderMode === 'sky') {
      p.skyPhotoCaptured = true;
      photoName = "Atmospheric Sky Climate Photo";
      if (this.onNotification) this.onNotification(`P${playerNum}: ATMOSPHERIC SKY PHOTO LOGGED!`, "success");
    } else {
      p.groundPhotosCount += 1;
      photoName = `Water Evidence Ground Strata Photo #${p.groundPhotosCount}`;
      if (this.onNotification) this.onNotification(`P${playerNum}: WATER STRATA PHOTO #${p.groundPhotosCount} LOGGED!`, "success");
    }

    const photoData = {
      id: `MARS_IMG_P${playerNum}_0${p.photosCaptured.length + 1}.PNG`,
      title: photoName,
      region: p.currentRegion,
      temp: `${this.temperature}°C`,
      coords: `${p.roverX.toFixed(1)} E, ${p.roverZ.toFixed(1)} N`,
      timestamp: new Date().toLocaleTimeString(),
      playerNumber: playerNum
    };

    p.photosCaptured.push(photoData);

    if (this.onPhotoCaptured) this.onPhotoCaptured(photoData, playerNum);

    setTimeout(() => {
      if(p!==this.players[playerNum]||this.stage!=='EXPLORING')return;
      AudioInstance[p.viewfinderMode === 'sky' ? 'playScienceBeep' : 'playWaterPing']();
    }, 180);

    setTimeout(() => {
      if(p!==this.players[playerNum]||this.stage!=='EXPLORING')return;
      p.isCapturing = false;
      p.inViewfinder = false;
      this.checkPlayerObjectiveProgress(playerNum);
      if (this.onUIUpdate) this.onUIUpdate();
    }, 700);
  }

  handleRemoteCollectSample(playerNum) {
    const p = this.players[playerNum];
    if (this.stage !== 'EXPLORING' || this.isPaused || !p || !p.inSamplingMode || p.isCapturing) return;

    // Find nearby sample zone
    const nearbyZone = this.sampleZones.find(z => {
      if (z.collectedBy.has(playerNum)) return false;
      const dx = p.roverX - z.x;
      const dz = p.roverZ - z.z;
      return Math.sqrt(dx * dx + dz * dz) <= z.radius;
    });

    if (!nearbyZone) {
      if (this.onNotification) this.onNotification(`P${playerNum}: NO SAMPLE IN RANGE`, "info");
      return;
    }

    p.isCapturing = true;

    let sampleType = "Martian Regolith Soil";
    let soilColor = 0xd97441;

    if (p.currentRegion === 'Research Zone' || p.currentRegion === 'Crater Zone') {
      sampleType = "Hydrated Subsurface Clay (Water Evidence)";
      soilColor = 0x38bdf8;
    } else {
      sampleType = "Basaltic Regolith Soil";
      soilColor = 0xd97441;
    }

    MarsRoverSceneInstance.animateTestTubeScoop(playerNum, soilColor, () => {
      if (p !== this.players[playerNum] || this.stage !== 'EXPLORING') return;
      p.isCapturing = false;
      if (this.isPaused || !p.inSamplingMode || !completeSample(p, nearbyZone)) return;
      if (soilColor === 0x38bdf8) p.hydratedSoilCollected = true;
      else p.regolithSoilCollected = true;
      for(const member of this.active) {
        if(member===p || (p.team && p.team===member.team)) {
          member.visited.add(nearbyZone.id);
          member.score=p.score;
          nearbyZone.collectedBy.add(member.num);
        }
      }
      this.updateRankings();
      this.onCheckpoint?.(playerNum, nearbyZone.id, p.score);
      const sampleData = {
        id: `SAMPLE_P${playerNum}_0${p.samplesCollected.length + 1}`,
        type: sampleType,
        region: p.currentRegion,
        temp: `${this.temperature}°C`,
        coords: `${p.roverX.toFixed(1)} E, ${p.roverZ.toFixed(1)} N`,
        playerNumber: playerNum
      };

      p.samplesCollected.push(sampleData);

      AudioInstance.playScienceBeep();
      if (this.onSampleCollected) this.onSampleCollected(sampleData, playerNum);
      if (this.onNotification) this.onNotification(`P${playerNum}: +5,000 · SAMPLE COLLECTED: ${sampleType}`, "success");

      p.inSamplingMode = false;
      this.checkPlayerObjectiveProgress(playerNum);
      if (this.onUIUpdate) this.onUIUpdate();
    });
  }

  handleRemoteExitModes(playerNum) {
    const p = this.players[playerNum];
    if (!p) return;
    p.inViewfinder = false;
    p.inSamplingMode = false;
    if (this.onUIUpdate) this.onUIUpdate();
  }

  updateRankings() {
    const order=standings(this.active.map(p=>p.score),this.winnerPlayerNumber);
    for(const p of this.active) p.rank=order.indexOf(p.num)+1;
  }

  setPaused(val) {
    this.isPaused = !!val;
    if (this.isPaused) {
      this.active.forEach(p=>this.handleRemoteStop(p.num));
    }
    console.log(`[MarsRoverMission] Simulation paused: ${this.isPaused}`);
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      this.active.forEach(p=>this.handleRemoteStop(p.num));
    }
    console.log(`[MarsRoverMission] Simulation paused: ${this.isPaused}`);
    return this.isPaused;
  }

  // =========================================================
  // SIMULATION TICK (UPDATES BOTH ROVERS & CAMERAS)
  // =========================================================
  clearRound(){
    this.voice?.dispose();
    this.voice=null;
    this.replay=[];
    this.prediction=null;
    this.sweep=null;
    clearTimeout(this.sweepTimer);
    document.querySelector('#skip-sweep')?.remove();
    document.querySelector('#skip-replay')?.remove();
    cancelAnimationFrame(this.replayFrame);
    this.variant=false;
    this.round=null;
    this.intent=null;
    this.sendIn=0;
    document.querySelector('#round-time')?.remove();
    this.clockSize?.disconnect();
    document.body.style.removeProperty('--race-clock-height');
    document.querySelector('#local-tools')?.remove();
    document.querySelector('.frontier-dialog')?.remove();
  }

  receiveRound(msg){
    if(!this.variant)return;
    const warning=msg.event?.replace(/\d+s/g,'');
    if(warning&&warning!==this.round?.event?.replace(/\d+s/g,'')){
      if(/incoming|closing|Meteor| in $/.test(warning))AudioInstance.playAlarm();
      else if(warning.startsWith('Dust storm'))AudioInstance.playWindGust();
      else AudioInstance.playScienceBeep();
    }
    this.round=msg;
    this.replay??=[];
    if(!this.replay.length||performance.now()-this.replay.at(-1).time>=100){
      this.replay.push({time:performance.now(),poses:msg.pilots.map(({n,x,z,yaw,speed})=>({n,x,z,yaw,speed}))});
      if(this.replay.length>120)this.replay.shift();
    }
    let timer=document.querySelector('#round-time');
    if(!timer){
      timer=document.createElement('output');
      timer.id='round-time';
      document.body.append(timer);
      this.clockSize=new ResizeObserver(()=>{
        document.body.style.setProperty('--race-clock-height',timer.offsetHeight+'px');
      });
      this.clockSize.observe(timer);
      if(this.viewSeat){
        const tools=document.createElement('div');
        tools.id='local-tools';
        for(const [action,label] of [['use','Q · Use'],['ping','G · Ping'],['assist','H · Assist']]){
          const button=document.createElement('button');
          button.textContent=label;
          button.onclick=()=>this.submit({action});
          tools.append(button);
        }
        document.body.append(tools);
        this.voice=voiceControl(tools,this.submit,msg.match);
      }
    }
    timer.textContent=msg.mode+' · '+Math.floor(msg.seconds/60)+':'+String(msg.seconds%60).padStart(2,'0')+' '+msg.event;
    for(const data of msg.pilots){
      const p=this.players[data.n];
      if(!p)continue;
      if(p.telemetry&&data.cargo>p.telemetry.cargo)MarsRoverSceneInstance.animateTestTubeScoop(p.num,0xd99b5a);
      p.telemetry=data;
      if(data.n===this.viewSeat)crewControls(document.querySelector('#local-tools'),data.crew,action=>this.submit({action}));
      if(data.ping&&data.n!==this.viewSeat)timer.textContent+=' · '+p.symbol+' requests help';
      p.speed=data.speed;
      p.score=data.score;
      p.battery=data.battery;
    }
    if(!msg.results||document.querySelector('.frontier-dialog'))return;
    this.active.forEach(p=>{p.speed=0;this.handleRemoteStop(p.num)});
    this.voice?.dispose();
    const dialog=document.createElement('dialog');
    dialog.className='frontier-dialog';
    const add=(tag,text)=>{
      const el=document.createElement(tag);
      el.textContent=text;
      dialog.append(el);
      return el;
    };
    add('h2',msg.mode+' results');
    const reason={'Expedition':'Most points banked','Cosmic Heist':'Most cargo banked','Last Signal':'Most relays extracted','Rover Rush':'Most gates passed and finish reached'};
    add('p',reason[msg.mode]+'. Equal scores favor the earlier time, then share a place.');
    if(msg.mode==='Last Signal'&&!msg.results[0].score)add('p','Extraction failed. No rover returned with a repaired relay.');
    else if(!msg.results[0].score)add('p','No points scored. No win awarded.');
    for(const row of msg.results){
      add('h3','#'+row.place+' · '+(this.pair?row.team:this.players[row.team].name)+' · '+row.score+' points');
      for(const p of msg.pilots.filter(p=>p.team===row.team)){
        add('p',this.players[p.n].name+' · '+p.rover+' · '+p.score+' points'+(p.bonus?' (includes '+p.bonus+' combo)':'')+' · '+p.banked+' deposits · '+p.distance+' m · '+p.assists+' assists · '+p.history.filter(v=>v>=50).length+' rare finds');
      }
    }
    for(const [title,measure] of [['MVP',p=>p.score],['Best Explorer',p=>p.distance],['Best Researcher',p=>p.history.filter(v=>v>=50).length],['Best Driver',p=>msg.mode==='Rover Rush'?p.score:0]]){
      const [first,second]=msg.pilots.slice().sort((a,b)=>measure(b)-measure(a));
      if(measure(first)>measure(second))add('small',title+' · '+this.players[first.n].name+'   ');
    }
    const actions=document.createElement('div');
    actions.className='actions';
    const action=label=>{
      const el=add('button',label);
      actions.append(el);
      return el;
    };
    action('Rematch lobby').onclick=this.leaveRound;
    if(this.replay.length>1)action('Watch finish').onclick=()=>{
      dialog.close();
      const start=performance.now();
      const skip=document.createElement('button');
      skip.textContent='Skip replay';
      skip.id='skip-replay';
      document.body.append(skip);
      const end=()=>{
        cancelAnimationFrame(this.replayFrame);
        skip.remove();
        if(dialog.isConnected)dialog.showModal();
      };
      skip.onclick=end;
      skip.focus();
      const show=now=>{
        const frame=this.replay.find(f=>f.time-this.replay[0].time>=now-start);
        if(!frame)return end();
        for(const pose of frame.poses){
          const p=this.players[pose.n];
          Object.assign(p.telemetry,pose);p.speed=pose.speed;
        }
        this.replayFrame=requestAnimationFrame(show);
      };
      this.replayFrame=requestAnimationFrame(show);
    };
    action('Exit to title').onclick=this.exitRound;
    dialog.append(actions);
    dialog.oncancel=e=>{e.preventDefault();this.leaveRound()};
    document.body.append(dialog);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return dialog.showModal();
    const skip=document.createElement('button');
    skip.id='skip-sweep';
    skip.textContent='Skip to results';
    this.sweep=performance.now();
    const reveal=()=>{
      clearTimeout(this.sweepTimer);
      skip.remove();
      this.sweep=null;
      if(dialog.isConnected&&!dialog.open)dialog.showModal();
    };
    skip.onclick=reveal;
    document.body.append(skip);
    skip.focus();
    this.sweepTimer=setTimeout(reveal,2400);
  }

  update(delta) {
    if (this.stage !== 'EXPLORING' || this.isPaused) return;
    if(this.variant){
      this.sendIn=(this.sendIn||0)-delta;
      if(this.viewSeat&&this.sendIn<=0&&!this.round?.results){
        this.prediction??=new Prediction();
        this.submit({keys:this.players[1].keys,sequence:this.prediction.send(this.players[1].keys)});
        this.sendIn=.08;
      }
      for(const p of this.active){
        if(!p.telemetry)continue;
        const data=p.num===this.viewSeat&&this.prediction&&!this.round?.results?this.prediction.pose(p.telemetry):p.telemetry;
        const blend=Math.hypot(p.roverX-data.x,p.roverZ-data.z)>4?1:1-Math.exp(-20*delta);
        p.roverX+=(data.x-p.roverX)*blend;
        p.roverZ+=(data.z-p.roverZ)*blend;
        p.roverRotation+=(data.yaw-p.roverRotation)*blend;
      }
      this.onUIUpdate?.();
      return;
    }
    delta=Math.min(delta,.15);
    this.elapsedTime += delta;

    // Update active players
    const activeCount = this.playerCount;
    for (let i = 1; i <= activeCount; i++) {
      this.updatePlayerRover(i, delta);
      if (this.stage !== "EXPLORING") return;
    }

    if(this.active.some(p=>Math.abs(p.speed)>.5)) {
      this.driveAudioTimer+=delta;
      if(this.driveAudioTimer>.8){this.driveAudioTimer=0;AudioInstance.playRoverDrive()}
    } else this.driveAudioTimer=0;

    // Environmental Wind
    this.windAudioTimer += delta;
    if (this.windAudioTimer > 14.0) {
      this.windAudioTimer = 0;
      AudioInstance.playWindGust();
    }

    if (this.onUIUpdate) {
      this.onUIUpdate();
    }
  }

  updatePlayerRover(playerNum, delta) {
    const p = this.players[playerNum];
    if (!p || p.completed) return;

    // Safety watchdog: auto-release stuck keys if no refresh within 650ms
    if (p.lastMoveTimestamp && (p.keys.forward || p.keys.backward || p.keys.left || p.keys.right)) {
      if (performance.now() - p.lastMoveTimestamp > 650) {
        p.keys.forward = false;
        p.keys.backward = false;
        p.keys.left = false;
        p.keys.right = false;
      }
    }

    if (!p.inViewfinder && !p.inSamplingMode) {
      const accel = 8.0;
      const decel = 10.0;
      const topSpeed = p.keys.boost ? 11.0 : 6.5;

      let moveDir = 0;
      if (p.keys.forward) moveDir += 1;
      if (p.keys.backward) moveDir -= 1;

      if (p.keys.brake) {
        p.speed = Math.max(0, p.speed - decel * 1.5 * delta);
      } else if (moveDir !== 0) {
        p.targetSpeed = moveDir * topSpeed;
        if (p.speed < p.targetSpeed) {
          p.speed = Math.min(p.targetSpeed, p.speed + accel * delta);
        } else {
          p.speed = Math.max(p.targetSpeed, p.speed - accel * delta);
        }
      } else {
        if (p.speed > 0) {
          p.speed = Math.max(0, p.speed - decel * delta);
        } else if (p.speed < 0) {
          p.speed = Math.min(0, p.speed + decel * delta);
        }
      }

      // Steering
      const turnSpeed = 1.8;
      if (p.keys.left) {
        p.roverRotation += turnSpeed * delta * (p.speed >= 0 ? 1 : -1);
      }
      if (p.keys.right) {
        p.roverRotation -= turnSpeed * delta * (p.speed >= 0 ? 1 : -1);
      }

      // Position translation
      const moveDist = p.speed * delta;
      const nextX = p.roverX + Math.sin(p.roverRotation) * moveDist;
      const nextZ = p.roverZ + Math.cos(p.roverRotation) * moveDist;

      const blockedDiagonal = MarsRoverSceneInstance.checkRockCollision(nextX, nextZ);
      const blockedX = blockedDiagonal && MarsRoverSceneInstance.checkRockCollision(nextX, p.roverZ);
      const blockedZ = blockedDiagonal && MarsRoverSceneInstance.checkRockCollision(p.roverX, nextZ);

      if (!blockedDiagonal) {
        p.roverX = nextX;
        p.roverZ = nextZ;
      } else {
        if (!blockedX) p.roverX = nextX;
        if (!blockedZ) p.roverZ = nextZ;
        if (blockedX && blockedZ) {
          p.speed *= 0.1;
          // If reversing away from obstacle, allow moving backwards so player can unstuck
          if (moveDir < 0 || p.speed < 0) {
            const revDist = -Math.abs(moveDist || 0.1);
            const revX = p.roverX + Math.sin(p.roverRotation) * revDist;
            const revZ = p.roverZ + Math.cos(p.roverRotation) * revDist;
            if (!MarsRoverSceneInstance.checkRockCollision(revX, revZ)) {
              p.roverX = revX;
              p.roverZ = revZ;
            }
          }
        }
      }

      p.roverX = Math.max(-110, Math.min(110, p.roverX));
      p.roverZ = Math.max(-110, Math.min(110, p.roverZ));

    } else {
      p.speed = 0;
    }

    this.updatePlayerRegion(playerNum);
    this.checkPlayerObjectiveProgress(playerNum);
    if (this.stage !== 'EXPLORING') return;
    this.checkPlayerDiscoveries(playerNum);

    // Battery simulation
    p.battery = Math.min(100, Math.max(65, 87 + Math.sin((this.elapsedTime + playerNum * 5) * 0.1) * 6));
  }

  updatePlayerRegion(playerNum) {
    const p = this.players[playerNum];
    const rx = p.roverX;
    const rz = p.roverZ;

    let region = 'Rocky Plain';
    if (rx < -30 && rz > 20) {
      region = 'Sand Dunes';
    } else if (rx > 30 && rz < -20) {
      region = 'Crater Zone';
    } else if (rx < -40 && rz < -40) {
      region = 'Research Zone';
    }

    if (p.currentRegion !== region) {
      p.currentRegion = region;
      p.exploredRegions.add(region);
      p.climateScans.add(region);

      if (this.onNotification) {
        this.onNotification(`P${playerNum} ENTERED: ${region.toUpperCase()}`, "info");
      }
    }
  }

  checkPlayerDiscoveries(playerNum) {
    const p = this.players[playerNum];
    this.discoveryZones.forEach(dz => {
      if (dz.foundBy.has(playerNum)) return;

      const dx = p.roverX - dz.x;
      const dzDist = p.roverZ - dz.z;
      const dist = Math.sqrt(dx * dx + dzDist * dzDist);

      if (dist <= dz.radius) {
        dz.foundBy.add(playerNum);
        AudioInstance.playDiscoveryFanfare();

        if (this.onDiscovery) {
          this.onDiscovery({ ...dz, region: p.currentRegion }, playerNum);
        }
        if (this.onNotification) {
          this.onNotification(`P${playerNum} DISCOVERY: ${dz.title.toUpperCase()}`, "success");
        }
        this.checkPlayerObjectiveProgress(playerNum);
      }
    });
  }

  checkPlayerObjectiveProgress(playerNum) {
    if (this.stage !== 'EXPLORING' || this.isPaused || this.winnerPlayerNumber) return;
    const p = this.players[playerNum];
    if (!canFinish(p)) return;
    if(p.team && !this.active.filter(d=>d.team===p.team).every(d=>d.photosCaptured.length))return;
    this.winnerPlayerNumber = playerNum;
    this.stage = 'COMPLETE';
    this.completionTriggered = true;
    p.completed = true;
    p.won = true;
    for (const driver of Object.values(this.players)) {
      driver.speed = 0;
      driver.won = driver===p || !!p.team && driver.team===p.team;
      driver.inViewfinder = driver.inSamplingMode = false;
    }
    this.updateRankings();
    this.onMissionComplete?.(playerNum, playerNum);
  }

  getPlayerProgress(num) {
    const p = this.players[num];
    return p ? Math.round(p.score / 150) : 0;
  }

  getPlayerObjective(num) {
    if(this.variant){
      const text=this.players[num]?.telemetry?.objective||'Synchronizing';
      if(num!==this.viewSeat)return text;
      const key=i=>preferences.keys[i].replace(/^Key/,'');
      return text.replace('A + C',key(6)+' + '+key(8)).replace('B + C',key(7)+' + '+key(8));
    }
    const p = this.players[num];
    if (!p) return '';
    if (p.completed) return 'Finished · 15,000 points';
    if(p.team && p.visited.size===3 && !this.active.filter(d=>d.team===p.team).every(d=>d.photosCaptured.length))
      return p.photosCaptured.length?'Await teammate photo':'Take a survey photo · A then C';
    const target = this.sampleZones.filter(z => !p.visited.has(z.id))
      .sort((a,b) => distanceTo(p,a) - distanceTo(p,b))[0] || HUT;
    const distance = Math.ceil(Math.max(0,distanceTo(p,target)-target.radius));
    if (!distance && target !== HUT) return p.inSamplingMode ? 'Confirm sample · C' : 'Collect sample · S / B';
    const marker = target === HUT ? 'H' : this.sampleZones.indexOf(target)+1;
    return p.visited.size + '/3 · ' + marker + ' ' + target.region + ' · ' + distance + ' m';
  }

  // Backwards-compatible Player 1 telemetry getters
  get roverX() { return this.players[1].roverX; }
  get roverZ() { return this.players[1].roverZ; }
  get roverRotation() { return this.players[1].roverRotation; }
  get speed() { return this.players[1].speed; }
  get score() { return this.players[1].score; }
  get currentRegion() { return this.players[1].currentRegion; }
  get battery() { return this.players[1].battery; }
  get currentObjective() { return this.getPlayerObjective(1); }
  get progress() { return this.getPlayerProgress(1); }
  get photos() { return this.players[1].photosCaptured; }
  get samples() { return this.players[1].samplesCollected; }
  get scannedRegions() { return this.players[1].climateScans; }
  get discoveredRegions() { return this.players[1].exploredRegions; }
  get samplePoints() { return this.sampleZones; }
  get roverSpeed() { return this.players[1].speed; }
  get roverAngle() { return this.players[1].roverRotation; }
  get roverPos() { return { x: this.players[1].roverX, z: this.players[1].roverZ }; }
  get telemetry() {
    return {
      temp: this.temperature,
      wind: this.windSpeed,
      dust: this.dustLevel,
      battery: this.players[1].battery,
      radiation: this.radiation
    };
  }
}

export const MarsRoverMissionInstance = new MarsRoverMission();
export { MarsRoverMission };
