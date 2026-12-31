// Terrain data: one 2048x2048 heightfield (0.3 m cells) that is both drawn and driven on.
// H = ground as drawn, P = ground plus rocks and logs (what the tyres feel).
import { wild } from './lands.js';
export const N = 2048, CELL = 0.3, HALF = N * CELL / 2, B = 1024;
export let WATER = 1.75, MAP = '', cur = null; // water level and definition of the loaded map

// ---------- noise ----------
const perm = new Uint8Array(512);
{ let s = 1337; const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const GX = new Float32Array(256), GY = new Float32Array(256);
for (let i = 0; i < 256; i++) { const a = i / 256 * Math.PI * 2; GX[i] = Math.cos(a) * 1.5; GY[i] = Math.sin(a) * 1.5; }
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = perm[perm[X] + Y], b = perm[perm[X + 1] + Y], c = perm[perm[X] + Y + 1], d = perm[perm[X + 1] + Y + 1];
  const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
  const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  const p = n0 + (n1 - n0) * u, q = n2 + (n3 - n2) * u;
  return p + (q - p) * v;
}
export function fbm(x, y, o) { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += noise(x, y) * a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; a *= .5; } return s; }
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- zones ----------
const mudZone = (x, z) => 1 - ss(.55, 1.12, Math.hypot((x - 5) / 98, (z - 45) / 74) + noise(x / 30, z / 30) * .12);
const canyonZone = (x, z) => ss(72, 112, x + noise(z / 25, 3) * 10) * (1 - ss(20, 72, z + noise(x / 25, 8) * 10));
const forestZone = (x, z) => 1 - ss(-95, -30, x + noise(z / 40, 1) * 25);
function rolling(x, z) {
  let h = 13 + fbm(x / 150, z / 150, 4) * 17 + fbm(x / 38 + 9, z / 38, 3) * 3.4;
  const q = ((x - 150) ** 2 + (z - 185) ** 2) / (2 * 72 * 72);
  h += Math.exp(-q) * 40;
  const m = mudZone(x, z);
  if (m > 0) h = lerp(h, 2.25 + noise(x / 20, z / 20) * 1.15 + noise(x / 6.5, z / 6.5) * .3, m);
  return h;
}
function valleyHeight(x, z) {
  let h = rolling(x, z);
  const c = canyonZone(x, z);
  if (c > 0) h = lerp(h, 30 + fbm(x / 60, z / 60, 3) * 9, c);
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > 225) h += ss(225, 310, e) * 30 * (.75 + noise(x / 60, z / 60) * .6);
  return h;
}

// ---------- trail ----------
const CTRL = [[-225, -212], [-198, -178], [-150, -160], [-140, -118], [-188, -88], [-196, -42], [-140, -22], [-128, 22], [-168, 60], [-150, 104], [-100, 100],
  [-62, 62], [-30, 40], [4, 52], [38, 28], [70, 44], [98, 18], [124, -20], [112, -66], [138, -108], [178, -132], [212, -108], [206, -62], [178, -36], [186, 6],
  [222, 40], [226, 92], [196, 122], [196, 160], [168, 172], [150, 185]];
export const trail = [], CHECKPOINTS = []; // trail: {x,z,y,s,tx,tz}
export let TRAIL_LEN = 0; let S = {};
function cr(a, b, c, d, t) { return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }
const soften = (y, R, n) => { for (let p = 0; p < n; p++) y = y.map((_, i) => { let q = 0, n = 0; for (let k = -R; k <= R; k++) { q += y[clamp(i + k, 0, y.length - 1)]; n++; } return q / n; }); return y; };
export const spurs = [], finds = []; // side tracks, each a list of points like the trail; and things to discover
function lay(C, out) {
  const pts = [];
  for (let i = 0; i < C.length - 1; i++) { const g = k => C[clamp(i + k, 0, C.length - 1)], a = g(-1), b = g(0), c = g(1), d = g(2);
    for (let k = 0; k < 60; k++) pts.push([cr(a[0], b[0], c[0], d[0], k / 60), cr(a[1], b[1], c[1], d[1], k / 60)]); }
  pts.push(C.at(-1));
  let s = 0, next = 0;
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az);
    while (next <= s + l) { const t = (next - s) / l; out.push({ x: lerp(ax, bx, t), z: lerp(az, bz, t), s: next, tx: (bx - ax) / l, tz: (bz - az) / l }); next += 2; } s += l; } return out;
}
function layTrail(C) {
  trail.length = 0; lay(C, trail); spurs.length = 0; if (cur.spurs) spurs.push(...cur.spurs.map(c => lay(c, [])));
  cur.profile(); TRAIL_LEN = trail.at(-1).s; S = cur.features(); CHECKPOINTS.length = 0; CHECKPOINTS.push(...cur.checkpoints(S));
}
export function nearestS(x, z) { let b = 1e9, r = 0; for (const p of trail) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) { b = d; r = p.s; } } return r; }
export const trailAt = s => trail[clamp(Math.round(s / 2), 0, trail.length - 1)];
export const baseHeight = (x, z) => cur.base(x, z);
export const flowAt = (x, z) => cur.flow ? cur.flow(x, z) : null;           // river current in m/s
export const waterLevel = (x, z) => cur.wet(x, z) ? WATER : -999;
export const zoneAt = (x, z) => cur.zone ? cur.zone(x, z) : cur.flow ? [snowZone(x, z), duneZone(x, z), 1 - ss(14, 80, riverDist(x, z))] : [0, 0, 0]; // snow, dunes, how near the river is
const LEDGES = [0, 13, 27];
const ledge = s => { let h = 0; for (const o of LEDGES) { const a = S.ledges + o; h += .6 * ss(0, .5, s - a) * (1 - ss(4, 12, s - a)); } return h; };

// ---------- the frontier: river, dunes, rock stairs, snow pass ----------
const rz = x => -95 + 16 * Math.sin(x / 62 + .6) + 6 * Math.sin(x / 23), rzd = x => 16 / 62 * Math.cos(x / 62 + .6) + 6 / 23 * Math.cos(x / 23);
const riverDist = (x, z) => Math.abs(z - rz(x)) / Math.sqrt(1 + rzd(x) ** 2);
const duneZone = (x, z) => ss(34, 62, x + noise(z / 22, 4) * 10) * ss(-66, -44, z + noise(x / 25, 2) * 6) * (1 - ss(84, 108, z + noise(x / 25, 6) * 8));
const snowZone = (x, z) => ss(98, 126, z + noise(x / 30, z / 30 + 9) * 12);
const POND = [-100, 172], pondDist = (x, z) => Math.hypot(x - POND[0], z - POND[1]) + noise(x / 13, z / 13) * 4;
const LW = 20, RW = 4; let pondY = null;
function dunes(x, z) { // long windward slopes, steep slip faces
  const u = (x * .9 + z * .42) / 46 + noise(x / 90, z / 60) * .55 + noise(x / 28, z / 28) * .07, f = u - Math.floor(u), a = 11 * (1 - .45 * ss(35, 62, z)) * (.72 + noise(x / 70 + 8, z / 70) * .5);
  return (f < .7 ? ss(0, .7, f) * .55 + f / .7 * .45 : 1 - ss(.7, 1, f)) * a + noise(x / 16, z / 16) * .35;
}
function frontLand(x, z) {
  let h = 8.6 + fbm(x / 140 + 3, z / 140, 4) * 9 + fbm(x / 36 + 9, z / 36, 3) * 2.6; h = h < 6.4 ? 6.4 - 1 / (1 + (6.4 - h)) + 1 : h;
  h += 7 * (1 - ss(-78, -14, x)) * ss(40, 76, z) + ss(100, 245, z) * 40 + 15 * Math.exp(-((x - 150) ** 2 + (z - 185) ** 2) / 4000);
  const d = duneZone(x, z); return d > 0 ? lerp(h, 7.4 + dunes(x, z), d) : h;
}
function frontDry(x, z) {
  let h = frontLand(x, z); pondY ??= frontLand(...POND) - 1; const p = Math.hypot(x - POND[0], z - POND[1]); if (p < 60) h = lerp(pondY, h, ss(27, 48, pondDist(x, z)));
  const e = Math.max(Math.abs(x), Math.abs(z)); if (e > 225) h += ss(225, 310, e) * 30 * (.75 + noise(x / 60, z / 60) * .6) * (1 - duneZone(x, z) * .6); return h;
}
const stairs = s => { const u = (s - S.stairs) / 4.2; if (u <= 0 || u >= 8) return 0; const f = Math.floor(u); return .72 * (f + ss(0, .1, u - f) - u); };
const washout = (s, sd) => { let h = 0; for (const [o, k, a] of [[0, .45, .75], [9, -.5, .95], [19, .35, 1.1]]) h -= a * Math.exp(-(((s + sd * k - S.wash - o) / 1.25) ** 2)); return h; };

