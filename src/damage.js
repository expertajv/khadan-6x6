// Crash damage: dents that move the real mesh, cracked and shattered glass, parts that work loose and tear off, and mechanical wear.
import * as THREE from 'three';
import { P, sample, clamp, ss } from './terrain.js';
import { VEHICLES } from './vehicles.js';

export const LEVELS = ['Full', 'Looks only', 'Off'];
// where the engine bay is (+1 front, -1 rear) and where steam comes out
const BAY = { six: [1, 0, 1.52, 2.1], wagon: [1, 0, 1.52, 2.1], hauler: [1, 0, 1.75, 4.3], monster: [1, 0, 2.2, 2.2], trail: [1, 0, 1.38, 1.9], titan: [1, 0, 2.5, 3.6], trophy: [1, 0, 1.45, 2.1] };
// slot: [name, strength, how much it hangs before falling]
const PARTS = { front: ['Front bumper', 1.15], skirt: ['Side armour', 2.2], station: ['Roof hatch', 1.6], spots: ['Spotlights', .35], flaps: ['Mud flaps', .4], bumper: ['Front bumper', 1.5], hood: ['Bonnet', 1.25], mirL: ['Left mirror', .22], mirR: ['Right mirror', .22], snorkel: ['Snorkel', .6], roof: ['Roof rack', .9], stepL: ['Left side step', .55], stepR: ['Right side step', .55], flareL: ['Left wheel arches', .7], flareR: ['Right wheel arches', .7], exhaust: ['Exhaust', .8], flag: ['Flag', .35], gate: ['Tailgate', 1.1], skin: ['Body panels', 1.1], cargo: ['Rear wing', .8] };

// ---------- mechanical side (no graphics, so the test driver can use it too) ----------
export function mechanics(t, h) {
  if (h.wheel != null) { const w = t.wheels[h.wheel]; if (w.off) return null; const lim = 5.4; if (h.v < lim) return null; const was = w.hp; w.hp -= Math.min(.6, (h.v - lim) * .13); if (w.hp <= 0 && t.wheels.filter(q => q.off).length < 2) { w.off = true; w.rk = .46; return 'off'; } if (w.hp < .3) { w.hp = Math.max(.01, w.hp); if (!w.flat) { w.flat = true; w.rk = .9; return 'flat'; } } if (w.hp < .7 && was >= .7) { w.toe = (Math.random() < .5 ? -1 : 1) * .045; w.camber = -w.side * .09; return 'bent'; } return null; }
  const e = h.v - 3.6; if (e <= 0 || h.belly) return null; const bay = BAY[t.veh.key][0], L = bay > 0 ? t.veh.box[1] : t.veh.box[2], deep = h.p[2] * bay > L - 1.3; if (!deep) return null;
  const was = t.health; t.health = Math.max(.12, t.health - Math.min(.4, e * .07)); return was >= .7 && t.health < .7 ? 'leak' : was >= .35 && t.health < .35 ? 'engine' : null;
}
export function mend(t) { t.health = 1; t.hits.length = 0; if (t.intake0) t.intake = t.intake0; for (const w of t.wheels) { w.hp = 1; w.rk = 1; w.toe = w.camber = 0; w.off = w.flat = false; } }

