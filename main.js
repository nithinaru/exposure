import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const $ = id => document.getElementById(id);
const toast = (msg, ms = 2600) => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms); };
const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;

// ---------- credit ----------
const C = window.CREDIT || {};
const artist = (C.artist || '').trim();
{
  const el = $('credit');
  el.innerHTML = artist ? `<span>after</span> ${C.work || ''} <span>by</span> ${artist}${C.url ? ' ↗' : ''}` : 'ARTIST NAME MISSING: set window.CREDIT in index.html';
  if (C.url) el.href = C.url; else el.removeAttribute('href');
  if (!artist){ el.classList.add('todo'); console.warn('[exposure] fill in window.CREDIT.artist'); }
  if (C.intro) $('introCredit').innerHTML = C.intro;
}

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping; // the film curve below does it

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, Math.max(innerWidth, 1) / Math.max(innerHeight, 1), 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false; controls.minDistance = 1.2; controls.maxDistance = 12;
controls.rotateSpeed = 0.6;

// the angle the cover was shot from: axis horizontal, mouth swung toward the lens
const COVER = { yaw: 0.6, pitch: 0.03, target: new THREE.Vector3(0.0, 0, 0) };
function fitDist(){
  if (!isFinite(camera.aspect) || camera.aspect <= 0){ camera.aspect = Math.max(innerWidth, 1) / Math.max(innerHeight, 1); camera.updateProjectionMatrix(); }
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(1.25 / Math.tan(vf), 1.35 / Math.tan(hf));
}
const coverPos = () => {
  const d = fitDist();
  return new THREE.Vector3(Math.sin(COVER.yaw) * Math.cos(COVER.pitch) * d, Math.sin(COVER.pitch) * d, Math.cos(COVER.yaw) * Math.cos(COVER.pitch) * d).add(COVER.target);
};
let fly = null;
function coverView(instant){
  const to = coverPos();
  if (instant){ camera.position.copy(to); controls.target.copy(COVER.target); controls.update(); return; }
  fly = { from: camera.position.clone(), to, t: 0 };
}
coverView(true);
$('coverview').onclick = () => coverView();

