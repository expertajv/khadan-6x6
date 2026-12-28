// Mission play: goals, cargo, the stranded vehicle, beacons on the ground, and the mission board screen.
import * as THREE from 'three';
import * as T from './terrain.js';
import { patch } from './materials.js';
import { Truck, couple } from './physics.js';
import { buildTruck } from './truckmodel.js';
import { clean, derive, PRESETS } from './build.js';
import { MISSIONS, KINDS, MEDALS, MULT, plan, medalFor, rupees } from './career.js';
import { VEHICLES } from './vehicles.js';

export class Run { // one mission being played
  constructor(m, scene) {
    this.m = m; this.scene = scene; Object.assign(this, plan(m)); this.group = new THREE.Group(); scene.add(this.group); this.marks = []; this.low = 0; this.shown = 100;
    if (m.kind === 'collect') this.goals.forEach(g => g.mark = this.beacon(g.x, g.z)); else if (!this.stuck) { const p = T.trailAt(this.goals.at(-1).s); this.beacon(p.x + p.tz * 3.4, p.z - p.tx * 3.4); }
    if (this.stuck) { const b = clean({ ...m.stuck, mud: 70, decal: 'none' }); this.other = new Truck(); this.other.apply(derive(b)); this.other.towed = true; this.other.place(this.stuck.x, this.stuck.z, this.stuck.yaw + .5); this.model = buildTruck(b); for (const l of this.model.lamps) { l.target.removeFromParent(); l.removeFromParent(); } this.group.add(this.model.root); for (let i = 0; i < 40; i++) this.other.update(1 / 60); this.sync(.016); }
  }
  beacon(x, z) { // an orange survey case on a tripod with a soft column of light above it
    const g = new THREE.Group(), y = T.sample(T.P, x, z), M = (o, k) => patch(new THREE.MeshStandardMaterial(o), { key: k || 'std' }), add = (geo, mat, X, Y, Z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(X, Y, Z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; };
    const steel = M({ color: 0x8b8d8f, metalness: .8, roughness: .35 }), orange = M({ color: 0xd2541a, roughness: .5 }), dark = M({ color: 0x17181a, roughness: .6 }); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, l = new THREE.CylinderGeometry(.018, .022, 1.15, 8); add(l, steel, Math.cos(a) * .22, .52, Math.sin(a) * .22, Math.sin(a) * -.38, Math.cos(a) * .38); }
    add(new THREE.BoxGeometry(.46, .32, .3), orange, 0, 1.2, 0); add(new THREE.BoxGeometry(.48, .05, .32), dark, 0, 1.2, 0); add(new THREE.CylinderGeometry(.012, .012, .7, 6), steel, .16, 1.7, 0); const lamp = new THREE.Mesh(new THREE.SphereGeometry(.05, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.2, .8) })); lamp.position.set(.16, 2.08, 0); g.add(lamp);
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 16, 20, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h;varying float f;void main(){h=position.y/16.;vec4 p=modelViewMatrix*vec4(position,1.);f=abs((normalMatrix*normal).z);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float h;varying float f;void main(){gl_FragColor=vec4(vec3(1.,.42,.12)*clamp(f*f,0.,1.)*pow(clamp(1.-h,0.,1.),1.6)*.85,1.);}' })); ray.position.y = 1.4; g.add(ray);
    g.position.set(x, y, z); this.group.add(g); this.marks.push({ g, lamp }); return g;
  }
  sync(dt) { this.model.sync(this.other); this.model.driver.update(dt, this.other, false); this.model.lights(0, false, false); if (!this.lit) { this.lit = true; this.model.mats.amber.emissiveIntensity = 3; } this.model.mats.amber.emissiveIntensity = performance.now() % 900 < 450 ? 8 : .2; }
  goalPos(g) { return this.other ? (([x, , z]) => ({ x, z }))(this.other.toWorld(0, 1, 0)) : g.x != null ? g : T.trailAt(g.s); }
  // advance physics that belongs to the mission; returns 'done', 'failed: reason', 'goal' or nothing
  update(dt, t, S, wreck) {
    const pulse = .6 + .4 * Math.sin(performance.now() / 260); for (const k of this.marks) k.lamp.scale.setScalar(.7 + pulse * .7); const m = this.m, c = t.toWorld(0, 1.1, -.2);
    if (this.other) { t.other = this.other; couple(t, this.other); this.other.update(dt); this.other.hits.length = 0; this.sync(dt); const q = this.other.toWorld(0, 1, 0); this.left = Math.max(0, T.trailDist(q[0], q[2]) - 3.4); }
    if (m.fragile) { let loss = Math.max(0, t.impact - 1.35) * 17 * m.fragile * dt; if (t.m[4] < .35) loss += 30 * dt; else if (Math.abs(t.roll) > .55) loss += 5 * m.fragile * dt; this.cargo = Math.max(0, this.cargo - loss); if (this.cargo <= 0) return 'failed: The cargo is ruined.'; }
    if (m.kind === 'clean') { if (wreck.total > m.limit) return `failed: Over ${m.limit}% damage.`; if (S.recov) return 'failed: Recovery was not allowed.'; if (S.rep) return 'failed: Repairs were not allowed.'; }
    if (m.kind === 'collect') { let b = S.cp, d = 1e9; for (let i = S.cp; i < this.goals.length; i++) { const g = this.goals[i], e = Math.hypot(g.x - c[0], g.z - c[2]); if (e < d) { d = e; b = i; } } if (b !== S.cp && (this.low -= dt) < 0) { [this.goals[S.cp], this.goals[b]] = [this.goals[b], this.goals[S.cp]]; this.low = 1; } }
    const g = this.goals[S.cp]; if (!g) return 'done'; if (g.manual) { if (this.left <= 0) { S.cp++; return 'done'; } return; } const p = this.goalPos(g); if (Math.hypot(p.x - c[0], p.z - c[2]) < g.r) { if (g.mark) g.mark.visible = false; S.cp++; return S.cp >= this.goals.length ? 'done' : 'goal'; }
  }
  line(S) { const m = this.m; return this.stuck && S.cp === 1 ? `${this.left.toFixed(0)} m to go` : m.fragile ? `Cargo ${Math.ceil(this.cargo)}%` : `${S.cp} of ${this.goals.length} ${m.kind === 'collect' ? 'beacons' : 'points'}`; }
  end(t) { t.other = null; t.ext = []; if (t.winch?.body) t.winch = null; this.scene.remove(this.group); this.model?.dispose(); this.group.traverse(o => { if (!this.model || !this.model.root.getObjectById(o.id)) { o.geometry?.dispose(); o.material?.dispose?.(); } }); }
}
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
export function results(run, time, S, career) { // work out medal and pay, bank it, and describe it
  const m = run.m, medal = medalFor(run, time), old = career.done[m.id] || 0, r = career.finish(m, medal, m.fragile ? run.cargo : 100, S.hard);
  const rows = [['Time', clock(time)], ['Medal', MEDALS[medal]]]; if (S.recov) rows.push(['Recoveries', `${S.recov} (+${S.recov * 15} s)`]); if (S.rep) rows.push(['Repairs', `${S.rep} (+${S.rep * 30} s)`]); if (m.fragile) rows.push(['Cargo intact', Math.round(run.cargo) + '%']); if (medal < 3) rows.push(['Gold needs', clock(run.gold)]); if (S.hard) rows.push(['Hard mode', 'pay x1.5']); rows.push([r.first ? 'Paid' : 'Paid (repeat job)', rupees(r.pay)], ['Money', rupees(career.cash)]);
  return { rows, title: medal > old && old ? 'New best medal' : 'Mission complete', news: r.opened.length ? `New missions: ${r.opened.map(q => q.name).join(', ')}` : career.count === MISSIONS.length && r.first ? 'Every mission complete.' : '' };
}
export function boardHTML(career, hard) { const pay = (m, k) => career.reward(m, k, 100, hard);
  const card = m => { const open = career.open(m), d = career.done[m.id] || 0, need = m.after - career.count; return `<article class="mis${open ? '' : ' shut'}"><h3>${m.name}</h3><p class="k">${KINDS[m.kind]}${m.time === 'Night' ? ', at night' : ''}${m.lend ? `. ${VEHICLES[PRESETS[m.lend].veh || 'six'].name} lent to you` : ''}</p><p>${m.text}${m.kind === 'rescue' && open ? ' Heavy vehicles pull best.' : ''}</p><div class="mf"><span>${d ? `<b>${MEDALS[d]}</b>, again for ${rupees(pay(m, 1))}` : `${rupees(pay(m, 1))} to ${rupees(pay(m, 3))}`}</span>${open ? `<button data-go="${m.id}"${d ? '' : ' class="hot"'}>${d ? 'Play again' : 'Start'}</button>` : `<span class="need">Finish ${need} more</span>`}</div></article>`; };
  return Object.entries(T.MAPS).map(([k, v]) => `<section><h4>${v.name}${v.extreme ? ', extreme trail' : v.hard ? ', hard trail' : ''}</h4><div class="grid">${MISSIONS.filter(m => m.map === k).map(card).join('')}</div></section>`).join('');
}
