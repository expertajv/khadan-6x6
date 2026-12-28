// Career: missions, money, and what has been bought. No graphics here, so it can be tested on its own.
import * as T from './terrain.js';
import { PARTS, LOOKS, PRESETS, optsFor, clean, defaults } from './build.js';
import { VEHICLES, FLEET } from './vehicles.js';

export const rupees = n => '₹' + Math.round(n).toLocaleString('en-IN');
export const VEH_PRICE = { six: 0, hauler: 1400000, monster: 1200000, trail: 350000, wagon: 550000, trophy: 900000, titan: 2600000 };
// vehicles that are no longer sold: what was paid for them, and for their parts, is given back once
const OLD = { buggy: 700000 }, OLDP = { ladder: 110000, short: 60000, spare: 40000, wing: 80000, cell: 50000, full: 60000, 35: 80000, t35: 60000, i6t: 280000, turbo: 240000, p4t: 150000, r8s: 480000 };
const PRICE = { // anything not listed is free
  top: { open: 90000 }, bumper: { stub: 70000 }, guard: { bar: 60000, mesh: 90000 }, grille: { bars: 15000, mesh: 20000, billet: 35000 }, marks: { on: 12000 }, visor: { on: 18000 }, figure: { horns: 20000, spear: 15000, star: 15000 }, flare: { wide: 50000 }, exhaust: { stack: 60000 }, steps: { slide: 80000 },
  cargo: { camper: 180000, tanker: 200000, crane: 240000, box: 150000, fuel: 240000, logs: 240000, pipes: 60000, bed: 0, soft: 15000, tin: 40000, tray: 10000, ladder: 110000, short: 60000, cell: 50000, tower: 380000, crew: 320000 },
  skirt: { full: 240000 }, station: { light: 60000, dome: 140000 }, spots: { two: 12000, four: 20000 }, flaps: { black: 5000, red: 5000, white: 5000 },
  tyre: { rc: 170000, sand: 170000, stud: 170000 }, size: { 42: 110000, 46: 240000, 53: 220000, m73: 260000, r37: 60000, r40: 130000, d40: 130000, t82: 380000, t88: 620000 }, rim: { five: 30000, steel: 20000, mesh: 40000, lock: 60000, dish: 70000, split: 40000, turbine: 50000, web: 40000, blade: 45000, cross: 55000, mil: 25000 },
  engine: { v8t: 320000, v12: 650000, d15: 600000, bbs: 700000, p4: 60000, v6: 220000, i6t: 280000, r8s: 480000, t27: 1100000 }, hood: { scoop: 25000, louvre: 20000, blower: 120000 }, gears: { crawl: 120000, road: 80000 }, winch: { heavy: 180000 }, rsteer: { on: 220000 }
};
export const priceOf = (veh, k, id) => String(defaults(veh)[k]) === String(id) ? 0 : PRICE[k]?.[id] || 0;

