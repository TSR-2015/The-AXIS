import * as THREE from 'three';

// Render each body in a tightly cropped viewport so the HUD can composite
// it with its own trajectory lines, shock waves and instruments.
export class DefenseBodies {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true });
    this.renderer.setSize(512,512,false);
    this.camera = new THREE.OrthographicCamera(-1.18,1.18,1.18,-1.18,.1,10);
    this.camera.position.z = 4;
    this.scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffedcc,3.2);
    sun.position.set(-4,3,2);
    const rim = new THREE.DirectionalLight(0x639fff,2);
    rim.position.set(3,-1,-3);
    this.scene.add(sun,rim,new THREE.HemisphereLight(0x9fbffa,0x443449,.38));

    const surface = new THREE.IcosahedronGeometry(1,48);
    const v = surface.attributes.position;
    const colors = [];
    // Sample the same displacement at shared vertices to keep the mesh sealed.
    for(let i=0;i<v.count;i++) {
      const x=v.getX(i), y=v.getY(i), z=v.getZ(i);
      const noise = n => Math.sin(n*x+2)*Math.cos(n*y-1)*Math.sin(n*z+1);
      const grain=noise(43)+.5*noise(78);
      let r=.94+.16*noise(4)+.09*noise(9)+.045*noise(19)+.022*grain;
      for(const [a,b,c,size] of [[-.42,.28,.86,.26],[.4,-.3,.86,.18],[.12,.75,.65,.13],[-.7,-.68,.18,.22]]) {
        const d=Math.hypot(x-a,y-b,z-c)/size;
        if(d<1.25) r+=size*(.16*Math.exp(-55*(d-.93)**2)-.44*Math.max(0,1-d*d));
      }
      v.setXYZ(i,x*r,y*r*.81,z*r*.88);
      const shade=.35+.14*grain+.09*noise(7);
      colors.push(shade,shade*.84,shade*.72);
    }
    surface.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    surface.computeVertexNormals();
    this.rock = new THREE.Mesh(surface,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96}));
    const loader = new THREE.TextureLoader();
    const day = loader.load('/images/2048-earth_day.jpg');
    day.colorSpace=THREE.SRGBColorSpace;
    const night = loader.load('/images/2048-earth_night.jpg');
    night.colorSpace=THREE.SRGBColorSpace;
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1,72,48),
      new THREE.MeshPhongMaterial({map:day,emissiveMap:night,emissive:0x555566,shininess:8}));
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.009,64,40),
      new THREE.MeshLambertMaterial({map:loader.load('/images/2048-earth_clouds.png'),transparent:true,opacity:.57}));
    this.earth.add(this.clouds);
    this.scene.add(this.earth,this.rock);
  }

  paint(ctx,planet,x,y,r,time) {
    this.earth.visible=planet;
    this.rock.visible=!planet;
    this.earth.rotation.set(.17,-1.8+time*.025,-.28);
    this.clouds.rotation.y=time*.012;
    this.rock.rotation.set(.2+time*.045,time*.12,-.3);
    this.renderer.render(this.scene,this.camera);
    ctx.save();
    if(planet) {
      ctx.shadowColor='#248cff';
      ctx.shadowBlur=r*.2;
    }
    const extent=r*1.18;
    ctx.drawImage(this.renderer.domElement,x-extent,y-extent,extent*2,extent*2);
    if(planet) {
      ctx.shadowBlur=0;
      const halo=ctx.createRadialGradient(x,y,r*.88,x,y,r*1.06);
      halo.addColorStop(0,'#60beff00');
      halo.addColorStop(.63,'#7fdfff77');
      halo.addColorStop(.69,'#c4faffec');
      halo.addColorStop(1,'#389aff00');
      ctx.fillStyle=halo;
      ctx.fillRect(x-extent,y-extent,extent*2,extent*2);
    }
    ctx.restore();
  }

  dispose() {
    for(const mesh of [this.earth,this.clouds,this.rock]) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.emissiveMap?.dispose();
      mesh.material.dispose();
    }
    this.renderer.dispose();
  }
}

export function bloom(ctx,x,y,r,color) {
  const light=ctx.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,'#fffde9');
  light.addColorStop(.12,color+'cf');
  light.addColorStop(1,color+'00');
  ctx.fillStyle=light;
  ctx.fillRect(x-r,y-r,2*r,2*r);
}

export function scan(ctx,x,y,tx,ty,r,time) {
  const end=ty+Math.sin(time*2)*r;
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const beam=ctx.createLinearGradient(x,y,tx,end);
  beam.addColorStop(0,'#86edffb0');
  beam.addColorStop(1,'#20caff25');
  ctx.fillStyle=beam;
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.lineTo(tx-r,end-5);
  ctx.lineTo(tx+r,end+5);
  ctx.fill();
  ctx.fillStyle='#7beaff';
  ctx.fillRect(tx-r,end,2*r,1.5);
  bloom(ctx,x,y,18,'#36bcff');
  ctx.restore();
}
