import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, sites, step } from '../src/mission6/Flight.js';
import { completeSample, REGION_IDS, HUT, canFinish } from '../src/missions/RoverRace.js';

test('samples must be in range, unique and collected by the same driver', () => {
  const rover = () => ({visited:new Set(), score:0, roverX:0, roverZ:0});
  const a = rover(), b = rover();
  for (const [i,id] of REGION_IDS.entries()) {
    const zone = {id,x:20*i+10,z:0,radius:8};
    assert.equal(completeSample(a,zone),null);
    a.roverX = zone.x;
    assert.equal(completeSample(a,zone),zone);
    assert.equal(completeSample(a,zone),null);
    assert.equal(a.score,(i+1)*5000);
    assert.equal(b.score,0);
    assert.equal(canFinish(a),false);
  }
  a.roverX=HUT.x;
  a.roverZ=HUT.z;
  assert.ok(canFinish(a));
});

for (const site of sites) {
  test(site.name+' can be landed using only the controls', () => {
    const f=launch(site);
    for (let frame=0;frame<2400 && !f.result;frame++) {
      const steer=Math.sign((site.pad-f.x)*.7-f.vx);
      const burn=f.vy>Math.min(14,Math.sqrt(10*f.altitude+9));
      step(f,1/120,steer,burn);
    }
    assert.equal(f.result,'Touchdown');
    assert.ok(f.points>=1000);
  });
}

test('unsafe landings never score',()=>{
  for(const [x,vx,vy] of [[0,0,1],[59,4,2],[59,0,7]]) {
    const f=Object.assign(launch(sites[0]),{x,vx,vy,altitude:0});
    step(f,1/120,0,false);
    assert.ok(f.result);
    assert.equal(f.points,undefined);
  }
});
