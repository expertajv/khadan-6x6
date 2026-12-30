// Controllers: reads any pad's layout, and turns shaky tilt into a steady wheel. No page or 3D code in here, so tools/pad_test.js can run it.
const clamp = (v, a, b) => Math.min(Math.max(v, a), b), ease = (dt, tau) => 1 - Math.exp(-dt / tau);

/** One Euro filter: holds still when the input only trembles, follows at once when it really moves. */
export class Steady {
  constructor(still = .6, follow = 9, calm = .5) { this.calm = calm; this.still = still; this.follow = follow; this.x = 0; this.raw = 0; this.dx = 0; }
  step(v, dt) {
    this.dx += ((v - this.raw) / dt - this.dx) * ease(dt, .13); this.raw = v;
    this.x += (v - this.x) * ease(dt, 1 / (2 * Math.PI * (this.still + this.follow * Math.max(0, Math.abs(this.dx) - this.calm))));
    if (Math.abs(v - this.x) < .0004) this.x = v;
    return this.x;
  }
}
/** Dead zone without a jump at its edge, then a gentle curve so small turns are fine ones. */
export const shape = (v, dead, pow = 1.3) => { const a = Math.abs(v); return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (.97 - dead)) ** pow; };
const pedal = (v) => clamp((v - .03) / .94, 0, 1);

const HAT = [[12], [12, 15], [15], [13, 15], [13], [13, 14], [14], [12, 14]], PS = { 1: 0, 2: 1, 0: 2 }; // PlayStation order: square, cross, circle, triangle
/** The same shape for every pad: steer, look, gas, brake, and the set of pressed buttons in the standard order. */
export function readPad(g, firefox = false) {
  const ax = (i) => g.axes[i] || 0, down = new Set(), o = { steer: ax(0), look: ax(2), gas: 0, brake: 0, down, dead: .09 };
  if (g.mapping === 'standard') { g.buttons.forEach((b, i) => { if (b.pressed) down.add(i); }); o.brake = pedal(g.buttons[6]?.value || 0); o.gas = pedal(g.buttons[7]?.value || 0); return o; }
  g.buttons.forEach((b, i) => { if (b.pressed) down.add(PS[i] ?? i); });
  // Pads the browser has no layout for, like a phone acting as one: triggers are sliders that rest at -1. Exactly 0 means nothing was sent yet.
  const [l, r] = firefox ? [4, 5] : [3, 4], live = g.axes.length > r && (ax(l) !== 0 || ax(r) !== 0); o.dead = .04;
  if (live) { o.brake = pedal((ax(l) + 1) / 2); o.gas = pedal((ax(r) + 1) / 2); } else { o.brake = +!!g.buttons[6]?.pressed; o.gas = +!!g.buttons[7]?.pressed; }
  const h = (ax(9) + 1) * 3.5, n = Math.round(h); if (!firefox && g.axes.length > 9 && n >= 0 && n < 8 && Math.abs(h - n) < .1) for (const b of HAT[n]) down.add(b);
  return o;
}
/** With several pads connected, the one that was used last. */
export class Pick {
  constructor() { this.seen = {}; this.last = -1; }
  of(list) {
    let first = null, now = null;
    for (const g of list) { if (!g || g.connected === false || g.axes.length < 2) continue; first ??= g; const k = g.axes.slice(0, 6).map(v => Math.round(v * 5)).join() + g.buttons.map(b => +b.pressed).join(''); if (this.seen[g.index] !== undefined && this.seen[g.index] !== k) this.last = g.index; this.seen[g.index] = k; if (g.index === this.last) now = g; }
    return now || first;
  }
}
/** Notices a key being tapped by a machine: phone apps imitate tilt and half-pressed pedals with quick taps. */
class Taps {
  constructor() { this.on = false; this.t = 0; this.since = 0; this.short = []; this.live = false; }
  step(on, dt) {
    this.t += dt; if (on !== this.on) { if (this.t - this.since < .1) this.short.push(this.t); this.since = this.t; this.on = on; }
    while (this.short.length && this.t - this.short[0] > .6) this.short.shift();
    this.live = this.live ? this.short.length > 0 : this.short.length > 3; return this.live;
  }
}
export class KeySteer {
  constructor() { this.a = new Taps(); this.b = new Taps(); this.at = 0; this.f = new Steady(.9, 4, .6); this.w = 0; this.v = 0; this.q = []; this.now = 0; }
  /** A key going down or up, with its exact time in ms: taps are shorter than two frames, so counting frames would drift. */
  edge(dir, down, ms) { this.q.push([ms / 1000, down ? dir : 0]); }
  move(v, d) { this.at = v ? clamp(this.at + v * d, -1, 1) : this.at - clamp(this.at, -d, d); }
  step(v, dt, ms) { // v: -1, 0, 1. The tapping aims for a wheel that turns and straightens 2.2 times a second, so follow that wheel.
    const a = this.a.step(v > 0, dt), b = this.b.step(v < 0, dt), end = ms === undefined ? this.now + dt : ms / 1000; let t = Math.max(this.now, end - .1);
    for (const [at, to] of this.q) { const u = clamp(at, t, end); this.move(this.v, 2.2 * (u - t)); t = u; this.v = to; } this.q.length = 0; this.move(this.v, 2.2 * (end - t)); this.v = v; this.now = end;
    const s = this.f.step(this.at, dt); this.w = a || b ? Math.min(1, this.w + dt * 8) : Math.max(0, this.w - dt * 5); return v + (s - v) * this.w;
  }
}
export class KeyPedal {
  constructor() { this.a = new Taps(); this.x = 0; }
  step(on, dt) { const live = this.a.step(on, dt); this.x += (+on - this.x) * ease(dt, .16); return live ? this.x : +on; }
}
