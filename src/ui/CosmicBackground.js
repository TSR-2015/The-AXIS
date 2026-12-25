// =========================================================
// IN THE OUTER // INTERACTIVE COSMIC BACKGROUND ENGINE
// Renders deep cosmic nebula blooms and a rich twinkling
// background starfield strictly in deep space above Earth horizon.
// =========================================================

export class CosmicBackground {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;

    this.ctx = this.canvas.getContext('2d');
    this.stars = [];
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.animId = null;
    this.isRunning = false;

    this.init();
  }

  init() {
    this.resize();
    this.bindEvents();
    this.start();
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = this.width * window.devicePixelRatio;
    this.canvas.height = this.height * window.devicePixelRatio;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    this.generateStarfield();
  }

  generateStarfield() {
    const starCount = Math.floor(Math.max(350, (this.width * this.height) / 3000));
    this.stars = [];

    const colorPalette = [
      { r: 255, g: 255, b: 255 }, // Pure starlight white
      { r: 186, g: 230, b: 253 }, // Celestial sky-cyan
      { r: 224, g: 231, b: 255 }, // Faint stellar indigo
      { r: 254, g: 243, b: 199 }, // Warm stellar amber
      { r: 253, g: 230, b: 138 }  // Soft solar gold
    ];

    // Earth horizon circle parameters in screen space
    const earthCenterX = this.width * 0.5;
    const earthCenterY = this.height * 1.01;
    const earthRadiusPx = this.height * 0.77;

    let generated = 0;
    let attempts = 0;
    const maxAttempts = starCount * 10;

    while (generated < starCount && attempts < maxAttempts) {
      attempts++;
      const x = Math.random() * this.width;
      // Sky corridor: biased towards the upper third of screen
      const y = Math.pow(Math.random(), 1.6) * (this.height * 0.55);

      // Occlusion check: ensure star is strictly outside the Earth sphere with margin
      const dx = x - earthCenterX;
      const dy = y - earthCenterY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < earthRadiusPx + 16) {
        // Inside or on the Earth limb - skip to ensure 100% solid, opaque planet
        continue;
      }

      const tierRoll = Math.random();
      let radius, baseAlpha, hasGlint;

      if (tierRoll > 0.94) {
        radius = Math.random() * 0.8 + 1.8;
        baseAlpha = Math.random() * 0.25 + 0.75;
        hasGlint = Math.random() > 0.45;
      } else if (tierRoll > 0.70) {
        radius = Math.random() * 0.6 + 1.2;
        baseAlpha = Math.random() * 0.3 + 0.55;
        hasGlint = false;
      } else {
        radius = Math.random() * 0.5 + 0.65;
        baseAlpha = Math.random() * 0.35 + 0.3;
        hasGlint = false;
      }

      const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
      const twinkleSpeed = Math.random() * 0.0018 + 0.0008;
      const phase = Math.random() * Math.PI * 2;

      this.stars.push({
        x,
        y,
        radius,
        baseAlpha,
        color,
        twinkleSpeed,
        phase,
        hasGlint,
        glintLen: Math.random() * 6 + 6
      });

      generated++;
    }
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.resize();
    });
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    const loop = (timestamp) => {
      if (!this.isRunning) return;
      this.render(timestamp || performance.now());
      this.animId = requestAnimationFrame(loop);
    };
    this.animId = requestAnimationFrame(loop);
  }

  stop() {
    this.isRunning = false;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  render(timestamp) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Draw Subtle Upper-Atmospheric Cosmic Nebula Gas Blooms (Sky only)
    const time = timestamp * 0.0003;
    const grad1X = this.width * 0.32 + Math.sin(time) * 45;
    const grad1Y = this.height * 0.16 + Math.cos(time * 0.8) * 25;
    const nebula1 = ctx.createRadialGradient(grad1X, grad1Y, 0, grad1X, grad1Y, this.width * 0.45);
    nebula1.addColorStop(0, 'rgba(14, 165, 233, 0.07)');
    nebula1.addColorStop(0.5, 'rgba(59, 130, 246, 0.025)');
    nebula1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nebula1;
    ctx.fillRect(0, 0, this.width, this.height * 0.5);

    const grad2X = this.width * 0.72 - Math.cos(time * 0.7) * 45;
    const grad2Y = this.height * 0.20 - Math.sin(time * 0.9) * 25;
    const nebula2 = ctx.createRadialGradient(grad2X, grad2Y, 0, grad2X, grad2Y, this.width * 0.38);
    nebula2.addColorStop(0, 'rgba(99, 102, 241, 0.05)');
    nebula2.addColorStop(0.6, 'rgba(168, 85, 247, 0.02)');
    nebula2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nebula2;
    ctx.fillRect(0, 0, this.width, this.height * 0.5);

    // 2. Render Deep Space Background Starfield (Twinkling, crisp starlight)
    const len = this.stars.length;
    for (let i = 0; i < len; i++) {
      const s = this.stars[i];
      const twinkle = Math.sin(timestamp * s.twinkleSpeed + s.phase);
      const alpha = Math.max(0.08, Math.min(1.0, s.baseAlpha * (0.75 + 0.25 * twinkle)));
      const { r, g, b } = s.color;

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      ctx.fill();

      // Subtle diffraction spike glint for bright anchor stars
      if (s.hasGlint && alpha > 0.6) {
        const glintAlpha = (alpha - 0.6) * 0.55;
        const gl = s.glintLen;
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${glintAlpha})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(s.x - gl, s.y);
        ctx.lineTo(s.x + gl, s.y);
        ctx.moveTo(s.x, s.y - gl);
        ctx.lineTo(s.x, s.y + gl);
        ctx.stroke();
      }
    }
  }
}
