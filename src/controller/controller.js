// =========================================================
// IN THE OUTER // AIRCONSOLE-STYLE HANDHELD CONTROLLER CLIENT
// Replicated Device State Engine, ViewManager, and Input Surface.
// Shared screens use controls only. Device rooms load a seat-bound camera.
// =========================================================

import {voiceControl} from '../network/TeamVoice.js';
import {crewControls} from '../ui/CrewControls.js';
import {Prediction} from '../missions/Prediction.js';
import { Icons } from '../ui/Icons.js';

export const ASTRONAUT_AVATARS = [
  { id: 'astronaut_01', name: 'Astronaut EVA', img: '/avatars/astronaut_01.png' },
  { id: 'commander_02', name: 'Mission Commander', img: '/avatars/commander_02.png' },
  { id: 'scientist_03', name: 'Space Scientist', img: '/avatars/scientist_03.png' },
  { id: 'rover_operator_04', name: 'Rover Operator', img: '/avatars/rover_operator_04.png' },
  { id: 'satellite_engineer_05', name: 'Satellite Engineer', img: '/avatars/satellite_engineer_05.png' },
  { id: 'planetary_explorer_06', name: 'Planetary Explorer', img: '/avatars/planetary_explorer_06.png' },
  { id: 'mission_control_07', name: 'Flight Director', img: '/avatars/mission_control_07.png' },
  { id: 'space_explorer_08', name: 'Deep Space EVA', img: '/avatars/space_explorer_08.png' },
  { id: 'observatory_09', name: 'ISS Cosmonaut', img: '/avatars/observatory_09.png' },
  { id: 'robotic_explorer_10', name: 'Shuttle Commander', img: '/avatars/robotic_explorer_10.png' }
];

class PhoneController {
  constructor() {
    this.ws = null;
    const urlParams = new URLSearchParams(window.location.search);
    const pidParam = urlParams.get('pid');
    this.playerId = pidParam || sessionStorage.getItem('in_the_outer_player_id') || null;
    this.playerName = sessionStorage.getItem('in_the_outer_player_name') || localStorage.getItem('in_the_outer_player_name') || null;
    this.avatarId = sessionStorage.getItem('in_the_outer_avatar_id') || localStorage.getItem('in_the_outer_avatar_id') || 'astronaut_01';
    this.playerId ||= localStorage.ito_user_id || localStorage.in_the_outer_player_id;
    const saved=JSON.parse(localStorage.ito_user_profile||'null');
    this.playerName ||= saved?.name;
    if(saved?.avatarId)this.avatarId=saved.avatarId;
    this.avatarUrl = `/avatars/${this.avatarId}.png`;
    this.tempSelectedAvatarId = this.avatarId;
    this.playerNumber = 1;

    // Replicated Device State (AirConsole Custom Device State)
    this.state = {
      view: 'JOIN', // 'JOIN' | 'LOBBY' | 'MISSION_CONTROL' | 'PAUSED' | 'RESULTS'
      playerName: this.playerName || '',
      avatarId: this.avatarId,
      avatarUrl: this.avatarUrl,
      color: '#00f0ff',
      isReady: false,
      isHost: false,
      role: 'active', // 'active' | 'spectator'
      connected: false,
      score: 0,
      rank: 1,
      missionMode: 'DRIVE' // 'DRIVE' | 'PHOTO' | 'SAMPLE'
    };

    // Active movement directions set
    this.activeDirections = new Set();
    this.isActionDebouncing = false;
    this.dpadPointerId = null;
    this.dpadStreamTimer = null;
    this.pauseDebounce = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.lastPingSent = 0;

    // DOM Elements Cache
    this.els = {};

    this.init();
  }

  init() {
    this.cacheElements();
    const garage=document.querySelector('#garage-select');
    document.querySelector('#follow-seat').onchange=()=>this.stopDriverView();
    garage.onchange=()=>this.send({type:'SET_STATE',roomId:this.roomId,playerId:this.playerId,state:{rover:garage.value}});
    window.addEventListener('blur',()=>{
      this.boost=false;
      this.activeDirections?.clear();
      if(this.state.view==='MISSION_CONTROL')this.sendRoverStop();
    });
    this.renderAvatarPickers();
    this.bindEvents();
    this.initBattery();
    this.initFromUrlOrStorage();
  }