// ---------- dents ----------
const o0 = [0, 0, 0], o1 = [0, 0, 0], o2 = [0, 0, 0];
function field(x, y, z, h, o) { // how far a point of the body moves for this hit
  const dx = x - h.x, dy = (y - h.y) * h.sy, dz = z - h.z, q = (dx * dx + dy * dy + dz * dz) / (h.r * h.r); if (q >= 1) { o[0] = x; o[1] = y; o[2] = z; return 0; }
  let w = (1 - q) * (1 - q); const g = h.safe, a = x - g[0], b = y - g[1], c = z - g[2]; w *= ss(.32, .75, Math.sqrt(a * a + b * b + c * c)); // keep the driver's space clear
  const s = h.seed, k = h.D * w * (1 + .45 * Math.sin(x * 9 + s) * Math.sin(y * 11 + 1.3) * Math.sin(z * 8 + s * 2) + .14 * Math.sin(x * 16 + 2) * Math.sin(y * 17 + s) * Math.sin(z * 15)), u = h.D * w * .13;
  o[0] = x + h.d[0] * k + Math.sin(y * 13 + s) * Math.sin(z * 11) * u; o[1] = y + h.d[1] * k + Math.sin(z * 13 + s) * Math.sin(x * 12 + 1) * u; o[2] = z + h.d[2] * k + Math.sin(x * 14 + s) * Math.sin(y * 12) * u; return w;
}
// panels are drawn with a light mesh until they are hit, then with one that has enough points to bend
const bendy = m => { const U = m.userData; if (U.fine && m.geometry !== U.fine) { U.plain = m.geometry; m.geometry = U.fine; } return m.geometry; };
function dent(mesh, h) {
  const g = mesh.geometry, U = mesh.userData, pos = g.attributes.position, nor = g.attributes.normal; if (!pos || !nor) return; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, r = h.r + .35;
  if (h.x < b.min.x - r || h.x > b.max.x + r || h.z < b.min.z - r || h.z > b.max.z + r || h.y < b.min.y - r / h.sy || h.y > b.max.y + r / h.sy) return;
  if (mesh.userData.fine && mesh.geometry !== mesh.userData.fine) { const a = pos.array; let near = false; for (let i = 0; i < a.length && !near; i += 9) { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let j = 0; j < 9; j++) { const k = j % 3, v = a[i + j]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } near = h.x > lo[0] - h.r && h.x < hi[0] + h.r && h.z > lo[2] - h.r && h.z < hi[2] + h.r && h.y > lo[1] - h.r / h.sy && h.y < hi[1] + h.r / h.sy; } if (!near) return; bendy(mesh); return dent(mesh, h); }
  const p = pos.array, n = nor.array; let any = false, D = g.attributes.dmg?.array;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2]; if (Math.abs(x - h.x) > h.r || Math.abs(z - h.z) > h.r) continue; const w = field(x, y, z, h, o0); if (w <= 0) continue;
    if (!any) { any = true; if (!U.p0) { U.p0 = p.slice(); U.n0 = n.slice(); } if (!D) { D = new Float32Array(p.length / 3); g.setAttribute('dmg', new THREE.BufferAttribute(D, 1)); } }
    const nx = n[i], ny = n[i + 1], nz = n[i + 2], e = .015; let ax = Math.abs(ny) > .8 ? 1 : 0, ay = ax ? 0 : 1; // t1 x t2 = n
    let tx = ay * nz, ty = -ax * nz, tz = ax * ny - ay * nx, l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    field(x + tx * e, y + ty * e, z + tz * e, h, o1); field(x + bx * e, y + by * e, z + bz * e, h, o2);
    const ux = o1[0] - o0[0], uy = o1[1] - o0[1], uz = o1[2] - o0[2], vx = o2[0] - o0[0], vy = o2[1] - o0[1], vz = o2[2] - o0[2]; let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx; l = Math.hypot(mx, my, mz); if (l > 1e-9) { n[i] = mx / l; n[i + 1] = my / l; n[i + 2] = mz / l; }
    const q = U.p0, room = clamp(1.25 - Math.hypot(x - q[i], y - q[i + 1], z - q[i + 2]) / .36, 0, 1); // metal can only fold so far
    p[i] = x + (o0[0] - x) * room; p[i + 1] = y + (o0[1] - y) * room; p[i + 2] = z + (o0[2] - z) * room; D[i / 3] = Math.min(1, D[i / 3] + w * h.mark);
  }
  if (any) { pos.needsUpdate = nor.needsUpdate = true; g.attributes.dmg.needsUpdate = true; }
}
const heal = m => { const U = m.userData, g = m.geometry; if (U.p0) { g.attributes.position.array.set(U.p0); g.attributes.normal.array.set(U.n0); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; U.p0 = U.n0 = null; } for (const k of ['dmg', 'crk']) if (g.attributes[k]) { g.attributes[k].array.fill(0); g.attributes[k].needsUpdate = true; } if (U.plain) { m.geometry = U.plain; U.plain = null; } if (U.panes) for (const q of U.panes) q.hurt = 0, q.gone = false; };

