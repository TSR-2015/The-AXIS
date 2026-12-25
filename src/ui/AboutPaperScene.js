import * as THREE from 'three';
import gsap from 'gsap';

export class AboutPaperScene {
  constructor() {
    this.container = null;
    this.canvas = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.paperMesh = null;
    this.paperShadowMesh = null;
    this.documentCanvas = null;
    this.documentCtx = null;
    this.documentTexture = null;
    this.animId = null;
    this.isOpen = false;

    this.mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.scrollY = 0;
    this.maxScrollY = 800;
    this.targetScrollY = 0;
    this.clock = new THREE.Clock();

    this.boundAnimate = this.animate.bind(this);
    this.boundOnPointerMove = this.onPointerMove.bind(this);
    this.boundOnWheel = this.onWheel.bind(this);
    this.boundOnResize = this.onResize.bind(this);
  }

  init(containerId) {
    this.container = document.getElementById(containerId);
    if (!this.container) return;

    this.canvas = this.container.querySelector('canvas.about-paper-canvas');
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'about-paper-canvas';
      this.container.appendChild(this.canvas);
    }

    const width = window.innerWidth;
    const height = window.innerHeight;

    // 1. Scene
    this.scene = new THREE.Scene();

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.set(0, 0, 6.8);

    // 3. Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // 4. Lighting
    const ambientLight = new THREE.AmbientLight(0x1a2638, 1.2);
    this.scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ea, 2.2);
    keyLight.position.set(3.5, 5, 4.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 15;
    this.scene.add(keyLight);

    // Subtle cyan rim fill light from the cosmos
    const rimLight = new THREE.DirectionalLight(0x00f0ff, 0.6);
    rimLight.position.set(-4, -2, 2.5);
    this.scene.add(rimLight);

    // 5. Build 3D Document Paper
    this.buildDocumentTexture();
    this.createPaperMesh();

    // 6. Bind Events
    window.addEventListener('resize', this.boundOnResize);
    window.addEventListener('pointermove', this.boundOnPointerMove);
    this.container.addEventListener('wheel', this.boundOnWheel, { passive: false });

    // Close button
    const closeBtn = this.container.querySelector('#btn-about-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.close();
      });
    }
  }

  buildDocumentTexture() {
    this.documentCanvas = document.createElement('canvas');
    this.documentCanvas.width = 1600;
    this.documentCanvas.height = 2300;
    this.documentCtx = this.documentCanvas.getContext('2d');
    this.renderDocumentContent(0);

    this.documentTexture = new THREE.CanvasTexture(this.documentCanvas);
    this.documentTexture.minFilter = THREE.LinearFilter;
    this.documentTexture.magFilter = THREE.LinearFilter;
    this.documentTexture.generateMipmaps = false;
  }

  renderDocumentContent(offsetY = 0) {
    const ctx = this.documentCtx;
    const w = this.documentCanvas.width;
    const h = this.documentCanvas.height;

    // Clear with warm off-white paper tone
    ctx.fillStyle = '#f8f6f0';
    ctx.fillRect(0, 0, w, h);

    // Subtle paper micro-texture / grain
    ctx.fillStyle = 'rgba(120, 100, 80, 0.025)';
    for (let i = 0; i < 6000; i++) {
      const rx = Math.random() * w;
      const ry = Math.random() * h;
      ctx.fillRect(rx, ry, 1.5, 1.5);
    }

    ctx.save();
    ctx.translate(0, -offsetY);

    const marginX = 140;
    let y = 140;

    // Top Scientific Document Header Strip
    ctx.fillStyle = '#0891b2'; // Cyan accent
    ctx.font = '800 22px "Share Tech Mono", monospace';
    ctx.letterSpacing = '3px';
    ctx.fillText('MISSION ARCHIVE // SCIENTIFIC RESEARCH DOCUMENT', marginX, y);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 20px "Share Tech Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('REF: ITO-DOC-2026 // REV 3.4', w - marginX, y);
    ctx.textAlign = 'left';

    y += 20;
    // Hairline rule
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(w - marginX, y);
    ctx.stroke();

    y += 70;
    // Main Document Title
    ctx.fillStyle = '#0a0f1d';
    ctx.font = '900 68px "Space Grotesk", sans-serif';
    ctx.fillText('THE AXIS', marginX, y);

    y += 45;
    // Subheading
    ctx.fillStyle = '#0284c7';
    ctx.font = '700 28px "Space Grotesk", sans-serif';
    ctx.letterSpacing = '1px';
    ctx.fillText('THE STORY BEHIND THE GAME', marginX, y);

    y += 50;
    // Lead Paragraph
    ctx.fillStyle = '#1e293b';
    ctx.font = '500 24px "Inter", sans-serif';
    ctx.letterSpacing = '0px';

    const p1 = 'THE AXIS is an educational space exploration game built around real missions, scientific discoveries, and achievements from humanity\'s exploration of the Solar System.';
    const p2 = 'The player does not simply watch space missions. The player takes part in them.';
    const p3 = 'Each mission transforms a real space achievement into an interactive challenge involving observation, decisions, exploration, problem solving, and scientific knowledge.';

    y = this.wrapText(ctx, p1, marginX, y, w - marginX * 2, 38);
    y += 18;
    y = this.wrapText(ctx, p2, marginX, y, w - marginX * 2, 38);
    y += 18;
    y = this.wrapText(ctx, p3, marginX, y, w - marginX * 2, 38);

    y += 50;
    // Section Header: TIMELINE & DESIGN PHILOSOPHY
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.15)';
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(w - marginX, y);
    ctx.stroke();

    y += 45;
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 32px "Space Grotesk", sans-serif';
    ctx.fillText('DEVELOPMENT & MISSION HISTORY', marginX, y);

    const timeline = [
      {
        tag: 'ORIGIN',
        text: 'The idea began as an educational game concept focused on making space science more interactive and accessible.'
      },
      {
        tag: 'MISSION DESIGN',
        text: 'Real achievements from space exploration were transformed into playable missions rather than fictional sci-fi stories.'
      },
      {
        tag: 'INTERACTIVE LEARNING',
        text: 'Players learn scientific concepts by performing actions, solving problems, exploring environments, and making decisions.'
      },
      {
        tag: 'MULTIPLAYER',
        text: 'A cooperative rover mission was introduced so players could experience exploration together using connected devices as controllers.'
      },
      {
        tag: 'TODAY',
        text: 'THE AXIS continues to expand as an interactive journey through the Solar System.'
      }
    ];

    y += 45;
    timeline.forEach(item => {
      // Timeline bullet & tag
      ctx.fillStyle = '#0891b2';
      ctx.fillRect(marginX, y - 18, 6, 22);

      ctx.fillStyle = '#0f172a';
      ctx.font = '800 22px "Share Tech Mono", monospace';
      ctx.letterSpacing = '1px';
      ctx.fillText(item.tag, marginX + 22, y);

      y += 32;
      ctx.fillStyle = '#334155';
      ctx.font = '400 21px "Inter", sans-serif';
      ctx.letterSpacing = '0px';
      y = this.wrapText(ctx, item.text, marginX + 22, y, w - marginX * 2 - 22, 32);
      y += 28;
    });

    // Document Footer
    y = Math.max(y + 30, h - 90);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(w - marginX, y);
    ctx.stroke();

    y += 40;
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Share Tech Mono", monospace';
    ctx.fillText('THE AXIS // MISSION ARCHIVE', marginX, y);

    ctx.textAlign = 'right';
    ctx.fillText('PAGE 01 / 01', w - marginX, y);
    ctx.textAlign = 'left';

    ctx.restore();
  }

  wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      const metrics = ctx.measureText(testLine);
      const testWidth = metrics.width;
      if (testWidth > maxWidth && n > 0) {
        ctx.fillText(line, x, y);
        line = words[n] + ' ';
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, x, y);
    return y + lineHeight;
  }

  createPaperMesh() {
    // 3.8 x 5.4 aspect ratio paper slab with thin depth
    const geometry = new THREE.BoxGeometry(3.6, 5.18, 0.016);

    const materials = [
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, metalness: 0.05 }), // Right edge
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, metalness: 0.05 }), // Left edge
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, metalness: 0.05 }), // Top edge
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, metalness: 0.05 }), // Bottom edge
      new THREE.MeshStandardMaterial({
        map: this.documentTexture,
        roughness: 0.82,
        metalness: 0.04
      }), // Front face
      new THREE.MeshStandardMaterial({ color: 0xf6f3eb, roughness: 0.92, metalness: 0.05 })  // Back face
    ];

    this.paperMesh = new THREE.Mesh(geometry, materials);
    this.paperMesh.castShadow = true;
    this.paperMesh.receiveShadow = false;
    this.paperMesh.position.set(0, 0, 0);
    this.paperMesh.rotation.set(-0.06, 0.08, -0.02);
    this.scene.add(this.paperMesh);

    // Realistic soft drop shadow receiver behind the floating paper
    const shadowGeo = new THREE.PlaneGeometry(5.0, 6.8);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.45 });
    this.paperShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.paperShadowMesh.position.set(0.15, -0.15, -0.4);
    this.paperShadowMesh.receiveShadow = true;
    this.scene.add(this.paperShadowMesh);
  }

  onPointerMove(e) {
    if (!this.isOpen) return;
    this.mouse.targetX = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.targetY = -(e.clientY / window.innerHeight) * 2 + 1;
  }

  onWheel(e) {
    if (!this.isOpen) return;
    e.preventDefault();
    this.targetScrollY = Math.max(0, Math.min(this.targetScrollY + e.deltaY * 0.8, this.maxScrollY));
  }

  onResize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;

    if (this.container) {
      this.container.classList.add('active');
    }

    // Reset camera & paper initial positions
    this.camera.position.z = 10.5;
    this.paperMesh.scale.set(0.85, 0.85, 0.85);

    // Smooth push-in animation
    gsap.to(this.camera.position, {
      z: 6.8,
      duration: 0.9,
      ease: 'power3.out'
    });

    gsap.to(this.paperMesh.scale, {
      x: 1,
      y: 1,
      z: 1,
      duration: 0.9,
      ease: 'power3.out'
    });

    this.clock.start();
    this.animate();
  }

  close() {
    if (!this.isOpen) return;

    gsap.to(this.camera.position, {
      z: 11,
      duration: 0.5,
      ease: 'power2.in'
    });

    gsap.to(this.paperMesh.scale, {
      x: 0.85,
      y: 0.85,
      z: 0.85,
      duration: 0.5,
      ease: 'power2.in',
      onComplete: () => {
        this.isOpen = false;
        if (this.container) {
          this.container.classList.remove('active');
        }
        if (this.animId) {
          cancelAnimationFrame(this.animId);
          this.animId = null;
        }
      }
    });
  }

  animate() {
    if (!this.isOpen) return;
    this.animId = requestAnimationFrame(this.boundAnimate);

    const delta = this.clock.getDelta();
    const elapsedTime = this.clock.getElapsedTime();

    // Smooth mouse parallax damping
    this.mouse.x += (this.mouse.targetX - this.mouse.x) * 0.08;
    this.mouse.y += (this.mouse.targetY - this.mouse.y) * 0.08;

    // Smooth document scroll interpolation
    if (Math.abs(this.targetScrollY - this.scrollY) > 0.5) {
      this.scrollY += (this.targetScrollY - this.scrollY) * 0.12;
      this.renderDocumentContent(this.scrollY);
      if (this.documentTexture) this.documentTexture.needsUpdate = true;
    }

    // Subtle 3D floating harmonic oscillation
    const floatY = Math.sin(elapsedTime * 1.4) * 0.05;
    const floatRotZ = Math.cos(elapsedTime * 0.9) * 0.008;

    if (this.paperMesh) {
      this.paperMesh.position.y = floatY;
      this.paperMesh.rotation.x = -0.05 + this.mouse.y * 0.18;
      this.paperMesh.rotation.y = 0.06 + this.mouse.x * 0.22;
      this.paperMesh.rotation.z = -0.02 + floatRotZ;

      if (this.paperShadowMesh) {
        this.paperShadowMesh.position.y = floatY - 0.15;
        this.paperShadowMesh.rotation.copy(this.paperMesh.rotation);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    window.removeEventListener('resize', this.boundOnResize);
    window.removeEventListener('pointermove', this.boundOnPointerMove);
    if (this.animId) cancelAnimationFrame(this.animId);
    if (this.renderer) this.renderer.dispose();
  }
}
