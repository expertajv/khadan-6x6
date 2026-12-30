// Truck simulation. Model space: +Z forward, +X left, +Y up, y = 0 at the ground under a parked truck.
// Each wheel has its own hub mass, spring, damper, tyre spring and spin; no physics library.
import { P, H, sample, isRock, bioAt, bio2At, clamp, lerp, ss, carve, track, treesNear, dug, N, CELL, HALF, waterLevel, flowAt, trees, rocks, MAP, cur, tide } from './terrain.js';
import { derive, DEFAULT } from './build.js';
const GEARS = [4.7, 2.85, 1.85, 1.32, 1, .76], REV = -4.3, FINAL = 3.75, LOW = 2.9;
// the manual box has no torque converter to multiply its pull, so its low gears are shorter
const MGEARS = [6.7, 3.9, 2.35, 1.5, 1, .76], MREV = -6.2;
const ANG = []; for (let a = -104; a <= 104; a += 13) ANG.push([Math.sin(a * Math.PI / 180), Math.cos(a * Math.PI / 180)]);
const WID = [-.14, 0, .14];

export class Truck {
  constructor() {
    this.R = .5; this.lift = 0; this.grip = 1;
    this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.m = new Float64Array(9);
    this.pressure = 1.8; this.low = false; this.lock = []; this.winch = null; this.wind = 0; this.center = true; this.assist = true;
    this.rpm = 750; this.gear = 1; this.shiftT = 0; this.steer = 0; this.load = 0; this.impact = 0; this.scrape = 0; this.scrapeAt = null; this.speed = 0; this.flood = 0; this.burn = 0; this.ext = []; this.towed = false; this.other = null; this.health = 1; this.boost = 0; this.btemp = 20; this.bheat = 0; this.etemp = 88; this.abs = false; this.twist = 0; this.airT = 0; this.vair = 0; this.landed = 0; this.hits = []; this.hcd = []; this.clock = 0; this.calm = .6;
    this.hold = 0; this.lk = 0; this.sway = 0; this.hsa = 0; this.hdc = false; this.hdcOn = false; // auto: seconds left in a gear chosen by hand, converter lock-up, anti-roll bar released, hill start and hill descent
    this.box = 'auto'; this.clutch = 0; this.pedal = 0; this.bite = 0; this.ct = 0; this.stalled = false; // box: auto, manual (clutch works itself) or clutch
    this.input = { throttle: 0, brake: 0, steer: 0, hand: false }; this.reverse = false;
    this.apply(derive(DEFAULT));
  }
  apply(d) { // fit a build from the garage
    const V = d.veh; if (this.veh !== V) { this.veh = V; this.wheels = []; this.lock = V.axles.map(() => false); this.winch = null; this.hits.length = 0; V.axles.forEach((z, a) => [1, -1].forEach(s => this.wheels.push({ x: s * V.track, z, a, side: s, hp: 1, rk: 1, toe: 0, camber: 0, off: false, flat: false, cd: 0, q: V.R0, dq: 0, w: 0, ang: 0, steer: 0, N: 0, dl: 0, ds: 0, hit: false, slip: 0, soft: 0, mud: 0, sand: 0, snow: 0, ice: 0, rock: false, water: 0, cx: 0, cy: 0, cz: 0, hx: 0, hy: 0, hz: 0, bottom: 0, nx: 0, ny: 1, nz: 0 }))); }
    this.mass = d.mass; const k = d.mass / V.kg; this.I = V.I.map((i, n) => i * k * (n === 1 ? 1 : 1.45)); this.com = d.com; this.R = d.R; this.lift = d.lift; this.spring = d.spring; this.damp = d.damp; this.track = d.track; this.tyre = d.tyre; this.tq = d.tq; this.brk = d.brk ?? 1; this.stq = d.stq ?? 1; this.fin = d.fin; this.voice = d.voice; this.scrapeMu = d.scrape; this.intake = this.intake0 = d.intake; this.pull = d.pull; this.rsteer = d.rsteer; this.smoke = d.smoke;
    this.sc = V.kg / this.wheels.length / 1066.7; this.hubM = V.hub ? V.hub * (d.R / V.R0) ** 2 : 230 * (d.R / .5) ** 2 * this.sc; this.bump = Math.min(V.R0 + V.up, V.arch - d.R); // sc: how this vehicle's wheel load compares with the 6x6
    for (const w of this.wheels) w.x = w.side * d.track;
    this.hull = V.hull.map(p => d.bumper !== 'steel' && p[2] > 2.6 ? [p[0], p[1] + (d.bumper === 'stub' ? .1 : 0), p[2] - (d.bumper === 'stub' ? .2 : .08)] : p); if (d.tall) for (const x of [-.8, .8]) for (const z of [-1, -V.box[2] + .2]) this.hull.push([x * V.track / .86, d.tall, z]);
  }
  rest() { return this.veh.R0 - this.lift + (this.mass / this.veh.kg - 1) * this.veh.def / this.spring; } // wheel position when parked
  rot() { const [x, y, z, w] = this.q, m = this.m; m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w); m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w); m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y); }
  place(x, z, yaw) {
    let y = -1e9; for (const w of this.wheels) { const c = Math.cos(yaw), s = Math.sin(yaw); y = Math.max(y, sample(P, x + c * w.x + s * w.z, z - s * w.x + c * w.z)); }
    this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]; this.rot(); const m = this.m, c = this.com;
    this.p = [x + m[2] * c[2], y + c[1] + this.lift + this.R - this.veh.R0 + .12, z + m[8] * c[2]]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.flood = 0; this.burn = 0; this.winch = null; this.reverse = false; this.gear = this.box === 'clutch' ? 0 : 1; this.stalled = false; this.rpm = Math.max(this.rpm, 750); this.bite = this.ct = this.shiftT = this.hold = this.lk = 0; this.airT = this.landed = this.twist = 0; this.hits.length = 0; this.calm = this.clock + .6;
    for (const w of this.wheels) { w.q = this.veh.R0 - .05 - this.lift; w.dq = w.w = w.dl = w.ds = 0; }
  }
  pose(q, steer) { // stand still on a flat floor at the origin, for the garage
    this.q = [0, 0, 0, 1]; this.rot(); this.p = [this.com[0], this.com[1] + this.R - q, this.com[2]]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.steer = steer; this.speed = 0; for (const w of this.wheels) { w.q = q; w.dq = w.w = 0; w.steer = steer * this.veh.steer[w.a]; }
  }
  toWorld(x, y, z) { const m = this.m, c = this.com; y -= c[1]; z -= c[2]; return [this.p[0] + m[0] * x + m[1] * y + m[2] * z, this.p[1] + m[3] * x + m[4] * y + m[5] * z, this.p[2] + m[6] * x + m[7] * y + m[8] * z]; }
  force(fx, fy, fz, x, y, z) { const F = this.F, T = this.T, rx = x - this.p[0], ry = y - this.p[1], rz = z - this.p[2]; F[0] += fx; F[1] += fy; F[2] += fz; T[0] += ry * fz - rz * fy; T[1] += rz * fx - rx * fz; T[2] += rx * fy - ry * fx; }
  velAt(x, y, z) { const w = this.w, v = this.v, rx = x - this.p[0], ry = y - this.p[1], rz = z - this.p[2]; return [v[0] + w[1] * rz - w[2] * ry, v[1] + w[2] * rx - w[0] * rz, v[2] + w[0] * ry - w[1] * rx]; }

  update(dt) { // one rendered frame
    const n = Math.max(1, Math.round(dt * 240)), h = dt / n; this.impact *= Math.exp(-dt * 8); this.scrape = 0; this.scrapeAt = null;
    if (cur.swell && !this.towed) tide(this.clock); for (let i = 0; i < n; i++) this.step(h);
    // ground marks: deep ruts in mud, faint tracks elsewhere
    for (const w of this.wheels) if (w.hit) {
      const slip = Math.abs(w.slip), mv = Math.min(1, Math.abs(this.speed) * .8 + slip * .6);
      const loose = Math.max(w.mud, w.sand * .75, w.snow * .8);
      if (loose > .15 && !w.rock) { carve(w.cx, w.cz, w.bottom, (.012 + .02 * Math.min(slip, 5)) * loose * (.3 + mv) * dt * 60 * .5, .35); track(w.cx, w.cz, (w.mud > .15 ? 26 : 12) * mv, 20 * mv * w.mud); }
      else if (!w.rock && mv > .05) track(w.cx, w.cz, (3 + slip * 5) * mv, 0);
    }
  }
  setBox(b) { this.box = b; this.reverse = false; this.gear = b === 'clutch' && Math.abs(this.speed) < 2 ? 0 : Math.max(1, this.gear); this.stalled = false; this.rpm = Math.max(this.rpm, 750); this.bite = this.ct = this.shiftT = this.hold = this.lk = 0; }
  // manual shift, one step up or down through R N 1 2 3 4 5 6; returns why not, or nothing when it worked
  shift(d) {
    if (this.box === 'auto') { // the driver can overrule the automatic; it keeps the gear for a while, then goes back to deciding
      const g = this.gear + d; if (this.reverse) return 'reverse'; if (g < 1 || g > 6) { this.hold = 14; return 'end'; }
      if (d < 0 && this.speed > 0 && this.speed / this.R * GEARS[g - 1] * (this.low ? LOW : 1) * FINAL * this.fin * 9.549 > 5200) return 'fast';
      this.gear = g; this.shiftT = d > 0 ? .55 : .45; this.hold = 14; return; }
    const at = this.reverse ? -1 : this.gear, to = clamp(at + d, -1, 6); if (to === at) return 'end';
    if (this.box === 'clutch' && to !== 0 && this.pedal < .6 && !this.stalled) return 'clutch';
    if (to === -1 && this.speed > 1.2 || to === 1 && this.speed < -1.2) return 'moving';
    if (to > 0 && this.speed > 0 && this.speed / this.R * MGEARS[to - 1] * (this.low ? LOW : 1) * FINAL * this.fin * 9.549 > 5500) return 'fast';
    this.reverse = to < 0; this.gear = to < 0 ? 1 : to; this.shiftT = .32;
  }
  ignite() { if (!this.stalled || this.flood > 1) return false; if (this.gear && this.pedal < .6) return 'clutch'; this.stalled = false; this.rpm = 850; return true; }
  drive(h) {
    const I = this.input, n = this.wheels.length, sc = this.sc, es = this.veh.eng, fwd = this.speed; let thr = I.throttle, brk = I.brake; const man = this.box !== 'auto', foot = this.box === 'clutch';
    if (man) { if (this.stalled) thr = 0; } else { if (!this.reverse && brk > .1 && fwd < .5 && thr < .1) this.reverse = true;
    if (this.reverse && thr > .1 && fwd > -.5) this.reverse = false;
    if (this.reverse) [thr, brk] = [brk, thr]; }
    if (this.flood > 1) thr = 0; if (this.towed) thr = brk = 0; for (const w of this.wheels) if (w.off) w.w = this.wheels[w.a * 2 + (w.side > 0 ? 1 : 0)].w;
    let avg = 0; for (const w of this.wheels) avg += w.w / n;
    const tr = (this.low ? LOW : 1) * FINAL * this.fin, ratio = man ? (this.reverse ? MREV : this.gear ? MGEARS[this.gear - 1] : 0) * tr : this.reverse ? REV * tr : GEARS[this.gear - 1] * tr, tw = Math.max(0, avg * ratio) * 9.549;
    this.shiftT -= h;
    if (man) { // the pedal: quick to press, slow to let out; without a pedal the clutch follows the engine and opens for each shift
      const c = foot ? this.clutch : 0; this.pedal = clamp(this.pedal + clamp(c - this.pedal, -1.7 * h, 9 * h), 0, 1);
      const want = !this.gear ? 0 : foot ? ss(.72, .12, this.pedal) : this.shiftT > 0 ? 0 : Math.max(ss(680, 1500, this.rpm), ss(620, 900, tw)); this.bite += clamp(want - this.bite, -14 * h, (foot ? 14 : 4.5) * h);
      if (!foot && this.shiftT > 0) thr = tw > this.rpm + 80 && tw < 5200 ? .7 : 0; } // lift for an upshift, blip for a downshift
    else if (!this.reverse && this.shiftT < 0) { const slope = this.m[5], hill = thr < .08 ? ss(.08, .2, -slope) : 0, up = 2600 + thr * 2000 + hill * 1700, dn = 1150 + thr * 1100 + hill * 800; // down a hill it holds a low gear so the engine does the braking
      if (this.hold > 0) { if (Math.abs(slope) < .12 && thr < .75 && Math.abs(fwd) > 1) this.hold -= h; if (tw > 5150 && this.gear < 6) { this.gear++; this.shiftT = .5; } else if (this.gear > 1 && (tw < 420 && thr > .3 || thr > .97 && tw < 1500)) { this.gear--; this.shiftT = .5; } }
      else if (this.rpm > up && tw > up * .82 && this.gear < 6) { this.gear++; this.shiftT = .7; } else if (tw < dn && this.gear > 1 && tw * GEARS[this.gear - 2] / GEARS[this.gear - 1] < up * .8) { this.gear--; this.shiftT = .5; } }
    const e = this.rpm / 9.549, sr = tw / Math.max(this.rpm, 300), cut = this.rpm > 5400 ? 0 : 1;
    const idle = clamp((780 - this.rpm) * .8, 0, 160), curve = this.tq * (.84 + .2 * this.boost) * (1 - .4 * ss(112, 128, this.etemp)) * (this.health < .7 ? .42 + .83 * this.health : 1) * (480 + 260 * Math.sin(clamp((this.rpm - 600) / 4600, 0, 1) * Math.PI));
    let eng = this.flood > 1 ? -60 : (thr * curve * cut + idle - (18 + this.rpm * .022) * (1 - thr * .7));
    let pump, turb;
    if (man) { // dry clutch: carries torque up to its grip, then slips; ct remembers the load so that a closed clutch does not creep
      if (this.stalled) { this.rpm = 0; eng = 0; } else if (this.flood <= 1) eng += clamp((720 - this.rpm) * 1.1, 0, 170) - (1 - thr) * ss(850, 1500, this.rpm) * this.rpm * (this.low ? .075 : .042) * this.bite;
      const cap = (this.stalled ? 300 : 1250) * this.tq * this.bite, slip = this.rpm / 9.549 - avg * ratio, g = ratio * ratio * .56 * es / (n * (20 * (this.R / .5) ** 3 * sc + .42 * es * ratio * ratio / (3 * n)));
      const c = clamp(this.ct + slip * .4 / (h * (1 / .42 + g)), -cap, cap); this.ct += (c - this.ct) * .25; if (!this.bite) this.ct = 0; pump = turb = c;
      if (foot && !this.stalled && this.rpm < 430 && this.bite > .25) { this.stalled = true; this.rpm = 0; }
    } else { if (sr < 1) { const c = .0125 * this.tq * e * e * Math.min(1, (1 - sr) * 9); pump = c; turb = c * (1 + 1.55 * (1 - sr) ** 1.7); } else { const c = -(this.low ? .0075 : .0034) * (e * e + 4000) * Math.min(1, (sr - 1) * 5); pump = c; turb = c; }
      // lock-up: above walking pace a clutch joins the converter's two halves, so nothing is lost and the engine can hold the truck back
      const on = !this.reverse && this.shiftT < 0 && tw > (this.lk > .5 ? 1000 : 1250) && sr > .8 && this.flood <= 1; this.lk += clamp((on ? 1 : 0) - this.lk, -9 * h, 1.8 * h);
      if (this.lk > .01) { eng -= (1 - thr) * ss(1000, 1900, this.rpm) * this.rpm * (this.low ? .06 : .034) * this.lk; const cap = 1150 * this.tq * this.lk, slip = e - avg * ratio, g = ratio * ratio * .56 * es / (n * (20 * (this.R / .5) ** 3 * sc + .42 * es * ratio * ratio / (3 * n))); const c = clamp(this.ct + slip * .4 / (h * (1 / .42 + g)), -cap, cap); this.ct += (c - this.ct) * .25; pump = pump * (1 - this.lk) + c; turb = turb * (1 - this.lk) + c; } else this.ct = 0; }
    if (!man && this.shiftT > .45) turb *= .4;
    this.rpm = this.stalled ? 0 : clamp(this.rpm + (eng - pump) / .42 * h * 9.549, this.flood > 1 || foot ? 0 : 500, 5700); this.load = lerp(this.load, thr, Math.min(1, h * 10));
    this.boost += (thr * clamp((this.rpm - 900) / 1700, 0, 1) - this.boost) * Math.min(1, h * (thr > this.boost ? 1.9 : 5)); this.twist += (turb * ratio / tr * es * (this.towed ? 0 : 1) - this.twist) * Math.min(1, h * 9);
    // heat: hard pulling at walking pace warms the engine, and riding the brakes down a hill cooks them
    { const sp = Math.abs(fwd), wet = this.wheels.some(w => w.water > .15) ? 1 : 0, leak = this.health < .7 ? 1 + (.7 - this.health) * 2 : 1; this.etemp += h * ((thr * clamp(this.rpm / 3200, .3, 1.3)) * 1.15 * leak * (this.hard ? 1.15 : 1) - (this.etemp - 78) * (.0165 + .0022 * sp + wet * .03)); this.btemp += h * (this.bheat / (this.mass * 1.6) - (this.btemp - 20) * (.016 + .0022 * sp + wet * .25)); }
    const T = (this.towed ? 0 : 1) * turb * ratio * (this.low ? .8 : .46 * (this.veh.haul || 1)) * es / n, wh = this.wheels, iw = 20 * (this.R / .5) ** 3 * sc, inertia = iw + .42 * es * ratio * ratio / (3 * n), bk = sc * this.R / .5;
    const fade = 1 - .4 * ss(330, 620, this.btemp); let bt = brk * 4000 * bk * this.brk * fade; this.bheat = 0; this.abs = false; if (!this.towed && thr < .04 && brk < .04 && Math.abs(fwd) < .45 && (!foot || !this.gear || this.pedal > .5)) bt = 6500 * bk;
    // hill start: hold the brakes for a moment while the engine takes up the load. Hill descent: walk down without touching a pedal
    { const dir = this.reverse ? -1 : 1, sp = fwd * dir, up = this.m[5] * dir; if (sp > .3 || thr < .04 || Math.abs(up) < .06) this.hsa = 1.6; else if (!foot && !this.towed && this.hsa > 0 && sp < -.02 && up > .06) { this.hsa -= h; bt = Math.max(bt, 9000 * bk); }
      this.hdcOn = this.hdc && !this.towed && thr < .05 && up < -.07 && sp > .3; if (this.hdcOn) bt = Math.max(bt, clamp((sp - 1.7) * .55, 0, .8) * 8200 * bk * this.brk * fade); }
    // drive torque and road torque, then brakes that can only stop a wheel
    for (const w of wh) {
      if (w.off) continue; const w0 = w.w; w.w += (T - w.Fl * this.R * w.rk) / inertia * h; let b = bt * (w.a ? .85 : 1.3);
      // anti-lock: let go of a wheel that is about to skid, but allow it to dig on loose ground
      if (this.assist && b && Math.abs(fwd) > 3 && Math.abs(w.w * this.R) < Math.abs(fwd) * (w.mud + w.sand + w.snow > .5 && !w.rock ? .35 : .72)) { b *= .3; this.abs = true; }
      b += (I.hand && w.a ? 9500 * bk : 0) + 14 * sc; this.bheat += Math.min(b, 20000 * bk) * Math.abs(w.w);
      const d = b / inertia * h; w.w = Math.abs(w.w) < d ? 0 : w.w - Math.sign(w.w) * d; w.dw = w.w - w0;
    }
    // differentials: 1 = locked solid, small = traction assist nudging wheels together
    const open = this.assist ? .05 : .002;
    for (let a = 0; a < n / 2; a++) { const l = wh[a * 2], r = wh[a * 2 + 1], k = this.lock[a] ? 1 : open, m = (l.w + r.w) / 2; l.w += (m - l.w) * k; r.w += (m - r.w) * k; }
    const k = this.center || this.low ? .6 : .03, A = this.veh.axles.map((_, a) => (wh[a * 2].w + wh[a * 2 + 1].w) / 2), m = A.reduce((p, q) => p + q) / A.length;
    for (const w of wh) w.w += (m - A[w.a]) * k;
    // a wheel sped up or stopped in the air turns the truck the other way: throttle lifts the nose, brakes drop it
    // (only in a real jump: a single wheel hanging off a rock must not tip a truck over)
    if (this.airT > .1) { let f = 0; for (const w of wh) if (!w.off) f -= iw * (w.dw || 0) / h; f = clamp(f, -2.2 * this.I[0], 2.2 * this.I[0]); this.T[0] += this.m[0] * f; this.T[1] += this.m[3] * f; this.T[2] += this.m[6] * f; }
  }
  step(h) {
    this.clock += h; const p = this.p, v = this.v, w3 = this.w, G = 9.81; this.rot(); const m = this.m; this.F = [0, -this.mass * G, 0]; this.T = [0, 0, 0];
    const ux = m[1], uy = m[4], uz = m[7], R = this.R, com = this.com, pf = clamp((2.6 - this.pressure) / 1.8, 0, 1);
    this.sway += clamp((this.low && Math.abs(this.speed) < 7 ? 1 : 0) - this.sway, -3 * h, h); // low range releases the front anti-roll bar so the axle can follow the rocks
    this.speed = v[0] * m[2] + v[1] * m[5] + v[2] * m[8]; const spd = Math.hypot(v[0], v[1], v[2]);
    const maxS = lerp(.62, .16, clamp(Math.abs(this.speed) / 22, 0, 1)), tgt = this.input.steer * maxS; { const k = h * (this.input.quick ? 1.7 : .95) * this.stq * (this.veh.rate || 1); this.steer += clamp(tgt - this.steer, -k, k); }
    const V0 = this.veh, sc = this.sc, R0 = V0.R0, ks = 64000 * sc * .165 / V0.def * this.spring, q0 = R0 - this.lift - V0.def / this.spring, qb = this.bump, mh = this.hubM, ty3 = this.tyre, ww = R / .5, kt = (150000 + 150000 * this.pressure) * sc, Nref = 10464 * sc, last = V0.axles.length - 1, n2 = this.wheels.length, rear = this.rsteer ? -.45 * (1 - ss(3, 9, Math.abs(this.speed))) : 0;
    for (const w of this.wheels) { const R = this.R * w.rk;
      const sf = w.a === last && rear ? rear : V0.steer[w.a], st = sf ? this.steer * sf * (1 + w.side * this.steer * sf * .28) + w.toe : w.toe; w.steer = st; const cs = Math.cos(st), sn = Math.sin(st);
      const lx = w.x, ly = w.q - com[1], lz = w.z - com[2];
      const hx = p[0] + m[0] * lx + m[1] * ly + m[2] * lz, hy = p[1] + m[3] * lx + m[4] * ly + m[5] * lz, hz = p[2] + m[6] * lx + m[7] * ly + m[8] * lz;
      w.hx = hx; w.hy = hy; w.hz = hz;
      const fx = m[0] * sn + m[2] * cs, fy = m[3] * sn + m[5] * cs, fz = m[6] * sn + m[8] * cs, sx = m[0] * cs - m[2] * sn, sy = m[3] * cs - m[5] * sn, sz = m[6] * cs - m[8] * sn;
      w.mud = bioAt(hx, hz, 2); w.sand = bio2At(hx, hz, 0); w.snow = bio2At(hx, hz, 1); w.ice = bio2At(hx, hz, 2); if (MAP === 'fire') { w.lava = w.ice > .62 && w.hit ? 1 : 0; w.ice = 0; if (w.lava) this.burn += h * (this.hard ? .24 : .16); } const di = clamp(Math.round((hz + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((hx + HALF) / CELL), 0, N - 1), dig = clamp(dug[di] / 430, 0, 1);
      const nl = Math.min(w.N, 23000) / 11500, deep = clamp((w.snow - .3) / .7, 0, 1), big = (.5 / this.R) ** 1.6, fresh = (1 - dig) ** 1.4;
      // how far the tyre sinks: air pressure, load, tyre size, how packed the ground already is, and on sand and snow, speed
      const soft = w.rock ? 0 : (w.mud * (.05 + .1 * nl) * (1 - .45 * pf) + (w.sand * (.018 + .06 * nl) * (1 - .62 * pf) + deep * (.05 + .13 * nl) * (1 - .4 * pf)) * (1 - .45 * ss(3, 11, spd))) * fresh * big * (this.hard ? 1.3 : 1); w.soft += (soft - w.soft) * Math.min(1, h * 12);
      let D = 0, W = 0, cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0;
      if (hy - R * 1.7 < sample(P, hx, hz) + 3) for (const [S, C] of ANG) for (const o0 of WID) { const o = o0 * ww;
        const x = hx + (fx * S - ux * C) * R + sx * o, y = hy + (fy * S - uy * C) * R + sy * o, z = hz + (fz * S - uz * C) * R + sz * o, dh = sample(P, x, z) - w.soft - y;
        if (dh <= 0) continue;
        const gx = (sample(P, x - .16, z) - sample(P, x + .16, z)) / .32, gz = (sample(P, x, z - .16) - sample(P, x, z + .16)) / .32, l = 1 / Math.sqrt(1 + gx * gx + gz * gz), d = Math.min(dh * l, .3), k = d * d + 1e-7;
        D = Math.max(D, d); W += k; cx += x * k; cy += y * k; cz += z * k;
        nx += (gx * l - (fx * S - ux * C) * .8) * k; ny += (l - (fy * S - uy * C) * .8) * k; nz += (gz * l - (fz * S - uz * C) * .8) * k;
      }
      let up = 0; w.Fl = 0; w.hit = W > 0;
      if (W > 0) {
        cx /= W; cy /= W; cz /= W; let l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l; w.cx = cx; w.cy = cy; w.cz = cz; w.nx = nx; w.ny = ny; w.nz = nz;
        w.bottom = hy - R * uy + D * .6; w.rock = isRock(cx, cz);
        const V = this.velAt(cx, cy, cz); V[0] += ux * w.dq; V[1] += uy * w.dq; V[2] += uz * w.dq;
        const vn = V[0] * nx + V[1] * ny + V[2] * nz; let Fn = clamp(kt * D * (1 - .16 * Math.tanh(vn / .3)) - 10500 * sc * vn, 0, 120000 * sc); w.N = lerp(w.N, Fn, .3);
        let tx = fx - nx * (fx * nx + fy * ny + fz * nz), ty = fy - ny * (fx * nx + fy * ny + fz * nz), tz = fz - nz * (fx * nx + fy * ny + fz * nz); l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l;
        const ax = ny * tz - nz * ty, ay = nz * tx - nx * tz, az = nx * ty - ny * tx;
        const vl = V[0] * tx + V[1] * ty + V[2] * tz, vs = V[0] * ax + V[1] * ay + V[2] * az, sl = vl - (w.off ? 0 : w.w * R); w.slip = sl; if (vn < -3 && w.cd < this.clock && this.calm < this.clock && (w.rock || ny < .8)) { w.cd = this.clock + .35; this.hits.push({ wheel: w.a * 2 + (w.side > 0 ? 0 : 1), v: -vn }); }
        const grass = Math.max(0, 1 - bioAt(cx, cz, 1) - bioAt(cx, cz, 3) - w.mud - w.sand - w.snow);
        let mu = w.rock ? (1.08 + .16 * pf) * ty3.rock : lerp(lerp(.92, .76, grass) * ty3.dirt, .33 * (1 + .85 * pf) * ty3.mud * ww, w.mud) + .05 * pf; 
        if (!w.rock) { const sd = w.sand * (1 - w.mud); mu = lerp(mu, (.58 + .16 * pf) * ty3.sand, sd); mu = lerp(mu, ((MAP === 'ice' ? .62 : .43) + .08 * pf) * ty3.snow, Math.min(1, w.snow * 1.5)); mu = lerp(mu, .13 * ty3.ice, w.ice); }
        // rubber: grip per kilo falls as load rises, and fades once the tyre is spinning or sliding
        mu *= (w.off ? .55 : w.flat ? .72 : 1) * this.grip * (this.hard ? .9 : 1) * clamp(1.1 - .1 * Fn / Nref, .78, 1.1) * (1 - .16 * ss(1.2, 6, Math.abs(sl)));
        const roll = Math.max(Math.abs(w.w * R), Math.abs(vl)) / .42, kb = 190000 * sc, cb = 2400 * sc;
        w.dl += (sl - roll * w.dl) * h; w.ds += (vs - roll * w.ds) * h;
        let Fl = -(kb * w.dl + cb * sl), Fs = -(kb * w.ds + cb * vs); const lim = mu * Fn, mag = Math.hypot(Fl, Fs);
        if (mag > lim) { const s = lim / (mag || 1); Fl *= s; Fs *= s; const L = lim / kb, b = Math.hypot(w.dl, w.ds); if (b > L) { w.dl *= L / b; w.ds *= L / b; } }
        w.Fl = Fl;
        // mud and soft ground push back as the tyre ploughs through
        const plough = Fn * ((w.flat ? .05 : 0) + .016 * ty3.roll + .012 * grass + w.mud * (.05 + 1.1 * w.soft + .3 * dig * (1 - .4 * pf)) + w.sand * (.03 + .95 * w.soft + .12 * dig) + deep * (.03 + 1. * w.soft + .12 * dig) + Math.max(0, .012 * pf * Math.abs(vl) / 8)) * Math.tanh(vl / .25);
        const Fx = nx * Fn + tx * (Fl - plough) + ax * Fs, Fy = ny * Fn + ty * (Fl - plough) + ay * Fs, Fz = nz * Fn + tz * (Fl - plough) + az * Fs; up = Fx * ux + Fy * uy + Fz * uz;
        this.force(Fx - up * ux, Fy - up * uy, Fz - up * uz, cx, cy, cz);
      } else { w.N *= .9; w.dl = w.ds = 0; w.slip = 0; w.rock = false; }
      const c0 = (w.dq > 0 ? 7700 : 18600) * sc * this.damp, kn = .45, hs = w.dq > 0 ? V0.hold || .28 : .62, dv = Math.abs(w.dq), back = .62 + .38 * Math.tanh(w.dq / .15); let Fs = ks * (w.q - q0) + Math.sign(w.dq) * c0 * (dv < kn ? dv : kn + (dv - kn) * hs); // firm at low speed, gives way on sharp hits, and holds the body down on the way back up
      if (w.q > qb && w.dq > 3 && w.cd < this.clock && this.calm < this.clock) { w.cd = this.clock + .35; this.hits.push({ wheel: w.a * 2 + (w.side > 0 ? 0 : 1), v: w.dq + .6 }); } if (w.q > qb) Fs += (w.q - qb) * 420000 * sc * back; if (w.q < q0 - .02) Fs += (w.q - q0 + .02) * 190000 * sc * (1.24 - back);
      // axle link: a solid axle shares some movement between its two wheels
      const o = this.wheels[w.a * 2 + (w.side > 0 ? 1 : 0)]; Fs += (w.q - o.q) * V0.link * sc * (w.a ? 1 : 1.6 - .95 * this.sway); Fs = clamp(Fs, -45000 * sc, 140000 * sc);
      const rk = this.twist * .5 / n2 / V0.track * w.side; w.dq += (up - Fs - rk - mh * G * uy) / mh * h; w.q += w.dq * h; if (w.q > qb + .1) { w.q = qb + .1; w.dq = Math.min(0, w.dq); } if (w.q < R0 - .38 - this.lift) { w.q = R0 - .38 - this.lift; w.dq = Math.max(0, w.dq); }
      this.force(ux * (Fs + rk), uy * (Fs + rk), uz * (Fs + rk), hx, hy, hz);
      const wl = waterLevel(hx, hz); w.water = clamp(wl - (hy - R), 0, 2 * R + .4); if (w.water > 0) { const V = this.velAt(hx, hy, hz), fl = flowAt(hx, hz); if (fl) { const k = this.hard ? 1.3 : 1; V[0] -= fl[0] * k; V[2] -= fl[1] * k; } const k = 260 * w.water * Math.sqrt(sc), q = k * (1 + Math.hypot(V[0], V[2]) * .5); this.force(-V[0] * q, w.water * 900 * ww * ww - V[1] * k, -V[2] * q, hx, hy, hz); }
    }
    // coming down after a jump: how hard, for the camera, the sound and the dust
    { let on = 0; for (const w of this.wheels) on += w.hit; if (!on) { this.airT += h; this.vair = v[1]; } else if (on > n2 / 3) { if (this.airT > .12 && this.calm < this.clock) this.landed = Math.max(this.landed, -this.vair * Math.min(1, this.airT * 3)); this.airT = 0; } }
    this.drive(h);
    for (const w of this.wheels) w.ang += w.w * h;
    // water against the body: the current shoves, and a closed body starts to float
    { const [W, L, fill] = V0.wade; this.afloat = 0; for (const e of [-.33, .33]) { const b = this.toWorld(0, R0 + .08, e * L), wl = waterLevel(b[0], b[2]), sub = clamp(wl - b[1], 0, 1.3); if (sub <= 0) continue; this.afloat = Math.max(this.afloat, sub);
        const V = this.velAt(...b), fl = flowAt(b[0], b[2]); if (fl) { const k = this.hard ? 1.3 : 1; V[0] -= fl[0] * k; V[2] -= fl[1] * k; } const vs = V[0] * m[0] + V[2] * m[6], vf = V[0] * m[2] + V[2] * m[8], a = 500 * sub, Fs = -a * L * .5 * 1.05 * vs * Math.abs(vs), Ff = -a * W * .55 * vf * Math.abs(vf);
        this.force(m[0] * Fs + m[2] * Ff, 9810 * W * L * .5 * sub * fill - V[1] * 2500 * sub * sc, m[6] * Fs + m[8] * Ff, ...b); } }
    // winch: a rope from the nose to an anchor, reeling in until it stalls
    for (const e of this.ext) this.force(...e);
    const wi = this.winch; if (wi) { const E = wi.body ? Math.max(V0.kg, 5600) : V0.kg; /* a light car pulls another through a block held by a ground anchor */ if (wi.body) { const q = wi.body.toWorld(...wi.at); wi.x = q[0]; wi.y = q[1]; wi.z = q[2]; } const a = this.toWorld(...V0.hook), dx = wi.x - a[0], dy = wi.y - a[1], dz = wi.z - a[2], D = Math.hypot(dx, dy, dz), max = this.pull * E * G, V = this.velAt(...a), Vo = wi.body ? wi.body.velAt(wi.x, wi.y, wi.z) : [0, 0, 0], rate = ((V[0] - Vo[0]) * dx + (V[1] - Vo[1]) * dy + (V[2] - Vo[2]) * dz) / D, F = clamp((D - wi.len) * 9 * E - rate * E * 1.2, 0, max); wi.pull = F / max; wi.F = [-dx / D * F, -dy / D * F, -dz / D * F]; if (D - wi.len < max / (9 * E) && !(wi.body && D < 4)) wi.len -= .75 * h; { const f_ = F * V0.kg / E; this.force(dx / D * f_, dy / D * f_, dz / D * f_, ...a); }; if (D < 2.6 && !wi.body) this.winch = null; }
    // body against ground and rocks
    const bs = clamp(V0.kg / 6400, .25, 2.2), box = V0.box;
    for (let ci = 0; ci < this.hull.length; ci++) { const c = this.hull[ci];
      const lx = c[0], ly = c[1] - com[1], lz = c[2] - com[2], x = p[0] + m[0] * lx + m[1] * ly + m[2] * lz, y = p[1] + m[3] * lx + m[4] * ly + m[5] * lz, z = p[2] + m[6] * lx + m[7] * ly + m[8] * lz, dh = sample(P, x, z) - y;
      if (dh <= 0) continue;
      const gx = (sample(P, x - .2, z) - sample(P, x + .2, z)) / .4, gz = (sample(P, x, z - .2) - sample(P, x, z + .2)) / .4, l = 1 / Math.sqrt(1 + gx * gx + gz * gz), nx = gx * l, ny = l, nz = gz * l, d = Math.min(dh * l, .22), V = this.velAt(x, y, z), vn = V[0] * nx + V[1] * ny + V[2] * nz;
      const mud = Math.max(bioAt(x, z, 2), bio2At(x, z, 1) * .9, bio2At(x, z, 0) * .7), Fn = clamp((d * lerp(330000, 110000, mud) * (.62 - .38 * Math.tanh(vn / .25)) - vn * 13000) * bs, 0, 150000 * bs), tx = V[0] - vn * nx, ty = V[1] - vn * ny, tz = V[2] - vn * nz, vt = Math.hypot(tx, ty, tz), Ff = Fn * lerp(this.scrapeMu, .22, mud) * Math.min(1, vt / .25) / (vt || 1);
      this.force(nx * Fn - tx * Ff, ny * Fn - ty * Ff, nz * Fn - tz * Ff, x, y, z);
      if (vn < -1.6 && !(this.hcd[ci] > this.clock) && this.calm < this.clock && this.hits.length < 24) { this.hcd[ci] = this.clock + .3; const k = lerp(isRock(x, z) ? 1 : .8, .45, mud); this.hits.push({ p: [c[0], c[1], c[2]], n: [m[0] * nx + m[3] * ny + m[6] * nz, m[1] * nx + m[4] * ny + m[7] * nz, m[2] * nx + m[5] * ny + m[8] * nz], v: -vn * k, rock: isRock(x, z), belly: c[1] < V0.R0 + .25 && Math.abs(c[0]) < .5 }); }
      if (vn < -.8) { this.impact = Math.max(this.impact, -vn); } if (vt > .3) { this.scrape = Math.max(this.scrape, Math.min(1, vt / 3)); this.scrapeAt = [x, y, z, isRock(x, z)]; }
    }
    // tree trunks
    for (const t of treesNear(p[0], p[2])) {
      const y = clamp(p[1], t.y, t.y + 5), k = t.x + 0, dx = k - p[0], dy = y - p[1], dz = t.z - p[2], lx = m[0] * dx + m[3] * dy + m[6] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz + com[2];
      // nearest point of the body to the trunk: the push acts there, not at the middle of a wide pillar
      const qx = clamp(lx, -box[0], box[0]), qz = clamp(lz, -box[2], box[1]), gap = Math.hypot(lx - qx, lz - qz); if (gap >= t.r || p[1] - t.y > 5 || t.y - p[1] > 2.5) continue; // not over it, and not under one that stands on a cliff above
      let ax = 0, az = 0, d; if (gap > .001) { ax = (qx - lx) / gap; az = (qz - lz) / gap; d = t.r - gap; } else { const ox = box[0] + t.r - Math.abs(lx), f = box[1] + t.r - lz, b = lz + box[2] + t.r; if (ox < f && ox < b) { ax = -Math.sign(lx); d = ox; } else if (f < b) { az = -1; d = f; } else { az = 1; d = b; } }
      const kx = p[0] + m[0] * qx + m[2] * (qz - com[2]), kz = p[2] + m[6] * qx + m[8] * (qz - com[2]);
      const nx = m[0] * ax + m[2] * az, nz = m[6] * ax + m[8] * az, V = this.velAt(kx, y, kz), vn = V[0] * nx + V[2] * nz, F = clamp(Math.min(d, .6) * 800000 * bs - vn * 32000 * bs, 0, 700000 * bs);
      this.force(nx * F - V[0] * 300 * bs, 0, nz * F - V[2] * 300 * bs, kx, p[1] - .15, kz); if (vn < -1.4 && !(t.cd > this.clock) && this.calm < this.clock) { t.cd = this.clock + .35; this.hits.push({ p: [clamp(lx, -box[0] + .1, box[0] - .1), V0.R0 + .5 * V0.wheelK, clamp(lz, -box[2] + .05, box[1] - .05)], n: [ax, 0, az], v: -vn, post: true }); } if (vn < -.6) this.impact = Math.max(this.impact, -vn); t.shake = Math.max(t.shake || 0, -vn);
    }
    const air = .9 * spd * Math.sqrt(bs) + .3 * box[0] * 3.2 * spd; this.F[0] -= v[0] * air; this.F[1] -= v[1] * air; this.F[2] -= v[2] * air;
    // world edge
    for (const a of [0, 2]) { const e = Math.abs(p[a]) - (HALF - 14); if (e > 0) this.F[a] -= Math.sign(p[a]) * e * 60000 * bs + v[a] * 4000 * bs; }
    if (this.burn > 0) { this.burn = Math.max(0, this.burn - h * .05); this.etemp = Math.max(this.etemp, 90 + this.burn * 45); if (this.burn > 1) { this.burn = 1.2; this.flood = 2; } }
    // engine drowns if the intake stays under water
    const s = this.toWorld(V0.snork[0], this.intake, V0.snork[1]); if (waterLevel(s[0], s[2]) > s[1]) this.flood += h; else if (this.flood < 1) this.flood = 0;
    // integrate
    for (let i = 0; i < 3; i++) { v[i] += this.F[i] / this.mass * h; p[i] += v[i] * h; }
    const T = this.T, I = this.I, a = [(m[0] * T[0] + m[3] * T[1] + m[6] * T[2]) / I[0], (m[1] * T[0] + m[4] * T[1] + m[7] * T[2]) / I[1], (m[2] * T[0] + m[5] * T[1] + m[8] * T[2]) / I[2]];
    let on = 0; for (const q of this.wheels) on += q.hit; const dmp = 1 - (.12 + 2.6 * on / n2) * h, yaw = (w3[0] * ux + w3[1] * uy + w3[2] * uz) * ((1 - .12 * h) - dmp); // mass resists being rocked: roll and pitch die away while the wheels are down, turning is left alone
    for (let i = 0; i < 3; i++) w3[i] = yaw * m[i * 3 + 1] + (w3[i] + (m[i * 3] * a[0] + m[i * 3 + 1] * a[1] + m[i * 3 + 2] * a[2]) * h) * dmp;
    const wm = Math.hypot(...w3); if (wm > 7) for (let i = 0; i < 3; i++) w3[i] *= 7 / wm;
    const [x, y, z, w] = this.q, hx = w3[0] * h / 2, hy = w3[1] * h / 2, hz = w3[2] * h / 2;
    let q = [x + hx * w + hy * z - hz * y, y + hy * w + hz * x - hx * z, z + hz * w + hx * y - hy * x, w - hx * x - hy * y - hz * z]; const l = Math.hypot(...q); this.q = q.map(k => k / l);
  }
  hookUp() { // choose the best tree or boulder ahead, else drive a ground anchor in
    const a = this.toWorld(...this.veh.hook), m = this.m, hl = Math.hypot(m[2], m[8]) || 1, fx = m[2] / hl, fz = m[8] / hl; let best = null, bs = -1;
    if (this.other) for (const at of [this.other.veh.hook, [0, .8, -this.other.veh.box[2]]]) { const q = this.other.toWorld(...at), dx = q[0] - a[0], dz = q[2] - a[2], d = Math.hypot(dx, dz); if (d < 34 && (dx * fx + dz * fz) / (d || 1) > .45 && d > 1 && (!best || d < best.d)) best = { x: q[0], y: q[1], z: q[2], d, kind: 'stranded wagon', body: this.other, at, len: Math.hypot(d, q[1] - a[1]) }; }
    if (best) { best.pull = 0; return this.winch = best; }
    const look = (x, y, z, kind) => { const dx = x - a[0], dz = z - a[2], d = Math.hypot(dx, dz); if (d < 6 || d > 34) return; const c = (dx * fx + dz * fz) / d, s = c - Math.abs(d - 18) * .008; if (c > .72 && s > bs) { bs = s; best = { x, y, z, kind, len: Math.hypot(d, y - a[1]) }; } };
    for (const t of trees) look(t.x, t.y + .9, t.z, 'tree'); for (const r of rocks) if (r.sy > .7) look(r.x, r.y + r.sy * .55, r.z, 'boulder');
    if (!best) { const x = clamp(a[0] + fx * 20, -HALF + 4, HALF - 4), z = clamp(a[2] + fz * 20, -HALF + 4, HALF - 4), y = sample(P, x, z) + .15; best = { x, y, z, kind: 'ground anchor', len: Math.hypot(x - a[0], y - a[1], z - a[2]) }; } best.pull = 0; return this.winch = best;
  }
  get pitch() { return Math.asin(clamp(this.m[5], -1, 1)); }
  get roll() { return Math.atan2(this.m[3], this.m[4]); }
}

// two vehicles in the same place: rope tension on the towed one, and bodies that push each other apart
export function couple(a, b) {
  a.ext = []; b.ext = []; const w = a.winch; if (w?.body === b && w.F) b.ext.push([...w.F, w.x, w.y, w.z]); if (Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) > 14) return;
  const C = t => { const r = t.veh.box[0], f = t.veh.box[1] - r, k = -t.veh.box[2] + r, n = Math.max(3, Math.ceil((f - k) / r)); return Array.from({ length: n }, (_, i) => [...t.toWorld(0, 1, k + (f - k) * i / (n - 1)), r]); }, B = C(b);
  let best = 0, hit = null; for (const p of C(a)) for (const q of B) { const dx = p[0] - q[0], dz = p[2] - q[2], d = Math.hypot(dx, dz) || .01, o = p[3] + q[3] - d; if (o > best && Math.abs(p[1] - q[1]) < 2.2) { best = o; hit = [dx / d, dz / d, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; } }
  if (hit) { const [nx, nz, x, y, z] = hit, U = a.velAt(x, y, z), W = b.velAt(x, y, z), vn = (U[0] - W[0]) * nx + (U[2] - W[2]) * nz, M = Math.min(a.mass, b.mass), F = clamp(best * M * 45 - vn * M * 7, 0, M * 60); a.ext.push([nx * F, 0, nz * F, x, y, z]); b.ext.push([-nx * F, 0, -nz * F, x, y, z]); if (vn < -.8) a.impact = Math.max(a.impact, -vn); }
}
