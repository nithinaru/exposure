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
const creditText = artist ? `original light work & photograph by ${artist}` : 'ARTIST NAME MISSING: set window.CREDIT in index.html';
{
  const el = $('credit');
  el.innerHTML = artist ? `<span>cover light work by</span> ${artist}${C.url ? ' ↗' : ''}` : creditText;
  if (C.url) el.href = C.url; else el.removeAttribute('href');
  if (!artist) { el.classList.add('todo'); console.warn('[exposure] fill in window.CREDIT.artist'); }
  const who = artist ? (C.url ? `<a href="${C.url}" target="_blank" rel="noopener">${artist}</a>` : artist) : '<span style="color:#ff6a4a">[artist name]</span>';
  $('introCredit').innerHTML = `The cover of <b>OUT OF MY MIND</b> is a long-exposure photograph of a ${C.work ? 'light work' : 'light installation'} by ${who}.<br>All credit for the original goes to them. This is a fan tribute, not affiliated with Ye or the artist.`;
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
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false; controls.minDistance = 1.2; controls.maxDistance = 12;
controls.rotateSpeed = 0.6;

// the angle the cover was shot from: axis horizontal, mouth swung toward the lens
const COVER = { yaw: 0.62, pitch: 0.04, target: new THREE.Vector3(0.02, 0, 0) };
function fitDist(){
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(1.12 / Math.tan(vf), 1.3 / Math.tan(hf));
}
const coverPos = () => {
  const d = fitDist();
  return new THREE.Vector3(Math.sin(COVER.yaw) * Math.cos(COVER.pitch) * d, Math.sin(COVER.pitch) * d, Math.cos(COVER.yaw) * Math.cos(COVER.pitch) * d).add(COVER.target);
};
let fly = null; // animated snap back to the cover angle
function coverView(instant){
  const to = coverPos();
  if (instant){ camera.position.copy(to); controls.target.copy(COVER.target); controls.update(); return; }
  fly = { from: camera.position.clone(), to, t: 0 };
}
coverView(true);
$('coverview').onclick = () => coverView();

// ---------- audio levels -> texture ----------
const N = mobile ? 48 : 64;
const sv = new Float32Array(N);
const bandData = new Uint8Array(N);
const bandTex = new THREE.DataTexture(bandData, N, 1, THREE.RedFormat, THREE.UnsignedByteType);
bandTex.minFilter = bandTex.magFilter = THREE.LinearFilter; bandTex.needsUpdate = true;

const PULSES = 6;
const pulseU = Array.from({ length: PULSES }, () => new THREE.Vector2(-1, 0));
const shared = {
  uTime: { value: 0 }, uBands: { value: bandTex }, uIdle: { value: 1 },
  uEnergy: { value: 0 }, uGain: { value: 1 }, uPulses: { value: pulseU },
};

// ---------- the rings ----------
// every loop is one pass of the light. bell-shaped density: packed in the orange, looser in the blue
const glslCommon = /* glsl */`
  uniform float uTime, uIdle, uEnergy, uGain;
  uniform sampler2D uBands;
  uniform vec2 uPulses[${PULSES}];
  vec3 ramp(float t){
    vec3 c = vec3(1.0, 0.015, 0.008);
    c = mix(c, vec3(1.0, 0.06, 0.012), smoothstep(0.02, 0.12, t));
    c = mix(c, vec3(1.0, 0.30, 0.02),  smoothstep(0.13, 0.22, t));
    c = mix(c, vec3(1.0, 0.58, 0.05),  smoothstep(0.22, 0.33, t));
    c = mix(c, vec3(0.95, 0.82, 0.10), smoothstep(0.33, 0.42, t));
    c = mix(c, vec3(0.20, 0.90, 0.18), smoothstep(0.42, 0.50, t));
    c = mix(c, vec3(0.06, 0.62, 0.90), smoothstep(0.50, 0.60, t));
    c = mix(c, vec3(0.08, 0.36, 1.00), smoothstep(0.60, 0.74, t));
    c = mix(c, vec3(0.10, 0.22, 1.00), smoothstep(0.80, 1.00, t));
    return c;
  }
  float band(float t){ return texture2D(uBands, vec2(clamp(t, 0.0, 1.0), 0.5)).r; }
  float pulseAt(float t){
    float s = 0.0;
    for (int i = 0; i < ${PULSES}; i++){ float d = t - uPulses[i].x; s += uPulses[i].y * exp(-d * d * 600.0); }
    return s;
  }
  mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
  mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
  mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
`;

const ringVert = /* glsl */`
  ${glslCommon}
  attribute float aT, aTh, aKind;
  attribute vec4 aSeed;
  varying vec3 vCol;
  float R(float t){ return 0.95 * pow(t, 0.56) + 0.18 * smoothstep(0.55, 1.0, t); }
  void main(){
    float t = aT, th = aTh;
    float breathe = 0.5 + 0.5 * sin(uTime * 0.55 + t * 5.0 + aSeed.y * 2.0);
    float act = mix(band(t), 0.22 + 0.12 * breathe, uIdle);
    vec3 p, col; float I;

    if (aKind < 0.5){
      // main cone
      float r = R(t) * (0.9 + 0.16 * aSeed.x) * (1.0 + act * 0.2 + pulseAt(t) * 0.08);
      float wob = 0.018 + act * 0.05;
      float spin = uTime * (0.15 + aSeed.z * 0.25);
      r *= 1.0 + wob * sin(2.0 * th + aSeed.y * 6.283 + spin) + wob * 0.6 * sin(5.0 * th - uTime * 0.6 + aSeed.w * 6.283);
      vec3 q = vec3(0.0, cos(th) * r, sin(th) * r);
      // loops lean more the further out they get, like the blue ones on the cover
      float lean = (aSeed.z - 0.5) * 0.22 + smoothstep(0.5, 1.0, t) * (aSeed.w - 0.35) * 0.75;
      q = rotY(lean) * rotZ((aSeed.x - 0.5) * 0.25 * t) * q;
      float x = -0.92 + 1.82 * t + smoothstep(0.55, 1.0, t) * (aSeed.y - 0.5) * 0.25;
      p = vec3(x, (aSeed.w - 0.5) * 0.05 * t, (aSeed.x - 0.5) * 0.06 * t) + q;
      col = ramp(t + (aSeed.w - 0.5) * 0.035);
      // a few pale rings in the yellow/green, the whitish band on the cover
      if (aSeed.z < 0.09 && t > 0.38 && t < 0.56) col = mix(col, vec3(0.85, 0.85, 1.0), 0.75);
      I = 0.55 + 0.35 * exp(-pow((t - 0.08) / 0.08, 2.0)) + 0.55 * exp(-pow((t - 0.3) / 0.12, 2.0));
      I *= 1.0 - 0.35 * smoothstep(0.6, 1.0, t);
      // brightness runs unevenly round each pass, like a hand-swung light
      I *= 0.45 + 0.75 * pow(0.5 + 0.5 * sin(th + aSeed.y * 6.283 + uTime * 0.2), 1.5);
      I *= 0.4 + 0.9 * aSeed.z;
    } else {
      // the curl near the mouth: loops folding back over the beam
      float k = t;
      float r = (0.16 + 0.2 * k) * (0.92 + 0.16 * aSeed.x) * (1.0 + act * 0.25);
      vec3 q = vec3(cos(th) * r * 0.55, sin(th) * r, 0.0);
      q = rotY(1.0 + (aSeed.y - 0.5) * 0.5) * rotX(k * 2.4 + uTime * 0.05 + aSeed.w * 0.3) * q;
      p = vec3(0.6 + 0.12 * k, -0.07 - 0.04 * k, 0.05) + q + vec3(r * 0.2, 0.0, 0.0);
      col = mix(vec3(0.15, 0.55, 1.0), vec3(0.12, 0.3, 1.0), k);
      I = (0.5 + 0.6 * pow(0.5 + 0.5 * sin(th * 1.0 + aSeed.z * 6.283), 2.0)) * (0.5 + 0.6 * aSeed.z);
      act = mix(band(0.92), act, 0.3);
    }

    I *= (0.6 + act * 2.2) + pulseAt(t) * 1.6;
    vCol = col * I * 0.07 * uGain;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const ringFrag = /* glsl */`
  varying vec3 vCol;
  void main(){ gl_FragColor = vec4(vCol, 1.0); }
`;

function buildRings(){
  const LOOPS = mobile ? 1100 : 2400, SEG = mobile ? 100 : 150, SWIRL = Math.round(LOOPS * 0.05);
  const n = LOOPS * SEG;
  const aT = new Float32Array(n), aTh = new Float32Array(n), aKind = new Float32Array(n), aSeed = new Float32Array(n * 4);
  const idx = new Uint32Array(n * 2);
  const density = t => (0.5 + 0.9 * Math.exp(-(((t - 0.3) / 0.13) ** 2)) + 0.45 * Math.exp(-(((t - 0.09) / 0.06) ** 2)) + 0.35 * Math.exp(-(((t - 0.8) / 0.17) ** 2))) / 1.6;
  let v = 0, ii = 0;
  for (let l = 0; l < LOOPS; l++){
    const swirl = l < SWIRL;
    let t;
    if (swirl) t = Math.random();
    else do { t = 0.03 + Math.random() * 0.97; } while (Math.random() > density(t));
    const s0 = Math.random(), s1 = Math.random(), s2 = Math.random(), s3 = Math.random();
    const base = v;
    for (let k = 0; k < SEG; k++){
      aT[v] = t; aTh[v] = k / SEG * Math.PI * 2; aKind[v] = swirl ? 1 : 0;
      aSeed[v * 4] = s0; aSeed[v * 4 + 1] = s1; aSeed[v * 4 + 2] = s2; aSeed[v * 4 + 3] = s3;
      idx[ii++] = base + k; idx[ii++] = base + (k + 1) % SEG; v++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // unused, shader builds it
  g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  g.setAttribute('aTh', new THREE.BufferAttribute(aTh, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({
    uniforms: shared, vertexShader: ringVert, fragmentShader: ringFrag,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
  });
  return new THREE.LineSegments(g, m);
}
scene.add(buildRings());

// ---------- the beam ----------
// camera-facing ribbon down the axis: red thread at the tip, white-hot core, blue end
const beamVert = /* glsl */`
  ${glslCommon}
  attribute vec2 aUV;
  varying vec2 vUV;
  void main(){
    float u = aUV.x;
    vec3 a = vec3(mix(-1.06, 0.78, u), 0.0, 0.0);
    vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), cameraPosition - a));
    float w = mix(0.006, 0.05, smoothstep(0.06, 0.3, u)) * (1.0 - 0.6 * smoothstep(0.75, 1.0, u)) * (1.0 + uEnergy * 1.2);
    vUV = aUV;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(a + side * aUV.y * w, 1.0);
  }