// ---------- sound history (ribbon look) ----------
const HIST = 256;
const hist = new Uint8Array(HIST * 4);
const histTex = new THREE.DataTexture(hist, HIST, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
histTex.minFilter = histTex.magFilter = THREE.LinearFilter; histTex.needsUpdate = true;

// ---------- shared uniforms ----------
const NB = 6, NCURL = 2, NBT = NB + NCURL, PULSES = 6;
const beamU = Array.from({ length: NBT }, () => new THREE.Vector3(0, 0, 0)); // s at frame start, s now, boost
const fwd = Array.from({ length: PULSES }, () => new THREE.Vector2(-1, 0));
const back = Array.from({ length: PULSES }, () => new THREE.Vector2(-1, 0));
const U = {
  uTime: { value: 0 }, uGain: { value: 1 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uLoud: { value: 0 },
  uKick: { value: 0 }, uSnare: { value: 0 }, uCent: { value: 0.4 },
  uHist: { value: histTex }, uSpan: { value: 0.42 },
  uHover: { value: new THREE.Vector3(9, 9, 9) }, uHoverAmt: { value: 0 },
  uRot0: { value: 0 }, uRot1: { value: 0 }, uBeams: { value: beamU },
  uFwd: { value: fwd }, uBack: { value: back },
  uK: { value: 0 }, uPx: { value: DPR }, uHaze: { value: 0.3 }, uPower: { value: 0.35 },
};

const glslCommon = /* glsl */`
  uniform float uTime, uGain, uBass, uMid, uHigh, uLoud, uKick, uSnare, uCent, uSpan, uHoverAmt, uPower;
  uniform vec3 uHover;
  uniform sampler2D uHist;
  // laser lines, as close to the spectral colours as sRGB allows
  vec3 ramp(float t){
    vec3 c = vec3(1.0, 0.02, 0.01);
    c = mix(c, vec3(1.0, 0.05, 0.01), smoothstep(0.02, 0.12, t));
    c = mix(c, vec3(1.0, 0.26, 0.0),  smoothstep(0.17, 0.25, t));
    c = mix(c, vec3(1.0, 0.52, 0.02), smoothstep(0.25, 0.35, t));
    c = mix(c, vec3(1.0, 0.78, 0.06), smoothstep(0.35, 0.42, t));
    c = mix(c, vec3(0.25, 0.95, 0.12), smoothstep(0.42, 0.5, t));
    c = mix(c, vec3(0.02, 0.75, 0.85), smoothstep(0.5, 0.6, t));
    c = mix(c, vec3(0.03, 0.42, 1.0),  smoothstep(0.6, 0.72, t));
    c = mix(c, vec3(0.06, 0.2, 1.0),   smoothstep(0.78, 1.0, t));
    return c;
  }
  float g(float x, float w){ return exp(-x * x / (w * w)); }
  float hash(float n){ return fract(sin(n) * 43758.5453); }
  vec4 histAt(float t){ return texture2D(uHist, vec2(0.002 + clamp(t, 0.0, 1.0) * uSpan, 0.5)); }
  mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
  mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
  mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
  vec3 hoverPush(vec3 p){
    vec3 dv = p - uHover; float hd = length(dv);
    float h = exp(-hd * hd * 12.0) * uHoverAmt;
    return p + (hd > 0.0001 ? dv / hd : vec3(0.0)) * h * 0.08;
  }
`;

// =====================================================================
// LOOK 1: laser. how the original was actually made: a few laser beams
// scanned through haze, recorded on film. each beam spins fast (draws a ring)
// while sliding slowly from the apex to the mouth (walks down the cone).
// every frame we drop a few thousand gaussian dots along the exact path the
// spot travelled since the last frame into an HDR buffer that decays like a
// shutter. brightness ends up proportional to dwell time, like real light.
// =====================================================================
const SAMPLES = mobile ? 2000 : 6000, HAZE_SAMPLES = mobile ? 200 : 500;
const laserVert = /* glsl */`
  ${glslCommon}
  #define NB ${NB}
  uniform float uRot0, uRot1, uK, uPx, uHaze, uLayer, uN;
  uniform vec3 uBeams[${NBT}];
  uniform vec2 uFwd[${PULSES}], uBack[${PULSES}];
  uniform vec4 uWake[8];
  uniform vec3 uView;
  attribute float aBeam, aI;
  attribute vec2 aRnd;
  varying vec3 vCol;
  // the room is full of drifting smoke. it decides how much light scatters toward
  // the lens at each point, and it nudges the beam paths so nothing is a clean circle
  float n3(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y),
               mix(mix(hash(n + 113.0), hash(n + 114.0), f.x), mix(hash(n + 170.0), hash(n + 171.0), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ return 0.5 * n3(p) + 0.25 * n3(p * 2.03 + 1.7) + 0.125 * n3(p * 4.01 + 3.1); }
  float warp(float u){
    if (u < 0.24) return u / 0.24 * 0.2;
    if (u < 0.62) return 0.2 + (u - 0.24) / 0.38 * 0.25;
    if (u < 0.75) return 0.45 + (u - 0.62) / 0.13 * 0.15;
    return 0.6 + (u - 0.75) / 0.25 * 0.4;
  }
  void main(){
    int b = int(aBeam + 0.5);
    float f = aI + fract(aRnd.x + uTime * 7.31) / uN; // new spot every frame, the shutter smooths it
    vec3 st = uBeams[b];
    float rot = mix(uRot0, uRot1, f) * (1.0 + aBeam * 0.071) + aBeam * 1.7;
    vec3 p, col; float s, I = 1.0, loose;
    if (b < NB){
      s = warp(clamp(mix(st.x, st.y, f), 0.0, 1.0));
      float x = -0.86 + 1.5 * s;
      float R = 0.035 + 0.36 * pow(min(s / 0.2, 1.0), 1.5) + 0.22 * smoothstep(0.18, 0.45, s) + 0.15 * smoothstep(0.45, 0.65, s) + 0.14 * smoothstep(0.65, 1.0, s);
      // ropes: every pass lands inside one of a few bundles, so fibres pack into thick strands with gaps between
      float pass = rot / 6.2832;
      float bid = floor(pass / 16.0) + aBeam * 31.0;
      float bundle = (hash(bid) - 0.5) * 0.16 + 0.03 * sin(pass * 0.011 + aBeam);
      float fibre = (hash(floor(pass) + aBeam * 7.0) - 0.5) * 0.007;
      R *= 1.0 + bundle + fibre;
      R *= 1.0 - 0.38 * smoothstep(0.12, 0.25, s) * (1.0 - smoothstep(0.42, 0.55, s)) * (0.5 + 0.5 * sin(rot * 0.0043 + aBeam * 2.3));
      float x2 = (hash(bid + 3.1) - 0.5) * 0.05;
      float blue = smoothstep(0.55, 1.0, s);
      float roll = blue * (0.12 + 0.25 * sin(s * 37.0 + aBeam * 1.3)) + 0.03 * sin(s * 11.0);
      float yaw = blue * 0.28 * sin(s * 23.0 + 1.3 + aBeam);
      vec3 q = vec3(0.0, cos(rot) * R, sin(rot) * R);
      p = vec3(x + x2, 0.0, 0.0) + rotY(yaw) * rotZ(roll) * q;
      col = ramp(s);
      float wave = 0.0;
      for (int i = 0; i < ${PULSES}; i++){ wave += uFwd[i].y * g(s - uFwd[i].x, 0.05); wave += uBack[i].y * g(s - uBack[i].x, 0.035) * 0.7; }
      I = (0.45 + 0.5 * uLoud) * (1.0 + 1.4 * st.z) + wave * 1.8;
      I *= 1.0 + 0.9 * uMid * g(s - uCent, 0.14);
      I *= 1.0 + 0.8 * (1.0 - smoothstep(0.1, 0.22, s));
      I *= 1.0 + 1.3 * g(s - 0.32, 0.1) + 0.6 * g(s - 0.48, 0.06); // the bright orange body and green ring on the cover
      float gl = hash(floor(aI * uN) + aBeam * 917.0 + floor(uTime * 24.0));
      I *= 1.0 + blue * uHigh * (step(0.985, gl) * 6.0 + (gl - 0.5) * 0.5);
      // the scanner blanks in and out, so you get swirling arcs rather than full rings
      float bl = fbm(vec3(cos(rot) * 1.3, sin(rot) * 1.3, rot * 0.0025 + aBeam * 7.0));
      I *= (0.55 + 0.45 * smoothstep(0.18, 0.5, bl)) * 1.2;
      loose = 0.015 + 0.05 * blue;
    } else {
      float k = float(b - NB);
      s = 0.66;
      float R = (0.12 + 0.04 * k) * (1.0 + 0.05 * sin(rot * 0.011 + k) + 0.12 * uHigh);
      float th = rot * 0.5;
      vec3 q = vec3(0.0, cos(th) * R, sin(th) * R);
      q.x -= R * (1.0 - cos(th - 0.4)) * 0.9;
      p = vec3(0.6 + 0.05 * k, -0.04, 0.03) + rotY(0.9 + 0.2 * k) * rotZ(-0.35) * rotX(uTime * 0.07 + k) * q;
      col = mix(vec3(0.1, 0.55, 1.0), vec3(0.08, 0.3, 1.0), k);
      I = (0.4 + 0.7 * uLoud + 1.4 * uHigh) * 0.35;
      loose = 0.06;
    }
    // smoke drifts the paths around a little
    vec3 t1 = vec3(uTime * 0.06, -uTime * 0.04, uTime * 0.05);
    vec3 sp = p * 1.6 + t1;
    p += (vec3(fbm(sp), fbm(sp + vec3(5.2, 1.3, 2.1)), fbm(sp + vec3(1.7, 9.2, 3.3))) - 0.44) * loose * (1.0 + 0.8 * uBass);
    float dens = fbm(p * 2.4 + t1 * 1.3);

    // your hand through the smoke: light swirls away and thins out, then drifts back
    vec3 disp = vec3(0.0); float hs = 0.0;
    for (int i = 0; i < 8; i++){
      vec3 dv = p - uWake[i].xyz; float h = exp(-dot(dv, dv) * 14.0) * uWake[i].w;
      vec3 dn = normalize(dv + vec3(1e-5));
      disp += (dn * 0.07 + cross(dn, uView) * 0.1) * h; hs += h;
    }
    p += disp;

    if (uLayer < 0.5){
      I *= (0.7 + 0.7 * dens) * max(0.15, 1.0 - 0.75 * hs) * (1.0 + 0.5 * uKick);
    } else {
      // scattered light: what the haze glows with around the beams. kicks flash it like a strobe in fog
      I *= dens * 0.5 * (1.0 + 1.3 * hs) * (uHaze + 2.2 * uKick + 0.8 * uSnare);
    }
    vCol = col * I * uK * uPower;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = uPx * (uLayer < 0.5 ? 12.0 : 70.0) * 3.0 / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const laserFrag = /* glsl */`
  uniform float uLayer;
  varying vec3 vCol;
  void main(){
    vec2 c = gl_PointCoord - 0.5; float r2 = dot(c, c) * 4.0;
    float I = uLayer < 0.5 ? exp(-r2 * 9.0) : exp(-r2 * 3.0) * (1.0 - r2);
    gl_FragColor = vec4(vCol * max(I, 0.0), 1.0);
  }
`;
const wake = Array.from({ length: 8 }, () => new THREE.Vector4(9, 9, 9, 0));
U.uWake = { value: wake }; U.uView = { value: new THREE.Vector3(0, 0, -1) };
function buildLaser(n, layer){
  const N = NBT * n;
  const aBeam = new Float32Array(N), aI = new Float32Array(N), aRnd = new Float32Array(N * 2);
  let v = 0;
  for (let b = 0; b < NBT; b++) for (let i = 0; i < n; i++){ aBeam[v] = b; aI[v] = i / n; aRnd[v * 2] = Math.random(); aRnd[v * 2 + 1] = Math.random(); v++; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aBeam', new THREE.BufferAttribute(aBeam, 1));
  geo.setAttribute('aI', new THREE.BufferAttribute(aI, 1));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(aRnd, 2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  // spread keeps the same uniform objects, so the shared values still update
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uLayer: { value: layer }, uN: { value: n } }, vertexShader: laserVert, fragmentShader: laserFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
  return new THREE.Points(geo, m);
}
const laser = buildLaser(SAMPLES, 0), haze = buildLaser(HAZE_SAMPLES, 1);
scene.add(laser, haze);

// =====================================================================
// LOOK 2: ribbon. the earlier soft-ribbon cone, now through the same film
// =====================================================================
const ringVert = /* glsl */`
  ${glslCommon}
  attribute vec4 aCR; attribute vec3 aTilt; attribute float aT, aTh, aSide, aW, aB; attribute vec4 aSeed;
  varying vec3 vCol; varying float vSide;
  vec3 ringPoint(float th){
    float r = aCR.w * (1.0 + 0.01 * sin(2.0 * th + aSeed.y * 6.283 + uTime * 0.2));
    vec3 q = vec3(0.0, cos(th) * r, sin(th) * r);
    q.x -= max(aTilt.z, 0.0) * r * (1.0 - cos(th - 0.4)) * 0.9;
    q = rotY(aTilt.x) * rotZ(aTilt.y) * q;
    return hoverPush(aCR.xyz + q);
  }
  void main(){
    float th = aTh;
    vec3 p = ringPoint(th), p1 = ringPoint(th + 0.03);
    vec3 tang = normalize(p1 - p + vec3(1e-6));
    vec3 side = normalize(cross(tang, cameraPosition - p));
    float env = 0.5 + 0.5 * sin(th + aSeed.w * 6.283 + uTime * 0.12);
    env = 0.2 + 0.8 * pow(env, 1.4);
    float w = aW * (0.6 + 0.7 * env);
    vSide = aSide;
    vec4 hs = histAt(aT);
    float fil = 1.0 - smoothstep(0.008, 0.02, aW);
    float I = aB * env * (0.22 + 1.2 * hs.r + mix(0.9 * hs.g, 1.1 * hs.b, fil) + 1.4 * hs.a);
    vec3 col = ramp(aT);
    if (aTilt.z < -0.5) col = mix(col, vec3(0.9, 0.9, 1.0), 0.7);
    vCol = col * I * 0.05 * uGain * pow(0.006 / aW, 0.7);
    gl_Position = projectionMatrix * viewMatrix * vec4(p + side * aSide * w, 1.0);
  }
`;
const ringFrag = `varying vec3 vCol; varying float vSide; void main(){ gl_FragColor = vec4(vCol * exp(-vSide * vSide * 2.6), 1.0); }`;
function rng(seed){ return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const rand = rng(1973);
function makeStrands(){
  const S = [], k = mobile ? 0.45 : 1;
  const add = (n, f) => { for (let i = 0; i < n; i++) S.push(f()); };
  const bundle = (n, b) => add(Math.round(n * k), () => ({
    x: b.x + (rand() - 0.5) * (b.dx || 0.02), r: b.r * (1 + (rand() - 0.5) * (b.dr || 0.05)),
    y: (rand() - 0.5) * 0.02, z: (rand() - 0.5) * 0.02,
    yaw: b.yaw + (rand() - 0.5) * (b.dt || 0.06), roll: b.roll + (rand() - 0.5) * (b.dt || 0.06), curl: b.curl || 0,
    t: b.t + (rand() - 0.5) * 0.03, b: b.b || 1,
  }));
  add(Math.round(260 * k), () => { const u = Math.pow(rand(), 0.8);
    return { x: -0.86 + u * 0.32, r: 0.035 + 0.36 * Math.pow(u, 1.5), y: 0, z: 0, yaw: (rand() - 0.5) * 0.06, roll: (rand() - 0.5) * 0.06, curl: 0, t: 0.02 + u * 0.12, b: 1.8 }; });
  for (let i = 0; i < 7; i++) bundle(42, { x: -0.55 + i * 0.045, r: 0.42 + i * 0.022, t: 0.2 + i * 0.026, yaw: 0.02, roll: 0.03 * (i % 3 - 1), dt: 0.07, b: 1.4 });
  for (let i = 0; i < 3; i++) bundle(30, { x: -0.25 + i * 0.05, r: 0.58 + i * 0.02, t: 0.38 + i * 0.015, yaw: 0.03, roll: 0.05, dt: 0.08 });
  bundle(22, { x: -0.18, r: 0.63, t: 0.44, yaw: -0.08, roll: 0.1, dt: 0.03, curl: -1, b: 0.8 });
  for (let i = 0; i < 4; i++) bundle(26, { x: -0.16 + i * 0.06, r: 0.64 + i * 0.03, t: 0.46 + i * 0.018, yaw: 0.05 * (i - 1.5), roll: 0.08, dt: 0.1 });
  for (let i = 0; i < 3; i++) bundle(24, { x: 0.06 + i * 0.07, r: 0.76 + i * 0.03, t: 0.55 + i * 0.03, yaw: 0.1 * (i - 1), roll: 0.12, dt: 0.12 });
  [[0.25, 0.86, 0.22, 0.05], [0.33, 0.92, 0.3, -0.18], [0.42, 0.98, 0.36, 0.12], [0.5, 0.95, 0.24, -0.08], [0.58, 1.02, 0.42, 0.2], [0.38, 0.84, 0.15, 0.3], [0.65, 0.9, 0.3, -0.25]]
    .forEach(([x, r, roll, yaw], i) => bundle(30, { x, r: r * 0.9, roll, yaw, t: 0.68 + i * 0.045, dt: 0.06, dr: 0.04, b: 0.9 }));
  bundle(70, { x: 0.62, r: 0.2, t: 0.66, yaw: 0.9, roll: -0.35, curl: 0.9, dt: 0.25, dr: 0.25, dx: 0.06, b: 1.3 });
  return S;
}
function buildRibbon(){
  const S = makeStrands(), SEG = mobile ? 72 : 120, n = S.length * (SEG + 1) * 2;
  const aCR = new Float32Array(n * 4), aTilt = new Float32Array(n * 3), aSeed = new Float32Array(n * 4);
  const aT = new Float32Array(n), aTh = new Float32Array(n), aSide = new Float32Array(n), aW = new Float32Array(n), aB = new Float32Array(n);
  const idx = new Uint32Array(S.length * SEG * 6);
  let v = 0, ii = 0;
  for (const s of S){
    const c = rand(), w = c < 0.25 ? 0.045 + rand() * 0.05 : c < 0.7 ? 0.014 + rand() * 0.02 : 0.004 + rand() * 0.004;
    const seed = [rand(), rand(), rand(), rand()], ph = rand() * Math.PI * 2, base = v;
    for (let k = 0; k <= SEG; k++) for (const side of [-1, 1]){
      aCR.set([s.x, s.y, s.z, s.r], v * 4); aTilt.set([s.yaw, s.roll, s.curl], v * 3); aSeed.set(seed, v * 4);
      aT[v] = Math.min(1, Math.max(0, s.t)); aTh[v] = ph + k / SEG * Math.PI * 2; aSide[v] = side; aW[v] = w; aB[v] = s.b; v++;
    }
    for (let k = 0; k < SEG; k++){ const a = base + k * 2, b = a + 2; idx.set([a, a + 1, b, a + 1, b + 1, b], ii); ii += 6; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (const [k, arr, sz] of [['aCR', aCR, 4], ['aTilt', aTilt, 3], ['aSeed', aSeed, 4], ['aT', aT, 1], ['aTh', aTh, 1], ['aSide', aSide, 1], ['aW', aW, 1], ['aB', aB, 1]]) geo.setAttribute(k, new THREE.BufferAttribute(arr, sz));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: ringVert, fragmentShader: ringFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, m);
}
let ribbon = null; // built on first use, it's heavy

// ---------- the beam down the axis ----------
const beamVert = /* glsl */`
  ${glslCommon}
  attribute vec2 aUV;
  varying vec2 vUV;
  void main(){
    float u = aUV.x;
    vec3 a = vec3(mix(-1.04, 0.66, u), 0.0, 0.0);
    vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), cameraPosition - a));
    float w = mix(0.01, 0.05, smoothstep(0.08, 0.35, u)) * (1.0 - 0.5 * smoothstep(0.7, 1.0, u));
    vUV = aUV;
    gl_Position = projectionMatrix * viewMatrix * vec4(a + side * aUV.y * w, 1.0);
  }
