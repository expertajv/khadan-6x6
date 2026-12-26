// Dust, mud, spray and smoke: one pool of soft camera-facing sprites.
import * as THREE from 'three';
import { U, GLSL } from './materials.js';
const MAX = 520;
export function makeFX(scene) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new Float32Array(MAX * 4), B = new Float32Array(MAX * 4), a = new THREE.InstancedBufferAttribute(A, 4), b = new THREE.InstancedBufferAttribute(B, 4); a.usage = b.usage = THREE.DynamicDrawUsage; g.setAttribute('a', a); g.setAttribute('b', b); g.instanceCount = 0;
  const tint = { value: new THREE.Color(1, 1, 1) };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uTint: tint }, vertexShader: `${GLSL}attribute vec4 a,b;varying vec2 u;varying vec4 c;varying vec3 w;varying float s;void main(){u=uv;c=b;s=a.w;vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),t=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);float k=a.x*3.+a.z;mat2 R=mat2(cos(k),-sin(k),sin(k),cos(k));vec2 p=R*position.xy;w=a.xyz+(r*p.x+t*p.y)*a.w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `${GLSL}uniform vec3 uTint;varying vec2 u;varying vec4 c;varying vec3 w;varying float s;void main(){float d=length(u-.5)*2.;float n=vn(u*4.+w.xz*.15)*.6+vn(u*9.)*.4;float al=s>.3?smoothstep(1.,.1,d+n*.45)*c.a:step(d+n*.4,.85)*c.a;al*=smoothstep(.5,2.2,length(w-cameraPosition));if(al<.004)discard;float sun=texture2D(uL,wuv(w.xz)).r;gl_FragColor=vec4(haze(c.rgb*(uTint+uSunCol*sun*.8),w),al);}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh); const P = [];
  const emit = (x, y, z, vx, vy, vz, size, grow, life, r, gr, bl, al, grav = 0, drag = 1) => { if (P.length >= MAX) P.shift(); P.push({ x, y, z, vx, vy, vz, size, grow, life, t: 0, r, g: gr, b: bl, al, grav, drag }); };
  return { emit, tint, clear() { P.length = 0; }, update(dt, ground) { let n = 0; for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.t += dt; if (p.t > p.life || (p.grav && p.vy < 0 && p.y < ground(p.x, p.z))) { P.splice(i, 1); continue; } const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; }
      for (const p of P) { const f = p.t / p.life; A.set([p.x, p.y, p.z, p.size], n * 4); B.set([p.r, p.g, p.b, p.al * (p.grav ? 1 - f ** 4 : Math.min(1, f * 7) * (1 - f))], n * 4); n++; } g.instanceCount = n; a.needsUpdate = b.needsUpdate = true; } };
}
