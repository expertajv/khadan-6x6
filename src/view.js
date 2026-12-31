// Only what the camera can see: one place that decides it, for trees, rocks, grass, buildings and mountains.
import * as THREE from 'three';
const M = new THREE.Matrix4(), F = new THREE.Frustum();
/** The camera's view and the sun's shadow area, widened a little so nothing pops in while turning between two updates. */
export class Seen {
  constructor() { this.p = new Float64Array(16); this.x = this.y = this.z = 0; this.sx = new THREE.Vector3(1, 0, 0); this.sy = new THREE.Vector3(0, 1, 0); this.t = new THREE.Vector3(); this.last = null; this.age = 0; }
  aim(cam, sun, target) {
    cam.updateMatrixWorld(); M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M);
    for (let i = 0; i < 4; i++) { const n = F.planes[i]; this.p[i * 4] = n.normal.x; this.p[i * 4 + 1] = n.normal.y; this.p[i * 4 + 2] = n.normal.z; this.p[i * 4 + 3] = n.constant; }
    this.x = cam.position.x; this.y = cam.position.y; this.z = cam.position.z; this.sx.set(sun.z, 0, -sun.x).normalize(); this.sy.crossVectors(sun, this.sx).normalize(); this.t.copy(target);
  }
  /** Has the camera moved or turned enough that the lists must be made again? */
  moved(cam, step = .8, turn = .9994) {
    const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements, l = this.last; this.age++;
    if (l && this.age < 12 && Math.hypot(e[12] - l[0], e[13] - l[1], e[14] - l[2]) < step && e[8] * l[3] + e[9] * l[4] + e[10] * l[5] > turn && e[4] * l[6] + e[5] * l[7] + e[6] * l[8] > turn && Math.abs(p[0] - l[9]) < .02 && Math.abs(p[5] - l[10]) < .02) return false;
    this.last = [e[12], e[13], e[14], e[8], e[9], e[10], e[4], e[5], e[6], p[0], p[5]]; this.age = 0; return true;
  }
  /** Is a ball at this place on screen? */
  ball(x, y, z, r) {
    const p = this.p, far = r + 1 + (Math.abs(x - this.x) + Math.abs(z - this.z)) * .07;
    for (let i = 0; i < 16; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -far) return false; return true;
  }
  /** Can a ball at this place throw a shadow into the shadow picture? */
  shade(x, y, z, r, half = 34) { const X = x - this.t.x, Y = y - this.t.y, Z = z - this.t.z, a = this.sx, b = this.sy, h = half + r + 3; return Math.abs(X * a.x + Y * a.y + Z * a.z) < h && Math.abs(X * b.x + Y * b.y + Z * b.z) < h; }
}
/** Sends only the used part of a list to the graphics card. */
export const sendPart = (attr, n) => { attr.clearUpdateRanges(); if (n) { attr.addUpdateRange(0, n * attr.itemSize); attr.needsUpdate = true; } };
/** Cuts one big shape into squares of land, so each square is skipped when it is off screen. */
export function squares(geo, size = 48) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, n = p.length / 9, cell = new Map(), of = new Array(n);
  for (let i = 0; i < n; i++) { const k = i * 9, id = Math.floor((p[k] + p[k + 3] + p[k + 6]) / 3 / size) * 4096 + Math.floor((p[k + 2] + p[k + 5] + p[k + 8]) / 3 / size); let l = cell.get(id); if (!l) cell.set(id, l = []); l.push(i); of[i] = l; }
  const out = []; for (const l of cell.values()) { const o = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k], s = a.itemSize * 3, b = new a.array.constructor(l.length * s); l.forEach((t, i) => b.set(a.array.subarray(t * s, t * s + s), i * s)); o.setAttribute(k, new THREE.BufferAttribute(b, a.itemSize, a.normalized)); } o.computeBoundingSphere(); out.push(o); }
  g.dispose(); return out;
}
/** Once the graphics card has a shape that never changes, the copy in memory is not needed. */
export const cardOnly = g => { if (!g.boundingSphere) g.computeBoundingSphere(); const free = function () { this.array = new this.array.constructor(0); }; for (const k in g.attributes) g.attributes[k].onUpload(free); g.index?.onUpload(free); return g; };