export const MAPS = {
  valley: { name: 'The Valley', note: '1.4 km: forest gullies, deep mud, a boulder canyon and a summit climb.', level: 1.75, trail: CTRL, base: valleyHeight, plane: [6, 45, 212, 166], tint: [.024, .015, .007], clear: .32,
    wet: (x, z) => x > -100 && x < 112 && z > -38 && z < 128,
    profile() { const y = soften(trail.map(p => { const c = canyonZone(p.x, p.z); return lerp(rolling(p.x, p.z), 8 + noise(p.x / 45, p.z / 45) * 3, c); }), 9, 2); trail.forEach((p, i) => p.y = y[i]); },
    features: () => ({ twist: nearestS(-140, -118), logs: nearestS(-196, -42), mud: nearestS(-30, 40), mudEnd: nearestS(70, 44), mouth: nearestS(112, 0), boulders: nearestS(120, -90), ledges: nearestS(210, -85), camber: nearestS(226, 80), summit: TRAIL_LEN }),
    checkpoints: () => [
      { s: S.twist, name: 'Twist gully', tip: 'Keep it slow. Each axle will lift a wheel, so lock the diffs.' },
      { s: S.logs, name: 'Log pass', tip: 'Meet the logs square on, one axle at a time.' },
      { s: nearestS(-62, 62), name: 'Mud basin', tip: 'Drop tyre pressure below 1.2 bar and hold a steady throttle.' },
      { s: nearestS(38, 28), name: 'Deep ruts', tip: 'Wheelspin only digs you in. Try a fresh line.' },
      { s: S.mouth, name: 'Canyon mouth', tip: 'Low range from here on.' },
      { s: S.boulders, name: 'Boulder garden', tip: 'Put a tyre on the rock, never the belly.' },
      { s: S.ledges, name: 'The ledges', tip: 'Front lock on, crawl up, let the back axles push.' },
      { s: S.camber, name: 'Off-camber climb', tip: 'Stay high and steer gently.' },
      { s: S.summit, name: 'Summit', tip: 'You made it.' }],
    cell: valleyCell, biomes: valleyBiomes, scatter: valleyScatter },
  frontier: { name: 'The Frontier', note: '1.6 km: a fast river, high dunes, rock stairs and a frozen snow pass.', level: RW, plane: [0, -95, 614, 70], tint: [.016, .042, .04], clear: 1.15, wet: (x, z) => Math.abs(z - rz(x)) < 34,
    trail: [[-225, -225], [-180, -205], [-152, -165], [-148, -132], [-146, rz(-146)], [-138, -82], [-114, -76], [-90, -92], [-70, rz(-70)], [-45, rz(-45)], [-20, rz(-20)], [10, -68], [36, -52], [66, -42], [105, -18], [150, -40], [203, -18], [214, 36], [165, 60], [120, 40], [76, 70], [30, 92],
      [-20, 88], [-70, 98], [-126, 82], [-188, 92], [-224, 138], [-190, 184], [-132, 166], [-70, 180], [-20, 214], [40, 190], [100, 214], [150, 185]],
    flow(x, z) { const d = riverDist(x, z); if (d > 13) return null; const v = 2.3 * (1 - ss(5, 13, d)), k = rzd(x), l = Math.sqrt(1 + k * k); return [v / l, v * k / l]; },
    base(x, z) { let h = frontDry(x, z); const d = riverDist(x, z); if (d < 32) { const a = 1 - ss(290, 335, Math.abs(x)), bed = RW - .1 - 1.9 * (1 - (Math.min(d, 11) / 11) ** 2) + noise(x / 4, z / 4) * .25; h = lerp(h, lerp(bed, h, ss(10, 31, d)), a); } return h; },
    profile() { const raw = trail.map(p => frontDry(p.x, p.z)), a = soften(raw, 9, 2), b = soften(raw, 3, 1); trail.forEach((p, i) => { const y = lerp(a[i], b[i], duneZone(p.x, p.z)), d = riverDist(p.x, p.z), deep = p.x < -125 ? 1.12 : .86 + noise(p.x / 9, 3) * .14; p.y = lerp(RW - deep, y, ss(8, 19, d)); }); },
    features: () => ({ ford: nearestS(-146, -112), bed: nearestS(-80, -99), bedEnd: nearestS(-14, -92), dune: nearestS(66, -42), stairs: nearestS(-28, 89), wash: nearestS(-128, 82), pond: nearestS(-126, 167), shelf: nearestS(-8, 211), logs: nearestS(-196, -210) }),
    checkpoints: () => [
      { s: S.ford - 16, name: 'River ford', tip: 'The current pushes you downstream. Aim upstream and keep moving.' },
      { s: S.bed, name: 'River bed', tip: 'Loose wet stones, water to the hubs. Low range, slow and steady.' },
      { s: S.dune, name: 'The dunes', tip: 'Drop to 1.0 bar and carry speed. Never brake on a climb.' },
      { s: nearestS(203, -18), name: 'High dune', tip: 'Go straight up and straight down. Turning on the slope rolls you.' },
      { s: nearestS(76, 70), name: 'Slip faces', tip: 'Momentum first. If you stop, back down and try again.' },
      { s: S.stairs - 6, name: 'Rock stairs', tip: 'Eight steps. Low range, all locks, one axle at a time.' },
      { s: S.wash - 8, name: 'Washouts', tip: 'Cross the ditches at an angle and expect wheels in the air.' },
      { s: nearestS(-224, 138), name: 'Snow line', tip: 'Deep snow drags. Gentle throttle, no wheelspin.' },
      { s: S.pond, name: 'Frozen pond', tip: 'Almost no grip. Steer early, brake never.' },
      { s: S.shelf, name: 'Ice shelf', tip: 'The road leans to the drop. Stay high. The winch is on F.' },
      { s: TRAIL_LEN, name: 'North peak', tip: 'You made it.' }],
    cell(x, z, sd, d, s, ty) {
      const sn = snowZone(x, z), du = duneZone(x, z), rd = riverDist(x, z), pd = pondDist(x, z), flat = 1 - ss(24, 30, pd);
      let h = this.base(x, z) + noise(x / 3.1, z / 3.1) * .1 * (1 - du * .8) * (1 - flat); if (rd < 14) h += Math.max(0, noise(x / 1.5, z / 1.5)) * .2 * (1 - ss(9, 14, rd));
      if (d < TRACK_R) {
        const wet = 1 - ss(9, 15, rd), stz = ss(-6, 2, s - S.stairs) * (1 - ss(34, 42, s - S.stairs)), wob = noise(x / 11 + 40, z / 11);
        const w0 = lerp(lerp(2.9, 1.6, du), 5, Math.max(wet, stz * .6)), w1 = lerp(lerp(11.5, 9, du), 13, wet) + wob * 1.5; let t = ss(w0, w1, d); if (s > TRAIL_LEN - 14) t = ss(9, 20, d);
        let g = ty + (noise(x / 2.3, z / 2.3) * .09 + noise(x / 6, z / 6) * .16) * (1 - du * .6) + wet * noise(x / 1.4, z / 1.4) * .15;
        const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * (.07 + sn * .06) * (1 - wet) * (1 - du);
        g += stairs(s + noise(x / 1.4, z / 1.4) * .35) + washout(s, clamp(sd, -7, 7));
        const cb = ss(-6, 8, s - S.shelf) * (1 - ss(44, 60, s - S.shelf)); if (cb > 0) g += cb * clamp(sd, -6, 6) * .26;
        const mg = ss(8, 14, s - S.pond - 66) * (1 - ss(34, 42, s - S.pond - 66)); if (mg > 0) g += mg * .4 * Math.sin(s * 1.25) * Math.tanh(sd * 1.5); // frozen ruts
        h = lerp(g, h, t);
      }
      return flat > 0 ? lerp(h, pondY, flat) : h;
    },
    biomes: frontierBiomes, scatter: frontierScatter },
  range: { name: 'The High Range', note: '2.4 km up a mountain range: a lake ford, a bog, broken steps, a boulder chute, shelf roads and a knife-edge ridge in the snow. Three side tracks lead to more peaks, and ten cairns are hidden along the way.', level: 6, plane: [-105, -205, 170, 150], tint: [.012, .05, .05], clear: 1.3, wet: (x, z) => Math.hypot(x + 105, z + 205) < 82,
    trail: [[-240, -240], [-205, -215], [-165, -195], [-125, -190], [-85, -195], [-40, -215], [5, -205], [45, -190], [95, -200], [150, -205], [205, -185], [232, -145], [200, -108],
      [150, -112], [90, -125], [30, -118], [-30, -110], [-90, -116], [-150, -118], [-205, -100], [-232, -58], [-200, -28], [-150, -35], [-95, -42], [-40, -45], [20, -38], [75, -42], [118, -25], [128, 10], [95, 34],
      [45, 38], [-10, 44], [-60, 40], [-105, 48], [-128, 85], [-105, 118], [-55, 122], [0, 120], [55, 126], [110, 122], [165, 128], [212, 158], [205, 205], [160, 222], [110, 205], [60, 200], [10, 208], [-45, 202], [-95, 212], [-140, 232]],
    spurs: [[[125, -6], [160, -18], [200, -35], [242, -20], [250, 18], [222, 28]], [[-122, 66], [-160, 62], [-205, 50], [-245, 75], [-240, 118], [-205, 108]], [[150, -205], [180, -235], [225, -255], [262, -232]]],
    zone: (x, z) => [ss(108, 128, sample(H, x, z)), 0, 0], base: (x, z) => rangeLand(x, z) + pull(x, z),
    profile() { // smooth the ground under the track, cap how steep it gets, then draw the mountainside towards it
      pullG = null; const cap = (y, g, from) => { if (from != null) y[0] = from; for (let i = 1; i < y.length; i++) y[i] = clamp(y[i], y[i - 1] - g * 2, y[i - 1] + g * 2); if (from == null) for (let i = y.length - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - g * 2, y[i + 1] + g * 2); return y; };
      const low = (y, g) => { for (let i = 1; i < y.length; i++) y[i] = Math.min(y[i], y[i - 1] + g * 2); for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] + g * 2); return y; };
      const y0 = cap(soften(trail.map(p => rangeLand(p.x, p.z)), 8, 2), .24), y = soften(low(trail.map((p, i) => lerp(6 - .78 + noise(p.x / 9, 3) * .1, y0[i], ss(24, 44, Math.hypot(p.x + 105, p.z + 205)))), .22), 2, 1); trail.forEach((p, i) => p.y = y[i]);
      for (const sp of spurs) { const at = trail.reduce((a, p) => Math.hypot(p.x - sp[0].x, p.z - sp[0].z) < Math.hypot(a.x - sp[0].x, a.z - sp[0].z) ? p : a), q = cap(soften(sp.map(p => rangeLand(p.x, p.z)), 5, 2), .3, at.y); sp.forEach((p, i) => p.y = q[i]); }
      meet(rangeLand); },
    features: () => ({ ford: nearestS(-125, -190), bog: nearestS(-10, -210), bogEnd: nearestS(38, -192), stairs: nearestS(52, -121), scree: nearestS(-165, -114), chute: nearestS(-120, -39), wash: nearestS(70, 37), shelf: nearestS(-40, 122), shelfEnd: nearestS(100, 123), ridge: nearestS(85, 201), ridgeEnd: nearestS(-55, 203), logs: nearestS(-222, -226) }),
    checkpoints: () => [
      { s: S.ford - 18, name: 'Lake ford', tip: 'Stay on the shallow bar. Snorkel or not, keep the wave ahead of the nose.' },
      { s: S.bog - 6, name: 'Valley bog', tip: 'Tyres at 1.0 bar, steady throttle, no stopping.' },
      { s: nearestS(225, -160), name: 'First hairpin', tip: 'The climb starts here. Low range and a low gear.' },
      { s: S.stairs - 6, name: 'Broken steps', tip: 'Eight ledges. All locks on and let it crawl.' },
      { s: S.scree, name: 'Scree slope', tip: 'Everything moves. Keep the wheels turning slowly.' },
      { s: S.chute - 8, name: 'Boulder chute', tip: 'Put a tyre on each rock. The belly pays for shortcuts.' },
      { s: nearestS(125, 0), name: 'East junction', tip: 'The track on the right climbs East Peak.' },
      { s: S.wash - 8, name: 'Washouts', tip: 'Cross at an angle. A wheel will hang in the air.' },
      { s: nearestS(-124, 70), name: 'West junction', tip: 'The track on the left climbs West Peak.' },
      { s: S.shelf, name: 'Shelf road', tip: 'Cut into the cliff and tilted to the drop. Stay by the wall.' },
      { s: nearestS(212, 170), name: 'Snow line', tip: 'Deep snow drags. Gentle throttle, no wheelspin.' },
      { s: S.ridge, name: 'Knife ridge', tip: 'Drops on both sides and ice on top. Straight and slow.' },
      { s: TRAIL_LEN, name: 'Roof of the range', tip: 'You made it.' }],
    finds: () => { const at = (l, i, o = 0) => { const p = l.at(i); return [p.x - p.tz * o, p.z + p.tx * o]; }, calm = l => l.reduce((a, q) => slopeAt(...q) < slopeAt(...a) ? q : a), on = s => calm([5, -5, 6, -6, 7, -7].map(o => along(s, o)));
      return [['east', 'East Peak', at(spurs[0], -3)], ['west', 'West Peak', at(spurs[1], -3)], ['quarry', 'Old quarry', at(spurs[2], -3)], ['roof', 'Roof of the range', on(TRAIL_LEN - 6)], ['lake', 'Lake shore', on(S.ford + 62)], ['bog', 'Bog edge', on(S.bogEnd + 22)], ['pine', 'Pine terrace', on(nearestS(-30, -110))], ['mid', 'Halfway stone', on(nearestS(20, -38))], ['spurw', 'West lookout', calm([4, -4, 5, -5].map(o => at(spurs[1], 40, o)))], ['spure', 'East lookout', calm([4, -4, 5, -5].map(o => at(spurs[0], 42, o)))]].map(([id, name, [x, z]]) => ({ id, name, x, z })); },
    cell(x, z, sd, d, s, ty, xd, xy) {
      const lk = Math.hypot(x + 105, z + 205) + noise(x / 14, z / 14) * 5; let h = rangeLand(x, z) + pull(x, z); const hi = ss(70, 130, h);
      h += noise(x / 9, z / 9) * 1.1 * ss(14, 40, h) + noise(x / 3.1, z / 3.1) * .12 + Math.abs(noise(x / 5 + 7, z / 5)) * .8 * hi; if (lk < 58) h = lerp(6 - 2.6 * (1 - (Math.min(lk, 42) / 42) ** 2) - .25, h, ss(34, 58, lk));
      if (xd < TRACK_R) { const w = 2.5 + noise(x / 8, z / 8) * .5; let g = xy + noise(x / 2.1, z / 2.1) * .16 + noise(x / 5, z / 5) * .3; const ru = (xd - .9) / .3; g -= Math.exp(-ru * ru) * .1; h = lerp(g, h, ss(w, w + 9, xd)); }
      if (d < TRACK_R) {
        const on = (a, b, i, o) => ss(a - i, a, s) * (1 - ss(b, b + o, s)), shelf = on(S.shelf, S.shelfEnd, 14, 14), ridge = on(S.ridge, S.ridgeEnd, 14, 14), chute = on(S.chute, S.chute + 56, 8, 10), bog = on(S.bog, S.bogEnd, 12, 10), stz = on(S.stairs, S.stairs + 34, 3, 8), wob = noise(x / 11 + 40, z / 11), wet = 1 - ss(36, 52, lk);
        const w0 = lerp(lerp(2.8, 2.3, shelf), 4.6, Math.max(chute, bog, stz * .6, wet)), w1 = w0 + lerp(8.5, 4.5, shelf) + wob * 1.5 + chute * 3; let t = ss(w0, w1, d); if (s > TRAIL_LEN - 16) t = ss(8, 19, d);
        if (ridge) h -= ridge * ss(4, 15, d) * (1 - ss(18, 33, d)) * 11; // the ground falls away on both sides
        if (shelf) { const out = sd * SHELF > 0; h += shelf * (out ? -ss(3, 13, d) * 8 : ss(3, 9, d) * 6) * (1 - ss(17, 33, d)); }
        let g = ty + noise(x / 2.3, z / 2.3) * lerp(.1, .17, hi) + noise(x / 6, z / 6) * .18 + wet * noise(x / 1.4, z / 1.4) * .14; const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * (.08 + bog * .13) * (1 - wet) * (1 - stz);
        g += stairs(s + noise(x / 1.4, z / 1.4) * .35) + washout(s, clamp(sd, -7, 7)) - bog * (.45 + Math.max(0, noise(x / 3, z / 3)) * .35);
        const sc = on(S.scree, S.scree + 70, 8, 12); if (sc) g += sc * (clamp(sd, -6, 6) * .13 * SHELF + Math.max(0, noise(x / 1.1, z / 1.1)) * .16);
        if (shelf) g += shelf * clamp(sd, -6, 6) * -.2 * SHELF; const tw = on(S.wash + 34, S.wash + 64, 6, 8); if (tw) g += tw * .42 * Math.sin(s * 1.3) * Math.tanh(sd * 1.6);
        h = lerp(g, h, t);
      }
      return h;
    },
    biomes: () => rangeBiomes(), scatter: () => rangeScatter() },
  lake: { name: 'Black Lake', hard: true, note: '2.3 km around, through and above a deep mountain lake: a drowned shore, a cliff ledge, a plunge back to the water, a sunken causeway and an icy traverse. The toughest place to drive, and the best with Hard mode on.', level: LW, plane: [5, -15, 300, 216], tint: [.006, .04, .052], clear: 1.7, air: [.8, .95, 1.08], haze: .34, wet: (x, z) => shoreR(x, z) < 14,
    trail: [[-242, -240], [-205, -210], [-160, -195], [-122, -158], [-92, -112], [-60, -76], [-22, -86], [16, -88], [50, -81], [86, -80], [124, -74], [160, -98], [202, -122], [240, -96], [232, -50], [202, -18], [180, 16], [170, 56], [184, 96], [164, 126], [132, 102], [106, 70], [84, 42],
      [58, 20], [30, 0], [8, -12], [-22, -20], [-58, -22], [-96, -10], [-132, -2], [-166, -12], [-200, -32], [-238, -18], [-248, 24], [-214, 50], [-174, 48], [-146, 72], [-172, 104], [-222, 112], [-246, 150], [-212, 182], [-166, 168], [-124, 150], [-84, 126], [-38, 118], [12, 122], [62, 134], [106, 164], [108, 206], [62, 224], [12, 206], [-40, 212], [-92, 238]],
    spurs: [[[184, 96], [216, 106], [244, 138], [240, 184], [206, 212]], [[-166, -12], [-182, -62], [-222, -88], [-246, -132], [-214, -164]]],
    zone: (x, z) => [ss(104, 124, sample(H, x, z)), 0, 0], base: (x, z) => lakeLand(x, z) + pull(x, z),
    profile() {
      pullG = null; const wade = nearestS(58, 20), raw = trail.map(p => { const q = shoreR(p.x, p.z), h = lakeLand(p.x, p.z); return lerp(Math.max(LW - .74 + noise(p.x / 9, p.z / 9) * .12, h), h, ss(1, 11, q)); }), soft = soften(raw, 7, 2), y = raw.map((h, i) => lerp(h, soft[i], ss(4, 16, shoreR(trail[i].x, trail[i].z))));
      const g = trail.map(p => p.x > 78 && p.z > 34 && p.z < 132 && p.s < wade ? .47 : p.z > 100 ? .25 : .3); for (let i = 1; i < y.length; i++) y[i] = Math.min(y[i], y[i - 1] + g[i] * 2); for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] + g[i] * 2); const o = soften(y, 2, 1); trail.forEach((p, i) => p.y = o[i]);
      for (const sp of spurs) { const at = trail.reduce((a, p) => Math.hypot(p.x - sp[0].x, p.z - sp[0].z) < Math.hypot(a.x - sp[0].x, a.z - sp[0].z) ? p : a), q = soften(sp.map(p => lakeLand(p.x, p.z)), 5, 2); q[0] = at.y; for (let i = 1; i < q.length; i++) q[i] = clamp(q[i], q[i - 1] - .64, q[i - 1] + .64); sp.forEach((p, i) => p.y = q[i]); }
      meet(lakeLand); },
    features: () => ({ logs: nearestS(-214, -217), gully: nearestS(-160, -195), shore: nearestS(-62, -78), shoreEnd: nearestS(56, -81), beach: nearestS(86, -80), stairs: nearestS(188, -116), ledge: nearestS(196, -10), ledgeEnd: nearestS(172, 72), plunge: nearestS(156, 122), plungeEnd: nearestS(90, 50), cause: nearestS(72, 30), causeEnd: nearestS(-112, -6), bog: nearestS(-146, -6), bogEnd: nearestS(-204, -34), wash: nearestS(-226, 44), slab: nearestS(-158, 84), slabEnd: nearestS(-210, 111), shelf: nearestS(-92, 131), shelfEnd: nearestS(70, 137), ridge: nearestS(70, 222), ridgeEnd: nearestS(-48, 215) }),
    checkpoints: () => [
      { s: S.gully, name: 'Twisted gully', tip: 'A warm-up that lifts wheels. Lock the diffs now, you will need them all day.' },
      { s: S.shore, name: 'Drowned shore', tip: 'The trail runs under the water. Keep to the land side, the lake bed drops away.' },
      { s: S.beach, name: 'Boulder beach', tip: 'Wet rock. Low range, one tyre at a time.' },
      { s: S.stairs - 8, name: 'Giant steps', tip: 'All locks on. Let it climb by itself and never bounce the throttle.' },
      { s: S.ledge, name: 'Cliff ledge', tip: 'One truck wide, tilted to the lake. Hug the wall.' },
      { s: S.plunge, name: 'The plunge', tip: 'Low range, first gear, hill descent on (Y). Stay straight whatever happens.' },
      { s: S.cause, name: 'Sunken causeway', tip: 'Three metres of stone under the water and deep lake on both sides. Aim for the island.' },
      { s: S.causeEnd, name: 'West shore', tip: 'Dry land. The mud starts right away: tyres to 1.0 bar.' },
      { s: S.wash - 8, name: 'Broken switchbacks', tip: 'The rain cut the road. Cross each ditch at an angle.' },
      { s: S.slab, name: 'Tilted slabs', tip: 'The rock leans out. Go slowly and steer uphill.' },
      { s: S.shelf, name: 'High traverse', tip: 'The lake is eighty metres below. Ice under the snow. No sudden moves.' },
      { s: S.ridge, name: 'Crown ridge', tip: 'Drops on both sides. Straight and slow.' },
      { s: TRAIL_LEN, name: 'Lake Crown', tip: 'You made it.' }],
    finds: () => { const at = (l, i, o = 0) => { const p = l.at(i); return [p.x - p.tz * o, p.z + p.tx * o]; }, calm = l => l.reduce((a, q) => slopeAt(...q) < slopeAt(...a) ? q : a), on = s => calm([5, -5, 6, -6, 7, -7].map(o => along(s, o)));
      return [['kisle', 'The island', calm([[4, -17], [12, -6], [3, -7], [13, -17]])], ['keast', 'East crown', at(spurs[0], -3)], ['kwest', 'West lookout', at(spurs[1], -3)], ['kbeach', 'Driftwood camp', on(S.beach + 34)], ['kdelta', 'Delta post', on(S.bogEnd + 14)], ['kcrown', 'Lake Crown', on(TRAIL_LEN - 6)]].map(([id, name, [x, z]]) => ({ id, name, x, z })); },
    cell(x, z, sd, d, s, ty, xd, xy) {
      const q = shoreR(x, z), up = ss(6, 40, q); let h = lakeLand(x, z) + pull(x, z) * ss(-14, 10, q); const hi = ss(60, 125, h);
      h += (noise(x / 9, z / 9) * 1.2 * ss(LW + 6, LW + 34, h) + Math.abs(noise(x / 5 + 7, z / 5)) * .8 * hi) * up + noise(x / 3.1, z / 3.1) * .12; if (q < 7 && q > -9) h = lerp(h, LW + q * .16 + noise(x / 4, z / 4) * .2, (1 - ss(2, 7, q)) * ss(-9, -5, q) * .8);
      if (xd < TRACK_R) { const w = 2.4 + noise(x / 8, z / 8) * .5; let g = xy + noise(x / 2.1, z / 2.1) * .18 + noise(x / 5, z / 5) * .32; const ru = (xd - .9) / .3; g -= Math.exp(-ru * ru) * .1; h = lerp(g, h, ss(w, w + 9, xd)); }
      if (d < TRACK_R) {
        const on = (a, b, i, o) => ss(a - i, a, s) * (1 - ss(b, b + o, s)), ledge = on(S.ledge, S.ledgeEnd, 14, 12), shelf = on(S.shelf, S.shelfEnd, 14, 14), cliff = Math.max(ledge, shelf), side = ledge > shelf ? 1 : -1, ridge = on(S.ridge, S.ridgeEnd, 14, 14), cause = on(S.cause, S.causeEnd, 6, 6), shore = on(S.shore, S.shoreEnd, 10, 10), beach = on(S.beach, S.beach + 62, 8, 12), bog = on(S.bog, S.bogEnd, 10, 10), stz = on(S.stairs, S.stairs + 34, 3, 8), slab = on(S.slab, S.slabEnd, 8, 10), wob = noise(x / 11 + 40, z / 11), wet = Math.max(cause, shore);
        const w0 = lerp(lerp(2.8, 2.15, cliff), 4.4, Math.max(beach, bog, shore * .7, stz * .6)) - cause * .1, w1 = w0 + lerp(lerp(8.5, 4.5, cliff), 5.5, cause) + wob * 1.4 + beach * 3; let t = ss(w0, w1, d); if (s > TRAIL_LEN - 16) t = ss(8, 19, d);
        if (ridge) h -= ridge * ss(4, 15, d) * (1 - ss(18, 33, d)) * 12;
        if (cliff) { const out = sd * side > 0; h += cliff * (out ? -ss(3, 12, d) * 9 : ss(3, 8, d) * 7) * (1 - ss(17, 33, d)); }
        let g = ty + (noise(x / 2.3, z / 2.3) * lerp(.11, .18, hi) + noise(x / 6, z / 6) * .2) * (1 - cause * .6) + wet * noise(x / 1.4, z / 1.4) * .16 + beach * noise(x / 3.4, z / 3.4) * .3; const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * (.08 + bog * .14) * (1 - wet) * (1 - stz);
        g += stairs(s + noise(x / 1.4, z / 1.4) * .35) + washout(s, clamp(sd, -7, 7)) - bog * (.5 + Math.max(0, noise(x / 3, z / 3)) * .4);
        if (cause) for (const [o, a] of [[22, .26], [46, .34], [104, .3], [128, .4], [150, .3]]) g -= a * Math.exp(-(((s - S.cause - o + sd * .3) / 2.1) ** 2)); // places where the stones have washed away
        if (shore) g += shore * clamp(sd, -5, 5) * -.045; const tw = on(S.gully, S.gully + 30, 6, 8) + on(S.wash + 34, S.wash + 62, 6, 8); if (tw) g += tw * .46 * Math.sin(s * 1.3) * Math.tanh(sd * 1.6);
        if (cliff) g += cliff * clamp(sd, -6, 6) * -.17 * side; if (slab) g += slab * clamp(sd, -6, 6) * -.23;
        h = lerp(g, h, t);
      }
      return h;
    },
    biomes: () => lakeBiomes(), scatter: () => lakeScatter() }
};
// ---------- black lake ----------
// distance from the shoreline, measured across the lake: below zero is water
function shoreR(x, z) { return Math.hypot((x - 5) / 1.5, z + 15) - 78 + noise(x / 38 + 4, z / 38) * 9 + noise(x / 13, z / 13 + 6) * 2.5; }
function lakeLand(x, z) {
  const q = shoreR(x, z), up = ss(10, 62, q); let h = q < 0 ? LW - 8 * ss(0, 26, -q) + 12.5 * Math.exp(-((x - 8) ** 2 + (z + 12) ** 2) / 230) : LW + q * .09 + ss(5, 60, q) * 13;
  h += ss(58, 150, z) * 66 + ss(150, 250, z) * 30 + ss(126, 178, x) * 46 * ss(-150, -70, z) + ss(140, 235, -x) * 34 * ss(-50, 50, z);
  const wx = noise(x / 48 + 31, z / 48 + 60) * 16, wz = noise(x / 48 + 60, z / 48 + 17) * 16, rg = Math.max(0, 1 - Math.abs(fbm((x + wx) / 100 + 41, (z + wz) / 100, 5)) * 2.6); h += up * (rg * rg * 18 + fbm(x / 44 + 20, z / 44 + 2, 5) * 11);
  const pk = (X, Z, H, R) => { const d = Math.hypot(x - X, z - Z) / R; return d < 1 ? H * (1 - d) ** 1.35 : 0; }; h += pk(262, -20, 56, 84) + pk(-262, 72, 50, 88) + pk(50, 268, 60, 88) + pk(-96, 252, 52, 78) + pk(236, 214, 66, 96) + pk(-236, -124, 48, 82) + pk(150, -236, 56, 96) + pk(-20, -210, 40, 92);
  { const d = Math.hypot(x + 172, (z + 16) * 1.3); h = lerp(LW + 1.6 + noise(x / 20, z / 20), h, ss(26, 58, d)); }
  const e = Math.max(Math.abs(x), -z); if (e > 245) h += ss(245, 330, e) * 40 * (.75 + noise(x / 60, z / 60) * .6) * (1 - .6 * ss(120, 220, z)); return h;
}
// draw the mountainside towards the trail and the side tracks, so the road is cut in and not stuck on
function meet(land, cut = 4600) {
  const G = 160, w = 2 * HALF / (G - 1), g = new Float32Array(G * G), pts = [trail, ...spurs].flatMap(l => l.filter((_, i) => i % 4 === 0)).map(p => [p.x, p.z, p.y - land(p.x, p.z)]);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = i * w - HALF, z = j * w - HALF; let a = 0, b = .12; for (const p of pts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d > cut) continue; const k = Math.exp(-d / 760); a += k * p[2]; b += k; } g[j * G + i] = a / b; } pullG = [G, w, g];
}
// ---------- the high range ----------
// height of the mountainside at each step north; noise bends the contours, ridges and peaks stand on top
const STEP = [[-330, 9], [-205, 9], [-115, 31], [-38, 58], [42, 90], [122, 119], [208, 150], [330, 182]], SHELF = -1; let pullG = null;
const pull = (x, z) => { if (!pullG) return 0; const [G, w, g] = pullG, a = clamp((x + HALF) / w, 0, G - 1.001), b = clamp((z + HALF) / w, 0, G - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * G + i; return lerp(lerp(g[k], g[k + 1], u), lerp(g[k + G], g[k + G + 1], u), v) * (1 - ss(HALF - 6, HALF + 30, Math.max(Math.abs(x), Math.abs(z)))); };
function rangeLand(x, z) {
  const q = z + noise(x / 95 + 3, z / 95) * 26; let k = 0; while (k < STEP.length - 2 && q > STEP[k + 1][0]) k++; const [a, b] = [STEP[k], STEP[k + 1]], up = ss(-190, -90, z); let h = lerp(a[1], b[1], clamp((q - a[0]) / (b[0] - a[0]), 0, 1));
  const wx = noise(x / 48 + 31, z / 48) * 16, wz = noise(x / 48, z / 48 + 17) * 16, rg = Math.max(0, 1 - Math.abs(fbm((x + wx) / 105 + 11, (z + wz) / 105, 5)) * 2.6); h += up * rg * rg * 17 + fbm(x / 44, z / 44 + 2, 5) * lerp(2.4, 12, up);
  const pk = (X, Z, H, R) => { const d = Math.hypot(x - X, z - Z) / R; return d < 1 ? H * (1 - d) ** 1.35 : 0; }; h += pk(222, 28, 52, 92) + pk(-205, 104, 50, 88) + pk(-140, 236, 34, 80) + pk(60, 262, 30, 70) + pk(250, 250, 36, 80);
  const e = Math.max(Math.abs(x), -z); if (e > 245) h += ss(245, 330, e) * 34 * (.75 + noise(x / 60, z / 60) * .6) * (1 - .7 * ss(100, 200, z)); return h;
}

// ---------- red mesa ----------
export const posts = [], arches = [], falls = []; // things to bump into that are not drawn as trees; stone arches; waterfalls
const on_ = (s, a, b, i, o) => ss(a - i, a, s) * (1 - ss(b, b + o, s));
const BUTTES = [[-125, -165, 17, 58], [0, -118, 10, 44], [110, -150, 13, 52], [190, -145, 15, 62], [-180, -40, 18, 60], [70, -30, 11, 46], [172, -30, 16, 56], [-130, -50, 9, 36], [10, -236, 22, 66], [-252, -150, 22, 70], [252, -252, 24, 74], [-60, -262, 16, 48], [262, -50, 14, 50]];
const stepped = (q, H) => H * (.26 * ss(-28, 0, q) + .42 * ss(0, 3.4, q) + .32 * ss(9, 12, q)); // rubble slope, cliff, bench, cliff
const sandSea = (x, z) => ss(-58, -30, x) * (1 - ss(206, 228, x)) * ss(-136, -118, z + noise(x / 20, z / 20) * 8) * (1 - ss(-58, -44, z + noise(x / 20, 5) * 8));
const fin = (x, z) => { const t = clamp((z - 205) / 60, 0, 1), d = Math.hypot(x + lerp(92, 60, t), z - lerp(205, 265, t)) + noise(x / 6, z / 6) * 1.6, b = Math.hypot(x + 60, z - 270) + noise(x / 9, z / 9) * 4; return Math.max(1 - ss(6, 9.5, d), 1 - ss(19, 23, b)); };
function mesaLand(x, z) {
  const w = noise(x / 70 + 8, z / 70) * 18 + noise(x / 21, z / 21 + 3) * 6 + noise(x / 6, z / 6) * 1.3, q = z + w; let h = 11 + fbm(x / 120, z / 120, 4) * 4.5 + noise(x / 24, z / 24) * .7;
  const s = sandSea(x, z); if (s > 0) { const u = (x * .94 - z * .3) / 40 + noise(x / 80, z / 60) * .5, f = u - Math.floor(u); h = lerp(h, 11.5 + (f < .7 ? ss(0, .7, f) * .5 + f / .7 * .5 : 1 - ss(.7, 1, f)) * 6.4 * (.75 + noise(x / 50, z / 50) * .5), s); }
  h += stepped(q - 4, 24) + stepped(q - 62, 34);
  for (const [X, Z, R, H] of BUTTES) { const d0 = Math.hypot(x - X, z - Z); if (d0 > R * 2.4) continue; const d = (d0 * (1 + .55 * noise((x - X) / d0 * 1.3 + X, (z - Z) / d0 * 1.3 + Z)) + noise(x / 11 + X, z / 11) * R * .34 + noise(x / 5, z / 5) * R * .1 + noise(x / 2.2, z / 2.2) * .5) / R; h += H * (.28 * (1 - ss(.9, 2.1, d)) ** 1.5 + .44 * (1 - ss(.86, .97, d)) + .28 * (1 - ss(.6, .7, d))); }
  const dome = (X, Z, R, H) => { const d = ((x - X) ** 2 + (z - Z) ** 2) / (R * R); return d < 1 ? H * (1 - d) ** 2 : 0; }; h += dome(-150, 108, 30, 13) + dome(40, 108, 24, 9) + dome(-40, 118, 28, 12) + dome(130, 186, 32, 15) + dome(30, 196, 34, 16) + dome(238, 170, 36, 18) + dome(-250, 240, 36, 16);
  const c = z + noise(x / 26, z / 26) * 9 + noise(x / 7, z / 7) * 1.6, k = 1 - fin(x, z); if (c > 220) h -= k * 62 * (.12 * ss(222, 234, c) + .46 * ss(234, 238, c) + .42 * ss(247, 251, c)); return h;
}
MAPS.mesa = { name: 'Red Mesa', hard: true, note: '2.4 km of red desert: a flooded slot canyon, a sea of red dunes between stone towers, a road cut into the cliff, bare tilted rock and a narrow stone bridge to a lookout above the great canyon. Best at Golden hour.', level: 9, plane: [30, -156, 130, 60], tint: [.03, .05, .032], clear: .9, wet: (x, z) => x > -40 && x < 96 && z > -186 && z < -128, air: [1.06, .9, .8], haze: .55, dust: [.62, .34, .19], contour: 6,
  trail: [[-235, -235], [-195, -212], [-150, -222], [-100, -212], [-55, -185], [-18, -158], [30, -150], [76, -168], [125, -198], [180, -205], [230, -175], [236, -118], [195, -82], [140, -92], [90, -104], [40, -80], [-10, -72], [-60, -92], [-115, -108], [-172, -104], [-222, -72], [-240, -20], [-205, 24], [-150, 32], [-95, 24], [-40, 34], [20, 26], [80, 36], [140, 28], [200, 40], [240, 84], [205, 128], [150, 140], [95, 128], [40, 146], [-15, 158], [-70, 144], [-125, 158], [-180, 150], [-225, 178], [-195, 214], [-140, 200], [-92, 206], [-66, 238], [-60, 268]],
  spurs: [[[-60, -92], [-62, -60], [-92, -38], [-92, -14]], [[95, 128], [108, 102], [84, 88], [44, 84], [4, 86]]],
  zone: (x, z) => [0, sandSea(x, z) * .55, 0], base: (x, z) => mesaLand(x, z) + pull(x, z),
  far: (x, z) => { const t = fbm(x / 560 + 4, z / 560, 4) + fbm(x / 130, z / 130, 2) * .09; return 14 + 90 * ss(.03, .06, t) + 80 * ss(.14, .165, t) + 70 * ss(.24, .26, t); },
  profile() {
    pullG = null; const raw = trail.map(p => mesaLand(p.x, p.z)), a = soften(raw, 8, 2), b = soften(raw, 2, 1), y = raw.map((h, i) => { const p = trail[i], s = lerp(a[i], b[i], sandSea(p.x, p.z)); return p.z < -130 ? lerp(s, 8.42, ss(-34, -14, p.x) * (1 - ss(62, 84, p.x))) : s; });
    for (let i = 1; i < y.length; i++) y[i] = clamp(y[i], y[i - 1] - .7, y[i - 1] + .7); for (let i = y.length - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - .7, y[i + 1] + .7); const o = soften(y, 2, 1); trail.forEach((p, i) => p.y = o[i]);
    for (const sp of spurs) { const at = trail.reduce((a, p) => Math.hypot(p.x - sp[0].x, p.z - sp[0].z) < Math.hypot(a.x - sp[0].x, a.z - sp[0].z) ? p : a), q = soften(sp.map(p => mesaLand(p.x, p.z)), 5, 2); q[0] = at.y; for (let i = 1; i < q.length; i++) q[i] = clamp(q[i], q[i - 1] - .6, q[i - 1] + .6); sp.forEach((p, i) => p.y = q[i]); }
    meet(mesaLand); },
  features: () => ({ gully: nearestS(-165, -221), gate: nearestS(-92, -210), slot: nearestS(-30, -167), slotEnd: nearestS(78, -169), beach: nearestS(170, -205), dune: nearestS(226, -100), duneEnd: nearestS(-46, -86), stairs: nearestS(-236, -44), shelf: nearestS(-146, 32), shelfEnd: nearestS(176, 32), fall: nearestS(236, 66), slab: nearestS(100, 129), slabEnd: nearestS(10, 153), wash: nearestS(-104, 152), ridge: nearestS(-84, 214), ridgeEnd: nearestS(-61, 254) }),
  checkpoints: () => [
    { s: S.gully, name: 'Dry wash', tip: 'Flash floods cut this up. Lock the diffs and let the axles twist.' },
    { s: S.slot, name: 'Flooded slot', tip: 'Water to the hubs and a wall on each side. Slow, and pick your line between the stones.' },
    { s: S.beach, name: 'Fallen tower', tip: 'A stone tower came down here. One tyre at a time.' },
    { s: S.dune, name: 'Red sand sea', tip: 'Tyres to 1.0 bar and keep the speed up. Straight over the crests.' },
    { s: S.stairs - 8, name: 'Stone stairs', tip: 'Eight ledges on the way up to the cliff. Low range, all locks on.' },
    { s: S.shelf, name: 'Cliff road', tip: 'One truck wide and tilted to the drop. Hug the wall and enjoy the view only when stopped.' },
    { s: S.fall - 4, name: 'Rockfall climb', tip: 'Steep and covered in blocks. The winch is on F.' },
    { s: S.slab, name: 'Slickrock', tip: 'Bare rock that leans to the edge. It grips well, until you turn downhill.' },
    { s: S.wash - 8, name: 'Broken plateau', tip: 'Three deep cuts. Cross at an angle.' },
    { s: S.ridge, name: 'Stone bridge', tip: 'Sixty metres down on both sides. Straight and slow.' },
    { s: TRAIL_LEN, name: 'Canyon Point', tip: 'You made it.' }],
  finds: () => { const end = l => { const p = l.at(-3); return [p.x, p.z]; }, calm = l => l.reduce((a, q) => slopeAt(...q) < slopeAt(...a) ? q : a), on = s => calm([5, -5, 6, -6].map(o => along(s, o)));
    return [['mwindow', 'The Window', end(spurs[0])], ['mraven', 'Raven rim', end(spurs[1])], ['mtower', 'Fallen tower', on(S.beach + 44)], ['msand', 'Lost dune', on(nearestS(60, -90))], ['mpoint', 'Canyon Point', calm([[-52, 274], [-68, 274], [-50, 266], [-70, 264]])]].map(([id, name, [x, z]]) => ({ id, name, x, z })); },
  cell(x, z, sd, d, s, ty, xd, xy) {
    const du = sandSea(x, z); let h = mesaLand(x, z) + pull(x, z); h += noise(x / 3.1, z / 3.1) * .1 * (1 - du * .8) + noise(x / 9, z / 9) * .8 * ss(16, 40, h); if (x > -44 && x < 100 && z > -190 && z < -124) h = Math.max(h, 9.7 + noise(x / 7, z / 7) * .3);
    if (xd < TRACK_R) { const w = 2.5 + noise(x / 8, z / 8) * .5; let g = xy + noise(x / 2.1, z / 2.1) * .16 + noise(x / 5, z / 5) * .28; h = lerp(g, h, ss(w, w + 8, xd)); }
    if (d < TRACK_R) {
      const slot = on_(s, S.slot, S.slotEnd, 12, 12), cliff = on_(s, S.shelf, S.shelfEnd, 14, 14), beach = on_(s, S.beach, S.beach + 56, 8, 12), fall = on_(s, S.fall, S.fall + 58, 8, 12), slab = on_(s, S.slab, S.slabEnd, 10, 12), ridge = on_(s, S.ridge, S.ridgeEnd, 10, 8), stz = on_(s, S.stairs, S.stairs + 34, 3, 8), wob = noise(x / 11 + 40, z / 11);
      if (slot) { const e = d + noise(x / 5, z / 5) * 1.4; h += slot * (ss(4.2, 6.6, e) * 9 + ss(8.4, 10.2, e) * 9 + ss(13, 14.6, e) * 5) * (1 - ss(22, 33, d)); }
      if (cliff) h += cliff * (sd < 0 ? -ss(3, 11, d) * 11 : ss(3, 7, d) * 9) * (1 - ss(17, 33, d));
      const w0 = lerp(lerp(lerp(2.8, 2.15, cliff), 1.7, du), 4.4, Math.max(beach, fall, slab, stz * .6, slot * .5)) - ridge * .5, w1 = w0 + lerp(lerp(8.5, 4.2, Math.max(cliff, ridge)), 3.4, slot) + wob * 1.3; let t = ss(w0, w1, d); if (s > TRAIL_LEN - 18) t = ss(12, 19, d);
      let g = ty + (noise(x / 2.3, z / 2.3) * .11 + noise(x / 6, z / 6) * .2) * (1 - du * .6) + slot * noise(x / 1.4, z / 1.4) * .16 + (beach + fall) * noise(x / 3.4, z / 3.4) * .3; const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * .08 * (1 - slot) * (1 - stz) * (1 - du) * (1 - slab);
      g += stairs(s + noise(x / 1.4, z / 1.4) * .35) + washout(s, clamp(sd, -7, 7)); const tw = on_(s, S.gully, S.gully + 44, 6, 8) + on_(s, S.wash + 32, S.wash + 58, 6, 8); if (tw) g += tw * .47 * Math.sin(s * 1.3) * Math.tanh(sd * 1.6);
      if (cliff) g += cliff * clamp(sd, -6, 6) * .17; if (slab) g += slab * (clamp(sd, -7, 7) * .24 + Math.sin(s * .42) * .5);
      h = lerp(g, h, t);
    }
    return h;
  },
  biomes() {
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), main = Math.abs(tD[g]) <= xD[g], d = Math.min(Math.abs(tD[g]), xD[g]), s = tS[g], n = noise(x / 5, z / 5), n2 = noise(x / 17, z / 17 + 30), slope = slopeAt(x, z) / 2, h = H[g], in_ = (a, b) => main ? ss(a - 8, a, s) * (1 - ss(b, b + 10, s)) : 0;
      const on = 1 - ss(2.2, 4.4, d + n * .9), du = sandSea(x, z), bed = in_(S.slot, S.slotEnd) * (1 - ss(4, 6, d)), cliff = ss(.55, .9, slope + n * .08), up = ss(26, 40, h), stone = clamp(Math.max(cliff, up * ss(-.25, .1, n2) * (1 - on * .4), in_(S.slab, S.slabEnd) * (1 - ss(9, 16, d)), in_(S.stairs, S.stairs + 34) * (1 - ss(8, 14, d)), in_(S.fall, S.fall + 58) * (1 - ss(6, 12, d)), in_(S.beach, S.beach + 56) * .8 * (1 - ss(7, 14, d)), in_(S.ridge, S.ridgeEnd)), 0, 1) * (1 - bed) * (1 - du * (1 - cliff));
      const sand = clamp(Math.max(du, (1 - on) * (1 - stone) * lerp(.85, .5, up) * ss(-.5, .1, n2 + .3), on * .16), 0, 1) * (1 - bed) * (1 - cliff), tr = on * (1 - du) * (1 - stone * .6) * (1 - bed);
      bio[k] = 0; bio[k + 1] = tr * 255; bio[k + 2] = 0; bio[k + 3] = Math.max(stone, bed) * 255; bio2[k] = sand * 255; bio2[k + 1] = bio2[k + 2] = 0; bio2[k + 3] = bed * 255;
      light[k] = light[k + 1] = light[k + 3] = 255; light[k + 2] = 255 * clamp((1 - tr * 1.3) * (1 - stone) * (1 - du) * (1 - bed) * ss(.0, .5, n2 + n * .3) * .55, 0, 1);
    } },
  scatter() {
    const r = rng(2020), addRock = rockAdder(r), R2 = () => r() < .5 ? -1 : 1, line = (n, a, b, w0, w1, s0, s1, sink = .35) => { for (let i = 0; i < n; i++) { const [x, z] = along(a + r() * (b - a), R2() * (w0 + r() * (w1 - w0))); addRock(x, z, s0 + r() * r() * s1, sink); } };
    line(120, S.slot - 6, S.slotEnd + 10, 0, 4.4, .13, .42, .4); line(170, S.beach, S.beach + 56, 0, 5.5, .34, .95); line(60, S.beach - 8, S.beach + 66, 6, 15, .8, 3, .4); line(120, S.fall, S.fall + 58, 0, 5, .26, .8); line(70, S.fall - 10, S.fall + 80, 5, 13, .7, 2.4, .4); line(70, S.stairs - 4, S.stairs + 40, 0, 5, .14, .3, .3); line(60, S.stairs - 20, S.stairs + 90, 5.5, 13, .5, 2, .4); line(90, S.shelf - 10, S.shelfEnd + 10, 4.6, 11, .3, 1.6, .4); line(40, S.wash - 6, S.wash + 60, 0, 5, .15, .3); line(60, S.gully - 10, S.gully + 70, 2.8, 9, .2, 1.1, .4); line(50, S.slab, S.slabEnd, 0, 9, .12, .36, .4);
    for (const l of spurs) for (let i = 0; i < 50; i++) { const p = l[(4 + r() * (l.length - 10)) | 0], o = R2() * (r() < .3 ? r() * 2.4 : 3.4 + r() * 6), k = Math.abs(o) < 2.6 ? .15 + r() * .28 : .4 + r() * r() * 1.6; addRock(p.x - p.tz * o, p.z + p.tx * o, k, .4); }
    for (const [X, Z, R] of BUTTES) for (let i = 0; i < 26; i++) { const a = r() * 6.283, q = R * (1.05 + r() * 1.1), x = X + Math.cos(a) * q, z = Z + Math.sin(a) * q; if (trailDist(x, z) > 5 && Math.max(Math.abs(x), Math.abs(z)) < HALF - 14 && xD[id(x, z)] > 4.4 && slopeAt(x, z) < .9) addRock(x, z, .4 + r() ** 2 * 2.8, .4); }
    for (let i = 0; i < 420; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20); if (trailDist(x, z) < 4.8 || xD[id(x, z)] < 4.4 || sandSea(x, z) > .3) continue; addRock(x, z, .25 + r() ** 3 * 3, .4); }
    plant(r, (x, z, h, c) => .07 * ss(.3, .9, c) * (1 - sandSea(x, z)) * (x > -40 && x < 96 && z > -190 && z < -124 ? 0 : 1)); for (const t of trees) { t.s *= .24 + .1 * t.t; t.w = 1.9; t.r *= .5; }
    const arch = (x, z, yaw, w, h, t, seed) => { const c = Math.cos(yaw), q = Math.sin(yaw), f = [[-1], [1]].map(([k]) => [x + c * k * w, z - q * k * w]), y = Math.min(...f.map(p => sample(H, ...p))) - 1.2; arches.push({ x, y, z, yaw, w, h, t, seed }); for (const [X, Z] of f) posts.push({ x: X, z: Z, y: y - 2, r: t * .95 }); };
    { const p = trailAt(S.gate); arch(p.x, p.z, Math.atan2(p.tx, p.tz), 9.5, 13, 2.7, 3); } { const p = spurs[0].at(-9); arch(p.x, p.z, Math.atan2(p.tx, p.tz), 8.5, 11, 2.3, 8); } { const p = trailAt(S.wash + 74); arch(p.x, p.z, Math.atan2(p.tx, p.tz), 11, 15, 3, 21); }
  } };
