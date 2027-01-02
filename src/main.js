import './style.css';
import './ui/landing.css';
import './ui/lobby.css';
import './ui/missions.css';
import './ui/profile.css';
import './ui/axis-theme.css';
import './ui/flight.css';
import { EngineInstance } from './core/Engine.js';
import { CameraInstance } from './camera/CameraManager.js';
import { UIInstance } from './ui/UIManager.js';
import {driverPreferences} from './ui/DriverPreferences.js';
import { GameStateInstance } from './managers/GameStateManager.js';
import { MultiplayerInstance } from './network/MultiplayerManager.js';
import { ProfileInstance } from './managers/ProfileManager.js';
import { InputManagerInstance } from './core/InputManager.js';

// Bootstrapping the IN THE OUTER application
function bootstrap() {
  try {
    // 1. Initialize the Core Three.js Engine with the container mounting point
    EngineInstance.init('canvas-container');
    window.__engine = EngineInstance;
    window.__gameState = GameStateInstance;
    window.__camera = CameraInstance;
    window.UIInstance = UIInstance;

    // 2. Initialize the perspective camera and orbit controls
    CameraInstance.init(EngineInstance.renderer.domElement);

    // 3. Connect active camera to the rendering passes
    EngineInstance.setCamera(CameraInstance.activeCamera);

    // 4. Hook the camera update function into the engine's animation tick callback list
    EngineInstance.registerUpdateCallback((delta, time) => {
      CameraInstance.update(delta, time);
    });

    // 5. Initialize UIManager listeners ( Procurement cards, tab actions, buttons clicks)
    UIInstance.init();

    driverPreferences();

    // 5c. Initialize Player Profile System
    ProfileInstance.onProfileChange = (profile) => {
      UIInstance.syncProfileDOM();
      UIInstance.renderProfileAvatars();
      MultiplayerInstance.updateLocalProfile(profile);
    };
    ProfileInstance.init();

    // 5d. Initialize Unified Device & Input Manager (Keyboard + Virtual Touchscreen Joystick)
    InputManagerInstance.init();
    window.InputManager = InputManagerInstance;

    // 6. Initialize Game State lifecycle machine (triggers Loading progress bar)
    GameStateInstance.init();

    // 7. Initialize Multiplayer AirConsole Network Manager
    MultiplayerInstance.init();

    console.log("THE AXIS // CORE INITIALIZED SUCCESSFULLY");
  } catch (error) {
    console.error("Critical error during THE AXIS bootstrapping:", error);
    document.querySelector('#loading-screen').classList.remove('active');
    document.querySelector('#landing-page').classList.add('active');
    const area=document.querySelector('.galactic-hero-actions');
    const message=document.createElement('p');
    message.textContent='3D graphics could not start. Enable WebGL and reload, or play the space quiz.';
    const link=document.createElement('a');
    link.href='/quiz.html';
    link.textContent='Play K.O.A.Q.';
    area.replaceChildren(message,link);
    document.querySelector('.galactic-top-nav').hidden=true;
  }
}

// Start game when DOM is loaded or immediately if already parsed
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
import './ui/navigation.css';

import './ui/expedition.css';
import { AudioInstance } from './managers/AudioManager.js';
import './ui/orb.css';
import './ui/frontier.css';
import { modes,shifts } from './missions/FrontierRound.js';
const shiftChoice=document.querySelector('#shift-type');
const lapChoice=document.querySelector('#rush-laps');
for(const name of shifts)shiftChoice.add(new Option(name,name));
const mode=document.querySelector('#frontier-mode');
for(const name of Object.keys(modes))mode.add(new Option(name,name));
mode.onchange=()=>{
  document.querySelector('#class-choice').hidden=mode.value==='Classic';
  const longRound=['Expedition','Last Signal'].includes(mode.value);
  document.querySelector('#shift-choice').hidden=!longRound;
  document.querySelector('#lap-choice').hidden=mode.value!=='Rover Rush';
  shiftChoice.options[1].disabled=mode.value==='Last Signal';
  if(shiftChoice.selectedOptions[0]?.disabled)shiftChoice.selectedIndex=0;
  document.querySelector('#mode-description').textContent=modes[mode.value]+
    (mode.value==='Expedition'?' In teams, ping your clue and enter your partner’s symbol at separate terminals within 5s. Paired actions grant +10% on the next deposit.':'')+
    (mode.value==='Classic'?'':' Team scores add up. Ties favor the earlier score, then share placement.');
  document.querySelector('#round-rules').textContent=mode.value+' · '+document.querySelector('#mode-description').textContent+
    (mode.value==='Classic'?'':' Drive through cyan crystals for pickups. Use, ping or assist near a teammate.')+
    (longRound?' At 6 min · '+shiftChoice.value+' for 60s.':'')+
    (mode.value==='Rover Rush'?' '+lapChoice.selectedOptions[0].textContent+'. Return to base after every eight gates.':'');
};
shiftChoice.onchange=mode.onchange;
lapChoice.onchange=mode.onchange;
mode.onchange();
const portal=document.querySelector('#quiz-orb');
new IntersectionObserver(([entry])=>portal.classList.toggle('sleep',!entry.isIntersecting)).observe(portal);
portal.onpointerenter=()=>AudioInstance.playHover();
document.addEventListener('pointerdown',event=>{
  if(!portal.contains(event.target)) portal.classList.remove('open');
});
portal.onkeydown=e=>{if(e.key==='Escape')portal.classList.remove('open')};
portal.onclick=e=>{
  if(e.ctrlKey||e.metaKey) return;
  e.preventDefault();
  if(e.detail && matchMedia('(hover:none)').matches && !portal.classList.contains('open')){
    portal.classList.add('open');return;
  }
  AudioInstance.playTransition();
  portal.classList.add('launch');
  setTimeout(()=>location.assign(portal.href),matchMedia('(prefers-reduced-motion:reduce)').matches?0:430);
};
window.addEventListener('pageshow',()=>portal.classList.remove('launch','open'));

// Stay in the browser window until the player explicitly opts in.
const windowMode = document.getElementById('window-mode');
if (windowMode && document.fullscreenEnabled) {
  windowMode.hidden = false;
  document.addEventListener('fullscreenchange', () => {
    windowMode.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
  });
  windowMode.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      windowMode.textContent = 'Fullscreen unavailable · Retry';
    }
  });
}
