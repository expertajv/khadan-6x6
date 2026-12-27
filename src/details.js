// The small things that make a vehicle look real: lamps with reflectors, hinges, latches, rivets, wipers, hoses, plates and tow gear.
// Everything goes through the same helpers as the bodies, so it dents, breaks off and gets dirty with the part it sits on.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// outlines of doors, wings and flaps on the sides (centre z, centre y, half length, half height), the panel's x range and its crease
const R = (z0, z1, y0, y1) => [(z0 + z1) / 2, (y0 + y1) / 2, Math.abs(z1 - z0) / 2, Math.abs(y1 - y0) / 2];
const SEAMS = {
  six: { x: [.87, .925], y: 1.205, r: [R(.265, 1.215, .79, 2.17), R(-.63, .265, .79, 2.17), R(1.215, 2.9, .3, 1.378), R(-3.4, -.925, .3, 1.378), R(-1.66, -1.5, 1.21, 1.35)] },
  wagon: { x: [.87, .925], y: 1.205, r: [R(.265, 1.215, .79, 2.17), R(-.63, .265, .79, 2.17), R(1.215, 2.9, .3, 1.378), R(-3.4, -.9, .3, 1.378), R(-.86, -.7, 1.21, 1.35)] },
  hauler: { x: [1.15, 1.24], y: 1.9, r: [R(2.88, 4.14, 1.16, 2.9), R(2.12, 2.88, 1.16, 2.9), R(1, 5, .5, 1.1), R(0, 0, -9, -9), R(0, 0, -9, -9)] },
  trail: { x: [.735, .8], y: 1.03, r: [R(-.6, .98, .64, 1.99), R(.98, 2.4, .2, 1.185), R(-2.4, -.6, .2, 1.185), R(-1.62, -1.48, .98, 1.12), R(0, 0, -9, -9)] },
  trophy: { x: [.875, .95], y: 1.16, r: [R(-.78, 1.12, .74, 1.6), R(1.12, 3, .2, 1.325), R(-3, -.78, .2, 1.325), R(-2.18, -2.04, 1.1, 1.24), R(0, 0, -9, -9)] },
  monster: { x: [.845, .91], y: 1.9, r: [R(-.82, 1.12, 1.46, 2.84), R(1.12, 3.4, .9, 2.065), R(-3.4, -.82, .9, 2.065), R(-1.08, -.92, 1.86, 2.0), R(0, 0, -9, -9)] },
  buggy: { x: [9, 9.1], y: 9, r: Array(5).fill(R(0, 0, -9, -9)) }
};
export const seamUniforms = key => { const s = SEAMS[key]; return { uSeam: { value: s.r.map(q => new THREE.Vector4(...q)) }, uSeamX: { value: new THREE.Vector3(s.x[0], s.x[1], s.y) } }; };
export const SEAM_PARS = 'uniform vec4 uSeam[5];uniform vec3 uSeamX;';
// a dark gap with a lit lip under it; fades to a soft line in the distance so that it never flickers
export const SEAM_MAP = `{float ax=abs(vLP.x);if(ax>uSeamX.x&&ax<uSeamX.y){vec2 p=vLP.zy;float d=9.;for(int i=0;i<5;i++){vec2 q=abs(p-uSeam[i].xy)-uSeam[i].zw+.035;d=min(d,abs(length(max(q,0.))+min(max(q.x,q.y),0.)-.035));}float e=max(fwidth(p.x)+fwidth(p.y),.0004),w=.0045;float k=(1.-smoothstep(w,w+e,d))*min(1.,w*2.6/e+.12);diffuseColor.rgb*=1.-.9*k;diffuseColor.rgb*=1.+.22*(1.-smoothstep(w,w+.009+e,d))*(1.-k)*min(1.,.012/e);}}`;
// a pressed crease along the body side
export const SEAM_NORMAL = `{float ax=abs(vLP.x);if(ax>uSeamX.x&&ax<uSeamX.y){float t=(vLP.y-uSeamX.z)/.02;float b=exp(-t*t)*.42-exp(-(t+1.7)*(t+1.7)*.5)*.3;normal=normalize(normal+(viewMatrix*vec4(0.,b,0.,0.)).xyz);nonPerturbedNormal=normal;}}`;