// ---------- fire mountain ----------
// a volcano: the trail crosses a lava lake, then winds two turns up the cone to the crater rim. Lava is painted into the third ground channel, which means ice elsewhere.
const FC = [45, 55], FL = 7, FLOWS = [[.55, 62, 214], [2.75, 62, 206], [-1.62, 62, 216]], RIM = 53;
const spiral = a => { const k = (a + 50) / 360, r = Math.max(RIM, 236 - 100 * k), q = a * Math.PI / 180, w = r > 95 ? noise(a / 34, 4) * 13 * ss(95, 130, r) : 0; return [FC[0] + Math.cos(q) * (r + w), FC[1] + Math.sin(q) * (r + w)]; };
const lakeE = (x, z) => Math.hypot((x - 35) / 1.9, z + 189) - 40 + noise(x / 17, z / 17) * 6 + noise(x / 5, z / 5) * 1.4;
function flowOf(x, z) { // how far from the middle of the nearest lava stream, in widths
  const X = x - FC[0], Z = z - FC[1], r = Math.hypot(X, Z); if (r < 60 || r > 222) return 9; const a = Math.atan2(Z, X); let b = 9; for (const [a0, r0, r1] of FLOWS) { let q = a - a0 - noise(r / 46, a0 * 7) * .42 - noise(x / 15, z / 15) * .07; q = Math.atan2(Math.sin(q), Math.cos(q)); const w = (2 + r * .014 + noise(r / 9, a0) * 1.2) * ss(r0 - 4, r0 + 6, r) * (1 - .8 * ss(r1 - 26, r1, r)); if (w > .2) b = Math.min(b, Math.abs(q) * r / w); } return b;
}
function fireLand(x, z) {
  const X = x - FC[0], Z = z - FC[1], r0 = Math.hypot(X, Z), r = r0 + noise(x / 60, z / 60) * 9 * ss(70, 130, r0), up = clamp((250 - r) / 195, 0, 1); let h = 10 + 108 * up ** 1.55 + fbm(x / 60 + 5, z / 60, 4) * lerp(4.5, 2, up);
  if (r0 > 1) { const A = Math.atan2(Z, X) + noise(x / 34 + 9, z / 34) * .3 + noise(x / 13, z / 13 + 4) * .07, ca = Math.cos(A), sa = Math.sin(A), g = Math.abs(noise(ca * 3.6 + 3, sa * 3.6 + r0 / 150) + noise(ca * 9, sa * 9 + 8 + r0 / 70) * .4 + noise(x / 18, z / 18) * .22); h += (Math.min(1, g * 3.4) - .72) * 7.5 * ss(64, 100, r0) * (1 - ss(180, 236, r0)); }
  if (r0 < 62) h = lerp(118 - 32, Math.min(h, 118 + noise(X / 9, Z / 9) * 1.2), ss(30, 47, r0 + noise(x / 6, z / 6) * 2)); // crater
  const cone = (cx, cz, R, H, k) => { const d = Math.hypot(x - cx, z - cz) + noise(x / 14, z / 14) * 3; if (d < R) h += H * (d > k ? (R - d) / (R - k) : .55 + .45 * d / k); }; cone(-192, 112, 58, 34, 11); cone(-222, -70, 46, 24, 8); cone(236, 226, 50, 30, 9); cone(-120, 246, 44, 24, 8); cone(250, -236, 48, 34, 9);
  const f = flowOf(x, z); if (f < 3) h += .9 * Math.exp(-((f - 1.5) ** 2) * 5) - 1.1 * (1 - ss(.9, 1.3, f)); const e = lakeE(x, z); if (e < 26) h = lerp(FL, h, ss(-1.5, 24, e)); return h;
}
MAPS.fire = { name: 'Fire Mountain', hard: true, note: '2.2 km up a live volcano: a stone causeway across a lava lake, deep black ash, streams of lava beside the road and two turns around the cone to the crater rim. Stay off anything that glows. Most beautiful at Night.', level: -50, plane: [0, 0, 1, 1], tint: [0, 0, 0], clear: 1, wet: () => false, air: [.62, .52, .5], haze: .8, dust: [.17, .155, .15], burnt: true, contour: 8, vent: [FC[0], 88, FC[1]],
  trail: [[-240, -240], [-205, -205], [-160, -216], [-115, -196], [-75, -181], [-45, -190], [0, -193], [40, -185], [80, -193], [118, -188], [158, -170], [190, -140], ...Array.from({ length: 48 }, (_, i) => spiral(-40 + i * 15))],
  spurs: [[spiral(178), [-152, 60], [-178, 82], [-192, 110]], [[-75, -181], [-66, -152], [-34, -134], [12, -134]]],
  base: (x, z) => fireLand(x, z) + pull(x, z), far: (x, z) => 30 + 200 * Math.pow(1 - Math.abs(fbm(x / 520, z / 520, 5)) * 1.75, 2) * ss(-.3, .4, noise(x / 1300 + 5, z / 1300)),
  profile() {
    pullG = null; const raw = trail.map(p => fireLand(p.x, p.z)), y = soften(raw, 6, 2).map((h, i) => { const p = trail[i], k = p.z < -160 && p.s < 700 ? 1 - ss(0, 10, lakeE(p.x, p.z)) : 0; return lerp(h, FL + 1.15 + noise(p.x / 14, 7) * .35, k); });
    for (let i = 1; i < y.length; i++) y[i] = clamp(y[i], y[i - 1] - .5, y[i - 1] + .56); for (let i = y.length - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - .56, y[i + 1] + .5); const o = soften(y, 2, 1); trail.forEach((p, i) => p.y = o[i]);
    for (const sp of spurs) { const at = trail.reduce((a, p) => Math.hypot(p.x - sp[0].x, p.z - sp[0].z) < Math.hypot(a.x - sp[0].x, a.z - sp[0].z) ? p : a), q = soften(sp.map(p => fireLand(p.x, p.z)), 5, 2); q[0] = at.y; for (let i = 1; i < q.length; i++) q[i] = clamp(q[i], q[i - 1] - .6, q[i - 1] + .6); sp.forEach((p, i) => p.y = q[i]); }
    meet(fireLand); },
  features: () => { const a = q => nearestS(...spiral(q)); return { logs: nearestS(-214, -213), gully: nearestS(-150, -213), cause: nearestS(-40, -190), causeEnd: nearestS(112, -189), ash: a(-12), ashEnd: a(14), aa: a(62), stairs: a(196), slab: a(296), slabEnd: a(334), shelf: a(410), shelfEnd: a(470), wash: a(486), push: a(545), pushEnd: a(592), rim: a(612) }; },
  checkpoints: () => [
    { s: S.gully, name: 'Burnt forest', tip: 'Cracked ground and fallen trunks. Lock the diffs.' },
    { s: S.cause, name: 'Lava causeway', tip: 'Six metres of rock through a lake of fire. Touch the lava and the truck burns.' },
    { s: S.ash - 6, name: 'Black ash', tip: 'Softer than sand. Tyres to 1.0 bar and keep moving.' },
    { s: S.aa, name: 'Razor rock', tip: 'Young lava rock, sharp and uneven. Slowly, or it will cut a tyre.' },
    { s: S.stairs - 8, name: 'Lava steps', tip: 'Eight ledges of cooled lava. Low range, all locks on.' },
    { s: S.slab, name: 'Black glass', tip: 'Smooth and tilted to the drop. Steer uphill, brake early.' },
    { s: S.shelf, name: 'Cone road', tip: 'A narrow cut with fire below. Stay by the wall.' },
    { s: S.wash - 8, name: 'Broken road', tip: 'Three cuts across the road. Take them at an angle.' },
    { s: S.push, name: 'Last climb', tip: 'Steep, loose ash. Momentum, and the winch on F if it stops.' },
    { s: S.rim, name: 'Crater rim', tip: 'Fire on one side, a long fall on the other. Straight and slow.' },
    { s: TRAIL_LEN, name: 'Fire Crown', tip: 'You made it.' }],
  finds: () => { const end = (l, k) => { const p = l.at(k); return [p.x, p.z]; }, calm = l => l.reduce((a, q) => slopeAt(...q) < slopeAt(...a) ? q : a), on = s => calm([4.6, -4.6, 5.2, -5.2].map(o => along(s, o)));
    return [['fcone', 'Little cone', end(spurs[0], -2)], ['fbeach', 'Black beach', end(spurs[1], -2)], ['fisle', 'Lake of fire', on((S.cause + S.causeEnd) / 2)], ['fash', 'Ash field', on(S.ashEnd + 22)], ['fcrown', 'Fire Crown', along(TRAIL_LEN - 5, 3.2)]].map(([id, name, [x, z]]) => ({ id, name, x, z })); },
  cell(x, z, sd, d, s, ty, xd, xy) {
    const r0 = Math.hypot(x - FC[0], z - FC[1]), e = lakeE(x, z), dry = ss(1, 9, e) * ss(33, 42, r0), hot = 1 - ss(1, 1.4, flowOf(x, z)); let h = fireLand(x, z) + pull(x, z) * dry; h += dry * (1 - hot) * (noise(x / 3.1, z / 3.1) * .14 + Math.abs(noise(x / 5 + 7, z / 5)) * .7 * (1 - ss(70, 110, h)));
    if (xd < TRACK_R) { const w = 2.5 + noise(x / 8, z / 8) * .5; h = lerp(xy + noise(x / 2.1, z / 2.1) * .16 + noise(x / 5, z / 5) * .28, h, ss(w, w + 8, xd)); }
    if (d < TRACK_R) {
      const cause = on_(s, S.cause, S.causeEnd, 8, 8), ash = on_(s, S.ash, S.ashEnd, 10, 12), aa = on_(s, S.aa, S.aa + 62, 8, 12), slab = on_(s, S.slab, S.slabEnd, 10, 12), cliff = on_(s, S.shelf, S.shelfEnd, 14, 14), rim = ss(S.rim - 14, S.rim, s), stz = on_(s, S.stairs, S.stairs + 34, 3, 8), wob = noise(x / 11 + 40, z / 11), isle = Math.exp(-(((s - (S.cause + S.causeEnd) / 2) / 13) ** 2));
      if (cliff) h += cliff * (sd < 0 ? -ss(3, 12, d) * 7 : ss(3, 8, d) * 6) * (1 - ss(17, 33, d));
      const w0 = lerp(lerp(2.9, 2.2, Math.max(cliff, rim * .6)), 4.2, Math.max(aa, slab, stz * .6)) + cause * (.5 + isle * 4.5), w1 = w0 + lerp(lerp(8, 4.4, Math.max(cliff, rim)), 2, cause) + wob * 1.2 * (1 - cause * .7); let t = ss(w0, w1, d); if (s > TRAIL_LEN - 12) t = ss(4.5, 9, d);
      let g = ty + (noise(x / 2.3, z / 2.3) * .13 + noise(x / 6, z / 6) * .2) * (1 - slab * .7) + aa * noise(x / 3, z / 3) * .34 + aa * Math.abs(noise(x / 1.3, z / 1.3)) * .16; const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * .08 * (1 - stz) * (1 - cause) * (1 - slab);
      g += stairs(s + noise(x / 1.4, z / 1.4) * .35) + washout(s, clamp(sd, -7, 7)); const tw = on_(s, S.gully, S.gully + 40, 6, 8) + on_(s, S.wash + 34, S.wash + 58, 6, 8); if (tw) g += tw * .46 * Math.sin(s * 1.3) * Math.tanh(sd * 1.6);
      if (cause) for (const [o, a] of [[26, .3], [52, .42], [104, .36], [126, .42]]) g -= a * Math.exp(-(((s - S.cause - o + sd * .3) / 2) ** 2)); if (ash) g += ash * Math.sin(s * .3) * .7;
      if (cliff) g += cliff * clamp(sd, -6, 6) * .16; if (slab) g += slab * clamp(sd, -6, 6) * .21; h = lerp(g, h, t);
    }
    return h;
  },
  biomes() {
    const lava = new Float32Array(B * B);
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), main = Math.abs(tD[g]) <= xD[g], d = Math.min(Math.abs(tD[g]), xD[g]), s = tS[g], n = noise(x / 5, z / 5), n2 = noise(x / 17, z / 17 + 30), slope = slopeAt(x, z) / 2, h = H[g], r0 = Math.hypot(x - FC[0], z - FC[1]), in_ = (a, b) => main ? ss(a - 8, a, s) * (1 - ss(b, b + 10, s)) : 0;
      const isle = main ? Math.exp(-(((s - (S.cause + S.causeEnd) / 2) / 13) ** 2)) * 4.5 : 0, f = flowOf(x, z), keep = ss(3 + isle, 4.4 + isle, d + n * .5), l = Math.max((1 - ss(-.8, .8, lakeE(x, z))) * (1 - ss(FL + .15, FL + .6, h)), 1 - ss(.85, 1.15, f), r0 < 40 ? 1 - ss(86.3, 87, h) : 0) * keep;
      const crack = (1 - ss(.0, .035, Math.abs(noise(x / 9 + 3, z / 9) + noise(x / 3, z / 3) * .2))) * Math.max(main ? on_(s, S.gully - 20, S.cause, 10, 10) * (1 - ss(16, 30, d)) * ss(2.2, 3.6, d) : 0, ss(1, 1.5, f) * (1 - ss(2, 3.4, f)) * keep * .9) * .42; lava[j * B + i] = Math.max(l, crack * .6);
      const on = 1 - ss(2.2, 4.4, d + n * .9), ash = Math.max(in_(S.ash, S.ashEnd) * (1 - ss(9, 22, d)), in_(S.push, S.pushEnd) * (1 - ss(8, 20, d)), ss(66, 100, h + n2 * 14) * (1 - on) * (1 - ss(.75, 1.05, slope)) * .8, ss(.1, .4, n2) * (1 - on) * .6 * (1 - ss(.4, .7, slope))) * (1 - l), stone = clamp(Math.max(ss(.6, .95, slope + n * .08), in_(S.aa, S.aa + 62) * (1 - ss(9, 18, d)), in_(S.slab, S.slabEnd) * (1 - ss(8, 16, d)), in_(S.stairs, S.stairs + 34) * (1 - ss(8, 14, d)), in_(S.cause, S.causeEnd) * .7 * (1 - ss(5, 12, d)), .45 * (1 - on)), 0, 1) * (1 - ash) * (1 - l);
      bio[k] = 0; bio[k + 1] = on * (1 - ash) * (1 - stone * .6) * 255; bio[k + 2] = 0; bio[k + 3] = stone * 255; bio2[k] = ash * 255; bio2[k + 1] = 0; bio2[k + 2] = Math.max(l, crack) * 255; bio2[k + 3] = 0; light[k] = light[k + 1] = 255; light[k + 2] = 0;
    }
    // light thrown on everything near the lava, kept in the fourth light channel
    const M = 256, q = B / M; let a = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let s = 0; for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) s += lava[(j * q + v) * B + i * q + u]; a[j * M + i] = s / (q * q); }
    const blur = (A, R) => { for (const [du, dv] of [[1, 0], [0, 1]]) { const o = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let s = 0; for (let k = -R; k <= R; k++) s += A[clamp(j + dv * k, 0, M - 1) * M + clamp(i + du * k, 0, M - 1)]; o[j * M + i] = s / (2 * R + 1); } A = o; } return A; }; const b1 = blur(blur(a, 1), 2), b2 = blur(blur(a, 4), 4);
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const fx = clamp(i / q - .4, 0, M - 1.01), fz = clamp(j / q - .4, 0, M - 1.01), u = fx | 0, v = fz | 0, g = fx - u, t = fz - v, k = v * M + u, at = A => lerp(lerp(A[k], A[k + 1], g), lerp(A[k + M], A[k + M + 1], g), t); light[(j * B + i) * 4 + 3] = 255 * clamp(at(b1) * .75 + at(b2) * 1.1, 0, 1); } },
  scatter() {
    const r = rng(666), addRock = rockAdder(r), R2 = () => r() < .5 ? -1 : 1, hot = (x, z) => bio2At(x, z, 2) > .3, line = (n, a, b, w0, w1, s0, s1, sink = .35) => { for (let i = 0; i < n; i++) { const [x, z] = along(a + r() * (b - a), R2() * (w0 + r() * (w1 - w0))); if (!hot(x, z)) addRock(x, z, s0 + r() * r() * s1, sink); } };
    line(130, S.cause, S.causeEnd, 0, 3, .12, .34, .45); line(90, S.cause, S.causeEnd, 3.1, 4.6, .4, .8, .3); line(230, S.aa, S.aa + 62, 0, 6, .24, .82); line(60, S.aa - 8, S.aa + 74, 6, 15, .6, 2.6, .4); line(70, S.stairs - 4, S.stairs + 40, 0, 5, .14, .34, .3); line(80, S.slab, S.slabEnd, 0, 9, .1, .3, .4); line(100, S.shelf - 10, S.shelfEnd + 10, 4.6, 11, .3, 1.6, .4); line(50, S.wash - 6, S.wash + 60, 0, 5, .15, .32); line(70, S.gully - 10, S.gully + 70, 2.8, 9, .2, 1.1, .4); line(70, S.rim - 10, TRAIL_LEN - 6, 3.4, 5.4, .25, .7, .35); line(120, S.ashEnd + 20, S.stairs - 10, 3, 10, .2, 1.4, .4);
    for (const l of spurs) for (let i = 0; i < 50; i++) { const p = l[(4 + r() * (l.length - 10)) | 0], o = R2() * (r() < .3 ? r() * 2.4 : 3.4 + r() * 6), k = Math.abs(o) < 2.6 ? .15 + r() * .3 : .4 + r() * r() * 1.6; addRock(p.x - p.tz * o, p.z + p.tx * o, k, .4); }
    for (let i = 0; i < 620; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20); if (trailDist(x, z) < 4.8 || xD[id(x, z)] < 4.4 || hot(x, z)) continue; addRock(x, z, .3 + r() ** 3 * 3.6, .4); }
    addLogs([[0, .28, .1], [7, .36, -.18], [15, .42, .2]]);
    plant(r, (x, z, h, c) => (.12 + .4 * c) * ss(205, 236, Math.hypot(x - FC[0], z - FC[1])) * (hot(x, z) || lakeE(x, z) < 6 ? 0 : 1)); for (const t of trees) t.s *= .72;
  } };