`;
const beamFrag = /* glsl */`
  ${glslCommon}
  varying vec2 vUV;
  void main(){
    float u = vUV.x, v = vUV.y;
    float core = exp(-v * v * 12.0), glow = exp(-v * v * 2.0) * 0.15;
    vec3 c = mix(vec3(1.0, 0.06, 0.02), vec3(1.0, 0.4, 0.04), smoothstep(0.06, 0.2, u));
    c = mix(c, vec3(1.0, 0.8, 0.35), smoothstep(0.2, 0.42, u));
    c = mix(c, vec3(1.0, 0.9, 0.65), smoothstep(0.45, 0.65, u));
    c = mix(c, vec3(0.45, 0.7, 1.0), smoothstep(0.75, 1.0, u));
    float fade = smoothstep(0.0, 0.015, u) * (1.0 - smoothstep(0.78, 1.0, u));
    float prof = mix(0.35, 1.0, smoothstep(0.06, 0.25, u));
    float I = (core * 1.5 + glow * 0.6) * prof * fade * (0.55 + 0.6 * uLoud + 1.4 * uKick) * uPower;
    gl_FragColor = vec4(c * I * uGain, 1.0);
  }
`;
{
  const SU = 160, uv = [], idx = [];
  for (let i = 0; i <= SU; i++) for (const s of [-1, 1]) uv.push(i / SU, s);
  for (let i = 0; i < SU; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
  geo.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  scene.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: beamVert, fragmentShader: beamFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide })));
}
// the red spark off the tip
{
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1.06, 0, 0]), 3));
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `uniform float uKick, uPx; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * 30.0 * (3.0 + uKick * 1.5) / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uKick, uLoud, uGain, uPower; void main(){ float d = length(gl_PointCoord - 0.5); float I = exp(-d * d * 40.0) * 2.0 + exp(-d * d * 10.0) * 0.2; gl_FragColor = vec4(vec3(1.0, 0.08, 0.03) * I * 0.45 * (0.7 + uLoud + uKick * 1.5) * uPower * uGain, 1.0); }`,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
  });
  scene.add(new THREE.Points(geo, m));
}

// ---------- the shutter: HDR buffer that integrates light over time ----------
const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
const acc = new THREE.WebGLRenderTarget(Math.max(1, innerWidth * DPR), Math.max(1, innerHeight * DPR), rtOpts);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const decayMat = new THREE.ShaderMaterial({
  uniforms: { uA: { value: 0.1 } },
  vertexShader: `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `uniform float uA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uA); }`,
  transparent: true, blending: THREE.NormalBlending, depthTest: false, depthWrite: false,
});
const decayScene = new THREE.Scene();
decayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), decayMat));

