export const REGION_POINTS = 5000;
export const REGION_IDS = Object.freeze(['SAMPLE_SOIL_01','SAMPLE_SAND_02','SAMPLE_ROCK_03']);
export const FINISH_SCORE = REGION_POINTS * REGION_IDS.length;
export const HUT = Object.freeze({ x: -75, z: -70, radius: 8, region: 'Finish hut' });

export function distanceTo(player, target) {
  return Math.hypot(player.roverX - target.x, player.roverZ - target.z);
}

// Only the scoop completion callback can commit a checkpoint.
export function completeSample(player, zone) {
  if (!zone || !REGION_IDS.includes(zone.id) || player.visited.has(zone.id) ||
      !(distanceTo(player, zone) <= zone.radius)) return null;
  player.visited.add(zone.id);
  player.score = player.visited.size * REGION_POINTS;
  return zone;
}

export function canFinish(player) {
  return player.score === FINISH_SCORE && player.visited.size === REGION_IDS.length && distanceTo(player,HUT) <= HUT.radius;
}

export const flags = ['#ff5265','#54b8ff','#48df92','#ffce44'];
export const symbols = ['▲','◆','●','■'];
export function teamOf(number, pair) {
  return pair ? (pair.includes(number) ? 'Alpha' : 'Bravo') : null;
}
export function standings(scores, winner) {
  return scores.map((score,i)=>i+1).sort((a,b)=>
    Number(b===winner)-Number(a===winner) || scores[b-1]-scores[a-1] || a-b);
}
export function viewports(count,w,h) {
  const cols = count===1 || (count===2 && h>w) ? 1 : 2;
  const rows = Math.ceil(count/cols);
  return Array.from({length:count},(_,i)=>{
    const col=i%cols, row=Math.floor(i/cols);
    const x=Math.floor(w*col/cols), top=Math.floor(h*row/rows);
    const right=count===3 && i===2 ? w : Math.floor(w*(col+1)/cols);
    const bottom=Math.floor(h*(row+1)/rows);
    return {x,y:h-bottom,top,width:right-x,height:bottom-top};
  });
}