export function details(kit) {
  const { V, add, cyl, both, make, PI, veh } = kit, key = veh.key;
  // small parts need few triangles: square corners below 3 cm, one bevel above
  const box = (m, w, h, d, x, y, z, r = .01, rx = 0, ry = 0, rz = 0) => Math.min(w, h, d) < .03 ? add(m, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz) : add(m, new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y, z, rx, ry, rz);
  const tube = (m, pts, r, seg = 20, k = .2) => add(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', k), seg, r, r < .009 ? 5 : 7));
  const wrap = (k, f) => { const old = make[k]; if (old) make[k] = c => { old(c); f(c); }; };
  const bolt = (x, y, z, dir = 'x', r = .008, m = 'chrome') => cyl(m, r, r, .009, x, y, z, dir === 'z' ? PI / 2 : 0, 0, dir === 'x' ? PI / 2 : 0, 6);
  const row = (m, a, b, n, dir, r = .0065) => { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0; bolt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, dir, r, m); } };
  const hinge = (e, x, y, z) => { box('paint', .014, .07, .1, e * x, y, z, .005); cyl('paint', .013, .013, .08, e * (x + .01), y, z + .05, 0, 0, 0, 10); for (const q of [-.03, .012]) for (const h of [.02, -.02]) bolt(e * (x + .009), y + h, z + q); };
  const latch = (e, x, y, z) => { box('black', .018, .1, .035, e * x, y, z, .006); box('steel', .022, .016, .05, e * (x + .004), y + .035, z, .004); box('steel', .02, .03, .03, e * x, y - .06, z, .004); };
  const marker = (e, x, y, z) => { box('black', .012, .045, .1, e * x, y, z, .005); box('amber', .012, .03, .08, e * (x + .006), y, z, .005); };
  const cap = (e, x, y, z) => { cyl('black', .046, .046, .016, e * x, y, z, 0, 0, PI / 2, 22); box('black', .02, .02, .07, e * (x + .012), y, z, .005); };
  const antenna = (x, y, z, l = .95) => { cyl('black', .02, .026, .035, x, y + .015, z, 0, 0, 0, 12); cyl('steel', .012, .012, .06, x, y + .06, z, 0, 0, 0, 8); tube('black', [[x, y + .08, z], [x, y + .5 * l, z - .02], [x, y + l, z - .12]], .0045, 10); };
  const wiper = (e, x, y, z, l, a) => { cyl('black', .018, .02, .03, e * x, y, z, PI / 2, 0, 0, 12); bolt(e * x, y, z + .018, 'z', .009); const sx = e > 0 ? -1 : -1; tube('black', [[e * x, y, z + .014], [e * x + sx * l * .3, y + .035, z + .02], [e * x + sx * l * .62, y + .03, z + .004]], .0055, 8); };
  const plateF = (y, z, d, w = .36, n = 1) => { box('black', w + .02, .13, .012, 0, y, z, .006); box('white', w, .11, .01, 0, y, z + d * .006, .004); both(e => bolt(e * w * .42, y + .035, z + d * .013, 'z', .006)); let k = 11 * n; for (let i = 0; i < 8; i++) { if (i === 3) continue; k = (k * 37 + 13) % 97; const x = (i - 3.5) * w * .105; box('dash', w * .02, .055, .004, x - w * .022, y, z + d * .013, .001); if (k % 2) box('dash', w * .06, .011, .004, x, y + .022, z + d * .013, .001); if (k % 3) box('dash', w * .06, .011, .004, x, y - .022, z + d * .013, .001); if (k % 5) box('dash', w * .02, .055, .004, x + w * .022, y, z + d * .013, .001); } };
  const guard = (e, x, y, z, w, h, d) => { for (let i = 0; i < 4; i++) box('black', w + .02, .007, .007, e * x, y - h / 2 + i * h / 3, z, .002); both(q => box('black', .007, h + .01, .03, e * x + q * (w / 2 + .008), y, z - d * .012, .002)); };
  const can = (x, y, z, w, h, d) => { both(e => { for (const a of [.66, -.66]) box('red', .01, .012 + Math.hypot(h, d) * .62, .022, x + e * (w / 2 + .002), y - .01, z, .004, a); box('red', .008, h * .84, .012, x + e * (w / 2 + .001), y, z + d * .43, .003); }); for (const q of [-.03, 0, .03]) box('red', .012, .014, d * .42, x + q * w / .16, y + h / 2 + .032, z - d * .04, .005); for (const q of [-1, 1]) box('red', w * .5, .04, .014, x, y + h / 2 + .014, z - d * .04 + q * d * .2, .004); cyl('black', .026, .03, .04, x, y + h / 2 + .012, z + d * .36, .5, 0, 0, 12); box('black', w + .02, .03, d + .022, x, y + h * .16, z, .004); };
  const hitch = (y, z) => { box('steel', .07, .07, .16, 0, y, z, .008); cyl('steel', .016, .016, .05, 0, y + .05, z - .05, 0, 0, 0, 10); add('chrome', new THREE.SphereGeometry(.03, 16, 12), 0, y + .09, z - .05); both(e => add('steel', new THREE.TorusGeometry(.028, .007, 6, 14), e * .08, y - .01, z - .01, 0, PI / 2)); cyl('black', .03, .03, .05, .17, y + .01, z + .03, PI / 2, 0, 0, 14); box('black', .06, .04, .01, .17, y + .035, z - .002, .004, .5); };
  const hose = (m, pts, r = .011) => tube(m, pts, r, 18, .4);

  if (key === 'six' || key === 'wagon') {
    const W = key === 'wagon', END = W ? -2.04 : -3.04, dz = END + 3.04;
    both(s => {
      hinge(s, .908, 1.27, 1.17); hinge(s, .908, .9, 1.17); hinge(s, .908, 1.27, .21); hinge(s, .908, .9, .21); latch(s, .908, 1.36, 2.12); marker(s, .905, 1.29, 2.3); marker(s, .905, 1.27, END + .42);
      for (const z of [.42, -.46]) { cyl('dash', .011, .011, .008, s * .905, 1.24, z - .06, 0, 0, PI / 2, 12); box('black', .006, .075, .23, s * .9, 1.29, z, .02); }
      row('paint', [s * .905, .765, 1.06], [s * .905, .765, -.4], 11, 'x'); row('paint', [s * .905, 1.36, -.99], [s * .905, 1.36, END + .06], W ? 7 : 13, 'x'); row('paint', [s * .884, 2.21, .92], [s * .884, 2.21, W ? -1.9 : -.8], W ? 17 : 11, 'x', .0055);
      box('black', .012, .006, 1.34, s * .604, 1.497, 1.86, .002); hose('black', [[s * .36, .78, 1.5], [s * .5, .74, 1.62], [s * .6, .66, 1.8]]); hose('black', [[s * .4, .76, -.8], [s * .52, .7, -.95], [s * .6, .64, -1.1]]);
      box('black', .02, .3, .1, s * .9, 1.0, 1.32, .006); // vent behind the front wheel
    });
    cap(1, .905, 1.28, W ? -.78 : -1.58); wiper(1, .56, 1.475, 1.26, .5); wiper(-1, .2, 1.475, 1.26, .5); both(s => { cyl('black', .012, .012, .02, s * .22, 1.532, 1.56, 0, 0, 0, 8); });
    antenna(-.8, 1.45, 1.36); box('chrome', .2, .035, .014, 0, 1.385, 2.556, .008); for (let i = -2; i < 3; i++) box('black', .018, .02, .006, i * .036, 1.385, 2.566, .002);
    for (let i = -9; i < 10; i++) box('dash', .006, .3, .012, i * .047, 1.17, 2.497, .001); // mesh behind the bars
    plateF(.93, END - (W ? .16 : .06) + (W ? .12 : 0), -1, .36, 3); hitch(.68, END - .22); both(s => guard(s, .8, 1.14, -3.112 + dz, .09, .24, -1));
    if (!W) both(s => { for (const z of [-1.15, -1.95, -2.8]) { add('steel', new THREE.TorusGeometry(.028, .006, 6, 14), s * .77, 1.36, z, 0, PI / 2); box('steel', .012, .05, .05, s * .782, 1.37, z, .004); } for (let i = 0; i < 6; i++) box('paint', .016, .34, .05, s * .782, 1.2, -1.12 - i * .34, .006); });
    wrap('gate', () => { both(s => { box('steel', .05, .03, .05, s * .79, 1.33, -3.055, .006); cyl('steel', .016, .016, .09, s * .6, .865, -3.06, 0, 0, PI / 2, 10); tube('steel', [[s * .82, 1.36, -2.98], [s * .83, 1.24, -3.05], [s * .8, 1.16, -3.06]], .006, 10); }); row('paint', [-.56, 1.0, -3.077], [.56, 1.0, -3.077], 8, 'z'); });
    wrap('roof', c => { if (c.roof === 'gear') { both(s => can(s * .15 + .32, 2.55, -.5, .16, .32, .38)); for (const z of [.02, -.22]) box('black', .64, .21, .025, -.34, 2.522, z, .006); box('black', .025, .17, .42, .32, 2.503, .28, .005); for (const z of [-.75, .4]) box('black', .1, .1, .03, .66, 2.47, z, .01); } if (c.roof !== 'none') both(s => { for (const z of [.75, .2, -.35, -.78]) { box('steel', .07, .012, .06, s * .74, 2.312, z, .004); bolt(s * .72, 2.322, z, 'y'); bolt(s * .76, 2.322, z, 'y'); } }); });
    wrap('hood', () => { both(s => { box('steel', .05, .02, .1, s * .52, 1.505, 1.24, .005); bolt(s * .52, 1.518, 1.21, 'y'); bolt(s * .52, 1.518, 1.27, 'y'); }); });
    wrap('front', c => { if (c.bumper === 'steel') { both(s => { row('chrome', [s * .3, .87, 2.785], [s * .3, .79, 2.785], 2, 'z', .012); bolt(s * .56, .84, 2.785, 'z', .012); cyl('steel', .012, .012, .12, s * .44, .79, 2.83, 0, 0, PI / 2, 8); }); box('steel', .56, .02, .1, 0, .91, 2.76, .004); box('chrome', .34, .03, .02, 0, .765, 2.795, .008); box('black', .16, .1, .1, -.31, .83, 2.79, .02); } if (c.bumper !== 'stub') plateF(c.bumper === 'steel' ? 1.0 : .82, c.bumper === 'steel' ? 2.765 : 2.708, 1, .32, 5); });
    for (const s of ['L', 'R']) { const e = s === 'L' ? 1 : -1; wrap('step' + s, c => { if (c.steps === 'tube') for (let i = 0; i < 2; i++) for (let j = -3; j < 4; j++) box('steel', .07, .008, .012, e * .97, .653, .66 - i * .72 + j * .05, .002); }); wrap('mir' + s, () => { box('amber', .01, .03, .07, e * 1.193, 1.56, 1.07, .004); box('black', .022, .05, .05, e * .9, 1.5, 1.08, .008); bolt(e * .913, 1.512, 1.07); bolt(e * .913, 1.488, 1.09); }); }
    wrap('snorkel', c => { if (c.snorkel === 'up') { for (const [x, y, z] of [[.955, 1.62, 1.28], [.955, 2.05, 1.155]]) { box('steel', .06, .025, .11, x - .01, y, z, .006); } for (let i = 0; i < 5; i++) box('black', .088, .006, .012, .94, 2.345 + i * .02, 1.142, .002); } });
    return;
  }
  if (key === 'buggy') {
    both(s => {
      for (const [x, y, z] of [[.3, .73, 1.82], [.44, 1.05, .82], [.5, .5, .6], [.6, 1.0, -.42], [.48, 1.63, .2], [.42, 1.69, -.42], [.4, 1.02, -1.1], [.34, .95, -1.76], [.34, .7, -1.76], [.56, .5, -.5]]) add('steel', new THREE.SphereGeometry(.033, 10, 8), s * x, y, z); // welded joints
      hose('dash', [[s * .27, .84, -1.36], [s * .2, .94, -1.3], [s * .08, .95, -1.24]], .009); hose('red', [[s * .27, .84, -1.14], [s * .24, .93, -1.2], [s * .12, .86, -1.44]], .006); cyl('steel', .03, .03, .2, s * .42, 1.0, -1.22, .3, 0, 0, 14); cyl('chrome', .031, .031, .02, s * .42, 1.06, -1.2, .3, 0, 0, 14); hose('black', [[s * .42, .9, -1.25], [s * .46, .86, -1.2], [s * .42, .98, -1.32]], .007);
      box('black', .05, .02, .14, s * .3, 1.22, -.26, .004, -.2); box('chrome', .05, .012, .05, s * .3, .73, .06, .004); for (let i = 0; i < 5; i++) box('dash', .36, .006, .01, s * .3, .78 + i * .1, -.262 - i * .02, .002, -.2);
    });
    for (let i = 0; i < 12; i++) box('steel', .48, .006, .012, 0, 1.1 + i * .025, -.688 - i * .009, .002, .35); cyl('steel', .13, .13, .02, 0, 1.24, -.76, PI / 2 + .35, 0, 0, 24); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI; box('dash', .1, .03, .008, Math.cos(a) * .07, 1.24 + Math.sin(a) * .07, -.775, .003, 0, 0, a); }
    cyl('black', .1, .1, .03, .12, .92, -1.55, PI / 2, 0, 0, 22); add('dash', new THREE.TorusGeometry(.13, .008, 6, 30), .05, .87, -1.57); cyl('red', .045, .045, .26, -.02, .66, -.42, 0, 0, PI / 2, 16); cyl('black', .02, .02, .05, .14, .66, -.42, 0, 0, PI / 2, 10); box('black', .2, .16, .14, -.2, .6, 1.12, .015); both(s => cyl(s > 0 ? 'red' : 'dash', .012, .012, .03, -.2 + s * .06, .69, 1.12, 0, 0, 0, 8));
    wrap('skin', c => { if (c.skin === 'bare') return; both(s => { for (const [z, y] of [[.74, .6], [.74, .95], [.4, .58], [.1, .57], [.1, .92], [-.36, .59], [-.36, .9]]) { cyl('chrome', .014, .014, .006, s * .602, y, z, 0, 0, PI / 2, 12); box('dash', .004, .003, .02, s * .606, y, z, .001); } }); });
    wrap('cargo', c => { if (c.cargo === 'spare') can(.44, 1.2, -.85, .13, .3, .24); });
    return;
  }
  if (key === 'hauler') {
    both(s => {
      for (const y of [1.3, 1.75, 2.55]) { hinge(s, 1.218, y, 4.06 - (y > 2 ? .1 : 0)); hinge(s, 1.218, y, 2.8); } row('paint', [s * 1.216, 1.13, 3.0], [s * 1.216, 1.13, 2.1], 9, 'x', .009); row('paint', [s * 1.216, 2.95, 4.0], [s * 1.216, 2.95, 2.1], 19, 'x', .009); marker(s, 1.216, 1.42, 4.12);
      cyl('dash', .015, .015, .01, s * 1.222, 1.79, 2.98, 0, 0, PI / 2, 12); add('steel', new THREE.CylinderGeometry(.13, .13, .7, 24), s * .62, .98, -.95, PI / 2); both(q => add('steel', new THREE.SphereGeometry(.13, 18, 6, 0, 2 * PI, 0, PI / 2).scale(1, .35, 1), s * .62, .98, -.95 + q * .35, q * PI / 2)); for (const z of [-1.15, -.75]) box('black', .275, .275, .03, s * .62, .98, z, .1);
      cyl('black', .06, .06, .05, s * .92, 1.3, .3, 0, 0, 0, 18); box('black', .02, .03, .1, s * .92, 1.335, .3, .006); box('steel', .4, .02, .9, s * .92, 1.31, -.12, .004); for (let i = -4; i < 5; i++) box('steel', .38, .012, .015, s * .92, 1.325, -.12 + i * .1, .002);
      for (let i = 0; i < 9; i++) add('steel', new THREE.TorusGeometry(.024, .006, 5, 12), s * 1.262, 1.56, .5 - i * .56, 0, PI / 2); guard(s, .92, 1.3, -4.4, .44, .14, -1); box('chrome', .03, .03, .34, s * .56, 3.12, 3.7, .01); cyl('chrome', .022, .055, .3, s * .56, 3.15, 3.95, PI / 2, 0, 0, 18);
      wiper(s, .74, 2.02, 4.34, .6); tube('steel', [[s * 1.0, 1.98, 4.3], [s * 1.0, 1.9, 4.4], [s * .5, 1.9, 4.4], [s * .5, 1.98, 4.3]], .013, 20); cyl('amber', .05, .055, .09, s * .95, 3.11, 2.5, 0, 0, 0, 18);
      box('black', 1.1, .02, .26, s * .56, 3.0, 4.2, .006, .35);
    });
    ['red', 'yellow', 'black'].forEach((m, j) => { const p = []; for (let i = 0; i <= 70; i++) { const t = i / 70, a = t * 14 * PI; p.push([-.3 + j * .3 + Math.cos(a) * .05, 1.7 + Math.sin(a) * .05 - Math.sin(t * PI) * .16, 1.98 - t * 1.1]); } tube(m, p, .012, 150, .5); });
    row('chrome', [-1.05, 1.78, 4.262], [1.05, 1.78, 4.262], 12, 'z', .009); plateF(.86, 4.375, 1, .46, 7); plateF(1.1, -4.405, -1, .46, 7); hitch(.86, -4.5); antenna(1.0, 3.06, 2.3, 1.1); box('chrome', .34, .05, .02, 0, 1.86, 4.255, .01);
    wrap('cargo', c => { if (c.cargo !== 'canopy') return; both(s => { for (let i = 0; i < 5; i++) { const z = .55 - i * 1.0; tube('wood', [[s * 1.232, 2.5, z], [s * 1.245, 2.32, z - .5], [s * 1.232, 2.5, z - 1.0]], .008, 10); tube('wood', [[s * 1.24, 2.33, z - .5], [s * 1.25, 1.9, z - .5], [s * 1.255, 1.6, z - .5]], .007, 6); } for (let i = 0; i < 4; i++) { latch(s, 1.222, 2.12, .7 - i * 1.29); for (const q of [-.4, 0, .4]) box('paint', .02, .46, .06, s * 1.217, 1.95, .18 - i * 1.29 + q, .008); } }); });
    return;
  }
  // trail, trophy, monster: positions come from the body's own measurements
  const { w, belt, nose, tail, ws, wt, roof, back, sill, sillR, AR } = kit.size, race = key === 'trophy', mon = key === 'monster', trail = key === 'trail', x = w + .04, F = veh.axles[0], B = veh.axles[1];
  both(e => {
    if (!race) { hinge(e, x, belt - .12, ws - .06); hinge(e, x, sill + .17, ws - .06); } marker(e, x - .002, belt - .1, nose - .2); marker(e, x - .002, belt - .1, tail + .2); latch(e, x, belt - .035, nose - .42); box('black', .005, .06, .21, e * (x - .002), belt - .1, back + .3, .016); cyl('dash', .01, .01, .008, e * x, belt - .15, back + .24, 0, 0, PI / 2, 12);
    row('paint', [e * (x - .003), sill + .018, F - AR - .06], [e * (x - .003), sill + .018, B + AR + .06], 9, 'x', .006); row('paint', [e * (x - .003), belt - .035, tail + .06], [e * (x - .003), belt - .035, back - .06], 6, 'x', .006); guard(e, w - .1, belt - .17, tail - .046, .075, .19, -1);
    hose('black', [[e * .34, sill + .1, F - .3], [e * .46, sill + .05, F - .18], [e * .56, sill - .04, F]]); hose('black', [[e * .34, sill + .1, B + .3], [e * .46, sill + .05, B + .18], [e * .56, sill - .04, B]]);
    box('black', .01, .005, nose - ws - .1, e * w * .7, belt + .055, (nose + ws) / 2, .001);
  });
  if (race) { both(e => { for (const [z, y] of [[1.0, 1.26], [.6, .8], [-.6, .8], [-.68, 1.26]]) { cyl('chrome', .015, .015, .008, e * x, y, z, 0, 0, PI / 2, 12); box('dash', .004, .003, .022, e * (x + .005), y, z, .001); } cyl('steel', .028, .028, .26, e * .62, 1.3, B + .12, -.3, 0, 0, 14); hose('black', [[e * .62, 1.2, B + .16], [e * .56, 1.3, B + .28], [e * .62, 1.38, B + .3]], .008); }); cyl('red', .05, .05, .34, -.2, .98, -.62, 0, 0, PI / 2, 16); box('yellow', .02, .07, .05, w * .5, belt + .06, ws + .08, .005); add('red', new THREE.TorusGeometry(.024, .005, 6, 16), w * .5 + .1, belt + .09, ws + .08, PI / 2); }
  else { wiper(1, w * .62, belt + .045, ws + .03, .44); wiper(-1, w * .22, belt + .045, ws + .03, .44); antenna(-(w - .1), belt + .03, ws + .14, mon ? .7 : .85); }
  cap(1, x, trail ? 1.05 : race ? 1.17 : 1.93, trail ? -1.55 : race ? -2.11 : -1.0); if (!veh.plate || trail) plateF(sillR + .0, tail - .125, -1, .32, 9); hitch(sillR - .15, tail - .14); if (!race) { const y = kit.size.sillN - (mon ? .1 : .03); plateF(y + (mon ? .15 : -.0), nose + (mon ? .1 : .176), 1, .3, 9); }
  both(e => { cyl('black', .01, .01, .018, e * w * .25, belt + .094, ws + .22, 0, 0, 0, 8); });
  wrap('gate', () => { both(e => { box('steel', .045, .03, .03, e * (w - .05), belt - .03, tail - .02, .005); cyl('steel', .013, .013, .08, e * w * .6, sillR + .02, tail - .02, 0, 0, PI / 2, 10); }); });
  wrap('hood', () => both(e => { box('steel', .045, .016, .08, e * w * .5, belt + .06, ws + .06, .004); if (race || mon) { cyl('chrome', .02, .02, .006, e * w * .62, belt + .058, nose - .22, 0, 0, 0, 14); box('chrome', .05, .005, .008, e * w * .62, belt + .064, nose - .22, .002); } }));
  wrap('roof', c => { if (c.roof !== 'gear' || race) return; const y = roof + .1, a = wt - .05, b = (trail ? tail : (trail ? -.72 : back)) + .1; both(e => can(.22 + e * .1, y + .15, (a + b) / 2 + .16, .15, .28, .28)); box('black', .58, .21, .025, -.3, y + .122, (a + b) / 2 + .24, .006); box('black', .58, .21, .025, -.3, y + .122, (a + b) / 2 - .04, .006); });
  for (const s of ['L', 'R']) { const e = s === 'L' ? 1 : -1; wrap('mir' + s, () => { box('amber', .008, .025, .055, e * (w + .252), belt + .16, ws - .14, .003); bolt(e * (w + .03), belt + .06, ws - .15); }); }
}

