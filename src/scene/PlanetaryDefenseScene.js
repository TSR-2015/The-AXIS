import { DefenseBodies, bloom, scan } from './DefenseBodies.js';
import { PlanetaryDefenseVisualsInstance } from './PlanetaryDefenseVisuals.js';

class PlanetaryDefenseScene {
  constructor() {
    this.container = null;
    this.canvas = null;
    this.ctx = null;
    this.animFrameId = null;

    this.currentSceneData = null;
    this.time = 0;

    // Cinematic Camera Properties
    this.cameraZoom = 1.0;
    this.targetZoom = 1.0;
    this.cameraOffsetX = 0;
    this.cameraOffsetY = 0;
    this.targetOffsetX = 0;
    this.targetOffsetY = 0;

    // Camera Shake
    this.shakeIntensity = 0;

    // Starfield
    this.stars = [];
    this.initStarfield();

    // Kinetic Impact Particle Ejecta
    this.particles = [];

    // Image caches to avoid re-rendering canvases every frame
    this.cachedImages = {};
    this.resizeHandler = this.onResize.bind(this);
  }

  initStarfield() {
    this.stars = [];
    for (let i = 0; i < 220; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        size: Math.random() * 2.2 + 0.4,
        speed: Math.random() * 0.04 + 0.01,
        alpha: Math.random() * 0.7 + 0.3
      });
    }
  }

  init(containerEl) {
    this.cameraZoom=1;
    this.cameraOffsetX=this.cameraOffsetY=0;
    this.container = containerEl;
    if (!this.container) return;

    this.container.innerHTML = '';
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.container.clientWidth || 1280;
    this.canvas.height = this.container.clientHeight || 720;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    window.addEventListener('resize', this.resizeHandler);
    try {
      this.bodies = new DefenseBodies();
    } catch (error) {
      console.warn('Using 2D defense graphics', error);
    }
    this.startAnimationLoop();
  }

  onResize() {
    this.cachedImages = {};
    if (!this.container || !this.canvas) return;
    this.canvas.width = this.container.clientWidth || 1280;
    this.canvas.height = this.container.clientHeight || 720;
  }

  setSceneData(sceneData) {
    this.currentSceneData = sceneData;
    this.time = 0;

    // Configure camera targets based on the specific scene
    const bgId = sceneData ? sceneData.bgId : 'BG_A_MISSION_CONTROL';
    this.configureCameraForBackground(bgId);

    this.particles.length = 0;
    this.shakeIntensity = 0;
    this.hit = false;
    this.cachedImages = {};
    if (bgId === 'BG_H_FRAGMENTATION') this.triggerFragmentationPullback();
  }

  configureCameraForBackground(bgId) {
    switch (bgId) {
      case 'BG_A_MISSION_CONTROL':
        this.targetZoom = 1.06;
        this.targetOffsetX = 0;
        this.targetOffsetY = -15;
        break;

      case 'BG_B_ASTEROID_TRACKING':
        this.targetZoom = 1.18;
        this.targetOffsetX = 50;
        this.targetOffsetY = 0;
        break;

      case 'BG_C_RECONNAISSANCE':
        this.targetZoom = 1.05;
        this.targetOffsetX = -30;
        this.targetOffsetY = 0;
        break;

      case 'BG_D_ASTEROID_SURFACE':
        this.targetZoom = 1.25;
        this.targetOffsetX = 0;
        this.targetOffsetY = 30;
        break;

      case 'BG_E_INTERNAL_STRUCTURE':
        this.targetZoom = 1.1;
        this.targetOffsetX = 0;
        this.targetOffsetY = 0;
        break;

      case 'BG_F_KINETIC_IMPACT':
        this.targetZoom = 1.2;
        this.targetOffsetX = 40;
        this.targetOffsetY = 0;
        break;

      case 'BG_G_GRAVITY_TRACTOR':
        this.targetZoom = 1.08;
        this.targetOffsetX = -20;
        this.targetOffsetY = 0;
        break;

      case 'BG_H_FRAGMENTATION':
        this.targetZoom = 0.92; // Pull back to show diverging cloud
        this.targetOffsetX = 0;
        this.targetOffsetY = 0;
        break;

      case 'BG_I_SAMPLE_COLLECTION':
        this.targetZoom = 1.15;
        this.targetOffsetX = 30;
        this.targetOffsetY = -20;
        break;

      case 'BG_J_SAMPLE_ANALYSIS':
        this.targetZoom = 1.05;
        this.targetOffsetX = 0;
        this.targetOffsetY = 0;
        break;

      default:
        this.targetZoom = 1.0;
        this.targetOffsetX = 0;
        this.targetOffsetY = 0;
    }
  }

  triggerImpactShake(impactX, impactY) {
    this.shakeIntensity = 22;
    this.particles = [];
    // Generate collision ejecta particles
    for (let i = 0; i < 70; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 8 + 2;
      this.particles.push({
        x: impactX,
        y: impactY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: Math.random() * 4 + 1.5,
        color: Math.random() > 0.4 ? '#f59e0b' : '#ef4444',
        alpha: 1.0
      });
    }
  }

  triggerFragmentationPullback() {
    this.targetZoom = 0.85;
    this.shakeIntensity = 8;
  }

  startAnimationLoop() {
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    let last = performance.now();
    const render = now => {
      this.delta = Math.max(0,Math.min(.06,(now-last)/1000));
      last = now;
      this.time += this.delta;
      this.updateCamera();
      this.draw();
      this.animFrameId = requestAnimationFrame(render);
    };
    this.animFrameId = requestAnimationFrame(render);
  }

  updateCamera() {
    this.cameraZoom += (this.targetZoom - this.cameraZoom) * 0.04;
    this.cameraOffsetX += (this.targetOffsetX - this.cameraOffsetX) * 0.04;
    this.cameraOffsetY += (this.targetOffsetY - this.cameraOffsetY) * 0.04;

    if (this.shakeIntensity > 0) {
      this.shakeIntensity *= 0.9;
      if (this.shakeIntensity < 0.2) this.shakeIntensity = 0;
    }

    // Update Ejecta Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * this.delta * 60;
      p.y += p.vy * this.delta * 60;
      p.alpha -= this.delta * .9;
      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  draw() {
    if (!this.ctx || !this.canvas) return;
    const w = this.canvas.width;
    const h = this.canvas.height;

    this.ctx.fillStyle="#02040a";
    this.ctx.fillRect(0,0,w,h);

    // Apply Camera Zoom, Offset, and Impact Shake
    this.ctx.save();

    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;

    this.ctx.translate(w / 2 + this.cameraOffsetX + shakeX, h / 2 + this.cameraOffsetY + shakeY);
    this.ctx.scale(this.cameraZoom, this.cameraZoom);
    this.ctx.translate(-w / 2, -h / 2);

    const bgId = this.currentSceneData ? this.currentSceneData.bgId : 'BG_A_MISSION_CONTROL';

    // Render corresponding Background
    switch (bgId) {
      case 'BG_A_MISSION_CONTROL':
        this.drawBackgroundA_MissionControl(w, h);
        break;

      case 'BG_B_ASTEROID_TRACKING':
        this.drawBackgroundB_AsteroidTracking(w, h);
        break;

      case 'BG_C_RECONNAISSANCE':
        this.drawBackgroundC_Reconnaissance(w, h);
        break;

      case 'BG_D_ASTEROID_SURFACE':
        this.drawBackgroundD_AsteroidSurface(w, h);
        break;

      case 'BG_E_INTERNAL_STRUCTURE':
        this.drawBackgroundE_InternalStructure(w, h);
        break;

      case 'BG_F_KINETIC_IMPACT':
        this.drawBackgroundF_KineticImpact(w, h);
        break;

      case 'BG_G_GRAVITY_TRACTOR':
        this.drawBackgroundG_GravityTractor(w, h);
        break;

      case 'BG_H_FRAGMENTATION':
        this.drawBackgroundH_Fragmentation(w, h);
        break;

      case 'BG_I_SAMPLE_COLLECTION':
        this.drawBackgroundI_SampleCollection(w, h);
        break;

      case 'BG_J_SAMPLE_ANALYSIS':
        this.drawBackgroundJ_SampleAnalysis(w, h);
        break;

      default:
        this.drawBackgroundA_MissionControl(w, h);
    }

    // Render Ejecta Particles if any
    this.drawParticles();

    // Render Mission Control Tactical HUD Frame
    this.ctx.restore();
    this.drawTacticalHUD(w, h);
  }

  // -------------------------------------------------------------
  // BACKGROUND A: PRIMARY MISSION CONTROL
  // -------------------------------------------------------------
  drawBackgroundA_MissionControl(w, h) {
    this.drawStarfield(w,h);
    const c=this.ctx, x=w*.34, y=h*.41, r=Math.min(w*.19,h<540?h*.215:h*.27);
    this.planet(x,y,r);
    c.save();
    c.translate(x,y);
    c.rotate(-.21);
    for(let i=0;i<3;i++) {
      c.strokeStyle='rgba(83,195,255,.38)';
      c.beginPath();
      c.ellipse(0,0,r*(1.36+i*.39),r*(.43+i*.2),0,0,Math.PI*2);
      c.stroke();
      const a=this.time*.5+i*2;
      bloom(c,Math.cos(a)*r*(1.36+i*.39),Math.sin(a)*r*(.43+i*.2),8,'#55ccff');
    }
    c.restore();
    const ax=w*.71, ay=h*.36;
    c.save();
    c.strokeStyle='#ff896b';
    c.lineWidth=2;
    c.setLineDash([8,7]);
    c.lineDashOffset=this.time*25;
    c.beginPath();
    c.moveTo(x+r*.82,y-r*.49);
    c.quadraticCurveTo(w*.55,h*.14,ax,ay);
    c.stroke();
    c.restore();
    this.drawAsteroidAt(ax,ay,2,r*.94);
    c.strokeStyle='#ff9c65';
    c.beginPath();
    c.arc(ax,ay,r*(.57+.025*Math.sin(this.time*3)),0,Math.PI*2);
    c.stroke();
    c.fillStyle='#ffbf92';
    c.font='bold '+Math.max(10,h*.017)+'px monospace';
    c.fillText('INTERCEPT TRACK',ax-r*.48,ay+r*.74);
  }

  // -------------------------------------------------------------
  // BACKGROUND B: ASTEROID TRACKING DISPLAY
  // -------------------------------------------------------------
  drawBackgroundB_AsteroidTracking(w, h) {
    this.drawStarfield(w, h);
    this.drawOrbitalCorridor(w, h);

    const astState = this.currentSceneData ? this.currentSceneData.asteroidState : 2;
    this.drawAsteroidAt(w * 0.7, h * 0.42, astState, 340);
  }

  // -------------------------------------------------------------
  // BACKGROUND C: RECONNAISSANCE (ASTRA-1)
  // -------------------------------------------------------------
  drawBackgroundC_Reconnaissance(w, h) {
    this.drawStarfield(w,h);
    this.drawOrbitalCorridor(w,h);
    const r=Math.min(w*.15,h*.23);
    this.drawAsteroidAt(w*.69,h*.38,2,2*r);
    this.drawSpacecraftAt(w*.36,h*.42,'ASTRA-1',r*1.35);
    scan(this.ctx,w*.36,h*.42,w*.69,h*.38,r*.68,this.time);
  }

  // -------------------------------------------------------------
  // BACKGROUND D: ASTEROID SURFACE
  // -------------------------------------------------------------
  drawBackgroundD_AsteroidSurface(w, h) {
    this.drawStarfield(w,h);
    this.drawAsteroidAt(w*.5,h*.95,2,h*1.55);
    const y=h*(.42+.15*Math.sin(this.time*1.6));
    this.ctx.fillStyle='#60fff1';
    this.ctx.fillRect(w*.22,y,w*.56,2);
    this.ctx.font='bold 12px monospace';
    this.ctx.fillText('TOPOGRAPHY  /  WEAK COHESION',w*.34,h*.23);
    bloom(this.ctx,w*(.5+.26*Math.sin(this.time*2)),y,32,'#22eacc');
  }

  // -------------------------------------------------------------
  // BACKGROUND E: INTERNAL STRUCTURE ANALYSIS
  // -------------------------------------------------------------
  drawBackgroundE_InternalStructure(w, h) {
    this.drawStarfield(w,h);
    const chart=this.cachedImages.density ??= PlanetaryDefenseVisualsInstance.drawInternalDensityGraphic(w,h);
    this.ctx.drawImage(chart,0,0);
    scan(this.ctx,w*.18,h*.48,w*.5,h*.48,h*.26,this.time);
  }

  // -------------------------------------------------------------
  // BACKGROUND F: KINETIC IMPACT
  // -------------------------------------------------------------
  drawBackgroundF_KineticImpact(w, h) {
    this.drawStarfield(w,h);
    this.drawOrbitalCorridor(w,h);
    const c=this.ctx, r=Math.min(w*.13,h<540?h*.176:h*.21);
    const x=w*.63, y=h*.37;
    const title=this.currentSceneData.title;
    const execution=title.includes('EXECUTION');
    const duration=title.includes('LOWER') ? 3.2 : 2.1;
    const t=execution ? Math.min(1,this.time/duration) : .16+.04*Math.sin(this.time);
    const hitX=x-r*.81, hitY=y+r*.22;
    this.drawAsteroidAt(x,y,2,r*2);
    if(t<1) {
      const dx=w*.31*(1-t), dy=h*.14*(1-t);
      c.save();
      c.translate(hitX-dx,hitY+dy);
      c.rotate(Math.atan2(-dy,dx));
      const trail=c.createLinearGradient(-r,0,0,0);
      trail.addColorStop(0,'#ff673000');
      trail.addColorStop(1,'#ffbf70');
      c.fillStyle=trail;
      c.fillRect(-r, -2,r,4);
      bloom(c,-r*.17,0,r*.24,'#ff8532');
      c.rotate(Math.PI/2);
      this.drawSpacecraftAt(0,0,this.currentSceneData.craftType || 'STRIKE-1',r*.92);
      c.restore();
    } else {
      if(!this.hit) {
        this.hit=true;
        this.triggerImpactShake(hitX,hitY);
      }
      const age=this.time-duration;
      c.save();
      c.globalCompositeOperation='lighter';
      c.globalAlpha=Math.exp(-age*1.65);
      bloom(c,hitX,hitY,r*1.6,'#ff742c');
      c.strokeStyle='#ffdc94';
      c.lineWidth=3;
      c.beginPath();
      c.arc(hitX,hitY,r*(.12+age*1.8),0,Math.PI*2);
      c.stroke();
      c.restore();
    }
  }

  // -------------------------------------------------------------
  // BACKGROUND G: GRAVITY TRACTOR
  // -------------------------------------------------------------
  drawBackgroundG_GravityTractor(w, h) {
    this.drawStarfield(w,h);
    this.drawOrbitalCorridor(w,h);
    const c=this.ctx, r=Math.min(w*.14,h*.22);
    const x=w*.35, y=h*.39+Math.sin(this.time)*6;
    c.save();
    c.strokeStyle='#67dfff88';
    c.setLineDash([7,8]);
    c.lineDashOffset=this.time*22;
    for(let i=-3;i<=3;i++) {
      c.beginPath();
      c.moveTo(x,y);
      c.quadraticCurveTo(w*.51,y+i*r*.52,w*.68,h*.38);
      c.stroke();
    }
    c.restore();
    this.drawAsteroidAt(w*.68,h*.38,2,r*2);
    bloom(c,x,y,r*.7,'#1289eb');
    this.drawSpacecraftAt(x,y,'GRAVITY TRACTOR',r*1.35);
  }

  // -------------------------------------------------------------
  // BACKGROUND H: FRAGMENTATION
  // -------------------------------------------------------------
  drawBackgroundH_Fragmentation(w, h) {
    this.drawStarfield(w,h);
    this.drawOrbitalCorridor(w,h);
    const c=this.ctx;
    const spread=1-Math.exp(-this.time*.65);
    if (!this.cachedImages.shard) {
      const shard=document.createElement('canvas');
      shard.width=shard.height=128;
      const brush=shard.getContext('2d');
      if(this.bodies) this.bodies.paint(brush,false,64,64,58,4);
      else brush.drawImage(PlanetaryDefenseVisualsInstance.drawAsteroidCanvas(2,300),0,0,300,270,0,0,128,128);
      this.cachedImages.shard=shard;
    }
    const shard=this.cachedImages.shard;
    for(let i=0;i<44;i++) {
      const angle=i*2.4;
      const d=Math.sqrt((i+1)/44)*spread;
      const size=h*(.025+.085*(1-d));
      c.save();
      c.translate(w*(.6+.34*d*Math.cos(angle)),h*(.4+.28*d*Math.sin(angle)));
      c.rotate(angle+this.time*(.4+i%4*.15));
      c.drawImage(shard,-size/2,-size/2,size,size*.78);
      c.restore();
    }
    this.drawAsteroidAt(w*.6,h*.4,2,h*(.38-.2*spread));
  }

  // -------------------------------------------------------------
  // BACKGROUND I: SAMPLE COLLECTION (ORBITER-X)
  // -------------------------------------------------------------
  drawBackgroundI_SampleCollection(w, h) {
    this.drawStarfield(w, h);

    // Large asteroid surface on right
    this.drawAsteroidAt(w * 0.75, h * 0.4, 2, 450);

    // ORBITER-X hovering near surface with robotic arm
    const craftX = w * 0.42 + Math.sin(this.time * 1.5) * 5;
    const craftY = h * 0.42;
    const endX=w*.75-Math.min(225,h*.26)*.8;
    const reach=.5+.5*Math.sin(this.time*1.5);
    const tip=craftX+(endX-craftX)*reach;
    this.ctx.strokeStyle='#b0c5d5';
    this.ctx.lineWidth=4;
    this.ctx.beginPath();
    this.ctx.moveTo(craftX,craftY);
    this.ctx.lineTo((craftX+tip)/2,craftY-h*.08);
    this.ctx.lineTo(tip,craftY);
    this.ctx.stroke();
    bloom(this.ctx,tip,craftY,10+reach**8*25,'#ffae4c');
    this.drawSpacecraftAt(craftX, craftY, 'ORBITER-X', 280);
  }

  // -------------------------------------------------------------
  // BACKGROUND J: SAMPLE ANALYSIS
  // -------------------------------------------------------------
  drawBackgroundJ_SampleAnalysis(w, h) {
    this.drawStarfield(w,h);
    const compact=this.currentSceneData.id?.includes('SMOOTH');
    const chart=this.cachedImages.sample ??= PlanetaryDefenseVisualsInstance.drawSampleAnalysisGraphic(w,h,compact);
    this.ctx.drawImage(chart,0,0);
    bloom(this.ctx,w*(.5+.21*Math.sin(this.time)),h*.4,24,"#24c7ff");
  }

  // -------------------------------------------------------------
  // HELPER DRAW FUNCTIONS
  // -------------------------------------------------------------
  drawStarfield(w, h) {
    const bgGrad = this.ctx.createRadialGradient(w * 0.5, h * 0.3, h * 0.1, w * 0.5, h * 0.5, w * 0.8);
    bgGrad.addColorStop(0, '#0c1021');
    bgGrad.addColorStop(0.6, '#050712');
    bgGrad.addColorStop(1, '#02040a');
    this.ctx.fillStyle = bgGrad;
    this.ctx.fillRect(0, 0, w, h);

    this.ctx.save();
    this.ctx.globalCompositeOperation='lighter';
    this.ctx.globalAlpha=.15;
    bloom(this.ctx,w*.12,h*.4,h*.65,'#234fa9');
    bloom(this.ctx,w*.82,h*.09,h*.5,'#86477c');
    this.ctx.restore();
    this.ctx.fillStyle = '#ffffff';
    this.stars.forEach(s => {
      const sx = (s.x * w + Math.sin(this.time * s.speed) * 8) % w;
      const sy = (s.y * h) % h;
      const alpha = 0.3 + Math.sin(this.time * 2 + s.x * 10) * 0.4;
      this.ctx.globalAlpha = Math.max(0.1, alpha);
      this.ctx.fillRect(sx, sy, s.size, s.size);
    });
    this.ctx.globalAlpha = 1.0;
  }

  planet(x,y,r) {
    if(this.bodies) this.bodies.paint(this.ctx,true,x,y,r,this.time);
    else bloom(this.ctx,x,y,r,'#268afa');
  }

  drawOrbitalCorridor(w, h) {
    const earthX = w * 0.14;
    const earthY = h * 0.82;
    const earthR = h * 0.36;

    this.planet(earthX,earthY,earthR);

    // Orbital Hazard Arc
    this.ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([8, 8]);
    this.ctx.beginPath();
    this.ctx.arc(earthX, earthY, earthR * 1.85, -Math.PI * 0.4, 0);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
  }

  drawAsteroidAt(x, y, stateNum, size) {
    const r=this.currentSceneData.bgId==='BG_D_ASTEROID_SURFACE' ? size/2 : Math.min(size/2,this.canvas.height*.26);
    if(this.bodies) this.bodies.paint(this.ctx,false,x,y,r,this.time);
    else {
      const image=this.cachedImages.rock ??= PlanetaryDefenseVisualsInstance.drawAsteroidCanvas(stateNum,400);
      this.ctx.drawImage(image,x-r,y-r,r*2,r*2);
    }
  }

  drawSpacecraftAt(x, y, craftType, size) {
    const image=this.cachedImages[craftType] ??= PlanetaryDefenseVisualsInstance.drawSpacecraftCanvas(craftType,300);
    const width=Math.min(size,this.canvas.height*.34);
    this.ctx.drawImage(image,x-width/2,y-width/2,width,width);
  }

  drawParticles() {
    this.particles.forEach(p => {
      this.ctx.fillStyle = p.color;
      this.ctx.globalAlpha = p.alpha;
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      this.ctx.fill();
    });
    this.ctx.globalAlpha = 1.0;
  }

  drawTacticalHUD(w, h) {
    // Tactical HUD corner reticles
    this.ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
    this.ctx.lineWidth = 2;

    this.ctx.beginPath();
    this.ctx.moveTo(25, 55); this.ctx.lineTo(25, 25); this.ctx.lineTo(55, 25);
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.moveTo(w - 55, 25); this.ctx.lineTo(w - 25, 25); this.ctx.lineTo(w - 25, 55);
    this.ctx.stroke();

    if (w < 1000 || h < 540) return;
    // Bottom Live Telemetry Status Bar
    this.ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    this.ctx.fillRect(25, h - 50, w - 50, 36);
    this.ctx.strokeStyle = '#38bdf8';
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(25, h - 50, w - 50, 36);

    this.ctx.fillStyle = '#22c55e';
    this.ctx.font = '800 12px "Share Tech Mono", monospace';
    this.ctx.fillText('PLANETARY DEFENSE COMMAND // ORBITAL INTERCEPT RADAR STREAM', 40, h - 28);

    const title = this.currentSceneData ? this.currentSceneData.subtitle || this.currentSceneData.title : 'MISSION LIVE';
    this.ctx.fillStyle = '#f59e0b';
    this.ctx.textAlign = 'right';
    this.ctx.fillText(title, w - 40, h - 28);
    this.ctx.textAlign = 'left';
  }

  destroy() {
    window.removeEventListener('resize',this.resizeHandler);
    this.bodies?.dispose();
    this.bodies=null;
    this.cachedImages={};
    this.canvas?.remove();
    this.canvas=this.ctx=null;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }
}

export const PlanetaryDefenseSceneInstance = new PlanetaryDefenseScene();
export { PlanetaryDefenseScene };