// ---------- post: haze scatter, film response, grain ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
const copy = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, tAcc: { value: acc.texture } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tAcc; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tAcc, vUv).rgb, 1.0); }`,
});
copy.uniforms.tAcc.value = acc.texture; // ShaderPass clones uniforms and drops render-target textures
composer.addPass(copy);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.55, 0.5);
composer.addPass(bloom);
// colour slide film: bright light spills into neighbouring dye layers (red burns to orange, blue to cyan),
// each layer saturates on its own shoulder, and a toe crushes faint haze to true black
const film = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 0.3 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uExposure; varying vec2 vUv;
    void main(){
      vec3 E = max(texture2D(tDiffuse, vUv).rgb, 0.0) * uExposure;
      vec3 X = vec3(E.r + 0.05 * E.g, E.g + 0.045 * E.r + 0.05 * E.b, E.b + 0.04 * E.g);
      X = X * X / (X + 0.05);
      vec3 o = 1.0 - exp(-X * 1.15);
      // vibrance: push colour away from grey, more where it's already strong, like saturated slide stock
      float l = dot(o, vec3(0.2126, 0.7152, 0.0722));
      o = clamp(mix(vec3(l), o, 1.5), 0.0, 1.0);
      gl_FragColor = vec4(o, 1.0);
    }`,
});
composer.addPass(film);
composer.addPass(new OutputPass());
const grain = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.03 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain; varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * d * 0.015;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float n = fract(sin(dot(vUv * 913.0 + fract(uTime) * 71.0, vec2(12.9898, 78.233))) * 43758.5453);
      float lum = dot(col, vec3(0.33));
      col += (n - 0.5) * uGrain * smoothstep(0.0, 0.25, lum); // grain lives in the light, blacks stay black
      col *= 1.0 - d * 0.6;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
});
composer.addPass(grain);