// round and square lamps: bowl, projectors, running-light ring and a clear cover
export function lamps(kit) {
  const { add, box, cyl, PI, both } = kit, L = (m, p, x, y, z, n = 32) => { const g = new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)).reverse(), n); g.rotateX(PI / 2); return add(m, g, x, y, z); };
  kit.lamp = (x, y, z, r, cover = true) => {
    { const h = new THREE.CylinderGeometry(r * 1.1, r * 1.14, .072, 30, 1, true); h.rotateX(PI / 2); add('black', h, x, y, z + .03); } z += .064; // the housing stands proud of the panel
    add('black', new THREE.TorusGeometry(r * 1.05, r * .1, 8, 36), x, y, z + .004); L('dash', [[.001, -.055], [r * .7, -.05], [r, .0]], x, y, z, 30); add('chrome', new THREE.TorusGeometry(r * .93, r * .035, 8, 36), x, y, z + .006); add('head', new THREE.TorusGeometry(r * .82, r * .04, 8, 36), x, y, z - .006);
    both(e => { const px = x, py = y + e * r * .33; L('chrome', [[r * .16, -.045], [r * .27, -.02], [r * .33, .004], [r * .35, .004]], px, py, z, 22); cyl('head', r * .15, r * .15, .01, px, py, z - .03, PI / 2, 0, 0, 16); const g = new THREE.SphereGeometry(r * .24, 16, 8, 0, 2 * PI, 0, 1.2); add('lens', g, px, py, z - .028, PI / 2); }); box('dash', r * 1.5, r * .06, .02, x, y, z - .005, .004); both(e => box('chrome', r * .22, r * .2, .012, x + e * r * .56, y, z - .012, .004));
    if (cover) { const g = new THREE.SphereGeometry(r, 26, 10, 0, PI * 2, 0, 1); g.scale(1, .3, 1); add('lens', g, x, y, z + .005, PI / 2); }
  };
  kit.lampRect = (x, y, z, w, h) => { box('black', w * 1.18, h * 1.36, .03, x, y, z - .012, .02); box('dash', w, h, .012, x, y, z + .002, .008); for (const q of [-.27, .27]) { L('chrome', [[h * .16, -.004], [h * .3, .006], [h * .38, .018], [h * .41, .018]], x + q * w, y, z + .004, 22); cyl('head', h * .17, h * .17, .008, x + q * w, y, z + .012, PI / 2, 0, 0, 16); } box('head', w * .92, h * .06, .01, x, y - h * .43, z + .012, .003); add('lens', new THREE.PlaneGeometry(w * 1.04, h * 1.08), x, y, z + .026); };
}
