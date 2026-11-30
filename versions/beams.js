// beams: the classic laser fan through fog. rays from the spark to the rim make the cone,
// each ray carries one frequency band and flares with it. kicks open the fan, snares swing it.
import { CONE_GLSL, material, bands } from './util.js';
export function create(ctx){
  const { THREE, U, glslCommon } = ctx;
  const NBM = 72, SEG = 28;
  const bdata = new Float32Array(NBM);
  const btex = new THREE.DataTexture(bdata, NBM, 1, THREE.RedFormat, THREE.FloatType);
  btex.minFilter = btex.magFilter = THREE.LinearFilter; btex.needsUpdate = true;
  const n = NBM * (SEG + 1) * 2, aB = new Float32Array(n), aT = new Float32Array(n), aSide = new Float32Array(n);
  const idx = []; let v = 0;
  for (let b = 0; b < NBM; b++){
    const base = v;
    for (let k = 0; k <= SEG; k++) for (const sd of [-1, 1]){ aB[v] = b; aT[v] = k / SEG; aSide[v] = sd; v++; }
    for (let k = 0; k < SEG; k++){ const a = base + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aB', new THREE.BufferAttribute(aB, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  g.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  const vert = /* glsl */`
    ${glslCommon}
    ${CONE_GLSL}
    uniform sampler2D uBand; uniform float uSpin;
    attribute float aB, aT, aSide;
    varying vec3 vCol; varying float vSide;
    void main(){
      float b = aB / ${NBM}.0;
      float m = texture2D(uBand, vec2(abs(fract(b + 0.25) * 2.0 - 1.0), 0.5)).r; // mirrored so the fan is symmetric
      float phi = b * 6.2832 + uSpin;
      float rimR = 0.95 * (1.0 + 0.35 * uBounce * (0.5 + 0.5 * cos(phi - uBdir)) + 0.08 * uBreath) * (0.85 + 0.3 * m);
      vec3 apex = vec3(-1.02, 0.0, 0.0);
      vec3 rim = vec3(0.82, cos(phi) * rimR, sin(phi) * rimR);
      rim = rotZ(uTwist * 0.35) * rim;
      // the ray bows slightly with the smoke
      float t = aT;
      vec3 p = mix(apex, rim, t);
      vec3 np = p * 1.8 + vec3(uTime * 0.15, 0.0, uTime * 0.1);
      p += (vec3(vn(np), vn(np + 4.0), vn(np + 8.0)) - 0.5) * 0.08 * t * uSmoke;
      vec3 dir = normalize(rim - apex);
      vec3 side = normalize(cross(dir, cameraPosition - p));
      float w = 0.003 + 0.014 * t * (0.6 + m);
      vSide = aSide;
      // fog scatters less light the farther the beam has travelled
      float I = (0.06 + 1.8 * m * m) * (0.35 + 0.65 * exp(-1.4 * t)) * smoothstep(0.0, 0.05, t);
      vCol = ramp(t * 0.98) * I * uGain * uPower * uVG * 0.9;
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * aSide * w, 1.0);
    }
  `;
  const frag = /* glsl */`
    varying vec3 vCol; varying float vSide;
    void main(){ gl_FragColor = vec4(vCol * exp(-vSide * vSide * 2.5), 1.0); }
  `;
  const m = material(THREE, ctx, vert, frag, { uBand: { value: btex }, uSpin: { value: 0 } });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(g, m));
  let spin = 0, spinV = 0; const peak = new Float32Array(NBM / 2).fill(0.3);
  return {
    scene, trail: 0.12, base: true,
    update(dt){
      const { freq, sampleRate, fftSize } = ctx.audio();
      const b = bands(freq, sampleRate, fftSize, NBM / 2, 40, 12000);
      for (let i = 0; i < NBM / 2; i++){ peak[i] = Math.max(b[i], peak[i] * 0.997, 0.08); const v2 = b[i] / peak[i]; bdata[i] = v2; bdata[NBM - 1 - i] = v2; }
      btex.needsUpdate = true;
      spinV += (0.15 + 0.6 * U.uNow.value - spinV) * dt * 2 + U.uTwist.value * dt * 3;
      spin += spinV * dt; m.uniforms.uSpin.value = spin;
    },
  };
}
