import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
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
  el.innerHTML = artist ? `<span>cover light work by</span> ${artist}${C.url ? ' ↗' : ''}` : 'ARTIST NAME MISSING: set window.CREDIT in index.html';
  if (C.url) el.href = C.url; else el.removeAttribute('href');
  if (!artist){ el.classList.add('todo'); console.warn('[exposure] fill in window.CREDIT.artist'); }
  const who = artist ? (C.url ? `<a href="${C.url}" target="_blank" rel="noopener">${artist}</a>` : artist) : '<span style="color:#ff6a4a">[artist name]</span>';
  $('introCredit').innerHTML = `The cover of <b>OUT OF MY MIND</b> is a long-exposure photograph of a light work by ${who}.<br>All credit for the original goes to them. This is a fan tribute, not affiliated with Ye or the artist.`;
}

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(32, Math.max(innerWidth, 1) / Math.max(innerHeight, 1), 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false; controls.minDistance = 1.2; controls.maxDistance = 12;
controls.rotateSpeed = 0.6;

// the angle the cover was shot from: axis horizontal, mouth swung toward the lens
const COVER = { yaw: 0.62, pitch: 0.04, target: new THREE.Vector3(0.02, 0, 0) };
function fitDist(){
  // the page can load at 0x0 (hidden tab / iframe), keep the math sane
  if (!isFinite(camera.aspect) || camera.aspect <= 0){ camera.aspect = Math.max(innerWidth, 1) / Math.max(innerHeight, 1); camera.updateProjectionMatrix(); }
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(1.32 / Math.tan(vf), 1.5 / Math.tan(hf));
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

// ---------- shared uniforms ----------
// the music comes in as a handful of whole-song features, not per-ring bands,
// so the entire sculpture moves as one thing
const PULSES = 6;
const fwd = Array.from({ length: PULSES }, () => new THREE.Vector2(-1, 0)); // kicks, apex -> mouth
const back = Array.from({ length: PULSES }, () => new THREE.Vector2(-1, 0)); // snares, mouth -> apex
const U = {
  uTime: { value: 0 }, uPhase: { value: 0 }, uGain: { value: 1 },
  uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uLoud: { value: 0 },
  uKick: { value: 0 }, uSnare: { value: 0 }, uCentroid: { value: 0.4 },
  uW: { value: new THREE.Vector3(1, 0, 0) }, // style weights: body, waves, trace (crossfades)
  uHover: { value: new THREE.Vector3(9, 9, 9) }, uHoverAmt: { value: 0 },
  uFwd: { value: fwd }, uBack: { value: back },
};

const glslCommon = /* glsl */`
  uniform float uTime, uPhase, uGain, uBass, uMid, uHigh, uLoud, uKick, uSnare, uCentroid, uHoverAmt;
  uniform vec3 uW, uHover;
  uniform vec2 uFwd[${PULSES}], uBack[${PULSES}];
  vec3 ramp(float t){
    vec3 c = vec3(1.0, 0.015, 0.008);
    c = mix(c, vec3(1.0, 0.04, 0.01), smoothstep(0.02, 0.12, t));
    c = mix(c, vec3(1.0, 0.28, 0.0),  smoothstep(0.17, 0.24, t));
    c = mix(c, vec3(1.0, 0.55, 0.02),  smoothstep(0.24, 0.34, t));
    c = mix(c, vec3(0.95, 0.82, 0.10), smoothstep(0.33, 0.42, t));
    c = mix(c, vec3(0.20, 0.90, 0.18), smoothstep(0.42, 0.50, t));
    c = mix(c, vec3(0.06, 0.62, 0.90), smoothstep(0.50, 0.60, t));
    c = mix(c, vec3(0.08, 0.36, 1.00), smoothstep(0.60, 0.74, t));
    c = mix(c, vec3(0.10, 0.22, 1.00), smoothstep(0.80, 1.00, t));
    return c;
  }
  float g(float x, float w){ return exp(-x * x / (w * w)); }
  float waveAt(float t, out float bulge){
    float s = 0.0; bulge = 0.0;
    for (int i = 0; i < ${PULSES}; i++){
      float a = g(t - uFwd[i].x, 0.045) * uFwd[i].y; s += a; bulge += a;
      float b = g(t - uBack[i].x, 0.03) * uBack[i].y; s += b * 0.8; bulge += b * 0.4;
    }
    return s;
  }
  float hash(float n){ return fract(sin(n) * 43758.5453); }
  mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
  mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
  mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
`;

// ---------- the rings ----------
const ringVert = /* glsl */`
  ${glslCommon}
  attribute float aT, aTh, aKind;
  attribute vec4 aSeed;
  varying vec3 vCol;
  float R(float t){ return 0.95 * pow(t, 0.56) + 0.18 * smoothstep(0.55, 1.0, t); }
  void main(){
    float t = aT, th = aTh;
    float wA = uW.x, wB = uW.y, wC = uW.z;
    float bulge; float wave = waveAt(t, bulge) * wB;
    vec3 p, col; float I;

    // three broad overlapping zones, so lows/mids/highs blend instead of lighting separate rings
    float zLow = g(t - 0.08, 0.28), zMid = g(t - 0.42, 0.25), zHigh = smoothstep(0.45, 1.0, t);

    if (aKind < 0.5){
      float r = R(t) * (0.9 + 0.16 * aSeed.x);
      // body: the whole cone inhales on the song
      r *= 1.0 + wA * (0.12 * uBass * zLow + 0.08 * uMid * zMid + 0.1 * uHigh * zHigh + 0.05 * uKick);
      r *= 1.0 + 0.02 * uLoud * (wB + wC);
      r *= 1.0 + bulge * 0.13 * wB;
      // one shared ripple runs through all the loops like cloth, mids drive it
      float wob = 0.016 + (wA * 0.075 + wB * 0.03) * uMid;
      r *= 1.0 + wob * sin(2.0 * th + t * 4.0 - uTime * 1.3 + aSeed.y * 0.8) + wob * 0.5 * sin(5.0 * th - t * 7.0 + uTime * 0.9 + aSeed.w * 1.2);
      vec3 q = vec3(0.0, cos(th) * r, sin(th) * r);
      float lean = (aSeed.z - 0.5) * 0.22 + smoothstep(0.6, 1.0, t) * (aSeed.w - 0.35) * 0.6;
      // mids twist the whole thing round its axis, more toward the mouth
      float twist = wA * uMid * 0.5 * t * sin(uTime * 0.7) + uPhase * 0.05 * wC;
      q = rotX(twist) * rotY(lean) * rotZ((aSeed.x - 0.5) * 0.25 * t) * q;
      float x = -0.92 + 1.82 * t + smoothstep(0.55, 1.0, t) * (aSeed.y - 0.5) * 0.25;
      p = vec3(x, (aSeed.w - 0.5) * 0.05 * t, (aSeed.x - 0.5) * 0.06 * t) + q;

      col = ramp(t + (aSeed.w - 0.5) * 0.035);
      if (aSeed.z < 0.09 && t > 0.38 && t < 0.56) col = mix(col, vec3(0.85, 0.85, 1.0), 0.75);
      I = 0.55 + 0.8 * g(t - 0.1, 0.09) + 0.55 * g(t - 0.3, 0.12);
      I *= 1.0 - 0.35 * smoothstep(0.6, 1.0, t);
      float sweep = pow(0.5 + 0.5 * sin(th + aSeed.y * 6.283 + uTime * 0.2), 1.5);
      I *= 0.45 + 0.75 * sweep;
      I *= 0.4 + 0.9 * aSeed.z;

      // body: brightness rides the zones + loudness, highs shimmer the strands
      float bodyI = 0.35 + 0.35 * uLoud + 0.8 * (uBass * zLow + uMid * zMid + uHigh * zHigh) + 0.9 * uKick;
      bodyI *= 1.0 + uHigh * zHigh * 1.4 * (hash(aSeed.x * 91.0 + floor(uTime * 24.0)) - 0.35);
      // waves: dim base so the fronts read, kicks run out, snares run back
      float waveI = 0.3 + 0.3 * uLoud + wave * 3.5;
      float spark = pow(max(0.0, sin(th * 9.0 + aSeed.y * 40.0 + uTime * 5.0)), 40.0) * uHigh * 3.0 * zHigh;
      waveI += spark;
      // trace: each loop is being drawn right now by a moving head, the song sets its speed
      float head = uPhase * (0.7 + aSeed.z * 0.8) + aSeed.y * 6.283;
      float d = mod(head - th, 6.2832);
      float tail = exp(-d * mix(2.6, 0.7, uMid));
      float traceI = 0.1 + (0.4 + 1.0 * uLoud) * tail * 1.8 + exp(-d * 40.0) * (1.0 + uHigh * 3.0 + uKick * 2.0);
      I *= wA * bodyI + wB * waveI + wC * traceI;
      // the song's brightness (spectral centroid) slides a white-hot band along the cone
      col = mix(col, vec3(1.0, 0.95, 0.9), 0.35 * uLoud * g(t - uCentroid, 0.12) + wave * 0.35);
    } else {
      // the curl at the mouth, folds back over the beam and spins with the song
      float k = t;
      float r = (0.16 + 0.2 * k) * (0.92 + 0.16 * aSeed.x) * (1.0 + 0.3 * uHigh + 0.1 * uKick);
      vec3 q = vec3(cos(th) * r * 0.55, sin(th) * r, 0.0);
      q = rotY(1.0 + (aSeed.y - 0.5) * 0.5) * rotX(k * 2.4 + uPhase * 0.15 + aSeed.w * 0.3) * q;
      p = vec3(0.6 + 0.12 * k, -0.07 - 0.04 * k, 0.05) + q + vec3(r * 0.2, 0.0, 0.0);
      col = mix(vec3(0.15, 0.55, 1.0), vec3(0.12, 0.3, 1.0), k);
      I = (0.5 + 0.6 * pow(0.5 + 0.5 * sin(th + aSeed.z * 6.283), 2.0)) * (0.5 + 0.6 * aSeed.z);
      I *= (0.5 + 1.2 * uHigh + 0.3 * uLoud) * 2.0;
    }

    // hover: light leans away from your finger and flares where you touch it
    vec3 wp = (modelMatrix * vec4(p, 1.0)).xyz;
    vec3 dv = wp - uHover; float hd = length(dv);
    float h = exp(-hd * hd * 14.0) * uHoverAmt;
    p += (hd > 0.0001 ? dv / hd : vec3(0.0)) * h * 0.09;
    I *= 1.0 + h * 2.8;
    col = mix(col, vec3(1.0), h * 0.25);

    vCol = col * I * 0.03 * uGain;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const ringFrag = `varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.0); }`;

function buildRings(){
  const LOOPS = mobile ? 1100 : 2400, SEG = mobile ? 100 : 150, SWIRL = Math.round(LOOPS * 0.07);
  const n = LOOPS * SEG;
  const aT = new Float32Array(n), aTh = new Float32Array(n), aKind = new Float32Array(n), aSeed = new Float32Array(n * 4);
  const idx = new Uint32Array(n * 2);
  // packed in the orange, looser in the blue, like the photo
  const density = t => (0.5 + 0.9 * Math.exp(-(((t - 0.3) / 0.13) ** 2)) + 1.0 * Math.exp(-(((t - 0.1) / 0.07) ** 2)) + 0.35 * Math.exp(-(((t - 0.8) / 0.17) ** 2))) / 1.9;
  let v = 0, ii = 0;
  for (let l = 0; l < LOOPS; l++){
    const swirl = l < SWIRL;
    let t;
    if (swirl) t = Math.random();
    else do { t = 0.03 + Math.random() * 0.97; } while (Math.random() > density(t));
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    const base = v;
    for (let k = 0; k < SEG; k++){
      aT[v] = t; aTh[v] = k / SEG * Math.PI * 2; aKind[v] = swirl ? 1 : 0;
      aSeed.set(s, v * 4);
      idx[ii++] = base + k; idx[ii++] = base + (k + 1) % SEG; v++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // shader builds the real positions
  geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  geo.setAttribute('aTh', new THREE.BufferAttribute(aTh, 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: ringVert, fragmentShader: ringFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
  return new THREE.LineSegments(geo, m);
}
scene.add(buildRings());

// ---------- the beam ----------
const beamVert = /* glsl */`
  ${glslCommon}
  attribute vec2 aUV;
  varying vec2 vUV;
  void main(){
    float u = aUV.x;
    vec3 a = vec3(mix(-1.06, 0.78, u), 0.0, 0.0);
    vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), cameraPosition - a));
    float w = mix(0.005, 0.03, smoothstep(0.06, 0.3, u)) * (1.0 - 0.6 * smoothstep(0.75, 1.0, u));
    w *= 1.0 + uBass * 1.4 + uKick * 0.8;
    vUV = aUV;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(a + side * aUV.y * w, 1.0);
  }