  cacheElements() {
    // Top Strip Cockpit HUD
    this.els.btnCtrlBack = document.getElementById('btn-ctrl-back-to-lobby');
    this.els.avatar = document.getElementById('player-avatar');
    this.els.avatarImg = document.getElementById('player-avatar-img');
    this.els.avatarInitials = document.getElementById('player-avatar-initials');
    this.els.playerNameDisplay = document.getElementById('player-name-display');
    this.els.playerHostBadge = document.getElementById('player-host-badge');
    this.els.playerSpectatorBadge = document.getElementById('player-spectator-badge');
    this.els.playerSlotDisplay = document.getElementById('player-slot-display');
    this.els.connectionLed = document.getElementById('connection-led');
    this.els.connectionLabel = document.getElementById('connection-label');
    this.els.roomCodeDisplay = document.getElementById('room-code-display');
    this.els.btnHardwarePause = document.getElementById('btn-hardware-pause');
    this.els.pwrVal = document.getElementById('pwr-val');
    this.els.sigVal = document.getElementById('sig-val');
    this.els.batteryFill = document.getElementById('battery-level-fill');

    // Views
    this.views = {
      JOIN: document.getElementById('view-join'),
      LOBBY: document.getElementById('view-lobby'),
      MISSION_CONTROL: document.getElementById('view-mission'),
      PAUSED: document.getElementById('view-paused'),
      RESULTS: document.getElementById('view-results')
    };

    // View 1: Join
    this.els.authForm = document.getElementById('auth-form');
    this.els.roomcodeInput = document.getElementById('roomcode-input');
    this.els.usernameInput = document.getElementById('username-input');
    this.els.colorSwatches = document.querySelectorAll('.ctrl-color-swatch');
    this.els.joinAvatarsGrid = document.getElementById('ctrl-join-avatars');
    this.els.btnAuthJoin = document.getElementById('btn-auth-join');
    this.els.authErrorMsg = document.getElementById('auth-error-msg');

    // View 2: Lobby
    this.els.lobbyAvatar = document.getElementById('lobby-user-avatar');
    this.els.lobbyAvatarImg = document.getElementById('lobby-user-avatar-img');
    this.els.lobbyName = document.getElementById('lobby-user-name');
    this.els.lobbyStatusText = document.getElementById('lobby-user-status-text');
    this.els.btnCtrlProfileSettings = document.getElementById('btn-ctrl-profile-settings');
    this.els.btnToggleReady = document.getElementById('btn-toggle-ready');
    this.els.readyToggleIcon = document.getElementById('ready-toggle-icon');
    this.els.readyToggleText = document.getElementById('ready-toggle-text');
    this.els.hostControlsBlock = document.getElementById('host-controls-block');
    this.els.nonHostWaitingBlock = document.getElementById('non-host-waiting-block');
    this.els.nonHostWaitingText = document.getElementById('non-host-waiting-text');
    this.els.btnHostLaunchMars = document.getElementById('btn-host-launch-mars');
    this.els.btnHostNavMissions = document.getElementById('btn-host-nav-missions');
    this.els.btnHostNavHome = document.getElementById('btn-host-nav-home');

    // Controller Profile Modal
    this.els.ctrlProfileModal = document.getElementById('ctrl-profile-modal');
    this.els.ctrlProfileNameInput = document.getElementById('input-ctrl-profile-name');
    this.els.ctrlProfileCloseBtn = document.getElementById('btn-ctrl-profile-close');
    this.els.ctrlProfileCancelBtn = document.getElementById('btn-ctrl-profile-cancel');
    this.els.ctrlProfileSaveBtn = document.getElementById('btn-ctrl-profile-save');
    this.els.profileAvatarsGrid = document.getElementById('ctrl-profile-avatars-grid');

    // View 3: Mission Control
    this.els.driverGamepadDeck = document.getElementById('driver-gamepad-deck');
    this.els.spectatorDeck = document.getElementById('spectator-deck');
    this.els.modePill = document.getElementById('controller-mode-pill');
    this.els.lcdStatusMsg = document.getElementById('lcd-status-msg');
    this.els.dpadCross = document.getElementById('dpad-cross');
    this.els.dpadButtons = document.querySelectorAll('.dpad-tile, .dpad-btn');
    this.els.btnA = document.getElementById('btn-action-a');
    this.els.btnB = document.getElementById('btn-action-b');
    this.els.btnC = document.getElementById('btn-action-c');

    // View 4: Paused
    this.els.hostPauseActions = document.getElementById('host-pause-actions');
    this.els.clientPauseWaiting = document.getElementById('client-pause-waiting');
    this.els.pauseStatusSub = document.getElementById('pause-status-sub');
    this.els.btnPauseResume = document.getElementById('btn-pause-resume');
    this.els.btnPauseExit = document.getElementById('btn-pause-exit');

    // View 5: Results
    this.els.resultHeadline = document.getElementById('result-headline');
    this.els.resultScoreVal = document.getElementById('result-score-val');
    this.els.btnResultReturn = document.getElementById('btn-result-return');
  }

  renderAvatarPickers() {
    // 1. Join View Grid
    if (this.els.joinAvatarsGrid) {
      this.els.joinAvatarsGrid.innerHTML = '';
      ASTRONAUT_AVATARS.forEach(av => {
        const card = document.createElement('div');
        const isSelected = av.id === this.avatarId;
        card.className = `ctrl-avatar-card ${isSelected ? 'selected' : ''}`;
        card.dataset.id = av.id;
        card.title = `${av.name}`;
        card.innerHTML = `<img src="${av.img}" alt="${av.name}" />`;
        card.addEventListener('click', () => {
          this.avatarId = av.id;
          this.avatarUrl = av.img;
          this.state.avatarId = av.id;
          this.state.avatarUrl = av.img;
          try { localStorage.setItem('in_the_outer_avatar_id', av.id); } catch (_) {}
          this.els.joinAvatarsGrid.querySelectorAll('.ctrl-avatar-card').forEach(c => c.classList.remove('selected'));
          card.classList.add('selected');
          this.vibrate(20);
        });
        this.els.joinAvatarsGrid.appendChild(card);
      });
    }

    // 2. Profile Settings Modal Grid
    if (this.els.profileAvatarsGrid) {
      this.els.profileAvatarsGrid.innerHTML = '';
      ASTRONAUT_AVATARS.forEach(av => {
        const card = document.createElement('div');
        const isSelected = av.id === (this.tempSelectedAvatarId || this.avatarId);
        card.className = `ctrl-avatar-card ${isSelected ? 'selected' : ''}`;
        card.dataset.id = av.id;
        card.title = `${av.name}`;
        card.innerHTML = `<img src="${av.img}" alt="${av.name}" />`;
        card.addEventListener('click', () => {
          this.tempSelectedAvatarId = av.id;
          this.els.profileAvatarsGrid.querySelectorAll('.ctrl-avatar-card').forEach(c => c.classList.remove('selected'));
          card.classList.add('selected');
          this.vibrate(20);
        });
        this.els.profileAvatarsGrid.appendChild(card);
      });
    }
  }

  initFromUrlOrStorage() {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && this.els.roomcodeInput) {
      this.els.roomcodeInput.value = roomParam.toUpperCase().trim();
    }

    if (this.playerName && this.els.usernameInput) {
      this.els.usernameInput.value = this.playerName;
    }

