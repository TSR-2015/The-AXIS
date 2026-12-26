import { ProfileInstance } from './ProfileManager.js';

export const titles = {
  mission_1: 'Solar Orbiter', mission_2: 'Moon Mission', mission_3: 'Mars Rover',
  mission_4: 'Mercury Descent', mission_5: 'Planetary Defense', mission_6: 'Transit Hunter'
};
const campaign = Object.keys(titles);

class ProgressManager {
  constructor() {
    this.storageKey = 'in_the_outer_mission_progress';
    this.progress = this.loadProgress();
  }

  loadProgress() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(this.storageKey) ||
        localStorage.getItem('solar_sentinel_mission_progress') || '{}') || {};
    } catch { /* Empty record for unavailable or malformed storage. */ }
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
    if (!saved.campaignVersion) {
      // Old builds used mission_6 for Mercury and mission_4 for Telescope.
      [saved.mission_4, saved.mission_6] = [saved.mission_6, saved.mission_4];
    }
    const data = {campaignVersion: 2};
    campaign.forEach((id,i) => {
      data[id] = {completed:false,score:0,stars:0,bestTime:'--', ...saved[id]};
      data[id].unlocked = Boolean(!i || data[id].unlocked || data[id].completed ||
        data[campaign[i-1]]?.completed);
    });
    if (!saved.campaignVersion) this.saveProgressData(data);
    return data;
  }

  saveProgressData(data) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.storageKey, JSON.stringify(data));
  }

  completeMission(missionId, score, stars, bestTime) {
    const data = this.loadProgress();
    if (data[missionId]) {
      data[missionId].completed = true;
      if (score > data[missionId].score) {
        data[missionId].score = score;
      }
      if (stars > data[missionId].stars) {
        data[missionId].stars = stars;
      }
      if (data[missionId].bestTime === '--' || this.compareTimes(bestTime, data[missionId].bestTime)) {
        data[missionId].bestTime = bestTime;
      }

      // Unlock next mission
      const nextId = campaign[campaign.indexOf(missionId) + 1];
      if (data[nextId]) {
        data[nextId].unlocked = true;
      }

      this.saveProgressData(data);
      this.progress = data;

      // Event-based user history persistence to users.json
      try {
        ProfileInstance.recordMissionComplete(missionId, titles[missionId] || missionId, score);
      } catch (e) {}
    }
  }

  // Returns true if time1 is faster than time2 (format "MM:SS.hh")
  compareTimes(time1, time2) {
    const toMs = (t) => {
      const parts = t.split(':');
      const min = parseInt(parts[0]) || 0;
      const secParts = parts[1] ? parts[1].split('.') : [0, 0];
      const sec = parseInt(secParts[0]) || 0;
      const ms = parseInt(secParts[1]) || 0;
      return min * 60000 + sec * 1000 + ms * 10;
    };
    return toMs(time1) < toMs(time2);
  }

  getOverallPercent() {
    const data = this.loadProgress();
    let completedCount = 0;
    const total = 6;
    for (let i = 1; i <= total; i++) {
      if (data[`mission_${i}`] && data[`mission_${i}`].completed) {
        completedCount++;
      }
    }
    return Math.floor((completedCount / total) * 100);
  }
}

export const ProgressInstance = new ProgressManager();
export { ProgressManager };
