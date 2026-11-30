// liquid: a 1960s liquid-light-show feedback loop. the scanner's light is poured into a feedback buffer
// that keeps warping the last frame through the smoke flow, kicks push it outward, so it melts into
// living, painterly colour while the fresh light stays sharp on top.
export function create(ctx, opts = {}){
  // og: mostly the crisp scanner, with a short smoky memory flowing off it
  const og = !!opts.og;
  const f = v => v.toFixed(3); // glsl needs real floats, '1' would be an int
  const DECAY = f(og ? 0.93 : 0.955), FEEDIN = f(og ? 0.06 : 0.1), FEEDOUT = f(og ? 0.34 : 0.5), SHARP = f(og ? 1.0 : 0.75);
  const { THREE, U, renderer, lightScene } = ctx;
  const rtOpt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const size = () => [Math.max(1, Math.round(innerWidth * ctx.DPR * 0.6)), Math.max(1, Math.round(innerHeight * ctx.DPR * 0.6))];
  let [w, h] = size();
  let A = new THREE.WebGLRenderTarget(w, h, rtOpt), B = new THREE.WebGLRenderTarget(w, h, rtOpt);
  const inj = new THREE.WebGLRenderTarget(w, h, rtOpt);
  const quad = (frag, uni) => {
    const mt = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag, depthTest: false, depthWrite: false });
    const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mt)); return { sc, mt };
  };
  const feed = quad(/* glsl */`
    uniform sampler2D tPrev, tInj; uniform float uTime, uKick, uBass, uTwist, uSmoke, uAsp, uSynth, uSway, uOg; uniform vec2 uAx, uBx; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return 0.5 * n(p) + 0.25 * n(p * 2.1 + 3.7) + 0.125 * n(p * 4.3 + 9.1); }
    // curl of a smooth noise field: currents that swirl and never pile up, like real fluid
    vec2 curl(vec2 p){ float e = 0.02; return vec2(fbm(p + vec2(0, e)) - fbm(p - vec2(0, e)), -(fbm(p + vec2(e, 0)) - fbm(p - vec2(e, 0)))) / (2.0 * e); }
    void main(){
      vec2 c = vec2(0.42, 0.5), d = vUv - c; d.x *= uAsp;
      vec2 q = vec2(vUv.x * uAsp, vUv.y) * 2.2 + vec2(uTime * 0.03, -uTime * 0.02);
      vec2 v = curl(q) * 0.0022 * (0.5 + uSmoke) * (1.0 + 0.6 * uBass + 0.8 * uSynth + 0.4 * uSway);
      float ang = 0.006 * uTwist;
      vec2 r = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
      vec2 uv = c + vec2(r.x / uAsp, r.y) * (1.0 - 0.0025 - 0.006 * uKick) - vec2(v.x / uAsp, v.y);
      // a soft four-tap spread so colour bleeds like ink in water
      vec2 px = vec2(1.2 / 900.0 / uAsp, 1.2 / 900.0);
      vec3 prev = texture2D(tPrev, uv).rgb * 0.6 + (texture2D(tPrev, uv + vec2(px.x, 0)).rgb + texture2D(tPrev, uv - vec2(px.x, 0)).rgb + texture2D(tPrev, uv + vec2(0, px.y)).rgb + texture2D(tPrev, uv - vec2(0, px.y)).rgb) * 0.1;
      // og: smoke gathers on the inner rings around the beam and thins out toward the outer loops.
      // distance to the cone's axis on screen, with the allowed width growing as the cone opens
      vec2 P = vec2(vUv.x * uAsp, vUv.y), Aa = vec2(uAx.x * uAsp, uAx.y), Bb = vec2(uBx.x * uAsp, uBx.y);
      float tt = clamp(dot(P - Aa, Bb - Aa) / max(dot(Bb - Aa, Bb - Aa), 1e-5), 0.0, 1.0);
      float dd = length(P - Aa - tt * (Bb - Aa)), sg = mix(0.06, 0.17, tt);
      float inner = mix(1.0, exp(-dd * dd / (sg * sg)), uOg);
      float keep = min(0.985, ${DECAY} + 0.02 * uBass + 0.035 * uSynth);
      keep = mix(keep - 0.14 * uOg, min(0.985, keep + 0.02 * uOg), inner);
      gl_FragColor = vec4(prev * keep + texture2D(tInj, vUv).rgb * ${FEEDIN} * mix(0.12, 1.7, inner), 1.0);
    }`, { tPrev: { value: null }, tInj: { value: null }, uTime: U.uTime, uKick: U.uKick, uBass: U.uBass, uTwist: U.uTwist, uSmoke: U.uSmoke, uSynth: U.uSynth, uSway: U.uSway, uAsp: { value: 1 }, uOg: { value: og ? 1 : 0 }, uAx: { value: new THREE.Vector2(0.3, 0.5) }, uBx: { value: new THREE.Vector2(0.7, 0.5) } });
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  const out = quad(/* glsl */`
    uniform sampler2D tFeed, tInj; uniform float uGain; varying vec2 vUv;
    void main(){ gl_FragColor = vec4((texture2D(tFeed, vUv).rgb * ${FEEDOUT} + texture2D(tInj, vUv).rgb * ${SHARP}) * uGain, 1.0); }`,
    { tFeed: { value: null }, tInj: { value: null }, uGain: U.uGain });
  out.mt.blending = THREE.AdditiveBlending; out.mt.transparent = true;
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    scene: lightScene, trail: 0.05, base: og,
    render(r, cam){
      const [w2, h2] = size(); if (w2 !== w || h2 !== h){ w = w2; h = h2; A.setSize(w, h); B.setSize(w, h); inj.setSize(w, h); }
      // the scanner's light as a steady image (undo the screen blend's per-frame fraction)
      const k0 = U.uK.value; U.uK.value = k0 / Math.max(1e-3, U.uGain.value);
      const g0 = U.uGain.value; U.uGain.value = 1;
      r.setRenderTarget(inj); r.setClearColor(0x000000, 1); r.clear();
      const K = ctx.subpasses(); U.uSubN.value = K;
      for (let k = 0; k < K; k++){ U.uSub.value = k; r.render(lightScene, cam); }
      U.uK.value = k0; U.uGain.value = g0;
      feed.mt.uniforms.tPrev.value = A.texture; feed.mt.uniforms.tInj.value = inj.texture; feed.mt.uniforms.uAsp.value = w / h;
      // where the cone's axis sits on screen right now (apex to mouth)
      pa.set(-0.86, 0, 0).project(cam); pb.set(0.84, 0, 0).project(cam);
      feed.mt.uniforms.uAx.value.set(pa.x * 0.5 + 0.5, pa.y * 0.5 + 0.5);
      feed.mt.uniforms.uBx.value.set(pb.x * 0.5 + 0.5, pb.y * 0.5 + 0.5);
      r.setRenderTarget(B); r.render(feed.sc, ortho);
      [A, B] = [B, A];
      out.mt.uniforms.tFeed.value = A.texture; out.mt.uniforms.tInj.value = inj.texture;
      r.setRenderTarget(ctx.acc); r.render(out.sc, ortho);
    },
  };
}
