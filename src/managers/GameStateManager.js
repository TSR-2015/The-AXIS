import { MultiplayerInstance } from '../network/MultiplayerManager.js';
import * as THREE from 'three';
import gsap from 'gsap';
import { EngineInstance } from '../core/Engine.js';
import { CameraInstance } from '../camera/CameraManager.js';
import { SolarSystemInstance } from '../scene/SolarSystem.js';
import { AssetInstance } from './AssetLoader.js';
import { AudioInstance } from './AudioManager.js';
import { MissionInstance } from '../missions/MissionManager.js';
import { SatellitesList } from '../data/SatelliteData.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

// New Imports
import { ProgressInstance } from './ProgressManager.js';
import { EarthToMoonMissionInstance } from '../missions/EarthToMoonMission.js';
import { EarthToMoonSceneInstance } from '../scene/EarthToMoonScene.js';
import { MarsRoverMissionInstance } from '../missions/MarsRoverMission.js';
import { MarsRoverSceneInstance } from '../scene/MarsRoverScene.js';
import { UIInstance } from '../ui/UIManager.js';
import { PlanetaryDefenseSceneInstance } from '../scene/PlanetaryDefenseScene.js';
import { PlanetaryDefenseUIInstance } from '../ui/PlanetaryDefenseUI.js';
import { descent } from '../mission6/Descent.js';
import { LandingEarthInstance } from '../scene/LandingEarthScene.js';
import { InputManagerInstance } from '../core/InputManager.js';

class GameStateManager {
  constructor() {
    this.currentState = 'LOADING'; // LOADING, MENU, PROGRESS, SELECT, ORBIT, EARTH_TO_MOON, MARS_ROVER, COMPLETE
    this.selectedSatelliteIndex = -1;
    this.lastCompletedMission = 1;
    this.orbitSatelliteMesh = null;
    this.selectedSatData = null;
    this.menuSatRef = null;
    this.menuSatRadius = 36.0;
    this.menuSatSpeed = 0.9;
    this.isMultiplayer = false;
  }

  init() {
    EngineInstance.registerUpdateCallback(this.update.bind(this));
    this.changeState('LANDING');
  }

