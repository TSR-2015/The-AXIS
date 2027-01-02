import {operations} from './quiz/operations.js';
import {quizService} from './quiz/rooms.js';
import {teamOf, standings} from './src/missions/RoverRace.js';
import { REGION_IDS, REGION_POINTS, FINISH_SCORE } from './src/missions/RoverRace.js';
import { randomUUID } from 'node:crypto';
import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'users.json');

// In-Memory User Store with safe filesystem fallback for cloud/ephemeral containers
let usersCache = [];
let isWriting = false;
const writeQueue = [];

function queueUsersWrite() {
  if (isWriting) {
    writeQueue.push(true);
    return;
  }
  isWriting = true;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = path.join(DATA_DIR, `users.tmp.${process.pid}.${Date.now()}`);
    fs.writeFileSync(tempFile, JSON.stringify({ users: usersCache }, null, 2), 'utf-8');
    fs.renameSync(tempFile, DATA_FILE);
  } catch (err) {
    console.warn('[Database] Atomic write fallback:', err.message);
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify({ users: usersCache }, null, 2), 'utf-8');
    } catch (innerErr) {
      console.error('[Database] Persistent write failed (in-memory mode):', innerErr.message);
    }
  } finally {
    isWriting = false;
    if (writeQueue.length > 0) {
      writeQueue.length = 0;
      setImmediate(queueUsersWrite);
    }
  }
}

function initUserStorage() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      } catch (err) {
        console.warn('[Database] Read-only or restricted filesystem; running with in-memory user store.');
      }
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      usersCache = Array.isArray(parsed.users) ? parsed.users : [];
    } else {
      queueUsersWrite();
    }
  } catch (err) {
    console.warn('[Database] Failed to initialize file storage, falling back to memory:', err.message);
    usersCache = [];
  }
}

initUserStorage();

function loadUsers() {
  return usersCache;
}

function getUserById(id) {
  if (!id) return null;
  return usersCache.find(u => u.id === id) || null;
}

function createDefaultUser(userId, profileData = {}) {
  const now = new Date().toISOString();
  const avatarId = profileData.avatarId || 'astronaut_01';
  return {
    id: userId || `usr_${Date.now().toString(16).slice(-4)}${Math.random().toString(16).slice(2, 6)}`,
    profile: {
      name: (profileData.name || 'PILOT').toUpperCase().trim().slice(0, 24),
      avatarId: avatarId,
      avatarUrl: profileData.avatarUrl || `/avatars/${avatarId}.png`,
      avatarSourceUrl: 'https://in-the-outer.com/assets/avatars',
      avatarLicense: 'CC0 1.0 Universal / Public Domain Dedication',
      interests: Array.isArray(profileData.interests) ? profileData.interests : ['mars', 'rovers', 'spacecraft']
    },
    timestamps: {
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now
    },
    stats: {
      totalPlaySessions: 1,
      totalMultiplayerMatches: 0,
      totalMultiplayerRoomsJoined: 0,
      totalHostedRooms: 0,
      totalSpectatorSessions: 0,
      totalRoverMissionsStarted: 0,
      totalRoverMissionsCompleted: 0,
      totalSinglePlayerMissionsStarted: 0,
      totalSinglePlayerMissionsCompleted: 0
    },
    multiplayer: {
      rooms: []
    },
    singlePlayer: {
      missionsCompleted: []
    }
  };
}

function saveUser(userData) {
  try {
    const now = new Date().toISOString();
    let existingIndex = -1;
    
    if (userData.id) {
      existingIndex = usersCache.findIndex(u => u.id === userData.id);
    } else if (userData.name) {
      existingIndex = usersCache.findIndex(u => (u.profile?.name || u.name || '').toUpperCase() === userData.name.toUpperCase().trim());
    }

    let savedUser = null;
    if (existingIndex >= 0) {
      const u = usersCache[existingIndex];
      // Ensure schema conformity
      if (!u.profile) {
        u.profile = {
          name: (userData.name || u.name || 'PILOT').toUpperCase().trim().slice(0, 24),
          avatarId: userData.avatarId || 'astronaut_01',
          avatarUrl: `/avatars/${userData.avatarId || 'astronaut_01'}.png`,
          avatarSourceUrl: '',
          avatarLicense: 'CC0 / Public Domain',
          interests: userData.interests || ['mars', 'rovers']
        };
      }
      if (!u.timestamps) {
        u.timestamps = { createdAt: u.createdAt || now, updatedAt: now, lastSeenAt: now };
      }
      if (!u.stats) {
        u.stats = {
          totalPlaySessions: 1,
          totalMultiplayerMatches: 0,
          totalMultiplayerRoomsJoined: 0,
          totalHostedRooms: 0,
          totalSpectatorSessions: 0,
          totalRoverMissionsStarted: 0,
          totalRoverMissionsCompleted: 0,
          totalSinglePlayerMissionsStarted: 0,
          totalSinglePlayerMissionsCompleted: 0
        };
      }
      if (!u.multiplayer) u.multiplayer = { rooms: [] };
      if (!u.singlePlayer) u.singlePlayer = { missionsCompleted: [] };

      // Update fields
      u.timestamps.updatedAt = now;
      u.timestamps.lastSeenAt = now;
      if (userData.name) u.profile.name = userData.name.toUpperCase().trim().slice(0, 24);
      if (userData.avatarId) {
        u.profile.avatarId = userData.avatarId;
        u.profile.avatarUrl = `/avatars/${userData.avatarId}.png`;
      }
      if (Array.isArray(userData.interests)) u.profile.interests = userData.interests;

      u.name = u.profile.name; // Backwards compatibility
      savedUser = u;
    } else {
      savedUser = createDefaultUser(userData.id, userData);
      savedUser.name = savedUser.profile.name;
      usersCache.push(savedUser);
    }

    queueUsersWrite();
    return savedUser;
  } catch (err) {
    console.error('[Database] Failed to save user:', err);
    return userData;
  }
}

function recordRoomJoin(userId, { roomCode, role, mission }) {
  const user = getUserById(userId);
  if (!user) return;
  if (!user.multiplayer) user.multiplayer = { rooms: [] };
  if (!user.stats) {
    user.stats = {
      totalPlaySessions: 1,
      totalMultiplayerMatches: 0,
      totalMultiplayerRoomsJoined: 0,
      totalHostedRooms: 0,
      totalSpectatorSessions: 0,
      totalRoverMissionsStarted: 0,
      totalRoverMissionsCompleted: 0,
      totalSinglePlayerMissionsStarted: 0,
      totalSinglePlayerMissionsCompleted: 0
    };
  }

  user.multiplayer.rooms.push({
    roomCode: (roomCode || '').toUpperCase(),
    role: role || 'player',
    joinedAt: new Date().toISOString(),
    leftAt: null,
    mission: mission || 'mars-rover',
    missionStarted: false,
    missionCompleted: false
  });

  user.stats.totalMultiplayerRoomsJoined = (user.stats.totalMultiplayerRoomsJoined || 0) + 1;
  if (role === 'host' || role === 'master') {
    user.stats.totalHostedRooms = (user.stats.totalHostedRooms || 0) + 1;
  } else if (role === 'spectator') {
    user.stats.totalSpectatorSessions = (user.stats.totalSpectatorSessions || 0) + 1;
  }
  queueUsersWrite();
}

function recordRoomLeave(userId, roomCode) {
  const user = getUserById(userId);
  if (!user || !user.multiplayer || !user.multiplayer.rooms) return;
  const normalized = (roomCode || '').toUpperCase();
  const session = [...user.multiplayer.rooms].reverse().find(r => r.roomCode === normalized && !r.leftAt);
  if (session) {
    session.leftAt = new Date().toISOString();
    queueUsersWrite();
  }
}

