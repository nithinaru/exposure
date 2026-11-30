// photons: light as particles. a stream pours out of the red spark and travels along the cone,
// tossed by the smoke. how bright each photon is depends on the music at the moment it was born,
// so a kick sends a visible shell of light expanding out to the mouth.
import { CONE_GLSL, material } from './util.js';
export function create(ctx){
  const { THREE, U, glslCommon, mobile, hist } = ctx;
  const N = mobile ? 24000 : 70000, LIFE = 2.4;
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  const vert = /* glsl */`
    ${glslCommon}
    ${CONE_GLSL}
    uniform sampler2D uHF; uniform float uHead, uFps, uPx;
    attribute vec4 aSeed;
    varying vec3 vCol;
    void main(){
      float age = mod(uTime + aSeed.x * ${LIFE.toFixed(1)}, ${LIFE.toFixed(1)});
      float s = age / ${LIFE.toFixed(1)};
      // the music when this photon left the spark
      float row = mod(uHead - floor(age * uFps) + ${hist.HN}.0, ${hist.HN}.0);
      vec4 g0 = texture2D(uHF, vec2(0.5 / ${hist.HW}.0, (row + 0.5) / ${hist.HN}.0));
      float loud = g0.y, kick = g0.z;
      float th = aSeed.y * 6.2832 + age * (0.6 + aSeed.z * 1.4);
      float R = coneR(s) * (0.8 + 0.35 * aSeed.w) * (1.0 + uBounce * (0.5 + 0.5 * cos(th - uBdir)) * s + 0.06 * uBreath * (1.0 - s));
      vec3 q = vec3(0.0, cos(th) * R, sin(th) * R);
      float blue = smoothstep(0.55, 1.0, s);
      vec3 p = vec3(coneX(s), 0.0, 0.0) + rotZ(blue * 0.2 + uTwist * 0.4 * s) * q;
      vec3 np = p * 2.2 + vec3(uTime * 0.2, -uTime * 0.15, uTime * 0.1);
      p += (vec3(vn(np), vn(np + 5.3), vn(np + 9.1)) - 0.5) * 0.18 * s * uSmoke;
      float I = (0.25 + 1.4 * loud) * (1.0 + 5.0 * kick) * smoothstep(0.0, 0.04, s) * (1.0 - smoothstep(0.8, 1.0, s));
      vCol = ramp(s) * I * uGain * uPower * uVG * 0.5;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_PointSize = uPx * (3.0 + 3.0 * kick) * 3.0 / -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const frag = /* glsl */`
    varying vec3 vCol;
    void main(){ vec2 c = gl_PointCoord - 0.5; gl_FragColor = vec4(vCol * exp(-dot(c, c) * 14.0), 1.0); }
  `;
  const m = material(THREE, ctx, vert, frag);
  const scene = new THREE.Scene(); scene.add(new THREE.Points(g, m));
  return { scene, trail: 0.3, base: true };
}
