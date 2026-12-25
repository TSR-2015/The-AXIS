import { launch, sites, step } from './Flight.js';
import { draw, landscape } from './Landscape.js';
import './descent.css';

class Descent {
  start(root, exit, progress) {
    this.root = root;
    this.progress = progress;
    this.level = this.score = this.time = 0;
    root.innerHTML = `
      <canvas aria-label="Mercury landing zone"></canvas>
      <header><button data-exit>‹ Missions</button><strong></strong><button data-pause>Pause</button></header>
      <div class="flight-data"><span>Altitude<b></b></span><span>Descent ≤ 5<b></b></span>
        <span>Drift ≤ 3<b></b></span><span>Fuel<b></b></span></div>
      <div class="flight-panel" role="status"><small></small><h2></h2><p></p><button data-go></button></div>
      <footer><button data-key="left">◀ Left</button><button data-key="burn">▲ Thrust</button><button data-key="right">Right ▶</button></footer>`;
    const find = selector => root.querySelector(selector);
    this.ctx = find('canvas').getContext('2d');
    this.values = root.querySelectorAll('b');
    this.panel = find('.flight-panel');
    this.pauseButton = find('[data-pause]');
    find('[data-exit]').onclick = exit;
    this.pauseButton.onclick = () => this.pause();
    this.keys = new Map();
    this.events = new AbortController();
    const options = {signal:this.events.signal};
    const controls = {ArrowUp:'burn',Space:'burn',KeyW:'burn',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
    window.addEventListener('keydown', e => {
      if (!this.running || !controls[e.code]) return;
      e.preventDefault();
      this.keys.set(e.code,controls[e.code]);
    },options);
    window.addEventListener('keyup', e => this.keys.delete(e.code), options);
    window.addEventListener('blur', () => this.pause(), options);
    for(const button of root.querySelectorAll('[data-key]')) {
      button.onpointerdown = e => {
        if (!this.running) return;
        button.setPointerCapture(e.pointerId);
        this.keys.set(e.pointerId,button.dataset.key);
      };
      button.onlostpointercapture = e => this.keys.delete(e.pointerId);
    }
    this.prepare();
    this.message('Mercury Descent','Land on three glowing pads. Steer with ← → and use ↑ or Space for thrust. On touchscreens, hold the buttons below. Keep both speeds green at touchdown.', 'Begin descent', () => this.fly());
  }

  prepare() {
    this.flight = launch(sites[this.level]);
    this.background = null;
    this.root.querySelector('strong').textContent = '0'+(this.level+1)+' / 03 · '+this.flight.site.name;
    this.update(0);
  }

  message(title,detail,label,action) {
    this.running = false;
    this.keys.clear();
    this.pauseButton.disabled = true;
    this.panel.hidden = false;
    this.panel.querySelector('small').textContent = 'MERCURY   /   '+this.score+' PTS';
    this.panel.querySelector('h2').textContent = title;
    this.panel.querySelector('p').textContent = detail;
    const button = this.panel.querySelector('button');
    button.textContent = label;
    button.onclick = action;
  }

  fly() {
    this.panel.hidden = true;
    this.pauseButton.disabled = false;
    this.running = true;
    document.activeElement?.blur();
  }

  pause() {
    if(this.running) this.message('Flight paused','Hold thrust to slow the fall. Countersteer to cancel drift.', 'Resume',()=>this.fly());
  }

  finish() {
    const f = this.flight;
    if (!f.points) {
      this.message(f.result,'Aim for the green pad. Land at 5 m/s or slower with no more than 3 m/s sideways drift.', 'Retry site',()=>{this.prepare(); this.fly()});
      return;
    }
    this.score += f.points;
    this.time += f.time;
    const detail = '+'+f.points+' points · '+Math.round(f.fuel)+' fuel left';
    if(this.level < sites.length-1) {
      this.message('Touchdown',detail,'Next site',()=>{this.level++; this.prepare(); this.fly()});
    } else {
      const time = String(Math.floor(this.time/60)).padStart(2,'0')+':'+(this.time%60).toFixed(2).padStart(5,'0');
      this.progress.completeMission('mission_6',this.score,3,time);
      this.message('All sites secured',detail+' · Flight time '+time,'Fly again',()=>{
        this.level = this.score = this.time = 0;
        this.prepare();
        this.fly();
      });
    }
  }

  update(delta) {
    const c = this.ctx, f = this.flight;
    const ratio = Math.min(devicePixelRatio,2);
    const w = Math.round(this.root.clientWidth*ratio), h = Math.round(this.root.clientHeight*ratio);
    if(!w || !h) return;
    if(!this.background || c.canvas.width!==w || c.canvas.height!==h) {
      c.canvas.width=w;
      c.canvas.height=h;
      this.background=landscape(w,h,this.level);
    } else if(!this.running && delta) return;
    if(this.running) {
      const keys = new Set(this.keys.values());
      const steer = Number(keys.has('right'))-Number(keys.has('left'));
      for(let remaining=Math.min(delta,.1); remaining>0; remaining-=1/120)
        step(f,Math.min(remaining,1/120),steer,keys.has('burn'));
      if(f.result) this.finish();
    }
    const data = [Math.round(f.altitude)+' m', f.vy.toFixed(1)+' m/s', f.vx.toFixed(1)+' m/s', Math.floor(f.fuel)];
    this.values.forEach((el,i)=>{
      el.textContent=data[i];
      el.classList.toggle('danger',[false,f.vy>5,Math.abs(f.vx)>3,f.fuel<15][i]);
    });
    draw(c,this.background,f);
  }

  stop() {
    this.events.abort();
    this.running = false;
    this.root.replaceChildren();
    this.background = this.ctx = this.panel = this.values = this.pauseButton = null;
  }
}

export const descent = new Descent();