// from / to are checkpoint numbers on that map; -1 is the start of the trail
export const MISSIONS = [
  { id: 'v1', map: 'valley', kind: 'run', name: 'Shakedown', text: 'Drive the forest track to the log pass and get a feel for the truck.', from: -1, to: 1, pay: 90000, after: 0, gold: 4.6 },
  { id: 'v2', map: 'valley', kind: 'haul', name: 'Water for the camp', text: 'Take a full water tank through the gully and over the logs to the mud basin.', from: -1, to: 2, pay: 140000, after: 0, rear: { six: 'tanker', hauler: 'fuel' }, gold: 4.1, fragile: .8 },
  { id: 'v3', map: 'valley', kind: 'collect', name: 'Survey beacons', text: 'Pick up five beacons left in the forest beside the trail, in any order.', from: -1, to: 2, count: 5, pay: 150000, after: 1, gold: 3.4 },
  { id: 'v4', map: 'valley', kind: 'rescue', name: 'Stuck in the basin', text: 'A wagon has slid off into the forest. Hook your winch to it and drag it back to the trail.', from: 0, at: 1, pay: 200000, after: 2, stuck: { veh: 'wagon', paint: '#d3cdbd' } },
  { id: 'v5', map: 'valley', kind: 'haul', name: 'Night medicine', text: 'Glass vials, a boulder canyon, no daylight. Slow is fast.', from: 4, to: 6, time: 'Night', pay: 220000, after: 4, fragile: 1.8, gold: 3.4 },
  { id: 'v6', map: 'valley', kind: 'clean', name: 'Not a scratch', text: 'Take a freshly painted truck from the deep ruts to the ledges with under 5% damage and no recovery.', from: 3, to: 6, limit: 5, pay: 240000, after: 5, gold: 3.4 },
  { id: 'v7', map: 'valley', kind: 'run', name: 'Summit express', text: 'The whole valley, start to summit, against the clock.', from: -1, to: 8, pay: 320000, after: 6, gold: 4.3 },
  { id: 'f1', map: 'frontier', kind: 'haul', name: 'Across the river', text: 'Food for the desert post. Cross the river and follow its bed to the dunes.', from: -1, to: 2, pay: 230000, after: 3, fragile: 1, gold: 3.9 },
  { id: 'f2', map: 'frontier', kind: 'run', name: 'Dune sprint', text: 'A monster truck on sand tyres is waiting for you. Race it over the dunes to the rock stairs.', from: 2, to: 5, lend: 'Dune giant', pay: 180000, after: 3, gold: 6 },
  { id: 'f3', map: 'frontier', kind: 'collect', name: 'Lost in the sand', text: 'Five weather stations are half buried in the dunes. Bring back their data.', from: 2, to: 5, count: 5, pay: 260000, after: 5, gold: 4 },
  { id: 'f4', map: 'frontier', kind: 'haul', name: 'Timber run', text: 'You are lent a loaded 8x8. Climb the rock stairs and cross the washouts to the snow line.', from: 4, to: 7, lend: 'Timber hauler', pay: 300000, after: 7, fragile: .7, gold: 3.6 },
  { id: 'f5', map: 'frontier', kind: 'rescue', name: 'Snow rescue', text: 'Someone took a wrong turn above the snow line. Find them and pull them out.', from: 6, at: 7, time: 'Overcast', pay: 320000, after: 8, stuck: { veh: 'wagon', paint: '#c4501a' } },
  { id: 'f6', map: 'frontier', kind: 'haul', name: 'Mountain doctor', text: 'Carry medicine over the frozen pond and the ice shelf in the dark.', from: 7, to: 10, time: 'Night', pay: 380000, after: 9, fragile: 1.6, gold: 2.7 },
  { id: 'f7', map: 'frontier', kind: 'run', name: 'Frontier express', text: 'River, dunes, rock and ice in one go. The hardest drive there is.', from: -1, to: 10, pay: 500000, after: 11, gold: 4.6 },
  { id: 'r1', map: 'range', kind: 'run', name: 'First ascent', text: 'Through the lake and the bog, then up the broken steps before the light goes.', from: -1, to: 4, pay: 240000, after: 4, gold: 4 },
  { id: 'r2', map: 'range', kind: 'haul', name: 'Quarry supplies', text: 'Drill parts for the crew at the east junction. The scree and the boulders will try to shake them loose.', from: 3, to: 6, pay: 290000, after: 6, fragile: 1.1, gold: 3.4 },
  { id: 'r3', map: 'range', kind: 'collect', name: 'Weather masts', text: 'Five masts between the lake and the first hairpin have stopped sending. Collect their recorders.', from: 0, to: 2, count: 5, pay: 330000, after: 8, gold: 3.6 },
  { id: 'r4', map: 'range', kind: 'rescue', name: 'Lost by the quarry', text: 'A wagon slid into the trees near the quarry junction. Winch it back to the trail.', from: 0, at: 2, s: 452, time: 'Overcast', pay: 340000, after: 9, stuck: { veh: 'wagon', paint: '#1f3a26' } },
  { id: 'r5', map: 'range', kind: 'run', name: 'Roof of the range', text: 'From the lake to the highest point there is, against the clock.', from: -1, to: 12, pay: 600000, after: 13, gold: 3 },
  { id: 'l1', map: 'lake', kind: 'run', name: 'The drowned shore', text: 'Follow the trail under the water and over the boulder beach to the giant steps.', from: -1, to: 3, pay: 320000, after: 6, gold: 3.4 },
  { id: 'l2', map: 'lake', kind: 'haul', name: 'Island post', text: 'Down the plunge and over the sunken causeway with radio parts for the far shore. Deep water on both sides.', from: 4, to: 7, pay: 400000, after: 10, fragile: 1, gold: 2.8 },
  { id: 'l3', map: 'lake', kind: 'run', name: 'Lake Crown', text: 'All of Black Lake in one run: shore, ledge, causeway, ice and the ridge.', from: -1, to: 12, pay: 800000, after: 17, gold: 2.8 },
  { id: 'm1', map: 'mesa', kind: 'haul', name: 'Water for the tower camp', text: 'Climbers under the stone towers are out of water. Take the flooded slot canyon.', from: -1, to: 3, pay: 300000, after: 5, rear: { six: 'tanker', hauler: 'fuel' }, fragile: .8, gold: 3.6 },
  { id: 'm2', map: 'mesa', kind: 'collect', name: 'Red sand survey', text: 'Five instruments stand in the red sand sea. Bring them in before the wind buries them.', from: 3, to: 4, count: 5, pay: 380000, after: 9, gold: 3.4 },
  { id: 'm3', map: 'mesa', kind: 'run', name: 'Canyon Point', text: 'From the desert floor over the cliff road and the stone bridge to the lookout.', from: -1, to: 10, pay: 760000, after: 15, gold: 3.4 },
  { id: 'h1', map: 'fire', kind: 'run', name: 'Lake of fire', text: 'Cross the lava lake at night. Six metres of rock, and nothing but fire on both sides.', from: -1, to: 2, time: 'Night', pay: 360000, after: 7, gold: 3.8 },
  { id: 'h2', map: 'fire', kind: 'haul', name: 'Listening to the mountain', text: 'Carry earthquake sensors over the razor rock and up the lava steps. They do not like bumps.', from: 2, to: 5, pay: 420000, after: 11, fragile: 1.2, gold: 3.4 },
  { id: 'h3', map: 'fire', kind: 'run', name: 'Fire Crown', text: 'The whole volcano, from the burnt forest to the crater rim, in the dark.', from: -1, to: 10, time: 'Night', pay: 900000, after: 19, gold: 3.4 },
  { id: 'i1', map: 'ice', kind: 'run', name: 'Over the frozen sea', text: 'Cross the cracked sea ice and the pressure ridge before the front closes the glacier gate.', from: -1, to: 2, time: 'Morning', pay: 420000, after: 9, gold: 3.4 },
  { id: 'i2', map: 'ice', kind: 'haul', name: 'Heat for the ice camp', text: 'A research camp above the crevasses has lost its heating. Bring heaters through the blue canyon and up the icefall, in the dark.', from: 2, to: 6, time: 'Night', pay: 520000, after: 13, fragile: 1, gold: 2.8 },
  { id: 'i3', map: 'ice', kind: 'run', name: 'Aurora Point', text: 'From the frozen sea to the summit in one night. The sky is worth it.', from: -1, to: 11, time: 'Night', pay: 1100000, after: 22, gold: 2.8 },
  { id: 'j1', map: 'jungle', kind: 'haul', name: 'Seeds for the terraces', text: 'Up the riverbed, over the waterfall rocks and through the red swamp, with sacks that must stay on the truck.', from: -1, to: 3, time: 'Morning', pay: 440000, after: 10, fragile: .9, gold: 3 },
  { id: 'j2', map: 'jungle', kind: 'collect', name: 'Sky orchids', text: 'Five sample boxes hang along the tower road, between the lower bridge and the landslide. Bring them down.', from: 5, to: 7, count: 5, pay: 520000, after: 14, gold: 3 },
  { id: 'j3', map: 'jungle', kind: 'run', name: 'Heaven Gate', text: 'From the river to the top of the pillars, over both stone bridges, before the clouds close.', from: -1, to: 12, time: 'Morning', pay: 1200000, after: 23, gold: 2.8 },
  { id: 'c1', map: 'coast', kind: 'run', name: 'Between two waves', text: 'Down the black sand and over the causeway while the swell washes across it. Do not stop on the stones.', from: -1, to: 3, pay: 440000, after: 11, gold: 3.4 },
  { id: 'c2', map: 'coast', kind: 'rescue', name: 'Stranded on the cliff road', text: 'A wagon has slid off the sea cliff road in the storm wind. Winch it back before it goes over.', from: 5, at: 6, time: 'Overcast', pay: 540000, after: 15, stuck: { veh: 'wagon', paint: '#c98a1a' } },
  { id: 'c3', map: 'coast', kind: 'run', name: 'Keeper of the light', text: 'The lamp at the cape has gone dark and a ship is coming. Take the whole coast by night.', from: -1, to: 12, time: 'Night', pay: 1300000, after: 25, gold: 2.8 },
  { id: 's1', map: 'salt', kind: 'run', name: 'Across the mirror', text: 'Over the rock island and through the soft brine to the painted hills, before the evening wind breaks the crust.', from: -1, to: 3, pay: 460000, after: 12, gold: 3.4 },
  { id: 's2', map: 'salt', kind: 'collect', name: 'Colours of the hills', text: 'A geologist left five sample boxes between the flash gullies and the balcony road. Bring them all.', from: 5, to: 7, count: 5, pay: 540000, after: 16, gold: 3 },
  { id: 's3', map: 'salt', kind: 'run', name: 'Mirror to sky', text: 'The whole way from the flooded salt to the top of the painted hills, over both knife ridges.', from: -1, to: 12, time: 'Golden', pay: 1300000, after: 26, gold: 2.8 },
  { id: 'b1', map: 'bloom', kind: 'haul', name: 'Tea for the high village', text: 'Porcelain and tea, up the river, over the field walls and along the hanging road. Nothing may fall off.', from: -1, to: 7, time: 'Morning', pay: 560000, after: 13, fragile: .9, gold: 2.9 },
  { id: 'b2', map: 'bloom', kind: 'rescue', name: 'Festival guests', text: 'A wagon full of guests has slid off the field wall, just below the village. Winch it back to the road.', from: 4, at: 7, pay: 560000, after: 17, stuck: { veh: 'wagon', paint: '#8f1a10' } },
  { id: 'b3', map: 'bloom', kind: 'run', name: 'From blossom to snow', text: 'River, rice, village, cedar and ice in a single day. The shrine keeper is waiting.', from: -1, to: 14, time: 'Morning', pay: 1400000, after: 28, gold: 2.8 },
  { id: 'k1', map: 'leh', kind: 'run', name: 'Open the pass', text: 'The snow walls of Zoji La have just been cut. Be the first over the top and through the Suru at Kargil.', from: -1, to: 2, time: 'Morning', pay: 480000, after: 12, gold: 3.4 },
  { id: 'k2', map: 'leh', kind: 'haul', name: 'Lamps for Lamayuru', text: 'Glass butter lamps for the monastery festival. Up the steps of Namika La and over Fotu La without breaking them.', from: 4, to: 8, pay: 580000, after: 16, fragile: 1, gold: 3 },
  { id: 'k3', map: 'leh', kind: 'run', name: 'Zoji La to Leh', text: 'The whole highway: three passes, the Moonland and two rivers, up to the red temple above Leh before the light goes.', from: -1, to: 17, time: 'Golden', pay: 1400000, after: 29, gold: 2.8 },
  { id: 'n1', map: 'nubra', kind: 'haul', name: 'Oxygen for Khardung La', text: 'The medical post on the pass is out of oxygen. Take the cylinders up the snow shelf and the icy steps.', from: -1, to: 4, pay: 540000, after: 14, fragile: .9, gold: 2.9 },
  { id: 'n2', map: 'nubra', kind: 'rescue', name: 'Off the road at Khalsar', text: 'A family wagon went off the road below Khardung village. Winch it back up.', from: 7, at: 8, s: 1494, time: 'Overcast', pay: 600000, after: 18, stuck: { veh: 'wagon', paint: '#e9e4d6' } },
  { id: 'n3', map: 'nubra', kind: 'run', name: 'The road to Turtuk', text: 'Over the great pass, across the cold dunes of Hunder and along the Shyok to the last village.', from: -1, to: 15, time: 'Morning', pay: 1400000, after: 30, gold: 2.8 },
  { id: 'p1', map: 'pangong', kind: 'run', name: 'First light on Pangong', text: 'Over Chang La and through the Tangtse gorge, to be at the water when the sun reaches it.', from: -1, to: 5, time: 'Morning', pay: 560000, after: 15, gold: 3.2 },
  { id: 'p2', map: 'pangong', kind: 'collect', name: 'Night sky meters', text: 'Five instruments between Chushul and Hanle measure how dark the sky is. Collect them for the observatory.', from: 8, to: 12, count: 5, time: 'Night', pay: 640000, after: 19, gold: 3 },
  { id: 'p3', map: 'pangong', kind: 'run', name: 'Road in the sky', text: 'From Zingral to Umling La at 5,798 metres. One of the highest roads anyone has ever built.', from: -1, to: 17, pay: 1600000, after: 32, gold: 2.8 },
  { id: 't1', map: 'moriri', kind: 'haul', name: 'Wool from Korzok', text: 'Take the herders their winter supplies, past the salt bog of Tso Kar and along the lake.', from: 3, to: 6, pay: 560000, after: 15, fragile: .8, gold: 3 },
  { id: 't2', map: 'moriri', kind: 'rescue', name: 'Lost on the More Plains', text: 'No road signs, no trees, and one wagon that drove the wrong way. Find it and pull it out.', from: 6, at: 7, time: 'Golden', pay: 620000, after: 20, stuck: { veh: 'wagon', paint: '#7a2d18' } },
  { id: 't3', map: 'moriri', kind: 'run', name: 'Down the Gata Loops', text: 'Two high passes, two lakes, the plains and the hairpins: the whole southern road to Sarchu.', from: -1, to: 15, time: 'Golden', pay: 1500000, after: 33, gold: 2.8 }
];
export const KINDS = { run: 'Timed run', haul: 'Delivery', collect: 'Search', rescue: 'Recovery', clean: 'Careful driving' };
export const MEDALS = ['', 'Bronze', 'Silver', 'Gold'], MULT = [0, 1, 1.25, 1.5], REPEAT = .4, HARD_PAY = 1.5;

