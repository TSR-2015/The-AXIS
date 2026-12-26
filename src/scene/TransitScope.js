// The exposure test and the display share a single optical coordinate system.
export const radius = 162;
export function inTransit(phase, round) {
  return Math.hypot(phase*840-420, round*26) + 28-round*4 <= radius;
}

function layer(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  return canvas.getContext('2d');
}

function disk(c,x,y,r,fill) {
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fillStyle=fill;
  c.fill();
}

function halo(c,x,y,r,color,alpha) {
  const light=c.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,color+alpha);
  light.addColorStop(1,color+'00');
  disk(c,x,y,r,light);
}

// Sample a smooth noise lattice at several scales, then bend the smaller
// cells along the broader convection bands. Bake once per system.
function photosphere(round,color) {
  const c=layer(660,660);
  const grid=Float32Array.from({length:65536},()=>Math.random());
  function noise(x,y) {
    const i=Math.floor(x), j=Math.floor(y);
    let u=x-i, v=y-j;
    u=u*u*(3-2*u);
    v=v*v*(3-2*v);
    const k=(i+j*256)&65535;
    return (1-v)*((1-u)*grid[k]+u*grid[(k+1)&65535])+
      v*((1-u)*grid[(k+256)&65535]+u*grid[(k+257)&65535]);
  }
  const ramps=[
    [[75,10,9],[220,48,9],[255,144,35],[255,245,174]],
    [[101,40,4],[243,125,16],[255,220,109],[255,255,247]],
    [[14,29,89],[24,100,220],[100,208,255],[250,255,255]]
  ];
  const pixels=c.createImageData(660,660);
  for(let j=0;j<660;j++) for(let i=0;i<660;i++) {
    const x=(i-330)/324, y=(j-330)/324;
    if(x*x+y*y>1) continue;
    const z=Math.sqrt(1-x*x-y*y);
    const a=x*9+noise(4*x,4*y)*2, b=y*9+noise(5*y,5*x)*2;
    const large=noise(a,b), fine=noise(a*6+large*3,b*6);
    const granules=noise(a*21+fine*2,b*21+large);
    const heat=Math.min(2.999, .61*z+.95*large+.68*fine+.83*granules+.18*Math.random());
    const k=Math.floor(heat), mix=heat-k, index=(j*660+i)*4;
    for(let n=0;n<3;n++) pixels.data[index+n]=ramps[round][k][n]*(1-mix)+ramps[round][k+1][n]*mix;
    pixels.data[index+3]=255;
  }
  c.putImageData(pixels,0,0);
  c.strokeStyle=color;
  c.lineWidth=3;
  c.beginPath();
  c.arc(330,330,323,0,Math.PI*2);
  c.stroke();
  return c.canvas;
}

export function createScope(canvas,round,color) {
  const c=canvas.getContext('2d');
  const sky=layer(840,560);
  const surface=photosphere(round,color);
  const corona=layer(560,560);
  const flares=[.37,2.45,3.78,5.55].map(a=>a+round*.7);
  halo(sky,190,375,310,'#254e92','44');
  halo(sky,660,130,260,'#674181','36');
  for(let i=0;i<1350;i++) {
    const x=Math.random()*840,y=Math.random()*560,r=Math.random()**5*1.3+.22;
    if(r>1.4) halo(sky,x,y,10,'#75baff','99');
    disk(sky,x,y,r,i%4?'#cce4ff99':'#ffeed5');
  }
  corona.translate(280,280);
  const glow=corona.createRadialGradient(0,0,154,0,0,275);
  for(const [t,alpha] of [[0,'ff'],[.12,'88'],[.38,'2b'],[1,'00']]) glow.addColorStop(t,color+alpha);
  disk(corona,0,0,275,glow);
  for(let i=0;i<2600;i++) {
    const angle=i*.00242;
    const reach=7+Math.random()**3*(37+19*Math.sin(11*angle));
    corona.save();
    corona.rotate(angle);
    corona.strokeStyle=color+'22';
    corona.beginPath();
    corona.moveTo(159,0);
    corona.quadraticCurveTo(170,3,160+reach,reach*.24);
    corona.stroke();
    corona.restore();
  }
  canvas.width=1260;
  canvas.height=840;
  c.scale(1.5,1.5);
  c.translate(420,280);
  return (now,phase,observing,captured)=>{
    c.clearRect(-420,-280,840,560);
    c.drawImage(sky.canvas,-420,-280);
    c.save();
    c.rotate(now*.000025);
    c.drawImage(corona.canvas,-280,-280);
    c.globalCompositeOperation='lighter';
    for(const angle of flares){
      c.save();
      c.rotate(angle);
      for(let j=0;j<26;j++) {
        const extent=185+j*.95+6*Math.sin(now*.0018+angle+j*.12);
        c.beginPath();
        c.moveTo(159,-25);
        c.bezierCurveTo(extent,-54+j,extent,31+j,157,14+j*.45);
        c.strokeStyle=color+'36';
        c.stroke();
      }
      c.restore();
    }
    c.restore();
    c.save();
    c.rotate(now*.000025);
    c.drawImage(surface,-165,-165,330,330);
    c.restore();
    const locked=(observing||captured)&&inTransit(phase,round);
    const accent=locked?'#78ffcf':'#a2c6dc';
    c.save();
    for(let i=0;i<120;i++){
      c.fillStyle=i%5?accent+'52':accent;
      c.fillRect(0,-225,1,i%5?4:11);
      c.rotate(Math.PI/60);
    }
    c.restore();
    c.font='500 15px monospace';
    c.fillStyle=accent;
    c.fillText(captured?'EXPOSURE SAVED':locked?'IN TRANSIT':observing?'TRACKING':'LIVE VIEW',-385,-226);
    c.fillText('0'+(round+1)+' / 03',304,-226);
    if(observing||captured) {
      const x=phase*840-420,y=round*26,r=28-round*4;
      const shade=c.createRadialGradient(x-6,y-6,1,x,y,r);
      shade.addColorStop(0,'#18253b');
      shade.addColorStop(.92,'#030510');
      shade.addColorStop(1,'#435873');
      disk(c,x,y,r,shade);
      c.save();
      c.translate(x,y);
      c.strokeStyle=accent;
      c.lineWidth=2;
      for(let i=0;i<4;i++){
        c.beginPath();
        c.moveTo(r+4,r-5);
        c.lineTo(r+4,r+4);
        c.lineTo(r-5,r+4);
        c.stroke();
        c.rotate(Math.PI/2);
      }
      c.restore();
    }
    return locked;
  };
}
