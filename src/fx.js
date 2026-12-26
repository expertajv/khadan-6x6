// Dust, mud, spray, smoke, leaves and sparks: one pool of camera-facing pieces, lit by the sun and the headlights.
import * as THREE from 'three';
import { U, GLSL } from './materials.js';
import { LAMP } from './air.js';
const MAX = 1000;
export function makeFX(scene) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const [A, B, C] = [0, 0, 0].map(() => new Float32Array(MAX * 4)), [a, b, c] = [A, B, C].map((d, i) => { const t = new THREE.InstancedBufferAttribute(d, 4); t.usage = THREE.DynamicDrawUsage; g.setAttribute('abc'[i], t); return t; }); g.instanceCount = 0;
  const tint = { value: new THREE.Color(1, 1, 1) };
  // a = place and size, b = colour, c = motion and seed. Small heavy pieces stretch along their flight; big soft ones roll and thin out.
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...LAMP, uTint: tint }, vertexShader: `${GLSL}uniform vec3 uTint,uLp[2],uLd[2],uLc[2];uniform vec2 uLa;attribute vec4 a,b,c;varying vec2 u,ns;varying vec4 col;varying vec3 w,sunL,amb,sv;varying float s,gd;
void main(){u=uv;s=a.w;vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),t=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);vec2 p=position.xy;float k=c.w*6.28;
if(a.w<.2){vec2 d=vec2(dot(c.xyz,r),dot(c.xyz,t));float l=length(d);d=l>.4?d/l:vec2(0.,1.);p*=vec2(1.,1.+min(l*.22,3.5));p=vec2(p.x*d.y+p.y*d.x,p.y*d.y-p.x*d.x);}else{k+=(c.w-.5)*uTime*.5;p=mat2(cos(k),-sin(k),sin(k),cos(k))*p;}
w=a.xyz+(r*p.x+t*p.y)*a.w;gd=w.y-hBi(w.xz);ns=vec2(c.w*37.,c.w*11.)+uTime*.12;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);col=b;
vec3 v=normalize(w-cameraPosition);float lit=texture2D(uL,wuv(a.xz)).r,f=pow(max(dot(v,uSunDir),0.),5.);sunL=uSunCol*lit*(a.w<.2?.8:.62+1.5*f);sv=vec3(dot(uSunDir,r),dot(uSunDir,t),dot(uSunDir,cross(r,t)));
amb=uTint;for(int i=0;i<2;i++){vec3 d=a.xyz-uLp[i];float q=length(d);amb+=uLc[i]*smoothstep(uLa.x,uLa.y,dot(d/max(q,.01),uLd[i]))/(6.+q*q)*.3;}}`,
    fragmentShader: `${GLSL}varying vec2 u,ns;varying vec4 col;varying vec3 w,sunL,amb,sv;varying float s,gd;void main(){vec2 q=(u-.5)*2.;float d=length(q),al;vec3 L=sunL;
if(s>.2){float n=vn(u*3.+ns)*.55+vn(u*7.+ns.yx)*.3+vn(u*15.)*.15;al=smoothstep(1.,.3,d+(n-.4)*.9);al*=smoothstep(-.12,.12+s*.35,gd)*smoothstep(.5,2.4,length(w-cameraPosition));vec3 nn=normalize(vec3(q+(n-.5)*.9,.75));L*=.45+.75*clamp(dot(nn,sv)*.6+.4,0.,1.);}
else al=step(d+vn(u*4.+ns)*.35,.95);
al*=col.a;if(al<.004)discard;gl_FragColor=vec4(haze(col.rgb*(amb+L),w),al);}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh); const P = [];
  const emit = (x, y, z, vx, vy, vz, size, grow, life, r, gr, bl, al, grav = 0, drag = 1) => { if (P.length >= MAX) P.shift(); P.push({ x, y, z, vx, vy, vz, size, grow, life, t: 0, r, g: gr, b: bl, al, grav, drag, id: Math.random() }); };
  return { emit, tint, rate: 1, get count() { return P.length; }, clear() { P.length = 0; }, update(dt, ground) {
    let n = 0; for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t > p.life || (p.grav && p.vy < 0 && p.y < ground(p.x, p.z))) continue; const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k; if (!p.grav) { p.vx += .35 * dt; p.vz += .2 * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt * (1 - .5 * p.t / p.life);
      const f = p.t / p.life, j = n * 4; A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = p.size; B[j] = p.r; B[j + 1] = p.g; B[j + 2] = p.b; B[j + 3] = p.al * (p.grav ? 1 - f ** 4 : Math.min(1, f * 7) * (1 - f)); C[j] = p.vx; C[j + 1] = p.vy; C[j + 2] = p.vz; C[j + 3] = p.id; P[n++] = p; }
    P.length = n; g.instanceCount = n; for (const t of [a, b, c]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; } } };
}
