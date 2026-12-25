export const REGION_POINTS = 5000;
export const REGION_IDS = Object.freeze(['SAMPLE_SOIL_01','SAMPLE_SAND_02','SAMPLE_ROCK_03']);
export const FINISH_SCORE = REGION_POINTS * REGION_IDS.length;
export const HUT = Object.freeze({ x: -75, z: -70, radius: 8, region: 'Finish hut' });

export function distanceTo(player, target) {
  return Math.hypot(player.roverX - target.x, player.roverZ - target.z);
}

// The simulation owns scoring. Camera, sample and discovery events are informational.
export function visitCheckpoint(player, zones) {
  const zone = zones.find(z => REGION_IDS.includes(z.id) && !player.visited.has(z.id) && distanceTo(player,z) <= z.radius);
  if (!zone) return null;
  player.visited.add(zone.id);
  player.score = player.visited.size * REGION_POINTS;
  return zone;
}

export function canFinish(player) {
  return player.score === FINISH_SCORE && player.visited.size === REGION_IDS.length && distanceTo(player,HUT) <= HUT.radius;
}