export class Career {
  constructor(store) { this.store = store; this.load(store.get('career', null)); }
  load(d) { d = d && typeof d === 'object' ? d : {}; this.cash = Number.isFinite(d.cash) ? Math.max(0, d.cash) : 60000; this.own = new Set(Array.isArray(d.own) ? d.own.filter(k => typeof k === 'string') : []); this.found = new Set(Array.isArray(d.found) ? d.found.filter(k => typeof k === 'string') : []); this.refund = 0; for (const k of [...this.own]) { const [v, p, id] = k.split('.'); if (!OLD[v]) continue; this.refund += p ? PRICE[p]?.[id] || OLDP[id] || 0 : OLD[v]; this.own.delete(k); } this.cash += this.refund; this.done = {}; for (const m of MISSIONS) if (d.done?.[m.id] > 0) this.done[m.id] = Math.min(3, d.done[m.id] | 0); this.fleet = {}; for (const v of FLEET) if (this.has(v)) this.fleet[v] = this.paid(clean({ ...d.fleet?.[v], veh: v })); this.veh = this.fleet[d.veh] ? d.veh : 'six'; if (this.refund) this.save(); }
  save() { this.store.set('career', { cash: this.cash, own: [...this.own], done: this.done, fleet: this.fleet, veh: this.veh, found: [...this.found] }); }
  reset() { this.load(null); this.save(); }
  get count() { return Object.keys(this.done).length; }
  open(m) { return this.count >= m.after; }
  has(veh, k, id) { return k == null ? !VEH_PRICE[veh] || this.own.has(veh) : !priceOf(veh, k, id) || this.own.has(`${veh}.${k}.${id}`); }
  bill(b) { const l = []; if (!this.has(b.veh)) l.push([b.veh, VEHICLES[b.veh].name, VEH_PRICE[b.veh]]); for (const k in PARTS) if (optsFor(k, b.veh).length && !this.has(b.veh, k, b[k])) l.push([`${b.veh}.${k}.${b[k]}`, optsFor(k, b.veh).find(o => o.id === b[k]).name, priceOf(b.veh, k, b[k])]); return l; }
  cost(b) { return this.bill(b).reduce((s, x) => s + x[2], 0); }
  buy(b) { const c = this.cost(b); if (c > this.cash) return false; this.cash -= c; for (const [k] of this.bill(b)) this.own.add(k); this.keep(b); return true; }
  keep(b) { this.fleet[b.veh] = clean(b); this.veh = b.veh; this.save(); }
  look(b) { if (this.has(b.veh)) { this.fleet[b.veh] = this.paid(b); this.save(); } } // paint and other free choices are kept at once, unpaid parts are not
  find(id, pay) { if (this.found.has(id)) return 0; this.found.add(id); this.cash += pay; this.save(); return pay; }
  paid(b) { const o = { ...b }, d = defaults(b.veh); for (const k in PARTS) if (optsFor(k, b.veh).length && !this.has(b.veh, k, b[k])) o[k] = d[k]; return clean(o); } // the same truck without unpaid parts
  reward(m, medal, cargo = 100, hard = false) { const again = !!this.done[m.id]; return Math.round(m.pay * MULT[medal] * (.5 + .5 * cargo / 100) * (again ? REPEAT : 1) * (hard ? HARD_PAY : 1) / 1000) * 1000; }
  finish(m, medal, cargo, hard) { const pay = this.reward(m, medal, cargo, hard), before = this.count, was = MISSIONS.filter(q => this.open(q)); this.cash += pay; this.done[m.id] = Math.max(this.done[m.id] || 0, medal); this.save(); return { pay, first: this.count > before, opened: MISSIONS.filter(q => this.open(q) && !was.includes(q)) }; }
}