function recordMissionStart(userId, roomCode) {
  const user = getUserById(userId);
  if (!user) return;
  if (!user.stats) user.stats = {};
  user.stats.totalRoverMissionsStarted = (user.stats.totalRoverMissionsStarted || 0) + 1;
  if (user.multiplayer && user.multiplayer.rooms) {
    const session = [...user.multiplayer.rooms].reverse().find(r => r.roomCode === (roomCode || '').toUpperCase() && !r.leftAt);
    if (session) session.missionStarted = true;
  }
  queueUsersWrite();
}

function recordMissionComplete(userId, roomCode) {
  const user = getUserById(userId);
  if (!user) return;
  if (!user.stats) user.stats = {};
  user.stats.totalRoverMissionsCompleted = (user.stats.totalRoverMissionsCompleted || 0) + 1;
  user.stats.totalMultiplayerMatches = (user.stats.totalMultiplayerMatches || 0) + 1;
  if (user.multiplayer && user.multiplayer.rooms) {
    const session = [...user.multiplayer.rooms].reverse().find(r => r.roomCode === (roomCode || '').toUpperCase());
    if (session) session.missionCompleted = true;
  }
  queueUsersWrite();
}

function recordSinglePlayerComplete(userId, { missionId, title, score }) {
  const user = getUserById(userId);
  if (!user) return;
  if (!user.singlePlayer) user.singlePlayer = { missionsCompleted: [] };
  if (!user.stats) user.stats = {};

  const existing = user.singlePlayer.missionsCompleted.find(m => m.missionId === missionId);
  if (existing) {
    existing.completionCount = (existing.completionCount || 1) + 1;
    existing.completedAt = new Date().toISOString();
    if (score && score > (existing.score || 0)) existing.score = score;
  } else {
    user.singlePlayer.missionsCompleted.push({
      missionId,
      title: title || missionId,
      completedAt: new Date().toISOString(),
      completionCount: 1,
      score: score || 100
    });
  }
  user.stats.totalSinglePlayerMissionsCompleted = (user.stats.totalSinglePlayerMissionsCompleted || 0) + 1;
  queueUsersWrite();
}

// In-Memory Room Store
// rooms[roomId] = { roomId, masterPlayerId, currentMission, screenState, activePlayerCount, players: [ ... ], bigScreenWs }
import { createRound, tick, act, objective, navigation, instructions, classes, modes } from './src/missions/FrontierRound.js';
import {crewState} from './src/missions/Crew.js';
const rooms = Object.create(null);

