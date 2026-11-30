// tunnel: you're inside the cone, flying down it. rings shaped by the live spectrum rush past,
// kicks surge you forward, the snare rolls the view.
import { ringStrip, CONE_GLSL, STRIP_FRAG, material, bands } from './util.js';
export function create(ctx){
  const { THREE, U, glslCommon } = ctx;
  const NR = 90, NP = 192, NB = 96, DZ = 0.32;
  const bdata = new Float32Array(NB);
  const btex = new THREE.DataTexture(bdata, NB, 1, THREE.RedFormat, THREE.FloatType);
  btex.minFilter = btex.magFilter = THREE.LinearFilter; btex.needsUpdate = true;
  const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.01, 100);
  const vert = /* glsl */`
    ${glslCommon}
    ${CONE_GLSL}
    uniform sampler2D uBand; uniform float uTravel;
    attribute float aR, aI, aSide;
    varying vec3 vCol; varying float vSide;
    vec3 P(float i, out float depth, out float m){
      float z = -mod(aR * ${DZ} - uTravel, ${(NR * DZ).toFixed(2)});
      depth = -z / ${(NR * DZ).toFixed(2)};
      float th = i * 6.2832 + aR * 0.21;
      m = texture2D(uBand, vec2(0.5 - 0.5 * cos(i * 6.2832), 0.5)).r;
      float R = 1.1 * (1.0 + 0.35 * m + 0.3 * uBounce * (0.5 + 0.5 * cos(th - uBdir)) + 0.1 * uBreath);
      vec2 wob = (vec2(vn(vec3(aR * 0.3, uTime * 0.3, 1.0)), vn(vec3(aR * 0.3, uTime * 0.3, 5.0))) - 0.5) * 0.5 * uSmoke;
      return vec3(cos(th) * R + wob.x, sin(th) * R + wob.y, z);
    }
    void main(){
      float d, m, d2, m2;
      vec3 p = P(aI, d, m), p1 = P(aI + 1.0 / ${NP}.0, d2, m2);
      vec3 t = normalize(p1 - p + vec3(1e-6));
      vec3 side = normalize(cross(t, cameraPosition - p));
      vSide = aSide;
      float fog = (1.0 - d) * (1.0 - d) * smoothstep(0.0, 0.04, d);
      vCol = ramp(1.0 - d) * (0.2 + 1.6 * m) * fog * uGain * uPower * uVG * 1.6;
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * aSide * (0.008 + 0.01 * m), 1.0);
    }
  `;
  const m = material(THREE, ctx, vert, STRIP_FRAG, { uBand: { value: btex }, uTravel: { value: 0 } });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(ringStrip(THREE, NR, NP), m));
  let travel = 0; const peak = new Float32Array(NB).fill(0.3);
  return {
    scene, camera, trail: 0.12, base: false, ownCamera: true,
    update(dt){
      const { freq, sampleRate, fftSize } = ctx.audio();
      const b = bands(freq, sampleRate, fftSize, NB);
      for (let i = 0; i < NB; i++){ peak[i] = Math.max(b[i], peak[i] * 0.997, 0.08); bdata[i] += (b[i] / peak[i] - bdata[i]) * 0.6; }
      btex.needsUpdate = true;
      travel += dt * (0.9 + 2.5 * U.uNow.value + 9 * U.uKick.value);
      m.uniforms.uTravel.value = travel;
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      const hx = ctx.pointer.x * 0.25, hy = ctx.pointer.y * 0.18;
      camera.position.set(hx, hy, 0.4);
      camera.lookAt(hx * 0.3, hy * 0.3, -5);
      camera.rotateZ(U.uTwist.value * 0.6);
    },
  };
}
