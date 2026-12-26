// Shared shapes for rocks and logs (used for drawing and for the physics heightfield).
import * as THREE from 'three';
import { noise, fbm, rng } from './terrain.js';
export function rockGeos(detail = 6) {
  return [0, 1, 2, 3].map(k => {
    const g0 = new THREE.IcosahedronGeometry(1, detail), p = g0.attributes.position, r = rng(900 + k * 7), planes = [];
    for (let i = 0; i < 11; i++) planes.push([new THREE.Vector3(r() * 2 - 1, (r() * 2 - 1) * .8 + .15, r() * 2 - 1).normalize(), .6 + r() * .28]);
    const v = new THREE.Vector3(), key = new Map(), idx = [], out = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize(); const id = v.toArray().map(n => Math.round(n * 1e3)).join();
      if (!key.has(id)) { let d = 1.02 + noise(v.x * 1.4 + k * 9, v.y * 1.4 + v.z * 1.9) * .22; for (const [n, o] of planes) { const c = v.dot(n); if (c > .05) d = Math.min(d, o / c + .02); } d += noise(v.x * 5 + 3, v.y * 5 + v.z * 6) * .035 + noise(v.x * 11, v.z * 11 + v.y * 9) * .014; key.set(id, out.length / 3); out.push(v.x * d, v.y * d, v.z * d); }
      idx.push(key.get(id));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}
const M = () => new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
export const rockMatrix = r => M().compose(new THREE.Vector3(r.x, r.y, r.z), Q.setFromEuler(E.set(r.rx, r.ry, 0)), new THREE.Vector3(r.sx, r.sy, r.sz));
export const logMatrix = l => M().compose(new THREE.Vector3(l.x, l.y, l.z), Q.setFromEuler(E.set(0, l.yaw, 0)), new THREE.Vector3(1, 1, 1));
export function logGeo(l) { const g = new THREE.CylinderGeometry(l.r * .9, l.r, l.len, 18, 14); g.rotateZ(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), k = 1 + noise(x * 1.3 + l.r * 90, p.getY(i) * 3) * .12; p.setXYZ(i, x, p.getY(i) * k + Math.sin(x) * .03, p.getZ(i) * k); } g.computeVertexNormals(); return g; }
