// =========================================================
// IN THE OUTER // BIG SCREEN MULTIPLAYER MANAGER
// Manages Big Screen room lifecycle, replicated state mirror,
// AirConsole Host authority, and controller input dispatch.
// =========================================================

import QRCode from 'qrcode';
import { GameStateInstance } from '../managers/GameStateManager.js';
import { MarsRoverMissionInstance } from '../missions/MarsRoverMission.js';
import { AudioInstance } from '../managers/AudioManager.js';
import { UIInstance } from '../ui/UIManager.js';
import { Icons } from '../ui/Icons.js';
import { ProfileInstance } from '../managers/ProfileManager.js';

class MultiplayerManager {
  constructor() {
    this.ws = null;
    this.roomId = null;
    this.controllerUrl = null;
    this.players = [];
    this.masterPlayerId = null;

    // AirConsole Replicated State Mirror
    this.stateMirror = {
      players: {}, // deviceId -> state
      screen: {
        view: 'LANDING',
        activeMission: null,
        isPaused: false,
        activePlayerCount: 2
      },
      room: {}
    };

    this.onRoomReady = null;
    this.onPlayersUpdated = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
  }

  init() {
    this.connectWebSocket();
    this.setupLobbyListeners();
  }

  setupLobbyListeners() {
    // URL copy button
    const copyBtn = document.getElementById('btn-lobby-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (!this.controllerUrl) return;
        try {
          navigator.clipboard.writeText(this.controllerUrl);
          const copyText = document.getElementById('lobby-copy-text');
          if (copyText) {
            copyText.textContent = 'COPIED!';
            setTimeout(() => {
              copyText.textContent = 'COPY';
            }, 2000);
          }
          AudioInstance.playClick();
        } catch (e) {
          console.warn('[MultiplayerManager] Copy failed:', e);
        }
      });
    }

    // Top navigation buttons
    const backNav = document.getElementById('btn-lobby-back-nav');
    if (backNav) {
      backNav.addEventListener('click', () => {
        AudioInstance.playClick();
        GameStateInstance.changeState('LANDING');
      });
    }

    const exitNav = document.getElementById('btn-lobby-exit-nav');
    if (exitNav) {
      exitNav.addEventListener('click', () => {
        AudioInstance.playClick();
        GameStateInstance.changeState('LANDING');
      });
    }

    // Enlarged QR modal trigger & inside [X] close button
    const qrBox = document.querySelector('.qr-bracket-box');
    const qrModal = document.getElementById('qr-enlarged-modal');
    const qrCloseBtn = document.getElementById('btn-qr-enlarged-close');
    const qrEnlargedCanvas = document.getElementById('qr-enlarged-canvas');
    const qrEnlargedRoom = document.getElementById('qr-enlarged-room-code');

    const openEnlargedQR = () => {
      if (!qrModal) return;
      if (qrEnlargedRoom) qrEnlargedRoom.textContent = this.roomId || '----';
      if (qrEnlargedCanvas && this.controllerUrl) {
        QRCode.toCanvas(qrEnlargedCanvas, this.controllerUrl, {
          width: 240,
          margin: 1,
          color: { dark: '#030712', light: '#ffffff' }
        }, (err) => {
          if (err) console.warn('[MultiplayerManager] Enlarged QR rendering error:', err);
        });
      }
      qrModal.classList.add('active');
      qrModal.setAttribute('aria-hidden', 'false');
      qrCloseBtn?.focus();
      AudioInstance.playClick();
    };

    const closeEnlargedQR = () => {
      if (!qrModal) return;
      qrModal.classList.remove('active');
      qrModal.setAttribute('aria-hidden', 'true');
      qrBox?.focus();
      AudioInstance.playClick();
    };

    if (qrBox) {
      qrBox.tabIndex=0;
      qrBox.setAttribute('role','button');
      qrBox.setAttribute('aria-label','Enlarge room QR code');
      qrBox.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openEnlargedQR()}};
      qrModal?.addEventListener('keydown',e=>{
        if(e.key==='Escape')closeEnlargedQR();
        if(e.key==='Tab'){e.preventDefault();qrCloseBtn?.focus()}
      });
      qrBox.style.cursor = 'pointer';
      qrBox.setAttribute('title', 'Click to enlarge QR code');
      qrBox.addEventListener('click', openEnlargedQR);
    }
    if (qrCloseBtn) qrCloseBtn.addEventListener('click', closeEnlargedQR);
    if (qrModal) {
      qrModal.addEventListener('click', (e) => {
        if (e.target === qrModal) closeEnlargedQR();
      });
    }
  }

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

  connectWebSocket() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const wsUrl = this.getWebSocketUrl();

    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {}
    }

    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      console.log('[MultiplayerManager] Connected to backend WebSocket:', wsUrl);
      this.reconnectAttempts = 0;
      this.startHeartbeat();

      if (this.roomId) {
        // Reconnect to existing room on reconnect
        this.send({ type: 'ROOM_RECONNECT', secret:this.secret, roomId: this.roomId });
      } else {
        // Request room creation
        this.send({ type: 'ROOM_CREATE' });
      }
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'PONG') return;
        this.handleMessage(msg);
      } catch (err) {
        console.error('[MultiplayerManager] Message parse error:', err);
      }
    };

    this.ws.onclose = () => {
      MarsRoverMissionInstance.voice?.dispose();
      this.stopHeartbeat();
      const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
      this.reconnectAttempts++;
      console.warn(`[MultiplayerManager] WebSocket disconnected. Retrying in ${(delay / 1000).toFixed(1)}s...`);
      this.reconnectTimer = setTimeout(() => this.connectWebSocket(), delay);
    };

    this.ws.onerror = (err) => {
      console.error('[MultiplayerManager] WebSocket error:', err);
    };
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'PING' });
      }
    }, 20000);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  handleMessage(msg) {
    const { type, roomId, player, room, action, target } = msg;
    if(type==='TEAM_VOICE'&&msg.match===this.match)return MarsRoverMissionInstance.voice?.receive(msg);
    if(type==='FRONTIER'){
      if(GameStateInstance.currentState==='MARS_ROVER'&&this.match===msg.match){
        MarsRoverMissionInstance.receiveRound(msg);
      }
      return;
    }

    if (['ROVER_MOVE','ROVER_STOP','ROVER_MOVE_STATE','PHOTO_MODE_START','SAMPLE_MODE_START','CAPTURE_PHOTO','COLLECT_SAMPLE','EXIT_MODES'].includes(type) &&
        (!GameStateInstance.isMultiplayer || GameStateInstance.currentState !== 'MARS_ROVER')) return;
    switch (type) {
      case 'CONTROLLERS_VIEW_CHANGED':
        if(msg.view==='MISSION_CONTROL' && msg.missionId==='MARS_ROVER' && GameStateInstance.currentState==='LOBBY') {
          this.match=msg.room.match;
          this.mode=msg.room.mode;
          this.updateRoomState(msg.room);
          GameStateInstance.changeState('MARS_ROVER');
        }
        break;
      case 'LOCK_CHANGED':this.locked=msg.locked;this.updateLobbyUI();break;
      case 'ROOM_SYNC':
        this.updateRoomState(room);
        break;
      case 'ROOM_CREATED': {
        this.secret=msg.secret;
        this.roomId = roomId;
        // Prioritize explicit frontend URL or current web host origin (when not on localhost)
        const envFrontend = import.meta.env.VITE_FRONTEND_URL;
        const isHostedDomain = window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
        const baseOrigin = envFrontend || (isHostedDomain ? window.location.origin : null);

        this.controllerUrl = baseOrigin
          ? `${baseOrigin.replace(/\/$/, '')}/controller?room=${roomId}`
          : (msg.controllerUrl || `${window.location.origin}/controller?room=${roomId}`);

        console.log(`[MultiplayerManager] Room Active: Code ${roomId}, Controller URL: ${this.controllerUrl}`);
        if (GameStateInstance.currentState === 'LOBBY') this.setControllersView('LOBBY');
        this.updateLobbyUI();
        if (this.onRoomReady) this.onRoomReady(roomId, this.controllerUrl);
        break;
      }

      // AirConsole Replicated State Snapshot
      case 'SYNC_FULL_STATE': {
        if (msg.devices) {
          msg.devices.forEach(d => {
            this.stateMirror.players[d.id] = d.state || {};
          });
        }
        if (msg.screenState) {
          this.stateMirror.screen = msg.screenState;
        }
        this.masterPlayerId = msg.masterPlayerId;
        this.updateLobbyUI();
        break;
      }

      // AirConsole Device State Diff Broadcast
      case 'DEVICE_STATE_CHANGE': {
        const dId = msg.deviceId;
        if (dId) {
          this.stateMirror.players[dId] = {
            ...(this.stateMirror.players[dId] || {}),
            ...msg.state
          };
          // Also sync into this.players array
          const p = this.players.find(x => x.id === dId);
          if (p) {
            p.state = this.stateMirror.players[dId];
            if (typeof msg.state.connected === 'boolean') p.connected = msg.state.connected;
            if (msg.state.color) p.color = msg.state.color;
            if (msg.state.playerName) p.name = msg.state.playerName;
          }
          this.updateLobbyUI();
        }
        break;
      }

      case 'ACTIVE_PLAYERS_CHANGED': {
        this.stateMirror.screen.activePlayerCount = msg.activePlayerCount;
        this.players = msg.players || this.players;
        this.updateLobbyUI();
        break;
      }

      case 'PLAYER_JOINED':
      case 'PLAYER_RECONNECTED': {
        console.log(`[MultiplayerManager] Player ${type}:`, player);
        this.updateRoomState(room);
        try {
          AudioInstance.playBeep();
        } catch (e) {}
        break;
      }

      case 'PLAYER_PROFILE_UPDATED': {
        const { playerId, profile } = msg;
        const pl = this.players.find(p => p.id === playerId);
        if (pl && profile) {
          pl.name = profile.name;
          pl.avatarId = profile.avatarId;
          pl.avatarUrl = profile.avatarUrl;
          if (pl.state) {
            pl.state.playerName = profile.name;
            pl.state.avatarId = profile.avatarId;
            pl.state.avatarUrl = profile.avatarUrl;
          }
        }
        this.updateLobbyUI();

        break;
      }

      case 'PLAYER_LEFT': {
        console.log(`[MultiplayerManager] Player left:`, msg.playerId);
        this.updateRoomState(room);
        break;
      }

      case 'MASTER_TRANSFERRED': {
        console.log(`[MultiplayerManager] Host transferred to:`, msg.masterPlayerName);
        this.masterPlayerId = msg.masterPlayerId;
        this.players = msg.players || this.players;
        this.updateLobbyUI();
        break;
      }

      case 'MASTER_NAVIGATE': {
        const action = msg.action || msg.payload?.action;
        const target = msg.target || msg.payload?.target;
        console.log(`[MultiplayerManager] Executing Master navigation: ${action} -> ${target}`);
        this.executeMasterNavigation(action, target);
        break;
      }

      // Mars Rover inputs from phone controllers
      case 'ROVER_MOVE': {
        MarsRoverMissionInstance.handleRemoteMove(msg.playerNumber, msg.direction, msg.active);
        break;
      }

      case 'ROVER_STOP': {
        MarsRoverMissionInstance.handleRemoteStop(msg.playerNumber);
        break;
      }

      case 'ROVER_MOVE_STATE': {
        MarsRoverMissionInstance.handleRemoteMoveState(msg.playerNumber, msg.keys);
        break;
      }

      case 'PHOTO_MODE_START': {
        MarsRoverMissionInstance.handleRemotePhotoMode(msg.playerNumber);
        break;
      }

      case 'SAMPLE_MODE_START': {
        MarsRoverMissionInstance.handleRemoteSampleMode(msg.playerNumber);
        break;
      }

      case 'CAPTURE_PHOTO': {
        MarsRoverMissionInstance.handleRemoteCapturePhoto(msg.playerNumber);
        break;
      }

      case 'COLLECT_SAMPLE': {
        MarsRoverMissionInstance.handleRemoteCollectSample(msg.playerNumber);
        break;
      }

      case 'EXIT_MODES': {
        MarsRoverMissionInstance.handleRemoteExitModes(msg.playerNumber);
        break;
      }

      case 'GAME_STATE_PAUSE': {
        console.log('[MultiplayerManager] Received simulation pause');
        MarsRoverMissionInstance.setPaused(true);
        UIInstance.toggleModal('mars-pause-modal', true);
        break;
      }

      case 'GAME_STATE_RESUME': {
        console.log('[MultiplayerManager] Received simulation resume');
        MarsRoverMissionInstance.setPaused(false);
        UIInstance.toggleModal('mars-pause-modal', false);
        break;
      }
    }
  }

  updateRoomState(room) {
    if (!room) return;
    this.roomId = room.roomId;
    this.masterPlayerId = room.masterPlayerId;
    this.locked=room.locked;
    this.players = room.players || [];

    // Mirror each player's state
    this.players.forEach(p => {
      if (p.state) {
        this.stateMirror.players[p.id] = p.state;
      }
    });

    this.updateLobbyUI();

    // Notify Mars Rover mission of player count change


    if (this.onPlayersUpdated) {
      this.onPlayersUpdated(this.players);
    }
  }

  get isMaster() {
    return true; // The Big Screen has master launch authority
  }

  get localDriver() {
    return window.__screenSelectionMode === 'this_device';
  }

  get capacity() {
    return Number(document.querySelector('#race-format')?.value.slice(0,1)) || 2;
  }

  get alpha() {
    return document.querySelector('#race-format')?.value.slice(1) || '';
  }

  get ready() {
    return this.drivers.length===this.capacity && this.drivers.every(p=>p.isMaster || p.state?.isReady);
  }

  get drivers() {
    const drivers = this.players.filter(p => p.connected !== false && p.playerNumber <= this.capacity && (!this.localDriver || p.playerNumber > 1));
    if (this.localDriver) {
      const profile = ProfileInstance.getProfile();
      drivers.unshift({playerNumber:1, name:profile?.name || 'Local driver',avatarUrl:profile?.avatarUrl, connected:true, state:{isReady:true}});
    }
    return drivers.sort((a,b) => a.playerNumber - b.playerNumber);
  }

  startRace() {
    if (GameStateInstance.currentState !== 'LOBBY' || !this.ready) return;
    GameStateInstance.isMultiplayer = true;
    this.setControllersView('MISSION_CONTROL','MARS_ROVER');

  }

  updateLobbyUI() {
    // 1. Room Code Banner & URL
    const codeEl = document.getElementById('lobby-room-code');
    if (codeEl) codeEl.textContent = this.roomId || '----';

    const topRoomBadge = document.getElementById('top-room-badge');
    if (topRoomBadge) {
      topRoomBadge.textContent = `ROOM: ${this.roomId || '----'} | PLAYERS: ${this.players.length}`;
    }

    const joinUrlEl = document.getElementById('lobby-join-url');
    if (joinUrlEl && this.controllerUrl) {
      joinUrlEl.textContent = this.controllerUrl;
      joinUrlEl.href = this.controllerUrl;
    }

    // Render dynamic QR code on crisp light backing
    const qrCanvas = document.getElementById('lobby-qr-canvas');
    if (qrCanvas && this.controllerUrl) {
      QRCode.toCanvas(qrCanvas, this.controllerUrl, {
        width: 180,
        margin: 1,
        color: {
          dark: '#030712',
          light: '#ffffff'
        }
      }, (err) => {
        if (err) console.warn('[MultiplayerManager] QR rendering error:', err);
      });
    }

    // 2. Map players into the 4-Player + Spectators Strip
    const [hostPlayer,player2,player3,player4] = this.drivers;
    for (let i=2;i<=4;i++) document.getElementById('lobby-card-p'+i)?.style.setProperty('display',i>this.capacity?'none':'flex','important');

    // Update Player 1 (Host) Card
    const p1NameEl = document.getElementById('lobby-p1-name');
    const p1StatusEl = document.getElementById('lobby-p1-status');
    const p1AvatarImg = document.getElementById('lobby-p1-avatar-img');
    const p1DotEl = document.getElementById('lobby-p1-dot');

    if (hostPlayer) {
      const p1State = this.stateMirror.players[hostPlayer.id] || hostPlayer.state || {};
      const isReady = !!p1State.isReady;
      if (p1NameEl) p1NameEl.textContent = hostPlayer.name || 'PILOT 01';
      if (p1AvatarImg) {
        p1AvatarImg.src = hostPlayer.avatarUrl || '/avatars/astronaut_01.png';
      }
      if (p1StatusEl) {
        p1StatusEl.textContent = hostPlayer.connected ? (isReady ? 'SYSTEM READY' : 'CONTROLLER CONNECTED') : 'RECONNECTING...';
        p1StatusEl.style.color = hostPlayer.connected ? (isReady ? '#10b981' : '#38bdf8') : '#f59e0b';
      }
      if (p1DotEl) {
        p1DotEl.className = `avatar-dot ${hostPlayer.connected ? (isReady ? 'online' : 'ready') : 'waiting'}`;
      }
    } else {
      const localProfile = ProfileInstance.getProfile();
      if (p1NameEl) p1NameEl.textContent = localProfile ? localProfile.name.toUpperCase() : 'HOST PILOT';
      if (p1AvatarImg) {
        p1AvatarImg.src = (localProfile && localProfile.avatarUrl) ? localProfile.avatarUrl : '/avatars/astronaut_01.png';
      }
      if (p1StatusEl) {
        p1StatusEl.textContent = 'SCAN QR CODE OR CONNECT SECONDARY';
        p1StatusEl.style.color = '#64748b';
      }
      if (p1DotEl) {
        p1DotEl.className = 'avatar-dot ready';
      }
    }

    // Helper for rendering non-host player slots (P2, P3, P4)
    const updatePlayerSlot = (prefix, playerObj, defaultName, defaultAvatar, badgeClass) => {
      const card = document.getElementById(`lobby-card-${prefix}`);
      const nameEl = document.getElementById(`lobby-${prefix}-name`);
      const badgeEl = document.getElementById(`lobby-${prefix}-badge`);
      const statusEl = document.getElementById(`lobby-${prefix}-status`);
      const dotEl = document.getElementById(`lobby-${prefix}-dot`);
      const avatarImg = document.getElementById(`lobby-${prefix}-avatar-img`);

      if (playerObj) {
        const pState = this.stateMirror.players[playerObj.id] || playerObj.state || {};
        const isReady = !!pState.isReady;

        if (card) {
          card.classList.remove('waiting');
          card.classList.add('active');
        }
        if (nameEl) nameEl.textContent = playerObj.name || defaultName;
        if (avatarImg) {
          avatarImg.src = playerObj.avatarUrl || defaultAvatar;
        }
        if (badgeEl) {
          badgeEl.textContent = isReady ? 'READY' : 'JOINED';
          badgeEl.className = isReady ? `badge-pill ${badgeClass}` : 'badge-pill gray';
        }
        if (statusEl) {
          statusEl.textContent = playerObj.connected ? (isReady ? 'READY / WAITING FOR HOST' : 'CONTROLLER CONNECTED') : 'RECONNECTING...';
          statusEl.style.color = playerObj.connected ? (isReady ? '#10b981' : '#f59e0b') : '#ef4444';
        }
        if (dotEl) {
          dotEl.className = `avatar-dot ${playerObj.connected ? (isReady ? 'online' : 'ready') : 'waiting'}`;
        }
      } else {
        if (card) {
          card.classList.add('waiting');
          card.classList.remove('active');
        }
        if (nameEl) nameEl.textContent = defaultName;
        if (avatarImg) {
          avatarImg.src = defaultAvatar;
        }
        if (badgeEl) {
          badgeEl.textContent = 'WAITING';
          badgeEl.className = 'badge-pill gray';
        }
        if (statusEl) {
          statusEl.textContent = 'READY / WAITING FOR HOST';
          statusEl.style.color = '#64748b';
        }
        if (dotEl) {
          dotEl.className = 'avatar-dot waiting';
        }
      }
    };

    // Update Player 2 (Amber/Gold)
    updatePlayerSlot('p2', player2, 'PLAYER 02', '/avatars/commander_02.png', 'amber');

    // Update Player 3 (Violet)
    updatePlayerSlot('p3', player3, 'PLAYER 03', '/avatars/scientist_03.png', 'violet');

    // Update Player 4 (Emerald)
    updatePlayerSlot('p4', player4, 'PLAYER 04', '/avatars/rover_operator_04.png', 'emerald');

    const lock=document.getElementById('race-lock');
    const custom=document.querySelector('#frontier-mode').value!=='Classic';
    document.querySelector('#lobby-screen .meta-desc').textContent=custom?
      (this.alpha?'Alpha '+[...this.alpha].join(' + ')+' · Bravo '+[1,2,3,4].filter(n=>!this.alpha.includes(n)).join(' + '):'Individual standings'):
      this.alpha?
      'Alpha '+[...this.alpha].join(' + ')+' vs Bravo '+[1,2,3,4].filter(n=>!this.alpha.includes(n)).join(' + ')+'. Each teammate must take a photo. Share three samples, then reach the gold hut.':
      'Collect three samples for 5,000 points each. First to the gold hut with 15,000 points wins.';
    lock.textContent=this.locked?'Unlock room':'Lock room';
    lock.onclick=()=>this.send({type:'RACE_MANAGE',roomId:this.roomId,locked:!this.locked});
    for(const d of this.drivers) {
      const label=document.getElementById('lobby-p'+d.playerNumber+'-name');
      if(!label)continue;
      const team=this.alpha?(this.alpha.includes(String(d.playerNumber))?'Alpha':'Bravo'):'';
      label.textContent='0'+d.playerNumber+' '+team+' '+d.name;
      if(d.id) {
        const remove=document.createElement('button');
        remove.textContent='×';
        remove.setAttribute('aria-label','Remove '+d.name);
        remove.onclick=()=>this.send({type:'RACE_MANAGE',roomId:this.roomId,kick:d.id});
        label.append(remove);
      }
    }

    // Update Spectators Card
    const specCountEl = document.getElementById('lobby-spectators-count');
    if (specCountEl) {
      const spectatorCount = this.players.filter(p=>p.connected && p.playerNumber > this.capacity).length;
      specCountEl.textContent = `${spectatorCount}`;
    }

    // Update Start Button state (Host launch authority rule)
    const startBtn = document.getElementById('btn-lobby-start');
    if (startBtn) {
      const ready = this.ready;
      startBtn.disabled = !ready;
      startBtn.title = ready ? 'Start rover race' : 'Waiting for ready drivers';
      startBtn.querySelector('span').textContent = ready ? 'Start rover race' : 'Waiting for drivers (' + this.drivers.length + '/' + this.capacity + ' · ready up)';
    }
  }

  updateLocalProfile(profile) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && profile) {
      this.send({
        type: 'PROFILE_UPDATE',
        roomId: this.roomId,
        userId: profile.id,
        payload: {
          name: profile.name,
          avatarId: profile.avatarId,
          avatarUrl: profile.avatarUrl,
          interests: profile.interests
        }
      });
    }
    this.updateLobbyUI();
  }

  setActivePlayers(count) {
    this.send({
      type: 'SET_ACTIVE_PLAYERS',
      roomId: this.roomId,
      count
    });
  }

  setControllersView(view, missionId = null) {
    this.send({
      type: 'SET_CONTROLLERS_VIEW',
      mode:document.querySelector('#frontier-mode').value,
      shift:document.querySelector('#shift-type').value,
      laps:Number(document.querySelector('#rush-laps').value),
      rover:document.querySelector('#local-rover').value,
      localName:ProfileInstance.getProfile().name, localId:ProfileInstance.userId, localDriver: this.localDriver, capacity:this.capacity, alpha:this.alpha,
      roomId: this.roomId,
      view,
      missionId
    });
  }

  executeMasterNavigation(action, target) {
    AudioInstance.playTransition();

    switch (action) {
      case 'NAV_HOME':
        GameStateInstance.changeState('MENU');
        this.setControllersView('LOBBY');
        break;

      case 'OPEN_MISSIONS':
      case 'START_MISSION':
        GameStateInstance.changeState('PROGRESS');
        this.setControllersView('LOBBY');
        break;

      case 'LAUNCH_MARS':
        this.startRace();
        break;

      case 'SELECT_MISSION':
        if (target === 'mission_3' || target === 3) {
          this.startRace();
        } else if (target === 'mission_2' || target === 2) {
          GameStateInstance.changeState('EARTH_TO_MOON');
        } else {
          GameStateInstance.changeState('PROGRESS');
        }
        break;
    }
  }

  broadcastMissionComplete(playerNumber, winnerPlayerNumber) {
    this.send({
      type: 'MISSION_COMPLETE',
      roomId: this.roomId,
      payload: { playerNumber, winnerPlayerNumber, totals:MarsRoverMissionInstance.active.map(p=>({
        num:p.num,photos:p.photosCaptured.length,samples:p.samplesCollected.length
      })) }
    });
  }

  broadcastProgress(playerNumber, progress) {
    this.send({
      type: 'PLAYER_PROGRESS',
      roomId: this.roomId,
      payload: { playerNumber, progress }
    });
  }

  sendPause() {
    this.send({
      type: 'GAME_STATE_PAUSE',
      roomId: this.roomId
    });
  }

  sendResume() {
    this.send({
      type: 'GAME_STATE_RESUME',
      roomId: this.roomId
    });
  }
}

export const MultiplayerInstance = new MultiplayerManager();
export { MultiplayerManager };
