import * as THREE from 'three';

// Periodic value noise keeps the material seamless across repeated UVs.
const surfaces = new Map();
function surface(repeat) {
  if (surfaces.has(repeat)) return surfaces.get(repeat);
  const n = 128;
  const height = new Float32Array(n*n);
  let seed = 137;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  for (const size of [4,8,16,32,64,128]) {
    const grid = Float32Array.from({length:size*size},random);
    const sample = (x,y) => grid[(y%size)*size+x%size];
    for(let i=0;i<height.length;i++) {
      const x=i%n*size/n, y=Math.floor(i/n)*size/n;
      const a=Math.floor(x), b=Math.floor(y);
      const row = j => THREE.MathUtils.lerp(sample(a,j),sample(a+1,j),x-a);
      height[i]+=THREE.MathUtils.lerp(row(b),row(b+1),y-b)/6;
    }
  }
  const normals=new Uint8Array(n*n*4), orm=new Uint8Array(n*n*4);
  const v=new THREE.Vector3();
  height.forEach((h,i)=>{
    const x=i%n, y=Math.floor(i/n);
    v.set(h-height[y*n+(x+1)%n],h-height[((y+1)%n)*n+x],0.32).normalize();
    normals.set([128+127*v.x,128+127*v.y,128+127*v.z,255],4*i);
    orm.set([185+70*h,160+95*h,255,255],4*i);
  });
  function texture(data) {
    const map=new THREE.DataTexture(data,n,n);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.repeat.setScalar(repeat);
    map.generateMipmaps=true;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.magFilter=THREE.LinearFilter;
    map.needsUpdate=true;
    return map;
  }
  const packed=texture(orm);
  const maps={normalMap:texture(normals),roughnessMap:packed,aoMap:packed};
  surfaces.set(repeat,maps);
  return maps;
}

export function flightMaterial(options={}) {
  const terrain=options.vertexColors;
  const strength=terrain ? 0.95 : options.map ? 0.12 : 0.25;
  return new THREE.MeshStandardMaterial({
    ...surface(terrain ? 64 : 4),
    normalScale:new THREE.Vector2(strength,strength),
    aoMapIntensity:terrain ? 1 : 0.45,
    ...options
  });
}