export const FINDS_TOTAL = 71; // on all maps together
// the swell: every fourth wave or so is a big one. The level is moved by the truck's own clock, so tests feel the same sea.
let surge = 0; export function tide(t) { const a = t * .72, big = .62 + .38 * Math.sin(t * .19 + 1), k = cur.swell * big; WATER = cur.level + k * (.4 * Math.sin(a) + .1 * Math.sin(a * 2.7 + 1)); surge = k * 1.9 * Math.cos(a); }
let xD = null, xY = null; // distance to the nearest side track and its height, only while a map is being made

// ---------- arrays ----------
export const H = new Float32Array(N * N), P = new Float32Array(N * N);
export const rockMask = new Uint8Array(N * N), dug = new Int16Array(N * N);
export const ctrl = new Uint8Array(N * N * 4);            // normal x, normal z, tyre track, wetness
export const bio = new Uint8Array(B * B * 4);             // leaf litter, trail dirt, mud, gravel
export const bio2 = new Uint8Array(B * B * 4);            // sand, snow, ice, river stones
export const light = new Uint8Array(B * B * 4);           // sun visibility, sky occlusion, grass density
export const rocks = [], trees = [], logs = [];
const TRACK_R = 34;
let tD = new Float32Array(N * N).fill(999), tS = new Float32Array(N * N);

