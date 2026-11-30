// liquid: a 1960s liquid-light-show feedback loop. the scanner's light is poured into a feedback buffer
// that keeps warping the last frame through the smoke flow, kicks push it outward, so it melts into
// living, painterly colour while the fresh light stays sharp on top.
export function create(ctx){
  const { THREE, U, renderer, lightScene } = ctx;
  const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const size = () => [Math.max(1, Math.round(innerWidth * ctx.DPR * 0.6)), Math.max(1, Math.round(innerHeight * ctx.DPR * 0.6))];
  let [w, h] = size();
  let A = new THREE.WebGLRenderTarget(w, h, opts), B = new THREE.WebGLRenderTarget(w, h, opts);
  const inj = new THREE.WebGLRenderTarget(w, h, opts);
  const quad = (frag, uni) => {
    const mt = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag, depthTest: false, depthWrite: false });
    const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mt)); return { sc, mt };
  };
  const feed = quad(/* glsl */`
    uniform sampler2D tPrev, tInj; uniform float uTime, uKick, uBass, uTwist, uSmoke, uAsp; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){
      vec2 c = vec2(0.42, 0.5), d = vUv - c; d.x *= uAsp;
      // flow: slow curling smoke plus an outward push on the kick, a little swirl on the snare sway
      vec2 q = vUv * 3.0 + uTime * 0.05;
      vec2 flow = vec2(n(q) - 0.5, n(q + 7.3) - 0.5) * 0.004 * (0.6 + uSmoke);
      float ang = 0.004 * uTwist;
      vec2 r = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
      vec2 uv = c + vec2(r.x / uAsp, r.y) * (1.0 - 0.0035 - 0.02 * uKick) + flow;
      vec3 prev = texture2D(tPrev, uv).rgb;
      gl_FragColor = vec4(prev * (0.93 + 0.025 * uBass) + texture2D(tInj, vUv).rgb * 0.12, 1.0);
    }`, { tPrev: { value: null }, tInj: { value: null }, uTime: U.uTime, uKick: U.uKick, uBass: U.uBass, uTwist: U.uTwist, uSmoke: U.uSmoke, uAsp: { value: 1 } });
  const out = quad(/* glsl */`
    uniform sampler2D tFeed, tInj; uniform float uGain; varying vec2 vUv;
    void main(){ gl_FragColor = vec4((texture2D(tFeed, vUv).rgb * 0.45 + texture2D(tInj, vUv).rgb * 0.8) * uGain, 1.0); }`,
    { tFeed: { value: null }, tInj: { value: null }, uGain: U.uGain });
  out.mt.blending = THREE.AdditiveBlending; out.mt.transparent = true;
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    scene: lightScene, trail: 0.05, base: false,
    render(r, cam){
      const [w2, h2] = size(); if (w2 !== w || h2 !== h){ w = w2; h = h2; A.setSize(w, h); B.setSize(w, h); inj.setSize(w, h); }
      // the scanner's light as a steady image (undo the screen blend's per-frame fraction)
      const k0 = U.uK.value; U.uK.value = k0 / Math.max(1e-3, U.uGain.value);
      const g0 = U.uGain.value; U.uGain.value = 1;
      r.setRenderTarget(inj); r.setClearColor(0x000000, 1); r.clear(); r.render(lightScene, cam);
      U.uK.value = k0; U.uGain.value = g0;
      feed.mt.uniforms.tPrev.value = A.texture; feed.mt.uniforms.tInj.value = inj.texture; feed.mt.uniforms.uAsp.value = w / h;
      r.setRenderTarget(B); r.render(feed.sc, ortho);
      [A, B] = [B, A];
      out.mt.uniforms.tFeed.value = A.texture; out.mt.uniforms.tInj.value = inj.texture;
      r.setRenderTarget(ctx.acc); r.render(out.sc, ortho);
    },
  };
}
