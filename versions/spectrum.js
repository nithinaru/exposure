// spectrum: a 3d waterfall. every ring is a live frequency plot (bass on top, highs underneath),
// and the song's history flows from the apex to the mouth, so drums, 808s and synths are separate shapes.
import { ringStrip, CONE_GLSL, STRIP_FRAG, material, bands } from './util.js';
export function create(ctx){
  const { THREE, U, glslCommon } = ctx;
  const NB = 128, NT = 160, NR = 110, NP = 256;
  const hdata = new Uint8Array(NB * NT);
  const htex = new THREE.DataTexture(hdata, NB, NT, THREE.RedFormat, THREE.UnsignedByteType);
  htex.minFilter = htex.magFilter = THREE.LinearFilter; htex.needsUpdate = true;
  const vert = /* glsl */`
    ${glslCommon}
    ${CONE_GLSL}
    uniform sampler2D uSpec;
    attribute float aR, aI, aSide;
    varying vec3 vCol; varying float vSide;
    float mag(float i, float s){ return texture2D(uSpec, vec2(0.5 - 0.5 * cos(i * 6.2832), s)).r; }
    vec3 P(float i, float s, out float m){
      float th = i * 6.2832;
      m = mag(i, s * 0.98 + 0.01);
      float R = coneR(s) * (1.0 + 0.5 * m + 0.25 * uBounce * (0.5 + 0.5 * cos(th - uBdir)));
      float blue = smoothstep(0.55, 1.0, s);
      vec3 q = vec3(0.0, cos(th) * R, sin(th) * R);
      return vec3(coneX(s), 0.0, 0.0) + rotZ(blue * 0.15 + uTwist * 0.4 * s) * q;
    }
    void main(){
      float s = aR / ${NR}.0, m, m2;
      vec3 p = P(aI, s, m), p1 = P(aI + 1.0 / ${NP}.0, s, m2);
      vec3 t = normalize(p1 - p + vec3(1e-6));
      vec3 side = normalize(cross(t, cameraPosition - p));
      vSide = aSide;
      vec3 c = mix(ramp(s), vec3(1.0, 0.96, 0.9), 0.35 * m * m);
      vCol = c * (0.06 + 1.6 * m * m) * (1.0 - smoothstep(0.85, 1.0, s)) * uGain * uPower * uVG * 0.55;
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * aSide * (0.003 + 0.004 * m), 1.0);
    }
  `;
  const m = material(THREE, ctx, vert, STRIP_FRAG, { uSpec: { value: htex } });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(ringStrip(THREE, NR, NP), m));
  const peak = new Float32Array(NB).fill(0.3);
  return {
    scene, trail: 0.05, base: true,
    update(){
      const { freq, sampleRate, fftSize } = ctx.audio();
      const b = bands(freq, sampleRate, fftSize, NB);
      hdata.copyWithin(NB, 0, NB * (NT - 1));
      for (let i = 0; i < NB; i++){ peak[i] = Math.max(b[i], peak[i] * 0.997, 0.08); hdata[i] = Math.min(255, b[i] / peak[i] * 255); }
      htex.needsUpdate = true;
    },
  };
}
