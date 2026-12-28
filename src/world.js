// Everything you see except the truck: ground, forest, grass, rocks, water, mountains, sky.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './terrain.js';
import { U, patch, cutout, GLSL } from './materials.js';
import { rockGeos, rockMatrix, logMatrix, logGeo } from './shapes.js';
const { CELL, HALF, N } = T;

const LAYER_GLSL = /*glsl*/`
uniform mediump sampler2DArray uDiff,uNrm;
void layg(int l,vec2 uv,vec2 dx,vec2 dy,float far,out vec3 c,out vec3 n){vec3 k=vec3(uv,float(l));c=vec3(0);n=vec3(0);
 if(far<1.){c=textureGrad(uDiff,k,dx,dy).rgb*(1.-far);n=textureGrad(uNrm,k,dx,dy).rgb*(1.-far);}
 if(far>0.){vec3 q=vec3(uv*.23+.37,float(l));dx*=.23;dy*=.23;c+=textureGrad(uDiff,q,dx,dy).rgb*far;n+=textureGrad(uNrm,q,dx,dy).rgb*far;}}
void tri(int l,vec3 p,vec3 gn,float s,float far,out vec3 c,out vec3 wn,out float h){vec3 b=max(pow(abs(gn),vec3(6.))-.03,0.);b/=b.x+b.y+b.z;c=vec3(0);h=0.;vec3 o=vec3(0),a,n;vec3 X=dFdx(p)*s,Y=dFdy(p)*s;
 if(b.x>.03){layg(l,vec2(p.z,p.y)*s,X.zy,Y.zy,far,a,n);c+=a*b.x;h+=n.b*b.x;o+=b.x*vec3(0,n.g*2.-1.,n.r*2.-1.);}
 if(b.y>.03){layg(l,vec2(p.x,-p.z)*s,vec2(X.x,-X.z),vec2(Y.x,-Y.z),far,a,n);c+=a*b.y;h+=n.b*b.y;o+=b.y*vec3(n.r*2.-1.,0,-(n.g*2.-1.));}
 if(b.z>.03){layg(l,vec2(p.x,p.y)*s,X.xy,Y.xy,far,a,n);c+=a*b.z;h+=n.b*b.z;o+=b.z*vec3(n.r*2.-1.,n.g*2.-1.,0);}
 wn=normalize(gn+o*1.1);}
// red rock in layers, or black lava rock: k is how much bare rock there is
vec3 land_(vec3 c,vec3 p,float k){float L=dot(c,vec3(.3,.5,.2));if(uMapK<2.5){float y=p.y+vn(p.xz*.045)*7.+vn(p.xz*.4)*.7,a=vn(vec2(y*.33,3.5)),b=vn(vec2(y*1.7,9.5));vec3 r=mix(vec3(2.3,.86,.42),vec3(2.5,1.42,.86),smoothstep(.52,.72,a));r=mix(r,vec3(1.5,.52,.3),smoothstep(.36,.2,a)*.8)*(.74+.5*b);return L*mix(vec3(2.05,.98,.52)*(.85+.3*vn(p.xz*.06)),r,k);}
 float t=vn(p.xz*.05+3.)*.6+vn(p.xz*.3)*.4;vec3 r=mix(vec3(.4,.37,.38),vec3(.72,.4,.29),smoothstep(.5,.72,t+smoothstep(60.,115.,p.y)*.2));return L*mix(r*.56,r*.74,k);}`;