`;
const beamFrag = /* glsl */`
  ${glslCommon}
  varying vec2 vUV;
  void main(){
    float u = vUV.x, v = vUV.y;
    float core = exp(-v * v * 26.0), glow = exp(-v * v * 3.5) * 0.25;
    vec3 c = mix(vec3(1.0, 0.1, 0.03), vec3(1.0, 0.55, 0.2), smoothstep(0.05, 0.16, u));
    c = mix(c, vec3(1.0, 0.95, 0.85), smoothstep(0.16, 0.32, u));
    c = mix(c, vec3(0.75, 0.85, 1.0), smoothstep(0.6, 0.8, u));
    c = mix(c, vec3(0.3, 0.55, 1.0), smoothstep(0.8, 1.0, u));
    float prof = mix(0.35, 1.0, smoothstep(0.05, 0.18, u)) * (1.0 + 0.6 * exp(-pow((u - 0.42) / 0.16, 2.0)));
    float fade = smoothstep(0.0, 0.01, u) * (1.0 - smoothstep(0.8, 1.0, u));
    float flick = 0.92 + 0.08 * sin(uTime * 23.0 + u * 40.0);
    float I = (core * 5.0 + glow) * prof * fade * flick * (0.8 + uEnergy * 2.5 + pulseAt(u * 0.9) * 1.5);
    gl_FragColor = vec4(c * I * uGain, 1.0);
  }
