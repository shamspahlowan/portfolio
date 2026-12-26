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
  let wider = 1;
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
    uniform sampler2D uFull, uNear, uFar; uniform float uGlow, uGlitch, uBeat, uTall; varying vec2 vAt;
    float dice(float x, float y) { return fract(sin(x * 12.9898 + y * 78.233) * 43758.5453); }
    void main() {
      vec2 at = vAt;
      if (uGlitch > 0.) { // the picture slips: a few torn strips, some of them in blocks
        float strip = floor(vAt.y * mix(12., 40., dice(uBeat, 1.))), torn = step(.68, dice(strip, uBeat));
        at.x += ((dice(uBeat, 5.) - .5) * .014 + torn * (dice(strip, uBeat + 3.) - .5) * .2) * uGlitch;
        vec2 cells = vec2(90., 90. * uTall);
        at = mix(at, (floor(at * cells) + .5) / cells, torn * step(.5, dice(strip, uBeat + 9.)));
      }
      vec4 base = texture2D(uFull, at);
      vec3 glow = (texture2D(uNear, at).rgb * .55 + texture2D(uFar, at).rgb * vec3(1., .74, .5) * .95) * uGlow;
      vec3 c = base.rgb + glow;
      if (uGlitch > 0.) { // two copies in ember and amber, like the same line in two other timelines
        vec2 off = vec2((.006 + .02 * dice(uBeat, 11.)) * uGlitch, 0.);
        vec3 one = texture2D(uFull, at + off).rgb, two = texture2D(uFull, at - off).rgb;
        c = mix(c, c * .75 + max(one.r, one.g) * vec3(.95, .27, .1) * .8 + max(two.r, two.g) * vec3(.93, .62, .2) * .6, uGlitch);
        c *= 1. - .3 * uGlitch * step(.5, fract(vAt.y * 240.));
      }
      c = mix(c, .75 + .25 * (1. - exp(-(c - .75) * 2.4)), step(.75, c)); // roll off to white like film
      gl_FragColor = vec4(c, clamp(max(base.a, max(c.r, max(c.g, c.b))), 0., 1.));
    }`, { uFull: { value: full.texture }, uNear: { value: nearA.texture }, uFar: { value: farA.texture }, uGlow: { value: 1 }, uGlitch: { value: 0 }, uBeat: { value: 0 }, uTall: { value: 1 } });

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
    /** `over` is how much sharper than the screen it is drawn. The glow stays as wide as it would be without that. */
    resize(w: number, h: number, samples: number, over: number) {
      wider = over;
      if (full.samples !== samples) { full.samples = samples; full.dispose(); } // made again at the next frame
      full.setSize(w, h);
      for (const t of [nearA, nearB]) t.setSize(Math.ceil(w / 4 / over), Math.ceil(h / 4 / over));
      for (const t of [farA, farB]) t.setSize(Math.ceil(w / 14 / over), Math.ceil(h / 14 / over));
    },
    /** `lit` adds the glow. `glitch` is how broken the picture is, 0 to 1. A new `beat` breaks it in a new way. */
    render(scene: Scene, camera: Camera, lit: boolean, glitch: number, beat: number) {
      renderer.setRenderTarget(full);
      renderer.clear();
      renderer.render(scene, camera);
      if (lit) {
        run(pick, nearA, full.texture, wider / full.width, wider / full.height);
        run(blur, nearB, nearA.texture, 1 / nearA.width, 0);
        run(blur, nearA, nearB.texture, 0, 1 / nearA.height);
        run(blur, farB, nearA.texture, 1 / farA.width, 0);
        run(blur, farA, farB.texture, 0, 1 / farA.height);
        run(blur, farB, farA.texture, 1.8 / farA.width, 0);
        run(blur, farA, farB.texture, 0, 1.8 / farA.height);
      }
      join.uniforms.uGlow.value = +lit; join.uniforms.uGlitch.value = glitch; join.uniforms.uBeat.value = beat % 97; join.uniforms.uTall.value = full.height / full.width;
      run(join, null);
    },
  };
}
