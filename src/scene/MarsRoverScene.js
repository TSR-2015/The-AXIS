import {viewports} from '../missions/RoverRace.js';
import { marsSky, finishRover } from '../effects/MarsSurface.js';
import { flightMaterial } from '../effects/FlightMaterial.js';
import * as THREE from 'three';
import gsap from 'gsap';
import { CameraInstance } from '../camera/CameraManager.js';
import { MarsRoverMissionInstance } from '../missions/MarsRoverMission.js';
import { EngineInstance } from '../core/Engine.js';
import { AudioInstance } from '../managers/AudioManager.js';

class MarsRoverScene {
  constructor() {
    this.group = new THREE.Group();

    // Scene Elements
    this.terrainMesh = null;
    this.sampleBeacons = [];
    this.dustParticles = null;
    this.wheelDustParticles = null;
    this.rockInstancedMesh = null;

    this.rovers = {};
    this.cameras = [];
    // Green Soil Indicator Meshes
    this.greenSoilGroup = null;
    this.greenSoilMeshes = [];

    this.time = 0;

    // Temp reusable vectors
    this._tempPos1 = new THREE.Vector3();
    this._tempCamPos1 = new THREE.Vector3();
    this._tempCamTarget1 = new THREE.Vector3();

    this._tempPos2 = new THREE.Vector3();
    this._tempCamPos2 = new THREE.Vector3();
    this._tempCamTarget2 = new THREE.Vector3();
  }

  init(parentScene) {
    this.group = new THREE.Group();
    this.group.name = "orbit_elements";
    this.slowFrames=0;
    this.originalRatio=EngineInstance.renderer.getPixelRatio();
    this.originalShadows=EngineInstance.renderer.shadowMap.enabled;
    this.sky = marsSky();
    this.group.add(this.sky);

    this.sampleBeacons = [];
    this.greenSoilMeshes = [];

    // Atmospheric setup: Mars reddish sky & fog
    if (EngineInstance.scene) {
      EngineInstance.scene.background = new THREE.Color(0xb44c28);
      EngineInstance.scene.fog = new THREE.FogExp2(0xf2ad77, 0.011);
    }

    // 1. Lighting Setup
    const sunLight = new THREE.DirectionalLight(0xffecd0, 2.8);
    sunLight.position.set(80, 100, 60);
    sunLight.castShadow = true;
    sunLight.shadow.normalBias = 0.035;
    sunLight.shadow.radius = 2.5;
    const resolution=MarsRoverMissionInstance.playerCount>2?1024:2048;
    sunLight.shadow.mapSize.set(resolution,resolution);
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 300;
    const d = 120;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    this.group.add(sunLight);

    const ambientLight = new THREE.AmbientLight(0xd97746, 0.85);
    this.group.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xfff1df, 0xe19a72, 1.85);
    this.group.add(hemiLight);

    // 2. Build Terrain & Regions
    this.buildMarsTerrain();

    // 3. Scatter Instanced Rocks
    this.buildInstancedRocks();

    // 4. Sample Beacons & Research Anomaly
    this.buildSampleBeacons();

    this.rovers={};
    for (const p of MarsRoverMissionInstance.active) {
      const rover=this.buildRoverMesh(p.num);
      this.rovers[p.num]=rover;
      this.group.add(rover.group);
    }
    this.cameras = MarsRoverMissionInstance.visibleDrivers.map(p=>{
      const camera=new THREE.PerspectiveCamera(50,1,.1,1000);
      camera.userData.seat=p.num;
      return camera;
    });

    // 6. Build Green Bordered Soil Sampling Indicator Regions
    this.buildGreenSoilZones();

    // 7. Airborne Dust Particles & Wheel Trail Particles
    this.buildAirborneDust();
    this.buildWheelDustEmitter();

    parentScene.add(this.group);