`;
function buildBeam(){
  const SU = 160, uv = [], idx = [];
  for (let i = 0; i <= SU; i++) for (const s of [-1, 1]) uv.push(i / SU, s);
  for (let i = 0; i < SU; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const m = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: beamVert, fragmentShader: beamFrag, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
  return new THREE.Mesh(g, m);
}
scene.add(buildBeam());

// the red spark off the tip
{
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1.08, 0, 0]), 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, uSize: { value: 30 * DPR } },
    vertexShader: `uniform float uSize; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * 3.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uEnergy, uGain; void main(){ float d = length(gl_PointCoord - 0.5); float I = exp(-d * d * 60.0) * 4.0 + exp(-d * d * 12.0) * 0.4; gl_FragColor = vec4(vec3(1.0, 0.12, 0.05) * I * (0.8 + uEnergy) * uGain, 1.0); }`,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
  });
  scene.add(new THREE.Points(g, m));
}

// ---------- post: trails, bloom, tone map, film ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
composer.addPass(new RenderPass(scene, camera));
const after = new AfterimagePass(0.6);
composer.addPass(after);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.12);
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
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ---------- audio ----------
// put your files in /audio. switching tracks keeps the timestamp, so you can A/B the mixes
const TRACKS = [
  { name: 'original', src: 'audio/original.mp3' },
  { name: 'mike dean mix', src: 'audio/mike-dean.mp3' },
  { name: 'demo synth', demo: true },
  { name: 'mic', mic: true },
];
const DEMO = 2;
let ac, an, out, freq, audioEl, cur = -1, demo = null, mic = null, pendingPos = 0, edges = [];

function initAudio(){
  ac = new (window.AudioContext || window.webkitAudioContext)();
  an = ac.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0.72;
  out = ac.createGain(); an.connect(out); out.connect(ac.destination);
  freq = new Uint8Array(an.frequencyBinCount);
  audioEl = new Audio(); audioEl.crossOrigin = 'anonymous'; audioEl.preload = 'auto';
  audioEl.addEventListener('ended', () => playTrack(cur));
  audioEl.addEventListener('loadedmetadata', () => { if (pendingPos){ audioEl.currentTime = Math.min(pendingPos, audioEl.duration - 0.5); pendingPos = 0; } });
  audioEl.addEventListener('error', () => { const t = TRACKS[cur]; if (!t || t.demo || t.mic) return; toast(`no ${t.src} yet, playing the demo (or drop a file)`); playTrack(DEMO); });
  ac.createMediaElementSource(audioEl).connect(an);
  const hz = ac.sampleRate / an.fftSize, lo = 28, hi = 15000;
  for (let i = 0; i <= N; i++) edges.push(Math.max(1, Math.round(lo * Math.pow(hi / lo, i / N) / hz)));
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
  // detuned saw pad + kick + hats so the page works before the real files are in
  const o = ac.createGain(); o.gain.value = 0.9; o.connect(an);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; lp.Q.value = 8;
  const pad = ac.createGain(); pad.gain.value = 0.05; lp.connect(pad); pad.connect(o);
  const nodes = [];
  [55, 82.41, 110, 130.81, 164.81, 246.94, 329.63].forEach((f, k) => [-7, 7].forEach(d => {
    const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = d + k * 2; s.connect(lp); s.start(); nodes.push(s);
  }));
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.06; lg.gain.value = 1400;
  lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo);
  const noise = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  let next = ac.currentTime + 0.05, beat = 0;
  const kick = t => { const s = ac.createOscillator(), g = ac.createGain(); s.frequency.setValueAtTime(130, t); s.frequency.exponentialRampToValueAtTime(38, t + 0.35); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); s.connect(g); g.connect(o); s.start(t); s.stop(t + 0.5); };
  const hat = t => { const b = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); b.buffer = noise; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08); b.connect(f); f.connect(g); g.connect(o); b.start(t); b.stop(t + 0.1); };
  const timer = setInterval(() => { while (next < ac.currentTime + 0.25){ if (beat % 4 !== 3) kick(next); hat(next + 0.3); next += 0.6; beat++; } }, 60);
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

// ---------- analysis ----------
let avgBass = 0, lastBeat = 0, energy = 0;
const pulses = [];
function readAudio(dt){
  let playing = false;
  if (an && ac.state === 'running'){
    an.getByteFrequencyData(freq);
    for (let i = 0; i < N; i++){
      const a = edges[i], b = Math.max(edges[i + 1], a + 1); let s = 0;
      for (let k = a; k < b; k++) s += freq[k];
      let v = s / (b - a) / 255;
      v = Math.pow(v, 1.7) * (1 + i / N * 1.1); // highs are quieter, lift them
      sv[i] += (v - sv[i]) * (v > sv[i] ? 0.5 : 0.12);
    }
  } else for (let i = 0; i < N; i++) sv[i] *= 0.95;
  let e = 0; for (let i = 0; i < N; i++){ e += sv[i]; bandData[i] = Math.min(255, sv[i] * 255); }
  bandTex.needsUpdate = true;
  energy += (e / N - energy) * 0.2;
  playing = energy > 0.015;
  shared.uIdle.value += ((playing ? 0 : 1) - shared.uIdle.value) * 0.04;
  shared.uEnergy.value = energy;

  let bass = 0; for (let i = 0; i < 6; i++) bass += sv[i]; bass /= 6;
  const now = performance.now();
  if (bass > avgBass * 1.25 && bass > 0.16 && now - lastBeat > 230){ pulses.push({ t: 0, a: Math.min(1, bass * 1.5) }); lastBeat = now; }
  avgBass = avgBass * 0.96 + bass * 0.04;
  for (let j = pulses.length - 1; j >= 0; j--){ pulses[j].t += dt * 1.1; if (pulses[j].t > 1.1) pulses.splice(j, 1); }
  for (let j = 0; j < PULSES; j++){ const p = pulses[pulses.length - 1 - j]; pulseU[j].set(p ? p.t : -1, p ? p.a * (1 - p.t * 0.6) : 0); }
}

// ---------- modes ----------
let mode = 'live', expStart = performance.now();
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function setMode(m){
  mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  after.uniforms.damp.value = m === 'exposure' ? 0.997 : 0.6;
  shared.uGain.value = m === 'exposure' ? 0.55 : 1;
  if (m === 'exposure'){ expStart = performance.now(); toast('shutter open. let the song play, then develop'); }
}
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === ' '){ e.preventDefault(); togglePlay(); }
  else if (e.key === 'e') setMode(mode === 'live' ? 'exposure' : 'live');
  else if (e.key === 'd') develop();
  else if (e.key === 'h') document.body.classList.toggle('clean');
  else if (e.key === 'c') coverView();
  else if (/^[1-9]$/.test(e.key) && TRACKS[+e.key - 1]){ if (!ac) start(+e.key - 1); else playTrack(+e.key - 1); }
});

// ---------- develop: grab the next frame and print it with the credit ----------
let wantShot = false;
$('develop').onclick = develop;
function develop(){ wantShot = true; }
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function printShot(){
  const src = renderer.domElement, ex = document.createElement('canvas');
  ex.width = src.width; ex.height = src.height;
  const g = ex.getContext('2d'); g.drawImage(src, 0, 0);
  const s = DPR, pad = 26 * s;
  g.font = `${11 * s}px ui-monospace, Menlo, monospace`; g.fillStyle = 'rgba(244,241,234,.8)'; g.textBaseline = 'bottom';
  const secs = Math.round((performance.now() - expStart) / 1000);
  const tr = TRACKS[cur] ? TRACKS[cur].name : '';
  g.fillText(`OUT OF MY MIND${tr ? '  ·  ' + tr.toUpperCase() : ''}`, pad, ex.height - pad - 16 * s);
  g.fillText(artist ? `after the light work by ${artist}` : 'after the cover light work', pad, ex.height - pad);
  g.textAlign = 'right';
  g.fillText(`${mode === 'exposure' ? 'EXPOSURE ' + fmt(secs) : 'LIVE FRAME'}  ·  ${new Date().toLocaleDateString()}`, ex.width - pad, ex.height - pad);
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
  shared.uTime.value += dt; film.uniforms.uTime.value = shared.uTime.value;
  readAudio(dt);

  if (fly){
    fly.t = Math.min(1, fly.t + dt * 1.2);
    const k = fly.t * fly.t * (3 - 2 * fly.t);
    camera.position.lerpVectors(fly.from, fly.to, k);
    controls.target.lerp(COVER.target, k);
    if (fly.t >= 1) fly = null;
  } else if (now - lastTouch > 6000 && mode === 'live'){
    // barely-there sway when idle so it feels alive but keeps the cover framing
    const T = shared.uTime.value, base = coverPos();
    const want = base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(T * 0.15) * 0.06);
    if (now - lastTouch < 9000) camera.position.lerp(want, 0.01); else camera.position.lerp(want, 0.04);
  }
  controls.update();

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
window.__exposure = { camera, controls, coverView, shared, setMode, bloom, after }; // for poking in devtools
