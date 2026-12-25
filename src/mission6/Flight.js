export const sites = [
  { name: 'Borealis Plain', start: 37, pad: 59, width: 32, drift: 0, fuel: 100 },
  { name: 'Peary Ridge', start: 76, pad: 28, width: 24, drift: -3, fuel: 85 },
  { name: 'Prokofiev Rim', start: 18, pad: 79, width: 18, drift: 5, fuel: 72 }
];

export function launch(site) {
  return { site, x: site.start, altitude: 80, vx: site.drift, vy: 2, fuel: site.fuel, time: 0 };
}

// Distances in metres, positive vertical speed points down.
export function step(f, dt, steer, burn) {
  if (f.result) return;
  f.time += dt;
  f.burning = f.fuel > 0 && burn;
  f.steer = f.fuel > 0 ? steer : 0;
  f.fuel = Math.max(0, f.fuel - dt * (Number(f.burning) * 10 + Math.abs(f.steer) * 2));
  f.vx += f.steer * 9 * dt;
  f.vy += (3.7 - (f.burning ? 11 : 0)) * dt;
  f.x += f.vx * dt;
  f.altitude -= f.vy * dt;
  if (f.x < 0 || f.x > 100 || f.altitude > 110) f.result = 'Outside flight zone';
  else if (f.altitude <= 0) {
    f.altitude = 0;
    if (Math.abs(f.x - f.site.pad) + 3 > f.site.width / 2) f.result = 'Missed the pad';
    else if (Math.abs(f.vx) > 3) f.result = 'Too much sideways drift';
    else if (f.vy > 5) f.result = 'Hard landing';
    else {
      f.result = 'Touchdown';
      f.points = 1000 + Math.round(f.fuel * 10);
    }
  }
}
