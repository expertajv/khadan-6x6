// Heavy V8 diesel, worked out sample by sample: firing pulses go through two exhaust pipes and a silencer.
// Pipe resonances stay put while the revs change, which is what makes an engine sound big instead of buzzy.
export const POINTS = [560, 760, 1000, 1300, 1680, 2150, 2700];
export function renderLoop(rate, rpm, load) {
  const cyc = 120 / rpm, cycles = Math.max(4, Math.round(1.7 / cyc)), n = Math.round(cycles * cyc * rate), out = new Float32Array(n), C = n / cycles;
  let s = 9241 + rpm; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // crank position of each firing; the uneven left/right order gives the V8 burble
  const fire = [], bank = [0, 1, 1, 0, 1, 0, 0, 1]; for (let c = 0; c < cycles; c++) for (let k = 0; k < 8; k++) fire.push({ t: (c + (k + (rnd() - .5) * .05) / 8) * C, b: bank[k], a: (.86 + rnd() * .2) * (k === 3 || k === 6 ? 1.12 : 1) });
  const x = [new Float32Array(n), new Float32Array(n)], clat = new Float32Array(n), w = C / 8 * 1.9;
  for (const f of fire) { for (let i = 0; i < w; i++) { const u = i / w, at = Math.min(1, i / (rate * .0016)), j = (Math.floor(f.t) + i + n) % n; x[f.b][j] += f.a * at * Math.exp(-u * (5 - load * 1.4)) * (1 - u) * (1 + load * .25 * (rnd() - .5)); } for (let i = 0; i < rate * .006; i++) { const j = (Math.floor(f.t) + i + n) % n; clat[j] += (rnd() - .5) * Math.exp(-i / (rate * .0012)) * f.a; } }
  const D = [Math.round(rate * .0091), Math.round(rate * .0107)], y = D.map(d => new Float32Array(d)), lp = [0, 0], dc = [0, 0], px = [0, 0]; let h2 = 0, hy = 0, a = 0, b = 0, b2 = 0, c1 = 0, c2 = 0, hp = 0, hx = 0; const K = f => 1 - Math.exp(-2 * Math.PI * f / rate), k1 = K(1100 + load * 1500), k2 = K(1900 + load * 2200), kr = K(1700), kc = K(2300), kc0 = K(700), kh = Math.exp(-2 * Math.PI * 105 / rate);
  for (let pass = 0, p = 0; pass < 3; pass++) for (let i = 0; i < n; i++, p++) { let m = 0;
    for (let q = 0; q < 2; q++) { const d = D[q], back = y[q][p % d]; lp[q] += (back - lp[q]) * kr; const v = x[q][i] - lp[q] * .62; y[q][p % d] = v; dc[q] = v - px[q] + .9965 * dc[q]; px[q] = v; m += dc[q]; }
    a += (Math.tanh(m * (.9 + load * .9)) - a) * k1; b += (a - b) * k2; c1 += (clat[i] - c1) * kc; c2 += (c1 - c2) * kc0; const o = b + (c1 - c2) * (1.5 + load * 1.1); hp = kh * (hp + o - hx); hx = o; h2 = kh * (h2 + hp - hy); hy = hp; if (pass === 2) out[i] = h2; }
  let e = 0; for (const v of out) e += v * v; const g = .2 / Math.sqrt(e / n); for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * g * 1.15); return out;
}
// brown-ish noise whose end is blended into its start, so it never clicks
export function renderNoise(rate, sec = 4) { const n = Math.round(rate * sec), f = Math.round(rate * .4), t = new Float32Array(n + f), o = new Float32Array(n); let l = 0; for (let i = 0; i < n + f; i++) { l = l * .86 + (Math.random() * 2 - 1) * .14; t[i] = l * 2.4; } for (let i = 0; i < n; i++) { const u = i / f; o[i] = i < f ? t[i] * Math.sqrt(u) + t[n + i] * Math.sqrt(1 - u) : t[i]; } return o; }