addEventListener('resize', () => {
  if (!innerWidth || !innerHeight) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  acc.setSize(innerWidth * DPR, innerHeight * DPR);
  if (!isFinite(camera.position.x)) coverView(true);
});

// ---------- hover ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane();
let hoverOn = false, lastMove = 0, lastDrop = 0, wi = 0;
canvas.addEventListener('pointermove', e => {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  hoverOn = true; lastMove = performance.now();
});
canvas.addEventListener('pointerleave', () => { hoverOn = false; });
function updateHover(dt){
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(U.uView.value).clone().negate(), controls.target);
  ray.setFromCamera(ndc, camera);
  const now = performance.now();
  if (ray.ray.intersectPlane(plane, hit)){
    U.uHover.value.lerp(hit, 0.3);
    // drop a puff into the wake as the cursor moves, so it trails like a hand through smoke
    if (hoverOn && now - lastMove < 120 && now - lastDrop > 40){ wake[wi % 8].set(hit.x, hit.y, hit.z, 1); wi++; lastDrop = now; }
  }
  for (const w of wake) w.w *= Math.exp(-dt * 1.1);
  const want = hoverOn && now - lastMove < 2500 ? 1 : 0;
  U.uHoverAmt.value += (want - U.uHoverAmt.value) * 0.08;
}

// ---------- looks ----------
const LOOKS = [
  { label: 'cloud', tip: 'laser beams through drifting smoke, with the haze glowing around them' },
  { label: 'laser', tip: 'just the beams, crisp' },
  { label: 'ribbon', tip: 'the soft ribbon cone, through the same film' },
];
let look = 0;
function setLook(i){
  look = (i + LOOKS.length) % LOOKS.length;
  if (look === 2 && !ribbon){ ribbon = buildRibbon(); scene.add(ribbon); }
  laser.visible = look < 2; haze.visible = look === 0; if (ribbon) ribbon.visible = look === 2;
  document.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', +b.dataset.look === look));
  toast(LOOKS[look].tip, 2600);
}
{
  const el = $('styles');
  LOOKS.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.label; b.dataset.look = i; b.title = s.tip; if (i === 0) b.className = 'on'; b.onclick = () => setLook(i); el.appendChild(b); });
}

// ---------- audio ----------
// put your files in /audio. switching tracks keeps the timestamp, so you can A/B the mixes
const TRACKS = [
  { name: 'original', src: 'audio/original.mp3' },
  { name: 'mike dean mix', src: 'audio/mike-dean.mp3' },
  { name: 'demo synth', demo: true },
  { name: 'mic', mic: true },
];
const DEMO = 2;
const MUTED = new URLSearchParams(location.search).has('mute'); // ?mute: analyse but stay silent (for testing)
let ac, an, out, freq, audioEl, cur = -1, demo = null, mic = null, pendingPos = 0;

function initAudio(){
  ac = new (window.AudioContext || window.webkitAudioContext)();
  an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.5;
  out = ac.createGain(); an.connect(out); out.connect(ac.destination);
  if (MUTED) out.gain.value = 0;
  freq = new Uint8Array(an.frequencyBinCount);
  audioEl = new Audio(); audioEl.crossOrigin = 'anonymous'; audioEl.preload = 'auto';
  audioEl.addEventListener('ended', () => playTrack(cur));
  audioEl.addEventListener('loadedmetadata', () => { if (pendingPos){ audioEl.currentTime = Math.min(pendingPos, audioEl.duration - 0.5); pendingPos = 0; } });
  audioEl.addEventListener('error', () => { const t = TRACKS[cur]; if (!t || t.demo || t.mic) return; toast(`no ${t.src} yet, playing the demo (or drop a file)`); playTrack(DEMO); });
  ac.createMediaElementSource(audioEl).connect(an);
}
function stopDemo(){ if (!demo) return; clearInterval(demo.timer); demo.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); demo.out.disconnect(); demo = null; }
function stopMic(){ if (!mic) return; mic.stream.getTracks().forEach(t => t.stop()); mic.node.disconnect(); mic = null; }