`;
const beamFrag = /* glsl */`
  ${glslCommon}
  varying vec2 vUV;
  void main(){
    float u = vUV.x, v = vUV.y;
    float core = exp(-v * v * 40.0), glow = exp(-v * v * 5.0) * 0.12;
    vec3 c = mix(vec3(1.0, 0.1, 0.03), vec3(1.0, 0.55, 0.2), smoothstep(0.05, 0.16, u));
    c = mix(c, vec3(1.0, 0.95, 0.85), smoothstep(0.16, 0.32, u));
    c = mix(c, vec3(0.75, 0.85, 1.0), smoothstep(0.6, 0.8, u));
    c = mix(c, vec3(0.3, 0.55, 1.0), smoothstep(0.8, 1.0, u));
    float hot = mix(0.42, uCentroid, 0.5 * uLoud);
    float prof = mix(0.35, 1.0, smoothstep(0.05, 0.18, u)) * (1.0 + 0.6 * g(u - hot, 0.16));
    float fade = smoothstep(0.0, 0.01, u) * (1.0 - smoothstep(0.8, 1.0, u));
    float flick = 0.92 + 0.08 * sin(uTime * 23.0 + u * 40.0) + uSnare * 0.4 * sin(uTime * 60.0 + u * 90.0);
    float bulge; float wave = waveAt(u * 0.9, bulge) * uW.y;
    float I = (core * 3.0 + glow) * prof * fade * flick * (0.6 + uLoud * 0.7 + uKick * 1.6 + wave * 2.0);
    gl_FragColor = vec4(c * I * uGain, 1.0);
  }