    // Auto-reconnect if both credentials exist
    if (roomParam && this.playerName) {
      this.connectToRoom(roomParam.toUpperCase().trim(), this.playerName);
    }
  }

  // =========================================================
  // AIRCONSOLE REPLICATED DEVICE STATE ENGINE
  // =========================================================
  setState(diff) {
    this.state = { ...this.state, ...diff };
    this.renderFromState();

    // Broadcast state diff to server & other devices
    this.send({
      type: 'SET_STATE',
      roomId: this.roomId,
      playerId: this.playerId,
      state: diff
    });
  }

  showView(viewName) {
    if (!this.views[viewName]) {
      console.warn(`[ViewManager] View "${viewName}" not registered.`);
      return;
    }

    Object.keys(this.views).forEach(key => {
      if (this.views[key]) {
        this.views[key].classList.toggle('active', key === viewName);
      }
    });

    // Close profile settings modal if leaving lobby
    if (viewName !== 'LOBBY' && this.els.ctrlProfileModal) {
      this.els.ctrlProfileModal.classList.add('hidden');
    }

    // Hardware pause button only available in active mission
    if (this.els.btnHardwarePause) {
      this.els.btnHardwarePause.classList.toggle('hidden', viewName !== 'MISSION_CONTROL');
    }
  }

  renderFromState() {
    const s = this.state;

    // 1. Switch View
    this.showView(s.view);
    if (s.view!=='MISSION_CONTROL' && s.view!=='PAUSED') this.stopDriverView();

    // 2. Update Dynamic CSS Theme Color
    document.documentElement.style.setProperty('--player-color', s.color || '#00f0ff');

    // 3. Top Strip Profile
    const initials = (s.playerName || 'PL').slice(0, 2).toUpperCase();
    if (this.els.avatarImg) {
      this.els.avatarImg.src = s.avatarUrl || `/avatars/${s.avatarId || 'astronaut_01'}.png`;
    }
    if (this.els.avatarInitials) this.els.avatarInitials.textContent = initials;
    if (this.els.avatar && !this.els.avatarImg) this.els.avatar.textContent = initials;
    if (this.els.playerNameDisplay) this.els.playerNameDisplay.textContent = s.playerName || 'PILOT LINK';

    if (this.els.btnCtrlBack) {
      const canGoBack = s.view === 'MISSION_CONTROL' || s.view === 'PAUSED' || s.view === 'RESULTS';
      this.els.btnCtrlBack.classList.toggle('hidden', !canGoBack);
    }

    if (this.els.playerHostBadge) {
      this.els.playerHostBadge.classList.toggle('hidden', !s.isHost);
    }
    if (this.els.playerSpectatorBadge) {
      this.els.playerSpectatorBadge.classList.toggle('hidden', s.role !== 'spectator');
    }

    if (this.els.playerSlotDisplay) {
      this.els.playerSlotDisplay.textContent = s.connected
        ? `PLAYER 0${this.playerNumber} // ${s.role.toUpperCase()}`
        : 'DISCONNECTED';
    }

    if (this.els.roomCodeDisplay) {
      this.els.roomCodeDisplay.textContent = this.roomId || '----';
    }

    // 4. View 2: Lobby Updates
    if (this.els.lobbyAvatarImg) {
      this.els.lobbyAvatarImg.src = s.avatarUrl || `/avatars/${s.avatarId || 'astronaut_01'}.png`;
    }
    if (this.els.lobbyAvatar) this.els.lobbyAvatar.textContent = initials;
    if (this.els.lobbyName) this.els.lobbyName.textContent = s.playerName || 'PILOT';
    if (this.els.lobbyStatusText) {
      if (s.isHost) {
        this.els.lobbyStatusText.textContent = 'HOST — READY TO START ROVER MISSION';
      } else if (s.role === 'spectator') {
        this.els.lobbyStatusText.textContent = 'SPECTATOR — WAITING FOR NEXT ROUND';
      } else {
        this.els.lobbyStatusText.textContent = 'ROVER 0'+this.playerNumber+(s.team?' · '+s.team:'')+(s.isReady?' // READY':' // WAITING FOR READY');
      }
    }

    if (this.els.btnToggleReady) {
      const showReadyBtn = !s.isHost && s.role !== 'spectator';
      this.els.btnToggleReady.classList.toggle('hidden', !showReadyBtn);
      this.els.btnToggleReady.classList.toggle('is-ready', !!s.isReady);
      if (this.els.readyToggleText) {
        this.els.readyToggleText.textContent = s.isReady ? 'READY (TAP TO CANCEL)' : 'READY';
      }
    }

    // Host vs Non-Host Lobby Controls
    if (this.els.hostControlsBlock) {
      this.els.hostControlsBlock.classList.toggle('hidden', !s.isHost);
    }
    if (this.els.nonHostWaitingBlock) {
      this.els.nonHostWaitingBlock.classList.toggle('hidden', !!s.isHost);
      if (this.els.nonHostWaitingText) {
        if (s.role === 'spectator') {
          this.els.nonHostWaitingText.textContent = 'Spectator mode active. Waiting for round...';
        } else {
          this.els.nonHostWaitingText.textContent = 'Waiting for Host to start the Rover Mission...';
        }
      }
    }

    // 5. View 3: Mission Control (Active Driver vs Spectator)
    const isSpectating = s.role === 'spectator';
    const ident=document.getElementById('rover-info');
    const n=this.playerNumber;
    ident.style.color=['#ff7381','#77cbff','#48df92','#ffce44'][s.team?Number(s.team==='Bravo'):n-1]||'white';
    ident.textContent=isSpectating?'Spectating':('▲◆●■'[n-1]+' 0'+n+' '+(s.team||'')+' · '+s.score+' pts · '+s.missionMode);
    if (this.els.driverGamepadDeck) {
      this.els.driverGamepadDeck.classList.toggle('hidden', isSpectating);
    }
    if (this.els.spectatorDeck) {
      this.els.spectatorDeck.classList.toggle('hidden', !isSpectating);
    }

    if (this.els.modePill) {
      this.els.modePill.className = `controller-mode-pill mode-${(s.missionMode || 'DRIVE').toLowerCase()} font-mono`;
      this.els.modePill.textContent = s.missionMode || 'DRIVE';
    }

    // 6. View 4: Paused
    if (this.els.hostPauseActions) {
      this.els.hostPauseActions.classList.toggle('hidden', !s.isHost);
    }
    if (this.els.clientPauseWaiting) {
      this.els.clientPauseWaiting.classList.toggle('hidden', !!s.isHost);
    }

    // 7. View 5: Results
    if (this.els.resultScoreVal) {
      this.els.resultScoreVal.textContent = s.score || 0;
    }
  }

  // =========================================================
  // WEBSOCKET LINK & DISPATCH
  // =========================================================
  getWebSocketUrl() {
    const envWs = import.meta.env.VITE_WS_URL;
    if (envWs && typeof envWs === 'string' && envWs.trim().length > 0) {
      const clean = envWs.trim();
      if (clean.startsWith('ws://') || clean.startsWith('wss://')) {
        return clean.endsWith('/ws') ? clean : `${clean.replace(/\/$/, '')}/ws`;
      }
      if (clean.startsWith('http://') || clean.startsWith('https://')) {
        const converted = clean.replace(/^http/, 'ws');
        return converted.endsWith('/ws') ? converted : `${converted.replace(/\/$/, '')}/ws`;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${clean.replace(/\/$/, '')}/ws`;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  connectToRoom(roomId, playerName) {
    this.roomId = (roomId || '').toUpperCase().trim();
    this.playerName = (playerName || '').toUpperCase().trim();
    this.state.playerName = this.playerName;
    try {
      if (this.playerName) {
        localStorage.setItem('in_the_outer_player_name', this.playerName);
      }
    } catch (_) {}

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.setConnectionIndicator('CONNECTING');
    if (this.els.authErrorMsg) this.els.authErrorMsg.textContent = 'CONNECTING TO MISSION LINK...';

    const wsUrl = this.getWebSocketUrl();

    if (this.ws) {
      try {
        this.ws.onclose=null;
        this.ws.close();
      } catch (e) {}
    }

    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      console.log('[AirConsole Controller] WebSocket connected:', wsUrl);
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.setConnectionIndicator('ONLINE');

      // Send join request with initial state payload
      this.send({
        type: 'ROOM_JOIN',
        roomId: this.roomId,
        playerId: this.playerId,
        payload: {
          token:sessionStorage['rover-'+this.roomId],
          spectator: new URLSearchParams(location.search).has('spectator'),
          name: this.playerName,
          avatarId: this.state.avatarId,
          avatarUrl: this.state.avatarUrl,
          color: this.state.color
        }
      });
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'PONG') {
          if (this.lastPingSent > 0) {
            const latency = Math.max(1, Math.round(performance.now() - this.lastPingSent));
            if (this.els.sigVal) {
              this.els.sigVal.textContent = `${latency}ms`;
              if (latency < 80) {
                this.els.sigVal.className = 'telem-val-cyan';
              } else if (latency < 200) {
                this.els.sigVal.className = 'telem-val-gold';
              } else {
                this.els.sigVal.className = 'telem-val-red';
              }
            }
          }
          return;
        }
        this.handleMessage(msg);
      } catch (err) {
        console.error('[AirConsole Controller] Parse error:', err);
      }
    };

    this.ws.onclose = event => {
      this.voice?.dispose();
      document.querySelector('#field-tools')?.remove();
      this.clearAllDirections();
      this.stopDriverView();
      if(event.code===4003){this.stopHeartbeat();location.replace("/controller");return}
      this.stopHeartbeat();
      const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
      this.reconnectAttempts++;
      console.warn(`[AirConsole Controller] WebSocket disconnected. Auto-reconnecting in ${(delay / 1000).toFixed(1)}s...`);
      this.setConnectionIndicator('OFFLINE');
      this.state.connected = false;
      this.renderFromState();

      // Graceful auto-reconnect with exponential backoff
      this.reconnectTimer = setTimeout(() => {
        if (this.roomId && this.playerName) {
          this.connectToRoom(this.roomId, this.playerName);
        }
      }, delay);
    };

    this.ws.onerror = (err) => {
      console.error('[AirConsole Controller] Socket error:', err);
      if (this.els.authErrorMsg) this.els.authErrorMsg.textContent = 'Connection error. Check room code.';
    };
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.lastPingSent = 0;
    // Send immediate ping
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.lastPingSent = performance.now();
      this.send({ type: 'PING' });
    }
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.lastPingSent = performance.now();
        this.send({ type: 'PING' });
      }
    }, 4000);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  initBattery() {
    const updateBattery = (battery) => {
      const level = Math.round(battery.level * 100);
      const isCharging = battery.charging;
      if (this.els.pwrVal) {
        this.els.pwrVal.textContent = isCharging ? `${level}% CHG` : `${level}%`;
      }
      if (this.els.batteryFill) {
        const barWidth = Math.max(2, Math.round(10 * (level / 100)));
        this.els.batteryFill.setAttribute('width', `${barWidth}`);
      }
    };

    if ('getBattery' in navigator) {
      navigator.getBattery().then((battery) => {
        updateBattery(battery);
        battery.addEventListener('levelchange', () => updateBattery(battery));
        battery.addEventListener('chargingchange', () => updateBattery(battery));
      }).catch(() => {
        if (this.els.pwrVal) this.els.pwrVal.textContent = '—';
      });
    } else {
      if (this.els.pwrVal) this.els.pwrVal.textContent = '—';
    }
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  stopDriverView() {
    if (!this.driverView) return;
    this.driverView.dispose?.();
    this.driverView=null;
    document.getElementById('view-mission').classList.remove('personal');
  }

  updateDriverView(drivers,seat=this.playerNumber) {
    if (this.driverView) {
      this.driverView.latest=drivers;
      return;
    }
    const session=this.driverView={latest:drivers,seat,prediction:new Prediction()};
    import('./DriverView.js').then(({mountDriverView})=>{
      if(this.driverView!==session)return;
      session.dispose=mountDriverView(session);
      document.getElementById('view-mission').classList.add('personal');
    }).catch(error=>{
      console.error('Driver camera unavailable',error);
      if(this.driverView===session)document.getElementById('camera-status').textContent='3D unavailable · reload to retry';
    });
  }

  handleMessage(msg) {
    if(msg.type==='TEAM_VOICE'&&this.frontier?.match===msg.match)return this.voice?.receive(msg);
    if(msg.room){
      this.variant=!!msg.room.mode&&msg.room.mode!=='Classic';
      document.querySelector('#garage').hidden=!msg.room.mode||msg.room.mode==='Classic';
      if(msg.player?.state?.rover)document.querySelector('#garage-select').value=msg.player.state.rover;
    }
    const { type, player, isHost, masterPlayerId, players, payload } = msg;
    if(type==='FRONTIER'){
      const mine=msg.pilots.find(p=>p.n===this.playerNumber);
      if(msg.results){
        this.voice?.dispose();
        this.state.view='RESULTS';
        this.els.resultHeadline.textContent=msg.mode+' · '+(mine?'Place '+msg.results.find(t=>t.team===mine.team).place:'Finished');
        document.querySelector('#result-score-val').textContent=mine?.score||0;
        this.renderFromState();
        return;
      }
      if(!mine||this.state.role==='spectator')return;
      this.frontier=msg;
      // Use the server tick directly once the display has supplied names and symbols.
      if(this.driverView)this.driverView.snapshot=msg;
      let tools=document.querySelector('#field-tools');
      if(!tools){
        tools=document.createElement('div');
        tools.id='field-tools';
        document.querySelector('#view-mission').append(tools);
        for(const action of ['use','ping','assist']){
          const button=document.createElement('button');
          button.textContent=action==='use'?'Use':action==='ping'?'Ping':'Assist';
          button.onclick=()=>this.send({type:'FRONTIER_INPUT',match:this.frontier.match,roomId:this.roomId,playerId:this.playerId,action});
          tools.append(button);
        }
        const boost=document.createElement('button');
        boost.textContent='Boost';
        boost.onpointerdown=e=>{boost.setPointerCapture(e.pointerId);this.boost=true;this.sendRoverMoveState()};
        boost.onlostpointercapture=()=>{this.boost=false;this.sendRoverMoveState()};
        tools.append(boost);
        this.voice=voiceControl(tools,data=>this.send({...data,roomId:this.roomId,playerId:this.playerId}),msg.match);
      }
      const use=tools.querySelector(':scope > button');
      use.textContent=mine.remaining?mine.remaining+'s':mine.inventory[0]||'Empty';
      use.disabled=!mine.inventory.length||mine.remaining>0;
      crewControls(tools,mine.crew,action=>this.send({type:'FRONTIER_INPUT',match:msg.match,roomId:this.roomId,playerId:this.playerId,action}));
      document.querySelector('#rover-info').textContent=[msg.seconds+'s',mine.rover,mine.objective,mine.battery+'%',mine.crew?.hint,msg.event,...mine.effects].filter(Boolean).join(' · ');
      return;
    }

    switch (type) {
      case 'RACE_FEED': {
        if (this.state.role!=='spectator') {
          const mine=msg.drivers.find(d=>d.num===this.playerNumber);
          if (mine && this.display==='device' && this.state.view==='MISSION_CONTROL') {
              if(!this.variant||mine.telemetry)this.updateDriverView(msg.drivers);
          }
            if(mine&&!this.frontier)document.getElementById('rover-info').textContent=mine.symbol+' 0'+mine.num+' '+(mine.team||'')+' · '+mine.score+' · '+mine.objective;
          break;
        }
          const select=document.querySelector('#follow-seat');
          if(select.options.length!==msg.drivers.length+1){
            select.options.length=1;
            for(const d of msg.drivers)select.add(new Option('Follow '+d.name,d.num));
          }
          const follow=Number(select.value);
          document.querySelector('#spectator-deck').classList.toggle('following',!!follow);
          if(follow&&this.state.view==='MISSION_CONTROL'&&(!this.variant||msg.drivers[0]?.telemetry)){
            this.updateDriverView(msg.drivers,follow);
            break;
          }
          const ctx=document.getElementById('race-radar').getContext('2d');
        ctx.fillStyle='#241e25';ctx.fillRect(0,0,320,320);
        ctx.fillStyle='#fff';ctx.font='bold 18px sans-serif';
        for(const [x,z] of [[25,25],[-55,45],[55,-50],[-75,-70]])ctx.fillText(x===-75?'⌂':'○',154+x*1.3,166+z*1.3);
        const list=document.getElementById('live-standings');
        list.replaceChildren();
        for(const d of msg.drivers){
          ctx.fillStyle=d.color;ctx.fillText(d.symbol,154+d.x*1.3,166+d.z*1.3);
          const line=document.createElement('div');
          line.style.color=d.color;line.textContent=d.symbol+' 0'+d.num+' '+d.name+' · '+d.score;
          list.append(line);
        }
        break;
      }
      case 'JOIN_SUCCESS': {
        this.display=msg.room.display;
        this.playerId = player.id;
        sessionStorage['rover-'+this.roomId]=msg.token;
        localStorage.ito_user_id ||= player.id;
        this.playerName = player.name;
        this.playerNumber = player.playerNumber;

        // Persist session credentials for 60s grace reconnects
        try {
          sessionStorage.setItem('in_the_outer_player_id', this.playerId);
          sessionStorage.setItem('in_the_outer_player_name', this.playerName);
          localStorage.setItem('in_the_outer_player_id', this.playerId);
          localStorage.setItem('in_the_outer_player_name', this.playerName);
        } catch (_) {}

        // Restore the current race after a temporary connection loss.
        this.state = {
          ...this.state,
          ...(player.state || {}),
          view: player.state?.view || 'LOBBY',
          playerName: player.name,
          isHost: !!(isHost || player.isMaster),
          connected: true,
          score: player.score || 0,
          rank: player.rank || 1
        };

        this.renderFromState();
        this.vibrate(40);
        break;
      }

      // AirConsole Device State Rehydration
      case 'SYNC_FULL_STATE': {
        console.log('[AirConsole Controller] Full state sync received:', msg);
        if (msg.selfState) {
          const incomingView = (this.state.view === 'LOBBY' || !msg.selfState.view) ? 'LOBBY' : msg.selfState.view;
          this.state = {
            ...this.state,
            ...msg.selfState,
            view: incomingView,
            isHost: msg.masterPlayerId === this.playerId,
            connected: true
          };
          this.renderFromState();
        }
        break;
      }

      case 'DEVICE_STATE_CHANGE': {
        if (msg.deviceId === this.playerId) {
          this.state = { ...this.state, ...msg.state };
          this.renderFromState();
        }
        break;
      }

      case 'CONTROLLERS_VIEW_CHANGED': {
        this.voice?.dispose();
        this.frontier=null;
        this.boost=false;
        document.querySelector('#field-tools')?.remove();
        this.display=msg.room.display;
        const driver = msg.room?.players?.find(p=>p.id === this.playerId);
        if (driver) {
          this.playerNumber = driver.playerNumber;
          this.state.role = driver.state?.role;
          this.state.team=driver.state?.team;
          this.state.score = driver.score;
          this.state.rank = driver.rank;
        }
        this.state.missionMode = 'DRIVE';
        console.log('[AirConsole Controller] View switched by Screen:', msg.view);
        if (msg.view === 'MISSION_CONTROL') {
          this.state.view = 'MISSION_CONTROL';
          try {
            window.history.pushState({ view: 'MISSION_CONTROL' }, '');
          } catch (_) {}
        } else {
          this.state.view = msg.view || 'LOBBY';
        }
        this.renderFromState();
        this.vibrate(50);
        break;
      }

      case 'ACTIVE_PLAYERS_CHANGED': {
        const me = msg.players?.find(p=>p.id === this.playerId);
        if (me) {this.playerNumber = me.playerNumber;this.state.team=me.state?.team;}
        const count = msg.activePlayerCount || 2;
        const newRole = this.playerNumber <= count ? 'active' : 'spectator';
        this.state.role = newRole;
        this.renderFromState();
        break;
      }

      case 'MASTER_TRANSFERRED': {
        const amHost = msg.masterPlayerId === this.playerId;
        this.state.isHost = amHost;
        this.renderFromState();
        if (amHost) {
          this.vibrate([40, 60, 40]);
          if (this.els.lcdStatusMsg) {
            this.els.lcdStatusMsg.textContent = 'YOU ARE NOW ROOM HOST';
          }
        }
        break;
      }

      case 'PHOTO_MODE_START': {
        if (msg.playerId === this.playerId) {
          this.state.missionMode = 'PHOTO';
          this.renderFromState();
          this.vibrate(30);
        }
        break;
      }

      case 'SAMPLE_MODE_START': {
        if (msg.playerId === this.playerId) {
          this.state.missionMode = 'SAMPLE';
          this.renderFromState();
          this.vibrate(30);
        }
        break;
      }

      case 'CAPTURE_PHOTO': {
        if (msg.playerId === this.playerId) {
          this.vibrate(80);
          this.state.missionMode = 'DRIVE';
          this.renderFromState();
        }
        break;
      }

      case 'COLLECT_SAMPLE': {
        if (msg.playerId === this.playerId) {
          this.vibrate(100);
          this.state.missionMode = 'DRIVE';
          this.renderFromState();
        }
        break;
      }

      case 'EXIT_MODES': {
        if (msg.playerNumber === this.playerNumber) {
          this.state.missionMode = 'DRIVE';
          this.renderFromState();
        }
        break;
      }

      case 'SCORE_UPDATE': {
        const myData = (players || []).find(p => p.id === this.playerId);
        if (myData) {
          this.state.score = myData.score;
          this.state.rank = myData.rank;
          this.renderFromState();
        }
        break;
      }

      case 'GAME_STATE_PAUSE': {
        this.state.view = 'PAUSED';
        this.renderFromState();
        this.vibrate(40);
        break;
      }

      case 'GAME_STATE_RESUME': {
        this.state.view = 'MISSION_CONTROL';
        this.renderFromState();
        this.vibrate(40);
        break;
      }

      case 'MISSION_COMPLETE': {
        const won = msg.players?.find(p=>p.id===this.playerId)?.completed || msg.winnerPlayerNumber === this.playerNumber;
        this.state.view = 'RESULTS';
        if (this.els.resultHeadline) {
          this.els.resultHeadline.textContent = won ? 'YOU WIN!' : 'PLAYER ' + msg.winnerPlayerNumber + ' WINS';
          this.els.resultHeadline.style.color = won ? '#ffc857' : '#f7f9ff';
        }
        this.renderFromState();
        this.vibrate(won ? [100, 50, 100, 50, 150] : [80, 80]);
        break;
      }

      case 'ERROR': {
        if (this.els.authErrorMsg) {
          this.els.authErrorMsg.textContent = msg.message || 'Error occurred';
        }
        if (msg.code === 'ROOM_NOT_FOUND'||msg.code==='ROOM_FULL') {
          this.showView('JOIN');
        }
        this.vibrate([40, 40]);
        break;
      }
    }
  }

  setConnectionIndicator(status) {
    if (!this.els.connectionLed) return;
    if (status === 'ONLINE') {
      this.els.connectionLed.style.backgroundColor = '#35d07f';
      this.els.connectionLed.style.boxShadow = '0 0 8px rgba(53, 208, 127, 0.8)';
      if (this.els.connectionLabel) {
        this.els.connectionLabel.textContent = 'ONLINE';
        this.els.connectionLabel.style.color = '#35d07f';
      }
      if (this.els.sigVal && (this.els.sigVal.textContent === 'OFFLINE' || this.els.sigVal.textContent === '--')) {
        this.els.sigVal.textContent = 'LIVE';
        this.els.sigVal.className = 'telem-val-cyan';
      }
    } else if (status === 'CONNECTING') {
      this.els.connectionLed.style.backgroundColor = '#ffc857';
      this.els.connectionLed.style.boxShadow = '0 0 8px rgba(255, 200, 87, 0.8)';
      if (this.els.connectionLabel) {
        this.els.connectionLabel.textContent = 'LINKING';
        this.els.connectionLabel.style.color = '#ffc857';
      }
    } else {
      this.els.connectionLed.style.backgroundColor = '#ef4444';
      this.els.connectionLed.style.boxShadow = '0 0 8px rgba(239, 68, 68, 0.8)';
      if (this.els.connectionLabel) {
        this.els.connectionLabel.textContent = 'OFFLINE';
        this.els.connectionLabel.style.color = '#ef4444';
      }
      if (this.els.sigVal) {
        this.els.sigVal.textContent = 'OFFLINE';
        this.els.sigVal.className = 'telem-val-red';
      }
    }
  }

  vibrate(pattern) {
    if(document.querySelector('#haptics')?.checked===false)return;
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch (e) {}
    }
  }

  // =========================================================
  // DOM EVENT LISTENERS
  // =========================================================
  bindEvents() {
    // 1. Join Form & Color Swatches
    if (this.els.authForm) {
      this.els.authForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const room = this.els.roomcodeInput.value.toUpperCase().trim();
        const name = this.els.usernameInput.value.trim();

        if (!room || room.length !== 4) {
          if (this.els.authErrorMsg) this.els.authErrorMsg.textContent = 'ENTER 4-CHARACTER ROOM CODE';
          return;
        }
        if (!name) {
          if (this.els.authErrorMsg) this.els.authErrorMsg.textContent = 'ENTER PILOT CODENAME';
          return;
        }

        this.connectToRoom(room, name);
      });
    }

    // Force Horizontal Toggle Button (for portrait orientation override)
    const btnForceHoriz = document.getElementById('btn-force-horizontal');
    if (btnForceHoriz) {
      btnForceHoriz.addEventListener('click', (e) => {
        e.preventDefault();
        document.body.classList.toggle('force-horizontal');
        this.vibrate(25);
      });
    }

    this.els.colorSwatches.forEach(swatch => {
      swatch.addEventListener('click', () => {
        this.els.colorSwatches.forEach(s => s.classList.remove('selected'));
        swatch.classList.add('selected');
        const color = swatch.dataset.color;
        this.vibrate(20);
        this.setState({ color });
      });
    });

    // 2. Lobby Ready Toggle
    if (this.els.btnToggleReady) {
      this.els.btnToggleReady.addEventListener('click', (e) => {
        e.preventDefault();
        this.vibrate(30);
        this.setState({ isReady: !this.state.isReady });
      });
    }

    // Controller Profile Settings Modal (For both Player 1 and Player 2 in lobby)
    if (this.els.btnCtrlProfileSettings) {
      this.els.btnCtrlProfileSettings.addEventListener('click', (e) => {
        e.preventDefault();
        this.tempSelectedAvatarId = this.state.avatarId || this.avatarId;
        if (this.els.ctrlProfileNameInput) {
          this.els.ctrlProfileNameInput.value = this.state.playerName || this.playerName || '';
        }
        this.renderAvatarPickers();
        if (this.els.ctrlProfileModal) {
          this.els.ctrlProfileModal.classList.remove('hidden');
        }
        this.vibrate(25);
      });
    }

    const closeProfileModal = () => {
      if (this.els.ctrlProfileModal) {
        this.els.ctrlProfileModal.classList.add('hidden');
      }
    };

    if (this.els.ctrlProfileCloseBtn) {
      this.els.ctrlProfileCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeProfileModal();
      });
    }

    if (this.els.ctrlProfileCancelBtn) {
      this.els.ctrlProfileCancelBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeProfileModal();
      });
    }

    if (this.els.ctrlProfileSaveBtn) {
      this.els.ctrlProfileSaveBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const newName = (this.els.ctrlProfileNameInput?.value || '').toUpperCase().trim();
        if (newName) {
          this.playerName = newName;
          this.state.playerName = newName;
          try { localStorage.setItem('in_the_outer_player_name', newName); } catch (_) {}
        }
        if (this.tempSelectedAvatarId) {
          this.avatarId = this.tempSelectedAvatarId;
          this.avatarUrl = `/avatars/${this.avatarId}.png`;
          this.state.avatarId = this.avatarId;
          this.state.avatarUrl = this.avatarUrl;
          try { localStorage.setItem('in_the_outer_avatar_id', this.avatarId); } catch (_) {}
        }

        closeProfileModal();
        this.renderFromState();
        this.vibrate(40);

        // Transmit updated profile to server & room
        this.send({
          type: 'PROFILE_UPDATE',
          roomId: this.roomId,
          userId: this.playerId,
          profile: {
            name: this.state.playerName,
            avatarId: this.state.avatarId,
            avatarUrl: this.state.avatarUrl
          }
        });
        this.send({
          type: 'SET_STATE',
          roomId: this.roomId,
          playerId: this.playerId,
          state: {
            playerName: this.state.playerName,
            avatarId: this.state.avatarId,
            avatarUrl: this.state.avatarUrl
          }
        });
      });
    }

    // 3. Host Remote Launch Controls
    if (this.els.btnHostLaunchMars) {
      this.els.btnHostLaunchMars.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.state.isHost) return;
        this.vibrate(40);
        this.send({
          type: 'MASTER_NAVIGATE',
          roomId: this.roomId,
          playerId: this.playerId,
          payload: { action: 'LAUNCH_MARS' }
        });
        // The screen starts both drivers together once the room is ready.
      });
    }

    if (this.els.btnHostNavMissions) {
      this.els.btnHostNavMissions.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.state.isHost) return;
        this.vibrate(30);
        this.send({
          type: 'MASTER_NAVIGATE',
          roomId: this.roomId,
          playerId: this.playerId,
          payload: { action: 'OPEN_MISSIONS' }
        });
      });
    }

    if (this.els.btnHostNavHome) {
      this.els.btnHostNavHome.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.state.isHost) return;
        this.vibrate(30);
        this.send({
          type: 'MASTER_NAVIGATE',
          roomId: this.roomId,
          playerId: this.playerId,
          payload: { action: 'NAV_HOME' }
        });
      });
    }

    // 4. Hardware Pause Controls (Host only if on controller)
    const handlePauseToggle = (e) => {
      e.preventDefault();
      if (this.pauseDebounce) return;
      this.pauseDebounce = true;
      setTimeout(() => { this.pauseDebounce = false; }, 350);

      if (!this.state.isHost) {
        this.vibrate(50);
        if (this.els.lcdStatusMsg) {
          this.els.lcdStatusMsg.textContent = 'ONLY HOST CAN PAUSE MISSION';
        }
        return;
      }
      this.vibrate(30);
      this.send({
        type: this.state.view === 'PAUSED' ? 'GAME_STATE_RESUME' : 'GAME_STATE_PAUSE',
        roomId: this.roomId,
        playerId: this.playerId
      });
    };

    if (this.els.btnHardwarePause) {
      this.els.btnHardwarePause.addEventListener('pointerdown', handlePauseToggle, { passive: false });
      this.els.btnHardwarePause.addEventListener('click', (e) => e.preventDefault());
    }
    if (this.els.btnPauseResume) {
      this.els.btnPauseResume.addEventListener('pointerdown', handlePauseToggle, { passive: false });
      this.els.btnPauseResume.addEventListener('click', (e) => e.preventDefault());
    }
    if (this.els.btnPauseExit) {
      this.els.btnPauseExit.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.state.isHost) return;
        this.vibrate(30);
        this.send({
          type: 'SET_CONTROLLERS_VIEW',
          roomId: this.roomId,
          view: 'LOBBY'
        });
        this.send({
          type: 'MASTER_NAVIGATE',
          roomId: this.roomId,
          playerId: this.playerId,
          payload: { action: 'OPEN_MISSIONS' }
        });
      });
    }

    // 5. Tactile Gamepad Inputs (D-Pad Surface with Pointer Capture)
    if (this.els.dpadCross) {
      const dpad = this.els.dpadCross;

      const onDpadDown = (e) => {
        e.preventDefault();
        this.dpadPointerId = e.pointerId;
        try {
          dpad.setPointerCapture(e.pointerId);
        } catch (_) {}

        this.vibrate(20);
        const dirs = this.calculateDirection(e.clientX, e.clientY);
        if (dirs.size === 0 && e.target) {
          const btn = e.target.closest('.dpad-tile, .dpad-btn');
          if (btn && btn.dataset.dir) dirs.add(btn.dataset.dir);
        }
        this.updateActiveDirections(dirs);
        this.startDpadStream();
      };

      const onDpadMove = (e) => {
        if (this.dpadPointerId !== null && e.pointerId === this.dpadPointerId) {
          e.preventDefault();
          const dirs = this.calculateDirection(e.clientX, e.clientY);
          this.updateActiveDirections(dirs);
        }
      };

      const onDpadUp = (e) => {
        if (this.dpadPointerId !== null && e.pointerId === this.dpadPointerId) {
          e.preventDefault();
          try {
            dpad.releasePointerCapture(e.pointerId);
          } catch (_) {}
          this.clearAllDirections();
        }
      };

      dpad.addEventListener('pointerdown', onDpadDown, { passive: false });
      dpad.addEventListener('pointermove', onDpadMove, { passive: false });
      dpad.addEventListener('pointerup', onDpadUp, { passive: false });
      dpad.addEventListener('pointercancel', onDpadUp, { passive: false });
    }

    // Safety: Global release triggers to prevent stuck buttons
    window.addEventListener('pointerup', (event) => {
      if (this.dpadPointerId === event.pointerId) this.clearAllDirections();
    });
    window.addEventListener('blur', () => this.clearAllDirections());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearAllDirections();
    });

    const bindActionBtn = (btn, actionFn) => {
      if (!btn) return;
      let lastTrigger = 0;
      const trigger = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const now = Date.now();
        if (now - lastTrigger < 300) return;
        lastTrigger = now;
        actionFn();
      };
      btn.addEventListener('pointerdown', trigger, { passive: false });
      btn.addEventListener('click', (e) => {
        if(e.detail===0)return trigger(e);
        e.preventDefault();e.stopPropagation();
      });
    };

    // 6. Action Button A (Photo Mode Toggle)
    bindActionBtn(this.els.btnA, () => {
      this.vibrate(25);
      if (this.els.btnA) {
        this.els.btnA.classList.add('pressed');
        setTimeout(() => this.els.btnA.classList.remove('pressed'), 120);
      }

      if (this.state.missionMode === 'PHOTO') {
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.state.missionMode = 'DRIVE';
      } else {
        this.send({ type: 'PHOTO_MODE_START', roomId: this.roomId, playerId: this.playerId });
        this.state.missionMode = 'PHOTO';
      }
      this.renderFromState();
    });

    // 7. Action Button B (Sample Mode Toggle)
    bindActionBtn(this.els.btnB, () => {
      this.vibrate(25);
      if (this.els.btnB) {
        this.els.btnB.classList.add('pressed');
        setTimeout(() => this.els.btnB.classList.remove('pressed'), 120);
      }

      if (this.state.missionMode === 'SAMPLE') {
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.state.missionMode = 'DRIVE';
      } else {
        this.send({ type: 'SAMPLE_MODE_START', roomId: this.roomId, playerId: this.playerId });
        this.state.missionMode = 'SAMPLE';
      }
      this.renderFromState();
    });

    // 8. Action Button C (Confirm / Capture / Sample)
    bindActionBtn(this.els.btnC, () => {
      this.vibrate(35);
      if (this.els.btnC) {
        this.els.btnC.classList.add('pressed');
        setTimeout(() => this.els.btnC.classList.remove('pressed'), 120);
      }

      if (this.isActionDebouncing) return;

      if (this.state.missionMode === 'PHOTO') {
        this.isActionDebouncing = true;
        this.send({ type: 'CAPTURE_PHOTO', roomId: this.roomId, playerId: this.playerId });
        setTimeout(() => { this.isActionDebouncing = false; }, 800);
      } else if (this.state.missionMode === 'SAMPLE') {
        this.isActionDebouncing = true;
        this.send({ type: 'COLLECT_SAMPLE', roomId: this.roomId, playerId: this.playerId, payload: { inRange: true } });
        setTimeout(() => { this.isActionDebouncing = false; }, 800);
      } else {
        if (this.els.lcdStatusMsg) {
          this.els.lcdStatusMsg.textContent = 'SCANNING MARTIAN TERRAIN...';
        }
      }
    });

    // 9. Results View Return to Lobby
    if (this.els.btnResultReturn) {
      this.els.btnResultReturn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.vibrate(30);
        this.clearAllDirections();
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.sendRoverStop();
        this.setState({ view: 'LOBBY', isReady: false });
      });
      this.els.btnResultReturn.addEventListener('click', (e) => e.preventDefault());
    }

    // 10. Handheld Back Button to Lobby
    if (this.els.btnCtrlBack) {
      this.els.btnCtrlBack.addEventListener('click', (e) => {
        e.preventDefault();
        this.vibrate(30);
        this.clearAllDirections();
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.sendRoverStop();
        this.setState({ view: 'LOBBY', isReady: false });
      });
    }

    // 11. Hardware / Browser popstate navigation safeguard
    window.addEventListener('popstate', () => {
      if (this.state.view === 'MISSION_CONTROL' || this.state.view === 'PAUSED' || this.state.view === 'RESULTS') {
        this.clearAllDirections();
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.sendRoverStop();
        this.setState({ view: 'LOBBY', isReady: false });
      }
    });
  }

  calculateDirection(clientX, clientY) {
    if (!this.els.dpadCross) return new Set();
    const rect = this.els.dpadCross.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    // Deadzone: center 12% radius
    if (dist < rect.width * (.22-Number(document.querySelector('#sensitivity').value)*.0015)) {
      return new Set();
    }

    const dirs = new Set();
    const angle = Math.atan2(dy, dx) * 180 / Math.PI; // -180 to 180

    // 8-way directional mapping
    if (angle >= -112.5 && angle <= -67.5) {
      dirs.add('up');
    } else if (angle > -67.5 && angle < -22.5) {
      dirs.add('up');
      dirs.add('right');
    } else if (angle >= -22.5 && angle <= 22.5) {
      dirs.add('right');
    } else if (angle > 22.5 && angle < 67.5) {
      dirs.add('down');
      dirs.add('right');
    } else if (angle >= 67.5 && angle <= 112.5) {
      dirs.add('down');
    } else if (angle > 112.5 && angle < 157.5) {
      dirs.add('down');
      dirs.add('left');
    } else if (angle >= -157.5 && angle < -112.5) {
      dirs.add('up');
      dirs.add('left');
    } else {
      dirs.add('left');
    }

    return dirs;
  }

  updateActiveDirections(newDirs) {
    const areSetsEqual = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
    if (areSetsEqual(this.activeDirections, newDirs)) {
      return;
    }

    this.activeDirections = new Set(newDirs);

    // Update D-Pad visual states
    const btns = (this.els.dpadButtons && this.els.dpadButtons.length > 0)
      ? this.els.dpadButtons
      : document.querySelectorAll('.dpad-tile, .dpad-btn');
    if (btns) {
      btns.forEach(btn => {
        const d = btn.dataset.dir;
        btn.classList.toggle('pressed', this.activeDirections.has(d));
      });
    }

    if (this.activeDirections.size > 0) {
      // Auto-exit photo/sample mode when moving
      if (this.state.missionMode !== 'DRIVE') {
        this.send({ type: 'EXIT_MODES', roomId: this.roomId, playerId: this.playerId });
        this.state.missionMode = 'DRIVE';
        this.renderFromState();
      }
      this.sendRoverMoveState();
    } else {
      this.sendRoverStop();
    }
  }

  startDpadStream() {
    if (this.dpadStreamTimer) clearInterval(this.dpadStreamTimer);
    this.dpadStreamTimer = setInterval(() => {
      if (this.activeDirections.size > 0) {
        this.sendRoverMoveState();
      } else {
        this.clearAllDirections();
      }
    }, 100);
  }

  clearAllDirections() {
    if (this.dpadStreamTimer) {
      clearInterval(this.dpadStreamTimer);
      this.dpadStreamTimer = null;
    }
    this.dpadPointerId = null;
    if (this.activeDirections.size > 0) {
      this.activeDirections.clear();
      const btns = (this.els.dpadButtons && this.els.dpadButtons.length > 0)
        ? this.els.dpadButtons
        : document.querySelectorAll('.dpad-tile, .dpad-btn');
      if (btns) {
        btns.forEach(btn => btn.classList.remove('pressed'));
      }
      this.sendRoverStop();
    }
  }

  sendRoverMoveState() {
    const keys = {
      boost:!!this.boost,
      forward: this.activeDirections.has('up'),
      backward: this.activeDirections.has('down'),
      left: this.activeDirections.has('left'),
      right: this.activeDirections.has('right')
    };

    // Primary: full state sync
    this.send({
      type: 'ROVER_MOVE_STATE',
      ...(this.frontier&&this.driverView?{match:this.frontier.match,sequence:this.driverView.prediction.send(keys)}:{}),
      roomId: this.roomId,
      playerId: this.playerId,
      payload: {keys}
    });

  }

  sendRoverStop() {
    this.send({
      type: 'ROVER_STOP',
      ...(this.frontier&&this.driverView?{match:this.frontier.match,sequence:this.driverView.prediction.send({})}:{}),
      roomId: this.roomId,
      playerId: this.playerId
    });

  }

  sendRoverMove(direction, active) {
    this.send({
      type: 'ROVER_MOVE',
      roomId: this.roomId,
      playerId: this.playerId,
      payload: { direction, active }
    });
  }
}

// Instantiate on DOM load or immediately if document is already ready
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    window.ctrl = new PhoneController();
  });
} else {
  window.ctrl = new PhoneController();
}
