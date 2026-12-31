// Shared look: uniforms, texture arrays, and one patch that gives every material baked sun, sky occlusion and haze.
import * as THREE from 'three';
import { H, ctrl, bio, bio2, light, WATER, MAP, cur, N, B, HALF, CELL, dirty, normals } from './terrain.js';

const data = (a, n, o = {}) => { const t = new THREE.DataTexture(a, n, n, o.f || THREE.RGBAFormat, o.t || THREE.UnsignedByteType); t.minFilter = o.min || THREE.LinearMipmapLinearFilter; t.magFilter = o.mag || THREE.LinearFilter; t.generateMipmaps = !o.min; t.anisotropy = o.min ? 1 : 4; t.needsUpdate = true; return t; };
// value noise stored once in a picture: one lookup instead of four hashes
const NZ = 256, noise = (() => { const a = new Uint8Array(NZ * NZ * 4); let s = 1234567; for (let i = 0; i < a.length; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 1 | 0; s ^= s << 13; a[i] = (s >>> 11) & 255; } const t = new THREE.DataTexture(a, NZ, NZ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
// softer, cheaper shadow edge: 9 lookups (4 on leaves and grass) in place of 16
{ const k = 'shadowmap_pars_fragment', c = THREE.ShaderChunk[k], a = c.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), b = c.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  if (a > 0 && b > a) THREE.ShaderChunk[k] = c.slice(0, a) + `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
   vec2 tx=1./shadowMapSize,q=shadowCoord.xy*shadowMapSize-.5,f=fract(q),o=(floor(q)+.5)*tx;float z=shadowCoord.z;
   #define SH(x,y) texture2DCompare(shadowMap,o+vec2(x,y)*tx,z)
   #ifdef KH_FAST
   shadow=mix(mix(SH(0.,0.),SH(1.,0.),f.x),mix(SH(0.,1.),SH(1.,1.),f.x),f.y);
   #else
   q+=.5;f=fract(q);o=(floor(q)+.5)*tx;vec3 wx=vec3(1.-f.x,1.,f.x),wy=vec3(1.-f.y,1.,f.y);
   shadow=(dot(wx,vec3(SH(-1.,-1.),SH(0.,-1.),SH(1.,-1.)))*wy.x+dot(wx,vec3(SH(-1.,0.),SH(0.,0.),SH(1.,0.)))*wy.y+dot(wx,vec3(SH(-1.,1.),SH(0.,1.),SH(1.,1.)))*wy.z)*.25;
   #endif
   ` + c.slice(b); }
// lights that add nothing (lamps switched off, ground already baked dark) are skipped instead of multiplied by zero
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/RE_Direct\( directLight/g, 'if ( directLight.visible ) RE_Direct( directLight').replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'if ( spotLight.color.r + spotLight.color.g > 0. ) getSpotLightInfo( spotLight, geometryPosition, directLight ); else { directLight.visible = false; directLight.color = vec3( 0. ); directLight.direction = vec3( 0., 1., 0. ); }').replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.visible = lm_.r > .004; directLight.color *= lm_.r;');
// a rough surface reflects a blur of the whole sky, which is already known from its ambient light
const MAPS_ = THREE.ShaderChunk.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'if ( material.roughness > .72 ) radiance += iblIrradiance * RECIPROCAL_PI; else radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );');
// the crust's raised plate edges, worked out once as a repeating 32 by 32 cell picture: doing it for every pixel cost a third of the frame
const saltMap = () => { const N = 1024, C = 32, k = C / N, a = new Uint8Array(N * N), h = (x, y, q) => { const v = Math.sin(x * 127.1 + y * 311.7 + q * 74.7) * 43758.5453; return (v - Math.floor(v)) * .8 + .1; }, X = new Float32Array(C * C), Y = new Float32Array(C * C); for (let i = 0; i < C * C; i++) { X[i] = h(i % C, i / C | 0, 1); Y[i] = h(i % C, i / C | 0, 2); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + .5) * k, v = (j + .5) * k, cx = u | 0, cy = v | 0; let p = 9, q = 9; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const c = (cy + y & 31) * C + (cx + x & 31), dx = cx + x + X[c] - u, dy = cy + y + Y[c] - v, d = dx * dx + dy * dy; if (d < p) { q = p; p = d; } else if (d < q) q = d; } let e = (.13 - Math.sqrt(q) + Math.sqrt(p)) / .11; e = e < 0 ? 0 : e > 1 ? 1 : e; a[j * N + i] = e * e * (3 - 2 * e) * 255; }
  const t = new THREE.DataTexture(a, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
const plain = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat); plain.needsUpdate = true; let crust = null;
export const U = {
  uSalt: { value: plain },
  uN: { value: noise },
  uH: { value: null }, uC: { value: null }, uS: { value: null }, uWater: { value: 0 }, uMapK: { value: 0 }, uMapX: { value: 0 }, uB: { value: null }, uL: { value: null }, uDiff: { value: null }, uNrm: { value: null },
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uFogC: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() }, uFogD: { value: .003 }, uFocus: { value: new THREE.Vector3() }, uIn: { value: 0 }, uAmb: { value: new THREE.Color(0) }, uMist: { value: new THREE.Vector2(0, 0) }, uUG: { value: new THREE.Color(0) }, uUGp: { value: new THREE.Vector4(0, 0, 0, 1) }, uUGs: { value: new THREE.Vector3(2, .8, 0) }
};
export function makeWorldTextures() {
  U.uH.value = data(H, N, { f: THREE.RedFormat, t: THREE.FloatType, min: THREE.NearestFilter, mag: THREE.NearestFilter });
  U.uC.value = data(ctrl, N); U.uB.value = data(bio, B); U.uS.value = data(bio2, B); refreshWorld(); U.uL.value = data(light, B);
}
export function refreshWorld() { for (const k of ['uH', 'uC', 'uB', 'uS', 'uL']) if (U[k].value) U[k].value.needsUpdate = true; U.uWater.value = WATER; if (MAP === 'salt') U.uSalt.value = crust ||= saltMap(); U.uMapX.value = { salt: 1, bloom: 2, leh: 3, nubra: 4, pangong: 5, moriri: 6 }[MAP] || 0; U.uMapK.value = MAP === 'salt' || cur.ladakh ? 2 : MAP === 'bloom' ? -1 : MAP === 'frontier' ? 1 : MAP === 'range' || MAP === 'lake' ? -1 : MAP === 'mesa' ? 2 : MAP === 'fire' ? 3 : MAP === 'ice' ? -2 : MAP === 'jungle' ? -3 : MAP === 'coast' ? -4 : 0; U.uMist.value.set(...(cur.mist || [0, 0])); dirty.x0 = dirty.z0 = N; dirty.x1 = dirty.z1 = 0; }
export const LAYERS = ['forrest_ground_01', 'forest_leaves_03', 'rocky_trail_02', 'brown_mud_03', 'rock_face_03', 'rocky_trail', 'aerial_beach_01', 'snow_02', 'river_small_rocks'];
async function image(url) { const i = new Image(); i.src = url; await i.decode(); return i; }
const letGo = t => { t.image.data = null; };
export async function loadTextures(progress, size) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); let done = 0; const total = LAYERS.length * 2 + 2;
  const tick = () => progress(++done / total);
  const pack = async (suffix, srgb) => { const a = new Uint8Array(size * size * 4 * LAYERS.length);
    const im = await Promise.all(LAYERS.map(n => image(`tex/${n}${suffix}.jpg`).then(i => (tick(), i))));
    im.forEach((i, k) => { g.drawImage(i, 0, 0, size, size); a.set(g.getImageData(0, 0, size, size).data, k * size * size * 4); });
    const t = new THREE.DataArrayTexture(a, size, size, LAYERS.length); t.format = THREE.RGBAFormat; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = letGo; return t; }; // once on the graphics card, the 37 MB copy in memory is let go
  U.uDiff.value = await pack('', true); U.uNrm.value = await pack('_n', false);
  const single = async (n, srgb) => { const t = new THREE.Texture(await image(`tex/${n}.jpg`)); tick(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return { bark: await single('pine_bark', true), barkN: await single('pine_bark_n', false) };
}
// push only the changed rectangle to the graphics card
export function uploadDirty(renderer) {
  const d = dirty; if (d.x1 <= d.x0) return; const x0 = Math.max(0, d.x0), z0 = Math.max(0, d.z0), x1 = Math.min(N, d.x1), z1 = Math.min(N, d.z1), gl = renderer.getContext(), st = renderer.state; normals(x0, z0, x1, z1);
  for (const [u, a, f, t] of [[U.uH, H, gl.RED, gl.FLOAT], [U.uC, ctrl, gl.RGBA, gl.UNSIGNED_BYTE]]) {
    const h = renderer.properties.get(u.value).__webglTexture; if (!h) return; st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, h);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, N); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, z0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, z0, x1 - x0, z1 - z0, f, t, a); if (u === U.uC) gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
  d.x0 = d.z0 = N; d.x1 = d.z1 = 0;
}
export const GLSL = /*glsl*/`
uniform highp sampler2D uH; uniform sampler2D uC,uB,uL,uS,uN,uSalt; uniform float uTime,uWater,uMapK,uMapX; uniform vec3 uSunDir,uSunCol,uFogC,uFogSun,uFocus; uniform float uFogD,uIn; uniform vec3 uAmb; uniform vec2 uMist;
const float HALF=${HALF.toFixed(2)}, CELL=${CELL.toFixed(2)};
vec2 wuv(vec2 p){return (p+HALF)/(2.*HALF);}
float hAt(ivec2 i){return texelFetch(uH,clamp(i,ivec2(0),ivec2(${N - 1})),0).r;}
float hBi(vec2 p){vec2 g=(p+HALF)/CELL,f=fract(g);ivec2 i=ivec2(floor(g));return mix(mix(hAt(i),hAt(i+ivec2(1,0)),f.x),mix(hAt(i+ivec2(0,1)),hAt(i+ivec2(1,1)),f.x),f.y);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uN,(i+f+.5)/256.,0.).r;}
float vnp(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn3(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec2 u=i.xy+vec2(37.,17.)*i.z+f.xy+.5;return mix(textureLod(uN,u/256.,0.).r,textureLod(uN,(u+vec2(37.,17.))/256.,0.).r,f.z);}
// salt crust: flat plates with raised white edges
vec3 salt_(vec2 p,float k,out float e){e=texture2D(uSalt,(p*.62+vec2(vn(p*.5),vn(p*.5+9.))*.7)/32.).r;return mix(vec3(.6,.585,.55),vec3(.8,.79,.77),vn(p*2.7)*.5+vn(p*.21)*.5)*(.86+.2*k)+e*.16;}
// glacier ice: blue where it is steep and deep, bands of old snow, frosted on top
vec3 berg_(vec3 p,vec3 n){float b=vn(vec2(p.y*.9+vn(p.xz*.16)*4.,7.)),k=vn(p.xz*.7+p.y*.8)*.6+vn(p.xz*2.3-p.y*2.)*.4;vec3 c=mix(vec3(.025,.17,.33),vec3(.2,.52,.68),b*.34+k*.6);c=mix(c,vec3(.42,.66,.76),smoothstep(.6,.86,b)*(.12+.38*k));return mix(c,vec3(.7,.79,.87),smoothstep(.55,.9,n.y+k*.2-.1)*.75);}
// jungle sandstone and sea-cliff basalt: streaks run down the wall, green grows on every ledge
vec3 crag_(vec3 c,vec3 p,float ny){float a=vn(vec2(dot(p.xz,vec2(.7,.72))*.5+vn(p.xz*.1)*3.,p.y*.05)),b=vn(vec2(dot(p.xz,vec2(-.66,.75))*1.5,p.y*.1+9.)),y=vn(vec2(p.y*.4+vn(p.xz*.06)*5.,3.)),L=dot(c,vec3(.33));vec3 r=uMapK>-3.5?mix(vec3(1.5,1.32,1.08),vec3(1.95,1.5,1.02),y):mix(vec3(.62,.52,.46),vec3(1.15,.62,.4),smoothstep(.5,.75,y));r*=mix(.42,1.15,smoothstep(.22,.62,a*.6+b*.4));
 float g=smoothstep(.5,.7,vn(p.xz*.23+p.y*.11)*.55+vn(p.xz*1.1+p.y*.6)*.3+ny*.45-.12);return mix(L*r,vec3(.045,.095,.018)*(.55+b),g*(uMapK>-3.5?.85:.95));}
vec3 haze(vec3 c,vec3 wp){vec3 v=wp-cameraPosition;float d=length(v);vec3 r=v/max(d,1e-3);float a=max(0.,1.-exp(-max(0.,d-6.)*uFogD*(1.+1.2*exp(-max(0.,wp.y-2.)*.09)+uMist.x*exp(-max(0.,wp.y-uMist.y)*.055))));float s=pow(max(dot(r,uSunDir),0.),7.);return mix(c,uFogC+uFogSun*s,a);}
`;
// p: {key, vPars, vNormal, vBegin, fPars, fMap, fNormal, fRough, fEnd, fClear}
export function patch(mat, p = {}) {
  mat.customProgramCacheKey = () => 'kh' + (p.key || 'std');
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, p.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}\nvarying vec3 vWP;varying vec3 vLP;\n${p.vPars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${p.vNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP=position;\n${p.vBegin || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 w_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nw_=instanceMatrix*w_;\n#endif\nvWP=(modelMatrix*w_).xyz;}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}\nvarying vec3 vWP;varying vec3 vLP;\nvec4 lm_;\n${p.fPars || ''}`)
      .replace('#include <map_fragment>', `lm_=mix(texture2D(uL,wuv(vWP.xz)),vec4(1.),uIn);\n#include <map_fragment>\n${p.fMap || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.fRough || ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${p.fMetal || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.fNormal || ''}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${p.fClear || ''}`)
      .replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <lights_fragment_maps>', MAPS_)
      .replace('#include <aomap_fragment>', `{float ao_=lm_.g;${p.fAO || ''}reflectedLight.indirectDiffuse*=ao_;reflectedLight.indirectSpecular*=ao_*ao_;}`)
      .replace('#include <opaque_fragment>', `${p.fEnd || ''}\nif(uMapK>2.5)outgoingLight+=diffuseColor.rgb*vec3(3.4,.72,.12)*lm_.a*lm_.a*(1.-uIn);\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb=haze(gl_FragColor.rgb,vWP);if(any(isnan(gl_FragColor))||any(isinf(gl_FragColor)))gl_FragColor=vec4(uFogC*.3,1.);`);
  };
  return mat;
}
// transparent canvas -> texture without dark fringes
export function cutout(canvas, rgb) {
  const g = canvas.getContext('2d'), d = g.getImageData(0, 0, canvas.width, canvas.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const k = a[i + 3] / 255; for (let c = 0; c < 3; c++) a[i + c] = a[i + c] * k + rgb[c] * (1 - k); }
  const t = new THREE.DataTexture(new Uint8Array(a.buffer), canvas.width, canvas.height); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; // row 0 = top of canvas = v 0
}