async function playTrack(i){
  if (!ac) return;
  const t = TRACKS[i];
  const wasPos = (cur >= 0 && TRACKS[cur].src && !audioEl.paused) ? audioEl.currentTime : 0;
  stopDemo(); stopMic(); out.gain.value = MUTED ? 0 : 1; cur = i; renderTracks();
  if (ac.state !== 'running') ac.resume();
  if (t.demo){ audioEl.pause(); startDemo(); setPlayLabel(true); return; }
  if (t.mic){
    audioEl.pause();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const node = ac.createMediaStreamSource(stream); node.connect(an); out.gain.value = 0;
      mic = { stream, node }; toast('listening. play it out loud'); setPlayLabel(true);
    } catch (e) { toast('mic blocked'); }
    return;
  }
  if (audioEl.src !== new URL(t.src, location.href).href){ pendingPos = wasPos; audioEl.src = t.src; }
  try { await audioEl.play(); setPlayLabel(true); } catch (e) {}
}

function startDemo(){
  // tiny arrangement (kick, snare, hats, bass, pad, lead) so every feature gets exercised
  const o = ac.createGain(); o.gain.value = 0.8; o.connect(an);
  const nodes = [];
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 6;
  const pad = ac.createGain(); pad.gain.value = 0.035; lp.connect(pad); pad.connect(o);
  [110, 130.81, 164.81, 246.94, 329.63].forEach((f, k) => [-8, 8].forEach(d => {
    const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = d + k * 2; s.connect(lp); s.start(); nodes.push(s);
  }));
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 1200;
  lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo);
  const noise = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const BEAT = 0.5; let next = ac.currentTime + 0.05, step = 0;
  const kick = t => { const s = ac.createOscillator(), gn = ac.createGain(); s.frequency.setValueAtTime(140, t); s.frequency.exponentialRampToValueAtTime(40, t + 0.3); gn.gain.setValueAtTime(1, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.4); s.connect(gn); gn.connect(o); s.start(t); s.stop(t + 0.45); };
  const snare = t => { const b = ac.createBufferSource(), f = ac.createBiquadFilter(), gn = ac.createGain(); b.buffer = noise; f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = 0.7; gn.gain.setValueAtTime(0.7, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.18); b.connect(f); f.connect(gn); gn.connect(o); b.start(t); b.stop(t + 0.2); };
  const hat = (t, a) => { const b = ac.createBufferSource(), f = ac.createBiquadFilter(), gn = ac.createGain(); b.buffer = noise; f.type = 'highpass'; f.frequency.value = 8000; gn.gain.setValueAtTime(a, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.05); b.connect(f); f.connect(gn); gn.connect(o); b.start(t); b.stop(t + 0.07); };
  const bassNote = (t, f) => { const s = ac.createOscillator(), gn = ac.createGain(); s.type = 'triangle'; s.frequency.value = f; gn.gain.setValueAtTime(0.5, t); gn.gain.exponentialRampToValueAtTime(0.001, t + BEAT * 0.9); s.connect(gn); gn.connect(o); s.start(t); s.stop(t + BEAT); };
  const lead = (t, f) => { const s = ac.createOscillator(), gn = ac.createGain(); s.type = 'square'; s.frequency.value = f; gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.06, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.35); s.connect(gn); gn.connect(o); s.start(t); s.stop(t + 0.4); };
  const BL = [55, 55, 65.4, 49], LD = [880, 987.8, 1318.5, 1174.7, 987.8, 880, 784, 659.3];
  const timer = setInterval(() => {
    while (next < ac.currentTime + 0.25){
      const bar = Math.floor(step / 8), beat = step % 8;
      const section = Math.floor(bar / 4) % 4;
      if (section !== 3 && beat % 2 === 0) kick(next);
      if (section >= 1 && section !== 3 && beat % 4 === 2) snare(next);
      if (section >= 1) hat(next, beat % 2 ? 0.25 : 0.12);
      if (section >= 1 && beat % 2 === 0) bassNote(next, BL[bar % 4]);
      if (section >= 2) lead(next, LD[(step + bar) % 8]);
      next += BEAT / 2; step++;
    }
  }, 50);
  demo = { nodes, out: o, timer };
}

function setPlayLabel(p){ $('play').textContent = p ? 'pause' : 'play'; }
$('play').onclick = () => togglePlay();
function togglePlay(){
  if (!ac){ start(); return; }
  const t = TRACKS[cur];
  if (t.demo || t.mic){ if (ac.state === 'running'){ ac.suspend(); setPlayLabel(false); } else { ac.resume(); setPlayLabel(true); } return; }
  if (ac.state !== 'running') ac.resume();
  if (audioEl.paused){ audioEl.play(); setPlayLabel(true); } else { audioEl.pause(); setPlayLabel(false); }
}
$('seek').onclick = e => {
  if (!audioEl || !audioEl.duration || !TRACKS[cur].src) return;
  const r = e.currentTarget.getBoundingClientRect();
  audioEl.currentTime = (e.clientX - r.left) / r.width * audioEl.duration;
};
function renderTracks(){
  const el = $('tracks'); el.innerHTML = '';
  TRACKS.forEach((t, i) => {
    const b = document.createElement('button'); b.textContent = t.name; if (i === cur) b.className = 'on';
    b.onclick = () => { if (!ac) start(i); else playTrack(i); }; el.appendChild(b);
  });
  const up = document.createElement('button'); up.textContent = 'upload ↑'; up.title = 'play your own song';
  up.onclick = () => $('file').click(); el.appendChild(up);
}
// your own song: file picker or drag-and-drop, it never leaves your browser
function addFile(f){
  if (!f || !f.type.startsWith('audio')) return;
  TRACKS.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 22).toLowerCase(), src: URL.createObjectURL(f) });
  if (!ac) start(TRACKS.length - 1); else playTrack(TRACKS.length - 1);
}
$('file').onchange = e => { addFile(e.target.files[0]); e.target.value = ''; };
renderTracks();

addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('show'); });
addEventListener('dragleave', e => { if (e.target === $('drop')) $('drop').classList.remove('show'); });
addEventListener('drop', e => {
  e.preventDefault(); $('drop').classList.remove('show');
  addFile([...e.dataTransfer.files].find(f => f.type.startsWith('audio')));
});

// ---------- analysis: whole-song features ----------
function feature(atk, rel){ return { raw: 0, prev: 0, floor: 0.2, peak: 0.6, v: 0, atk, rel, flux: 0 }; }
const F = { bass: feature(0.6, 0.14), mid: feature(0.4, 0.1), high: feature(0.55, 0.18), loud: feature(0.3, 0.06), snr: feature(0.6, 0.2) };
let lastKick = 0, lastSnare = 0, kickEnv = 0, snareEnv = 0, playing = false, centroid = 0.4, kicks = 0;
function avgHz(lo, hi){
  const hz = ac.sampleRate / an.fftSize; const a = Math.max(1, Math.floor(lo / hz)), b = Math.max(a + 1, Math.ceil(hi / hz));
  let s = 0; for (let k = a; k < b; k++) s += freq[k]; return s / (b - a) / 255;
}
function level(f, raw){
  f.prev = f.raw; f.raw = raw;
  f.floor = raw < f.floor ? raw : f.floor + (raw - f.floor) * 0.003;
  f.peak = raw > f.peak ? raw : f.peak * 0.9985;
  const n = Math.min(1, Math.max(0, (raw - f.floor) / Math.max(f.peak - f.floor, 0.12)));
  f.v += (n - f.v) * (n > f.v ? f.atk : f.rel);
  const d = Math.max(0, raw - f.prev); f.flux = f.flux * 0.9 + d * 0.1;
  return d;
}
// the scanner: each beam walks apex -> mouth on its own, offset so the cone stays covered
const beams = Array.from({ length: NBT }, (_, b) => ({ s: b / NB, boost: 0 }));
const pF = [], pB = [];
let rot = 0;
function readAudio(dt){
  const now = performance.now();
  let kickHit = false, snareHit = false;
  if (an && ac.state === 'running'){
    an.getByteFrequencyData(freq);
    const dB = level(F.bass, avgHz(30, 140));
    level(F.mid, avgHz(250, 2000));
    level(F.high, avgHz(3500, 12000));
    level(F.loud, avgHz(40, 10000));
    const dS = level(F.snr, avgHz(1500, 5000));
    const hz = ac.sampleRate / an.fftSize; let num = 0, den = 0;
    for (let k = 2; k < freq.length; k += 2){ const m = freq[k]; num += m * Math.log(k * hz); den += m; }
    if (den > 0) centroid += (((num / den) - Math.log(60)) / (Math.log(8000) - Math.log(60)) - centroid) * 0.06;
    if (dB > F.bass.flux * 3 + 0.03 && F.bass.v > 0.45 && now - lastKick > 200){ kickHit = true; lastKick = now; kickEnv = 1; }
    if (dS > F.snr.flux * 3 + 0.03 && F.snr.v > 0.5 && now - lastSnare > 160){ snareHit = true; lastSnare = now; snareEnv = 1; }
    playing = F.loud.raw > 0.05;
  } else { for (const k in F) F[k].v *= 0.94; playing = false; }

  kickEnv *= Math.exp(-dt * 7); snareEnv *= Math.exp(-dt * 9);
  const T = U.uTime.value, idle = playing ? 0 : 1;
  const amb = k => 0.18 + 0.1 * Math.sin(T * 0.6 + k);
  U.uBass.value = F.bass.v * (1 - idle) + amb(0) * idle * 0.6;
  U.uMid.value = F.mid.v * (1 - idle) + amb(2) * idle * 0.6;
  U.uHigh.value = F.high.v * (1 - idle) + amb(4) * idle * 0.4;
  U.uLoud.value = F.loud.v * (1 - idle) + amb(1) * idle * 0.5;
  // paused: the beams keep scanning but dim right down, like the show between songs
  U.uPower.value += ((playing ? 1 : 0.55) - U.uPower.value) * (1 - Math.exp(-dt * 3));
  U.uKick.value = kickEnv; U.uSnare.value = snareEnv;
  U.uCent.value = Math.min(0.95, Math.max(0.05, centroid * 1.1 - 0.05));

  // spin: mids (synths, vocals) drive the scanner speed
  U.uRot0.value = rot;
  rot += dt * 6.2832 * (30 + 16 * U.uMid.value); // real scanners run tens of hz
  U.uRot1.value = rot;
  // walk: louder = faster sweeps. a kick restarts one beam at the spark, so you see a fresh wave leave the apex
  const walk = 0.45 + 0.5 * U.uLoud.value;
  if (kickHit){ const k = kicks++ % NB; beams[k].s = 0; beams[k].boost = 1; pF.push({ t: 0, a: 0.8 }); }
  if (snareHit) pB.push({ t: 1, a: 0.8 });
  for (let b = 0; b < NBT; b++){
    const B = beams[b], s0 = B.s;
    B.s += dt * walk * (0.9 + b * 0.04);
    if (B.s > 1){ B.s -= 1; beamU[b].set(B.s - dt * walk, B.s, B.boost); }
    else beamU[b].set(s0, B.s, B.boost);
    B.boost *= Math.exp(-dt * 1.8);
  }
  for (let j = pF.length - 1; j >= 0; j--){ pF[j].t += dt * 1.1; if (pF[j].t > 1.1) pF.splice(j, 1); }
  for (let j = pB.length - 1; j >= 0; j--){ pB[j].t -= dt * 1.5; if (pB[j].t < -0.1) pB.splice(j, 1); }
  for (let j = 0; j < PULSES; j++){
    const p = pF[pF.length - 1 - j]; fwd[j].set(p ? p.t : -1, p ? p.a * (1 - p.t * 0.4) : 0);
    const q = pB[pB.length - 1 - j]; back[j].set(q ? q.t : -1, q ? q.a * (0.4 + q.t * 0.6) : 0);
  }
  // fog: bass thickens the haze, snares puff it
  U.uHaze.value = 0.25 + 0.6 * U.uBass.value + 0.8 * snareEnv;
  bloom.strength = 0.16 + 0.18 * U.uBass.value + 0.3 * snareEnv;

  hist.copyWithin(4, 0, (HIST - 1) * 4);
  hist[0] = U.uLoud.value * 255; hist[1] = U.uBass.value * 255; hist[2] = U.uHigh.value * 255;
  hist[3] = Math.min(1, Math.max(kickEnv, snareEnv * 0.8)) * 255;
  histTex.needsUpdate = true;
  meters();
}

