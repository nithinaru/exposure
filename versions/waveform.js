// waveform: how laser shows actually played music. the audio signal itself drives the beam,
// so each ring is the shape of the sound at that instant. rings walk from the apex to the mouth,
// and the exposure smears them into a cone whose surface texture is the song.
import { ringStrip, CONE_GLSL, STRIP_FRAG, material } from './util.js';
export function create(ctx){
  const { THREE, U, glslCommon } = ctx;
  const NR = 7, NP = 512, WN = 1024;
  const wdata = new Float32Array(WN);
  const wtex = new THREE.DataTexture(wdata, WN, 1, THREE.RedFormat, THREE.FloatType);
  wtex.minFilter = wtex.magFilter = THREE.LinearFilter; wtex.wrapS = THREE.RepeatWrapping; wtex.needsUpdate = true;
  const vert = /* glsl */`
    ${glslCommon}
    ${CONE_GLSL}
    uniform sampler2D uWave; uniform float uPhase;
    attribute float aR, aI, aSide;
    varying vec3 vCol; varying float vSide;
    vec3 P(float i, out float s){
      s = fract(uPhase + aR / ${NR}.0);
      float th = i * 6.2832;
      float w = texture2D(uWave, vec2(i + aR * 0.137, 0.5)).r;
      float R = coneR(s) * (1.0 + w * (0.08 + 0.14 * s) * (0.6 + uNow) + 0.25 * uBounce * (0.5 + 0.5 * cos(th - uBdir)));
      float blue = smoothstep(0.55, 1.0, s);
      vec3 q = vec3(0.0, cos(th) * R, sin(th) * R);
      return vec3(coneX(s), 0.0, 0.0) + rotY(blue * 0.25 * sin(aR * 2.1)) * rotZ(blue * 0.2 + uTwist * 0.4 * s) * q;
    }
    void main(){
      float s, s2;
      vec3 p = P(aI, s), p1 = P(aI + 1.0 / ${NP}.0, s2);
      vec3 t = normalize(p1 - p + vec3(1e-6));
      vec3 side = normalize(cross(t, cameraPosition - p));
      float w = 0.006;
      vSide = aSide;
      float edge = smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.9, 1.0, s));
      vCol = ramp(s) * edge * (0.35 + 1.1 * uNow) * uGain * uPower * uVG * 2.0;
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * aSide * w, 1.0);
    }
  `;
  const m = material(THREE, ctx, vert, STRIP_FRAG, { uWave: { value: wtex }, uPhase: { value: 0 } });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(ringStrip(THREE, NR, NP), m));
  let phase = 0, wpk = 0.1;
  return {
    scene, trail: 0.6, base: true,
    update(dt){
      const { wave } = ctx.audio();
      // lock to a rising zero crossing so the shape holds still instead of crawling
      let z = 0; for (let i = 1; i < wave.length - WN; i++){ if (wave[i - 1] < 0 && wave[i] >= 0){ z = i; break; } }
      // smooth it (box filter) and level it, so the ring shows the shape of the sound, not hiss
      let pk = 0.05;
      for (let i = 0; i < WN; i++){ let a = 0; for (let k = -10; k <= 10; k++) a += wave[z + i + k] || 0; wdata[i] = a / 21; pk = Math.max(pk, Math.abs(wdata[i])); }
      wpk = Math.max(pk, wpk * 0.99);
      for (let i = 0; i < WN; i++) wdata[i] /= wpk;
      wtex.needsUpdate = true;
      phase += dt * (0.07 + 0.18 * U.uNow.value);
      m.uniforms.uPhase.value = phase;
    },
  };
}