  changeState(newState) {
    // Fetch just the models used by the selected flight. Browsing the library
    // or starting the rover does not require any spacecraft downloads.
    const satellite = ['parker_solar_probe', 'satellite', 'solar_orbiter'][this.selectedSatelliteIndex];
    const required = newState === 'ORBIT' ? ['solar_system', satellite]
      : newState === 'EARTH_TO_MOON' ? ['satellite']
      : newState === 'MENU' ? ['solar_system','parker_solar_probe'] : [];
    if (required.some(key => key && !AssetInstance.models[key])) {
      this.changeState('LOADING');
      const request = this.pendingFlight = Symbol();
      const progress = (pct, status) => {
        if (request !== this.pendingFlight) return;
        document.getElementById('loading-progress-bar').style.width = pct + '%';
        document.getElementById('loading-percent').textContent = pct + '%';
        document.getElementById('loading-status').textContent = status;
      };
      progress(0, 'Loading spacecraft');
      AssetInstance.loadAssets(required, progress, () => {
        if (request === this.pendingFlight) this.changeState(newState);
      });
      return;
    }
    this.pendingFlight = null;
    if (this.currentState && this.currentState !== 'LOADING') {
      AudioInstance.stopEffects();
      AudioInstance.playTransition();
    }
    if (this.currentState === 'MISSION6') descent.stop();
    if (this.currentState === 'PLANETARY_DEFENSE') {
      PlanetaryDefenseUIInstance.stopCurrentVoice();
      PlanetaryDefenseSceneInstance.destroy();
    }
    if (this.currentState === 'TELESCOPE') UIInstance.stopSurvey?.();
    if(this.currentState==='MARS_ROVER' && MarsRoverMissionInstance.stage==='EXPLORING'){
      MarsRoverMissionInstance.clearRound();
      MarsRoverMissionInstance.stage='INACTIVE';
      MarsRoverMissionInstance.active.forEach(p=>MarsRoverMissionInstance.handleRemoteStop(p.num));
    }
    this.currentState = newState;
    AudioInstance.setTrack(newState==='MARS_ROVER'?'tracks':newState==='PLANETARY_DEFENSE'?null:'horizon');
    EngineInstance.menuCovered = false;
    // Only reveal the shared WebGL canvas after the next scene has rendered.
    const viewport = document.getElementById('canvas-container');
    viewport.style.visibility = 'hidden';
    if (['LANDING','MENU','ORBIT','MARS_ROVER','EARTH_TO_MOON','COMPLETE'].includes(newState)) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (this.currentState === newState) viewport.style.visibility = 'visible';
      }));
    }
    console.log(`[State Transition]: ${newState}`);
    console.trace(`[State Transition Trace]: ${newState}`);

    const screens = document.querySelectorAll('.ui-screen');
    screens.forEach(screen => screen.classList.remove('active'));

    // Toggle HUD visibility
    const emHud = document.getElementById('earth-moon-hud');
    if (emHud) {
      if (newState === 'EARTH_TO_MOON') {
        emHud.classList.remove('hidden');
      } else {
        emHud.classList.add('hidden');
      }
    }

    const marsHud = document.getElementById('mars-hud');
    marsHud?.querySelectorAll(".driver-panel").forEach(el=>el.remove());
    if (marsHud) {
      if (newState === 'MARS_ROVER') {
        marsHud.classList.remove('hidden');
      } else {
        marsHud.classList.add('hidden');
      }
    }

    // Synchronize Mobile Virtual Touch Controls
    InputManagerInstance.syncTouchControlsVisibility(newState);

    this.cleanupStateScene();
    const particles = EngineInstance.scene.getObjectByName('particles_system');
    if (particles) particles.visible = newState !== 'LANDING';

    const audioBtn = document.getElementById('audio-toggle');
    if (audioBtn) {
      if (['LANDING', 'LOBBY', 'PROGRESS', 'MISSION_BRIEF'].includes(newState)) {
        audioBtn.classList.add('hidden');
      } else {
        audioBtn.classList.remove('hidden');
      }
    }

    switch (newState) {
      case 'LOADING':
        document.getElementById('loading-screen').classList.add('active');
        break;

      case 'LANDING':
        EngineInstance.menuCovered=true;
        const landingPage = document.getElementById('landing-page');
        if (landingPage) landingPage.classList.add('active');
        const chassis = document.querySelector('.landing-viewport-chassis');
        const canvasContainer = document.getElementById('canvas-container');
        if (chassis && canvasContainer && !chassis.contains(canvasContainer)) {
          chassis.prepend(canvasContainer);
        }
        try { EngineInstance.onWindowResize(); } catch (_) {}

        // Enforce deep space background & clear fog
        if (EngineInstance.scene) {
          EngineInstance.scene.background = new THREE.Color(0x02040a);
          EngineInstance.scene.fog = null;
        }
        if (EngineInstance.renderer) {
          EngineInstance.renderer.setClearColor(0x02040a, 1);
        }

        CameraInstance.setMode('custom');
        CameraInstance.cameraPosition.set(0, 0, 50);
        CameraInstance.cameraTarget.set(0, 0, 0);
        CameraInstance.activeCamera.position.copy(CameraInstance.cameraPosition);
        CameraInstance.controls.target.copy(CameraInstance.cameraTarget);
        CameraInstance.activeCamera.lookAt(CameraInstance.cameraTarget);
        CameraInstance.activeCamera.updateMatrixWorld(true);
        break;

      case 'LOBBY':
        GameStateInstance.isMultiplayer = true;
        window.__screenSelectionMode ||= InputManagerInstance.activeMode === 'touch' ? 'this_device' : 'pc_screen';
        MultiplayerInstance.setControllersView('LOBBY');
        MultiplayerInstance.updateLobbyUI();
        const lobbyScreen = document.getElementById('lobby-screen');
        if (lobbyScreen) lobbyScreen.classList.add('active');

        break;

      case 'MENU':
        document.getElementById('main-menu').classList.add('active');
        this.setupMenuScene();
        break;

      case 'PROGRESS':
        this.isMultiplayer = false;
        document.getElementById('mission-progress-screen').classList.add('active');

        break;

      case 'MISSION_BRIEF':
        const briefScreen = document.getElementById('mission-briefing-screen');
        if (briefScreen) briefScreen.classList.add('active');

        break;

      case 'SELECT':
        document.getElementById('satellite-selection').classList.add('active');

        break;

      case 'ORBIT':
        document.getElementById('mission-dashboard').classList.add('active');
        this.setupOrbitScene();
        break;

      case 'EARTH_TO_MOON':
        this.setupEarthToMoonScene();
        break;

      case 'MARS_ROVER':
        this.setupMarsRoverScene();
        break;

      case 'TELESCOPE':
        const telScreen = document.getElementById('telescope-screen');
        if (telScreen) telScreen.classList.add('active');
        UIInstance.setupTelescopeUI();
        break;

      case 'PLANETARY_DEFENSE':
        const pdScreen = document.getElementById('planetary-defense-screen');
        if (pdScreen) pdScreen.classList.add('active');
        PlanetaryDefenseSceneInstance.init(document.getElementById('pd-canvas-container'));
        PlanetaryDefenseUIInstance.init();
        break;

      case 'MISSION6':
        const m6Screen = document.getElementById('mission6-screen');
        if (m6Screen) m6Screen.classList.add('active');
        descent.start(m6Screen, () => this.changeState('PROGRESS'), ProgressInstance);
        break;

      case 'COMPLETE':
        document.getElementById('mission-complete-screen').classList.add('active');
        this.setupCompleteScene();
        break;
    }

    document.querySelector('.ui-screen.active')?.scrollTo(0, 0);
    if (this.onStateChange) {
      this.onStateChange(newState);
    }
  }

  cleanupStateScene() {
    LandingEarthInstance.hide();
    const canvasContainer = document.getElementById('canvas-container');
    if (canvasContainer && canvasContainer.parentElement !== document.body) {
      document.body.prepend(canvasContainer);
      try { EngineInstance.onWindowResize(); } catch (_) {}
    }
    if (MarsRoverSceneInstance && typeof MarsRoverSceneInstance.cleanup === 'function') {
      MarsRoverSceneInstance.cleanup();
    }
    if (EarthToMoonSceneInstance && typeof EarthToMoonSceneInstance.cleanup === 'function') {
      EarthToMoonSceneInstance.cleanup();
    }

    // Dismiss any lingering mission modals
    const modalIds = [
      'earth-moon-quiz-modal',
      'photo-viewer-modal',
      'mars-data-modal',
      'mars-pause-modal',
      'mars-discovery-toast',
      'telescope-complete-modal',
      'pd-ending-modal',
      'mission6-briefing',
      'mission6-telemetry-modal',
      'mission6-complete-modal',
      'm6-photo-result-card',
      'm6-scan-result-card'
    ];
    modalIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.remove('active');
        el.classList.add('hidden');
        el.style.display = 'none';
      }
    });

    // Reset scene background and fog back to pristine deep space
    if (EngineInstance.scene) {
      EngineInstance.scene.background = new THREE.Color(0x02040a);
      EngineInstance.scene.fog = null;
    }
    if (EngineInstance.renderer) {
      EngineInstance.renderer.setClearColor(0x02040a, 1);
    }

    const removeList = [];
    EngineInstance.scene.traverse((obj) => {
      if (obj.name === "menu_elements" || obj.name === "orbit_elements") {
        removeList.push(obj);
      }
    });
    removeList.forEach(obj => EngineInstance.scene.remove(obj));
    this.orbitSatelliteMesh = null;
    this.menuSatRef = null;
  }

  setupMenuScene() {
    let existingMenu = null;
    EngineInstance.scene.traverse((obj) => {
      if (obj.name === "menu_elements") {
        existingMenu = obj;
      }
    });

    if (existingMenu) {
      return;
    }

    const menuGroup = new THREE.Group();
    menuGroup.name = "menu_elements";

    SolarSystemInstance.init(menuGroup);

    const satIndex = this.selectedSatelliteIndex >= 0 ? this.selectedSatelliteIndex : 0;
    const satData = SatellitesList[satIndex];
    
    const sat = AssetInstance.getSatelliteModel(satIndex);
    sat.scale.set(0.4, 0.4, 0.4);
    sat.position.set(satData.orbitRadius, 0, 0);
    menuGroup.add(sat);
    
    this.menuSatRef = sat;
    this.menuSatRadius = satData.orbitRadius;
    this.menuSatSpeed = satData.orbitSpeed;

    EngineInstance.scene.add(menuGroup);

    CameraInstance.cameraPosition.set(0, 45, 120);
    CameraInstance.cameraTarget.set(0, 0, 0);
    CameraInstance.activeCamera.position.copy(CameraInstance.cameraPosition);
    CameraInstance.controls.target.copy(CameraInstance.cameraTarget);
    CameraInstance.setMode('cinematic');
  }

  updateSelectedSatellite(index) {
    this.selectedSatelliteIndex = index;
    const satData = SatellitesList[index];

    let menuGroup = null;
    EngineInstance.scene.traverse((obj) => {
      if (obj.name === "menu_elements") {
        menuGroup = obj;
      }
    });

    if (menuGroup) {
      if (this.menuSatRef) {
        menuGroup.remove(this.menuSatRef);
      }

      const newSat = AssetInstance.getSatelliteModel(index);
      newSat.scale.set(0.4, 0.4, 0.4);
      newSat.position.set(satData.orbitRadius, 0, 0);
      menuGroup.add(newSat);

      this.menuSatRef = newSat;
      this.menuSatRadius = satData.orbitRadius;
      this.menuSatSpeed = satData.orbitSpeed;

      console.log(`[3D Preview]: Replaced satellite with index ${index}. Previous model erased.`);
    }
  }

  setupOrbitScene() {
    this.lastCompletedMission = 1;
    const orbitGroup = new THREE.Group();
    orbitGroup.name = "orbit_elements";

    SolarSystemInstance.init(orbitGroup);

    const satData = SatellitesList[this.selectedSatelliteIndex];
    const satMesh = AssetInstance.getSatelliteModel(this.selectedSatelliteIndex);
    satMesh.scale.set(0.4, 0.4, 0.4);
    satMesh.position.set(satData.orbitRadius, 0, 0);
    orbitGroup.add(satMesh);
    
    this.orbitSatelliteMesh = satMesh;
    this.selectedSatData.mesh = satMesh;

    const labelDiv = document.createElement('div');
    labelDiv.className = 'css2d-label font-mono';
    labelDiv.textContent = this.selectedSatData.name;
    const labelObj = new CSS2DObject(labelDiv);
    labelObj.position.set(0, 1.5, 0);
    satMesh.add(labelObj);

    EngineInstance.scene.add(orbitGroup);

    MissionInstance.setupMission(this.selectedSatData);
    MissionInstance.activeSatellite.mesh = satMesh;
    
    MissionInstance.completeCallback = () => {
      const timerVal = document.getElementById('mission-timer').textContent;
      const scoreVal = document.getElementById('mission-score').textContent;
      
      this.changeState('COMPLETE');

      // Save Heliophysics mission progress
      ProgressInstance.completeMission('mission_1', MissionInstance.score, 3, timerVal);

      document.getElementById('summary-time').textContent = timerVal;
      document.getElementById('summary-score').textContent = scoreVal;
      document.getElementById('summary-images').textContent = `${MissionInstance.activeSatellite.capturedImages.length} / 5`;
      
      document.querySelector('#mission-complete-screen h1').textContent = "DATA TELEMETRY SECURED";
      document.querySelector('#mission-complete-screen .tagline').textContent = "STELLAR EXPEDITION SUCCESSFULLY CONCLUDED";
    };

    CameraInstance.cameraPosition.set(0, 80, 220);
    CameraInstance.cameraTarget.set(0, 0, 0);
    CameraInstance.activeCamera.position.copy(CameraInstance.cameraPosition);
    CameraInstance.controls.target.copy(CameraInstance.cameraTarget);
    CameraInstance.setMode('free');
  }

  setupEarthToMoonScene() {
    this.lastCompletedMission = 2;
    CameraInstance.setMode('custom');
    EarthToMoonSceneInstance.init(EngineInstance.scene);
    EarthToMoonMissionInstance.startMission();
    
    EarthToMoonMissionInstance.onCameraTransition = (mode) => {
      EarthToMoonSceneInstance.cameraMode = mode;
    };

    EarthToMoonMissionInstance.onMissionComplete = () => {
      const minutes = Math.floor(EarthToMoonMissionInstance.elapsedTime / 60);
      const seconds = Math.floor(EarthToMoonMissionInstance.elapsedTime % 60);
      const ms = Math.floor((EarthToMoonMissionInstance.elapsedTime % 1) * 100);
      const doubleDigit = (v) => v < 10 ? `0${v}` : v;
      const timerVal = `${doubleDigit(minutes)}:${doubleDigit(seconds)}.${doubleDigit(ms)}`;
      
      const stars = Math.max(1, 3 - EarthToMoonMissionInstance.wrongAnswersCount);
      ProgressInstance.completeMission('mission_2', EarthToMoonMissionInstance.score, stars, timerVal);

      this.lastCompletedMission = 2;

      // Show the mission complete summary screen first
      document.getElementById('summary-time').textContent = timerVal;
      document.getElementById('summary-score').textContent = EarthToMoonMissionInstance.score;
      const summaryImagesEl = document.getElementById('summary-images');
      if (summaryImagesEl) summaryImagesEl.textContent = '--';

      document.querySelector('#mission-complete-screen h1').textContent = "LUNAR TRANSIT COMPLETE";
      document.querySelector('#mission-complete-screen .tagline').textContent = "EARTH TO MOON MISSION SUCCESSFULLY CONCLUDED";

      this.changeState('COMPLETE');
    };
  }

  setupMarsRoverScene() {
    this.lastCompletedMission = 3;
    CameraInstance.setMode('custom');
    const mission = MarsRoverMissionInstance;
    mission.setMultiplayerPlayers(this.isMultiplayer ? MultiplayerInstance.drivers : [], MultiplayerInstance.alpha);
    mission.viewSeat = this.isMultiplayer && !MultiplayerInstance.localDriver ? 0 : 1;
    mission.variant=this.isMultiplayer&&MultiplayerInstance.mode!=='Classic'&&!!MultiplayerInstance.mode;
    mission.submit=payload=>MultiplayerInstance.send({type:'FRONTIER_INPUT',match:MultiplayerInstance.match,roomId:MultiplayerInstance.roomId,...payload});
    mission.leaveRound=()=>this.changeState('LOBBY');
    mission.exitRound=()=>{
      MultiplayerInstance.setControllersView('LOBBY');
      this.changeState('LANDING');
    };
    this.nextFeed = 0;
    mission.onCheckpoint = this.isMultiplayer ? (playerNumber,zoneId,score) => {
      MultiplayerInstance.send({type:'ROVER_CHECKPOINT',roomId:MultiplayerInstance.roomId,
        payload:{playerNumber,zoneId,score}});
    } : null;
    MarsRoverSceneInstance.init(EngineInstance.scene);
    MarsRoverMissionInstance.startMission();

    const isSplit = MarsRoverMissionInstance.isSplitScreen;
    const marsHud = document.getElementById('mars-hud');
    marsHud?.querySelectorAll(".driver-panel").forEach(el=>el.remove());
    const divider = document.getElementById('mars-split-divider');
    const p2Hud = document.getElementById('mars-hud-p2');
    if (isSplit) {
      if (marsHud) marsHud.classList.add('split-active');
      if (divider) divider.classList.add('hidden');
      if (p2Hud) p2Hud.classList.add('hidden');
    } else {
      if (marsHud) marsHud.classList.remove('split-active');
      if (divider) divider.classList.add('hidden');
      if (p2Hud) p2Hud.classList.add('hidden');
    }

    mission.onMissionComplete = (_, winnerNum) => {
      const winner = mission.players[winnerNum];
      const seconds = mission.elapsedTime;
      const time = [Math.floor(seconds / 60),Math.floor(seconds % 60)].map(v => String(v).padStart(2,'0')).join(':');
      if (this.isMultiplayer) MultiplayerInstance.broadcastMissionComplete(winnerNum, winnerNum);
      else ProgressInstance.completeMission('mission_3', winner.score, 3, time);
      document.getElementById('summary-time').textContent = time;
      document.getElementById('summary-score').textContent = winner.score.toLocaleString('en-US');
      document.getElementById('summary-images').textContent = winner.photosCaptured.length;
      document.querySelector('#mission-complete-screen h1').textContent =
        this.isMultiplayer ? (winner.team || winner.name) + ' wins!' : 'Mars expedition complete';
      document.querySelector('#mission-complete-screen .tagline').textContent = this.isMultiplayer
        ? mission.active.sort((a,b)=>a.rank-b.rank).map(p=>'#'+p.rank+' '+p.name+' · '+p.score+' pts · '+p.samplesCollected.length+' samples · '+p.photosCaptured.length+' photos').join(' / ')
        : 'All three regions visited. You reached the hut.';
      this.changeState('COMPLETE');
    };
  }

  setupCompleteScene() {
    document.getElementById('btn-complete-missions').textContent =
      this.lastCompletedMission === 3 && this.isMultiplayer ? 'Back to lobby' : 'Back to missions';
    const completeGroup = new THREE.Group();
    completeGroup.name = "orbit_elements";

    if (this.lastCompletedMission === 3) {
      MarsRoverSceneInstance.init(completeGroup);
      CameraInstance.setMode('custom');
    } else if (this.lastCompletedMission === 2 || this.selectedSatelliteIndex < 0) {
      EarthToMoonSceneInstance.init(completeGroup);
      EarthToMoonSceneInstance.cameraMode = 'touchdown';
      CameraInstance.setMode('custom');
    } else {
      SolarSystemInstance.init(completeGroup);
      const satMesh = AssetInstance.getSatelliteModel(this.selectedSatelliteIndex);
      satMesh.scale.set(0.4, 0.4, 0.4);
      satMesh.position.set(0, 12, -40);
      completeGroup.add(satMesh);
      CameraInstance.setMode('cinematic');
    }

    EngineInstance.scene.add(completeGroup);
  }

  update(delta, time) {
    if (this.currentState === 'LANDING') {
      LandingEarthInstance.update(delta);
    } else if (this.currentState === 'MENU') {
      SolarSystemInstance.update(delta, time);
      
      if (this.menuSatRef) {
        const radius = this.menuSatRadius;
        const speed = this.menuSatSpeed;
        const angle = time * speed * 0.15;
        
        this.menuSatRef.position.set(
          Math.cos(angle) * radius,
          0,
          Math.sin(angle) * radius
        );
        this.menuSatRef.lookAt(0, 0, 0);
        this.menuSatRef.rotation.y += Math.PI / 2;
        
        const light = this.menuSatRef.getObjectByName("nav_light");
        if (light) {
          light.visible = (Math.floor(time * 3) % 2 === 0);
        }
      }
    } else if (this.currentState === 'ORBIT') {
      SolarSystemInstance.update(delta, time);
      MissionInstance.update(delta);

      if (this.orbitSatelliteMesh) {
        const light = this.orbitSatelliteMesh.getObjectByName("nav_light");
        if (light) {
          light.visible = (Math.floor(time * 3) % 2 === 0);
        }
      }
    } else if (this.currentState === 'EARTH_TO_MOON') {
      EarthToMoonSceneInstance.update(delta, time);
      EarthToMoonMissionInstance.update(delta);
    } else if (this.currentState === 'MARS_ROVER') {
      MarsRoverSceneInstance.update(Math.min(delta,.15), time);
      MarsRoverMissionInstance.update(delta);
      const mission=MarsRoverMissionInstance;
      if(this.isMultiplayer && time>=(this.nextFeed||0)) {
        this.nextFeed=time+(mission.viewSeat ? .06 : .3);
        const drivers=mission.active.map(p=>({
          num:p.num,name:p.name,team:p.team,color:p.color,symbol:p.symbol,caches:p.num===1?mission.round?.caches:undefined,event:p.num===1?mission.round?.event:undefined,
          hazard:p.num===1?mission.round?.hazard:undefined,score:p.score,x:p.roverX,z:p.roverZ,objective:mission.getPlayerObjective(p.num),
          yaw:p.roverRotation,speed:p.speed,visited:[...p.visited],telemetry:p.telemetry,
          photo:p.inViewfinder?p.viewfinderMode:null,sampling:p.inSamplingMode,
          steering:Number(p.keys.left)-Number(p.keys.right)
        }));
        MultiplayerInstance.send({type:'RACE_FEED',roomId:MultiplayerInstance.roomId,drivers});
      }
    } else if (this.currentState === 'MISSION6') {
      descent.update(delta);
    } else if (this.currentState === 'COMPLETE') {
      if (this.lastCompletedMission === 3) {
        MarsRoverSceneInstance.update(delta, time);
      } else if (this.lastCompletedMission === 2 || this.selectedSatelliteIndex < 0) {
        EarthToMoonSceneInstance.update(delta, time);
      } else {
        SolarSystemInstance.update(delta, time);
      }
    }
  }
}

export const GameStateInstance = new GameStateManager();
export { GameStateManager };
