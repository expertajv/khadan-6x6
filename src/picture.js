// From scene to screen: one antialiased pass in a compact light format, a small-size glow, and one finishing step.
import * as THREE from 'three';
import { Beams } from './air.js';
const VERT = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const target = (samples = 0, depth = false) => { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBFormat, samples, depthBuffer: depth, stencilBuffer: false, resolveDepthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.internalFormat = 'R11F_G11F_B10F'; return t; };
export class Picture {
  constructor(renderer, scene, cam, { samples, glow, finish, beams = 0 }) {
    this.r = renderer; this.scene = scene; this.cam = cam; this.glow = glow; this.main = target(samples, true); if (beams) { this.beams = new Beams(beams); this.main.resolveDepthBuffer = true; this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); } this.down = []; this.up = [];
    for (let i = 0; i < 5; i++) { this.down.push(target()); if (i < 4) this.up.push(target()); }
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = (f, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: f, depthTest: false, depthWrite: false });
    const four = 'vec3 s(vec2 o){return texture2D(tA,v+o*px).rgb;}';
    this.bright = mat(`uniform sampler2D tA;uniform vec2 px;varying vec2 v;${four}void main(){vec3 c=min((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,vec3(40.));float l=dot(c,vec3(.2126,.7152,.0722));gl_FragColor=vec4(c*smoothstep(1.6,1.75,l),1.);}`, { tA: { value: null }, px: { value: new THREE.Vector2() } });
    this.dn = mat(`uniform sampler2D tA;uniform vec2 px;varying vec2 v;${four}void main(){gl_FragColor=vec4(s(vec2(0))*.5+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125,1.);}`, { tA: { value: null }, px: { value: new THREE.Vector2() } });
    this.upm = mat(`uniform sampler2D tA,tB;uniform vec2 px;varying vec2 v;${four}void main(){vec3 c=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*2.+(s(vec2(-2.,0))+s(vec2(2.,0))+s(vec2(0,-2.))+s(vec2(0,2.)));gl_FragColor=vec4(c/12.+texture2D(tB,v).rgb,1.);}`, { tA: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() } });
    this.fin = mat(finish.fragmentShader, finish.uniforms); this.fin.uniforms.tGlow = { value: null }; this.fin.uniforms.uGlow = { value: 0 }; Object.assign(this.fin.uniforms, { tVol: { value: null }, tDep: { value: null }, uVol: { value: 0 }, uVp: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(.25, 5200) } });
  }
  setSize(w, h) { this.main.setSize(w, h); this.beams?.setSize(w, h); let a = Math.max(1, w >> 2), b = Math.max(1, h >> 2); for (let i = 0; i < 5; i++) { this.down[i].setSize(a, b); this.up[i]?.setSize(a, b); a = Math.max(1, a >> 1); b = Math.max(1, b >> 1); } }
  pass(m, a, to, b) { const u = m.uniforms; if (a) { u.tA.value = a.texture; u.px.value.set(1 / a.width, 1 / a.height); } if (b) u.tB.value = b.texture; this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.qs, this.qc); }
  render() {
    const r = this.r, on = this.glow && !this.noGlow; if (this.scene === this.world) this.before?.(); r.setRenderTarget(this.main); r.clear(); r.render(this.scene, this.cam);
    const ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    if (on) { const d = this.down, u = this.up; this.pass(this.bright, this.main, d[0]); for (let i = 1; i < 5; i++) this.pass(this.dn, d[i - 1], d[i]); let t = d[4]; for (let i = 3; i >= 0; i--) { this.pass(this.upm, t, u[i], d[i]); t = u[i]; } }
    { const v = this.beams?.on && this.scene === this.world && this.beams.render(this, this.main.depthTexture, this.cam, this.sun), u = this.fin.uniforms; u.uVol.value = v ? 1 : 0; if (v) { u.tVol.value = v.texture; u.tDep.value = this.main.depthTexture; u.uVp.value.set(v.width, v.height); u.uNF.value.set(this.cam.near, this.cam.far); } }
    this.fin.uniforms.tDiffuse.value = this.main.texture; this.fin.uniforms.tGlow.value = this.up[0].texture; this.fin.uniforms.uGlow.value = on ? .13 : 0; this.pass(this.fin, null, null);
    r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
  dispose() { this.beams?.dispose(); this.main.depthTexture?.dispose(); for (const t of [this.main, ...this.down, ...this.up]) t.dispose(); for (const m of [this.bright, this.dn, this.upm, this.fin]) m.dispose(); this.quad.geometry.dispose(); }
}