`;
function buildBeam(){
  const SU = 160, uv = [], idx = [];
  for (let i = 0; i <= SU; i++) for (const s of [-1, 1]) uv.push(i / SU, s);
  for (let i = 0; i < SU; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
  geo.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: beamVert, fragmentShader: beamFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, m);
}
scene.add(buildBeam());

// the red spark off the tip, it's the kick
{
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1.08, 0, 0]), 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, uSize: { value: 30 * DPR } },
    vertexShader: `uniform float uSize, uKick; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * (3.0 + uKick * 2.0) / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uKick, uLoud, uGain; void main(){ float d = length(gl_PointCoord - 0.5); float I = exp(-d * d * 60.0) * 4.0 + exp(-d * d * 12.0) * 0.4; gl_FragColor = vec4(vec3(1.0, 0.12, 0.05) * I * (0.8 + uLoud + uKick * 2.0) * uGain, 1.0); }`,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
  });
  scene.add(new THREE.Points(geo, m));
}

// ---------- post: trails, bloom, tone map, film ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
composer.addPass(new RenderPass(scene, camera));
const after = new AfterimagePass(0.6);
composer.addPass(after);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.35, 0.4);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const film = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.035 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain; varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * d * 0.018;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float n = fract(sin(dot(vUv * 913.0 + fract(uTime) * 71.0, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * uGrain * (0.4 + 0.6 * (1.0 - dot(col, vec3(0.33))));
      col *= 1.0 - d * 0.8;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
});
composer.addPass(film);

addEventListener('resize', () => {
  if (!innerWidth || !innerHeight) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth, innerHeight);
  if (!isFinite(camera.position.x)) coverView(true);
});

// ---------- hover ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane();
let hoverOn = false, lastMove = 0;
canvas.addEventListener('pointermove', e => {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  hoverOn = true; lastMove = performance.now();
});
canvas.addEventListener('pointerleave', () => { hoverOn = false; });
function updateHover(){
  // plane through the axis, facing the camera
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), controls.target);
  ray.setFromCamera(ndc, camera);
  if (ray.ray.intersectPlane(plane, hit)) U.uHover.value.lerp(hit, 0.35);
  const want = hoverOn && performance.now() - lastMove < 2500 ? 1 : 0;
  U.uHoverAmt.value += (want - U.uHoverAmt.value) * 0.08;
}

// ---------- reactivity styles ----------
const STYLES = [
  { key: 'body', label: 'body', tip: 'the whole cone breathes: bass swells the red, mids ripple the middle, highs flare the blue' },
  { key: 'waves', label: 'waves', tip: 'kicks fire light out from the apex, snares fire it back from the mouth' },
  { key: 'trace', label: 'trace', tip: 'every loop is being drawn live, like the long exposure itself. louder = faster' },
];
let style = 0;
const wTarget = new THREE.Vector3(1, 0, 0);
function setStyle(i){
  style = (i + STYLES.length) % STYLES.length;
  wTarget.set(style === 0 ? 1 : 0, style === 1 ? 1 : 0, style === 2 ? 1 : 0);
  document.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', +b.dataset.style === style));
  updateDamp();
  toast(STYLES[style].tip, 3200);
}
{
  const el = $('styles');
  STYLES.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.label; b.dataset.style = i; b.title = s.tip; if (i === 0) b.className = 'on'; b.onclick = () => setStyle(i); el.appendChild(b); });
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
let ac, an, out, freq, audioEl, cur = -1, demo = null, mic = null, pendingPos = 0;

function initAudio(){
  ac = new (window.AudioContext || window.webkitAudioContext)();
  an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.5;
  out = ac.createGain(); an.connect(out); out.connect(ac.destination);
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
  stopDemo(); stopMic(); out.gain.value = 1; cur = i; renderTracks();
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
  // little track with a real arrangement (kick, snare, hats, bass, pad, lead) so every feature gets exercised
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
      const bar = Math.floor(step / 8), beat = step % 8, half = beat / 2;
      const section = Math.floor(bar / 4) % 4; // 0 intro, 1 groove, 2 full w lead, 3 breakdown
      if (section !== 3 && beat % 2 === 0) kick(next);
      if (section >= 1 && section !== 3 && beat % 4 === 2) snare(next);
      if (section >= 1) hat(next, beat % 2 ? 0.25 : 0.12);
      if (section >= 1 && beat % 2 === 0) bassNote(next, BL[bar % 4]);
      if (section === 2 || section === 3) lead(next, LD[(step + bar) % 8]);
      next += BEAT / 2; step++; void half;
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
}
renderTracks();

addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('show'); });
addEventListener('dragleave', e => { if (e.target === $('drop')) $('drop').classList.remove('show'); });
addEventListener('drop', e => {
  e.preventDefault(); $('drop').classList.remove('show');
  const f = [...e.dataTransfer.files].find(f => f.type.startsWith('audio'));
  if (!f) return;
  TRACKS.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 22).toLowerCase(), src: URL.createObjectURL(f) });
  if (!ac) start(TRACKS.length - 1); else playTrack(TRACKS.length - 1);
});

// ---------- analysis: whole-song features ----------
// each feature auto-levels against its own recent floor/peak, so quiet intros and loud drops both read
function feature(name, atk, rel){ return { name, raw: 0, prev: 0, floor: 0.2, peak: 0.6, v: 0, atk, rel, flux: 0 }; }
const F = { bass: feature('bass', 0.6, 0.14), mid: feature('mid', 0.4, 0.1), high: feature('high', 0.55, 0.18), loud: feature('loud', 0.3, 0.06), snr: feature('snr', 0.6, 0.2) };
const pulsesF = [], pulsesB = [];
let lastKick = 0, lastSnare = 0, kickEnv = 0, snareEnv = 0, centroid = 0.4, playing = false;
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
function readAudio(dt){
  const now = performance.now();
  let kickHit = false;
  if (an && ac.state === 'running'){
    an.getByteFrequencyData(freq);
    const dB = level(F.bass, avgHz(30, 140));
    level(F.mid, avgHz(250, 2000));
    level(F.high, avgHz(3500, 12000));
    level(F.loud, avgHz(40, 10000));
    const dS = level(F.snr, avgHz(1500, 5000));
    // spectral centroid on a log scale, 60hz..8khz -> 0..1
    const hz = ac.sampleRate / an.fftSize; let num = 0, den = 0;
    for (let k = 2; k < freq.length; k += 2){ const m = freq[k]; num += m * Math.log(k * hz); den += m; }
    if (den > 0) centroid += (((num / den) - Math.log(60)) / (Math.log(8000) - Math.log(60)) - centroid) * 0.08;
    // onsets: a jump in a band well above its usual jitter
    if (dB > F.bass.flux * 3 + 0.03 && F.bass.v > 0.45 && now - lastKick > 200){ kickHit = true; lastKick = now; kickEnv = 1; pulsesF.push({ t: 0, a: 0.6 + 0.4 * F.bass.v }); }
    if (dS > F.snr.flux * 3 + 0.03 && F.snr.v > 0.5 && now - lastSnare > 160){ lastSnare = now; snareEnv = 1; pulsesB.push({ t: 1, a: 0.5 + 0.5 * F.snr.v }); }
    playing = F.loud.raw > 0.05;
  } else { for (const k in F) F[k].v *= 0.94; playing = false; }

  kickEnv *= Math.exp(-dt * 7); snareEnv *= Math.exp(-dt * 9);
  const T = U.uTime.value;
  // with nothing playing it idles gently so the page still looks like the cover
  const idle = playing ? 0 : 1;
  const amb = k => 0.18 + 0.1 * Math.sin(T * 0.6 + k);
  U.uBass.value = F.bass.v * (1 - idle) + amb(0) * idle * 0.6;
  U.uMid.value = F.mid.v * (1 - idle) + amb(2) * idle * 0.6;
  U.uHigh.value = F.high.v * (1 - idle) + amb(4) * idle * 0.4;
  U.uLoud.value = F.loud.v * (1 - idle) + amb(1) * idle;
  U.uKick.value = kickEnv; U.uSnare.value = snareEnv;
  U.uCentroid.value = Math.min(0.95, Math.max(0.05, centroid));
  U.uPhase.value += dt * (0.5 + 3.2 * U.uLoud.value) + (kickHit ? 0.5 : 0);

  for (let j = pulsesF.length - 1; j >= 0; j--){ pulsesF[j].t += dt * 1.0; if (pulsesF[j].t > 1.15) pulsesF.splice(j, 1); }
  for (let j = pulsesB.length - 1; j >= 0; j--){ pulsesB[j].t -= dt * 1.4; if (pulsesB[j].t < -0.1) pulsesB.splice(j, 1); }
  for (let j = 0; j < PULSES; j++){
    const p = pulsesF[pulsesF.length - 1 - j]; fwd[j].set(p ? p.t : -1, p ? p.a * (1 - p.t * 0.5) : 0);
    const q = pulsesB[pulsesB.length - 1 - j]; back[j].set(q ? q.t : -1, q ? q.a * (0.5 + q.t * 0.5) : 0);
  }
  meters();
}

// little meters so you can see what it's hearing
const mEls = ['low', 'mid', 'high', 'hit'].map(k => $('m-' + k));
function meters(){
  const vals = [U.uBass.value, U.uMid.value, U.uHigh.value, Math.max(U.uKick.value, U.uSnare.value)];
  mEls.forEach((el, i) => { if (el) el.style.transform = `scaleX(${Math.min(1, vals[i]).toFixed(3)})`; });
}

// ---------- modes ----------
let mode = 'live', expStart = performance.now();
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function updateDamp(){ after.uniforms.damp.value = mode === 'exposure' ? 0.997 : (style === 2 ? 0.86 : 0.6); }
function setMode(m){
  mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  updateDamp();
  U.uGain.value = m === 'exposure' ? 0.55 : 1;
  if (m === 'exposure'){ expStart = performance.now(); toast('shutter open. let the song play, then develop'); }
}
addEventListener('keydown', e => {
  if (e.key === ' '){ e.preventDefault(); togglePlay(); }
  else if (e.key === 'e') setMode(mode === 'live' ? 'exposure' : 'live');
  else if (e.key === 'd') develop();
  else if (e.key === 'h') document.body.classList.toggle('clean');
  else if (e.key === 'c') coverView();
  else if (e.key === 'm') setStyle(style + 1);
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
  c2.fillText(artist ? `after the light work by ${artist}` : 'after the cover light work', pad, ex.height - pad);
  c2.textAlign = 'right';
  c2.fillText(`${mode === 'exposure' ? 'EXPOSURE ' + fmt(secs) : 'LIVE FRAME'}  ·  ${new Date().toLocaleDateString()}`, ex.width - pad, ex.height - pad);
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  ex.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `exposure-${Date.now()}.png`; a.click(); });
  toast('developed. saved to downloads');
}

// ---------- loop ----------
let last = performance.now(), lastTouch = -1e9;
controls.addEventListener('start', () => { lastTouch = performance.now(); fly = null; });
controls.addEventListener('end', () => { lastTouch = performance.now(); });
function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  U.uTime.value += dt; film.uniforms.uTime.value = U.uTime.value;
  U.uW.value.lerp(wTarget, 1 - Math.exp(-dt * 4)); // styles crossfade instead of cutting
  readAudio(dt);

  if (fly){
    fly.t = Math.min(1, fly.t + dt * 1.2);
    const k = fly.t * fly.t * (3 - 2 * fly.t);
    camera.position.lerpVectors(fly.from, fly.to, k);
    controls.target.lerp(COVER.target, k);
    if (fly.t >= 1) fly = null;
  } else if (now - lastTouch > 6000 && mode === 'live'){
    const want = coverPos().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(U.uTime.value * 0.15) * 0.06);
    camera.position.lerp(want, now - lastTouch < 9000 ? 0.01 : 0.04);
  }
  controls.update();
  updateHover();

  if (audioEl && TRACKS[cur] && TRACKS[cur].src && audioEl.duration){
    $('fill').style.width = (audioEl.currentTime / audioEl.duration * 100) + '%';
    $('time').textContent = `${fmt(audioEl.currentTime)} / ${fmt(audioEl.duration)}`;
  } else if (TRACKS[cur]){ $('fill').style.width = '0'; $('time').textContent = TRACKS[cur].mic ? 'live input' : 'synth'; }

  composer.render(dt);
  if (wantShot){ wantShot = false; printShot(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- start ----------
function start(i = 0){
  if (ac) return;
  $('intro').classList.add('gone');
  initAudio();
  playTrack(i);
}
$('intro').onclick = () => start(0);
window.__exposure = { camera, controls, coverView, U, setMode, setStyle, bloom, after, F };