// ---------- loose pieces on the ground ----------
class Debris {
  constructor(scene) { this.scene = scene; this.list = []; }
  add(meshes, body, box, v, w) { // meshes keep their model-space geometry; the holder sits at the middle of the part
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).multiplyScalar(.5), g = new THREE.Group(), pts = []; for (const m of meshes) { m.position.copy(c).multiplyScalar(-1); g.add(m); }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3(x * s.x, y * s.y, z * s.z)); g.position.copy(c).applyQuaternion(body.quaternion).add(body.position); g.quaternion.copy(body.quaternion); this.scene.add(g);
    return this.push(g, pts, s, v, w);
  }
  push(g, pts, s, v, w) { const o = { g, pts, k2: Math.max(.02, (s.x * s.x + s.y * s.y + s.z * s.z) / 3), v: new THREE.Vector3(...v), w: new THREE.Vector3(...w), t: 0, rest: 0 }; this.list.push(o); if (this.list.length > 16) this.scene.remove(this.list.shift().g); return o; }
  clear() { for (const o of this.list) this.scene.remove(o.g); this.list.length = 0; }
  update(dt, knock) {
    const r = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), c = new THREE.Vector3(), j = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const o of this.list) { if (o.rest > .7) continue; o.t += dt; const S = 4, h = dt / S; let hit = 0;
      for (let k = 0; k < S; k++) { o.v.y -= 9.81 * h; let deep = 0;
        for (const p of o.pts) { r.copy(p).applyQuaternion(o.g.quaternion); const x = o.g.position.x + r.x, y = o.g.position.y + r.y, z = o.g.position.z + r.z, d = sample(P, x, z) - y; if (d <= 0) continue; deep = Math.max(deep, d);
          n.set(sample(P, x - .15, z) - sample(P, x + .15, z), .3, sample(P, x, z - .15) - sample(P, x, z + .15)).normalize(); u.crossVectors(o.w, r).add(o.v); const vn = u.dot(n); if (vn >= 0) continue; if (vn < -1.5) hit = Math.max(hit, -vn);
          c.crossVectors(r, n); const jn = -(1 + (vn < -1 ? .28 : 0)) * vn / (1 + c.lengthSq() / o.k2) * .5; u.addScaledVector(n, -vn); const vt = u.length(); j.copy(n).multiplyScalar(jn); if (vt > 1e-4) j.addScaledVector(u, -Math.min(.55 * jn, vt * .25) / vt);
          o.v.add(j); o.w.addScaledVector(c.crossVectors(r, j), 1 / o.k2); }
        if (deep > .01) o.g.position.y += (deep - .01) * .3; o.w.multiplyScalar(1 - .6 * h); if (o.w.length() > 22) o.w.setLength(22); o.g.position.addScaledVector(o.v, h); const a = o.w.length(); if (a > 1e-5) o.g.quaternion.premultiply(q.setFromAxisAngle(u.copy(o.w).divideScalar(a), a * h)).normalize(); }
      if (hit > 1.5 && o.t > .1) knock(hit); if (o.v.length() < .22 && o.w.length() < .5 || o.t > 25) o.rest += dt; else o.rest = 0; }
  }
}

