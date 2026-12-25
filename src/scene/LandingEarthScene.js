import * as THREE from 'three';

/**
 * THE AXIS // LANDING EARTH SCENE
 * Photorealistic 3D Earth using NASA Blue Marble textures:
 * - Authentic geographic albedo crust with natural solar illumination
 * - Realistic cloud layer with soft alpha and differential rotation
 * - Subtle true-to-life night-side city lights
 * - Razor-thin natural atmospheric edge (no artificial glow or light-bulb halos)
 * - Center of Earth aligned with viewport bottom so top hemisphere (half of Earth) displays
 * - Visible, smooth planetary spin showcasing continents continuously
 * - Deep background starfield strictly behind Earth (100% opaque solid planet)
 */
class LandingEarthScene {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "landing_earth_group";
    this.earthTiltGroup = null;
    this.earthMesh = null;
    this.cloudMesh = null;
    this.starfieldMesh = null;
    this.sunLight = null;
    this.ambientLight = null;
    this.initialized = false;
    this.visible = false;
    
    // Smooth, perceptible planetary rotation speed (~60s full revolution)
    this.earthRotationSpeed = 0.0016;
    this.cloudRotationSpeed = 0.0020;
  }

  frameEarth(camera) {
    const aspect = camera.aspect;
    const portrait = aspect < 1.08;
    const halfHeight = 50 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const radius = halfHeight * (portrait ? Math.min(.75, aspect * 1.32) : Math.min(.87, aspect * .43));
    this.earthTiltGroup.scale.setScalar(radius / 32);
    this.earthTiltGroup.position.set(portrait ? 0 : halfHeight * aspect * .64,
      -halfHeight * (portrait ? .83 : .26), 0);
    this.group.position.set(0,0,0);
  }

  init(scene) {
    if (this.initialized) {
      if (!scene.getObjectByName("landing_earth_group")) {
        scene.add(this.group);
      }
      return;
    }

    const loader = new THREE.TextureLoader();
    const resolution = matchMedia('(pointer: coarse)').matches ? 2048 : 4096;
    const globeTexture = (file, width = resolution) => loader.load('/images/' + width + '-' + file);

    // Celestial Axial Tilt Group - tilted forward to showcase continents across the curve
    this.earthTiltGroup = new THREE.Group();
    this.earthTiltGroup.name = "landing_earth_tilt_group";
    this.earthTiltGroup.rotation.z = -THREE.MathUtils.degToRad(12.0); // Gentle celestial tilt
    this.earthTiltGroup.rotation.x = -THREE.MathUtils.degToRad(14.0); // Showcases equatorial & continental landmasses

    // 1. Earth Crust Sphere
    const earthRadius = 32.0;
    const segments = 64;
    const earthGeom = new THREE.SphereGeometry(earthRadius, segments, segments);

    // Load NASA Blue Marble day & night textures
    const dayTexture = globeTexture('earth_day.jpg');
    dayTexture.flipY = false;
    dayTexture.colorSpace = THREE.SRGBColorSpace;
    dayTexture.anisotropy = 8;

    const nightTexture = globeTexture('earth_night.jpg');
    nightTexture.flipY = false;
    nightTexture.colorSpace = THREE.SRGBColorSpace;

    const sunDirVector = new THREE.Vector3(-0.78, 0.46, 0.36).normalize();

    // Realistic day/night shader material with authentic photographic falloff
    const earthShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: dayTexture },
        nightTexture: { value: nightTexture },
        sunDirection: { value: sunDirVector }
      },
      depthTest: true,
      depthWrite: true,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPosition;

        void main() {
          vUv = uv;
          vNormal = normalize(mat3(modelMatrix) * normal);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D dayTexture;
        uniform sampler2D nightTexture;
        uniform vec3 sunDirection;

        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPosition;

        void main() {
          vec3 normal = normalize(vNormal);
          vec3 sunDir = normalize(sunDirection);
          vec3 viewDir = normalize(cameraPosition - vWorldPosition);

          // Sunlight intensity with soft terminator falloff
          float NdotL = dot(normal, sunDir);
          float dayWeight = smoothstep(-0.10, 0.20, NdotL);

          vec4 dayColor = texture2D(dayTexture, vUv);
          vec4 nightColor = texture2D(nightTexture, vUv);

          // Natural direct solar illumination (clean photographic NASA color balance)
          float diffuse = max(0.0, NdotL);
          vec3 sunRadiance = vec3(1.30, 1.26, 1.20);
          vec3 illuminatedDay = dayColor.rgb * (0.74 + .82 * diffuse) * sunRadiance;

          // Realistic subtle ocean specular glint on water
          vec3 halfVector = normalize(sunDir + viewDir);
          float NdotH = max(0.0, dot(normal, halfVector));
          float isWater = max(0.0, 1.0 - dayColor.r * 1.2);
          float specular = pow(NdotH, 36.0) * isWater * smoothstep(0.05, 0.35, NdotL) * 0.75;

          // Razor-thin natural atmospheric rim at extreme grazing angles only (no artificial glow)
          float fresnel = pow(1.0 - max(0.0, dot(normal, viewDir)), 5.5);
          vec3 limbBlue = vec3(0.25, 0.55, 0.85);
          vec3 atmosphereTint = limbBlue * fresnel * smoothstep(-0.05, 0.3, NdotL) * 0.35;

          // Subtle natural terminator warm edge
          float sunsetWeight = smoothstep(-0.06, 0.04, NdotL) * (1.0 - smoothstep(0.02, 0.16, NdotL));
          vec3 sunsetTint = vec3(0.85, 0.45, 0.20) * fresnel * sunsetWeight * 0.18;

          // Authentic night-side city lights
          vec3 cityLights = nightColor.rgb * vec3(1.8, 1.5, 1.2);

          vec3 finalColor = mix(cityLights, illuminatedDay, dayWeight);
          finalColor += vec3(specular * 0.9, specular * 0.95, specular);
          finalColor += atmosphereTint;
          finalColor += sunsetTint;

          gl_FragColor = vec4(finalColor, 1.0);
        }
      `
    });

    this.earthMesh = new THREE.Mesh(earthGeom, earthShaderMat);
    this.earthMesh.rotation.set(0, -1.65, 0); // Initial scenic framing showcasing the Americas, moving into Atlantic/Africa
    this.earthTiltGroup.add(this.earthMesh);

    // 2. High-Resolution Atmospheric Cloud Layer
    const cloudsTexture = globeTexture('earth_clouds.png', 2048);
    cloudsTexture.flipY = false;
    cloudsTexture.colorSpace = THREE.SRGBColorSpace;
    cloudsTexture.anisotropy = 8;

    const cloudsGeom = new THREE.SphereGeometry(earthRadius * 1.006, segments, segments);
    const cloudsMat = new THREE.MeshStandardMaterial({
      map: cloudsTexture,
      transparent: true,
      opacity: 0.82,
      blending: THREE.NormalBlending,
      roughness: 0.5,
      metalness: 0.0,
      depthWrite: false
    });

    this.cloudMesh = new THREE.Mesh(cloudsGeom, cloudsMat);
    this.cloudMesh.rotation.set(0, -1.65, 0);
    this.cloudMesh.renderOrder = 1;
    this.earthTiltGroup.add(this.cloudMesh);

    // Mount celestial tilt group into master group
    this.group.add(this.earthTiltGroup);

    // 3. Directional Sun Light (Natural sunlight)
    this.sunLight = new THREE.DirectionalLight(0xfffbf2, 3.4);
    this.sunLight.position.set(45, 40, 55);
    this.group.add(this.sunLight);

    // 4. Balanced Celestial Ambient Fill for realistic orbital contrast
    this.ambientLight = new THREE.AmbientLight(0xdbeafe, 1.1);
    this.group.add(this.ambientLight);

    // 5. 3D Celestial Background Starfield strictly behind the Earth in deep space
    this.createStarfield();

    // 6. Half-of-Earth Alignment (Center of Earth aligned with viewport bottom)
    this.group.scale.set(1.04, 1.04, 1.04);
    this.group.position.set(0, -36.5, 0);

    scene.add(this.group);
    this.initialized = true;
    this.visible = true;
  }

  createStarfield() {
    const starCount = 3000;
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    const palette = [
      new THREE.Color(0xffffff), // Pure white
      new THREE.Color(0xbae6fd), // Sky cyan
      new THREE.Color(0xc7d2fe), // Indigo blue
      new THREE.Color(0xfde68a)  // Solar amber
    ];

    for (let i = 0; i < starCount; i++) {
      // Distribute stars strictly in deep background BEHIND the Earth (z < -50)
      positions[i * 3] = (Math.random() - 0.5) * 850;
      positions[i * 3 + 1] = Math.random() * 320 - 10; // Upper sky above Earth horizon
      positions[i * 3 + 2] = -(60 + Math.random() * 280); // Strictly behind Earth sphere (z = -60 to -340)

      const color = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Soft glowing circular star billboard texture
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.9)');
    grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 16);
    const starTex = new THREE.CanvasTexture(canvas);

    const mat = new THREE.PointsMaterial({
      size: 1.8,
      vertexColors: true,
      map: starTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false
    });

    this.starfieldMesh = new THREE.Points(geom, mat);
    this.starfieldMesh.name = "landing_starfield_points";
    this.starfieldMesh.renderOrder = 0;
    this.group.add(this.starfieldMesh);
  }

  update(delta) {
    if (!this.visible || !this.initialized) return;

    this.frameEarth(this.camera);
    // Smooth, continuous right-to-left horizontal sideways spin showcasing continents
    if (this.earthMesh) {
      this.earthMesh.rotation.y -= this.earthRotationSpeed * delta * 60;
    }
    if (this.cloudMesh) {
      this.cloudMesh.rotation.y -= this.cloudRotationSpeed * delta * 60;
    }
  }

  show(camera = null) {
    this.visible = true;
    this.group.visible = true;
    if (this.group.parent) {
      this.group.parent.background = new THREE.Color(0x02040a);
      this.group.parent.fog = null;
    }
    this.camera = camera;
    this.frameEarth(camera);
  }

  hide() {
    this.visible = false;
    this.group.visible = false;
  }
}

export const LandingEarthInstance = new LandingEarthScene();
export { LandingEarthScene };