// ---------- placing things on the map ----------
const treeNear = (x, z, r) => T.treesNear(x, z).some(t => Math.hypot(t.x - x, t.z - z) < r + (t.r || .3));
function wayOut(p, off, room) { // is there a drivable straight line from the trail out to this offset?
  let y0 = T.sample(T.P, p.x, p.z); const s = Math.sign(off); for (let d = 1; d <= Math.abs(off) + room; d++) { const x = p.x - p.tz * d * s, z = p.z + p.tx * d * s, y = T.sample(T.P, x, z); if (Math.abs(x) > T.HALF - 25 || Math.abs(z) > T.HALF - 25 || Math.abs(y - y0) > .42 || treeNear(x, z, room) || T.isRock(x, z) || T.waterLevel(x, z) > y - .1) return false; y0 = y; } return true;
}
export function spot(s, near, far, room = 1.9) { // the closest suitable place to s, away from the trail
  for (let e = 0; e < 60; e += 2) for (const ds of e ? [e, -e] : [0]) { const q = s + ds; if (q < 12 || q > T.TRAIL_LEN - 12) continue; const p = T.trailAt(q); for (let o = far; o >= near; o -= 2) for (const k of [1, -1]) { if (!wayOut(p, o * k, room)) continue; const x = p.x - p.tz * o * k, z = p.z + p.tx * o * k; if (T.trailDist(x, z) < near * .8) continue; return { x, z, s: p.s, off: o * k, yaw: Math.atan2(p.tz * k, -p.tx * k) }; } }
  const p = T.trailAt(s); return { x: p.x - p.tz * 4, z: p.z + p.tx * 4, s, off: 4, yaw: Math.atan2(p.tx, p.tz), poor: true };
}
export function plan(m) { // turn a mission into goals on the loaded map
  const C = T.CHECKPOINTS, s0 = m.from < 0 ? 6 : C[m.from].s, r = { m, start: s0, goals: [], cargo: 100, phase: 0 }; let L;
  if (m.kind === 'collect') { const s1 = C[m.to].s; L = s1 - s0; for (let i = 0; i < m.count; i++) { const p = spot(s0 + L * (i + .6) / m.count, 9, 26); r.goals.push({ x: p.x, z: p.z, r: 5, name: 'Beacon', tip: 'Drive right up to it.', poor: p.poor }); } r.gold = L * 1.35 / m.gold + 8 * m.count; r.silver = r.gold * 1.6; }
  else if (m.kind === 'rescue') { const p = spot(m.s ?? C[m.at].s - 14, 10, 16, 2.1); r.stuck = p; r.goals = [{ x: p.x, z: p.z, r: 17, name: 'Stranded wagon', tip: 'Stop on the trail and point your nose at it.' }, { x: p.x, z: p.z, manual: true, name: 'Pull it to the trail', tip: 'Hook up with F, hold Space, or reverse gently.' }]; r.gold = Math.abs(p.s - s0) / 3.6 + 55; r.silver = r.gold * 1.9; }
  else { r.goals = C.slice(m.from + 1, m.to + 1).map(c => ({ ...c, r: 7 })); L = C[m.to].s - s0; r.gold = L / m.gold; r.silver = r.gold * 1.45; }
  return r;
}
export const medalFor = (r, time) => time <= r.gold ? 3 : time <= r.silver ? 2 : 1;
export function missionBuild(m, own) { return m.lend ? clean({ ...defaults(PRESETS[m.lend].veh || 'six'), ...PRESETS[m.lend] }) : m.rear?.[own.veh] ? clean({ ...own, cargo: m.rear[own.veh] }) : own; }
