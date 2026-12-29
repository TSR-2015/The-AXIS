import {distanceTo} from '../missions/RoverRace.js';

const size=260;
const project=v=>size/2+v;
const backgrounds=new WeakMap();

// North is -Z. One map unit equals one metre, even at the edge of the course.
function terrain(mars) {
  const base=document.createElement('canvas');
  base.width=base.height=size;
  const g=base.getContext('2d');
  const pixels=g.createImageData(size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const h=mars.getTerrainHeight(x-size/2,y-size/2);
    const shade=12+1.6*h+(Math.abs(h-Math.round(h/2)*2)<.115?14:0);
    pixels.data.set([17+shade,24+shade*.8,34+shade*.62,255],(y*size+x)*4);
  }
  g.putImageData(pixels,0,0);
  g.strokeStyle='#cee9ff24';
  for(let i=30;i<size;i+=50){
    g.beginPath();g.moveTo(i,20);g.lineTo(i,240);
    g.moveTo(20,i);g.lineTo(240,i);g.stroke();
  }
  g.strokeStyle='#ffd09580';g.strokeRect(20,20,220,220);
  g.fillStyle='#060a14';
  for(const b of mars.rockColliders||[]) {
    g.beginPath();g.arc(project(b.x),project(b.z),b.radius,0,Math.PI*2);g.fill();
  }
  g.fillStyle='white';g.font='bold 16px sans-serif';g.textAlign='center';
  g.fillText('N',130,16);
  g.fillText('50 m',130,256);
  g.fillRect(105,241,50,2);
  return base;
}

export function drawSurveyMap(canvas,mission,seat,mars) {
  const driver=mission.players[seat];
  if(!driver)return;
  if(!backgrounds.has(mars))backgrounds.set(mars,terrain(mars));
  const g=canvas.getContext('2d');
  g.save();
  g.scale(canvas.width/size,canvas.height/size);
  g.drawImage(backgrounds.get(mars),0,0);
  const sites=mission.sampleZones;
  const next=sites.filter(s=>!driver.visited.has(s.id))
    .sort((a,b)=>distanceTo(driver,a)-distanceTo(driver,b))[0]||mission.hut;
  g.strokeStyle='#ffe0a2';g.lineWidth=3;g.setLineDash([5,5]);
  g.beginPath();g.moveTo(project(driver.roverX),project(driver.roverZ));
  g.lineTo(project(next.x),project(next.z));g.stroke();g.setLineDash([]);
  g.textAlign='center';g.textBaseline='middle';g.font='bold 17px sans-serif';
  for(const [i,site] of [...sites,mission.hut].entries()){
    const done=driver.visited.has(site.id);
    const finish=site===mission.hut;
    const x=project(site.x),y=project(site.z);
    g.fillStyle=done?'#83dcbc':finish?'#ffc56f':'#8cddff';
    g.strokeStyle=next===site?'white':'#101621';
    g.beginPath();g.arc(x,y,12,0,Math.PI*2);g.fill();g.stroke();
    g.fillStyle='#0c1520';
    g.fillText(done?'✓':finish?'H':String(i+1),x,y+1);
  }
  for(const p of mission.active){
    if(p===driver)continue;
    g.fillStyle=p.color;g.strokeStyle='#010715';
    const x=project(p.roverX),y=project(p.roverZ);
    g.strokeText(p.symbol,x,y);g.fillText(p.symbol,x,y);
  }
  g.translate(project(driver.roverX),project(driver.roverZ));
  g.rotate(-driver.roverRotation);
  g.beginPath();g.moveTo(0,14);g.lineTo(-10,-10);g.lineTo(0,-6);g.lineTo(10,-10);g.closePath();
  g.strokeStyle='#fff';g.lineWidth=3;g.fillStyle=driver.color;g.fill();g.stroke();
  g.restore();
}