// ---------- ground ----------
const WEDGES = 16;
function groundGeometry(M = 160, levels = 6) {
  const pos = [], idx = []; let base = 0;
  for (let l = 0; l < levels; l++) { const s = CELL * 2 ** l, h = M / 2, q = M / 4;
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) pos.push(i * s, l, j * s);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { if (l && i >= q && i < M - q && j >= q && j < M - q) continue; const a = base + j * (M + 1) + i, b = a + 1, c = a + M + 1, d = c + 1; (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    base += (M + 1) ** 2; }
  // sort into a near disc and 16 wedges around it, so the ground behind the camera need not be drawn
  const bins = Array.from({ length: WEDGES + 1 }, () => []); for (let i = 0; i < idx.length; i += 3) { let x = 0, z = 0, q = 0; for (let k = 0; k < 3; k++) { const a = idx[i + k] * 3; x += pos[a]; z += pos[a + 2]; q = Math.max(q, Math.hypot(pos[a], pos[a + 2])); } bins[q < 17 ? 0 : 1 + Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1 * WEDGES) % WEDGES].push(idx[i], idx[i + 1], idx[i + 2]); }
  idx.length = 0; const starts = []; for (const b of bins) { starts.push(idx.length); for (const v of b) idx.push(v); } starts.push(idx.length);
  const g = new THREE.BufferGeometry(); g.userData.starts = starts; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); return g;
}
function ground() {
  const uCenter = { value: new THREE.Vector2() };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
    key: 'ground', uniforms: { uCenter, uDiff: U.uDiff, uNrm: U.uNrm }, vPars: 'uniform vec2 uCenter;',
    vBegin: /*glsl*/`{float lv=position.y,s=CELL*exp2(lv);vec2 w=clamp(position.xz+uCenter,vec2(-HALF+.6),vec2(HALF-.9));ivec2 g=ivec2(floor((w+HALF)/CELL+.5));
      float hh=hAt(g);int st=int(exp2(lv)+.5);ivec2 e=(ivec2(floor(position.xz/s+.5))&1)*st;float r=max(abs(position.x),abs(position.z))/(s*80.);
      if(lv>-.5){float k=smoothstep(.72,.96,r);if(k>0.){float a=(e.x!=0&&e.y!=0)?.5*(hAt(g+ivec2(e.x,e.y))+hAt(g-ivec2(e.x,e.y))):.5*(hAt(g+e)+hAt(g-e));hh=mix(hh,a,k);}}
      transformed=vec3(float(g.x)*CELL-HALF,hh,float(g.y)*CELL-HALF);}`,
    fPars: LAYER_GLSL + 'vec3 gN,gE=vec3(0);float gR;uniform vec3 uUG,uUGs;uniform vec4 uUGp;',
    fEnd: 'outgoingLight+=gE;if(uUG.r+uUG.g+uUG.b>.01){vec2 d=vWP.xz-uUGp.xy,q=max(abs(vec2(d.x*uUGp.w-d.y*uUGp.z,d.x*uUGp.z+d.y*uUGp.w-uUGs.z))-uUGs.yx,0.);outgoingLight+=uUG*diffuseColor.rgb*exp(-dot(q,q)*3.5)*3./(1.+dot(uSunCol,vec3(2.)));}',
    fMap: /*glsl*/`{
      vec2 p=vWP.xz;vec2 cuv=(p+HALF)/(2.*HALF)+.5/${N}.;vec4 ct=texture2D(uC,cuv),bi=texture2D(uB,wuv(p)),sf=texture2D(uS,wuv(p));vec2 nx=ct.rg*2.-1.;vec3 gn=normalize(vec3(nx.x,sqrt(max(.02,1.-dot(nx,nx))),nx.y));
      float dist=length(vWP-cameraPosition),far=smoothstep(22.,40.,dist),mac=vn(p*.07)*.6+vn(p*.31)*.4,slope=1.-gn.y;
      float brk=vn(p*1.7)*.6+vn(p*5.3)*.4,sand=smoothstep(.2,.7,sf.r+(brk-.5)*.5*(1.-sf.r)),sno=smoothstep(.16,.46,sf.g+(brk-.5)*.34),rv=smoothstep(.25,.7,sf.a+(brk-.5)*.3);sno*=1.-smoothstep(.3,.5,slope+(mac-.5)*.2);
      float mud=bi.b,tr=min(1.,bi.g+ct.b*(1.-mud)*.9);float rk=smoothstep(.2,.36,slope+(mac-.5)*.12-mud*.3+bi.a*(.17+.2*step(1.5,uMapK)*step(uMapK,2.5))*(1.-rv))*(1.-sand);
      float w1=bi.r*(1.-tr),w2=tr,w3=mud,w5=bi.a*(1.-tr*.75),w0=max(0.,1.-w1-w2-w3-w5),kk=(1.-rk)*(1.-sno)*(1.-rv)*(1.-sand);w0*=kk;w1*=kk;w2*=kk;w3*=kk;w5*=kk;float w7=sno,w8=rv*(1.-sno),w6=sand*(1.-rv)*(1.-sno);
      vec2 uv=vec2(p.x,-p.y),X=dFdx(uv),Y=dFdy(uv);vec3 c=vec3(0),n=vec3(0),lc,ln;float sum=1e-4,rg=0.,lh,lb,mudh=.5,rvh=.5;
      float cut=max(.04,max(max(max(w0,w1),max(w2,w3)),max(max(w5,w6),max(max(w7,w8),rk)))-.72);
      #define ADD(I,W,S,NK,RG,CF) if(W>cut){layg(I,uv*S,X*S,Y*S,far,lc,ln);lh=ln.b;lb=exp2((W+lh*.55)*13.)*min(1.,(W-.04)*8.);ln=normalize(gn+vec3((ln.r*2.-1.)*NK,0,-(ln.g*2.-1.)*NK));sum+=lb;c+=(CF)*lb;n+=ln*lb;rg+=RG*lb;}
      ADD(0,w0,.36,1.1,.96,lc)
      ADD(1,w1,.42,1.1,.93,lc)
      ADD(2,w2,.27,1.1,.93,lc)
      if(w3>.04){ADD(3,w3,.3,1.35,.8,lc)mudh=lh;}
      ADD(5,w5,.26,1.1,.9,lc)
      ADD(6,w6,.13,1.5,.92,lc*vec3(1.75,1.3,.86)*(.86+.3*mac))
      ADD(7,w7,.24,1.1,.7,min(lc*vec3(2.,2.06,2.16),vec3(.86)))
      if(w8>.04){ADD(8,w8,.42,1.1,.8,lc*1.15)rvh=lh;}
      if(rk>cut){tri(4,vWP,gn,.17,far,lc,ln,lh);lb=exp2((rk+lh*.55)*13.)*min(1.,(rk-.04)*8.);sum+=lb;c+=lc*lb;n+=ln*lb;rg+=.84*lb;}
      if(n==vec3(0))n=gn;
      c/=sum;n=normalize(n);rg/=sum;
      c*=mix(mix(.72,1.22,mac),1.,max(sno,sand));float gr=w0;if(uMapK<1.5){c=mix(c,c*vec3(.5,.62,.34)+vec3(.003,.008,.001),gr);c=mix(c,c*vec3(1.2,1.06,.92),rk*.6);}else c=land_(c,vWP,max(rk,bi.a*.7*(1.-tr)));
      float wet=mud*clamp(max(smoothstep(uWater+1.,uWater+.12,vWP.y+(mudh-.5)*.25),ct.a*.85),0.,1.);
      wet=max(wet,mud*.35);c*=mix(1.,.5,wet);c=mix(c,c*vec3(1.2,1.,.78),mud);rg=mix(rg,.24+.3*(1.-mudh),wet);n=normalize(mix(n,gn,wet*.35));c*=1.-ct.b*(1.-mud)*mix(.3,.2,max(sno,sand));{float rw=rv*smoothstep(uWater+.55,uWater+.05,vWP.y+(rvh-.5)*.3);c*=mix(1.,.42,rw);rg=mix(rg,.22,rw);}
      if(uMapK>2.5){if(sf.b>.01){ // lava: a dark skin drifting downhill over white-hot rock
        float l=smoothstep(.42,.6,sf.b+(brk-.5)*.22),cr=smoothstep(.02,.4,sf.b)*(1.-l);vec2 dn=gn.xz/max(gn.y,.3)*2.4+vec2(.12,.05);float f1=fract(uTime*.07),f2=fract(f1+.5);
        #define SK(F) (vn(p*.5-dn*F*3.+F*7.)*.55+vn(p*1.5-dn*F*3.+F*3.)*.3+vn(p*4.3-dn*F*3.)*.15)
        float a1=SK(f1),a2=SK(f2),sk=mix(a1,a2,abs(f1*2.-1.)),heat=smoothstep(.5,.3,sk),seam=smoothstep(.032,.0,abs(sk-.53));float edge=smoothstep(.95,.5,sf.b);heat=max(heat*.95,seam*.5)*(1.-edge*.55);
        vec3 glow=mix(vec3(.05,.003,.0005),mix(vec3(2.5,.34,.02),vec3(5.,1.5,.16),smoothstep(.55,1.,heat)),smoothstep(.06,.6,heat));gE=glow*l*(.85+.15*sin(uTime*.7+p.x*.2))+vec3(2.6,.34,.02)*cr*smoothstep(.09,.0,abs(vn(p*1.1)-.5))*smoothstep(.1,.36,sf.b);
        c=mix(c,vec3(.022,.018,.018)*(.6+sk),l);rg=mix(rg,.6,l);n=normalize(mix(n,gn+vec3(vn(p*2.)-.5,0.,vn(p*2.+9.)-.5)*.5,l*.8));}}
      else if(sf.b>.01){float ic=smoothstep(.25,.6,sf.b+(brk-.5)*.4),cr=smoothstep(.035,.0,abs(vn(p*.55+vn(p*2.)*.5)-.5))+.6*smoothstep(.03,0.,abs(vn(p*1.4+7.)-.5));vec3 ice=mix(vec3(.1,.2,.25),vec3(.3,.42,.48),mac)+cr*vec3(.22,.26,.28);float dust=smoothstep(.55,.8,vn(p*.4+3.)*.6+brk*.4);c=mix(c,mix(ice,vec3(.72,.76,.82),dust*.7),ic);rg=mix(rg,.09+dust*.5,ic);n=normalize(mix(n,gn,ic*.93));}
      if(vWP.y<uWater+.02)c*=.7;
      diffuseColor.rgb=c;gN=n;gR=rg;}`,
    fRough: 'roughnessFactor=gR;', fNormal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);'
  });
  const mesh = new THREE.Mesh(groundGeometry(), [m]); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = .5; // last of the solid things, so hidden ground costs nothing
  mesh.follow = p => { const s = CELL * 32; uCenter.value.set(Math.round((p.x + HALF) / s) * s - HALF, Math.round((p.z + HALF) / s) * s - HALF); };
  const d = new THREE.Vector3(), g = mesh.geometry, st = g.userData.starts, total = st[WEDGES + 1]; g.addGroup(0, total, 0);
  mesh.cull = cam => { cam.getWorldDirection(d); g.clearGroups(); const hl = Math.hypot(d.x, d.z); if (hl < .75) return g.addGroup(0, total, 0);
    const lim = Math.cos(Math.min(3, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect / hl) + .2)), cx = cam.position.x - uCenter.value.x, cz = cam.position.z - uCenter.value.y; let from = 0; g.addGroup(0, st[1], 0);
    for (let w = 0; w <= WEDGES; w++) { let see = false; if (w < WEDGES) for (let e = 0; e < 3 && !see; e++) { const a = (w + e / 2) / WEDGES * 2 * Math.PI, x = Math.sin(a), z = Math.cos(a); for (const q of [14, 20, 32, 60, 140, 700]) { const X = x * q - cx, Z = z * q - cz, l = Math.hypot(X, Z); if (l < 5 || (X * d.x + Z * d.z) / (l * hl) > lim) { see = true; break; } } }
      if (see) { if (!from) from = w + 1; } else if (from) { g.addGroup(st[from], st[w + 1] - st[from], 0); from = 0; } } };
  return mesh;
}
// ---------- distant mountains ----------
function mountains() {
  const S = 480, R = 66, pos = [], idx = [], col = [], c = new THREE.Color();
  for (let r = 0; r < R; r++) { const k = (HALF - 1) * (1 + (Math.pow(1.056, r) - 1) * .55);
    for (let i = 0; i <= S; i++) { const t = i / S * 4, e = Math.floor(t) % 4, f = (t % 1) * 2 - 1, [ux, uz] = [[f, -1], [1, f], [-f, 1], [-1, -f]][e]; let x = ux * k, z = uz * k; const rd = Math.hypot(x, z), out = T.ss(HALF, HALF * 3.4, Math.max(Math.abs(x), Math.abs(z)));
      let y = r === 0 ? T.sample(T.H, x, z) - .3 : T.baseHeight(x, z); if (r) y += T.cur.far ? out * T.cur.far(x, z) : out * (90 + 330 * Math.pow(1 - Math.abs(T.fbm(x / 520, z / 520, 5)) * 1.75, 2) * T.ss(-.4, .3, T.noise(x / 1300 + 5, z / 1300)));
      pos.push(x, y, z); } }
  for (let r = 0; r < R - 1; r++) for (let i = 0; i < S; i++) { const a = r * (S + 1) + i, b = a + 1, d = a + S + 1; idx.push(a, b, d, b, d + 1, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; if (n.getY(S * 3) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  const m = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), { key: 'far', uniforms: { uDiff: U.uDiff, uNrm: U.uNrm }, fPars: LAYER_GLSL + 'varying vec3 vWN;', vPars: 'varying vec3 vWN;', vBegin: 'vWN=normal;',
    fMap: `{vec3 n=normalize(vWN);float k=vn(vWP.xz*.03)*.5+vn(vWP.xz*.11)*.35+vn(vWP.xz*.5)*.15;float tr=smoothstep(.42,.55,k+(n.y-.8)*.8)*(1.-smoothstep(150.,230.,vWP.y+k*60.));vec3 c=mix(vec3(.17,.145,.115)*(.7+k*.7),vec3(.022,.04,.018)*(.6+k),tr);if(uMapK>1.5){c=land_(vec3(uMapK<2.5?.2+k*.08:.1+k*.07),vWP,smoothstep(.93,.7,n.y));}float hi_=uMapK<-.5?95.:0.;float sn=smoothstep(.55,.75,n.y+(vWP.y+hi_-300.)*.0016+k*.15-.1)*smoothstep(210.,290.,vWP.y+hi_+k*50.)*step(uMapK,1.5);if(uMapK>.5&&uMapK<1.5){sn=max(sn,smoothstep(95.,150.,vWP.z+k*40.)*smoothstep(.45,.72,n.y+k*.2));float de=smoothstep(40.,75.,vWP.x+k*20.)*smoothstep(-66.,-40.,vWP.z)*smoothstep(110.,84.,vWP.z)*smoothstep(900.,380.,vWP.x);c=mix(c,vec3(.42,.28,.15)*(.8+k*.5),de);}diffuseColor.rgb=mix(c,vec3(.75,.8,.88),sn);lm_=vec4(1);}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
// ---------- trees ----------
function branchTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), r = T.rng(5); g.lineCap = 'round';
  const needles = (x0, y0, x1, y1, L, n) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l; g.strokeStyle = '#3a2c1d'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0; i < n; i++) { const t = i / n, s = i & 1 ? 1 : -1, a = .55 + r() * .5, q = L * (1 - t * .45) * (.7 + r() * .5), x = x0 + dx * t, y = y0 + dy * t, cx = Math.cos(a), sx = Math.sin(a) * s, v = 26 + r() * 40 + t * 30; g.strokeStyle = `rgb(${v * .62 + 8},${v + 14},${v * .42 + 6})`; g.lineWidth = 1.5 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (ux * cx - uy * sx) * q, y + (uy * cx + ux * sx) * q); g.stroke(); } };
  for (let k = 0; k < 15; k++) for (const s of [-1, 1]) { const t = .05 + k / 15 * .88, x = 6 + t * 480, len = (1 - t) * 92 + 26 + r() * 18; needles(x, 128, x + len * (.75 + r() * .15), 128 + s * len * .92, 21, 46); }
  needles(2, 128, 506, 128, 24, 150); return cutout(c, [34, 48, 22]);
}
function treeGeo(seed) { // unit = 1 m, about 14 m tall
  const r = T.rng(seed), Ht = 13 + r() * 2.5, fol = [], uv = [], nor = [], idx = []; let n = 0; const lv = 27;
  for (let k = 0; k < lv; k++) { const t = k / (lv - 1), y = 1.7 + (Ht - 2) * Math.pow(t, .92), L = (1 - t) * 2.75 + .42, c = t > .85 ? 3 : 5, a0 = r() * 6.28;
    for (let b = 0; b < c; b++) { const a = a0 + b / c * 6.283 + (r() - .5) * .9, l = L * (.55 + r() * .62), w = l * .36 + .13, up = .5 * t - .1 + (r() - .5) * .3, dr = .42 * (1 - t * .7) * (.6 + r() * .8), ro = (r() - .5) * 1.5, y0 = y + (r() - .5) * .75, ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < 3; i++) for (let j = -1; j < 2; j++) { const u = i / 2, o = u * l, yy = y0 + o * up - u * u * l * dr - Math.abs(j) * w * .26 + j * w * Math.sin(ro) * .5, q = j * w; fol.push(ca * o - sa * q, yy, sa * o + ca * q); uv.push(u, .5 + j * .5); const m = new THREE.Vector3(ca * (.45 + u * .5) - sa * j * .25, .55 + t * .3, sa * (.45 + u * .5) + ca * j * .25).normalize(); nor.push(m.x, m.y, m.z); }
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const p = n + i * 3 + j; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); } n += 9; } }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(fol, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); f.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); f.setIndex(idx);
  const tr = new THREE.CylinderGeometry(.03, .21, Ht, 9, 5, true); tr.translate(0, Ht / 2, 0); const p = tr.attributes.position, tu = tr.attributes.uv; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < .6) { const k = 1 + (.6 - y) * 1.1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } tu.setXY(i, tu.getX(i) * 1, y * .32); }
  tr.computeVertexNormals(); return { fol: f, trunk: tr, Ht };
}
const WIND = 'float ph_=0.;\n#ifdef USE_INSTANCING\nph_=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17;\n#endif\n';
function forest(renderer, tex, scene) {
  const map = branchTexture(), vars = [11, 23, 37].map(treeGeo), max = 1100, group = new THREE.Group(), fm = [], tm = [], im = [];
  const back = `{vec3 v_=normalize(vWP-cameraPosition);outgoingLight+=diffuseColor.rgb*uSunCol*lm_.r*(.05+.4*pow(max(dot(v_,uSunDir),0.),4.));}`;
  const leaf = patch(new THREE.MeshStandardMaterial({ defines: { STANDARD: '', KH_FAST: '' }, map, alphaTest: .42, side: THREE.DoubleSide, roughness: .8 }), { key: 'leaf', vBegin: WIND + 'transformed.xz+=(position.y*.004+uv.x*.035)*vec2(sin(uTime*1.3+ph_+position.y*.4),cos(uTime*1.1+ph_));', fMap: 'diffuseColor.rgb*=1.12;{float sn_=texture2D(uS,wuv(vWP.xz)).g;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88),smoothstep(.2,.7,sn_)*smoothstep(.42,.62,vn3(vLP*vec3(2.2,3.4,2.2))*.7+vn3(vLP*9.)*.3+.08)*.9);if(uMapK>1.5)diffuseColor.rgb=dot(diffuseColor.rgb,vec3(.33))*vec3(1.25,1.2,.72);}', fNormal: 'normal=normalize(vNormal);', fAO: 'ao_=min(1.,ao_*1.25);', fEnd: back });
  const bark = patch(new THREE.MeshStandardMaterial({ map: tex.bark, normalMap: tex.barkN, roughness: .95 }), { key: 'bark', fMap: 'diffuseColor.rgb*=uMapK>2.5?.22:.8;' });
  // photograph each tree for the distance
  const W = 256, HH = 512; vars.forEach((v, k) => {
    const s = new THREE.Scene(), mt = new THREE.MeshBasicMaterial({ map, alphaTest: .35, side: THREE.DoubleSide, vertexColors: true }), g = v.fol.clone(), p = g.attributes.position, cl = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)) / (.5 + (1 - p.getY(i) / v.Ht) * 2.7); cl.fill(.35 + .65 * Math.min(1, d), i * 3, i * 3 + 3); } g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    s.add(new THREE.Mesh(g, mt), new THREE.Mesh(v.trunk, new THREE.MeshBasicMaterial({ color: 0x3a2f26 }))); const cam = new THREE.OrthographicCamera(-3.6, 3.6, v.Ht + .3, 0, -20, 20), rt = new THREE.WebGLRenderTarget(W, HH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace, samples: 4 });
    const oc = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(); renderer.setClearColor(0x10180b, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(oc, oa);
    const cards = []; for (let a = 0; a < 3; a++) { const q = new THREE.PlaneGeometry(7.2, v.Ht + .3); q.translate(0, (v.Ht + .3) / 2, 0); q.rotateY(a * Math.PI / 3); const nn = q.attributes.normal, pp = q.attributes.position; for (let i = 0; i < nn.count; i++) { const m = new THREE.Vector3(pp.getX(i) * .2, .75, pp.getZ(i) * .2).normalize(); nn.setXYZ(i, m.x, m.y, m.z); } cards.push(q); }
    const mat = patch(new THREE.MeshStandardMaterial({ defines: { STANDARD: '', KH_FAST: '' }, map: rt.texture, alphaTest: .3, side: THREE.DoubleSide, roughness: .9 }), { key: 'imp', fNormal: 'normal=normalize(vNormal);', fMap: 'diffuseColor.rgb*=1.12;{float sn_=texture2D(uS,wuv(vWP.xz)).g;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.85),smoothstep(.2,.7,sn_)*smoothstep(.4,.62,vn3(vLP*vec3(2.2,3.4,2.2))*.7+vn3(vLP*7.)*.3+.08)*.85);}', fEnd: back });
    const mk = (g, m, c, sh) => { const o = new THREE.InstancedMesh(g, m, c); o.frustumCulled = false; o.castShadow = sh; o.receiveShadow = sh; o.count = 0; group.add(o); return o; };
    fm.push(mk(v.fol, leaf, max, true)); tm.push(mk(v.trunk, bark, max, true)); im.push(mk(mergeGeometries(cards), mat, 2400, false)); });
  scene.add(group); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), V = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), q2 = new THREE.Quaternion();
  const dir = new THREE.Vector3(); let near = 60, burnt = false;
  return { set near(v) { near = v; }, plant() { burnt = !!T.cur.burnt; for (const o of [...fm, ...im]) o.layers.set(burnt ? 31 : 0); for (const t of T.trees) t.m = new THREE.Matrix4().compose(V.set(t.x, t.y, t.z), Q.setFromAxisAngle(Y, t.ry), S.set(t.s * .95 * (t.w || 1), t.s, t.s * .95 * (t.w || 1))); }, update(cam, dt) { cam.getWorldDirection(dir); const n = [0, 0, 0], f = [0, 0, 0], px = cam.position.x, pz = cam.position.z, lim = Math.cos(Math.min(1.5, cam.fov * Math.PI / 360 * cam.aspect * 1.25 + .15));
      const hl = Math.hypot(dir.x, dir.z) || 1, steep = Math.abs(dir.y) > .75;
      for (const t of T.trees) { const dx = t.x - px, dz = t.z - pz, d = Math.hypot(dx, dz); if (d > 26 && !steep && (dx * dir.x + dz * dir.z) / (d * hl) < lim) continue; let m = t.m;
        if (t.shake > .02) { t.shake *= Math.exp(-dt * 1.6); t.sh = (t.sh || 0) + dt * 11; m = M.copy(t.m).multiply(new THREE.Matrix4().makeRotationX(Math.sin(t.sh) * Math.min(.05, t.shake * .012))); }
        if (d < (burnt ? 330 : near) && n[t.v] < max) { fm[t.v].setMatrixAt(n[t.v], m); tm[t.v].setMatrixAt(n[t.v]++, m); } else im[t.v].setMatrixAt(f[t.v]++, t.m); }
      for (let k = 0; k < 3; k++) { fm[k].count = tm[k].count = n[k]; im[k].count = f[k]; for (const o of [fm[k], tm[k], im[k]]) o.instanceMatrix.needsUpdate = true; } } };
}
// ---------- grass and ground plants placed entirely on the graphics card ----------
function bladeTexture(kind) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'), r = T.rng(kind ? 91 : 17);
  if (!kind) for (let i = 0; i < 58; i++) { const f = r() * 2 - 1, x = 128 + f * 62 + (r() - .5) * 14, h = (110 + r() * 142) * (1 - f * f * .35), b = f * 62 + (r() - .5) * 44, w = 2.4 + r() * 3, dry = r() < .24, v = 70 + r() * 70; const q = g.createLinearGradient(0, 256, 0, 256 - h); q.addColorStop(0, dry ? '#4d4224' : '#26331280'.slice(0, 7)); q.addColorStop(1, dry ? `rgb(${v + 85},${v + 62},${v + 5})` : `rgb(${v * .8 + 22},${v + 32},${v * .3 + 10})`); g.fillStyle = q; g.beginPath(); g.moveTo(x - w, 256); g.quadraticCurveTo(x - w * .6 + b * .2, 256 - h * .6, x + b, 256 - h); g.quadraticCurveTo(x + w * .8 + b * .2, 256 - h * .6, x + w, 256); g.fill(); }
  else for (let i = 0; i < 9; i++) { const a = -1.25 + i / 8 * 2.5 + (r() - .5) * .2, L = 150 + r() * 85; for (let k = 0; k < 26; k++) { const t = k / 26, x = 128 + Math.sin(a) * L * t, y = 254 - Math.cos(a * .8) * L * t + t * t * 60 * Math.abs(a), w = (1 - t) * 26 * Math.min(1, t * 6) + 3, v = 62 + r() * 46; g.strokeStyle = `rgb(${v * .7},${v + 22},${v * .35})`; g.lineWidth = 5 * (1 - t * .5); g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * w * s + Math.sin(a) * 7, y + Math.sin(a) * w * s - 8); g.stroke(); } } }
  return cutout(c, kind ? [50, 70, 28] : [72, 84, 34]);
}
function carpet({ side, step, geo, mat, key, h0, h1, dens, thresh }) {
  const n = side * side, g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = i % side; a[i * 2 + 1] = Math.floor(i / side); } g.setAttribute('cell', new THREE.InstancedBufferAttribute(a, 2)); g.instanceCount = n;
  const span = (side * step).toFixed(3), st = step.toFixed(3);
  patch(mat, { key, uniforms: { uDiff: U.uDiff, uNrm: U.uNrm }, vPars: 'attribute vec2 cell;varying float vT;varying vec3 vGN;', fPars: 'varying float vT;varying vec3 vGN;' + (key === 'peb' ? LAYER_GLSL : ''),
    vBegin: `{vec2 b=cell*${st};vec2 w=b+floor((uFocus.xz-b)/${span}+.5)*${span};vec2 id=floor(w/${st}+.5);float r1=h21(id),r2=h21(id+17.3),r3=h21(id+51.7);w+=(vec2(r1,r2)-.5)*${(step * .95).toFixed(3)};
     vec4 L=texture2D(uL,wuv(w)),bb=texture2D(uB,wuv(w)),ct=texture2D(uC,wuv(w));float d=${dens};float dist=length(w-uFocus.xz)/${(side * step / 2).toFixed(2)};float sc=step(r3,d*${thresh})*(.45+.55*smoothstep(.1,.75,d))*(1.-smoothstep(.72,1.,dist))*(1.-ct.b*${key === 'peb' ? '.3' : '.85'});
     float a=r2*6.283,h=mix(${h0},${h1},r1)*sc;mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a));vec3 q=position;${key === 'peb' ? 'q*=h;' : 'q.xz*=(.65+.35*sc)*mix(.7,1.15,r2)*step(.02,sc);q.y*=h;'}q.xz=R*q.xz;
     ${key === 'peb' ? '' : 'q.xz+=position.y*position.y*h*(vec2(sin(uTime*1.7+w.x*.35+w.y*.2),cos(uTime*1.3+w.y*.4))*.1+.05);'}
     vec2 n2=ct.rg*2.-1.;vGN=normalize(vec3(n2.x,1.,n2.y));transformed=sc<.02?vec3(0,-999,0):vec3(w.x+q.x,hBi(w)+q.y-${key === 'peb' ? '.25*h' : '.07'},w.y+q.z);vT=position.y;${key === 'peb' ? 'vGN=normalize(vec3(R*normal.xz,normal.y).xzy);' : ''}}`,
    ...(key === 'peb' ? { fMap: '{vec3 c,n;float h;tri(4,vWP*2.2,normalize(vGN),.5,0.,c,n,h);diffuseColor.rgb=uMapK>1.5?land_(c,vWP,1.):c*.95;}' } : { fMap: 'diffuseColor.rgb*=mix(.62,1.15,vT)*mix(.72,1.12,vn(vWP.xz*.2));if(uMapK>1.5)diffuseColor.rgb=dot(diffuseColor.rgb,vec3(.4))*vec3(2.1,1.6,.8);', fEnd: '{vec3 v_=normalize(vWP-cameraPosition);outgoingLight+=diffuseColor.rgb*uSunCol*lm_.r*getShadowMask_()*(.03+.45*vT*pow(max(dot(v_,uSunDir),0.),3.));}'.replace('*getShadowMask_()', '') }),
    fNormal: 'normal=normalize((viewMatrix*vec4(vGN,0.)).xyz);' });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; return m;
}
function tuft(w, planes, bend = 0) { const l = []; for (let i = 0; i < planes; i++) { const p = new THREE.PlaneGeometry(w, 1, 1, 2); p.translate(0, .5, 0); const u = p.attributes.uv; for (let k = 0; k < u.count; k++) u.setY(k, 1 - u.getY(k)); if (bend) p.rotateX(bend); p.rotateY(i * Math.PI / planes + .3); l.push(p); } return mergeGeometries(l); }
// ---------- water ----------
// three octaves of waves, worked out once and stored as slope and height; repeats every 29 m
const waveMap = () => { const N = 512, L = 32, r = T.rng(909), a = new Uint16Array(N * N * 4), h = [32, 64, 128].map(n => Float32Array.from({ length: n * n }, r)), H = THREE.DataUtils.toHalfFloat, S = t => t * t * (3 - 2 * t), D = t => 6 * t * (1 - t);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let gx = 0, gz = 0, s = 0; for (let o = 0; o < 3; o++) { const n = L << o, x = i / N * n, z = j / N * n, X = Math.floor(x), Z = Math.floor(z), u = x - X, v = z - Z, g = h[o], X1 = (X + 1) % n, Z1 = (Z + 1) % n, A = g[Z * n + X], B = g[Z * n + X1], C = g[Z1 * n + X], E = g[Z1 * n + X1], su = S(u), sv = S(v), top = A + (B - A) * su, bot = C + (E - C) * su; gx += ((B - A) * (1 - sv) + (E - C) * sv) * D(u) * .05; gz += (bot - top) * D(v) * .05; s += (top + (bot - top) * sv) / (o + 1); } const k = (j * N + i) * 4; a[k] = H(gx); a[k + 1] = H(gz); a[k + 2] = H(s / 1.83); a[k + 3] = H(1); }
  const t = new THREE.DataTexture(a, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
const WT = { uTint: { value: new THREE.Color() }, uClear: { value: 1 } };
function water() {
  const m = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .05, metalness: 0, transparent: true, envMapIntensity: 1.5 }), { key: 'water', uniforms: { uRip: { value: rip }, uWave: { value: waveMap() }, ...WT }, fPars: `uniform vec4 uRip[6];uniform vec3 uTint;uniform float uClear;float foam_=0.;
     vec2 flow_(vec2 p){float k=16./62.*cos(p.x/62.+.6)+6./23.*cos(p.x/23.);return normalize(vec2(1.,k));}
     uniform sampler2D uWave;vec3 wave_(vec2 q){return texture2D(uWave,q*(1.1/32.)).rgb;}`,
    fMap: `float dp_=uWater-hBi(vWP.xz);if(dp_<=0.)discard;diffuseColor.rgb=uTint;diffuseColor.a=smoothstep(0.,uClear,dp_)*.9+.05;
     vec2 wn_=vec2(0);if(uMapK>.5&&uMapK<1.5){vec2 p=vWP.xz,fd=flow_(p),sd=vec2(-fd.y,fd.x);float rz=-95.+16.*sin(p.x/62.+.6)+6.*sin(p.x/23.),off=p.y-rz,sp=2.3*(1.-.55*smoothstep(3.,12.,abs(off)));vec2 q=vec2(p.x*1.06,off);
      vec3 A=wave_(vec2((q.x-uTime*2.2)*.5,q.y)+vn(q*.35)*.8),B=wave_(vec2((q.x-uTime*1.5)*.62+9.,q.y*1.15+31.)),W=(A+B)*.5;wn_=(fd*W.x*.5+sd*W.y)*1.15;
      float edge=smoothstep(.42,.04,dp_),rough=smoothstep(.95,.35,dp_);foam_=smoothstep(.6,.78,W.z+edge*.2+rough*.07+(vn(q*3.+vec2(-uTime*4.,0.))-.5)*.16)*.9;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.78,.8),foam_*.85);diffuseColor.a=max(diffuseColor.a,foam_*.8*smoothstep(0.,.05,dp_));}`,
    fRough: 'roughnessFactor=mix(.05,.7,foam_);',
    fNormal: `{vec2 p=vWP.xz;vec2 g=wn_;if(uMapK<.5||uMapK>1.5)for(int i=0;i<3;i++){float f=1.6*exp2(float(i)),t=uTime*(.5+float(i)*.35);vec2 q=p*f+t*vec2(.6,.3);float e=.05,c=vnp(q);g+=vec2(vnp(q+vec2(e,0))-c,vnp(q+vec2(0,e))-c)/e*.018;}
      for(int i=0;i<6;i++){vec4 r=uRip[i];vec2 d=p-r.xy;float l=length(d)+.001;g+=d/l*cos(l*9.-uTime*11.)*exp(-l*.9)*r.z*.16;}normal=normalize((viewMatrix*vec4(-g.x,1.,-g.y,0.)).xyz);}` });
  const w = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m); w.receiveShadow = true; w.renderOrder = 1; w.fill = () => { const c = T.cur, p = c.plane; w.scale.set(p[2], 1, p[3]); w.position.set(p[0], c.level, p[1]); WT.uTint.value.setRGB(...c.tint); WT.uClear.value = c.clear; w.updateMatrixWorld(); }; return w;
}
// ---------- falling snow and blowing sand, wrapped around the camera ----------
function drift(n, box, vel, size, col, own) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), r = T.rng(n); for (let i = 0; i < n * 3; i++) a[i] = r(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const uAmt = { value: 0 }, v = l => `vec3(${l.map(x => x.toFixed(2)).join()})`;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uAmt, uTime: U.uTime, uFogC: U.uFogC, uSunCol: U.uSunCol, uPx: { value: 1 } }, vertexShader: `uniform float uTime,uAmt,uPx;varying float a;void main(){vec3 B=${v(box)};vec3 q=position+${v(vel)}*uTime/B-cameraPosition/B;q.x+=sin(uTime*.7+position.y*40.)*.012;vec3 w=(fract(q)-.5)*B+cameraPosition;vec4 p=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*p;float d=-p.z;a=step(position.x*.999,uAmt)*smoothstep(.6,2.5,d)*smoothstep(${(box[0] / 2).toFixed(1)},${(box[0] / 4).toFixed(1)},d);gl_PointSize=clamp(${size.toFixed(1)}*uPx/max(d,.1),1.2,9.);}`, fragmentShader: `uniform vec3 uFogC,uSunCol;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;float k=smoothstep(1.,.3,d)*a;if(k<.01)discard;gl_FragColor=vec4(${v(col)}*${own ? '2.' : '(uFogC*1.3+uSunCol*.35)'},k*.8);}` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; p.visible = false; p.amount = x => { uAmt.value = x; p.visible = x > .02; }; return p;
}
// a natural stone arch: a thick bent tube, roughened, standing across the trail
function archGeo({ w, h, t, seed }) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 22, 64, true), p = g.attributes.position, N = T.noise;
  for (let i = 0; i < p.count; i++) { const u = p.getY(i) + .5, a = Math.atan2(p.getX(i), p.getZ(i)), th = Math.PI * u, c = Math.cos(th), s = Math.sin(th), q = Math.sign(c) * Math.abs(c) ** .62 * w, y = Math.abs(s) ** .8 * h, leg = Math.abs(c), R = t * (.62 + .55 * leg ** 2) * (1 + N(u * 5 + seed, Math.sin(a) + seed) * .5 + N(u * 14, Math.cos(a) * 2 + seed) * .24 + Math.abs(N(y * .8, seed)) * .2);
    const nx = c * .55 / Math.hypot(c * .55, s), ny = s / Math.hypot(c * .55, s); p.setXYZ(i, q + nx * Math.cos(a) * R + N(y / 4, seed) * 1.2, y + ny * Math.cos(a) * R * .8, Math.sin(a) * R * .85 + N(q / 5, seed + 4) * 1.1); }
  g.computeVertexNormals(); return g;
}
// smoke standing over the crater, lit from below by the lava
function plume() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uN: U.uN, uFogC: U.uFogC, uSunCol: U.uSunCol }, vertexShader: 'varying vec2 q;void main(){q=uv;vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz,d=normalize(vec3(cameraPosition.x-c.x,0.,cameraPosition.z-c.z)),r=vec3(d.z,0.,-d.x);vec3 w=c+r*position.x+vec3(0.,position.y,0.)+vec3(.8,0.,.45)*uv.y*uv.y*120.;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec2 q;uniform sampler2D uN;uniform float uTime;uniform vec3 uFogC,uSunCol;float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uN,(i+f+.5)/256.,0.).r;}float f(vec2 p){return n(p)*.5+n(p*2.1+7.)*.27+n(p*4.3+3.)*.15+n(p*8.7)*.08;}
     void main(){float w=mix(.2,.95,pow(q.y,.6)),x=(q.x-.5)*2.;vec2 p=vec2(x*3.2/(.5+q.y),q.y*7.-uTime*.16);float k=f(p+f(p*.8+4.)*1.6),d=smoothstep(.34,.66,k+.24*(1.-abs(x)/w)-.12)*smoothstep(w,w*.45,abs(x))*smoothstep(0.,.05,q.y)*smoothstep(1.,.45,q.y);float s=f(p+vec2(.35,.3));vec3 c=(uFogC*.26+uSunCol*.05)*(.45+1.3*clamp(.5+(k-s)*3.,0.,1.));c+=vec3(1.5,.24,.03)*exp(-q.y*17.)*(.3+k);gl_FragColor=vec4(c,d*.86);}` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(190, 330, 1, 12).translate(0, 165, 0), m); o.renderOrder = 5; o.frustumCulled = false; o.visible = false; return o;
}
export const rip = Array.from({ length: 6 }, () => new THREE.Vector4());
// ---------- sky ----------
export const SKY = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGl: { value: new THREE.Color() }, uCl: { value: new THREE.Color() }, uCd: { value: new THREE.Color() }, uCov: { value: .5 }, uStar: { value: 0 }, uDisc: { value: 1 } };
function sky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...SKY, uTime: U.uTime, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFogC: U.uFogC, uFogSun: U.uFogSun }, vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 uZen,uHor,uGl,uCl,uCd,uSunDir,uSunCol,uFogC,uFogSun;uniform float uTime,uCov,uStar,uDisc;
    float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float f(vec2 p){float a=.5,s=0.;mat2 r=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*n(p);p=r*p;a*=.5;}return s;}
    void main(){vec3 r=normalize(d);float y=max(r.y,0.);float sd=max(dot(r,uSunDir),0.);vec3 c=mix(uHor,uZen,pow(y,.48));c+=uGl*(pow(sd,5.)*.35+pow(sd,60.)*.7)*(1.-y*.5);
     if(uStar>0.&&r.y>0.){vec2 q=r.xz/(r.y+.35)*150.;float s=h(floor(q));c+=uStar*step(.9965,s)*smoothstep(.5,.1,length(fract(q)-.5))*vec3(.9,.95,1.);}
     float k=smoothstep(.9994,.99975,sd)*uDisc;c+=uSunCol*k*22.;
     if(r.y>.015){vec2 p=r.xz/(r.y+.12)*1.35+uTime*.0025;float a=f(p),b=f(p+uSunDir.xz*.13+vec2(.02));float m=smoothstep(uCov,uCov+.26,a);float lit=clamp(.55+(a-b)*3.2,0.,1.);vec3 cc=mix(uCd,uCl,lit)+uGl*pow(sd,6.)*.8*(1.-m*.6);c=mix(c,cc,m*smoothstep(.015,.22,r.y)*.92);}
     vec3 fc=uFogC+uFogSun*pow(sd,7.);c=mix(fc,c,smoothstep(-.01,.17,r.y));gl_FragColor=vec4(c,1.);}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}