const chan = new MessageChannel(), q = []; chan.port1.onmessage = () => q.shift()?.();
export const breathe = () => new Promise(r => { q.push(r); chan.port2.postMessage(0); });

Object.assign(MAPS, wild({ noise, fbm, clamp, lerp, ss, rng, trail, spurs, soften, nearestS, trailAt, along: (...a) => along(...a), meet, pull, slopeAt: (...a) => slopeAt(...a), sample, rockAdder: r => rockAdder(r), plant, posts, arches, falls, rocks, trees, H, P, rockMask, N, CELL, bio, bio2, light, tD, tS, id: (...a) => id(...a), B, HALF,
  S: () => S, len: () => TRAIL_LEN, level: () => WATER, surge: () => surge, side: g => xD ? xD[g] : 999, flat() { pullG = null; } }));

function valleyCell(x, z, sd, d, s, ty) {
      let h = valleyHeight(x, z);
      const cw = canyonZone(x, z);
      if (cw > 0) h += noise(x / 9, z / 9) * 1.4 * cw;
      h += noise(x / 3.1, z / 3.1) * .1;
      if (d < TRACK_R) {
        
        const wob = noise(x / 11 + 40, z / 11), w0 = lerp(2.7, 6.2 + wob * 2.6, cw), w1 = lerp(12, 13.5 + wob * 4 + noise(x / 4, z / 4) * 1.6, cw);
        let t = ss(w0, w1, d);
        if (cw > .3) { const st = t * 4; t = lerp(t, (Math.floor(st) + ss(.25, .8, st - Math.floor(st))) / 4, cw * .75); }  // rock shelves
        let g = ty + noise(x / 2.3, z / 2.3) * .09 + noise(x / 6, z / 6) * .16;
        const inm = ss(S.mud - 45, S.mud - 10, s) * (1 - ss(S.mudEnd - 10, S.mudEnd + 15, s));
        const ru = (d - .88) / .3; g -= Math.exp(-ru * ru) * lerp(.09, .2, inm);
        const tw = ss(-14, -8, s - S.twist) * (1 - ss(16, 24, s - S.twist));
        if (tw > 0) g += tw * .47 * Math.sin(s * 1.32) * Math.tanh(sd * 1.6);
        g += ledge(s + noise(x / 1.4, z / 1.4) * .3);
        const cb = ss(-22, -8, s - S.camber) * (1 - ss(26, 44, s - S.camber));
        if (cb > 0) g += cb * clamp(sd, -6, 6) * .3;
        if (s > TRAIL_LEN - 14) t = ss(9, 20, d);
        h = lerp(g, h, t);
      }
      return h;
}

