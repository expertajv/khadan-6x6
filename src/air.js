// Light you can see in the air: sun shafts, headlight beams, and the motes, leaves and fireflies that float in it.
import * as THREE from 'three';
import { U, GLSL } from './materials.js';
import { rng } from './terrain.js';
const v3 = () => new THREE.Vector3();
// headlights, shared with the dust so it lights up when it drifts through a beam
export const LAMP = { uLp: { value: [v3(), v3()] }, uLd: { value: [v3(), v3()] }, uLc: { value: [v3(), v3()] }, uLa: { value: new THREE.Vector2(.9, .95) } };
export const PLUME = { value: new THREE.Vector4(0, 0, 0, 0) }; // where the truck has just raised dust: x, y, z, amount
const STRENGTH = { Morning: 1, Noon: .55, Golden: 1, Overcast: 0, Night: .9 };
const VERT = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const target = () => { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.texture.internalFormat = 'R11F_G11F_B10F'; return t; };
export class Beams {
  constructor(steps) {
    this.a = target(); this.b = target(); this.on = true; this.k = 1; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    const mat = (f, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: f, depthTest: false, depthWrite: false });
    this.march = mat(`#include <packing>
${GLSL}uniform sampler2D tDep,tSh;uniform mat4 uInv,uSM;uniform vec3 uCam;uniform float uK;uniform vec4 uPl;uniform vec3 uLp[2],uLd[2],uLc[2];uniform vec2 uLa;varying vec2 v;
float hg(float c,float g){return (1.-g*g)/pow(max(1.+g*g-2.*g*c,1e-3),1.5);}
float plume(vec3 p){vec3 d=p-uPl.xyz;return uPl.w*exp(-dot(d,d)*.05);}
void main(){vec4 w=uInv*vec4(vec3(v,texture2D(tDep,v).r)*2.-1.,1.);vec3 rd=w.xyz/w.w-uCam;float L=length(rd);rd/=max(L,1e-4);
vec2 c=floor(gl_FragCoord.xy);float j=fract(52.9829189*fract(dot(c,vec2(.06711056,.00583715))));vec3 o=vec3(0.);
if(uK>0.){float M=min(L,56.),s=0.,al=1e-4;for(int i=0;i<${steps};i++){float x=(float(i)+j)/${steps}.,t=M*x*x;vec3 p=uCam+rd*t;float h=max(0.,p.y-hAt(ivec2((p.xz+HALF)/CELL)));
 float den=exp(-h*.13)*(.45+1.1*vn(p.xz*.16+vec2(p.y*.3+uTime*.12,uTime*.07)))+plume(p)*1.3;if(den<.01)continue;
 vec3 q=(uSM*vec4(p,1.)).xyz;float lit;vec2 e=abs(q.xy-.5);vec4 b=texture2D(uL,wuv(p.xz-uSunDir.xz*h/max(uSunDir.y,.18)));lit=b.r*smoothstep(.5,.85,b.g);
 if(max(e.x,e.y)<.49&&q.z<1.)lit=min(b.r+step(1.5,h),1.)*step(q.z-.002,unpackRGBAToDepth(texture2D(tSh,q.xy)));
 s+=lit*den*x;al+=den*x;}{float f=s/al;s*=.3+1.5*f*(1.-.62*smoothstep(.55,1.,f));}
 float cs=dot(rd,uSunDir);o+=uSunCol*uK*s*2.*M/${steps}.*uFogD*(.2+.45*hg(cs,.6));}
for(int k=0;k<2;k++){if(uLc[k].r+uLc[k].g<=0.)continue;float m=dot(uLp[k]-uCam,rd),D=max(length(uCam+rd*m-uLp[k]),.06),a0=atan(-m/D),a1=atan((min(L,m+45.)-m)/D);if(a1<=a0)continue;float s=0.;
 for(int i=0;i<8;i++){float t=m+D*tan(mix(a0,a1,(float(i)+j)/8.));vec3 p=uCam+rd*t,d=p-uLp[k];float r=length(d);d/=max(r,1e-3);float cone=smoothstep(uLa.x,uLa.y,dot(d,uLd[k]));
  s+=cone*cone*exp(-r*.055)*(.55+.9*vn(p.xz*.7+vec2(p.y*1.3-uTime*.25,uTime*.2))+plume(p)*9.)*smoothstep(0.,1.2,r);}
 o+=uLc[k]*s*(a1-a0)/8./D*(.0014+uFogD*.55)*(.6+.35*hg(dot(rd,-uLd[k]),.5));}
gl_FragColor=vec4(min(o,vec3(30.)),1.);}`, { ...U, ...LAMP, uPl: PLUME, tDep: { value: null }, tSh: { value: null }, uInv: { value: this.m }, uSM: { value: new THREE.Matrix4() }, uCam: { value: v3() }, uK: { value: 1 } });
    // the grain repeats every few pixels, so a small box that respects edges removes it
    this.soft = mat(`uniform sampler2D tA,tDep;uniform vec2 px,uNF;varying vec2 v;float z(vec2 p){float d=texture2D(tDep,p).r;return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
void main(){float z0=z(v),n=0.;vec3 c=vec3(0.);for(int y=0;y<5;y++)for(int x=0;x<5;x++){vec2 p=v+vec2(float(x)-2.,float(y)-2.)*px;float k=max(0.,1.-abs(min(z(p),90.)-min(z0,90.))/(.35+min(z0,90.)*.12))+1e-4;c+=texture2D(tA,p).rgb*k;n+=k;}gl_FragColor=vec4(c/n,1.);}`, { tA: { value: null }, tDep: { value: null }, px: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() } });
  }
  setSize(w, h) { const a = Math.max(2, Math.round(w / 5)), b = Math.max(2, Math.round(h / 5)); this.a.setSize(a, b); this.b.setSize(a, b); }
  time(name) { this.k = STRENGTH[name] ?? 1; }
  // read lamp positions from the truck after it has been placed for this frame
  aim(model) {
    const lamps = model.lamps; lamps.forEach((l, i) => { l.getWorldPosition(LAMP.uLp.value[i]); l.target.getWorldPosition(LAMP.uLd.value[i]).sub(LAMP.uLp.value[i]).normalize(); LAMP.uLc.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity); });
    const a = lamps[0].angle; LAMP.uLa.value.set(Math.cos(a), Math.cos(a * .35));
  }
  render(pic, depth, cam, sun) {
    const u = this.march.uniforms; if (!sun?.shadow.map) return null; const lit = LAMP.uLc.value.some(c => c.x > 0); if (!this.k && !lit) return null;
    u.tDep.value = this.soft.uniforms.tDep.value = depth; u.tSh.value = sun.shadow.map.texture; u.uSM.value.copy(sun.shadow.matrix); u.uCam.value.setFromMatrixPosition(cam.matrixWorld); u.uK.value = this.k; this.m.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); this.soft.uniforms.uNF.value.set(cam.near, cam.far);
    pic.pass(this.march, null, this.a); pic.pass(this.soft, this.a, this.b); return this.b;
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.march.dispose(); this.soft.dispose(); }
}
// pollen in the sun, falling leaves under trees, fireflies after dark; wrapped around the camera like the snow
export function motes(n = 1100) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), r = rng(77); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const night = { value: 0 }, px = { value: 1 };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...LAMP, uNight: night, uPx: px }, vertexShader: `${GLSL}uniform float uNight,uPx;varying vec4 c;varying float k,rot;void main(){vec3 B=vec3(30.,9.,30.),s=position;float id=fract(s.x*91.7+s.z*37.3);k=step(uMapX>1.5&&uMapX<2.5?.35:.9,id);
vec3 vel=k>.5?vec3(.5,-.75,.3):vec3(.25,.05+.12*sin(id*40.),.18);if(uNight>.5)vel*=.25;vec3 q=s+vel*uTime/B-cameraPosition/B;q.xz+=sin(uTime*(.5+id)+s.yx*30.)*(k>.5?.03:.012);vec3 w=(fract(q)-.5)*B+cameraPosition;
float gr=hAt(ivec2((w.xz+HALF)/CELL)),h=w.y-gr;vec4 bi=texture2D(uB,wuv(w.xz)),sf=texture2D(uS,wuv(w.xz)),l=texture2D(uL,wuv(w.xz-uSunDir.xz*max(h,0.)/max(uSunDir.y,.2)));float wild=(1.-sf.r)*(1.-sf.g),wood=clamp(bi.r*1.4+(1.-l.g)*2.,0.,1.);
if(uNight>.5&&h<0.&&h>-3.&&id<.09){w.y=gr+.4+fract(id*171.)*1.8;h=1.;}
vec4 p=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*p;float d=-p.z,near=smoothstep(.7,2.,d)*smoothstep(15.,8.,d)*step(0.,h)*wild;rot=uTime*(1.+id*2.)+id*40.;
if(uNight>.5){float b=pow(max(0.,sin(uTime*(.7+id*6.)+id*400.)),6.);c=vec4(vec3(1.5,2.6,.35)*b*3.5,b*near*step(id,.09)*step(h,3.2)*(.2+wood));gl_PointSize=clamp(46.*uPx/d,2.,14.);k=0.;}
else if(k>.5){c=vec4(mix(vec3(.42,.2,.04),vec3(.3,.26,.06),fract(id*57.))*(.35+uSunCol*l.r*.8),near*wood);gl_PointSize=clamp(62.*uPx/d,2.,26.);if(uMapX>1.5&&uMapX<2.5){c=vec4(mix(vec3(.85,.42,.5),vec3(1.,.78,.82),fract(id*57.))*(.3+uSunCol*l.r*.75+uFogC*.4),near*smoothstep(200.,150.,w.y)*step(id*.7,.25+wood));gl_PointSize*=.62;}}
else{vec3 v=normalize(w-cameraPosition);float f=pow(max(dot(v,uSunDir),0.),4.);c=vec4(uSunCol*l.r*(.35+2.2*f),near*(.22+.6*f)*(.35+.65*wood));gl_PointSize=clamp(15.*uPx/d,1.2,5.);}
if(uMapK>1.5&&(k>.5||uNight>.5))c.a=0.;if(c.a<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: `varying vec4 c;varying float k,rot;void main(){vec2 p=(gl_PointCoord-.5)*2.;if(k>.5){float s=sin(rot),o=cos(rot);p=mat2(o,-s,s,o)*p;p.y*=1.6+1.2*sin(rot*1.7);p.x+=p.y*p.y*.3;if(dot(p,p)>.9)discard;gl_FragColor=vec4(c.rgb*(.7+.5*step(abs(p.y),.12)),min(1.,c.a*1.4));}else{float d=1.-dot(p,p);if(d<0.)discard;gl_FragColor=vec4(c.rgb,c.a*d*d);}}` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; p.time = t => { night.value = t === 'Night' ? 1 : 0; }; p.px = px; return p;
}
