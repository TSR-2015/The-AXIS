function disk(c,x,y,r,color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fill();
}

function polygon(c,color,...points) {
  c.fillStyle = color;
  c.beginPath();
  for (let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  c.fill();
}

// Bake the static landscape once per viewport and landing site.
export function landscape(w,h,level) {
  const canvas = document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const c=canvas.getContext('2d');
  let seed=137+level;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#020511');
  sky.addColorStop(.57,'#101930');
  sky.addColorStop(.82,['#be7751','#995777','#446582'][level]);
  c.fillStyle=sky;
  c.fillRect(0,0,w,h);
  for(let i=0;i<750;i++) disk(c,random()*w,random()*h*.78,random()*1.25,'#e4efff88');
  const x=w*[.79,.21,.69][level], y=h*.44, r=Math.min(w,h)*.065;
  const glow=c.createRadialGradient(x,y,r,x,y,r*6);
  glow.addColorStop(0,'#fff5c5');
  glow.addColorStop(.12,'#ff914ab0');
  glow.addColorStop(1,'#fa6d2200');
  disk(c,x,y,r*6,glow);
  disk(c,x,y,r,'#fffce8');
  for(let layer=0;layer<4;layer++) {
    const base=h*(.67+.05*layer);
    let prev=base;
    for(let i=0;i<48;i++){
      const left=i*w/48, right=(i+1)*w/48;
      const top=base-(random()+Math.sin(i*.45)*.55)*h*.064;
      polygon(c,['#765967','#4b4053','#272638','#121728'][layer],left-1,prev,right,top,right,h,left-1,h);
      polygon(c, left<x?'#ffd2a52e':'#03081950',left,prev,right,top,left-w*.033,base+h*.09);
      prev=top;
    }
  }
  c.fillStyle='#101421';
  c.fillRect(0,h*.8,w,h*.2);
  for(let i=0;i<2600;i++) {
    const a=random()*w,b=h*(.8+random()*.2),s=random()**5*w*.017;
    polygon(c,'#303144',a,b,a+s,b-s*.35,a+s*1.6,b);
    polygon(c,'#070b15',a,b,a+s,b-s*.35,a+s*.6,b);
  }
  return canvas;
}

export function draw(c, background, f) {
  const {width:w,height:h}=c.canvas;
  c.drawImage(background,0,0);
  const floor=h*.8, x=w*f.x/100, y=floor-h*.0057*f.altitude;
  const pad=f.site.pad*w/100, size=f.site.width*w/100;
  c.fillStyle='#70ffe2';
  c.shadowColor='#20ffd7';
  c.shadowBlur=16;
  c.fillRect(pad-size/2,floor,size,5);
  for(const side of [-1,1]) {
    const edge=pad+side*size/2;
    c.fillRect(edge-1,floor-20,2,20);
    disk(c,edge,floor-20,4,'#dbffef');
  }
  c.shadowBlur=0;
  c.fillStyle='#e9fff9';
  c.textAlign='center';
  c.font='bold '+Math.max(15,h*.021)+'px monospace';
  c.fillText('▼',pad,floor-30);
  c.fillStyle='#ffffff60';
  for(let i=y+10;i<floor;i+=12) c.fillRect(x,i,2,5);
  c.save();
  c.translate(x,y);
  const scale=Math.min(w*.0015,h*.0022);
  c.scale(scale,scale);
  if(f.burning && !f.result) {
    c.shadowColor='#56deff';
    c.shadowBlur=22;
    polygon(c,'#41baff',-6,-6,6,-6,0,19+5*Math.sin(f.time*80));
    polygon(c,'white',-4,-6,4,-6,0,10);
    c.shadowBlur=0;
  }
  for(const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    polygon(c,'#d8e4f0',5,-14,8,-14,20,0,17,0);
    c.fillStyle='#ffba53';
    c.fillRect(15,-2,7,2);
    c.fillRect(9,-21,6,8);
    if(f.steer===-side && !f.result) polygon(c,'#8eefff',15,-20,29,-17,15,-14);
    c.restore();
  }
  polygon(c,'#8493ad',-12,-11,-10,-26,-5,-31,6,-31,12,-24,12,-11);
  polygon(c,'#f3f5fd',-12,-11,-10,-26,-5,-31,3,-31,5,-11);
  c.fillStyle='#be7223';
  c.fillRect(-12,-15,24,5);
  disk(c,0,-23,5,'#16283d');
  disk(c,-1,-24,2.6,'#70e7ff');
  c.restore();
}