export async function generate(progress, name = 'valley') {
  cur = MAPS[name]; MAP = name; WATER = cur.level; tD.fill(999); tS.fill(0); dug.fill(0); rockMask.fill(0); ctrl.fill(0); bio2.fill(0); rocks.length = trees.length = logs.length = posts.length = arches.length = falls.length = 0; surge = 0; layTrail(cur.trail);
  // signed distance to the trail
  for (let i = 0; i < trail.length - 1; i++) {
    const a = trail[i], b = trail[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, l = Math.sqrt(l2);
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - TRACK_R + HALF) / CELL)), x1 = Math.min(N - 1, Math.ceil((Math.max(a.x, b.x) + TRACK_R + HALF) / CELL));
    const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - TRACK_R + HALF) / CELL)), z1 = Math.min(N - 1, Math.ceil((Math.max(a.z, b.z) + TRACK_R + HALF) / CELL));
    for (let j = z0; j <= z1; j++) for (let k = x0, id = j * N + x0; k <= x1; k++, id++) {
      const px = k * CELL - HALF - a.x, pz = j * CELL - HALF - a.z, t = clamp((px * dx + pz * dz) / l2, 0, 1), qx = px - dx * t, qz = pz - dz * t, d = Math.sqrt(qx * qx + qz * qz);
      if (d < Math.abs(tD[id])) { tD[id] = (dx * pz - dz * px) > 0 ? d : -d; tS[id] = a.s + t * l; }
    }
    if (i % 50 === 0) { progress(.02 + .16 * i / trail.length, 'Cutting the trail'); await breathe(); }
  }
  xD = xY = null; if (spurs.length) { xD = new Float32Array(N * N).fill(999); xY = new Float32Array(N * N); for (const l of spurs) for (let i = 0; i < l.length - 1; i++) { const a = l[i], b = l[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, c = v => clamp(Math.floor((v + HALF) / CELL), 0, N - 1);
    for (let j = c(Math.min(a.z, b.z) - 15), j1 = c(Math.max(a.z, b.z) + 15); j <= j1; j++) for (let k = c(Math.min(a.x, b.x) - 15), k1 = c(Math.max(a.x, b.x) + 15); k <= k1; k++) { const px = k * CELL - HALF - a.x, pz = j * CELL - HALF - a.z, t = clamp((px * dx + pz * dz) / l2, 0, 1), d = Math.hypot(px - dx * t, pz - dz * t), id = j * N + k; if (d < xD[id]) { xD[id] = d; xY[id] = lerp(a.y, b.y, t); } } } }
  // heights
  for (let j = 0; j < N; j++) {
    const z = j * CELL - HALF;
    for (let i = 0; i < N; i++) {
      const id = j * N + i, sd = tD[id], q = tS[id] / 2, k = Math.min(trail.length - 2, q | 0);
      H[id] = P[id] = cur.cell(i * CELL - HALF, z, sd, Math.abs(sd), tS[id], lerp(trail[k].y, trail[k + 1].y, q - k), xD ? xD[id] : 999, xD ? xY[id] : 0);
    }
    if ((j & 63) === 0) { progress(.18 + .42 * j / N, 'Raising hills and canyon'); await breathe(); }
  }
  progress(.6, 'Placing rocks and trees'); await breathe();
  cur.biomes(); await breathe();
  cur.scatter(); finds.length = 0; if (cur.finds) finds.push(...cur.finds(S));
  await breathe();
  normals(0, 0, N, N); xD = xY = null; // 33 MB of work space
  progress(.7, 'Placing rocks and trees'); await breathe();
}