    // Hook split-screen custom rendering
    EngineInstance.setCustomRenderCallback(this.renderSplitScreen.bind(this));
  }

  cleanup() {
    EngineInstance.setCustomRenderCallback(null);
    if (EngineInstance.renderer) {
      try {
        if(this.originalRatio)EngineInstance.renderer.setPixelRatio(this.originalRatio);
        this.originalRatio=null;
        if(this.originalShadows!=null)EngineInstance.renderer.shadowMap.enabled=this.originalShadows;
        EngineInstance.renderer.setScissorTest(false);
        EngineInstance.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
      } catch (_) {}
    }
    if (this.group) {
      if (this.group.parent) {
        this.group.parent.remove(this.group);
      }
      this.group.traverse((child) => {
        if (child.isSprite) {child.material.map?.dispose();child.material.dispose();}
        if (child.isLight) child.dispose?.();
        if (child.isMesh || child.isPoints) {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material.dispose();
          }
        }
      });
    }
    this.sampleBeacons = [];
    this.greenSoilMeshes = [];
    this.rovers = {};
    if (EngineInstance.scene) {
      EngineInstance.scene.background = new THREE.Color(0x02040a);
      EngineInstance.scene.fog = null;
    }
    if (EngineInstance.renderer) {
      EngineInstance.renderer.setClearColor(0x02040a, 1);
    }
  }

  // PROCEDURAL MARS TERRAIN WITH 4 REGIONS & HEIGHTFIELD
  buildMarsTerrain() {
    const size = 260;
    const segments = EngineInstance.quality===1?104:MarsRoverMissionInstance.playerCount>2?160:224;
    const geom = new THREE.PlaneGeometry(size, size, segments, segments);
    geom.rotateX(-Math.PI / 2);

    const posAttr = geom.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    const cBase = new THREE.Color(0x9c614b); // Mars rust red base
    const cDune = new THREE.Color(0xd39b70); // Dune orange
    const cCrater = new THREE.Color(0x593e37); // Dark crater basalt
    const cResearch = new THREE.Color(0x88503c); // Research clay

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);

      const craterDist = Math.hypot(x - 60, z + 55);
      posAttr.setY(i, this.getTerrainHeight(x, z));

      const blend = THREE.MathUtils.smoothstep;
      const streak = Math.sin(.28*x+.16*z+Math.sin(z*.31)*2);
      const finalColor = cBase.clone()
        .lerp(cDune, .7*blend(-x,21,39)*blend(z,12,28))
        .lerp(cCrater, .76*(1-blend(craterDist+streak,28,39)))
        .lerp(cResearch, .65*blend(-x,34,46)*blend(-z,34,46))
        .multiplyScalar(1+.09*streak+.055*Math.sin(x*1.27-z*.33));
      colors[i * 3] = finalColor.r;
      colors[i * 3 + 1] = finalColor.g;
      colors[i * 3 + 2] = finalColor.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const terrainMat = flightMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.08,
      flatShading: false
    });

    this.terrainMesh = new THREE.Mesh(geom, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);
  }

  getTerrainHeight(x, z) {
    let h = Math.sin(x * 0.04) * 2.2 + Math.cos(z * 0.03) * 2.5 + Math.sin(x * 0.08 + z * 0.08) * 0.8;
    h += Math.sin(x * 0.35 + z * 0.21) * 0.35 + Math.cos(x * 0.5 - z * 0.4) * 0.22;

    const blend = THREE.MathUtils.smoothstep;
    h += blend(-x,21,39)*blend(z,12,28) *
      (Math.sin(x*.12-z*.08)*4.5 + Math.cos(z*.15)*2.2);
    const d = Math.hypot(x-60,z+55);
    h += 2.8 * Math.exp(-((d-26)**2)/24) - 8.75*(1-blend(d,0,25));
    h += blend(-x,34,46)*blend(-z,34,46) *
      (Math.sin(x*.1)*1.5 + Math.cos(z*.1)*1.5);
    return h;
  }

  // INSTANCED BOULDERS & ROCKS
  buildInstancedRocks() {
    const rockCount = 200;
    const baseRockGeom = new THREE.DodecahedronGeometry(1, 1);
    const rockMat = flightMaterial({
      color: 0x60443a,
      roughness: 0.95,
      metalness: 0.05
    });

    this.rockInstancedMesh = new THREE.InstancedMesh(baseRockGeom, rockMat, rockCount);
    this.rockInstancedMesh.castShadow = true;
    this.rockInstancedMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    this.rockColliders = [];

    let seed = 42;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    for (let i = 0; i < rockCount; i++) {
      let rx = (rnd() - 0.5) * 220;
      let rz = (rnd() - 0.5) * 220;

      // Keep starting spawn area clear
      if (Math.abs(rx) < 18 && Math.abs(rz) < 18) {
        rx += 30;
      }

      const hut = MarsRoverMissionInstance.hut;
      if (Math.hypot(rx-hut.x,rz-hut.z) < 13) rx += 30;
      const ry = this.getTerrainHeight(rx, rz);
      const scaleBase = 0.5 + rnd() * 2.2;
      const scaleX = scaleBase * (0.7 + rnd() * 0.6);
      const scaleY = scaleBase * (0.6 + rnd() * 0.8);
      const scaleZ = scaleBase * (0.7 + rnd() * 0.6);

      dummy.position.set(rx, ry + scaleY * 0.4, rz);
      dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      dummy.scale.set(scaleX, scaleY, scaleZ);
      dummy.updateMatrix();

      this.rockInstancedMesh.setMatrixAt(i, dummy.matrix);

      if (scaleBase > 1.2) {
        this.rockColliders.push({
          x: rx,
          z: rz,
          radius: Math.max(scaleX, scaleZ) * 1.05
        });
      }
    }

    this.rockInstancedMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.rockInstancedMesh);
  }

  checkRockCollision(x, z, roverRadius = 1.3) {
    if (!this.rockColliders) return false;
    for (let i = 0; i < this.rockColliders.length; i++) {
      const r = this.rockColliders[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const minDist = r.radius + roverRadius;
      if (dx * dx + dz * dz < minDist * minDist) {
        return true;
      }
    }
    return false;
  }

  // SAMPLE BEACONS & ANOMALY
  buildSampleBeacons() {
    const zones = MarsRoverMissionInstance.sampleZones;

    zones.forEach(z => {
      const beacon = new THREE.Group();
      const gy = this.getTerrainHeight(z.x, z.z);
      beacon.position.set(z.x, gy, z.z);

      const beamGeom = new THREE.CylinderGeometry(0.15, 0.15, 20, 8);
      beamGeom.translate(0, 10, 0);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending
      });
      const beam = new THREE.Mesh(beamGeom, beamMat);
      beacon.add(beam);

      const ringGeom = new THREE.RingGeometry(1.5, 2.2, 16);
      ringGeom.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.y = 0.2;
      beacon.add(ring);

      this.group.add(beacon);
      this.sampleBeacons.push({ group: beacon, beam, ring, zone: z });
    });

    const {x,z,radius} = MarsRoverMissionInstance.hut;
    const hut = new THREE.Group();
    hut.position.set(x,this.getTerrainHeight(x,z),z);
    const shell = flightMaterial({color:0xe5d8bf, roughness:.64});
    const frame = flightMaterial({color:0x36414a, metalness:.55});
    const lamp = new THREE.MeshBasicMaterial({color:0xffb348});
    const box = (size, pos, material) => {
      const block = new THREE.Mesh(new THREE.BoxGeometry(...size),material);
      block.position.set(...pos);
      block.castShadow = true;
      hut.add(block);
    };
    box([7,5,6],[0,1,0],shell);
    box([7.6,.4,6.6],[0,3.7,0],frame);
    box([2.2,3,.25],[0,1.3,3],frame);
    box([7.2,.28,6.2],[0,3.15,0],lamp);
    box([.18,9,.18],[2.5,7,0],frame);
    box([.6,1,.6],[2.5,11.5,0],lamp);
    const finish = new THREE.Mesh(new THREE.RingGeometry(radius-.35,radius,64),lamp);
    finish.rotation.x = -Math.PI/2;
    finish.position.y = .32;
    hut.add(finish);
    this.group.add(hut);
  }

  // FACTORY TO BUILD PROCEDURAL 6-WHEELED ROVER FOR PLAYER 1 OR 2
  buildRoverMesh(playerNum) {
    const roverGroup = new THREE.Group();
    roverGroup.name = `mars_rover_p${playerNum}`;

    const isP1 = playerNum === 1;
    const bodyMat = flightMaterial({ color: 0xe2e8f0, roughness: 0.46, metalness: 0.18 });
    const darkMat = flightMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.8 });
    const foilMat = flightMaterial({
      color: isP1 ? 0xf59e0b : 0x0284c7, // Gold foil for P1, Cyan-blue foil for P2
      roughness: 0.4,
      metalness: 0.8
    });
    const tireMat = flightMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.4 });
    const solarMat = flightMaterial({ color: 0x1e3a8a, roughness: 0.2, metalness: 0.9 });
    const pilot=MarsRoverMissionInstance.players[playerNum];
    const accentColor=pilot.color || '#ff5265';

    finishRover(bodyMat, solarMat);
    // Main Chassis Body
    const chassisGeom = new THREE.BoxGeometry(1.6, 0.6, 2.2);
    const chassisMesh = new THREE.Mesh(chassisGeom, bodyMat);
    chassisMesh.position.set(0, 0.8, 0);
    chassisMesh.castShadow = true;
    roverGroup.add(chassisMesh);

    // Foil Insulation Wrap on Rear Payload
    const foilGeom = new THREE.BoxGeometry(1.4, 0.4, 0.8);
    const foilMesh = new THREE.Mesh(foilGeom, foilMat);
    foilMesh.position.set(0, 1.1, -0.6);
    roverGroup.add(foilMesh);

    // Twin Solar Panel Wings
    const panelGeom = new THREE.BoxGeometry(1.2, 0.04, 1.6);
    const leftSolar = new THREE.Mesh(panelGeom, solarMat);
    leftSolar.position.set(-1.4, 1.15, 0);
    roverGroup.add(leftSolar);

    const rightSolar = new THREE.Mesh(panelGeom, solarMat);
    rightSolar.position.set(1.4, 1.15, 0);
    roverGroup.add(rightSolar);

    // Camera Mast Structure (Front-Center)
    const cameraMast = new THREE.Group();
    const mastPoleGeom = new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8);
    const mastPole = new THREE.Mesh(mastPoleGeom, darkMat);
    mastPole.position.set(0, 0.6, 0);
    cameraMast.add(mastPole);

    const headGeom = new THREE.BoxGeometry(0.4, 0.2, 0.25);
    const headMesh = new THREE.Mesh(headGeom, bodyMat);
    headMesh.position.set(0, 1.2, 0);
    cameraMast.add(headMesh);

    // Dual Lens Optics
    const lensGeom = new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12);
    lensGeom.rotateX(Math.PI / 2);
    const lensMat = new THREE.MeshBasicMaterial({ color: accentColor });

    const lensL = new THREE.Mesh(lensGeom, lensMat);
    lensL.position.set(-0.1, 1.2, 0.12);
    cameraMast.add(lensL);

    const lensR = new THREE.Mesh(lensGeom, lensMat);
    lensR.position.set(0.1, 1.2, 0.12);
    cameraMast.add(lensR);

    cameraMast.position.set(0, 1.1, 0.8);
    roverGroup.add(cameraMast);

    // Dish Antenna
    const dishGeom = new THREE.CylinderGeometry(0.35, 0.05, 0.1, 16);
    dishGeom.rotateX(Math.PI / 4);
    const dishMesh = new THREE.Mesh(dishGeom, darkMat);
    dishMesh.position.set(0.5, 1.4, -0.7);
    roverGroup.add(dishMesh);

    // Identification Flag Marker (P1 / P2)
    const flagPoleGeom = new THREE.CylinderGeometry(0.02, 0.02, 1.8, 6);
    const flagPole = new THREE.Mesh(flagPoleGeom, darkMat);
    flagPole.position.set(-0.6, 1.6, -0.9);
    roverGroup.add(flagPole);

    const cloth=document.createElement('canvas');
    cloth.width=512; cloth.height=160;
    const paint=cloth.getContext('2d');
    paint.fillStyle=accentColor;
    paint.fillRect(0,0,512,160);
    paint.fillStyle='#081423';
    paint.font='bold 84px sans-serif';
    paint.fillText((pilot.symbol||'')+' 0'+playerNum,20,85);
    paint.font='bold 46px sans-serif';
    paint.fillText(pilot.name,20,141,470);
    const label=new THREE.CanvasTexture(cloth);
    label.colorSpace=THREE.SRGBColorSpace;
    const flag=new THREE.Sprite(new THREE.SpriteMaterial({map:label}));
    flag.scale.set(1.45,.46,1);
    flag.position.set(-.6,2.45,-.9);
    roverGroup.add(flag);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.07,12,8),lensMat);
    lamp.position.set(-.6,2.76,-.9);
    roverGroup.add(lamp);

    // Articulated Robotic Arm with Glass Test Tube
    const roboticArm = new THREE.Group();
    roboticArm.position.set(0.6, 0.8, 0.9);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), darkMat);
    roboticArm.add(shoulder);

    const armSegment1 = new THREE.Group();
    const seg1Geom = new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8);
    seg1Geom.translate(0, 0.3, 0);
    const seg1Mesh = new THREE.Mesh(seg1Geom, bodyMat);
    armSegment1.add(seg1Mesh);
    roboticArm.add(armSegment1);

    const armSegment2 = new THREE.Group();
    armSegment2.position.set(0, 0.6, 0);
    const seg2Geom = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8);
    seg2Geom.translate(0, 0.25, 0);
    const seg2Mesh = new THREE.Mesh(seg2Geom, darkMat);
    armSegment2.add(seg2Mesh);

    const clawGroup = new THREE.Group();
    clawGroup.position.set(0, 0.5, 0);
    const clawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.16), foilMat);
    clawGroup.add(clawMesh);

    // Glass test tube
    const testTubeGroup = new THREE.Group();
    testTubeGroup.position.set(0.08, -0.1, 0.08);

    const glassMat = flightMaterial({
      color: 0xe0f2fe,
      roughness: 0.1,
      metalness: 0.9,
      transparent: true,
      opacity: 0.65
    });
    const testTubeGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.35, 16), glassMat);
    testTubeGroup.add(testTubeGlass);

    const capMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.06, 12),
      flightMaterial({ color: 0x0f172a, roughness: 0.5 })
    );
    capMesh.position.set(0, 0.18, 0);
    testTubeGroup.add(capMesh);

    const fillGeom = new THREE.CylinderGeometry(0.038, 0.038, 0.28, 12);
    fillGeom.translate(0, -0.12, 0);
    const testTubeFillMesh = new THREE.Mesh(fillGeom, flightMaterial({ color: 0xd39b70, roughness: 0.95 }));
    testTubeFillMesh.scale.set(1, 0.001, 1);
    testTubeGroup.add(testTubeFillMesh);

    clawGroup.add(testTubeGroup);
    armSegment2.add(clawGroup);
    armSegment1.add(armSegment2);
    roverGroup.add(roboticArm);

    // 6 Wheels with Suspension Pivots
    const wheelGeom = new THREE.CylinderGeometry(.303,.303,.28,32);
    const rib = new THREE.BoxGeometry(.29,.032,.045);
    const hub = new THREE.CylinderGeometry(.155,.155,.305,16).rotateZ(Math.PI/2);
    const strut = new THREE.CylinderGeometry(.038,.038,1,8);
    const alongY=new THREE.Vector3(0,1,0);
    wheelGeom.rotateZ(Math.PI / 2);

    const wheels = [];
    const frontSteerPivots = [];

    const wheelOffsets = [
      { x: -1.0, y: 0.32, z: 0.9, isSteering: true },
      { x: -1.0, y: 0.32, z: 0.0, isSteering: false },
      { x: -1.0, y: 0.32, z: -0.9, isSteering: true },
      { x: 1.0, y: 0.32, z: 0.9, isSteering: true },
      { x: 1.0, y: 0.32, z: 0.0, isSteering: false },
      { x: 1.0, y: 0.32, z: -0.9, isSteering: true }
    ];

    wheelOffsets.forEach(off => {
      const pivot = new THREE.Group();
      pivot.position.set(off.x, off.y, off.z);

      const wheelMesh = new THREE.Mesh(wheelGeom, tireMat);
      wheelMesh.castShadow = true;
      const treads=new THREE.InstancedMesh(rib,tireMat,18);
      const matrix=new THREE.Matrix4();
      for(let i=0;i<18;i++) {
        const theta=i*Math.PI/9;
        matrix.makeRotationX(theta).setPosition(0,.306*Math.cos(theta),.306*Math.sin(theta));
        treads.setMatrixAt(i,matrix);
      }
      wheelMesh.add(treads,new THREE.Mesh(hub,darkMat));
      pivot.add(wheelMesh);
      const anchor=new THREE.Vector3(.53*off.x,.71,.65*off.z);
      const link=new THREE.Mesh(strut,darkMat);
      roverGroup.add(link);
      wheelMesh.userData.follow=()=>{
        const direction=new THREE.Vector3().subVectors(pivot.position,anchor);
        link.position.lerpVectors(anchor,pivot.position,.5);
        link.scale.y=direction.length();
        link.quaternion.setFromUnitVectors(alongY,direction.normalize());
      };

      roverGroup.add(pivot);
      wheels.push(wheelMesh);
      if (off.isSteering) {
        frontSteerPivots.push(pivot);
      }
    });

    return {
      group: roverGroup,
      wheels,
      frontSteerPivots,
      cameraMast,
      roboticArm,
      armSegment1,
      armSegment2,
      clawGroup,
      testTubeGroup,
      testTubeFillMesh,
      isArmAnimating: false
    };
  }

  // GREEN SOIL SAMPLE INDICATORS
  buildGreenSoilZones() {
    this.greenSoilGroup = new THREE.Group();
    const ringGeom = new THREE.RingGeometry(2.5, 3.8, 32);
    ringGeom.rotateX(-Math.PI / 2);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75
    });

    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(ringGeom, ringMat.clone());
      ring.position.set(0, -999, 0);
      this.greenSoilGroup.add(ring);
      this.greenSoilMeshes.push(ring);
    }
    this.group.add(this.greenSoilGroup);
  }

  // AIRBORNE DUST PARTICLES
  buildAirborneDust() {
    const count = 350;
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 160;
      positions[i * 3 + 1] = 1.0 + Math.random() * 25.0;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 160;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xd39b70,
      size: 0.35,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });

    this.dustParticles = new THREE.Points(geom, mat);
    this.group.add(this.dustParticles);
  }

  buildWheelDustEmitter() {
    const count = 80;
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = -9999;
      positions[i * 3 + 2] = 0;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xc85a32,
      size: 0.4,
      transparent: true,
      opacity: 0.5,
      blending: THREE.NormalBlending,
      depthWrite: false
    });

    this.wheelDustParticles = new THREE.Points(geom, mat);
    this.group.add(this.wheelDustParticles);
  }

  emitWheelDust(origin) {
    if (!this.wheelDustParticles) return;
    const posAttr = this.wheelDustParticles.geometry.attributes.position;
    const idx = Math.floor(Math.random() * posAttr.count);
    posAttr.setXYZ(
      idx,
      origin.x + (Math.random() - 0.5) * 0.6,
      origin.y + 0.1,
      origin.z + (Math.random() - 0.5) * 0.6
    );
    posAttr.needsUpdate = true;
  }

  // ANIMATE TEST TUBE SAMPLING FOR GIVEN PLAYER
  animateTestTubeScoop(playerNum, soilColor, onDone) {
    const r = this.rovers[playerNum];
    if (!r || r.isArmAnimating) {
      if (onDone) onDone();
      return;
    }

    r.isArmAnimating = true;
    if (r.testTubeFillMesh) {
      r.testTubeFillMesh.material.color.setHex(soilColor);
    }

    const tl = gsap.timeline({
      onComplete: () => {
        r.isArmAnimating = false;
        if (onDone) onDone();
      }
    });

    // Lower arm -> scoop -> raise arm
    tl.to(r.armSegment1.rotation, { x: 0.85, duration: 0.45, ease: "power2.out" })
      .to(r.armSegment2.rotation, { x: 0.95, duration: 0.45, ease: "power2.out" }, "-=0.2")
      .to(r.testTubeFillMesh.scale, { y: 1.0, duration: 0.35, ease: "power1.inOut" })
      .to(r.armSegment1.rotation, { x: 0.0, duration: 0.5, ease: "power2.inOut" }, "+=0.1")
      .to(r.armSegment2.rotation, { x: 0.0, duration: 0.5, ease: "power2.inOut" }, "-=0.35");
  }

  // UPDATE LOOP (60 FPS)
  update(delta, time) {
    this.time = time;
    this.sky.material.uniforms.seconds.value = time;
    const mission = MarsRoverMissionInstance;

    // Update Rover 1 and Rover 2 meshes
    mission.active.forEach(({num:pNum}) => {
      const p = mission.players[pNum];
      const r = this.rovers[pNum];
      if (r) r.group.visible = pNum === 1 || mission.isSplitScreen;
      if (!p || !r) return;

      const rx = p.roverX;
      const rz = p.roverZ;
      const ry = this.getTerrainHeight(rx, rz);

      const facingX = Math.sin(p.roverRotation);
      const facingZ = Math.cos(p.roverRotation);
      const sideX = Math.cos(p.roverRotation);
      const sideZ = -Math.sin(p.roverRotation);

      const frontY = this.getTerrainHeight(rx + facingX * 1.6, rz + facingZ * 1.6);
      const backY = this.getTerrainHeight(rx - facingX * 1.6, rz - facingZ * 1.6);
      const leftY = this.getTerrainHeight(rx + sideX * 0.9, rz + sideZ * 0.9);
      const rightY = this.getTerrainHeight(rx - sideX * 0.9, rz - sideZ * 0.9);

      const pitch = Math.atan2(frontY - backY, 3.2);
      const roll = Math.atan2(leftY - rightY, 1.8);

      r.group.position.set(rx, ry, rz);
      r.group.rotation.order='YXZ';
      r.group.rotation.y = p.roverRotation;
      r.group.rotation.x = THREE.MathUtils.lerp(r.group.rotation.x || 0, -pitch, 0.25);
      r.group.rotation.z = THREE.MathUtils.lerp(r.group.rotation.z || 0, roll, 0.25);

      const bob = Math.sin((time + pNum * 2) * 8.0) * 0.015 * Math.min(1, Math.abs(p.speed) / 3.0);
      r.group.position.y += bob;

      const contact=new THREE.Vector3();
      const inverse=r.group.quaternion.clone().invert();
      r.wheels.forEach(w => {
        const pivot=w.parent;
        contact.copy(pivot.position).applyQuaternion(r.group.quaternion).add(r.group.position);
        contact.y=this.getTerrainHeight(contact.x,contact.z)+.321;
        pivot.position.y=contact.sub(r.group.position).applyQuaternion(inverse).y;
        w.userData.follow();
        w.rotation.x+=p.speed*delta/.321;
      });

      const steerAngle = (p.keys.left ? 0.35 : 0) - (p.keys.right ? 0.35 : 0);
      r.frontSteerPivots.forEach(pivot => {
        pivot.rotation.y = Math.sign(pivot.position.z)*steerAngle;
      });

      if (r.cameraMast) {
        r.cameraMast.rotation.y = Math.sin((time + pNum) * 0.5) * 0.08;
      }

      if (Math.abs(p.speed) > 0.5) {
        this.emitWheelDust(r.group.position);
      }
    });

    // Sample Beacons Animation
    this.sampleBeacons.forEach(b => {
      if (b.ring) b.ring.rotation.z = time * 1.5;
      if (b.beam) b.beam.material.opacity = 0.25 + Math.sin(time * 3) * 0.1;
    });

    // Atmospheric Dust
    if (this.dustParticles) {
      const windFactor = THREE.MathUtils.clamp(mission.windSpeed / 20, 0.4, 2.5);
      const gust = 1.0 + Math.sin(time * 0.6) * 0.35;
      const driftSpeed = windFactor * gust;

      const posAttr = this.dustParticles.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        let x = posAttr.getX(i) + delta * 1.8 * driftSpeed;
        let y = posAttr.getY(i) + Math.sin(time * 0.4 + posAttr.getX(i) * 0.05) * delta * 0.3;
        let z = posAttr.getZ(i) + delta * 0.8 * driftSpeed;
        if (x > 130) x = -130;
        if (z > 130) z = -130;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    }

    // Update Cameras
    this.updateCameras(delta);
  }

  updateCameras(delta) {
    const mission = MarsRoverMissionInstance;

    for (const camera of this.cameras) {
      const seat = camera.userData.seat;
      this.updateSingleCamera(camera,this.rovers[seat].group,mission.players[seat]);
    }
  }

  updateSingleCamera(camera, roverGroup, playerState) {
    if (!roverGroup || !playerState) return;

    const tempPos = new THREE.Vector3();
    const tempCamPos = new THREE.Vector3();
    const tempTarget = new THREE.Vector3();

    roverGroup.getWorldPosition(tempPos);
    const rot = roverGroup.rotation.y;

    if (playerState.inViewfinder) {
      if (playerState.viewfinderMode === 'sky') {
        const mastOffset = new THREE.Vector3(0, 2.3, 0.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        tempCamPos.copy(tempPos).add(mastOffset);
        const lookTarget = new THREE.Vector3(0, 8.0, 15.0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        tempTarget.copy(tempPos).add(lookTarget);
      } else {
        const mastOffset = new THREE.Vector3(0, 2.2, 0.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        tempCamPos.copy(tempPos).add(mastOffset);
        const lookTarget = new THREE.Vector3(0, -1.8, 4.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        tempTarget.copy(tempPos).add(lookTarget);
      }
    } else if (playerState.inSamplingMode) {
      const armCamOffset = new THREE.Vector3(0.8, 2.4, 1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      tempCamPos.copy(tempPos).add(armCamOffset);
      const lookTarget = new THREE.Vector3(0.0, 0.2, 2.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      tempTarget.copy(tempPos).add(lookTarget);
    } else {
      // Normal Third-Person Follow Camera
      const camOffset = new THREE.Vector3(0, 3.8, -Math.max(8.5, 5.7 / camera.aspect)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      tempCamPos.copy(tempPos).add(camOffset);
      tempTarget.copy(tempPos).add(new THREE.Vector3(0, 1.4, 0));

      const minCamY = this.getTerrainHeight(tempCamPos.x, tempCamPos.z) + 1.8;
      if (tempCamPos.y < minCamY) {
        tempCamPos.y = minCamY;
      }
    }

    if (!camera.userData.tracking) {
      camera.position.copy(tempCamPos);
      camera.userData.tracking = true;
    } else {
      camera.position.lerp(tempCamPos, 0.09);
    }
    camera.lookAt(tempTarget);
  }

  // SPLIT SCREEN RENDER PASS HOOK
  renderSplitScreen(renderer, scene) {
    const {clientWidth:w,clientHeight:h}=renderer.domElement;
    if(this.cameras.length>=3 && renderer.getPixelRatio()>1) {

      renderer.setPixelRatio(1);
    }
    if(!w || !h) return;
    const now=performance.now();
    this.slowFrames=now-this.previousFrame>48 ? this.slowFrames+1 : Math.max(0,this.slowFrames-1);
    this.previousFrame=now;
    if(this.slowFrames>=10 && this.cameras.length>1){
      this.slowFrames=0;
      renderer.shadowMap.enabled=false;
      const ratio=renderer.getPixelRatio();
      if(ratio>.625)renderer.setPixelRatio(Math.max(.625,ratio-.125));
    }
    const shadow=renderer.shadowMap;
    const auto=shadow.autoUpdate;
    renderer.setScissorTest(true);
    try {
      for(const [i,box] of viewports(this.cameras.length,w,h).entries()) {
        const {x,y,width,height}=box;
        renderer.setViewport(x,y,width,height);
        renderer.setScissor(x,y,width,height);
        renderer.clearDepth();
        const camera=this.cameras[i];
        if(camera.aspect!==width/height) {
          camera.aspect=width/height;
          camera.updateProjectionMatrix();
        }
        renderer.render(scene,camera);
        shadow.autoUpdate=false;
      }
    } finally {
      shadow.autoUpdate=auto;
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,w,h);
    }
  }
}

export const MarsRoverSceneInstance = new MarsRoverScene();
export { MarsRoverScene };
