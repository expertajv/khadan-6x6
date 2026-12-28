// Can a simple driver get along a trail? deno run -A tools/autopilot.js map vehicle|"Preset" [startS] [seconds] [pressure] [stock 0/1] [speed] [quiet]
import * as T from '../src/terrain.js'; import { Truck } from '../src/physics.js';
import * as THREE from 'npm:three@0.170.0'; import { rockGeos, rockMatrix, logMatrix, logGeo } from '../src/shapes.js';
import { mechanics } from '../src/damage.js'; import { PRESETS, clean, derive } from '../src/build.js';
const [map = 'valley', who = 'six'] = Deno.args, [s0 = 6, secs = 60, pr = 1.2, stock = 0, speed = 4.2, quiet = 0] = Deno.args.slice(2).map(Number), box = Deno.env.get('BOX') || 'auto'; let clutchT = 0, shiftWait = 0, want = 0, stalls = 0, shifts = 0; // BOX=manual or BOX=clutch drives with the manual gearbox
await T.generate(() => {}, map); T.indexTrees(); const g = rockGeos(); T.rocks.forEach(r => T.stamp(g[r.v].attributes.position, g[r.v].index, rockMatrix(r), 1)); T.logs.forEach(l => { const G = logGeo(l); T.stamp(G.attributes.position, G.index, logMatrix(l), 2); });
const t = new Truck(); t.box = box; t.hard = !!Deno.env.get('HARD'); const a = T.trailAt(s0); t.apply(derive(clean(PRESETS[who] || { veh: who }))); t.pressure = pr; t.low = !stock; t.lock = t.lock.map((_, i) => !stock && i > 0); t.place(a.x, a.z, Math.atan2(a.tx, a.tz));
let hits = [], dents = 0, wh = 0, ev = [], stuck = 0, best = s0, wallT = performance.now(), maxImp = 0, maxRoll = 0, w = 0, winched = [], res = 'time up', f, back = 0;
for (f = 0; f < secs * 60; f++) {
  const pos = t.toWorld(0, 1, 0), s = T.nearestS(pos[0], pos[2]), tg = T.trailAt(s + 7), dx = tg.x - pos[0], dz = tg.z - pos[2], m = t.m, e = Math.atan2(m[0] * dx + m[6] * dz, m[2] * dx + m[8] * dz);
  const run = T.bio2At(pos[0], pos[2], 0) > .5 ? speed * 1.9 : speed; t.input = { steer: T.clamp(e * 2.2, -1, 1), throttle: T.clamp((run - t.speed) * .5, 0, 1), brake: t.speed > run + 1.5 ? .4 : 0, hand: false };
  if (box !== 'auto') { // change up at high revs and down when labouring; work the pedal when there is one
    shiftWait--; const foot = box === 'clutch'; if (t.stalled) { stalls++; t.clutch = 1; if (t.pedal > .7) { t.ignite(); } }
    if (!want && shiftWait < 0) { if (!t.gear) want = 1; else if (t.rpm > 3300 && t.gear < (t.low ? 6 : 5)) want = 1; else if (t.rpm < 1150 && t.gear > 1) want = -1; }
    if (foot) { t.clutch = want || t.stalled || t.speed < .5 && t.input.throttle < .1 ? 1 : 0; if (t.pedal > .02) t.input.throttle = Math.min(t.input.throttle, t.pedal > .75 ? .15 : .75); }
    if (want && (!foot || t.pedal > .7)) { if (!t.shift(want)) shifts++; want = 0; shiftWait = 45; } }
  t.update(1 / 60); for (const h of t.hits.splice(0)) { hits.push(h.v); if (!h.belly && h.wheel == null && h.v > 2.4) dents++; if (h.wheel != null) wh = Math.max(wh, h.v); const r = mechanics(t, h); if (r) ev.push(r + '@' + best); } maxImp = Math.max(maxImp, t.impact); maxRoll = Math.max(maxRoll, Math.abs(t.roll)); if (t.winch) w++;
  if (s > best + .5) { best = s; stuck = 0; } else stuck++;
  if (t.winch && s > (winched.at(-1) ?? 0) + 6) t.winch = null;
  if (!quiet && f % 300 === 0) console.log((f / 60).toFixed(0) + 's', 's=' + s, 'v=' + t.speed.toFixed(1), 'pitch', (t.pitch * 57).toFixed(0), 'roll', (t.roll * 57).toFixed(0), 'g' + t.gear, t.rpm | 0, t.wheels.map(w => (w.N / 1000).toFixed(1) + (w.hit ? '' : '*')).join(' '), 'soft', t.wheels.map(w => w.soft.toFixed(2)).join(' '), 'water', t.afloat.toFixed(2), 'ice', t.wheels.map(w => w.ice.toFixed(1)).join(' '), t.winch ? 'WINCH ' + t.winch.kind + ' pull ' + t.winch.pull.toFixed(2) + ' len ' + t.winch.len.toFixed(1) : '');
  if (!isFinite(t.p[0])) { res = 'NaN'; break; } if (stuck > 480 && !t.winch && t.roll < 1) { t.hookUp(); winched.push(best); } if (t.flood > 1) { res = 'DROWNED'; break; } if (stuck > 2700) { res = 'STUCK'; break; } if (best >= T.TRAIL_LEN - 6) { res = 'FINISHED'; break; }
}
console.log(map, who, res, 'from', s0, 'reached', best, 'of', T.TRAIL_LEN, 'in', (f / 60) | 0, 's, winch used at', winched.join() || 'none', '(' + (w / 60 | 0) + 's), impact', maxImp.toFixed(1), 'max roll', (maxRoll * 57).toFixed(0), '| dents', dents, 'hardest wheel', wh.toFixed(1), 'broke', ev.join() || 'nothing', 'engine', t.health.toFixed(2), ...(box === 'auto' ? [] : [box, 'shifts', shifts, 'stalls', stalls]), 'cpu ms', (performance.now() - wallT) | 0); Deno.exit();
