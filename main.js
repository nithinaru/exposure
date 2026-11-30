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
  el.innerHTML = artist ? `<b>after ${C.work || ''}</b>${artist}, 1973${C.url ? ' ↗' : ''}` : 'ARTIST NAME MISSING: set window.CREDIT in index.html';
  if (C.url) el.href = C.url; else el.removeAttribute('href');
  if (!artist){ el.style.color = '#ff6a4a'; console.warn('[exposure] fill in window.CREDIT.artist'); }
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
const COVER = { yaw: 0.5, pitch: 0.03, target: new THREE.Vector3(0.0, 0, 0) };
function fitDist(){
  if (!isFinite(camera.aspect) || camera.aspect <= 0){ camera.aspect = Math.max(innerWidth, 1) / Math.max(innerHeight, 1); camera.updateProjectionMatrix(); }
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(1.05 / Math.tan(vf), 1.3 / Math.tan(hf));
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

// ---------- sound history ----------
const HIST = 256;
const hist = new Uint8Array(HIST * 4);
const histTex = new THREE.DataTexture(hist, HIST, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
histTex.minFilter = histTex.magFilter = THREE.LinearFilter; histTex.needsUpdate = true;

// ---------- shared uniforms ----------
const NB = 6, NCURL = 2, NBT = NB + NCURL, PULSES = 6;
const U = {
  uTime: { value: 0 }, uGain: { value: 1 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uLoud: { value: 0 },
  uKick: { value: 0 }, uSnare: { value: 0 }, uCent: { value: 0.4 },
  uHist: { value: histTex }, uSpan: { value: 0.42 },
  uHover: { value: new THREE.Vector3(9, 9, 9) }, uHoverAmt: { value: 0 },
  uK: { value: 0 }, uPx: { value: DPR }, uHaze: { value: 0.3 }, uPower: { value: 0.35 },
};

// ---------- film stocks ----------
// nine colours, apex to mouth. laserium is the cover
const STOCKS = {
  laserium:   [[1,.02,.01],[1,.05,.01],[1,.26,0],[1,.4,0],[1,.66,.02],[.25,.95,.12],[.02,.75,.85],[.03,.42,1],[.06,.2,1]],
  graduation: [[1,.12,.45],[1,.18,.6],[1,.3,.75],[.95,.42,.88],[.78,.5,1],[.58,.56,1],[.38,.7,1],[.3,.82,1],[.55,.92,1]],
  "808s":     [[1,.03,.06],[1,.05,.1],[.75,.74,.82],[.68,.72,.86],[.62,.7,.9],[.56,.68,.95],[.5,.64,1],[.44,.6,1],[.4,.55,1]],
  yeezus:     [[1,0,0],[1,.01,.005],[1,.03,.01],[1,.06,.03],[1,.12,.06],[1,.22,.14],[1,.4,.3],[1,.62,.52],[1,.84,.76]],
  donda:      [[1,.92,.84],[1,.93,.86],[1,.94,.88],[1,.95,.9],[1,.96,.92],[.97,.96,.95],[.94,.95,1],[.92,.94,1],[.9,.93,1]],
};
U.uPal = { value: Array.from({ length: 9 }, () => new THREE.Vector3()) };
U.uHue = { value: 0 };
let stock = 'laserium', REACT = 1;
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // three converts hex to linear
function customStock(a, b, c){
  const A = lin(a), B = lin(b), Cc = lin(c), T = [0, .07, .21, .3, .38, .46, .55, .66, .89];
  return T.map(t => t < 0.38 ? A.map((v, i) => v + (B[i] - v) * t / 0.38) : B.map((v, i) => v + (Cc[i] - v) * (t - 0.38) / 0.62));
}
function applyStock(cols){ cols.forEach((c, i) => U.uPal.value[i].set(c[0], c[1], c[2])); }
applyStock(STOCKS.laserium);

const glslCommon = /* glsl */`
  uniform float uTime, uGain, uBass, uMid, uHigh, uLoud, uKick, uSnare, uCent, uSpan, uHoverAmt, uPower;
  uniform vec3 uHover;
  uniform sampler2D uHist;
  // laser lines, as close to the spectral colours as sRGB allows
  uniform vec3 uPal[9];
  uniform float uHue;
  vec3 hueShift(vec3 c, float a){ vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
  // the film stock: nine colours from the apex to the mouth
  vec3 ramp(float t){
    vec3 c = uPal[0];
    c = mix(c, uPal[1], smoothstep(0.02, 0.12, t));
    c = mix(c, uPal[2], smoothstep(0.17, 0.25, t));
    c = mix(c, uPal[3], smoothstep(0.25, 0.35, t));
    c = mix(c, uPal[4], smoothstep(0.35, 0.42, t));
    c = mix(c, uPal[5], smoothstep(0.42, 0.5, t));
    c = mix(c, uPal[6], smoothstep(0.5, 0.6, t));
    c = mix(c, uPal[7], smoothstep(0.6, 0.72, t));
    c = mix(c, uPal[8], smoothstep(0.78, 1.0, t));
    return max(hueShift(c, uHue), 0.0);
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
// ---------- the light's memory ----------
// every frame we write down what the scanner was doing (beam angle, where each beam was on the cone,
// how loud it was). each frame then redraws ALL the light from the last few seconds out of that record,
// from wherever the camera is now. so the exposure lives in 3d: turn it and nothing resets.
const HN = 2048, HW = 6; // rows = frames (~34s at 60fps), 6 rgba texels per row
const hdata = new Float32Array(HN * HW * 4);
const hTex = new THREE.DataTexture(hdata, HW, HN, THREE.RGBAFormat, THREE.FloatType);
hTex.minFilter = hTex.magFilter = THREE.NearestFilter; hTex.needsUpdate = true;
let head = 0;
U.uHF = { value: hTex }; U.uHead = { value: 0 }; U.uFps = { value: 60 }; U.uTau = { value: 2.6 }; U.uWin = { value: 6 };

const SAMPLES = mobile ? 3000 : 9000;
// each sample is a short segment of the beam's path, from one moment to the next. neighbouring segments
// meet end to end, so every pass is one continuous stroke (no dots), and a segment's brightness is its
// share of light spread over its length: fast stretches go thin and dim, slow turns pile up, like film.
const laserVert = /* glsl */`
  ${glslCommon}
  #define NB ${NB}
  uniform float uK, uPx, uN, uHead, uFps, uTau, uWin, uSub, uSubN, uBounce, uBdir, uTwist, uBreath, uShimmer, uNow, uSmoke, uSway, uSwayPh, uSynth;
  uniform sampler2D uHF;
  uniform vec4 uWake[8];
  uniform vec3 uView;
  attribute float aBeam, aI, aEnd, aSide;
  varying vec3 vCol; varying float vSide;
  vec4 H(float row, float col){ return texture2D(uHF, vec2((col + 0.5) / ${HW}.0, (row + 0.5) / ${HN}.0)); }
  float pick(vec4 v, int c){ return c == 0 ? v.x : (c == 1 ? v.y : (c == 2 ? v.z : v.w)); }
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
  // where the beam was at shutter position u (0 = now, 1 = oldest), its colour and power then
  vec3 beamAt(float u, int b, out vec3 col, out float I, out float wide){
    float age = -uTau * log(1.0 - clamp(u, 0.0, 0.9999) * (1.0 - exp(-uWin / uTau)));
    float af = age * uFps, k0 = floor(af), fr = af - k0;
    float r0 = mod(uHead - k0 + ${HN}.0, ${HN}.0), r1 = mod(uHead - k0 - 1.0 + ${HN}.0, ${HN}.0);
    vec4 g0 = H(r0, 0.0), g1 = H(r1, 0.0); // rot, loud, kick, snare
    vec4 m0 = H(r0, 1.0);                  // high, mid, bass, centroid
    float loud = g0.y, high = m0.x, mid = m0.y, bass = m0.z, cent = m0.w;
    float fb = float(b);
    float rot = mix(g0.x, g1.x, fr) * (1.0 + fb * 0.071) + fb * 1.7;
    float col4 = floor(fb / 4.0); int c = b - int(col4) * 4;
    vec3 p; float s, loose;
    wide = 1.0;
    if (b < NB){
      float sa = pick(H(r0, 2.0 + col4), c), sb = pick(H(r1, 2.0 + col4), c);
      float sU = (sa - sb > 0.2) ? sa - fr * 0.008 : mix(sa, sb, fr);
      float boost = pick(H(r0, 4.0 + col4), c);
      s = warp(fract(sU));
      float x = -0.86 + 1.7 * s;
      float R = 0.035 + 0.3 * pow(min(s / 0.2, 1.0), 1.4) + 0.16 * smoothstep(0.18, 0.45, s) + 0.12 * smoothstep(0.45, 0.65, s) + 0.17 * smoothstep(0.62, 1.0, s);
      float pass = rot / 6.2832;
      float bundle = 0.07 * sin(pass * 0.045 + fb * 1.3) + 0.04 * sin(pass * 0.13 + fb * 2.1);
      float fibre = 0.004 * sin(pass * 1.7 + fb * 5.0);
      float bell = 1.0 - smoothstep(0.14, 0.22, s);
      R *= 1.0 + (bundle + fibre) * (1.0 - 0.8 * bell);
      R *= 1.0 - bell * 0.55 * hash(floor(pass) * 1.7 + fb);
      R *= 1.0 - 0.38 * smoothstep(0.12, 0.25, s) * (1.0 - smoothstep(0.42, 0.55, s)) * (0.5 + 0.5 * sin(rot * 0.0043 + fb * 2.3));
      // the music moves the whole thing right now, every frame:
      // kick bounce (lopsided: one side gives more, with a smaller second lobe), bass breathing in the bell and body,
      // a hat shimmer running round the blue loops
      float th = rot;
      // no bounces: the bass slowly fills the bell, and synths roll long silky waves round the rings
      R *= 1.0 + 0.06 * uBreath * (1.0 - smoothstep(0.3, 0.6, s));
      R *= 1.0 + uSynth * (0.045 + 0.04 * s) * sin(3.0 * th + s * 7.0 - uTime * 1.1);
      float x2 = 0.02 * sin(pass * 0.031 + fb * 2.0);
      float blue = smoothstep(0.55, 1.0, s);
      float roll = blue * (0.12 + 0.25 * sin(s * 37.0 + fb * 1.3)) + 0.03 * sin(s * 11.0);
      float yaw = blue * 0.28 * sin(s * 23.0 + 1.3 + fb);
      // a real scanner never draws a clean circle: each pass is a lopsided loop that tilts and drifts a little
      // differently from the last, so loops cross like yarn and build a cloud instead of nesting
      float pn = pass * 0.05 + fb * 3.1;
      R *= 1.0 + (0.6 + 0.7 * s) * (0.05 * sin(2.0 * th + 6.2832 * n3(vec3(pn, fb, 0.0))) + 0.035 * sin(3.0 * th + 6.2832 * n3(vec3(pn * 1.3, fb, 5.0))));
      roll += (n3(vec3(pn * 0.7, fb, 9.0)) - 0.5) * (0.12 + 0.3 * s);
      yaw += (n3(vec3(pn * 0.7, fb, 13.0)) - 0.5) * (0.12 + 0.3 * s);
      vec3 off = vec3(0.0, n3(vec3(pn, 2.0, fb)) - 0.5, n3(vec3(pn, 7.0, fb)) - 0.5) * 0.06 * (0.3 + s);
      vec3 q = vec3(0.0, cos(rot) * R, sin(rot) * R);
      // the body moves: a slow wave travels from the apex to the mouth and bends the whole cone,
      // feet planted at the spark, the rest swaying, like someone moving to the song
      float body = uSway * (0.12 + 0.88 * s * s);
      vec3 sway = vec3(0.0, sin(6.2832 * (s * 0.75 - uSwayPh)) * 0.16, cos(6.2832 * (s * 0.6 - uSwayPh * 0.83)) * 0.12) * body;
      float lean = sin(6.2832 * uSwayPh * 0.5) * uSway * 0.22 * s;
      p = vec3(x + x2, 0.0, 0.0) + off + sway + rotY(yaw) * rotZ(roll + lean) * q;
      col = ramp(s);
      // synths: an oil-slick shimmer, colour sliding along the spectrum around each ring
      col = mix(col, hueShift(col, 0.9 * sin(th + s * 5.0 + uTime * 0.6)), uSynth * 0.55);
      I = (0.45 + 0.5 * mix(loud, uNow, 0.6)) * (1.0 + 0.5 * boost); // mostly the loudness of right now
      I *= 1.0 + 0.9 * mid * g(s - cent, 0.14);
      I *= 1.0 + 0.8 * bell;
      I *= 1.0 + 0.55 * g(s - 0.32, 0.1) + 0.5 * g(s - 0.48, 0.06) + 0.35 * smoothstep(0.6, 0.9, s);
      I *= 1.0 + 0.4 * blue * high; // hats lift the blue loops
      float bl = fbm(vec3(cos(rot) * 1.3, sin(rot) * 1.3, rot * 0.0025 + fb * 7.0));
      I *= (0.55 + 0.45 * smoothstep(0.18, 0.5, bl)) * 1.2;
      loose = 0.015 + 0.05 * blue;
      wide = (1.0 + 0.5 * blue) * (1.0 + 0.6 * uSynth); // synth light goes silky and wide
    } else {
      // the curl: a teardrop loop that leaves the beam's tip, sweeps down-left and folds back
      float k = fb - float(NB);
      float th = rot * 0.5;
      float cb = hash(floor(rot / 6.2832 / 9.0) + k * 13.0) - 0.5;
      float L = (0.32 + 0.05 * k + cb * 0.05) * (1.0 + 0.15 * uShimmer + 0.6 * uBounce + 0.12 * mid), W = (0.17 + 0.035 * k + cb * 0.035) * (1.0 + 0.4 * uTwist);
      float a = -L * (1.0 - cos(th)) * 0.5, bb = W * sin(th) * (0.35 + 0.65 * (1.0 - cos(th)) * 0.5);
      float phi = 0.42 + cb * 0.12;
      vec2 sc = vec2(a * cos(phi) - bb * sin(phi), a * sin(phi) + bb * cos(phi));
      vec3 right = vec3(0.877, 0.0, -0.479), fwd = vec3(-0.479, 0.0, -0.877);
      p = vec3(0.66, 0.0, 0.0) + right * sc.x + vec3(0.0, sc.y, 0.0) + fwd * (0.07 * sin(th) + cb * 0.05);
      col = mix(ramp(0.6), ramp(0.75), k);
      I = (0.4 + 0.7 * loud + 0.8 * high) * 0.5;
      loose = 0.05;
    }
    vec3 t1 = vec3(uTime * 0.06, -uTime * 0.04, uTime * 0.05);
    vec3 sp = p * 1.6 + t1;
    p += (vec3(fbm(sp), fbm(sp + vec3(5.2, 1.3, 2.1)), fbm(sp + vec3(1.7, 9.2, 3.3))) - 0.44) * loose * (1.0 + 0.8 * bass) * uSmoke * 1.4;
    float dens = fbm(p * 2.4 + t1 * 1.3);
    vec3 disp = vec3(0.0); float hs = 0.0;
    for (int i = 0; i < 8; i++){
      vec3 dv = p - uWake[i].xyz; float h = exp(-dot(dv, dv) * 10.0) * uWake[i].w;
      vec3 dn = normalize(dv + vec3(1e-5));
      disp += (dn * 0.06 + cross(dn, uView) * 0.12) * h; hs += h;
    }
    hs = min(hs, 1.5);
    // dissipate like smoke: the light near your hand spreads out and swirls, its energy thinning over the wider area
    vec3 tw = (vec3(n3(p * 9.0 + uTime), n3(p * 9.0 + 4.1 + uTime), n3(p * 9.0 + 8.3 + uTime)) - 0.5) * 0.12 * hs;
    p += disp + tw;
    wide *= 1.0 + 3.0 * hs;
    I *= (1.0 + (dens - 0.45) * 1.2 * uSmoke) / (1.0 + 2.2 * hs);
    return p;
  }
  void main(){
    int b = int(aBeam + 0.5);
    float j = fract(uTime * 7.31); // one shared offset per frame so segments tile the path exactly
    float u0 = (uSub + (aI * uN + j) / uN) / uSubN, u1 = u0 + 1.0 / (uN * uSubN);
    vec3 c0, c1; float I0, I1, w0, w1;
    vec3 p0 = beamAt(u0, b, c0, I0, w0), p1 = beamAt(u1, b, c1, I1, w1);
    vec3 pm = aEnd < 0.5 ? p0 : p1;
    vec3 dir = p1 - p0; float L = length(dir);
    vec3 tang = L > 1e-6 ? dir / L : vec3(1.0, 0.0, 0.0);
    vec3 side = normalize(cross(tang, cameraPosition - pm) + vec3(1e-6));
    float w = 0.0065 * w0;
    // stretch a little past both ends so neighbours overlap instead of leaving seams
    vec3 pos = pm + tang * (aEnd < 0.5 ? -w : w) + side * aSide * w;
    vSide = aSide;
    // the segment's share of light, spread over its length (dwell time)
    float dwell = 0.012 / max(L + 2.0 * w, 0.004);
    vCol = (aEnd < 0.5 ? c0 * I0 : c1 * I1) * dwell * uK * uPower;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }
`;
const laserFrag = /* glsl */`
  varying vec3 vCol; varying float vSide;
  void main(){ gl_FragColor = vec4(vCol * exp(-vSide * vSide * 3.0), 1.0); }
`;
const wake = Array.from({ length: 8 }, () => new THREE.Vector4(9, 9, 9, 0));
U.uWake = { value: wake }; U.uView = { value: new THREE.Vector3(0, 0, -1) };
U.uSub = { value: 0 }; U.uSubN = { value: 1 };
for (const k of ['uBounce', 'uBdir', 'uTwist', 'uBreath', 'uShimmer']) U[k] = { value: 0 };
U.uNow = { value: 0.3 }; U.uSmoke = { value: 0.7 }; U.uSway = { value: 0 }; U.uSwayPh = { value: 0 }; U.uSynth = { value: 0 };
function buildLaser(n){
  const N = NBT * n * 4;
  const aBeam = new Float32Array(N), aI = new Float32Array(N), aEnd = new Float32Array(N), aSide = new Float32Array(N);
  const idx = new Uint32Array(NBT * n * 6);
  let v = 0, ii = 0;
  for (let b = 0; b < NBT; b++) for (let i = 0; i < n; i++){
    for (const [e, sd] of [[0, -1], [0, 1], [1, -1], [1, 1]]){ aBeam[v] = b; aI[v] = i / n; aEnd[v] = e; aSide[v] = sd; v++; }
    const a = v - 4; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], ii); ii += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aBeam', new THREE.BufferAttribute(aBeam, 1));
  geo.setAttribute('aI', new THREE.BufferAttribute(aI, 1));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uN: { value: n } }, vertexShader: laserVert, fragmentShader: laserFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, m);
}
const laser = buildLaser(SAMPLES);
const lightScene = new THREE.Scene();
lightScene.add(laser);

// ---------- versions of the light ----------
// the centerpiece is swappable. each version gets the shared audio, uniforms, colours and camera,
// and hands back a scene to draw (or draws itself). switching keeps the music going.
const idleFreq = new Uint8Array(1024), idleWave = new Float32Array(2048);
const ctx = {
  THREE, U, get glslCommon(){ return glslCommon; }, mobile, DPR, renderer, camera, controls, lightScene,
  hist: { HN, HW }, pointer: null, acc: null,
  subpasses: () => (mode === 'exposure' ? 5 : 1),
  audio(){
    if (an && ac && ac.state === 'running' && freq) return { freq, wave, sampleRate: ac.sampleRate, fftSize: an.fftSize };
    // nothing playing: a quiet made-up signal so every version still breathes
    const t = U.uTime.value;
    for (let i = 0; i < idleFreq.length; i++) idleFreq[i] = 60 * Math.exp(-i / 90) * (0.6 + 0.4 * Math.sin(t * 0.7 + i * 0.05)) + 12;
    for (let i = 0; i < idleWave.length; i++) idleWave[i] = 0.12 * Math.sin(i * 0.031 + t * 2) + 0.05 * Math.sin(i * 0.11 - t * 3);
    return { freq: idleFreq, wave: idleWave, sampleRate: 48000, fftSize: 2048 };
  },
};
const VERSION_LIST = [
  { key: 'og', label: 'OG', tip: 'the cover: laser beams sweeping through smoke, burned into a 3d long exposure' },
  { key: 'waveform', tip: 'the audio signal drives the beam: every ring is the shape of the sound' },
  { key: 'photons', tip: 'light as particles pouring out of the spark, kicks send shells of light' },
  { key: 'beams', tip: 'a laser fan through fog, every ray carries a frequency band' },
  { key: 'liquid', tip: 'a 60s liquid light show: the light feeds back into itself and melts' },
  { key: 'tunnel', tip: 'inside the cone, flying down it' },
];
const versions = {};
let V = { scene: lightScene, trail: 0.08, base: true, scanner: true }, vkey = 'og';
async function setVersion(key, quiet){
  const item = VERSION_LIST.find(v => v.key === key); if (!item) return;
  if (!versions[key]){
    // OG is the scanner poured through a light touch of the liquid feedback, so it smokes a little
    try { versions[key] = key === 'og' ? (await import('./versions/liquid.js')).create(ctx, { og: true }) : (await import(`./versions/${key}.js`)).create(ctx); }
    catch (e){ console.error(e); toast(`couldn't load ${key}`); return; }
  }
  V = versions[key]; vkey = key;
  controls.enabled = !V.ownCamera;
  clearAcc();
  document.querySelectorAll('#versions button').forEach(b => b.classList.toggle('on', b.dataset.v === key));
  try { localStorage.setItem('etch.version', key); } catch (e) {}
  if (!quiet) toast(item.tip, 3000);
}


// ---------- the beam down the axis ----------
const beamVert = /* glsl */`
  ${glslCommon}
  attribute vec2 aUV;
  varying vec2 vUV;
  void main(){
    float u = aUV.x;
    vec3 a = vec3(mix(-1.04, 0.66, u), 0.0, 0.0);
    vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), cameraPosition - a));
    // a spindle: hair-thin at the red end, fattest just left of centre, tapering to a fine blue tip
    float w = 0.006 + 0.04 * exp(-pow((u - 0.42) / 0.26, 2.0));
    vUV = aUV;
    gl_Position = projectionMatrix * viewMatrix * vec4(a + side * aUV.y * w, 1.0);
  }
`;
const beamFrag = /* glsl */`
  ${glslCommon}
  varying vec2 vUV;
  void main(){
    float u = vUV.x, v = vUV.y;
    float core = exp(-v * v * 7.0), glow = exp(-v * v * 1.5) * 0.2;
    vec3 c = ramp(clamp(u * 0.95, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.96, 0.86), 0.8 * exp(-pow((u - 0.5) / 0.2, 2.0)));
    float fade = smoothstep(0.0, 0.015, u) * (1.0 - smoothstep(0.86, 1.0, u));
    float prof = 0.3 + 0.7 * exp(-pow((u - 0.45) / 0.3, 2.0));
    float I = (core * 2.4 + glow * 0.8) * prof * fade * (0.6 + 0.6 * uLoud + 0.25 * uKick) * uPower;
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
    vertexShader: `uniform float uKick, uPx; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * 30.0 * (3.0 + uKick * 0.3) / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `${glslCommon} void main(){ float d = length(gl_PointCoord - 0.5); float I = exp(-d * d * 40.0) * 2.0 + exp(-d * d * 10.0) * 0.2; gl_FragColor = vec4(ramp(0.0) * I * 0.45 * (0.7 + uLoud + uKick * 0.4) * uPower * uGain, 1.0); }`,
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
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.006 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain; varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * d * 0.005;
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

// ---------- hand-drawn icons, a little wobbly on purpose ----------
const ICON = {
  og: '<path d="M3.2 12.1c2.6-.2 5.3-.1 8 .1M5.4 12c2.4-3.6 7-6.8 14.6-7.6M5.6 12.2c2.6 3.4 7.2 6.6 14.4 7.3M19.8 4.6c1.6 2.3 2 12.4-.1 14.8"/><circle cx="2.8" cy="12.1" r="1.3" fill="currentColor" stroke="none"/>',
  waveform: '<path d="M2.5 12.3c1.6-4.8 3-5 4.4.1s2.9 5.2 4.5-.2 3-5.3 4.6.1 2.8 4.9 4.6-.3"/>',
  photons: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.5"/><circle cx="10" cy="8.4" r="1.2"/><circle cx="10.6" cy="15.2" r="1.1"/><circle cx="15.4" cy="5.6" r="1"/><circle cx="16.2" cy="12.4" r="1.3"/><circle cx="15" cy="18.6" r=".9"/><circle cx="20.4" cy="9" r=".8"/><circle cx="20.6" cy="16" r=".9"/></g>',
  beams: '<path d="M3 12.2l17.6-8M3 12l18.2-2.6M3.1 12.1l18 2.9M3 12.2l17.4 7.6"/>',
  liquid: '<path d="M12.1 3.2c-2.6 4.2-6.1 7.6-6 11.2.1 3.5 2.7 6 6 6s5.9-2.6 5.9-6c0-3.6-3.4-7-5.9-11.2zM9.2 15c.2 1.5 1.1 2.5 2.6 2.8"/>',
  tunnel: '<path d="M12 12.2c.6-.9 1.9-.4 1.8.7-.2 1.6-2.4 2-3.5.8-1.6-1.8-.6-4.6 1.6-5.1 3-.7 5.6 1.8 5.3 4.8-.4 3.9-4.6 6.1-8.2 4.8-4.3-1.6-5.6-7-3-10.7"/>',
  live: '<path d="M2.6 12.2c2.6-4.4 6-6.4 9.4-6.4s6.9 2 9.5 6.3c-2.6 4.3-6 6.3-9.5 6.3s-6.8-2-9.4-6.2z"/><circle cx="12" cy="12.1" r="2.5"/>',
  exposure: '<path d="M6.2 3.4c3.8.2 7.7.2 11.6-.1M6.3 20.7c3.8-.2 7.7-.2 11.6.1M7 3.6c.2 3.8 2.6 6.4 5 8.3 2.4 1.9 4.9 4.6 5 8.6M17.2 3.5c-.2 3.9-2.7 6.4-5.1 8.4-2.3 1.9-4.8 4.5-4.9 8.6"/>',
  shutter: '<path d="M12 3.1c4.9 0 8.9 4 8.9 8.9s-4 8.9-8.9 8.9S3.1 16.9 3.1 12 7.1 3.1 12 3.1zM9.1 3.6l5.6 9.6M20.6 9.5l-11 .1M17.4 19.1l-5.6-9.5M3.6 14.7l11 .1"/>',
  smoke: '<path d="M5 20.3c-1.8-3.2 1.6-4.6.4-7.8-.9-2.4-2.3-3.5-.8-6.4M11.8 20.6c-2.3-3.6 2.1-5.4.6-9.1-1-2.6-2.5-4.3-.4-7.4M18.6 20.2c-1.7-3 1.4-4.4.3-7.4-.8-2.2-2-3.4-.5-6"/>',
  react: '<path d="M2.4 12.3h4.4l2-5.6 3.3 11.2 2.4-8.1 1.6 2.6h5.6"/>',
  play: '<path d="M6.4 3.6c-.5 5.4-.4 11.3.3 16.9 4.6-2.4 9.3-5.1 13.4-8.3C16.2 9 11.3 6 6.4 3.6z"/>',
  develop: '<path d="M12.2 1.8c-.3 3.1-.1 6.4.3 9.1M12 22.3c.2-3.4 0-6.6-.4-9.6M1.9 11.7c3.2.4 6.6.1 9.3-.3M22.2 12.3c-3.3-.3-6.5-.1-9.5.3M4.6 4.4c2 2.1 4.2 4.5 6 6.2M19.5 19.7c-2.2-2.2-4.4-4.4-6.3-6.4M19.3 4.2c-2.1 2.2-4.3 4.3-6.2 6.3M4.4 19.6c2.3-2.1 4.4-4.2 6.3-6.2"/>',
  stock: '<path d="M3.5 12.2c3-.3 5.6-2.4 8.6-2.4s5.4 2.1 8.4 2.2M3.4 15.6c3-.3 5.7-2.3 8.7-2.3s5.4 2 8.4 2.1M7 6.4c1.5-1.6 3.2-2.4 5-2.4s3.6.8 5 2.4"/>',
  upload: '<path d="M12 18.6V5.6M7.2 10.1c1.7-1.6 3.3-3.2 4.8-4.8 1.6 1.6 3.2 3.2 4.9 4.8M5 20.4c4.6.2 9.3.2 14 0"/>',
};
const ico = (k, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ''}</svg>`;
document.querySelector('[data-mode="live"]').insertAdjacentHTML('afterbegin', ico('live'));
document.querySelector('[data-mode="exposure"]').insertAdjacentHTML('afterbegin', ico('exposure'));
document.querySelectorAll('.dial').forEach(d => d.insertAdjacentHTML('afterbegin', ico(d.dataset.k)));

// ---------- darkroom ----------
// film stocks as a second tracklist, and three dials you scrub by dragging the number sideways
const NAMES = Object.keys(STOCKS).concat('yours');
const toRGB = c => `rgb(${c.map(v => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255)).join(',')})`;
const strip = cols => `linear-gradient(90deg, ${cols.map(toRGB).join(',')})`;
const picks = [...document.querySelectorAll('#custom input')];
function setStock(name, quiet){
  stock = name;
  applyStock(name === 'yours' ? customStock(...picks.map(p => p.value)) : STOCKS[name]);
  document.querySelectorAll('#stocks button').forEach(b => b.classList.toggle('on', b.dataset.s === name));
  $('custom').hidden = name !== 'yours';
  try { localStorage.setItem('etch.stock', name); } catch (e) {}
  if (!quiet) toast(name === 'yours' ? 'your colours: apex, body, mouth' : name);
}
NAMES.forEach(n => {
  const li = document.createElement('li'), b = document.createElement('button');
  b.dataset.s = n;
  const sw = n === 'yours' ? 'linear-gradient(90deg,#f33,#fc3,#3c6,#39f,#c3f)' : strip(STOCKS[n]);
  b.innerHTML = `${n}<i style="background:${sw}"></i>`;
  b.onclick = () => setStock(n); li.appendChild(b); $('stocks').appendChild(li);
});
picks.forEach(p => p.oninput = () => setStock('yours', true));
try { const saved = localStorage.getItem('etch.stock'); setStock(saved && NAMES.includes(saved) ? saved : 'laserium', true); } catch (e) { setStock('laserium', true); }

let SHUTTER = 0.8;
const DIALS = {
  shutter: { min: 0.3, max: 6, v: SHUTTER, fmt: v => v.toFixed(1) + 's', set: v => { SHUTTER = v; } },
  smoke:   { min: 0, max: 2, v: 0.7, fmt: v => Math.round(v * 100) + '%', set: v => { U.uSmoke.value = v; } },
  react:   { min: 0, max: 2, v: 1, fmt: v => Math.round(v * 100) + '%', set: v => { REACT = v; } },
};
document.querySelectorAll('.dial').forEach(el => {
  const d = DIALS[el.dataset.k], out = el.querySelector('b'), bar = el.querySelector('u');
  const show = () => { out.textContent = d.fmt(d.v); bar.style.transform = `scaleX(${(d.v - d.min) / (d.max - d.min)})`; };
  const put = v => { d.v = Math.min(d.max, Math.max(d.min, v)); d.set(d.v); show(); };
  d.put = put;
  let x0 = null, v0 = 0;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; v0 = d.v; el.setPointerCapture(e.pointerId); el.classList.add('drag'); });
  el.addEventListener('pointermove', e => { if (x0 !== null) put(v0 + (e.clientX - x0) / 160 * (d.max - d.min)); });
  const up = () => { x0 = null; el.classList.remove('drag'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); put(d.v - Math.sign(e.deltaY) * (d.max - d.min) / 40); }, { passive: false });
  el.addEventListener('dblclick', () => put({ shutter: 0.8, smoke: 0.7, react: 1 }[el.dataset.k]));
  el.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') put(d.v + (d.max - d.min) / 40); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') put(d.v - (d.max - d.min) / 40); });
  put(d.v);
});
$('fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
// click the light to change stock, double-click to go back to the cover view
let downAt = null, clickTimer = 0;
canvas.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  if (!downAt) return;
  const still = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5 && performance.now() - downAt.t < 300;
  downAt = null; if (!still || ringOpen) return;
  clearTimeout(clickTimer);
  clickTimer = setTimeout(() => setStock(NAMES[(NAMES.indexOf(stock) + 1) % (NAMES.length - 1)]), 260);
});
canvas.addEventListener('dblclick', () => { clearTimeout(clickTimer); coverView(); });

VERSION_LIST.forEach((v, i) => {
  const b = document.createElement('button'); b.dataset.v = v.key; b.title = v.tip;
  b.innerHTML = `${ico(v.key)}${v.label || v.key}`;
  b.onclick = () => setVersion(v.key); $('versions').appendChild(b);
});

// ---------- audio ----------
// put your files in /audio. switching tracks keeps the timestamp, so you can A/B the mixes
const TRACKS = [
  { name: 'out of my mind', src: 'audio/original.mp3' },
  { name: 'mike dean mix', src: 'audio/mike-dean.mp3' },
  { name: 'demo synth', demo: true },
  { name: 'microphone', mic: true },
];
const DEMO = 2;
const MUTED = new URLSearchParams(location.search).has('mute'); // ?mute: analyse but stay silent (for testing)
let wave = new Float32Array(2048);
let ac, an, out, freq, audioEl, cur = -1, demo = null, mic = null, pendingPos = 0;

function initAudio(){
  ac = new (window.AudioContext || window.webkitAudioContext)();
  an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.15;
  out = ac.createGain(); an.connect(out); out.connect(ac.destination);
  if (MUTED) out.gain.value = 0;
  freq = new Uint8Array(an.frequencyBinCount); wave = new Float32Array(an.fftSize);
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
// songs that aren't on the server (the mp3s are kept out of the repo) quietly drop off the list
TRACKS.filter(t => t.src && !t.src.startsWith('blob:')).forEach(t => {
  fetch(t.src, { method: 'HEAD' }).then(r => { if (!r.ok) throw 0; }).catch(() => { const i = TRACKS.indexOf(t); if (i >= 0 && i !== cur){ TRACKS.splice(i, 1); if (cur > i) cur--; renderTracks(); } });
});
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

// hand-drawn play / pause, a bit wobbly on purpose
const ICON_PLAY = '<svg class="ico" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="1.4" d="M6.4 3.6c-.5 5.4-.4 11.3.3 16.9 4.6-2.4 9.3-5.1 13.4-8.3C16.2 9 11.3 6 6.4 3.6z"/></svg>';
const ICON_PAUSE = '<svg class="ico" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="1.4" d="M6.3 4.1c-.2 5.3 0 10.6.6 15.9l3.1-.2c-.5-5.3-.6-10.6-.4-15.9zM14.4 4.3c.3 5.2.2 10.5-.3 15.6l3.2.2c.4-5.3.4-10.6.1-15.9z"/></svg>';
function setPlayLabel(p){ const b = $('play'); b.innerHTML = p ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', p ? 'pause' : 'play'); }
setPlayLabel(false);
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
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
function renderTracks(){
  const el = $('tracks'); el.innerHTML = '';
  const add = (label, on, fn, n) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.innerHTML = `<i>${n}</i>${label}`; if (on) b.className = 'on'; b.onclick = fn;
    li.appendChild(b); el.appendChild(li);
  };
  TRACKS.forEach((t, i) => add(t.name, i === cur, () => { if (!ac) start(i); else playTrack(i); }, ROMAN[i] || i + 1));
  add('your own song', false, () => $('file').click(), ico('upload', 'ic ic-sm'));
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
const F = { flat: feature(0.08, 0.08), bass: feature(0.85, 0.16), mid: feature(0.6, 0.12), high: feature(0.8, 0.22), loud: feature(0.6, 0.1), snr: feature(0.85, 0.25) };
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
let rot = 0, bounceX = 0, bounceV = 0, bounceDir = 0, twistX = 0, twistV = 0, energyEnv = 0, swayPush = 0, synthEnv = 0;
function writeRow(r, rt, loud, kick, snare, high, mid, bass, cent){
  const o = r * HW * 4;
  hdata[o] = rt; hdata[o + 1] = loud; hdata[o + 2] = kick; hdata[o + 3] = snare;
  hdata[o + 4] = high; hdata[o + 5] = mid; hdata[o + 6] = bass; hdata[o + 7] = cent;
  for (let b = 0; b < 8; b++){ hdata[o + 8 + b] = b < NBT ? beams[b].s : 0; hdata[o + 16 + b] = b < NBT ? beams[b].boost : 0; }
}
// backfill a calm past so the first frames already have a full exposure to draw from
(() => {
  const step = 1 / 60;
  for (let k = HN - 1; k >= 0; k--){
    const age = k * step, r = ((head - k) % HN + HN) % HN;
    const saved = beams.map(B => B.s);
    beams.forEach((B, b) => { B.s = b / NB + 10 - age * 0.5 * (0.9 + b * 0.04); });
    writeRow(r, -age * 6.2832 * 32, 0.2, 0, 0, 0.15, 0.2, 0.15, 0.4);
    beams.forEach((B, b) => { B.s = saved[b]; });
  }
  beams.forEach((B, b) => { B.s = b / NB + 10; });
  hTex.needsUpdate = true;
})();
function readAudio(dt){
  const now = performance.now();
  let kickHit = false, snareHit = false;
  if (an && ac.state === 'running'){
    an.getByteFrequencyData(freq); an.getFloatTimeDomainData(wave);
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
  U.uKick.value = kickEnv * REACT; U.uSnare.value = snareEnv * REACT;
  U.uCent.value = Math.min(0.95, Math.max(0.05, centroid * 1.1 - 0.05));

  // spin: mids (synths, vocals) drive the scanner speed. real scanners run tens of hz
  rot += dt * 6.2832 * (32 + 14 * U.uMid.value);
  // walk: louder = faster sweeps. a kick restarts one beam at the spark (next whole number, s only ever grows)
  const walk = 0.22 + 0.25 * U.uLoud.value; // slow walk = passes sit close together and merge
  if (kickHit && REACT > 0.05){ const k = kicks++ % NB; beams[k].s = Math.floor(beams[k].s) + 1; beams[k].boost = Math.min(2, REACT); }
  // a kicked beam shoots out fast while its boost lasts, so the wave still races across the cone
  for (let b = 0; b < NBT; b++){ beams[b].s += dt * walk * (0.9 + b * 0.04) * (1 + 4 * beams[b].boost); beams[b].boost *= Math.exp(-dt * 1.8); }
  // react: how hard the music drives the light (0 = a still photo, 2 = everything doubled)
  const R = REACT, L = Math.max(0, Math.min(1.6, 0.3 + (U.uLoud.value - 0.3) * R));
  // springs, stepped every frame and sent straight to the shader, so the whole sculpture moves with the hit, no lag.
  // kick = lopsided bounce, snare = sway (rings tilt), each hit from a new direction
  if (kickHit){ bounceV += 3.2 * REACT; bounceDir = bounceDir * 0.4 + Math.random() * Math.PI * 2 * 0.6; }
  if (snareHit){ twistV += (Math.random() < 0.5 ? -1 : 1) * 2.2 * REACT; }
  const sub = 4, h = dt / sub; // a few substeps keep the springs smooth at any frame rate
  for (let i = 0; i < sub; i++){
    bounceV += (-((2 * Math.PI * 2.6) ** 2) * bounceX - 2 * 4.0 * bounceV) * h; bounceX += bounceV * h;
    twistV += (-((2 * Math.PI * 1.7) ** 2) * twistX - 2 * 2.6 * twistV) * h; twistX += twistV * h;
  }
  bounceX = Math.max(-0.3, Math.min(0.4, bounceX)); twistX = Math.max(-0.5, Math.min(0.5, twistX));
  U.uBounce.value = bounceX; U.uBdir.value = bounceDir; U.uTwist.value = twistX;
  U.uBreath.value += (U.uBass.value * REACT - U.uBreath.value) * Math.min(1, dt * 3);
  // the dance: an energy envelope that rises and falls smoothly (no per-hit jolts) sets how much the body moves,
  // and the wave keeps travelling, a bit faster when the song pushes. kicks only nudge it along
  const eTarget = Math.min(1.4, (0.35 * U.uLoud.value + 0.35 * U.uBass.value + 0.3 * U.uMid.value) * REACT * 1.4);
  energyEnv += (eTarget - energyEnv) * Math.min(1, dt * (eTarget > energyEnv ? 2.2 : 0.9));
  U.uSway.value = playing ? energyEnv : energyEnv * 0.5 + 0.12;
  swayPush += (kickHit ? 0.06 : 0); swayPush *= Math.exp(-dt * 3);
  U.uSwayPh.value += dt * (0.18 + 0.32 * energyEnv) + swayPush * dt * 8;
  // synths: sustained, tonal sound in the mids/highs (low spectral flatness) rather than drum transients
  if (an && ac.state === 'running' && freq){
    const hz = ac.sampleRate / an.fftSize, a0 = Math.floor(250 / hz), a1 = Math.floor(5000 / hz);
    let lg = 0, ar = 0, nn = 0;
    // byte data is in decibels, flatness needs real power: back out of the dB scale first
    const dbLo = an.minDecibels, dbSpan = an.maxDecibels - an.minDecibels;
    for (let k = a0; k < a1; k++){ const pw = Math.pow(10, (dbLo + freq[k] / 255 * dbSpan) / 10) + 1e-12; lg += Math.log(pw); ar += pw; nn++; }
    const flat = Math.exp(lg / nn) / (ar / nn); // 1 = noisy, 0 = pure tones
    // relative to this song's own recent range, so it lights up when the synths come in, not all the time
    level(F.flat, flat);
    const tonal = Math.max(0, 1 - F.flat.v * 1.4);
    const steady = Math.max(0, Math.min(1, 1.2 - F.snr.flux * 12));
    window.__synth = { flat: +flat.toFixed(2), tonal: +tonal.toFixed(2), steady: +steady.toFixed(2) };
    synthEnv += (tonal * steady * F.mid.v - synthEnv) * Math.min(1, dt * 1.5);
  } else synthEnv *= Math.exp(-dt);
  U.uSynth.value = Math.max(0, Math.min(1, (synthEnv * 1.2 - 0.42) * 2.4)) * Math.min(1, REACT);
  U.uShimmer.value += (U.uHigh.value * REACT - U.uShimmer.value) * Math.min(1, dt * 20);
  U.uNow.value += (Math.max(0.15, 0.3 + (U.uLoud.value - 0.3) * REACT) - U.uNow.value) * Math.min(1, dt * 18);
  writeRow((head = (head + 1) % HN), rot, L, kickEnv * R, snareEnv * R, U.uHigh.value * R, U.uMid.value * R, U.uBass.value * R, U.uCent.value);
  U.uHead.value = head; hTex.needsUpdate = true;
  // fog: bass thickens the haze, snares puff it
  U.uHaze.value = 0.25 + 0.6 * U.uBass.value + 0.8 * snareEnv;
  bloom.strength = 0.14 + 0.12 * U.uBass.value;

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
  return SHUTTER * (1 - 0.3 * U.uLoud.value);
}
function setMode(m){
  mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (m === 'exposure'){ expStart = performance.now(); toast('shutter open for 30 seconds of light. turn it, it stays'); }
}
function clearAcc(){ renderer.setRenderTarget(acc); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.setRenderTarget(null); }
addEventListener('keydown', e => {
  if (e.key === ' '){ e.preventDefault(); togglePlay(); }
  else if (e.key === 'e') setMode(mode === 'live' ? 'exposure' : 'live');
  else if (e.key === 'd') develop();
  else if (e.key === 'h') document.body.classList.toggle('clean');
  else if (e.key === 'f') $('fs').click();
  else if (e.key === ']' || e.key === '[') { const i = VERSION_LIST.findIndex(v => v.key === vkey); setVersion(VERSION_LIST[(i + (e.key === ']' ? 1 : VERSION_LIST.length - 1)) % VERSION_LIST.length].key); }
  else if (e.key === 'c') coverView();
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
  c2.font = `${13 * s}px 'IM Fell DW Pica', Georgia, serif`; c2.fillStyle = 'rgba(244,241,234,.8)'; c2.textBaseline = 'bottom';
  const secs = Math.round((performance.now() - expStart) / 1000);
  const tr = TRACKS[cur] ? TRACKS[cur].name : '';
  c2.fillText(`etch${tr ? '  ·  ' + tr : ''}`, pad, ex.height - pad - 16 * s);
  c2.fillText(artist ? `after ${C.work || 'the light work'} by ${artist.replace('&amp;', '&')}` : 'after the original light work', pad, ex.height - pad);
  c2.textAlign = 'right';
  c2.fillText(`${mode === 'exposure' ? 'EXPOSURE ' + fmt(secs) : 'LIVE FRAME'}  ·  ${new Date().toLocaleDateString()}`, ex.width - pad, ex.height - pad);
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  ex.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `etch-${Date.now()}.png`; a.click(); });
  toast('developed. saved to downloads');
}


// ---------- interfaces: sleeve, program, radial ----------
const UIS = ['sleeve', 'program', 'radial'];
const homes = { versions: $('versions').parentNode, credit: $('credit').parentNode };
const cycle = (arr, v) => arr[(arr.indexOf(v) + 1) % arr.length];
function setUI(mode){
  document.body.classList.remove(...UIS.map(u => 'ui-' + u), 'folded');
  document.body.classList.add('ui-' + mode);
  document.querySelectorAll('#uiswitch button').forEach(b => b.classList.toggle('on', b.dataset.ui === mode));
  const side = document.querySelector('.side'), chrome = document.querySelector('.chrome');
  if (mode === 'program'){ side.insertBefore($('versions'), side.children[1]); chrome.appendChild($('credit')); }
  else { homes.versions.insertBefore($('versions'), homes.versions.firstChild); homes.credit.insertBefore($('credit'), homes.credit.firstChild); }
  try { localStorage.setItem('etch.ui', mode); } catch (e) {}
}
document.querySelectorAll('#uiswitch button').forEach(b => b.onclick = () => setUI(b.dataset.ui));
document.querySelector('.mark').addEventListener('click', () => { if (document.body.classList.contains('ui-program')) document.body.classList.toggle('folded'); });

// the ring: press and hold (or right click) anywhere, slide to an item, let go
const RING = [
  { k: 'play', label: () => (audioEl && !audioEl.paused) || (ac && ac.state === 'running' && !(TRACKS[cur] && TRACKS[cur].src)) ? 'pause' : 'play', go: () => togglePlay() },
  { k: 'og', label: () => 'light · ' + (VERSION_LIST.find(v => v.key === vkey)?.label || vkey), go: () => setVersion(cycle(VERSION_LIST.map(v => v.key), vkey)) },
  { k: 'stock', label: () => 'stock · ' + stock, go: () => setStock(cycle(NAMES.slice(0, -1), stock)) },
  { k: 'exposure', label: () => mode === 'exposure' ? 'back to live' : 'long exposure', go: () => setMode(mode === 'exposure' ? 'live' : 'exposure') },
  { k: 'develop', label: () => 'develop', go: () => develop() },
  { k: 'shutter', label: () => 'shutter · ' + SHUTTER.toFixed(1) + 's', go: () => { const v = [0.4, 0.8, 1.6, 3.2]; const i = v.findIndex(x => x >= SHUTTER - 0.01); DIALS.shutter.put(v[(i + 1) % v.length]); } },
  { k: 'smoke', label: () => 'smoke · ' + Math.round(U.uSmoke.value * 100) + '%', go: () => { const v = [0, 0.7, 1.4, 2]; const i = v.findIndex(x => x >= U.uSmoke.value - 0.01); DIALS.smoke.put(v[(i + 1) % v.length]); } },
  { k: 'upload', label: () => 'your own song', go: () => $('file').click() },
];
const ringEl = $('radial');
ringEl.innerHTML = '<div class="core"></div>' + RING.map(r => `<div class="it" data-k="${r.k}">${ico(r.k)}<span></span></div>`).join('');
let ringOpen = false, ringAt = null, holdT = 0, hot = -1;
function openRing(x, y){
  ringOpen = true; ringAt = { x, y }; hot = -1; controls.enabled = false; clearTimeout(clickTimer);
  ringEl.style.left = x + 'px'; ringEl.style.top = y + 'px';
  [...ringEl.querySelectorAll('.it')].forEach((el, i) => {
    const a = -Math.PI / 2 + i / RING.length * Math.PI * 2, R = 104;
    el.style.transform = `translate(${Math.cos(a) * R}px, ${Math.sin(a) * R}px) scale(1)`;
    el.querySelector('span').textContent = RING[i].label(); el.classList.remove('hot');
  });
  ringEl.classList.add('open'); $('hint').classList.add('gone');
}
function closeRing(fire){
  if (!ringOpen) return;
  ringOpen = false; ringEl.classList.remove('open'); controls.enabled = !V.ownCamera;
  ringEl.querySelectorAll('.it').forEach(el => { el.style.transform = 'translate(0,0) scale(.3)'; });
  if (fire && hot >= 0) RING[hot].go();
}
canvas.addEventListener('pointerdown', e => {
  if (!document.body.classList.contains('ui-radial') || e.button > 0) return;
  clearTimeout(holdT); const x = e.clientX, y = e.clientY;
  holdT = setTimeout(() => openRing(x, y), 300);
});
addEventListener('pointermove', e => {
  if (holdT && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) { clearTimeout(holdT); holdT = 0; }
  if (!ringOpen) return;
  const dx = e.clientX - ringAt.x, dy = e.clientY - ringAt.y, d = Math.hypot(dx, dy);
  let a = Math.atan2(dy, dx) + Math.PI / 2; if (a < 0) a += Math.PI * 2;
  hot = d > 34 ? Math.round(a / (Math.PI * 2) * RING.length) % RING.length : -1;
  ringEl.querySelectorAll('.it').forEach((el, i) => el.classList.toggle('hot', i === hot));
});
addEventListener('pointerup', e => {
  clearTimeout(holdT); holdT = 0;
  if (!ringOpen) return;
  // a tap straight on an item works too
  const t = e.target.closest && e.target.closest('#radial .it'); if (t) hot = RING.findIndex(r => r.k === t.dataset.k);
  closeRing(true);
});
canvas.addEventListener('contextmenu', e => { if (!document.body.classList.contains('ui-radial')) return; e.preventDefault(); openRing(e.clientX, e.clientY); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeRing(false); });
try { const su = localStorage.getItem('etch.ui'); setUI(UIS.includes(su) ? su : 'sleeve'); } catch (e) { setUI('sleeve'); }

// ---------- the film strip ----------
// the progress bar is a strip of 35mm film. every few seconds of song it develops a tiny frame of the light,
// so the strip fills up with your listen. click a frame to go back to that moment.
const FRAME_SEC = 4;
const filmStrip = $('frames'), shots = new Map();
let stripKey = '';
function buildStrip(){
  const dur = audioEl && TRACKS[cur] && TRACKS[cur].src ? audioEl.duration : 0;
  const key = (TRACKS[cur] ? TRACKS[cur].name : '') + ':' + Math.round(dur || 0);
  if (key === stripKey) return; stripKey = key; shots.clear(); filmStrip.innerHTML = '';
  const n = dur ? Math.ceil(dur / FRAME_SEC) : 24;
  for (let i = 0; i < n; i++){
    const f = document.createElement('button'); f.className = 'frame'; f.dataset.i = i;
    f.innerHTML = `<em>${i + 1}${i % 2 ? 'A' : ''}</em>`;
    f.onclick = () => { if (audioEl && TRACKS[cur].src && audioEl.duration) audioEl.currentTime = Math.min(audioEl.duration - 0.2, i * FRAME_SEC); };
    filmStrip.appendChild(f);
  }
}
const thumb = document.createElement('canvas'); thumb.width = 96; thumb.height = 64;
const tctx = thumb.getContext('2d');
let lastShot = -1;
function maybeShoot(){
  const live = audioEl && TRACKS[cur] && TRACKS[cur].src && audioEl.duration;
  const t = live ? audioEl.currentTime : U.uTime.value;
  const i = Math.floor(t / FRAME_SEC);
  if (i === lastShot) return; lastShot = i;
  buildStrip();
  const kids = filmStrip.children; if (!kids.length) return;
  const slot = live ? kids[i] : kids[i % kids.length];
  if (!slot) return;
  const src = renderer.domElement, ar = src.width / src.height, w = src.height * 1.5;
  tctx.fillStyle = '#000'; tctx.fillRect(0, 0, 96, 64);
  tctx.drawImage(src, Math.max(0, (src.width - w) / 2), 0, Math.min(src.width, w), src.height, 0, 0, 96, 64);
  slot.style.backgroundImage = `url(${thumb.toDataURL('image/jpeg', 0.7)})`;
  slot.classList.add('shot');
}
function stripPlayhead(){
  const live = audioEl && TRACKS[cur] && TRACKS[cur].src && audioEl.duration;
  const n = filmStrip.children.length; if (!n) return;
  const pos = live ? audioEl.currentTime / FRAME_SEC : (U.uTime.value / FRAME_SEC) % n;
  const fw = filmStrip.children[0].offsetWidth + 2;
  // keep the frame being exposed near the left third, the strip slides underneath
  const follow = Math.max(0, pos * fw - $('film').clientWidth * 0.33);
  const maxX = Math.max(0, n * fw - $('film').clientWidth);
  // if you've been browsing with the trackpad, stay put for a moment, then glide back to the live frame
  if (performance.now() - browseAt > 2600) browseX += (follow - browseX) * 0.08;
  browseX = Math.min(maxX, Math.max(0, browseX));
  filmStrip.style.transform = `translateX(${-browseX}px)`;
  $('gate').style.left = `${pos * fw - browseX}px`;
}
let browseX = 0, browseAt = -1e9;
// two-finger swipe (sideways or up/down) slides through the frames
$('film').addEventListener('wheel', e => {
  e.preventDefault();
  browseX += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  browseAt = performance.now();
}, { passive: false });
$('edge').textContent = 'ETCH 1973  ▸  LASERIUM STOCK  ▸  OUT OF MY MIND  ▸  ' + new Date().getFullYear() + '  ▸  ';

// ---------- loop ----------
let last = performance.now(), lastTouch = -1e9;
controls.addEventListener('start', () => { lastTouch = performance.now(); fly = null; dragging = true; });
controls.addEventListener('end', () => { lastTouch = performance.now(); dragging = false; });
clearAcc();
ctx.acc = acc; ctx.pointer = ndc;
try { const sv = localStorage.getItem('etch.version'); setVersion(sv && VERSION_LIST.some(v => v.key === sv) ? sv : 'og', true); } catch (e) { setVersion('og', true); }
let fpsN = 0, fpsT = performance.now();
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

  // the exposure lives in the 3d history (uTau / uWin). the screen buffer only blends a few frames to smooth grain,
  // so turning the camera never wipes anything, it just redraws the same light from the new angle
  U.uFps.value += (Math.min(120, 1 / Math.max(dt, 1e-3)) - U.uFps.value) * 0.05;
  const tauH = mode === 'exposure' ? 30 : shutter();
  U.uTau.value += (tauH - U.uTau.value) * (1 - Math.exp(-dt * 2));
  U.uWin.value = Math.min(HN / U.uFps.value * 0.98, mode === 'exposure' ? 33 : U.uTau.value * 1.6);
  V.update?.(dt);
  const keep = Math.exp(-dt / (V.trail ?? 0.08));
  decayMat.uniforms.uA.value = 1 - keep;
  U.uK.value = 0.18 * (1 - keep) * Math.pow(U.uTau.value / 1.7, 0.08) / (mode === 'exposure' ? 5 : 1);
  U.uGain.value = (1 - keep);
  renderer.autoClear = false;
  renderer.setRenderTarget(acc);
  renderer.render(decayScene, ortho);
  const cam = V.camera || camera;
  if (V.base !== false) renderer.render(scene, cam);
  if (V.scanner){
    const K = mode === 'exposure' ? 5 : 1;
    U.uSubN.value = K;
    for (let k = 0; k < K; k++){ U.uSub.value = k; renderer.render(lightScene, cam); }
  } else if (V.render){ U.uSubN.value = 1; U.uSub.value = 0; V.render(renderer, cam); }
  else renderer.render(V.scene, cam);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;

  if (audioEl && TRACKS[cur] && TRACKS[cur].src && audioEl.duration){
    $('fill').style.width = (audioEl.currentTime / audioEl.duration * 100) + '%';
    $('time').textContent = `${fmt(audioEl.currentTime)} / ${fmt(audioEl.duration)}`;
  } else if (TRACKS[cur]){ $('fill').style.width = '0'; $('time').textContent = TRACKS[cur].mic ? 'live input' : 'synth'; }

  composer.render(dt);
  if (ac) { maybeShoot(); stripPlayhead(); }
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
$('intro').onclick = () => start(0); // track 0 is the song if it's there, otherwise the demo
window.__exposure = { setUI, setVersion, versions, hTex, camera, controls, coverView, U, setMode, bloom, film, F, beams, scene, laser, composer, renderer, wake };