const id = (x, z) => clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1);
export const trailDist = (x, z) => Math.abs(tD[id(x, z)]);
export function sample(A, x, z) {
  let fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
  fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx; fz = fz < 0 ? 0 : fz > N - 1.001 ? N - 1.001 : fz;
  const i = fx | 0, j = fz | 0; fx -= i; fz -= j; const k = j * N + i;
  const a = A[k] + (A[k + 1] - A[k]) * fx, b = A[k + N] + (A[k + N + 1] - A[k + N]) * fx;
  return a + (b - a) * fz;
}
export const isRock = (x, z) => rockMask[id(x, z)] > 0;
export function bioAt(x, z, c) { const i = clamp(((x + HALF) / (2 * HALF) * B) | 0, 0, B - 1), j = clamp(((z + HALF) / (2 * HALF) * B) | 0, 0, B - 1); return bio[(j * B + i) * 4 + c] / 255; }
export function bio2At(x, z, c) { const i = clamp(((x + HALF) / (2 * HALF) * B) | 0, 0, B - 1), j = clamp(((z + HALF) / (2 * HALF) * B) | 0, 0, B - 1); return bio2[(j * B + i) * 4 + c] / 255; }

function valleyBiomes() {
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), d = Math.abs(tD[g]);
    const h = H[g], m = mudZone(x, z), c = canyonZone(x, z), n = noise(x / 5, z / 5), slope = Math.hypot(sample(H, x + 1, z) - sample(H, x - 1, z), sample(H, x, z + 1) - sample(H, x, z - 1)) / 2;
    const mud = clamp(m * 1.5 * (1 - ss(2.9, 4.1, h + n * .5)), 0, 1);
    const tr = (1 - ss(2.1, 4.2, d + n * .9)) * (1 - mud);
    const gravel = clamp(c * 1.4 * (1 - tr * .4), 0, 1) * (1 - mud) + ss(38, 50, h + n * 4) * .8 * (1 - tr);
    const litter = forestZone(x, z) * ss(-.25, .35, noise(x / 17, z / 17 + 30) + .1) * (1 - tr) * (1 - mud);
    bio[k] = litter * 255; bio[k + 1] = tr * 255; bio[k + 2] = mud * 255; bio[k + 3] = clamp(gravel, 0, 1) * 255;
    light[k] = 255; light[k + 1] = 255;
    light[k + 2] = 255 * clamp((1 - tr * 1.3) * (1 - mud * 1.25) * (1 - clamp(gravel * 1.3, 0, 1)) * (1 - ss(.5, .85, slope)) * (.45 + .55 * ss(-.3, .25, n + noise(x / 14, z / 14))), 0, 1); light[k + 3] = 255;
  }
}

const slopeAt = (x, z) => Math.hypot(sample(H, x + 1, z) - sample(H, x - 1, z), sample(H, x, z + 1) - sample(H, x, z - 1));
const rockAdder = r => (x, z, size, sink = .3) => { if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 12 || slopeAt(x, z) > 1.7) return; rocks.push({ x, z, y: sample(H, x, z) - size * sink * .6, sx: size * (.8 + r() * .5), sy: size * (.55 + r() * .4), sz: size * (.8 + r() * .5), ry: r() * 6.28, rx: (r() - .5) * .5, v: (r() * 4) | 0, t: r() }); };
const along = (s, off) => { const p = trailAt(s); return [p.x - p.tz * off, p.z + p.tx * off]; };
const addLogs = l => { for (const [o, rad, yaw] of l) { const p = trailAt(S.logs + o), len = 6.4; logs.push({ x: p.x, z: p.z, y: sample(H, p.x, p.z) + rad * .55, r: rad, len, yaw: Math.atan2(-p.tx, -p.tz) + Math.PI / 2 + yaw }); } };
function plant(r, density) {
  const step = 5.6;
  for (let gz = -HALF + 6; gz < HALF - 6; gz += step) for (let gx = -HALF + 6; gx < HALF - 6; gx += step) {
    const x = gx + (r() - .5) * step * .95, z = gz + (r() - .5) * step * .95, a = r(), b = r(), v = r();
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 5 || trailDist(x, z) < 4.6 + b * 2 || xD && xD[id(x, z)] < 4.2 + b * 2 || Math.hypot(x - trail[3].x, z - trail[3].z) < 15) continue;
    const h = sample(H, x, z); if (slopeAt(x, z) / 2 > .85 || h < WATER + 1 || a > density(x, z, h, ss(-.35, .4, noise(x / 26, z / 26)))) continue;
    const big = .55 + b * .75; trees.push({ x, z, y: h - .12, s: big, ry: v * 6.28, v: (v * 97 | 0) % 3, r: .2 * big, t: b });
  }
}
function frontierBiomes() {
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), d = Math.abs(tD[g]), s = tS[g], n = noise(x / 5, z / 5), slope = slopeAt(x, z) / 2, pd = pondDist(x, z);
    const rv = 1 - ss(10, 15, riverDist(x, z) + n * 2), sand = Math.max(duneZone(x, z) * (1 - rv), (1 - ss(14, 21, riverDist(x, z) + n * 3)) * (1 - rv) * .7), zone = snowZone(x, z), on = 1 - ss(2.2, 4.2, d + n * .9);
    const shelf = ss(-4, 6, s - S.shelf) * (1 - ss(50, 60, s - S.shelf)) * on, ice = Math.max(1 - ss(22, 26, pd), shelf * ss(.02, .2, noise(x / 9 + 4, z / 9)), zone * on * ss(.3, .45, noise(x / 11 + 20, z / 11)) * .9);
    const snow = zone * lerp(1, .5 + .5 * ss(.02, .28, noise(x / 15, z / 15 + 50)), on) * (1 - ss(.75, 1.15, slope) * (1 - on)) * (1 - ice);
    const stone = Math.max(ss(-14, 0, s - S.stairs) * (1 - ss(40, 60, s - S.stairs)), ss(-10, 0, s - S.wash) * (1 - ss(26, 40, s - S.wash)) * .6) * (1 - ss(9, 20, d)) * (1 - zone);
    const free = (1 - sand) * (1 - rv) * (1 - clamp(zone * 1.4, 0, 1)), tr = on * free * (1 - stone * .6), litter = ss(-.25, .35, noise(x / 17, z / 17 + 30) + .1) * (1 - tr) * free * (1 - stone);
    bio[k] = litter * 255; bio[k + 1] = tr * 255; bio[k + 2] = 0; bio[k + 3] = clamp(Math.max(stone, rv), 0, 1) * 255; bio2[k] = sand * 255; bio2[k + 1] = snow * 255; bio2[k + 2] = ice * 255; bio2[k + 3] = rv * 255;
    light[k] = light[k + 1] = light[k + 3] = 255; light[k + 2] = 255 * clamp((1 - tr * 1.3) * free * free * (1 - stone * 1.2) * (1 - ss(.5, .85, slope)) * (.45 + .55 * ss(-.3, .25, n + noise(x / 14, z / 14))), 0, 1);
  }
}
function frontierScatter() {
  const r = rng(404), addRock = rockAdder(r), R2 = () => r() < .5 ? -1 : 1;
  for (let i = 0; i < 300; i++) { const [x, z] = along(S.bed - 6 + r() * (S.bedEnd - S.bed + 14), (r() * 2 - 1) * 7); addRock(x, z, .16 + r() * r() * .5, .4); }
  for (let i = 0; i < 70; i++) { const [x, z] = along(S.ford - 14 + r() * 28, (r() * 2 - 1) * 7); addRock(x, z, .14 + r() * .26, .4); }
  for (let i = 0; i < 260; i++) { const x = (r() * 2 - 1) * (HALF - 16), z = rz(x) + R2() * (3 + r() * 14); if (trailDist(x, z) > 5) addRock(x, z, .4 + r() ** 2 * 2.2, .35); }
  for (let i = 0; i < 80; i++) { const [x, z] = along(S.stairs - 4 + r() * 46, (r() * 2 - 1) * 5); addRock(x, z, .14 + r() * .34, .3); }
  for (let i = 0; i < 130; i++) { const [x, z] = along(S.stairs - 14 + r() * 120, R2() * (5.6 + r() * 8)); addRock(x, z, .6 + r() * r() * 2.4, .4); }
  for (let i = 0; i < 40; i++) { const [x, z] = along(S.wash - 4 + r() * 34, (r() * 2 - 1) * 5); addRock(x, z, .16 + r() * .3, .35); }
  for (let i = 0; i < 90; i++) { const [x, z] = along(S.shelf - 10 + r() * 130, R2() * (5 + r() * 7)); addRock(x, z, .5 + r() * r() * 2, .4); }
  for (let i = 0; i < 520; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20); if (trailDist(x, z) < 4.8 || pondDist(x, z) < 30 || r() < duneZone(x, z) * .93) continue; addRock(x, z, .3 + r() ** 3 * 3, .4); }
  addLogs([[0, .24, .12], [7, .3, -.2], [14.5, .34, .18]]);
  plant(r, (x, z, h, c) => lerp(.3 + .5 * c, .08 + .3 * c, snowZone(x, z)) * (1 - duneZone(x, z)) * ss(16, 24, riverDist(x, z)) * (pondDist(x, z) < 33 ? 0 : 1) * (1 - ss(62, 76, h) * .8));
}
function rangeBiomes() {
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), d = Math.min(Math.abs(tD[g]), xD[g]), main = Math.abs(tD[g]) <= xD[g], s = tS[g], n = noise(x / 5, z / 5), n2 = noise(x / 17, z / 17 + 30), slope = slopeAt(x, z) / 2, h = H[g];
    const lk = Math.hypot(x + 105, z + 205) + noise(x / 14, z / 14) * 5, shore = 1 - ss(46, 60, lk + n * 3), in_ = (a, b) => main ? ss(a - 8, a, s) * (1 - ss(b, b + 10, s)) : 0, on = 1 - ss(2.2, 4.4, d + n * .9);
    const mud = clamp(in_(S.bog, S.bogEnd) * (1 - ss(4.5, 8.5, d + n * 1.5)) * 1.1, 0, 1), snow0 = ss(112, 130, h + n2 * 12), ridge = in_(S.ridge, S.ridgeEnd), ice = snow0 * on * Math.max(ridge * ss(.0, .2, noise(x / 8 + 4, z / 8)), ss(.32, .46, noise(x / 11 + 20, z / 11)) * .9);
    const snow = snow0 * lerp(1, .55 + .45 * ss(.02, .28, noise(x / 15, z / 15 + 50)), on) * (1 - ss(.8, 1.2, slope) * (1 - on)) * (1 - ice);
    const cliff = ss(.62, .95, slope + n * .08), stone = clamp(Math.max(cliff, shore * .9, ss(58, 100, h + n2 * 16) * .75 * (1 - on * .5), in_(S.stairs, S.stairs + 34) * (1 - ss(8, 16, d)), in_(S.chute, S.chute + 56) * (1 - ss(9, 18, d)), in_(S.scree, S.scree + 70) * (1 - ss(12, 24, d))), 0, 1) * (1 - mud) * (1 - snow0 * (1 - cliff));
    const free = (1 - mud) * (1 - snow0), tr = on * free * (1 - stone * .55), litter = ss(-.25, .35, n2 + .1) * (1 - tr) * free * (1 - stone) * (1 - ss(50, 80, h));
    bio[k] = litter * 255; bio[k + 1] = tr * 255; bio[k + 2] = mud * 255; bio[k + 3] = stone * 255; bio2[k] = 0; bio2[k + 1] = snow * 255; bio2[k + 2] = ice * 255; bio2[k + 3] = shore * 255;
    light[k] = light[k + 1] = light[k + 3] = 255; light[k + 2] = 255 * clamp((1 - tr * 1.3) * free * (1 - stone * 1.2) * (1 - ss(.5, .85, slope)) * (.45 + .55 * ss(-.3, .25, n + noise(x / 14, z / 14))), 0, 1);
  }
}
function lakeBiomes() {
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const x = (i + .5) / B * 2 * HALF - HALF, z = (j + .5) / B * 2 * HALF - HALF, k = (j * B + i) * 4, g = id(x, z), d = Math.min(Math.abs(tD[g]), xD[g]), main = Math.abs(tD[g]) <= xD[g], s = tS[g], n = noise(x / 5, z / 5), n2 = noise(x / 17, z / 17 + 30), slope = slopeAt(x, z) / 2, h = H[g];
    const beach = 1 - ss(8, 17, shoreR(x, z) + n * 4), in_ = (a, b) => main ? ss(a - 8, a, s) * (1 - ss(b, b + 10, s)) : 0, on = 1 - ss(2.2, 4.4, d + n * .9);
    const mud = clamp(in_(S.bog, S.bogEnd) * (1 - ss(4.5, 9, d + n * 1.5)) * 1.1, 0, 1), snow0 = ss(104, 124, h + n2 * 12), icy = in_(S.shelf, S.shelfEnd) + in_(S.ridge, S.ridgeEnd), ice = snow0 * on * Math.max(clamp(icy, 0, 1) * ss(.06, .24, noise(x / 8 + 4, z / 8)), ss(.32, .46, noise(x / 11 + 20, z / 11)) * .9) * (s > S.ridge - 20 ? 1 - .62 * ss(.09, .12, slope) : 1);
    const snow = snow0 * lerp(1, .55 + .45 * ss(.02, .28, noise(x / 15, z / 15 + 50)), on) * (1 - ss(.8, 1.2, slope) * (1 - on)) * (1 - ice);
    const cliff = ss(.62, .95, slope + n * .08), stone = clamp(Math.max(cliff, beach * .9, ss(56, 96, h + n2 * 16) * .75 * (1 - on * .5), in_(S.stairs, S.stairs + 34) * (1 - ss(8, 16, d)), in_(S.slab, S.slabEnd) * (1 - ss(8, 16, d)), in_(S.plunge, S.plungeEnd) * .7 * (1 - ss(6, 14, d))), 0, 1) * (1 - mud) * (1 - snow0 * (1 - cliff));
    const free = (1 - mud) * (1 - snow0), tr = on * free * (1 - stone * .55), litter = ss(-.25, .35, n2 + .1) * (1 - tr) * free * (1 - stone) * (1 - ss(50, 80, h));
    bio[k] = litter * 255; bio[k + 1] = tr * 255; bio[k + 2] = mud * 255; bio[k + 3] = stone * 255; bio2[k] = 0; bio2[k + 1] = snow * 255; bio2[k + 2] = ice * 255; bio2[k + 3] = beach * (1 - mud) * 255;
    light[k] = light[k + 1] = light[k + 3] = 255; light[k + 2] = 255 * clamp((1 - tr * 1.3) * free * (1 - stone * 1.2) * (1 - ss(.5, .85, slope)) * (.45 + .55 * ss(-.3, .25, n + noise(x / 14, z / 14))), 0, 1);
  }
}
function lakeScatter() {
  const r = rng(1313), addRock = rockAdder(r), R2 = () => r() < .5 ? -1 : 1, line = (n, a, b, w0, w1, s0, s1, sink = .35) => { for (let i = 0; i < n; i++) { const [x, z] = along(a + r() * (b - a), R2() * (w0 + r() * (w1 - w0))); addRock(x, z, s0 + r() * r() * s1, sink); } };
  line(130, S.shore - 6, S.shoreEnd + 8, 0, 6, .14, .4, .4); line(190, S.beach, S.beach + 62, 0, 5.5, .28, .85); line(70, S.beach - 8, S.beach + 72, 6, 14, .8, 2.6, .4); line(80, S.stairs - 4, S.stairs + 40, 0, 5, .14, .34, .3); line(60, S.stairs - 10, S.stairs + 90, 5.5, 13, .6, 2.2, .4);
  line(70, S.plunge, S.plungeEnd, 0, 4.5, .14, .34); line(60, S.plunge, S.plungeEnd, 4.5, 12, .5, 2, .4); line(120, S.cause + 4, S.causeEnd - 4, 0, 2.6, .12, .34, .45); line(70, S.cause, S.causeEnd, 3.2, 5.5, .4, .7, .3); // marker stones along both edges of the causeway
  line(40, S.wash - 4, S.wash + 34, 0, 5, .16, .3); line(110, S.slab, S.slabEnd, 0, 8, .12, .5, .4); line(60, S.ledge - 6, S.ledgeEnd, 4.5, 11, .4, 1.8, .4); line(110, S.shelf - 10, S.shelfEnd + 10, 5, 12, .5, 2, .4); line(60, S.ridge - 10, S.ridgeEnd + 20, 4.5, 10, .3, 1.2, .4);
  for (const l of spurs) for (let i = 0; i < 80; i++) { const p = l[(4 + r() * (l.length - 12)) | 0], o = R2() * (r() < .35 ? r() * 2.4 : 3.4 + r() * 6), k = Math.abs(o) < 2.6 ? .16 + r() * .32 : .4 + r() * r() * 1.8; addRock(p.x - p.tz * o, p.z + p.tx * o, k, .4); }
  for (let i = 0; i < 150; i++) { const a = r() * 6.283, q = 78 + (r() * 2 - .6) * 9, x = 5 + Math.cos(a) * q * 1.5, z = -15 + Math.sin(a) * q; if (trailDist(x, z) > 5 && xD[id(x, z)] > 4.4) addRock(x, z, .3 + r() ** 2 * 2.6, .35); }
  for (let i = 0; i < 620; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20), g = id(x, z); if (trailDist(x, z) < 4.8 || xD[g] < 4.4 || shoreR(x, z) < -6) continue; addRock(x, z, .3 + r() ** 3 * (H[g] > 60 ? 4.4 : 2.8), .4); }
  addLogs([[0, .28, .1], [7, .36, -.18], [15, .42, .2]]);
  plant(r, (x, z, h, c) => (.32 + .5 * c) * (1 - ss(66, 104, h + noise(x / 20, z / 20) * 14)) * (Math.hypot(x - 8, z + 12) < 14 ? .5 : ss(5, 13, shoreR(x, z))));
}
function rangeScatter() {
  const r = rng(909), addRock = rockAdder(r), R2 = () => r() < .5 ? -1 : 1, line = (n, a, b, w0, w1, s0, s1, sink = .35) => { for (let i = 0; i < n; i++) { const [x, z] = along(a + r() * (b - a), R2() * (w0 + r() * (w1 - w0))); addRock(x, z, s0 + r() * r() * s1, sink); } };
  line(70, S.ford - 24, S.ford + 40, 0, 7, .14, .3, .4); line(80, S.stairs - 4, S.stairs + 40, 0, 5, .14, .34, .3); line(170, S.chute, S.chute + 56, 0, 5.5, .28, .8); line(60, S.chute - 6, S.chute + 62, 6, 13, .8, 2.4, .4); line(240, S.scree - 4, S.scree + 76, 0, 11, .1, .26, .4);
  line(40, S.wash - 4, S.wash + 34, 0, 5, .16, .3); line(110, S.shelf - 10, S.shelfEnd + 10, 5, 12, .5, 2, .4); line(60, S.ridge - 10, S.ridgeEnd + 20, 4.5, 10, .3, 1.2, .4); line(90, S.scree + 90, S.chute - 10, 3, 9, .25, 1.2, .4);
  for (const l of spurs) for (let i = 0; i < 90; i++) { const p = l[(4 + r() * (l.length - 12)) | 0], o = R2() * (r() < .35 ? r() * 2.4 : 3.4 + r() * 6), k = Math.abs(o) < 2.6 ? .16 + r() * .32 : .4 + r() * r() * 1.8; addRock(p.x - p.tz * o, p.z + p.tx * o, k, .4); }
  for (let i = 0; i < 700; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20), g = id(x, z); if (trailDist(x, z) < 4.8 || xD[g] < 4.4) continue; addRock(x, z, .3 + r() ** 3 * (H[g] > 60 ? 4.4 : 2.8), .4); }
  addLogs([[0, .26, .1], [8, .32, -.18]]);
  plant(r, (x, z, h, c) => (.34 + .5 * c) * (1 - ss(62, 104, h + noise(x / 20, z / 20) * 14)) * ss(56, 66, Math.hypot(x + 105, z + 205)));
}
function valleyScatter() {
  const r = rng(77), addRock = rockAdder(r);
  // boulder garden: drivable rocks across the whole canyon floor
  for (let i = 0; i < 230; i++) { const [x, z] = along(S.boulders + r() * 60, (r() * 2 - 1) * 6); addRock(x, z, .3 + r() * r() * .95, .35); }
  for (let i = 0; i < 90; i++) { const [x, z] = along(S.mouth + r() * (S.camber - S.mouth), (r() * 2 - 1) * 5); addRock(x, z, .16 + r() * .3, .3); }
  // big ones along the canyon walls
  for (let i = 0; i < 170; i++) { const [x, z] = along(S.mouth - 10 + r() * (S.camber - S.mouth), (r() < .5 ? -1 : 1) * (6.2 + r() * 7)); addRock(x, z, .8 + r() * r() * 2.6, .4); }
  // loose rocks everywhere else
  for (let i = 0; i < 520; i++) { const x = (r() * 2 - 1) * (HALF - 20), z = (r() * 2 - 1) * (HALF - 20); if (trailDist(x, z) < 4.5 || mudZone(x, z) > .7) continue; addRock(x, z, .3 + r() ** 3 * 2.8, .4); }
  for (let i = 0; i < 60; i++) { const [x, z] = along(S.twist + r() * 340, (r() < .5 ? -1 : 1) * (2.6 + r() * 3)); addRock(x, z, .2 + r() * .4, .35); }
  addLogs([[0, .27, .1], [7, .34, -.15], [13, .4, .2], [16.5, .32, -.05], [26, .43, .3]]);
  plant(r, (x, z, h, clump) => lerp(.2 * clump, .5 + .4 * clump, forestZone(x, z)) * (1 - mudZone(x, z)) * (1 - canyonZone(x, z) * .85) * (1 - ss(40, 52, h) * .85));
}

