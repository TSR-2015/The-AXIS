import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgressInstance as progress } from '../src/managers/ProgressManager.js';
import { ProfileInstance as profile } from '../src/managers/ProfileManager.js';

const data = new Map();
globalThis.localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key,value) => data.set(key,value)
};
profile.recordMissionComplete = () => {};

test('Mercury and Telescope records migrate once, including best scores and times',()=>{
  data.set(progress.storageKey,JSON.stringify({
    mission_6:{completed:true, score:4300, bestTime:'01:20.00'},
    mission_4:{completed:true, score:5000, bestTime:'02:23.00'}
  }));
  for(let i=0;i<2;i++){
    const record=progress.loadProgress();
    assert.equal(record.mission_4.score,4300);
    assert.equal(record.mission_6.bestTime,'02:23.00');
    assert.equal(record.mission_5.unlocked,true);
  }
});

test('new players unlock missions in order and replays preserve best scores',()=>{
  data.clear();
  for(let i=1;i<=6;i++){
    const record=progress.loadProgress();
    assert.equal(record['mission_'+i].unlocked,true);
    if(i<6) assert.equal(record['mission_'+(i+1)].unlocked,false);
    progress.completeMission('mission_'+i,1000,3,'00:24.00');
  }
  progress.completeMission('mission_6',500,1,'00:35.00');
  assert.equal(progress.loadProgress().mission_6.score,1000);
  assert.equal(progress.loadProgress().mission_6.stars,3);
  assert.equal(progress.getOverallPercent(),100);
});

test('callsign and avatar edits keep other profile fields',async()=>{
  globalThis.fetch=async()=>({ok:true});
  await profile.applyProfileUpdate({name:'Sky',avatarId:'scientist_03',interests:['mars']});
  await profile.applyProfileUpdate({name:'Star'});
  assert.equal(profile.getProfile().avatarId,'scientist_03');
  await profile.applyProfileUpdate({avatarId:'commander_02'});
  assert.equal(profile.getProfile().name,'Star');
  assert.deepEqual(profile.getProfile().interests,['mars']);
});
