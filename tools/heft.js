// How heavy each vehicle feels. deno run -A tools/heft.js [vehicle ...]
import * as T from '../src/terrain.js'; import { Truck } from '../src/physics.js'; import { clean, derive } from '../src/build.js';
await T.generate(() => { }, 'valley'); T.indexTrees(); const at = s => { const a = T.trailAt(s); return [a.x, a.z, Math.atan2(a.tx, a.tz)]; };
const mk = (v, s) => { const t = new Truck(); t.apply(derive(clean({ veh: v }))); t.place(...at(s)); for (let i = 0; i < 180; i++) t.update(1 / 60); return t; };
const steerTo = t => { const p = t.toWorld(0, 1, 0), g = T.trailAt(T.nearestS(p[0], p[2]) + 9), dx = g.x - p[0], dz = g.z - p[2], m = t.m; return T.clamp(2 * Math.atan2(m[0] * dx + m[6] * dz, m[2] * dx + m[8] * dz), -1, 1); };
for (const v of Deno.args.length ? Deno.args : ['six', 'hauler', 'monster']) {
  let t = mk(v, 20); const rest = t.p[1]; t.p[1] += .8; let up = 0, turns = 0, last = -1, set = 0; for (let i = 0; i < 300; i++) { t.update(1 / 60); const d = t.p[1] - rest; if (i > 24) up = Math.max(up, d); if (Math.sign(t.v[1]) !== last && Math.abs(t.v[1]) > .02) { turns++; last = Math.sign(t.v[1]); } if (Math.abs(d) > .02) set = i / 60; }
  t = mk(v, 300); let thr = 0, t30 = 0, dist = 0, az = 0, pr = 0, n = 0, pv = 0; for (let f = 0; f < 900 && !t30; f++) { thr += (1 - thr) * .05 * (t.veh.lag || 1); t.input = { steer: steerTo(t), throttle: thr, brake: 0, hand: false }; t.update(1 / 60); if (t.speed > 8.33) t30 = f / 60; }
  { let b = 0, s0 = t.p.slice(); for (let f = 0; f < 600 && t.speed > .3; f++) { b += (1 - b) * .13; t.input = { steer: steerTo(t), throttle: 0, brake: b, hand: false }; t.update(1 / 60); } dist = Math.hypot(t.p[0] - s0[0], t.p[2] - s0[2]); }
  t = mk(v, 15); let air = 0; for (let f = 0; f < 60 * 16; f++) { t.input = { steer: steerTo(t), throttle: T.clamp((8 - t.speed) * .6, 0, 1), brake: 0, hand: false }; t.update(1 / 60); if (f > 180) { n++; az += ((t.v[1] - pv) * 60) ** 2; pr += t.w[0] ** 2 + t.w[2] ** 2; air += t.wheels.filter(w => !w.hit).length / t.wheels.length; } pv = t.v[1]; }
  t = mk(v, 300); for (let f = 0; f < 200; f++) { t.input = { steer: steerTo(t), throttle: T.clamp((7 - t.speed), 0, 1), brake: 0, hand: false }; t.update(1 / 60); } let ty = 0; for (let f = 0; f < 90 && !ty; f++) { t.input = { steer: 1, throttle: .3, brake: 0, hand: false }; t.update(1 / 60); if (Math.abs(t.w[1]) > .3) ty = f / 60; }
  console.log(v.padEnd(8), (t.mass / 1000).toFixed(1) + ' t | drop .8 m: rebound', (up * 100).toFixed(0), 'cm, swings', turns, ', settled', set.toFixed(2), 's | 0-30 km/h', t30.toFixed(1), 's | brakes', dist.toFixed(1), 'm | shake', Math.sqrt(az / n).toFixed(2), '| rocking', (Math.sqrt(pr / n) * 57).toFixed(1), '| wheels in air', (air / n * 100).toFixed(0) + '% | turns in after', ty.toFixed(2), 's');
}
Deno.exit();