export class Damage {
  constructor(scene, fx, sound, say) { this.debris = new Debris(scene); this.fx = fx; this.sound = sound; this.say = say; this.level = 'Full'; this.total = 0; this.zone = [0, 0, 0]; this.parts = {}; this.jolt = 0; this.queue = []; this.scr = 0; this.lampOK = [true, true]; }
  bind(model, truck) { this.repair(); this.model = model; this.truck = truck; this.repair(); }
  // everything back to factory condition
  repair() { this.debris.clear(); this.total = 0; this.zone = [0, 0, 0]; this.parts = {}; this.queue.length = 0; this.lampOK = [true, true]; if (!this.model) return; for (const m of this.meshes(true)) heal(m); for (const k in this.model.slots) { const g = this.model.slots[k]; g.visible = true; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); } this.model.lampOK = this.lampOK; this.model.lost = {}; mend(this.truck); }
  *meshes(all) { for (const m of this.model.shell) yield m; for (const k in this.model.slots) if (all || this.model.slots[k].visible) for (const m of this.model.slots[k].children) if (m.geometry) yield m; }
  world(x, y, z) { return this.truck.toWorld(x, y, z); }
  hit(h) {
    const t = this.truck, V = t.veh, full = this.level === 'Full'; if (t.hard) h.v *= 1.25;
    if (h.wheel != null) { const r = full && mechanics(t, h), w = t.wheels[h.wheel]; if (!r) return; this.jolt = 1; if (r === 'off') this.dropWheel(h.wheel, h.v); else if (r === 'flat') { this.say('Tyre burst'); this.sound.pop?.(); for (let i = 0; i < 14; i++) this.fx.emit(w.hx, w.hy - .2, w.hz, (Math.random() - .5) * 5, Math.random() * 3, (Math.random() - .5) * 5, .03 + Math.random() * .05, 0, 1.6, .03, .03, .03, 1, 9.8, .3); } else this.say('Wheel bent. The steering will pull'); this.total = Math.min(100, this.total + (r === 'bent' ? 4 : 9)); return; }
    const e = h.v - 2.4; if (e <= 0) return; const p = h.p, n = h.n, big = Math.min(1, e / 6), soft = h.belly ? .3 : 1;
    const L = Math.hypot(...n) || 1, H = { x: p[0], y: p[1], z: p[2], d: n.map(q => q / L), r: (h.post ? .55 : .42) + .42 * big, sy: h.post ? .42 : 1, D: Math.min(h.post ? .4 : .33, .035 + e * .055) * soft, mark: Math.min(.72, .2 + e * .09) * soft, seed: Math.random() * 9, safe: [-.42 + V.cab[0], 1.5 + V.cab[1], .6 + V.cab[2]] };
    if (!h.belly) for (const m of this.meshes()) dent(m, H); this.jolt = Math.max(this.jolt, big + .3); this.sound.crash?.(h.v); const add = e * 1.5 * soft; this.total = Math.min(100, this.total + add); const zi = p[2] > V.box[1] * .35 ? 0 : p[2] < -V.box[2] * .4 ? 2 : 1; this.zone[zi] = Math.min(1, this.zone[zi] + e * .09 * soft);
    // chips of paint, sparks from rock
    const c = this.world(...p), R = () => Math.random() - .5, col = this.model.mats.paint.color; for (let i = 0; i < 6 + big * 22; i++) this.fx.emit(c[0] + R() * .3, c[1] + R() * .3, c[2] + R() * .3, R() * 5 + t.v[0] * .4, 1 + Math.random() * 3, R() * 5 + t.v[2] * .4, .014 + Math.random() * .03, 0, 1.4, ...(i % 3 ? [col.r * .8, col.g * .8, col.b * .8] : [.07, .07, .075]), 1, 9.8, .2); if (h.rock) for (let i = 0; i < 5 + big * 16; i++) this.fx.emit(...c, R() * 7, Math.random() * 4, R() * 7, .014, 0, .35 + Math.random() * .3, 7, 3, .7, 1, 9.8, .2);
    for (let i = 0; i < 2 + big * 5; i++) this.fx.emit(c[0] + R() * .4, c[1], c[2] + R() * .4, R() * 1.6, .5 + Math.random(), R() * 1.6, .3 + Math.random() * .3, 1.1, 1.1, .3, .26, .22, .2, 0, 1.4);
    if (h.belly) return; this.glass(H, e); this.lamps(H, e); this.tear(H, e, h.v);
    if (full) { const r = mechanics(t, h); if (r === 'leak') this.say('Radiator leaking. The engine is losing power'); if (r === 'engine') this.say('Engine badly damaged. Press H to repair'); }
  }
  glass(H, e) {
    for (const m of this.meshes()) { const P = m.userData.panes; if (!P || m.material === this.model.mats.lens) continue; for (const q of P) { if (q.gone) continue; const d = q.box.distanceToPoint(new THREE.Vector3(H.x, H.y, H.z)); let a = clamp(1 - (d - .1) / (H.r + .15), 0, 1) * e * .3; if (e > 3.2 && d < 2.4) a = Math.max(a, (e - 3.2) * .09); if (a < .04) continue; const first = !q.hurt, g = bendy(m); q.hurt += a;
        if (q.hurt >= 1) { this.shatter(m, q); continue; } if (!g.attributes.crk) g.setAttribute('crk', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4)); const A = g.attributes.crk, c = q.c0 ||= new THREE.Vector3(); if (first) { q.box.clampPoint(c.set(H.x, H.y, H.z), c); c.lerp(q.box.getCenter(new THREE.Vector3()), .25 + Math.random() * .3); this.sound.glass?.(.3); } for (let i = q.start; i < q.start + q.count; i++) A.setXYZW(i, c.x, c.y, c.z, q.hurt); A.needsUpdate = true; } }
  }
  shatter(m, q, quiet) {
    const g = bendy(m), p = g.attributes.position, U = m.userData, a = new THREE.Vector3(), t = this.truck; if (!U.p0) { U.p0 = p.array.slice(); U.n0 = g.attributes.normal.array.slice(); } q.gone = true;
    if (!quiet) { for (let i = 0; i < 46; i++) { const k = q.start + Math.floor(Math.random() * q.count); a.fromBufferAttribute(p, k).lerp(q.box.getCenter(new THREE.Vector3()), Math.random() * .8); const w = this.world(a.x, a.y, a.z); this.fx.emit(...w, t.v[0] * .7 + (Math.random() - .5) * 2.6, t.v[1] + Math.random() * 1.6, t.v[2] * .7 + (Math.random() - .5) * 2.6, .012 + Math.random() * .03, 0, 1.8, .75, .95, .95, .85, 9.8, .2); } this.sound.glass?.(1); }
    for (let i = q.start; i < q.start + q.count; i++) p.setXYZ(i, q.c.x, q.c.y, q.c.z); p.needsUpdate = true;
  }
  lamps(H, e) { const l = this.truck.veh.lamp; [1, -1].forEach((s, i) => { if (!this.lampOK[i] || e * clamp(1.35 - Math.hypot(H.x - s * l[0], (H.y - l[1]) * H.sy, H.z - l[2]) / .75, 0, 1) < .7) return; this.lampOK[i] = false; const c = new THREE.Vector3(s * l[0], l[1], l[2]);
      for (const m of this.meshes()) { if (m.material === this.model.mats.head) this.dark(m, c, .4); if (m.material === this.model.mats.lens) for (const q of m.userData.panes) if (!q.gone && q.c.distanceTo(c) < .5) this.shatter(m, q, false); } this.say('Headlight smashed'); }); }
  dark(m, c, r) { const g = m.geometry, p = g.attributes.position; if (!g.attributes.dmg) g.setAttribute('dmg', new THREE.BufferAttribute(new Float32Array(p.count), 1)); const D = g.attributes.dmg; for (let i = 0; i < p.count; i++) if (!c || Math.hypot(p.getX(i) - c.x, p.getY(i) - c.y, p.getZ(i) - c.z) < r) D.setX(i, 1); D.needsUpdate = true; }
  box(k) { const b = new THREE.Box3(); for (const m of this.model.slots[k].children) if (m.geometry) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); } return b; }
  tear(H, e, v) {
    const S = this.model.slots, at = new THREE.Vector3(H.x, H.y, H.z); for (const k in S) { const def = PARTS[k]; if (!def || !S[k].visible || !S[k].children.length || k === 'cargo' && !this.model.wing) continue; const q = this.parts[k] ||= { hp: def[1], box: this.box(k), a: 0, va: 0 }; const d = q.box.distanceToPoint(at); if (d > H.r * .8) continue;
      q.hp -= e * .16 * (1 - d / (H.r * .8)); if (q.hp <= 0) this.drop(k, v); else if (!q.loose && q.hp < def[1] * .5) { q.loose = true; q.side = H.x >= 0 ? 1 : -1; this.sound.clang?.(.5); if (k === 'hood') this.say('Bonnet latch broken'); if (k === 'gate') this.say('Tailgate broken open'); } }
  }
  drop(k, v = 3) {
    const t = this.truck, g = this.model.slots[k], name = this.model.partName?.[k] || PARTS[k][0]; if (!g.visible) return; const box = this.box(k); g.updateMatrixWorld(true); g.visible = false; this.model.lost[k] = true;
    const ms = g.children.filter(m => m.geometry).map(m => { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = m.castShadow; c.receiveShadow = true; c.renderOrder = m.renderOrder; if ([this.model.mats.bar, this.model.mats.head].includes(m.material)) this.dark(m); return c; });
    const c = box.getCenter(new THREE.Vector3()), V = t.velAt(...this.world(c.x, c.y, c.z)), m = t.m, out = Math.sign(c.x) * (Math.abs(c.x) > .3 ? 1.6 : 0), fw = c.z > 1.5 ? .8 : c.z < -1.5 ? -1.2 : 0, R = () => (Math.random() - .5);
    this.debris.add(ms, this.model.body, box, [V[0] * .75 + m[0] * out + m[2] * fw, V[1] * .5 + 1.2 + v * .12, V[2] * .75 + m[6] * out + m[8] * fw], [R() * 5, R() * 4, R() * 5]); this.sound.clang?.(1); this.say(name + ' torn off'); if (k === 'snorkel' && this.level === 'Full') t.intake = t.veh.intake[0]; this.total = Math.min(100, this.total + 5);
  }
  dropWheel(i, v) {
    const t = this.truck, w = t.wheels[i], R = t.R, g = new THREE.Group(), K = t.veh.wheelK; for (const m of this.model.wheels()) { const c = new THREE.InstancedMesh(m.geometry, m.material, 1); c.setMatrixAt(0, new THREE.Matrix4()); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; g.add(c); } g.scale.setScalar(K);
    const pts = []; for (const x of [-.15, .15]) for (let a = 0; a < 12; a++) pts.push(new THREE.Vector3(x * K, Math.cos(a / 6 * Math.PI) * R, Math.sin(a / 6 * Math.PI) * R)); g.position.set(w.hx, w.hy, w.hz); g.quaternion.copy(this.model.body.quaternion); this.debris.scene.add(g); const m = t.m, s = w.side, wx = clamp(t.speed / R, -14, 14);
    this.debris.push(g, pts, new THREE.Vector3(R, R, R), [t.v[0] + m[0] * s * 1.6, t.v[1] + 1.5, t.v[2] + m[6] * s * 1.6], [m[0] * wx, m[3] * wx, m[6] * wx]); this.sound.clang?.(1); this.sound.crash?.(v + 2); this.say('Wheel torn off. Press H to repair');
  }
  update(dt, play) {
    const t = this.truck, Q = t.hits; if (this.level === 'Off' || !play) Q.length = 0; if (Q.length) { Q.sort((a, b) => b.v - a.v); for (const h of Q.splice(0, 3)) this.hit(h); Q.length = 0; } // the hardest few per frame
    this.debris.update(dt, v => this.sound.clang?.(Math.min(.5, v * .07))); this.jolt *= Math.exp(-dt * 6);
    // scraping along rock wears the paint
    this.scr -= dt; const s = t.scrapeAt; if (play && this.level !== 'Off' && s?.[3] && t.scrape > .5 && this.scr < 0) { this.scr = .22; const m = t.m, d = [s[0] - t.p[0], s[1] - t.p[1], s[2] - t.p[2]], p = [m[0] * d[0] + m[3] * d[1] + m[6] * d[2], m[1] * d[0] + m[4] * d[1] + m[7] * d[2] + t.com[1], m[2] * d[0] + m[5] * d[1] + m[8] * d[2] + t.com[2]]; if (p[1] > .7) for (const M of this.meshes()) if (M.material === this.model.mats.paint) dent(M, { x: p[0], y: p[1], z: p[2], d: [-Math.sign(p[0]), 0, 0], r: .34, sy: 1.6, D: .004, mark: .22, seed: 1, safe: [0, -9, 0] }); }
    // loose parts hang and flap
    for (const k in this.parts) { const q = this.parts[k], g = this.model.slots[k]; if (!q.loose || !g?.visible) continue; const ky = Math.min(2, Math.abs(t.speed) / 6), b = q.box; let ax = 'z', tgt, px, py, pz;
      if (k === 'hood') { ax = 'x'; [px, py, pz] = [0, 1.46, 1.24]; tgt = -(.07 + .16 * ky); } else if (k === 'gate') { ax = 'x'; [px, py, pz] = [0, b.min.y, b.max.z]; tgt = -1.35; } else { px = (b.min.x + b.max.x) / 2 - q.side * (b.max.x - b.min.x) * .45; py = b.max.y; pz = (b.min.z + b.max.z) / 2; tgt = -q.side * (b.max.x - b.min.x > .8 ? .1 : .3); }
      q.va += ((tgt - q.a) * 90 - q.va * 7 + (Math.random() - .5) * (2 + Math.abs(t.w[0]) * 60 + t.impact * 25) * ky * 2) * dt; q.a += q.va * dt; if (k === 'hood') q.a = clamp(q.a, -1.1, 0); if (k === 'gate') q.a = clamp(q.a, -1.5, 0); q.hp -= dt * (t.impact > 1.2 ? .25 : 0); if (q.hp <= 0) { this.drop(k); continue; }
      g.rotation.set(0, 0, 0); g.rotation[ax] = q.a; const v = new THREE.Vector3(px, py, pz); g.position.copy(v).sub(v.clone().applyEuler(g.rotation)); }
    // steam, smoke, then fire
    const H = t.health; if (H < .7 && this.level === 'Full') { const b = BAY[t.veh.key], R = Math.random, c = this.world(b[1] + (R() - .5) * .7, b[2], b[3] + (R() - .5) * .5), bad = H < .35; if (R() < dt * (bad ? 26 : 14)) this.fx.emit(...c, t.v[0] * .6 + (R() - .5) * .5, 1.3 + R(), t.v[2] * .6 + (R() - .5) * .5, .32 + R() * .2, 1.1, 1.7, ...(bad ? [.05, .05, .055] : [.75, .78, .8]), bad ? .42 : .22, 0, .9); if (H < .2 && R() < dt * 40) this.fx.emit(...c, t.v[0] * .8 + (R() - .5) * .4, 1.4 + R(), t.v[2] * .8 + (R() - .5) * .4, .31 + R() * .12, -.25, .38, 9, 3, .5, .55, 0, 1); }
  }
}