const mEls = ['low', 'mid', 'high', 'hit'].map(k => $('m-' + k));
function meters(){
  const vals = [U.uBass.value, U.uMid.value, U.uHigh.value, Math.max(U.uKick.value, U.uSnare.value)];
  mEls.forEach((el, i) => { if (el) el.style.transform = `scaleX(${Math.min(1, vals[i]).toFixed(3)})`; });
}

// ---------- modes ----------
// shutter time in seconds: quiet passages leave it open longer, so the image settles into the still photo
let mode = 'live', expStart = performance.now(), dragging = false;
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function shutter(){
  if (mode === 'exposure') return 60;
  return 2.6 - 0.9 * U.uLoud.value;
}
function setMode(m){
  mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (m === 'exposure'){ expStart = performance.now(); clearAcc(); toast('shutter open. let the song play, then develop'); }
}
function clearAcc(){ renderer.setRenderTarget(acc); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.setRenderTarget(null); }
addEventListener('keydown', e => {
  if (e.key === ' '){ e.preventDefault(); togglePlay(); }
  else if (e.key === 'e') setMode(mode === 'live' ? 'exposure' : 'live');
  else if (e.key === 'd') develop();
  else if (e.key === 'h') document.body.classList.toggle('clean');
  else if (e.key === 'c') coverView();
  else if (e.key === 'l') setLook(look + 1);
  else if (/^[1-9]$/.test(e.key) && TRACKS[+e.key - 1]){ if (!ac) start(+e.key - 1); else playTrack(+e.key - 1); }
});

// ---------- develop ----------
let wantShot = false;
$('develop').onclick = develop;
function develop(){ wantShot = true; }
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function printShot(){
  const src = renderer.domElement, ex = document.createElement('canvas');
  ex.width = src.width; ex.height = src.height;
  const c2 = ex.getContext('2d'); c2.drawImage(src, 0, 0);
  const s = DPR, pad = 26 * s;
  c2.font = `${11 * s}px ui-monospace, Menlo, monospace`; c2.fillStyle = 'rgba(244,241,234,.8)'; c2.textBaseline = 'bottom';
  const secs = Math.round((performance.now() - expStart) / 1000);
  const tr = TRACKS[cur] ? TRACKS[cur].name : '';
  c2.fillText(`OUT OF MY MIND${tr ? '  ·  ' + tr.toUpperCase() : ''}`, pad, ex.height - pad - 16 * s);
  c2.fillText(artist ? `after ${C.work || 'the light work'} by ${artist.replace('&amp;', '&')}` : 'after the original light work', pad, ex.height - pad);
  c2.textAlign = 'right';
  c2.fillText(`${mode === 'exposure' ? 'EXPOSURE ' + fmt(secs) : 'LIVE FRAME'}  ·  ${new Date().toLocaleDateString()}`, ex.width - pad, ex.height - pad);
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  ex.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `exposure-${Date.now()}.png`; a.click(); });
  toast('developed. saved to downloads');
}

// ---------- loop ----------
let last = performance.now(), lastTouch = -1e9;
controls.addEventListener('start', () => { lastTouch = performance.now(); fly = null; dragging = true; });
controls.addEventListener('end', () => { lastTouch = performance.now(); dragging = false; });
clearAcc();
let fpsN = 0, fpsT = performance.now(), camStill = 9;
function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsN++; if (now - fpsT > 1000){ window.__fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
  U.uTime.value += dt; grain.uniforms.uTime.value = U.uTime.value;
  readAudio(dt);

  if (fly){
    fly.t = Math.min(1, fly.t + dt * 1.2);
    const k = fly.t * fly.t * (3 - 2 * fly.t);
    camera.position.lerpVectors(fly.from, fly.to, k);
    controls.target.lerp(COVER.target, k);
    if (fly.t >= 1) fly = null;
  } else if (now - lastTouch > 6000 && mode === 'live'){
    const want = coverPos().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(U.uTime.value * 0.15) * 0.05);
    camera.position.lerp(want, now - lastTouch < 9000 ? 0.01 : 0.04);
  }
  controls.update();
  updateHover(dt);

  // integrate light: fade what's there by the shutter, then add this frame's light
  // if the camera moves, old light would smear across the frame, so the shutter snaps short and eases back
  // only real moves count (drag, the glide after letting go, the fly back), not the idle sway
  if (dragging || fly || now - lastTouch < 700) camStill = 0; else camStill += dt;
  const tau = THREE.MathUtils.lerp(0.05, shutter(), THREE.MathUtils.smoothstep(camStill, 0.05, 0.6));
  const keep = Math.exp(-dt / tau);
  decayMat.uniforms.uA.value = 1 - keep;
  // laser dots deposit energy per unit time; continuous meshes deposit their steady level
  U.uK.value = 0.0125 * dt * 60 * (900 / SAMPLES);
  U.uGain.value = (1 - keep) * (mode === 'exposure' ? 0.6 : 1);
  if (mode === 'exposure') U.uK.value *= 0.08;
  renderer.autoClear = false;
  renderer.setRenderTarget(acc);
  renderer.render(decayScene, ortho);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;

  if (audioEl && TRACKS[cur] && TRACKS[cur].src && audioEl.duration){
    $('fill').style.width = (audioEl.currentTime / audioEl.duration * 100) + '%';
    $('time').textContent = `${fmt(audioEl.currentTime)} / ${fmt(audioEl.duration)}`;
  } else if (TRACKS[cur]){ $('fill').style.width = '0'; $('time').textContent = TRACKS[cur].mic ? 'live input' : 'synth'; }

  composer.render(dt);
  if (wantShot){ wantShot = false; printShot(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function start(i = 0){
  if (ac) return;
  $('intro').classList.add('gone');
  initAudio();
  playTrack(i);
}
$('intro').onclick = () => start(0);
window.__exposure = { camera, controls, coverView, U, setMode, setLook, bloom, film, F, beams, scene, laser, haze, composer, renderer, wake };