const C = (r, g, b) => new THREE.Color(r, g, b);
export const TIMES = {
  Morning: { sun: [-.72, .34, -.5], col: C(1, .74, .5), int: 4.2, zen: C(.13, .27, .52), hor: C(.62, .6, .58), gl: C(1, .55, .25), cl: C(1.05, .92, .82), cd: C(.4, .43, .52), cov: .5, fog: C(.5, .54, .6), fs: C(.75, .42, .2), fd: .0036, env: 1, exp: 1.25 },
  Noon: { sun: [.42, .86, .3], col: C(1, .95, .87), int: 4.6, zen: C(.09, .24, .58), hor: C(.5, .64, .8), gl: C(.4, .38, .3), cl: C(1.15, 1.14, 1.12), cd: C(.5, .55, .64), cov: .47, fog: C(.48, .58, .7), fs: C(.2, .18, .13), fd: .0019, env: 1, exp: .95 },
  Golden: { sun: [.66, .25, -.7], col: C(1, .56, .26), int: 5, zen: C(.12, .2, .4), hor: C(.78, .55, .38), gl: C(1.3, .55, .16), cl: C(1.25, .82, .56), cd: C(.36, .3, .36), cov: .46, fog: C(.5, .42, .38), fs: C(1.05, .48, .14), fd: .0027, env: 1.1, exp: 1.6 },
  Overcast: { sun: [.3, .8, -.4], col: C(.85, .9, 1), int: 1.5, zen: C(.36, .4, .46), hor: C(.55, .58, .62), gl: C(.1, .1, .1), cl: C(.62, .65, .7), cd: C(.32, .35, .4), cov: .22, fog: C(.5, .54, .58), fs: C(.02, .02, .02), fd: .0072, env: 1.05, exp: .95 },
  Night: { sun: [-.4, .55, .5], col: C(.5, .65, 1), int: .34, zen: C(.006, .011, .026), hor: C(.018, .028, .05), gl: C(.03, .04, .07), cl: C(.045, .055, .085), cd: C(.01, .013, .022), cov: .55, fog: C(.014, .021, .037), fs: C(.01, .014, .024), fd: .0036, env: .9, exp: 1.25, star: 1.1, disc: .12 }
};
export function buildWorld(renderer, scene, tex) {
  const w = { }; w.ground = ground(); scene.add(w.ground); w.far = null; let logMeshes = [];
  const hi = rockGeos(6), lo = rockGeos(2);
  const rm = patch(new THREE.MeshStandardMaterial({ roughness: .86 }), { key: 'rock', uniforms: { uDiff: U.uDiff, uNrm: U.uNrm }, vPars: 'varying vec3 vWN;', vBegin: '#ifdef USE_INSTANCING\nvWN=normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));\n#endif', fPars: 'varying vec3 vWN;vec3 gN;' + LAYER_GLSL,
    fMap: `{vec3 n=normalize(vWN),c,wn;float h;tri(4,vWP,n,.42,smoothstep(28.,50.,length(vWP-cameraPosition)),c,wn,h);vec4 bi=texture2D(uB,wuv(vWP.xz));float k=vn(vWP.xz*.9+vWP.y);c*=mix(.75,1.15,k);c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.98,1.,.96),.45*(1.-bi.a));float ms=smoothstep(.55,.9,wn.y+k*.3-.12)*(1.-bi.a)*(1.-bi.b)*step(uMapK,1.5);if(uMapK>1.5)c=land_(c,vWP,1.);c=mix(c,vec3(.075,.095,.03)*(.6+k),ms*.75);{vec4 sf=texture2D(uS,wuv(vWP.xz));c=mix(c,vec3(.76,.8,.86),smoothstep(.2,.6,sf.g)*smoothstep(.5,.72,wn.y+k*.25-.1));c=mix(c,c*vec3(1.5,1.12,.75),sf.r*.6);float rw=sf.a*smoothstep(uWater+.45,uWater+.05,vWP.y+k*.2);c*=mix(1.,.45,rw);}float gd=vWP.y-hBi(vWP.xz);c*=mix(.5,1.,smoothstep(-.05,.35,gd));diffuseColor.rgb=c;gN=wn;}`, fNormal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);' });
  const mk = (g, n, sh) => { const o = new THREE.InstancedMesh(g, rm, n); o.castShadow = sh; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; scene.add(o); return o; }, R = hi.map(g => mk(g, 500, true)), L = lo.map(g => mk(g, 700, false));
  const lm = patch(new THREE.MeshStandardMaterial({ map: tex.bark, normalMap: tex.barkN, roughness: .95 }), { key: 'log' });
  const arch = []; w.populate = () => {
    for (const o of arch) { scene.remove(o); o.geometry.dispose(); o.dispose(); } arch.length = 0; for (const a of T.arches) { const o = new THREE.InstancedMesh(archGeo(a), rm, 1); o.setMatrixAt(0, new THREE.Matrix4().makeRotationY(a.yaw).setPosition(a.x, a.y, a.z)); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); arch.push(o); } const vent = T.cur.vent; w.plume.visible = w.embers.visible = !!vent; if (vent) w.plume.position.set(...vent); // everything that belongs to one map; terrain data must be ready
    for (const r of T.rocks) { r.m = rockMatrix(r); T.stamp(hi[r.v].attributes.position, hi[r.v].index, r.m, 1); r.sz0 = Math.max(r.sx, r.sz); }
    for (const o of logMeshes) { scene.remove(o); o.geometry.dispose(); } logMeshes = T.logs.map(l => { const g = logGeo(l), m = logMatrix(l), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.2, u.getY(i) * 4); T.stamp(g.attributes.position, g.index, m, 2); const o = new THREE.Mesh(g, lm); o.applyMatrix4(m); o.castShadow = o.receiveShadow = true; scene.add(o); return o; });
    if (w.far) { scene.remove(w.far); w.far.geometry.dispose(); w.far.material.dispose(); } scene.add(w.far = mountains()); w.forest.plant(); w.water.fill();
  };
  w.forest = forest(renderer, tex, scene);
  const blade = side => new THREE.MeshStandardMaterial({ defines: { STANDARD: '', KH_FAST: '' }, map: side, alphaTest: .35, side: THREE.DoubleSide, roughness: .9 });
  const mkGrass = (side) => carpet({ side, step: .4, geo: tuft(.75, 3), mat: blade(bladeTexture(0)), key: 'grass' + side, h0: '.2', h1: '.62', dens: 'L.b', thresh: '1.35' });
  w.setGrass = side => { if (w.grass) { scene.remove(w.grass); w.grass.material.dispose(); w.grass = null; } if (side) scene.add(w.grass = mkGrass(side)); };
  scene.add(w.fern = carpet({ side: 46, step: 1.5, geo: tuft(1.25, 3, .25), mat: blade(bladeTexture(1)), key: 'fern', h0: '.4', h1: '.95', dens: '(L.b*.35+bb.r*.55)*(1.-bb.g)*(1.-bb.b)*(1.-bb.a)', thresh: '.7' }));
  scene.add(w.peb = carpet({ side: 40, step: 1.05, geo: rockGeos(0)[1], mat: new THREE.MeshStandardMaterial({ roughness: .9 }), key: 'peb', h0: '.03', h1: '.13', dens: '(bb.a*.9+bb.g*.28)*(1.-bb.b)', thresh: '1.' }));
  w.water = water(); w.plume = plume(); w.embers = drift(700, [40, 18, 40], [1.1, 1.25, .5], 7, [2.6, .62, .08], true); scene.add(w.water, w.plume, w.embers); w.snowfall = drift(5200, [44, 22, 44], [1.6, -1.9, .7], 15, [1, 1, 1.05]); w.sandblow = drift(1500, [40, 9, 40], [10, -.35, 4.5], 9, [1.25, .95, .62]); scene.add(w.snowfall, w.sandblow); w.sky = sky(); w.sky.renderOrder = .8; scene.add(w.sky);
  const d = new THREE.Vector3(); let near = 48;
  w.rocksUpdate = cam => { cam.getWorldDirection(d); const a = [0, 0, 0, 0], b = [0, 0, 0, 0], p = cam.position, hl = Math.hypot(d.x, d.z) || 1, lim = Math.cos(Math.min(1.5, cam.fov * Math.PI / 360 * cam.aspect * 1.25 + .15));
    for (const r of T.rocks) { const dx = r.x - p.x, dz = r.z - p.z, q = Math.hypot(dx, dz); if (q > 18 && Math.abs(d.y) < .75 && (dx * d.x + dz * d.z) / (q * hl) < lim) continue; if (q / r.sz0 > 260) continue; if (q < near + r.sz0 * 8 && a[r.v] < 500) R[r.v].setMatrixAt(a[r.v]++, r.m); else if (b[r.v] < 700) L[r.v].setMatrixAt(b[r.v]++, r.m); }
    for (let k = 0; k < 4; k++) { R[k].count = a[k]; L[k].count = b[k]; R[k].instanceMatrix.needsUpdate = L[k].instanceMatrix.needsUpdate = true; } };
  // lights
  w.sun = new THREE.DirectionalLight(0xffffff, 4); w.sun.castShadow = true; const s = w.sun.shadow; s.mapSize.set(2048, 2048); s.camera.left = s.camera.bottom = -34; s.camera.right = s.camera.top = 34; s.camera.near = 1; s.camera.far = 220; s.bias = -.0004; s.normalBias = .05; scene.add(w.sun, w.sun.target);
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(new THREE.Mesh(w.sky.geometry, w.sky.material)); { const g = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial()); g.rotation.x = -Math.PI / 2; g.position.y = -2.5; es.add(g); w._eg = g; }
  let env, now_ = TIMES.Golden;
  w.setTime = name => { let t = TIMES[name]; const air = T.cur.air; if (air) { const q = c => c.clone().multiply(C(...air)); t = { ...t, fog: q(t.fog), hor: q(t.hor), fs: q(t.fs), cd: q(t.cd), fd: t.fd * (T.cur.haze || 1) }; } now_ = t; w.time = name; U.uSunDir.value.set(...t.sun).normalize(); U.uSunCol.value.copy(t.col).multiplyScalar(t.int * .32); U.uFogC.value.copy(t.fog); U.uFogSun.value.copy(t.fs); U.uFogD.value = t.fd; SKY.uZen.value.copy(t.zen); SKY.uHor.value.copy(t.hor); SKY.uGl.value.copy(t.gl); SKY.uCl.value.copy(t.cl); SKY.uCd.value.copy(t.cd); SKY.uCov.value = t.cov; SKY.uStar.value = t.star || 0; SKY.uDisc.value = t.disc ?? (name === 'Overcast' ? 0 : 1);
    w.sun.color.copy(t.col); w.sun.intensity = t.int; const D = SKY.uDisc.value; SKY.uDisc.value = 0; w._eg.material.color.copy(t.hor).multiply(C(.3, .27, .2)).add(C(.02, .02, .015).multiplyScalar(t.int * .5)); env?.dispose(); env = pm.fromScene(es, 0, .1, 100); SKY.uDisc.value = D; scene.environment = env.texture; scene.environmentIntensity = t.env; w.exposure = t.exp;
    if (name === 'Overcast') { for (let i = 0; i < T.light.length; i += 4) T.light[i] = 255; } else T.bakeLight(...U.uSunDir.value.toArray()); U.uL.value.needsUpdate = true; };
  // local weather: snow haze on the pass, warm dust over the dunes
  const fogS = new THREE.Color(), fogD = new THREE.Color(); w.weather = (snow, dune) => { const t = now_, lum = t.fog.r * .3 + t.fog.g * .5 + t.fog.b * .2; fogS.setRGB(lum * 1.12, lum * 1.17, lum * 1.24); fogD.setRGB(lum * 1.3, lum * 1.02, lum * .74); U.uFogC.value.copy(t.fog).lerp(fogS, snow * .75).lerp(fogD, dune * .6); U.uFogD.value = t.fd * (1 + snow * 1.4 + dune * .9); w.snowfall.amount(snow); w.sandblow.amount(dune); w.embers.amount(T.cur.vent ? .8 : 0); };
  w.followSun = p => { const q = 68 / 2048, S = U.uSunDir.value, sn = Math.round(p.x / (q * 16)) * q * 16, sz = Math.round(p.z / (q * 16)) * q * 16; w.sun.target.position.set(sn, p.y, sz); w.sun.position.set(sn + S.x * 110, p.y + S.y * 110, sz + S.z * 110); w.sun.target.updateMatrixWorld(); };
  return w;
}
