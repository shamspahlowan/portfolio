// Film glow: draws the scene off screen, blurs its bright parts at two sizes, and adds them back.
// Three's own bloom pass loses the see-through background, which this page needs.
import {
  HalfFloatType, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedByteType, Vector2,
  WebGLRenderTarget, type Camera, type Texture, type WebGLRenderer,
} from 'three';

const vertexShader = 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
  new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });

export function createGlow(renderer: WebGLRenderer) {
  const wide = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const type = wide ? HalfFloatType : UnsignedByteType;
  const full = new WebGLRenderTarget(1, 1, { type, samples: 4 });
  const [nearA, nearB, farA, farB] = Array.from({ length: 4 }, () => new WebGLRenderTarget(1, 1, { type, depthBuffer: false }));

  const pick = pass(/* glsl */ `
    uniform sampler2D uFrom; uniform vec2 uStep; varying vec2 vAt;
    void main() {
      vec3 c = vec3(0.);
      for (int i = 0; i < 4; i++) c += min(texture2D(uFrom, vAt + uStep * vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.)).rgb, 2.5) * .25;
      gl_FragColor = vec4(c * smoothstep(.22, .95, max(c.r, max(c.g, c.b))), 1.);
    }`, { uFrom: { value: null }, uStep: { value: new Vector2() } });
  const blur = pass(/* glsl */ `
    uniform sampler2D uFrom; uniform vec2 uStep; varying vec2 vAt;
    void main() {
      vec3 c = texture2D(uFrom, vAt).rgb * .2270;
      c += (texture2D(uFrom, vAt + uStep * 1.3846).rgb + texture2D(uFrom, vAt - uStep * 1.3846).rgb) * .3162;
      c += (texture2D(uFrom, vAt + uStep * 3.2308).rgb + texture2D(uFrom, vAt - uStep * 3.2308).rgb) * .0703;
      gl_FragColor = vec4(c, 1.);
    }`, { uFrom: { value: null }, uStep: { value: new Vector2() } });
  const join = pass(/* glsl */ `
    uniform sampler2D uFull, uNear, uFar; varying vec2 vAt;
    void main() {
      vec4 base = texture2D(uFull, vAt);
      vec3 glow = texture2D(uNear, vAt).rgb * .55 + texture2D(uFar, vAt).rgb * vec3(1., .74, .5) * .95;
      vec3 c = base.rgb + glow;
      c = mix(c, .75 + .25 * (1. - exp(-(c - .75) * 2.4)), step(.75, c)); // roll off to white like film
      gl_FragColor = vec4(c, clamp(max(base.a, max(c.r, max(c.g, c.b))), 0., 1.));
    }`, { uFull: { value: full.texture }, uNear: { value: nearA.texture }, uFar: { value: farA.texture } });

  const quad = new Mesh(new PlaneGeometry(2, 2), join);
  quad.frustumCulled = false;
  const stage = new Scene().add(quad);
  const flat = new OrthographicCamera();
  function run(material: ShaderMaterial, to: WebGLRenderTarget | null, from?: Texture, x = 0, y = 0) {
    quad.material = material;
    if (from) { material.uniforms.uFrom.value = from; material.uniforms.uStep.value.set(x, y); }
    renderer.setRenderTarget(to);
    renderer.render(stage, flat);
  }

  return {
    /** Compile everything on the way, for the targets it will be drawn to. */
    async warm(scene: Scene, camera: Camera) {
      renderer.setRenderTarget(full);
      const jobs = [renderer.compileAsync(scene, camera)];
      renderer.setRenderTarget(nearA);
      for (const material of [pick, blur]) { quad.material = material; jobs.push(renderer.compileAsync(stage, flat)); }
      renderer.setRenderTarget(null);
      quad.material = join;
      jobs.push(renderer.compileAsync(stage, flat));
      await Promise.all(jobs);
    },
    resize(w: number, h: number, samples: number) {
      if (full.samples !== samples) { full.samples = samples; full.dispose(); } // made again at the next frame
      full.setSize(w, h);
      for (const t of [nearA, nearB]) t.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      for (const t of [farA, farB]) t.setSize(Math.ceil(w / 14), Math.ceil(h / 14));
    },
    render(scene: Scene, camera: Camera) {
      renderer.setRenderTarget(full);
      renderer.clear();
      renderer.render(scene, camera);
      run(pick, nearA, full.texture, 1 / full.width, 1 / full.height);
      run(blur, nearB, nearA.texture, 1 / nearA.width, 0);
      run(blur, nearA, nearB.texture, 0, 1 / nearA.height);
      run(blur, farB, nearA.texture, 1 / farA.width, 0);
      run(blur, farA, farB.texture, 0, 1 / farA.height);
      run(blur, farB, farA.texture, 1.8 / farA.width, 0);
      run(blur, farA, farB.texture, 0, 1.8 / farA.height);
      run(join, null);
    },
  };
}