const DEFAULT_PALETTES = [
  '#00f0ff', // Cyan (P1)
  '#ff0055', // Neon Crimson / Magenta (P2)
  '#ffe600', // Amber Gold (P3)
  '#00ff66', // Emerald Green (P4)
  '#a855f7', // Electric Violet (P5)
  '#ff7700'  // Solar Flare Orange (P6)
];

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  let attempts = 0;
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    attempts++;
  } while (rooms[code] && attempts < 100);
  return code;
}

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const quiz=quizService({getUser:getUserById,save:saveUser,commit:queueUsersWrite,users:()=>usersCache});

  // Cross-Origin Resource Sharing (CORS) Middleware
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigin = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : '*';
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin === '*' ? '*' : (origin || allowedOrigin));
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  operations(app,rooms,quiz,loadUsers);

  // API endpoints for users
  app.get('/api/users', (req, res) => {
    res.json({ users: loadUsers() });
  });

  app.post('/api/users', (req, res) => {
    const user = saveUser(req.body);
    res.json({ user });
  });

  app.get('/api/profile/:id', (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    const now=new Date();
    const start=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1);
    const wins=u=>(u.roverHistory||[]).filter(r=>r.date>=start&&r.win).length;
    const count=wins(user);
    const place=count?1+loadUsers().filter(u=>wins(u)>count).length:null;
    res.json({ user,season:{month:now.toISOString().slice(0,7),wins:count,place} });
  });

  app.post('/api/profile', (req, res) => {
    const user = saveUser(req.body);
    res.json({ user });
  });

  app.post('/api/profile/mission-complete', (req, res) => {
    const { userId, missionId, title, score } = req.body;
    recordSinglePlayerComplete(userId, { missionId, title, score });
    res.json({ ok: true, user: getUserById(userId) });
  });

  app.get('/api/avatars', (req, res) => {
    try {
      const avatarsFile = path.join(__dirname, 'public', 'avatars.json');
      if (fs.existsSync(avatarsFile)) {
        res.json(JSON.parse(fs.readFileSync(avatarsFile, 'utf-8')));
      } else {
        res.json([]);
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/save-avatar', (req, res) => {
    try {
      const { id, dataUrl } = req.body;
      if (!id || !dataUrl) {
        return res.status(400).json({ error: 'Missing id or dataUrl' });
      }
      const avatarsDir = path.join(__dirname, 'public', 'avatars');
      if (!fs.existsSync(avatarsDir)) {
        fs.mkdirSync(avatarsDir, { recursive: true });
      }
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync(path.join(avatarsDir, `${id}.png`), base64Data, 'base64');
      res.json({ ok: true, path: `/avatars/${id}.png` });
    } catch (err) {
      console.error('[API] Failed to save avatar:', err);
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/server-info', (req, res) => {
    const frontendBase = process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.replace(/\/$/, '')
      : `http://${getLocalIpAddress()}:${PORT}`;
    res.json({
      localIp: getLocalIpAddress(),
      port: PORT,
      controllerUrl: `${frontendBase}/controller`
    });
  });

  // Client Serving: Production Static vs Development Vite Middleware
  const distDir = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || (!process.env.VITE_DEV && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProd && fs.existsSync(distDir)) {
    console.log('[Server] Production Mode: Serving pre-built static client assets from /dist');
    app.use(express.static(distDir));

    app.get(['/controller', '/controller.html'], (req, res) => {
      res.sendFile('controller.html', { root: distDir });
    });

    app.use((req, res) => {
      res.sendFile('index.html', { root: distDir });
    });
  } else {
    console.log('[Server] Development Mode: Serving with Vite on-the-fly middleware');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom'
    });

    app.get(['/controller', '/controller.html'], async (req, res, next) => {
      try {
        const controllerPath = path.join(__dirname, 'controller.html');
        if (!fs.existsSync(controllerPath)) {
          return res.status(404).send('controller.html not found');
        }
        let html = fs.readFileSync(controllerPath, 'utf-8');
        html = await vite.transformIndexHtml(req.url, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
      } catch (e) {
        next(e);
      }
    });

    app.get('/quiz.html',async (req,res)=>res.send(await vite.transformIndexHtml(req.url,fs.readFileSync(path.join(__dirname,'quiz.html'),'utf8'))));
    app.get('/', async (req, res, next) => {
      try {
        const indexPath = path.join(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.url, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
      } catch (e) {
        next(e);
      }
    });

    app.use(vite.middlewares);
  }

  // Upgrade HTTP connections to WebSocket
  server.on('upgrade', (request, socket, head) => {
    try {
      const { pathname } = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch (err) {
      socket.destroy();
    }
  });

  // WebSocket Connection Handler
  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.socketId = `sock_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    ws.roomId = null;
    ws.playerId = null;
    ws.isBigScreen = false;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if(message?.type?.startsWith("Q_") && !ws.roomId) return quiz.message(ws,message);
        if(ws.quiz) return;
        handleWebSocketMessage(ws, message);
      } catch (err) {
        console.error('[WebSocket] Invalid JSON message:', err);
      }
    });

    ws.on('close', () => {
      quiz.disconnect(ws);
      handleDisconnect(ws);
    });
  });

  // Heartbeat interval
  const simulation = setInterval(() => {
    for (const room of Object.values(rooms)) {
      const round=room.round;
      if (!round || round.results || room.currentMission!=='MARS_ROVER' || room.screenState.isPaused) continue;
      tick(round,.05);
      const pilots=round.pilots.map(p=>({
        n:p.n,x:p.x,z:p.z,speed:p.speed,yaw:p.yaw,score:p.score,battery:Math.round(p.battery),ack:p.ack||0,
        target:navigation(round,p),base:p.base,objective:instructions(round,p),done:p.done,
        team:p.team,banked:p.banked,assists:p.assists,distance:Math.round(p.distance),
        inventory:p.inventory,remaining:Math.max(0,Math.ceil(p.cooldown-round.time)),rover:p.rover,hull:p.hull,
        effects:Object.keys(p.effects).filter(k=>p.effects[k]>round.time),emp:p.empStart<=round.time&&p.emp>round.time,height:p.height,bonus:p.bonus||0,
        jammer:p.effects['Signal Jammer']>round.time,ping:p.ping>round.time,
        cargo:p.cargo.length,history:p.history,crew:crewState(round,p,objective(round,p)),towing:p.towing
      }));
      round.snapshot={type:'FRONTIER',mode:round.mode,pilots,results:round.results,
        event:round.event,seconds:Math.ceil(round.duration-round.time),match:room.matchId,
        hazard:round.hazard,caches:round.caches.filter(c=>c.at<=round.time)};
      broadcastToRoom(room.roomId,round.snapshot);
      if(round.results){
        room.currentMission='RESULTS';
        for(const p of pilots){
          const driver=room.players.find(d=>d.playerNumber===p.n&&!d.spectator);
          const result=round.results.find(t=>t.team===p.team);
          const win=result.place===1&&result.score>0;
          if(driver)Object.assign(driver,{score:p.score,rank:result.place,completed:win});
          const user=getUserById(round.ids[p.n-1]);
          if(!user)continue;
          const history=user.roverHistory??=[];
          if(history.some(m=>m.match===room.matchId))continue;
          history.push({match:room.matchId,date:Date.now(),title:round.mode,duration:round.time*1000,
            team:room.pair?p.team:null,
            rank:result.place,win,capacity:pilots.length,score:p.score,samples:p.banked,
            distance:p.distance,assists:p.assists,rover:p.rover,photos:Number(round.mode==='Expedition'&&round.pilots[p.n-1].progress>0)});
          const badges=user.roverBadges??={};
          if(p.distance>0)badges['First Tracks']??=Date.now();
          if(p.distance>=1000)badges['Mars Explorer']??=Date.now();
          if(p.assists)badges['Team Spirit']??=Date.now();
          if(round.mode==='Expedition'&&round.pilots[p.n-1].progress>0)badges['Photographer']??=Date.now();
          if(win&&pilots.length===4)badges['Four-Way Champion']??=Date.now();
          if(p.banked)badges['Sample Collector']??=Date.now();
          if(win)badges['Martian Champion']??=Date.now();
        }
        queueUsersWrite();
      }
    }
  },50);
  simulation.unref();
  wss.on('close',()=>clearInterval(simulation));
  const pingInterval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(pingInterval);
  });

  function broadcastToRoom(roomId, message, excludeSocketId = null) {
    const room = rooms[roomId];
    if (!room) return;

    const payloadStr = JSON.stringify(message);

    if (room.bigScreenWs && room.bigScreenWs.readyState === WebSocket.OPEN) {
      if (room.bigScreenWs.socketId !== excludeSocketId) {
        room.bigScreenWs.send(payloadStr);
      }
    }

    room.players.forEach(p => {
      if (p.ws && p.ws.readyState === WebSocket.OPEN && p.ws.socketId !== excludeSocketId) {
        p.ws.send(payloadStr);
      }
    });
  }

  function sendToSocket(ws, message) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  // A direct-play screen occupies seat 1. A display-only PC occupies no seat.
  // Never renumber drivers during a race, including a dropped phone's grace period.
  function seatLobby(room) {
    if (room.currentMission !== 'LOBBY' && room.currentMission) return;
    room.players.sort((a,b) => Number(a.spectator)-Number(b.spectator) || Number(b.connected)-Number(a.connected));
    room.players.forEach((p,i) => {
      p.playerNumber = p.spectator ? 5+i : i + 1 + Number(!!room.localDriver);
      p.state.team = teamOf(p.playerNumber,room.pair);
      p.state.role = p.playerNumber <= room.activePlayerCount ? 'active' : 'spectator';
    });
    broadcastToRoom(room.roomId, {
      type:'ACTIVE_PLAYERS_CHANGED', activePlayerCount:room.activePlayerCount, players:room.players.map(serializePlayer)
    });
  }

  function handleWebSocketMessage(ws, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      return;
    }

    // Application-Level Keepalive Heartbeat
    if (msg.type === 'PING') {
      sendToSocket(ws, { type: 'PONG', timestamp: Date.now() });
      return;
    }

    const { type, roomId, playerId, payload = {} } = msg;

    const current = rooms[roomId];
    if(current?.round){
      if(['MISSION_COMPLETE','ROVER_CHECKPOINT','PLAYER_PROGRESS'].includes(type))return;
      const local=current.bigScreenWs===ws&&current.localDriver;
      const owner=current.players.find(p=>p.ws===ws&&p.id===playerId&&!p.spectator&&p.connected);
      const pilot=current.round.pilots[(local?1:owner?.playerNumber)-1];
      if(type==='TEAM_VOICE'){
        if(!pilot||current.currentMission!=='MARS_ROVER'||msg.match!==current.matchId)return;
        const {kind,to,description}=msg;
        if(!['join','leave','offer','answer'].includes(kind))return;
        if(kind==='join')pilot.voice=true;
        if(!pilot.voice)return;
        if(kind==='leave')pilot.voice=false;
        const direct=kind==='offer'||kind==='answer';
        if(direct&&(description?.type!==kind||typeof description.sdp!=='string'||description.sdp.length>12000))return;
        for(const q of current.round.pilots){
          if(!q.voice||q===pilot||current.pair&&q.team!==pilot.team||direct&&q.n!==to)continue;
          const peer=current.localDriver&&q.n===1?current.bigScreenWs:current.players.find(d=>d.connected&&!d.spectator&&d.playerNumber===q.n)?.ws;
          if(peer)sendToSocket(peer,{type,match:msg.match,kind,from:pilot.n,description:direct?{type:kind,sdp:description.sdp}:undefined});
        }
        return;
      }
      if(pilot&&['ROVER_STOP','ROVER_MOVE_STATE','FRONTIER_INPUT'].includes(type)&&msg.sequence!=null){
        if(msg.match!==current.matchId||!Number.isSafeInteger(msg.sequence)||msg.sequence<=(pilot.ack||0))return;
        pilot.ack=msg.sequence;
      }
      if(type==='ROVER_STOP'){
        if(pilot)pilot.keys={};
        return;
      }
      if(['FRONTIER_INPUT','ROVER_MOVE_STATE','CAPTURE_PHOTO','COLLECT_SAMPLE'].includes(type)){
        if(!pilot||current.currentMission!=='MARS_ROVER'||current.screenState.isPaused)return;
        if(type==='FRONTIER_INPUT'&&msg.match!==current.matchId)return;
        if(type==='ROVER_MOVE_STATE'||(local&&msg.keys)){
          const keys=type==='ROVER_MOVE_STATE'?payload?.keys:msg.keys;
          pilot.keys=Object.fromEntries(['forward','backward','left','right','boost','brake'].map(k=>[k,keys?.[k]===true]));
          pilot.last=current.round.time;
        }else {
          const action=type==='CAPTURE_PHOTO'?'photo':type==='COLLECT_SAMPLE'?'sample':msg.action;
          if(!local&&['sample','photo'].includes(action)&&pilot.intent!==action)return;
          act(current.round,pilot,action);
        }
        return;
      }
      if(['PHOTO_MODE_START','SAMPLE_MODE_START','EXIT_MODES'].includes(type)){
        if(pilot&&!current.screenState.isPaused)pilot.intent=type==='PHOTO_MODE_START'?'photo':type==='SAMPLE_MODE_START'?'sample':null;
        return;
      }
    }
    if (['ROVER_MOVE','ROVER_STOP','ROVER_MOVE_STATE','PHOTO_MODE_START','SAMPLE_MODE_START','CAPTURE_PHOTO','COLLECT_SAMPLE','EXIT_MODES','SET_STATE','MASTER_NAVIGATE'].includes(type)) {
      const owner = current?.players?.find(p=>p.ws===ws && p.id===playerId);
      if (!owner || (type!=='SET_STATE' && (owner.spectator || owner.playerNumber>current.activePlayerCount))) return;
    }
    if (['GAME_STATE_PAUSE','GAME_STATE_RESUME'].includes(type) && current?.bigScreenWs!==ws &&
        !current?.players?.some(p=>p.ws===ws&&p.id===current.masterPlayerId&&!p.spectator))return sendToSocket(ws,{type:'ERROR',code:'UNAUTHORIZED_HOST',message:'Host only'});
    if (['SET_SCREEN_STATE','SET_CONTROLLERS_VIEW','SET_ACTIVE_PLAYERS'].includes(type) && current?.bigScreenWs!==ws) return;
    switch (type) {
      // 1. BIG SCREEN CREATES ROOM
      case 'RACE_MANAGE': {
        if(current?.bigScreenWs!==ws || current.currentMission!=='LOBBY')return;
        if(typeof msg.locked==='boolean')current.locked=msg.locked;
        const target=current.players.find(p=>p.id===msg.kick);
        if(target) {
          current.players.splice(current.players.indexOf(target),1);
          clearTimeout(target.reconnectTimer);
          if(target.isMaster){
            const next=current.players.find(p=>p.connected&&!p.spectator);
            current.masterPlayerId=next?.id||null;
            if(next) next.isMaster=next.state.isHost=true;
          }
          target.ws?.close(4003,'Removed');
          seatLobby(current);
        }
        broadcastToRoom(roomId,{type:'ROOM_SYNC',room:serializeRoom(current)});
        break;
      }
      case 'ROOM_CREATE': {
        if(ws.roomId)return;
        const newCode = generateRoomCode();
        rooms[newCode] = {
          secret:randomUUID(),
          roomId: newCode,
          masterPlayerId: null,
          currentMission: 'LOBBY',
          activePlayerCount: 2,
          screenState: {
            view: 'LANDING',
            activeMission: null,
            isPaused: false,
            activePlayerCount: 2
          },
          players: [],
          bigScreenWs: ws
        };
        ws.roomId = newCode;
        ws.isBigScreen = true;

        console.log(`[Room Created]: Code ${newCode}`);
        const frontendBase = process.env.FRONTEND_URL
          ? process.env.FRONTEND_URL.replace(/\/$/, '')
          : `http://${getLocalIpAddress()}:${PORT}`;
        sendToSocket(ws, {
          type: 'ROOM_CREATED', secret:rooms[newCode].secret,
          roomId: newCode,
          localIp: getLocalIpAddress(),
          controllerUrl: `${frontendBase}/controller?room=${newCode}`
        });
        break;
      }

      // 2. BIG SCREEN RECONNECTS TO EXISTING ROOM
      case 'ROOM_RECONNECT': {
        if (roomId && rooms[roomId] && rooms[roomId].secret===msg.secret) {
          clearTimeout(rooms[roomId].expiry);
          rooms[roomId].bigScreenWs = ws;
          ws.roomId = roomId;
          ws.isBigScreen = true;
          sendToSocket(ws, {
            type: 'ROOM_SYNC',
            roomId,
            room: serializeRoom(rooms[roomId])
          });
          sendToSocket(ws, {
            type: 'SYNC_FULL_STATE',
            roomId,
            screenState: rooms[roomId].screenState,
            masterPlayerId: rooms[roomId].masterPlayerId,
            devices: rooms[roomId].players.map(p => ({
              id: p.id,
              playerNumber: p.playerNumber,
              isHost: p.isMaster,
              connected: p.connected,
              state: p.state
            }))
          });
        }
        break;
      }

      // 3. PHONE REGISTERS USER PROFILE
      case 'PLAYER_REGISTER': {
        const saved = saveUser({
          id: payload.id || playerId,
          name: payload.name,
          avatarId: payload.avatarId,
          interests: payload.interests
        });
        sendToSocket(ws, {
          type: 'PLAYER_REGISTERED',
          user: saved
        });
        break;
      }

      case 'PROFILE_GET': {
        const targetId = payload.id || playerId || ws.playerId || msg.userId;
        const user = getUserById(targetId);
        sendToSocket(ws, {
          type: 'PROFILE_DATA',
          user: user || null
        });
        break;
      }

      case 'PROFILE_UPDATE': {
        const targetId = payload.id || playerId || ws.playerId || msg.userId;
        const saved = saveUser({
          id: targetId,
          name: payload.name,
          avatarId: payload.avatarId,
          interests: payload.interests
        });
        sendToSocket(ws, {
          type: 'PROFILE_UPDATED',
          user: saved
        });

        if (ws.roomId && rooms[ws.roomId]) {
          const room = rooms[ws.roomId];
          const pl = room.players.find(p => p.id === saved.id);
          if (pl) {
            pl.name = saved.profile.name;
            pl.avatarId = saved.profile.avatarId;
            pl.avatarUrl = saved.profile.avatarUrl;
            if (pl.state) {
              pl.state.playerName = saved.profile.name;
              pl.state.avatarId = saved.profile.avatarId;
            }
            broadcastToRoom(ws.roomId, {
              type: 'ROOM_STATE',
              roomId: ws.roomId,
              room: serializeRoom(room)
            });
          }
        }
        break;
      }

      // 4. PHONE JOINS ROOM
      case 'ROOM_JOIN': {
        const normalizedRoomId = (roomId || '').toUpperCase().trim();
        if(ws.roomId)return;
        const targetRoom = rooms[normalizedRoomId];
        if (!targetRoom) {
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'ROOM_NOT_FOUND',
            message: `Room code ${normalizedRoomId} not found. Check the big screen code.`
          });
          return;
        }

        let effectiveUserId = playerId || payload.userId || payload.id;
        // Duplicated tabs can inherit the same sessionStorage identity.
        const joinName = String(payload.name || '').trim().toUpperCase().slice(0, 24);
        if (targetRoom.players.some(p => p.connected && p.ws !== ws && p.ws?.readyState === WebSocket.OPEN &&
            (effectiveUserId ? p.id === effectiveUserId : p.name === joinName))) {
          effectiveUserId = 'usr_' + randomUUID();
        }
        const returning = targetRoom.players.find(p=>p.id===effectiveUserId);
        if(returning && payload.token!==returning.token)return sendToSocket(ws,{type:'ERROR',message:'Reconnect token required'});
        if(!returning && targetRoom.locked)return sendToSocket(ws,{type:'ERROR',message:'Room locked'});
        const spectator = payload.spectator===true;
        if (!returning && !spectator && (targetRoom.currentMission!=='LOBBY' ||
            targetRoom.players.filter(p=>!p.spectator).length + Number(!!targetRoom.localDriver)>=targetRoom.activePlayerCount)) {
          return sendToSocket(ws,{type:'ERROR',code:'ROOM_FULL',message:'No driver seats available. Join as spectator.'});
        }
        const user = saveUser({
          id: effectiveUserId || 'usr_'+randomUUID(),
          name: payload.name,
          avatarId: payload.avatarId,
          interests: payload.interests
        });
        ws.roomId = normalizedRoomId;
        ws.playerId = user.id;

        // Check if player already exists in room (reconnect or rehydrate within 60s)
        let player = targetRoom.players.find(p => p.id === user.id);
        let isReconnection = false;

        if (player) {
          isReconnection = true;
          const pilot=targetRoom.round?.pilots[player.playerNumber-1];
          if(pilot&&!player.spectator){delete pilot.offline;pilot.ack=0}
          if (player.reconnectTimer) {
            clearTimeout(player.reconnectTimer);
            player.reconnectTimer = null;
            console.log(`[Reconnection] Player ${user.profile.name} canceled grace period timer.`);
          }
          player.connected = true;
          player.ws = ws;
          player.name = user.profile.name;
          player.avatarId = user.profile.avatarId;
          player.avatarUrl = user.profile.avatarUrl;
          if (!player.state) {
            player.state = {
              playerName: user.profile.name,
              avatarId: user.profile.avatarId,
              avatarUrl: user.profile.avatarUrl,
              color: DEFAULT_PALETTES[(player.playerNumber - 1) % DEFAULT_PALETTES.length],
              isReady: false,
              view: 'LOBBY',
              isHost: player.isMaster,
              role: player.playerNumber <= (targetRoom.activePlayerCount || 2) ? 'active' : 'spectator',
              connected: true
            };
          } else {
            player.state.connected = true;
            player.state.playerName = user.profile.name;
            player.state.avatarId = user.profile.avatarId;
            player.state.avatarUrl = user.profile.avatarUrl;
            player.state.view = targetRoom.currentMission==='MARS_ROVER'?'MISSION_CONTROL':targetRoom.currentMission==='RESULTS'?'RESULTS':'LOBBY';
            player.state.isHost = player.isMaster;
          }
        } else {
          // New player joining
          const playerNumber = Math.max(spectator?4:Number(!!targetRoom.localDriver), ...targetRoom.players.map(p => p.playerNumber)) + 1;
          const isMaster = !spectator && !targetRoom.masterPlayerId;

          player = {
            id: user.id,
            name: user.profile.name,
            avatarId: user.profile.avatarId,
            avatarUrl: user.profile.avatarUrl,
            interests: user.profile.interests,
            playerNumber, spectator, token:randomUUID(),
            isMaster,
            score: 0,
            rank: playerNumber,
            completed: false,
            connected: true,
            photoMode: false,
            sampleMode: false,
            ws,
            reconnectTimer: null,
            state: {
              playerName: user.profile.name,
              avatarId: user.profile.avatarId,
              avatarUrl: user.profile.avatarUrl,
              color: payload.color || DEFAULT_PALETTES[(playerNumber - 1) % DEFAULT_PALETTES.length],
              isReady: false,
              view: targetRoom.currentMission==='MARS_ROVER'?'MISSION_CONTROL':'LOBBY',
              isHost: isMaster,
              role: playerNumber <= (targetRoom.activePlayerCount || 2) ? 'active' : 'spectator',
              connected: true
            }
          };

          targetRoom.players.push(player);

          if (isMaster) {
            targetRoom.masterPlayerId = user.id;
          }
        }

        seatLobby(targetRoom);
        const role = player.isMaster ? 'host' : (player.playerNumber <= (targetRoom.activePlayerCount || 2) ? 'player' : 'spectator');
        recordRoomJoin(user.id, {
          roomCode: normalizedRoomId,
          role,
          mission: targetRoom.currentMission || 'mars-rover'
        });

        console.log(`[Player Joined]: ${user.profile.name} (#${player.playerNumber}) in room ${normalizedRoomId}. Host: ${player.isMaster}`);

        // Notify joined phone
        sendToSocket(ws, {
          type: 'JOIN_SUCCESS', token:player.token,
          roomId: normalizedRoomId,
          isReconnection,
          player: serializePlayer(player),
          isMaster: player.isMaster,
          isHost: player.isMaster,
          masterPlayerId: targetRoom.masterPlayerId,
          room: serializeRoom(targetRoom)
        });

        // Send full replicated state snapshot for instant rehydration
        sendToSocket(ws, {
          type: 'SYNC_FULL_STATE',
          roomId: normalizedRoomId,
          screenState: targetRoom.screenState,
          masterPlayerId: targetRoom.masterPlayerId,
          devices: targetRoom.players.map(p => ({
            id: p.id,
            playerNumber: p.playerNumber,
            isHost: p.isMaster,
            connected: p.connected,
            state: p.state
          })),
          selfState: player.state
        });
        if(targetRoom.round?.snapshot)sendToSocket(ws,targetRoom.round.snapshot);

        // Notify room (Big Screen & other players)
        broadcastToRoom(normalizedRoomId, {
          type: isReconnection ? 'PLAYER_RECONNECTED' : 'PLAYER_JOINED',
          player: serializePlayer(player),
          room: serializeRoom(targetRoom)
        }, ws.socketId);

        // Broadcast device state change diff
        broadcastToRoom(normalizedRoomId, {
          type: 'DEVICE_STATE_CHANGE',
          deviceId: player.id,
          playerNumber: player.playerNumber,
          isScreen: false,
          state: player.state,
          diff: player.state
        }, ws.socketId);

        break;
      }

      // 4b. REPLICATED DEVICE STATE CHANGE (AirConsole Channel 2)
      case 'SET_STATE': {
        const room = rooms[roomId];
        if (!room) return;
        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        const requested=payload.state||msg.state||{};
        const diff={};
          if(room.currentMission==='LOBBY'&&classes.includes(requested.rover))diff.rover=requested.rover;
        if(typeof requested.isReady==='boolean')diff.isReady=requested.isReady;
        if(/^#[a-f0-9]{6}$/i.test(requested.color))diff.color=requested.color;
        if(typeof requested.playerName==='string')diff.playerName=requested.playerName.trim().slice(0,24);
        if(requested.view==='LOBBY')diff.view='LOBBY';
        player.state = { ...(player.state || {}), ...diff };

        if (diff.playerName) {
          player.name = diff.playerName;
          saveUser({ id: player.id, name: diff.playerName });
        }

        // Broadcast diff and full device state to room
        broadcastToRoom(roomId, {
          type: 'DEVICE_STATE_CHANGE',
          deviceId: player.id,
          playerNumber: player.playerNumber,
          isScreen: false,
          state: player.state,
          diff
        });
        break;
      }

      // 4c. SCREEN STATE CHANGE
      case 'SET_SCREEN_STATE': {
        const room = rooms[roomId];
        if (!room) return;
        const diff = payload.state || msg.state || {};
        room.screenState = { ...(room.screenState || {}), ...diff };

        broadcastToRoom(roomId, {
          type: 'SCREEN_STATE_CHANGE',
          state: room.screenState,
          diff
        });
        break;
      }

      // 4d. MASS VIEW SWITCHING (e.g. Screen directs controllers to MISSION or LOBBY)
      case 'SET_CONTROLLERS_VIEW': {
        const room = rooms[roomId];
        if (!room) return;

        // Verify Host if sent by a controller socket
        if (playerId && !ws.isBigScreen && playerId !== room.masterPlayerId) {
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'UNAUTHORIZED_HOST',
            message: 'Only the Host can switch controllers view.'
          });
          return;
        }

        const targetView = payload.view || msg.view || 'LOBBY';
        const missionId = payload.missionId || msg.missionId || null;

        if (room.bigScreenWs !== ws && targetView === 'MISSION_CONTROL') return;
        if(targetView==='LOBBY' && ((msg.alpha && (![ '12','13','14'].includes(msg.alpha)||msg.capacity!==4)) ||
            (msg.capacity!==undefined && ![2,3,4].includes(msg.capacity)))) {
          return sendToSocket(ws,{type:'ERROR',code:'INVALID_FORMAT',message:'Invalid capacity or Alpha assignment'});
        }
        if (targetView==='MISSION_CONTROL' && missionId==='MARS_ROVER') {
          const seats = room.players.filter(p=>p.connected && !p.spectator && p.playerNumber<=room.activePlayerCount);
          if (room.currentMission!=='LOBBY' || seats.length+Number(!!room.localDriver)!==room.activePlayerCount ||
              seats.some(p=>!p.isMaster && !p.state.isReady)) return sendToSocket(ws,{type:'ERROR',message:'Waiting for ready drivers'});
        }
        room.currentMission = targetView === 'LOBBY' ? 'LOBBY' : (missionId || 'MISSION');
        if (targetView === 'LOBBY') {
          room.round=null;
          room.mode=typeof msg.mode==='string'&&Object.hasOwn(modes,msg.mode)?msg.mode:'Classic';
          room.screenState.isPaused=false;
          room.localDriver = !!msg.localDriver;
          room.localId=room.localDriver?msg.localId:null;
          if(room.localId&&!getUserById(room.localId))saveUser({id:room.localId,name:String(msg.localName||'Explorer')});
          if ([2,3,4].includes(msg.capacity)) room.activePlayerCount=msg.capacity;
          room.pair = room.activePlayerCount===4 && ['12','13','14'].includes(msg.alpha) ? [...msg.alpha].map(Number) : null;
          room.screenState.activePlayerCount=room.activePlayerCount;
          seatLobby(room);
        }
        if (targetView === 'MISSION_CONTROL' && missionId === 'MARS_ROVER') {
          room.raceScores = Array(room.activePlayerCount+1).fill(0);
          room.visits = room.raceScores.map(()=>new Set());
          room.matchId=randomUUID();
          room.round=createRound(typeof msg.mode==='string'?msg.mode:'Classic',room.activePlayerCount,room.pair,parseInt(room.matchId,16),msg.shift,msg.laps);
          if(room.round){
            room.round.ids=room.round.pilots.map(p=>{
              const driver=room.players.find(d=>d.playerNumber===p.n&&!d.spectator);
              const rover=driver?.state.rover||(!driver&&msg.rover);
              p.rover=classes.includes(rover)?rover:'Pathfinder';
              return driver?.id||room.localId;
            });
          }
          room.started=Date.now();
          room.winner = null;
          for (const driver of room.players) {
            driver.completed = false;
            driver.score = 0;
            driver.rank = driver.playerNumber;
          }
        }

        room.players.forEach(p => {
          if (p.state) {
            p.state.view = targetView;
            if (missionId) p.state.missionId = missionId;
          }
        });

        broadcastToRoom(roomId, {
          type: 'CONTROLLERS_VIEW_CHANGED',
          view: targetView,
          missionId,
          room: serializeRoom(room)
        });
        break;
      }

      // 4e. ACTIVE PLAYERS CONFIGURATION (AirConsole setActivePlayers)
      case 'SET_ACTIVE_PLAYERS': {
        const room = rooms[roomId];
        if (!room) return;

        // Verify Host if sent by a controller
        if (playerId && playerId !== room.masterPlayerId) {
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'UNAUTHORIZED_HOST',
            message: 'Only the Host can configure active players count.'
          });
          return;
        }

        const count = msg.count;
        if (![2,3,4].includes(count) || room.currentMission!=='LOBBY' || room.pair) return;
        room.activePlayerCount = count;
        room.players.forEach((p, idx) => {
          const role = (p.playerNumber <= count) ? 'active' : 'spectator';
          if (p.state) {
            p.state.role = role;
          }
        });

        broadcastToRoom(roomId, {
          type: 'ACTIVE_PLAYERS_CHANGED',
          activePlayerCount: count,
          players: room.players.map(serializePlayer)
        });
        break;
      }

      // 4f. DEVICE REQUESTS FULL STATE RE-SYNC
      case 'REQUEST_FULL_SYNC': {
        const room = rooms[roomId];
        if (!room) return;
        const player = room.players.find(p => p.id === playerId);
        sendToSocket(ws, {
          type: 'SYNC_FULL_STATE',
          roomId,
          screenState: room.screenState,
          masterPlayerId: room.masterPlayerId,
          devices: room.players.map(p => ({
            id: p.id,
            playerNumber: p.playerNumber,
            isHost: p.isMaster,
            connected: p.connected,
            state: p.state
          })),
          selfState: player ? player.state : null
        });
        break;
      }

      // 5. MASTER REMOTE NAVIGATION (ONLY MASTER CAN EXECUTE)
      case 'MASTER_NAVIGATE': {
        const room = rooms[roomId];
        if (!room) return;

        if (room.masterPlayerId !== playerId) {
          console.warn(`[Security] Rejected MASTER_NAVIGATE from non-master player ${playerId}`);
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'UNAUTHORIZED_MASTER',
            message: 'Only the Master player can navigate the mission console.'
          });
          return;
        }

        console.log(`[Master Command]: ${payload.action} -> ${payload.target || ''} by ${playerId}`);
        
        // Broadcast navigation command to Big Screen
        broadcastToRoom(roomId, {
          type: 'MASTER_NAVIGATE',
          action: payload.action,
          target: payload.target
        });
        break;
      }

      // 6. ROVER MOVEMENT (MARS MISSION)
      case 'ROVER_MOVE': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        // Spectators cannot drive rovers
        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        const validDirections = ['up', 'down', 'left', 'right', 'boost', 'brake'];
        if (!payload.direction || !validDirections.includes(payload.direction)) return;

        // Forward input directly to Big Screen
        if (room.bigScreenWs && room.bigScreenWs.readyState === WebSocket.OPEN) {
          sendToSocket(room.bigScreenWs, {
            type: 'ROVER_MOVE',
            playerNumber: player.playerNumber,
            playerId: player.id,
            direction: payload.direction, // 'up', 'down', 'left', 'right', 'boost', 'brake'
            active: payload.active !== false
          });
        }
        break;
      }

      case 'ROVER_STOP': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        if (room.bigScreenWs && room.bigScreenWs.readyState === WebSocket.OPEN) {
          sendToSocket(room.bigScreenWs, {
            type: 'ROVER_STOP',
            playerNumber: player.playerNumber,
            playerId: player.id
          });
        }
        break;
      }

      case 'ROVER_MOVE_STATE': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        const rawKeys = payload.keys || payload;
        const sanitizedKeys = {};
        ['forward', 'backward', 'left', 'right', 'boost', 'brake'].forEach(dir => {
          if (typeof rawKeys[dir] === 'boolean') {
            sanitizedKeys[dir] = rawKeys[dir];
          }
        });

        if (room.bigScreenWs && room.bigScreenWs.readyState === WebSocket.OPEN) {
          sendToSocket(room.bigScreenWs, {
            type: 'ROVER_MOVE_STATE',
            playerNumber: player.playerNumber,
            playerId: player.id,
            keys: sanitizedKeys
          });
        }
        break;
      }

      // 7. PHOTO MODE TOGGLE (A BUTTON)
      case 'PHOTO_MODE_START': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        player.photoMode = true;
        player.sampleMode = false;

        // Broadcast to big screen and back to player
        broadcastToRoom(roomId, {
          type: 'PHOTO_MODE_START',
          playerNumber: player.playerNumber,
          playerId: player.id
        });
        break;
      }

      // 8. SAMPLE MODE TOGGLE (B BUTTON)
      case 'SAMPLE_MODE_START': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        player.sampleMode = true;
        player.photoMode = false;

        // Broadcast to big screen and back to player
        broadcastToRoom(roomId, {
          type: 'SAMPLE_MODE_START',
          playerNumber: player.playerNumber,
          playerId: player.id
        });
        break;
      }

      // 9. ACTION / CONFIRM (C BUTTON IN PHOTO MODE)
      case 'CAPTURE_PHOTO': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (!player) return;

        if (player.playerNumber > (room.activePlayerCount || 2) || (player.state && player.state.role === 'spectator')) {
          return;
        }

        player.photoMode = false;
        broadcastToRoom(roomId, {
          type: 'CAPTURE_PHOTO',
          playerNumber: player.playerNumber,
          playerId: player.id,
          payload: payload
        });
        break;
      }

      // 10. ACTION / CONFIRM (C BUTTON IN SAMPLE MODE)
      case 'COLLECT_SAMPLE': {
        const room = rooms[roomId];
        const player = room?.players.find(p => p.ws === ws && p.id === playerId);
        if (!player || player.playerNumber > room.activePlayerCount) return;
        player.sampleMode = false;
        broadcastToRoom(roomId, {type:'COLLECT_SAMPLE',playerNumber:player.playerNumber,playerId});
        break;
      }

      // Only the screen simulates position. Controllers submit actions, never points.
      case 'ROVER_CHECKPOINT': {
        const room = rooms[roomId];
        const n = payload.playerNumber;
        if (!room || room.bigScreenWs !== ws || room.currentMission !== 'MARS_ROVER' ||
            !room.raceScores || room.winner || !(Number.isInteger(n) && n>=1 && n<=room.activePlayerCount)) return;
        if (!REGION_IDS.includes(payload.zoneId) || room.visits[n].has(payload.zoneId) ||
            payload.score !== room.raceScores[n] + REGION_POINTS) return;
        room.visits[n].add(payload.zoneId);
        room.raceScores[n] = room.visits[n].size * REGION_POINTS;
        if(room.pair) for(let i=1;i<=4;i++) {
          if(teamOf(i,room.pair)===teamOf(n,room.pair)) {
            room.visits[i].add(payload.zoneId);
            room.raceScores[i]=room.raceScores[n];
          }
        }
        for (const driver of room.players) {
          if (driver.playerNumber > room.activePlayerCount) continue;
          driver.score = room.raceScores[driver.playerNumber];
          driver.rank = standings(room.raceScores.slice(1)).indexOf(driver.playerNumber)+1;
        }
        broadcastToRoom(roomId, {type:'SCORE_UPDATE', playerNumber:n, added:REGION_POINTS,
          score:payload.score,players:room.players.map(serializePlayer)});
        break;
      }

      case 'RACE_FEED': {
        if(current?.bigScreenWs===ws && current.currentMission==='MARS_ROVER' &&
            Array.isArray(msg.drivers) && msg.drivers.length===current.activePlayerCount) {
          broadcastToRoom(roomId,{type,drivers:msg.drivers},ws.socketId);
        }
        break;
      }
      case 'PLAYER_PROGRESS': {
        const room = rooms[roomId];
        if (room?.bigScreenWs !== ws) return;
        broadcastToRoom(roomId, {type:'PLAYER_PROGRESS',playerNumber:payload.playerNumber,progress:payload.progress});
        break;
      }

      case 'MISSION_COMPLETE': {
        const room = rooms[roomId];
        const n = payload.playerNumber;
        if (!room || room.bigScreenWs !== ws || room.currentMission !== 'MARS_ROVER' ||
            room.winner || !(Number.isInteger(n) && n>=1 && n<=room.activePlayerCount) || room.raceScores?.[n] !== FINISH_SCORE) return;
        if(room.pair && ![1,2,3,4].filter(i=>teamOf(i,room.pair)===teamOf(n,room.pair))
            .every(i=>payload.totals?.some(t=>t.num===i && t.photos>=1)))return;
        room.winner = n;
        const duration=Date.now()-room.started;
        const order=standings(room.raceScores.slice(1),n);
        for(const number of order){
          const driver=room.players.find(p=>p.playerNumber===number);
          const user=getUserById(driver?.id || (number===1 && room.localId));
          if(!user) continue;
          const results=user.roverHistory??=[];
          if(results.some(m=>m.match===room.matchId)) continue;
          const team=teamOf(number,room.pair);
          const win=team?team===teamOf(n,room.pair):n===number;
          const contribution=payload.totals?.find?.(x=>x.num===number);
          const photos=Math.min(999,Math.max(0,Number(contribution?.photos)||0));
          const samples=Math.min(3,Math.max(0,Number(contribution?.samples)||0));
          results.push({match:room.matchId,date:Date.now(),duration,rank:order.indexOf(number)+1,team,win,
            capacity:room.activePlayerCount,score:room.raceScores[number],samples,photos});
          const badges=user.roverBadges??={};
          const award=(key,yes)=>{if(yes&&!badges[key])badges[key]=Date.now()};
          award('First Tracks',true);award('Sample Collector',samples>0);award('Photographer',photos>0);
          award('Team Spirit',team&&win);award('Martian Champion',win);award('Mars Explorer',samples===3);
          award('Four-Way Champion',!team&&room.activePlayerCount===4&&win);
        }
        queueUsersWrite();
        room.currentMission = 'RESULTS';
        room.players.forEach(driver => {
          driver.completed = !driver.spectator && (driver.playerNumber === n || !!room.pair && teamOf(driver.playerNumber,room.pair)===teamOf(n,room.pair));
          if (driver.playerNumber <= room.activePlayerCount) driver.rank = standings(room.raceScores.slice(1),n).indexOf(driver.playerNumber)+1;
          driver.state.view = 'RESULTS';
        });
        broadcastToRoom(roomId, {type:'MISSION_COMPLETE',completedPlayerNumber:n,
          winnerPlayerNumber:n,players:room.players.map(serializePlayer)});
        break;
      }

      // 12. EXIT MODES (RETURN TO DRIVE)
      case 'EXIT_MODES': {
        const room = rooms[roomId];
        if (!room) return;

        const player = room.players.find(p => p.id === playerId);
        if (player) {
          player.photoMode = false;
          player.sampleMode = false;
        }

        broadcastToRoom(roomId, {
          type: 'EXIT_MODES',
          playerNumber: player ? player.playerNumber : payload.playerNumber
        });
        break;
      }

      // 13. PAUSE / RESUME SIMULATION (HOST ONLY IF FROM PHONE)
      case 'GAME_STATE_PAUSE': {
        const room = rooms[roomId];
        if (!room) return;

        // If sent from a controller, must be Host
        if (playerId && playerId !== room.masterPlayerId) {
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'UNAUTHORIZED_HOST',
            message: 'Only the Host can pause the simulation.'
          });
          return;
        }

        console.log(`[Simulation Paused] in room ${roomId}`);
        if (room.screenState) room.screenState.isPaused = true;
        for(const pilot of room.round?.pilots||[])pilot.keys={};

        broadcastToRoom(roomId, {
          type: 'GAME_STATE_PAUSE',
          pausedBy: playerId || 'BIG_SCREEN'
        });
        break;
      }

      case 'GAME_STATE_RESUME': {
        const room = rooms[roomId];
        if (!room) return;

        // If sent from a controller, must be Host
        if (playerId && playerId !== room.masterPlayerId) {
          sendToSocket(ws, {
            type: 'ERROR',
            code: 'UNAUTHORIZED_HOST',
            message: 'Only the Host can resume the simulation.'
          });
          return;
        }

        console.log(`[Simulation Resumed] in room ${roomId}`);
        if (room.screenState) room.screenState.isPaused = false;

        broadcastToRoom(roomId, {
          type: 'GAME_STATE_RESUME',
          resumedBy: playerId || 'BIG_SCREEN'
        });
        break;
      }

      default:
        console.log(`[WebSocket] Unhandled message type: ${type}`);
    }
  }

  function updateRankings(room) {
    if (!room || !room.players) return;
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    sorted.forEach((p, idx) => {
      p.rank = idx + 1;
    });
  }

  function handleDisconnect(ws) {
    const roomId = ws.roomId;
    if (!roomId || !rooms[roomId]) return;

    const room = rooms[roomId];

    if (ws.isBigScreen) {
      console.log(`[Big Screen Disconnected] from room ${roomId}`);
      if(room.bigScreenWs!==ws)return;
      room.bigScreenWs = null;
      if(room.localDriver&&room.round)Object.assign(room.round.pilots[0],{keys:{},voice:false,intent:null});
      room.expiry=setTimeout(()=>{
        for(const p of room.players){clearTimeout(p.reconnectTimer);p.ws?.close(4003,'Room closed')}
        delete rooms[roomId];
      },60000);
      return;
    }

    const player = room.players.find(p => p.id === ws.playerId);
    if (player) {
      // If this socket was already superseded by a newer connection for this player, ignore
      if (player.ws && player.ws !== ws) {
        console.log(`[Socket Closed] Stale socket closed for ${player.name} (${player.id}), active connection preserved.`);
        return;
      }

      broadcastToRoom(roomId,{type:'ROVER_STOP',playerNumber:player.playerNumber});
      player.connected = false;
      const disconnected=room.round?.pilots[player.playerNumber-1];
      if(disconnected&&!player.spectator)Object.assign(disconnected,{keys:{},voice:false,intent:null,offline:room.round.time,linkUntil:0});
      seatLobby(room);
      if (player.state) player.state.connected = false;
      console.log(`[Player Disconnected] ${player.name} (${player.id}) from room ${roomId}. Starting 60s grace period.`);

      // Broadcast device state change to inform all devices immediately
      broadcastToRoom(roomId, {
        type: 'DEVICE_STATE_CHANGE',
        deviceId: player.id,
        playerNumber: player.playerNumber,
        isScreen: false,
        state: player.state,
        diff: { connected: false }
      });

      broadcastToRoom(roomId, {
        type: 'PLAYER_LEFT',
        playerId: player.id,
        playerNumber: player.playerNumber,
        gracePeriodSeconds: 60,
        room: serializeRoom(room)
      });

      // If Master disconnected, transfer Master to next active player if one exists
      if (player.isMaster) {
        player.isMaster = false;
        if (player.state) player.state.isHost = false;

        room.masterPlayerId=null;
        const nextMaster = room.players.find(p => p.connected && !p.spectator && p.id !== player.id);
        if (nextMaster) {
          nextMaster.isMaster = true;
          if (nextMaster.state) nextMaster.state.isHost = true;
          room.masterPlayerId = nextMaster.id;
          console.log(`[Master Transferred] to ${nextMaster.name} due to host disconnect`);

          broadcastToRoom(roomId, {
            type: 'MASTER_TRANSFERRED',
            masterPlayerId: nextMaster.id,
            masterPlayerName: nextMaster.name,
            masterPlayerNumber: nextMaster.playerNumber,
            players: room.players.map(serializePlayer)
          });
        }
      }

      // Start 60-second grace timer to preserve slot
      if (player.reconnectTimer) clearTimeout(player.reconnectTimer);
      player.reconnectTimer = setTimeout(() => {
        const currentRoom = rooms[roomId];
        if (!currentRoom) return;

        const pIdx = currentRoom.players.findIndex(p => p.id === player.id);
        if (pIdx >= 0 && !currentRoom.players[pIdx].connected) {
          console.log(`[Grace Period Expired] Removing player ${player.name} (${player.id})`);
          currentRoom.players.splice(pIdx, 1);

          seatLobby(currentRoom);

          // If no master left and players remain, promote first connected
          if (!currentRoom.masterPlayerId && currentRoom.players.length > 0) {
            const firstConn = currentRoom.players.find(p => p.connected && !p.spectator);
            if(!firstConn)return;
            firstConn.isMaster = true;
            if (firstConn.state) firstConn.state.isHost = true;
            currentRoom.masterPlayerId = firstConn.id;
            broadcastToRoom(roomId, {
              type: 'MASTER_TRANSFERRED',
              masterPlayerId: firstConn.id,
              masterPlayerName: firstConn.name,
              masterPlayerNumber: firstConn.playerNumber,
              players: currentRoom.players.map(serializePlayer)
            });
          }

          broadcastToRoom(roomId, {
            type: 'PLAYER_REMOVED',
            playerId: player.id,
            room: serializeRoom(currentRoom)
          });
        }
      }, 60000);
    }
  }

  function serializePlayer(p) {
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId || (p.state && p.state.avatarId) || 'astronaut_01',
      avatarUrl: p.avatarUrl || `/avatars/${p.avatarId || (p.state && p.state.avatarId) || 'astronaut_01'}.png`,
      playerNumber: p.playerNumber,
      isMaster: p.isMaster,
      isHost: p.isMaster,
      score: p.score,
      rank: p.rank,
      completed: p.completed,
      connected: p.connected,
      photoMode: p.photoMode,
      sampleMode: p.sampleMode,
      state: p.state || {}
    };
  }

  function serializeRoom(room) {
    return {
      roomId: room.roomId,
      masterPlayerId: room.masterPlayerId,
      currentMission: room.currentMission, locked:!!room.locked,
      mode:room.round?.mode||room.mode||'Classic',match:room.matchId,
      display: room.localDriver ? "device" : "shared",
      activePlayerCount: room.activePlayerCount || 2,
      screenState: room.screenState || {
        view: 'LANDING',
        activeMission: null,
        isPaused: false,
        activePlayerCount: 2
      },
      players: room.players.map(serializePlayer)
    };
  }

  server.listen(PORT, '0.0.0.0', () => {
    const localIp = getLocalIpAddress();
    console.log(`\n======================================================`);
    console.log(`  IN THE OUTER // AIRCONSOLE MULTIPLAYER SYSTEM`);
    console.log(`  Big Screen: http://localhost:${PORT}`);
    console.log(`  Phone Controller: http://${localIp}:${PORT}/controller`);
    console.log(`  WebSocket Endpoint: ws://<host>:${PORT}/ws`);
    console.log(`======================================================\n`);
  });

  const shutdown = () => {
    console.log('\n[Server] Graceful shutdown initiated. Closing WebSocket & HTTP servers...');
    clearInterval(pingInterval);
    wss.clients.forEach((client) => {
      try {
        client.close(1001, 'Server shutting down');
      } catch (e) {}
    });
    wss.close(() => {
      server.close(() => {
        console.log('[Server] Shutdown complete.');
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch(err => {
  console.error('[Server] Fatal startup error:', err);
});