// draw a mesh's top surface into P so tyres touch exactly what is on screen
export function stamp(pos, index, m, kind) {
  const e = m.elements, V = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); V[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12] + HALF) / CELL; V[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; V[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14] + HALF) / CELL; }
  const n = index ? index.count : pos.count;
  for (let t = 0; t < n; t += 3) {
    const a = (index ? index.getX(t) : t) * 3, b = (index ? index.getX(t + 1) : t + 1) * 3, c = (index ? index.getX(t + 2) : t + 2) * 3;
    const ax = V[a], az = V[a + 2], bx = V[b], bz = V[b + 2], cx = V[c], cz = V[c + 2], den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-7) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx))), z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), z1 = Math.min(N - 1, Math.floor(Math.max(az, bz, cz)));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / den, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / den, w = 1 - u - v;
      if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
      const y = u * V[a + 1] + v * V[b + 1] + w * V[c + 1], k = j * N + i;
      if (y > P[k]) { P[k] = y; if (y > H[k] + .03) rockMask[k] = kind; }
    }
  }
}

export function normals(x0, z0, x1, z1) {
  x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(N, x1); z1 = Math.min(N, z1);
  for (let j = z0; j < z1; j++) { const u = Math.max(0, j - 1) * N, d = Math.min(N - 1, j + 1) * N;
    for (let i = x0; i < x1; i++) { const l = i ? i - 1 : 0, r = i < N - 1 ? i + 1 : i, k = (j * N + i) * 4;
      const nx = (H[j * N + l] - H[j * N + r]) / (2 * CELL), nz = (H[u + i] - H[d + i]) / (2 * CELL), q = 1 / Math.sqrt(1 + nx * nx + nz * nz);
      ctrl[k] = 127.5 + nx * q * 127.5; ctrl[k + 1] = 127.5 + nz * q * 127.5; } }
}

// sun visibility by marching the heightfield, sky occlusion from canopy and hollows
export function bakeLight(sx, sy, sz) {
  const L = Math.hypot(sx, sz), dx = sx / L, dz = sz / L, ty = sy / L, M = 512, sun = new Float32Array(M * M), c = 2 * HALF / M;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = (i + .5) * c - HALF, z = (j + .5) * c - HALF, h = sample(P, x, z) + .5; let v = 1;
    for (let t = 2.5; t < 150; t *= 1.22) { const X = x + dx * t, Z = z + dz * t; if (Math.abs(X) > HALF || Math.abs(Z) > HALF) break; const over = (h + ty * t - sample(H, X, Z)) / (t * .05 + .4); if (over < v) { v = over; if (v <= 0) { v = 0; break; } } }
    sun[j * M + i] = v < 0 ? 0 : v;
  }
  const at = (A, i, j) => A[clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)];
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const fx = i / 2 - .25, fz = j / 2 - .25, a = Math.floor(fx), b = Math.floor(fz), u = fx - a, v = fz - b;
    light[(j * B + i) * 4] = 255 * lerp(lerp(at(sun, a, b), at(sun, a + 1, b), u), lerp(at(sun, a, b + 1), at(sun, a + 1, b + 1), u), v); }
}
export function bakeOcclusion() {
  const M = 256, c = 2 * HALF / M; let a = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) a[j * M + i] = sample(H, (i + .5) * c - HALF, (j + .5) * c - HALF);
  const src = a.slice();
  for (let p = 0; p < 3; p++) { const o = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let s = 0, n = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) { const I = i + u, J = j + v; if (I < 0 || J < 0 || I >= M || J >= M) continue; s += a[J * M + I]; n++; } o[j * M + i] = s / n; } a = o; }
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const k = ((j >> 2) * M + (i >> 2)); light[(j * B + i) * 4 + 1] = 255 * clamp(1 - Math.max(0, a[k] - src[k]) * .07, .45, 1); }
  for (const t of trees) { const R = 3.2 * t.s, ci = (t.x + HALF) / (2 * HALF) * B, cj = (t.z + HALF) / (2 * HALF) * B, q = R / (2 * HALF) * B;
    for (let j = Math.max(0, cj - q | 0); j <= Math.min(B - 1, cj + q); j++) for (let i = Math.max(0, ci - q | 0); i <= Math.min(B - 1, ci + q); i++) { const d = Math.hypot(i - ci, j - cj) / q; if (d < 1) light[(j * B + i) * 4 + 1] *= 1 - .5 * (1 - d); } }
}

// ---------- tyres digging in ----------
export const dirty = { x0: N, z0: N, x1: 0, z1: 0 };
export function carve(x, z, bottom, amount, spread) {
  const r = 3, ci = Math.round((x + HALF) / CELL), cj = Math.round((z + HALF) / CELL);
  if (ci < 5 || cj < 5 || ci > N - 6 || cj > N - 6) return 0;
  let moved = 0;
  for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    const k = j * N + i; if (rockMask[k]) continue;
    const dx = i * CELL - HALF - x, dz = j * CELL - HALF - z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < .36) { const want = bottom + (d / .36) ** 2 * .1, over = H[k] - want; if (over > 0) { const c = Math.min(over, amount); if (dug[k] < 480) { H[k] -= c; P[k] = H[k]; dug[k] += c * 1000; moved += c; } } }
    else if (d < .78 && dug[k] > -130) { const c = amount * spread * (1 - (d - .36) / .42); H[k] += c; P[k] = H[k]; dug[k] -= c * 1000; }
  }
  mark(ci - r - 1, cj - r - 1, ci + r + 2, cj + r + 2); return moved;
}
export function track(x, z, a, wet) {
  const ci = Math.round((x + HALF) / CELL), cj = Math.round((z + HALF) / CELL); if (ci < 2 || cj < 2 || ci > N - 3 || cj > N - 3) return;
  for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - z), k = (j * N + i) * 4; if (d < .34) { ctrl[k + 2] = Math.min(255, ctrl[k + 2] + a); ctrl[k + 3] = Math.min(255, ctrl[k + 3] + wet); } }
  mark(ci - 2, cj - 2, ci + 3, cj + 3);
}
function mark(a, b, c, d) { dirty.x0 = Math.min(dirty.x0, a); dirty.z0 = Math.min(dirty.z0, b); dirty.x1 = Math.max(dirty.x1, c); dirty.z1 = Math.max(dirty.z1, d); }
export const treeGrid = new Map();
export function indexTrees() { treeGrid.clear(); for (const t of [...trees, ...posts]) { const k = (Math.floor(t.x / 8)) + ',' + Math.floor(t.z / 8); (treeGrid.get(k) || treeGrid.set(k, []).get(k)).push(t); } }
export function treesNear(x, z) { const o = [], a = Math.floor(x / 8), b = Math.floor(z / 8); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = treeGrid.get((a + i) + ',' + (b + j)); if (l) o.push(...l); } return o; }
