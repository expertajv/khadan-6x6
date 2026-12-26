// Full throttle from a standstill on soft ground: do the wheels turn? deno run -A tools/bog.js map s
import * as T from '../src/terrain.js'; import { Truck } from '../src/physics.js'; import { clean, derive } from '../src/build.js';
const [map, s0] = Deno.args; await T.generate(() => { }, map); T.indexTrees();
for (const v of ['six', 'wagon', 'buggy', 'hauler', 'trail', 'trophy', 'monster']) { for (const low of [false, true]) { const t = new Truck(), a = T.trailAt(+s0); t.apply(derive(clean({ veh: v }))); t.place(a.x, a.z, Math.atan2(a.tx, a.tz)); t.low = low; let ms = 0, o = [];
  for (let f = 0; f < 360; f++) { t.input = { steer: 0, throttle: Math.min(1, f / 40), brake: 0, hand: false }; t.update(1 / 60); ms = Math.max(ms, ...t.wheels.map(w => Math.abs(w.slip))); if (f % 90 === 89) o.push(t.speed.toFixed(1) + '/' + Math.max(...t.wheels.map(w => Math.abs(w.slip))).toFixed(1) + '/' + (t.rpm | 0)); } console.log(v.padEnd(8), low ? 'low ' : 'high', 'speed/slip/rpm', o.join('  ')); } }
Deno.exit();
