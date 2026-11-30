// shared bits for the light versions

// closed ring strips: NR rings x NP points, two verts per point (side -1 / 1) so the shader can give them width
export function ringStrip(THREE, NR, NP){
  const n = NR * NP * 2;
  const aR = new Float32Array(n), aI = new Float32Array(n), aSide = new Float32Array(n);
  const idx = new Uint32Array(NR * NP * 6);
  let v = 0, ii = 0;
  for (let r = 0; r < NR; r++){
    const base = v;
    for (let i = 0; i < NP; i++) for (const sd of [-1, 1]){ aR[v] = r; aI[v] = i / NP; aSide[v] = sd; v++; }
    for (let i = 0; i < NP; i++){
      const a = base + i * 2, b = base + ((i + 1) % NP) * 2;
      idx.set([a, a + 1, b, a + 1, b + 1, b], ii); ii += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
  g.setAttribute('aI', new THREE.BufferAttribute(aI, 1));
  g.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  return g;
}

// the cover's cone profile, shared so every version keeps the same silhouette
export const CONE_GLSL = /* glsl */`
  float coneR(float s){ return 0.035 + 0.3 * pow(min(s / 0.2, 1.0), 1.4) + 0.16 * smoothstep(0.18, 0.45, s) + 0.12 * smoothstep(0.45, 0.65, s) + 0.17 * smoothstep(0.62, 1.0, s); }
  float coneX(float s){ return -0.86 + 1.7 * s; }
  float vn(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y),
               mix(mix(hash(n + 113.0), hash(n + 114.0), f.x), mix(hash(n + 170.0), hash(n + 171.0), f.x), f.y), f.z);
  }
  uniform float uBounce, uBdir, uTwist, uBreath, uShimmer, uNow, uSmoke, uVG;
`;

export const STRIP_FRAG = /* glsl */`
  varying vec3 vCol; varying float vSide;
  void main(){ gl_FragColor = vec4(vCol * exp(-vSide * vSide * 3.0), 1.0); }
`;

export function material(THREE, ctx, vert, frag, extra = {}){
  return new THREE.ShaderMaterial({
    uniforms: { ...ctx.U, uVG: { value: 1 }, ...extra }, vertexShader: vert, fragmentShader: frag,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
  });
}

// log-spaced band levels out of the analyser bins (0..1)
export function bands(freq, sampleRate, fftSize, n, lo = 30, hi = 14000){
  const out = new Float32Array(n), hz = sampleRate / fftSize;
  for (let b = 0; b < n; b++){
    const f0 = lo * Math.pow(hi / lo, b / n), f1 = lo * Math.pow(hi / lo, (b + 1) / n);
    const a = Math.max(1, Math.floor(f0 / hz)), c = Math.max(a + 1, Math.ceil(f1 / hz));
    let s = 0; for (let k = a; k < c && k < freq.length; k++) s += freq[k];
    out[b] = Math.pow(s / (c - a) / 255, 1.6) * (1 + b / n * 0.8);
  }
  return out;
}
