import {
  BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DataTexture, DoubleSide, Euler, InstancedBufferAttribute, InstancedBufferGeometry, Matrix3, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  PerspectiveCamera, Points,
  Scene, ShaderMaterial, Texture, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { EXTRA, LINKS, PARTS, ROW, ROWS, STUFF, part } from './chair';
import { FLOOR, GLOBE, GLOBE_AT, GRAIN, PLACES, WALL } from './campus';
import { buildAway, type Built } from './build';
import { createGlow } from './glow';
import { BUDGET, SLOW, gainOf, governor, levels, sharp } from './quality';
import { APP, FILL, ORBITS, THINGS, WORDS, drawWords } from './lexis';
import { BREAKS, CLASSES, CORE, DRONES, FORMATION, HEARS, KINDS, ROLE, ROTORS, SCAN, belief, ringAt, sweepAt, teach, type Rule } from './swarm';
import { flat, phone as onPhone, upright } from './screen';
import { TURN, trackAt } from './track';
import { BODY, BRANCHES, KIND, branchDepth, branchPoint, lineY } from './geometry';

export type World = 'home' | 'silicon' | 'mind' | 'app' | 'signal' | 'aiub';
/** Which world the ride leads to. They share one camera, one spin and one morph. */
const PLACE = { silicon: 0, mind: 1, app: 2, signal: 3, aiub: 4 } as const;

const num = (n: number) => n.toFixed(4);

/** Shared by the solid line and the particles, so a pulse is in the same place in both. */
const shared = /* glsl */ `
  uniform float uTime, uMorph, uGrow, uSpan, uAmp, uSpark, uDepth, uRide;
  uniform float uUp, uFine; // 1 when the line runs down the screen; how wide the loose light around it is
  uniform mat4 uViewHome, uViewTrack;
  uniform vec2 uHomeAt;
  uniform mat3 uTilt;
  uniform vec3 uPointer; // world x, world y, strength
  uniform float uHover[${TURN}], uLit[${TURN}]; // one for each branch

  const vec3 BONE = vec3(.953, .914, .863);
  const vec3 AMBER = vec3(.929, .62, .2);
  const vec3 EMBER = vec3(.93, .33, .13);
  const float GAP = .9; // distance between pulses

  float windAt() { return clamp(uSpan / 6.6, .5, 1.); } // looser coils on narrow screens
  /** Running down the screen, the line has two ends: it must not cross the words above and below it. */
  float endAt(float x) { return 1. - uUp * smoothstep(.9, 1.01, abs(x)); }
  float headAt() { return uTime * .27; }
  /** Distance back to the pulse that last passed x. */
  float behind(float x) { return fract((headAt() - x) / GAP) * GAP; }
  /** Light of a pulse at x: a soft nose, then a long fading tail. */
  float pulseAt(float x) { float back = behind(x); return exp(-back * 9.) * smoothstep(0., .05, back); }
  float chaseAt(float z) { return pow(.5 + .5 * sin(z * .32 + uTime * 7.), 14.); }
  vec3 stage(vec3 p) { return vec3(p.x * uSpan, (p.y + sin(p.x * 3. + uTime * .5) * .035) * uAmp, p.z * uDepth); }
  /** Turn with the timeline, and lean towards the pointer. */
  vec3 settle(vec3 h, float loose) {
    h = uTilt * h;
    vec2 to = uPointer.xy - uHomeAt - h.xy;
    float pull = exp(-dot(to, to) * 1.4) * uPointer.z * loose;
    h.xy += to * pull * .16 + uHomeAt;
    h.z += pull * .7;
    return h;
  }
`;

/** Where a point of the chip is right now. Shared by its solid parts and its particles. */
const chipShared = /* glsl */ `
  uniform float uStraight;
  uniform mat4 uViewWorld;
  uniform mat3 uSpin;
  float runAt(float dist, vec2 p) {
    return pow(max(0., 1. - fract(dist * .16 - uTime * .16 + floor(p.x * 3. + p.y * 5.) * .37) * 7.), 2.);
  }
  vec3 chipAt(vec3 p, float lift) {
    vec3 c = p;
    float bend = 1. - uStraight; // contours that straighten into traces, and a chip whose layers open
    c.x += sin(c.y * 1.1 + 1.3) * bend * 1.1 + sin(c.y * 2.7 + c.x) * bend * .35;
    c.y += sin(p.x * .9 + .4) * bend * 1.2 + cos(p.x * 2.3) * bend * .3;
    c.z += sin(p.x * .8 + uTime * .25) * cos(p.y * .7) * (.06 + bend * 1.3);
    float open = .16 + .16 * sin(uTime * .45) + exp(-dot(uPointer.xy, uPointer.xy) * .22) * uPointer.z * 1.1 + bend * 2.2;
    c.z += lift * open;
    return c;
  }
`;

/** Where a point of the chair is right now. uPart holds how far each part has moved, and how much it has turned. */
const chairShared = /* glsl */ `
  uniform vec4 uPart[${PARTS.length}];
  uniform float uHeat[${PARTS.length}];
  const vec3 PIVOT[${PARTS.length}] = vec3[${PARTS.length}](${PARTS.map((p) => `vec3(${p.pivot.map(num).join(', ')})`).join(', ')});
  vec3 turned(vec3 d, float a) { return vec3(d.x, d.y * cos(a) - d.z * sin(a), d.y * sin(a) + d.z * cos(a)); }
  vec3 chairAt(vec3 p, int i) { return PIVOT[i] + turned(p - PIVOT[i], uPart[i].w) + uPart[i].xyz; }
`;

const chairVertex = /* glsl */ `
  ${shared}
  ${chairShared}
  uniform mat4 uViewWorld;
  uniform mat3 uSpin;
  attribute vec3 aSpot, aFace;
  attribute vec4 aBit; // part, stuff, where on the surface
  varying vec3 vNormal, vView, vSpot;
  varying vec3 vBit;
  varying float vHeat, vNear;
  void main() {
    int i = int(aBit.x + .5);
    vec3 c = uSpin * chairAt(aSpot, i);
    vec4 mv = uViewWorld * vec4(c, 1.);
    vNormal = mat3(uViewWorld) * (uSpin * turned(aFace, uPart[i].w));
    vView = -mv.xyz; vSpot = aSpot; vBit = aBit.yzw; vHeat = uHeat[i];
    vNear = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.6) * uPointer.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const chairFragment = /* glsl */ `
  uniform float uMorph, uStraight, uTime;
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vHeat, vNear;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }
  void main() {
    float made = uMorph * smoothstep(.2, .9, uStraight) * 1.25 - hash(floor(vSpot * 14.));
    if (made < 0.) discard;
    float fresh = exp(-made * 14.) * (1. - smoothstep(.97, 1., uStraight));

    vec3 n = normalize(vNormal), v = normalize(vView);
    if (dot(n, v) < 0.) n = -n;
    vec3 light = normalize(vec3(-.35, .85, .45));
    float key = max(dot(n, light), 0.);
    float shine = pow(max(dot(n, normalize(light + v)), 0.), 50.);
    float rim = pow(1. - max(dot(n, v), 0.), 3.);

    // Packed light again: grains that twinkle, with gaps between them where the surface has come loose
    vec3 at = vSpot * 52.;
    float h = hash(floor(at));
    float fine = max(length(fwidth(at)) * .6, 0.);
    float grain = mix(smoothstep(.75, .15, length(fract(at) - .5)) * (.4 + 1.3 * h * (.7 + .3 * sin(uTime * (1. + 3. * h) + h * 40.))), .5, smoothstep(.45, 1.1, fine));
    float worn = .5 + .5 * sin(vSpot.x * 5. + sin(vSpot.y * 4. + uTime * .3) * 2. + vSpot.z * 3.);

    vec3 color;
    float stuff = vBit.x, hot = max(vHeat, 0.) + vNear * .25;
    if (stuff < ${STUFF.dark}. - .5) color = vec3(1., .8, .6) * (.1 + .78 * key) + vec3(1., .5, .2) * max(dot(n, normalize(vec3(.6, -.5, .4))), 0.) * .22 + vec3(1., .9, .75) * shine * .5;
    else if (stuff < ${STUFF.copper}. - .5) { // padding and tyres
      if (h > .62 + .3 * (1. - worn) && fine < .7) discard;
      color = vec3(.2, .1, .05) * (.35 + 1.1 * key) + vec3(1., .55, .25) * (grain * grain * .13 + rim * .34);
    } else if (stuff < ${STUFF.screen}. - .5) color = vec3(.82, .38, .15) * (.16 + .75 * key) + shine * .5;
    else { // the phone's screen: what the camera sees, and a box around the thing in the way
      vec2 p = vBit.yz / vec2(.14, .28);
      vec2 q = abs(p - vec2(0., -.1)) - vec2(.52, .3);
      float box = smoothstep(.07, .02, abs(max(q.x, q.y)));
      float scan = smoothstep(.12, 0., abs(p.y - 1. + 2. * fract(uTime * .4)));
      color = vec3(.2, .09, .04) + vec3(1., .62, .25) * (scan * .4 + box * (.35 + 1.6 * vHeat));
      hot *= .3;
    }
    color *= mix(1., .45 + 1.1 * grain, .55);
    color += rim * vec3(1., .5, .2) * .28;
    color += mix(vec3(1., .5, .18), vec3(1., .9, .75), clamp(hot - .4, 0., 1.)) * hot * (.3 + .7 * grain);
    color = mix(color, vec3(1., .3, .1) * dot(color, vec3(.5, .4, .3)), clamp(-vHeat, 0., 1.));
    color += vec3(1., .7, .35) * fresh * 1.4;
    gl_FragColor = vec4(min(color, 2.5), 1.);
  }
`;

/** Where a point of the campus is. It winds down into place as the world arrives; `loose` runs from 1 to 0. */
const campusShared = /* glsl */ `
  vec3 campusAt(vec3 p, float loose) {
    float a = loose * (1.1 + p.y * .9);
    return vec3(p.x * cos(a) + p.z * sin(a), p.y * (1. + loose * 1.3), p.z * cos(a) - p.x * sin(a));
  }
`;

const campusVertex = /* glsl */ `
  ${shared}
  ${campusShared}
  uniform mat4 uViewWorld;
  uniform mat3 uSpin;
  uniform float uStraight;
  attribute vec3 aSpot, aFace;
  attribute vec4 aBit; // part, stuff, where on the surface
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vNear;
  void main() {
    vec3 c = uSpin * campusAt(aSpot, 1. - uStraight);
    vec4 mv = uViewWorld * vec4(c, 1.);
    vNormal = mat3(uViewWorld) * (uSpin * aFace);
    vView = -mv.xyz; vSpot = aSpot; vBit = aBit.yzw;
    vNear = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.3) * uPointer.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const campusFragment = /* glsl */ `
  uniform float uMorph, uStraight, uTime;
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vNear;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }
  /** 1 on the lines of a grid with this many cells, fading out where they get finer than a pixel. */
  float seam(float x, float wide) { float w = fwidth(x); return smoothstep(wide + w, wide, min(fract(x), 1. - fract(x))) * smoothstep(.6, .2, w); }
  void main() {
    // Built from the ground up, floor by floor
    float made = uMorph * smoothstep(.25, .97, uStraight) * 1.25 - (vSpot.y / 2. * .75 + hash(floor(vSpot * 14.)) * .25);
    if (made < 0.) discard;
    float fresh = exp(-made * 14.) * (1. - smoothstep(.97, 1., uStraight));

    vec3 n = normalize(vNormal), v = normalize(vView);
    if (dot(n, v) < 0.) n = -n;
    vec3 light = normalize(vec3(-.35, .85, .45));
    float key = max(dot(n, light), 0.);
    float shine = pow(max(dot(n, normalize(light + v)), 0.), 40.);
    float rim = pow(1. - max(dot(n, v), 0.), 3.);

    float stuff = vBit.x, glass = 0., line = 0., frame = 0.; vec2 at = vBit.yz, room;
    if (stuff < ${WALL.ribbon}. - .5) line = max(seam(at.x / 3., .03), seam(at.y / 1.6, .05));
    else if (stuff < ${WALL.curtain}. - .5) {
      float storey = at.y / ${num(FLOOR)};
      glass = step(abs(fract(storey) - .57), .23); room = vec2(floor(at.x / 3.), floor(storey)); line = seam(at.x / 1.5, .05) * glass;
    } else if (stuff < ${WALL.globe}. - .5) { glass = 1.; room = floor(at / 2.); line = max(seam(at.x / 2., .05), seam(at.y / 2., .05)); }
    else if (stuff < ${WALL.roof}. - .5) {
      float band = (${num(GLOBE.cap)} - at.y) / ${num(GLOBE.band)};
      glass = step(0., band) * step(fract(band), ${num(GLOBE.glass)}); room = vec2(floor(at.x / 2.), floor(band));
      line = max(seam(at.x, .04), seam(at.y / .09, .05) * (1. - glass));
    } else if (stuff < ${WALL.brick}. - .5) line = seam(at.x / 1.6, .1);
    else if (stuff < ${WALL.tent}. - .5) { // brick, with a window every few metres
      vec2 cell = at / vec2(3.6, 4.);
      vec2 off = abs(fract(cell) - vec2(.5, .55)) / vec2(.26, .28);
      frame = step(max(off.x, off.y), 1.); glass = step(max(off.x, off.y * .98), .82); room = floor(cell);
      line = glass * max(seam(at.x / 3.6 * 6., .1), seam(at.y / 4. * 6., .06)); frame -= glass;
    }
    float brick = step(${WALL.brick}. - .5, stuff) * step(stuff, ${WALL.brick}. + .5), tent = step(${WALL.tent}. - .5, stuff) * step(stuff, ${WALL.tent}. + .5), tower = step(abs(stuff - ${WALL.tower}.), .5), seat = step(abs(stuff - ${WALL.seat}.), .5), steel = step(abs(stuff - ${WALL.steel}.), .5);
    float white = step(abs(stuff - ${WALL.white}.), .5), louvre = step(abs(stuff - ${WALL.louvre}.), .5), water = step(abs(stuff - ${WALL.water}.), .5), solar = step(abs(stuff - ${WALL.solar}.), .5), red = step(abs(stuff - ${WALL.red}.), .5);
    if (abs(stuff - ${WALL.slat}.) < .5 && fract(at.x / 1.1) > .5) discard;
    if (tower > .5) { glass = step(abs(fract(at.y / ${num(FLOOR)}) - .55), .17) * step(abs(at.x - 3.4), .7); room = vec2(1., floor(at.y / ${num(FLOOR)})); line = seam(at.y / .9, .06) * (1. - glass); }
    if (louvre > .5) line = seam(at.x / .7, .2);
    if (solar > .5) line = max(seam(at.x / 1.7, .05), seam(at.y / 1., .05));
    if (red > .5) line = seam(at.x / 1.2, .06);
    if (seat > .5 && at.y > .5) line = seam(at.x / .6, .14);
    if (tent > .5) line = seam(at.x, .015);

    float grain = mix(.4 + 1.1 * hash(floor(vSpot * 60.)), .85, smoothstep(.3, .9, length(fwidth(vSpot * 60.))));
    grain = mix(.78 + .26 * hash(floor(vSpot * 260.)), grain, smoothstep(.25, .6, length(fwidth(vSpot * 60.)))); // finer from close by, so it never turns into blocks
    grain = mix(grain, .9, tent * .8);
    vec3 metal = (vec3(1., .8, .6) * (.07 + .6 * key) + vec3(1., .5, .2) * max(dot(n, normalize(vec3(.6, -.5, .4))), 0.) * .2) * grain * (1. - line * .55) + shine * vec3(1., .9, .75) * (abs(stuff - ${WALL.globe}.) < .5 ? .45 : .06); // a flat roof would flash white all at once
    metal *= mix(mix(vec3(1.), vec3(.85, .42, .24), brick * (1. - frame)), vec3(.38, .3, .26), tower);
    metal *= 1. - tent * .3;
    metal += vec3(1., .62, .3) * tent * .05; // some of the light below comes through
    vec3 chairs = at.y < .5 ? vec3(.8, .24, .12) : at.y < 1.5 ? vec3(1., .6, .24) : at.y < 2.5 ? vec3(1., .78, .5) : vec3(.62, .58, .55);
    metal = mix(metal, metal * chairs * 1.3 + chairs * .05, seat);
    metal *= 1. + steel * .5 + white * .1 + frame * .4;
    metal *= mix(vec3(1.), vec3(.4, .3, .24), louvre) * mix(vec3(1.), vec3(1., .42, .26), red);
    metal = mix(metal, vec3(.05, .04, .04) + vec3(1., .7, .4) * line * .12 + shine * .1, solar);
    float ripple = sin(at.x * 2.1 + uTime * .8 + sin(at.y * 1.7 - uTime * .5) * 1.4) * .5 + .5;
    metal = mix(metal, vec3(.1, .07, .05) + vec3(1., .72, .42) * (pow(ripple, 6.) * .3 + rim * .5) + shine * .12, water);
    // Someone is always still awake: lights go on and off, room by room
    float who = hash(vec3(room, stuff + 3.)), night = fract(who * 7.3 + uTime * .02);
    float lit = step(.52, who) * smoothstep(0., .03, night) * smoothstep(.8, .77, night) + vNear * .8;
    vec3 pane = vec3(.06, .035, .022) * (1. + key) + vec3(1., .6, .25) * (rim * .35 + lit * (.45 + .4 * hash(vec3(room, 9.)))) + shine * .5;
    vec3 color = mix(metal, pane * (1. - line * .7), glass);
    color += rim * vec3(1., .5, .2) * .25 + vec3(1., .7, .35) * fresh * 1.4;
    gl_FragColor = vec4(min(color, 2.5), 1.);
  }
`;

/** Where a point of the phone or of a word card is right now. */
const lexisShared = /* glsl */ `
  uniform vec4 uThing[${THINGS}]; // place, and how far it is turned
  uniform vec2 uState[${THINGS}]; // how well it is remembered, size
  vec3 yaw(vec3 d, float a) { return vec3(d.x * cos(a) + d.z * sin(a), d.y, d.z * cos(a) - d.x * sin(a)); }
  vec3 thingAt(vec3 p, int i) { return yaw(p * uState[i].y, uThing[i].w) + uThing[i].xyz; }
`;

const lexisVertex = /* glsl */ `
  ${shared}
  ${lexisShared}
  uniform mat4 uViewWorld;
  uniform mat3 uSpin;
  attribute vec3 aSpot, aFace;
  attribute vec4 aBit; // thing, fill, u, v
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vKept, vThing, vNear;
  void main() {
    int i = int(aBit.x + .5);
    vec3 c = uSpin * thingAt(aSpot, i);
    vec4 mv = uViewWorld * vec4(c, 1.);
    vNormal = mat3(uViewWorld) * (uSpin * yaw(aFace, uThing[i].w));
    vView = -mv.xyz; vSpot = aSpot; vBit = aBit.yzw; vThing = aBit.x; vKept = uState[i].x;
    vNear = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.6) * uPointer.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const lexisFragment = /* glsl */ `
  uniform float uMorph, uStraight, uTime, uFlash, uSwap;
  uniform sampler2D uWords, uScreenA, uScreenB;
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vKept, vThing, vNear;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }
  void main() {
    float cell = hash(floor(vec3(vSpot.xy * 34., vThing)));
    float made = uMorph * smoothstep(.2, .9, uStraight) * 1.25 - hash(floor(vSpot * 14.));
    if (made < 0.) discard;
    bool isCard = vBit.x > ${FILL.card}. - .5;
    float left = vKept * 1.15 - cell; // a card crumbles as the word is forgotten
    if (isCard && left < 0.) discard;

    vec3 n = normalize(vNormal), v = normalize(vView);
    if (dot(n, v) < 0.) n = -n;
    vec3 light = normalize(vec3(-.35, .85, .45));
    float key = max(dot(n, light), 0.);
    float shine = pow(max(dot(n, normalize(light + v)), 0.), 60.);
    float rim = pow(1. - max(dot(n, v), 0.), 3.);
    vec3 at = vSpot * 52.;
    float h = hash(floor(at));
    float fine = length(fwidth(at)) * .6;
    float grain = mix(smoothstep(.75, .15, length(fract(at) - .5)) * (.4 + 1.3 * h * (.7 + .3 * sin(uTime * (1. + 3. * h) + h * 40.))), .5, smoothstep(.45, 1.1, fine));

    vec3 color;
    if (isCard) {
      vec2 edge = vec2(.75, .1875) - abs(vSpot.xy);
      float line = smoothstep(.022, .008, min(edge.x, edge.y));
      vec2 uv = vec2(vBit.y, (${num(WORDS.length)} - vThing + vBit.z) / ${num(WORDS.length)});
      float ink = vSpot.z > 0. && vNormal.z > 0. ? texture2D(uWords, uv).a : 0.;
      color = vec3(.12, .065, .035) * (.5 + key) + vec3(1., .55, .22) * (line * .4 + rim * .2 + grain * .035) + shine * .2;
      color += mix(vec3(.9, .45, .18), vec3(1., .9, .76), smoothstep(.15, .6, vKept)) * ink * (.45 + .6 * vKept + vNear * .3);
      color += vec3(1., .5, .18) * exp(-left * 18.) * .8 * step(vKept, .98); // embers along the crumbling edge
    } else if (vBit.x > ${FILL.screen}. - .5) { // the real app
      float turn = uSwap * 1.2 - cell * .2 - (1. - vBit.z);
      vec3 seen = mix(texture2D(uScreenA, vBit.yz).rgb, texture2D(uScreenB, vBit.yz).rgb, smoothstep(0., .02, turn));
      color = seen * .7 + vec3(.75, 1., .4) * exp(-abs(turn) * 30.) * .5 * step(.001, uSwap) * step(uSwap, .999);
      color += vec3(1., .75, .4) * uFlash * .22 + shine * .1;
    } else color = (vec3(1., .8, .6) * (.07 + .6 * key) + vec3(1., .5, .2) * rim * .5) * mix(1., .45 + 1.1 * grain, .55) + shine * .6 + vec3(1., .6, .25) * uFlash * .5 * grain;
    color += vec3(1., .7, .35) * exp(-made * 14.) * (1. - smoothstep(.97, 1., uStraight)) * 1.4;
    gl_FragColor = vec4(min(color, 2.5), 1.);
  }
`;

/** Where a point of a drone is right now, and which way it faces. */
const swarmShared = /* glsl */ `
  uniform vec4 uDrone[${DRONES}]; // place, and which way it points
  uniform vec4 uBank[${DRONES}]; // pitch, roll, glow, size
  const vec2 ROTOR[4] = vec2[4](${ROTORS.map(([x, z]) => `vec2(${num(x)}, ${num(z)})`).join(', ')});
  uniform float uSick[${DRONES}]; // 1 when its sensor is broken
  vec3 spun(vec3 d, float a) { return vec3(d.x * cos(a) + d.z * sin(a), d.y, d.z * cos(a) - d.x * sin(a)); }
  vec3 whirl(vec3 p, float part, float i) { // the rotors and the LiDAR turn on their own
    if (part < .5) return p;
    if (part > 4.5) return spun(p, uTime * 9.);
    int k = int(part - .5);
    vec3 hub = vec3(ROTOR[k].x, 0., ROTOR[k].y);
    return hub + spun(p - hub, (uTime * 31. + i) * (k % 2 == 0 ? 1. : -1.));
  }
  vec3 bank(vec3 d, int i) {
    vec4 b = uBank[i];
    d = vec3(d.x * cos(b.y) - d.y * sin(b.y), d.x * sin(b.y) + d.y * cos(b.y), d.z);
    d = vec3(d.x, d.y * cos(b.x) - d.z * sin(b.x), d.y * sin(b.x) + d.z * cos(b.x));
    return spun(d, uDrone[i].w);
  }
  vec3 droneAt(vec3 p, int i) { return bank(p * uBank[i].w, i) + uDrone[i].xyz; }
`;

const droneVertex = /* glsl */ `
  ${shared}
  ${swarmShared}
  uniform mat4 uViewWorld;
  uniform mat3 uSpin;
  attribute vec3 aSpot, aFace;
  attribute vec4 aBit; // part, stuff, where on the surface
  attribute float aWho;
  varying vec3 vNormal, vView, vSpot, vBit;
  varying float vHeat, vNear;
  void main() {
    int i = int(aWho + .5);
    vec3 c = uSpin * droneAt(whirl(aSpot, aBit.x, aWho), i);
    vec4 mv = uViewWorld * vec4(c, 1.);
    vNormal = mat3(uViewWorld) * (uSpin * bank(aFace, i));
    vView = -mv.xyz; vSpot = aSpot; vBit = aBit.yzw;
    vHeat = mix(uBank[i].z * (aBit.x > 4.5 ? 1. : .12), -.75 - .25 * step(.4, fract(sin(floor(uTime * 9.) * 12.9 + aWho) * 43758.5)), uSick[i]); // below zero is broken: it flickers ember
    vNear = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.6) * uPointer.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const chipVertex = /* glsl */ `
  ${shared}
  ${chipShared}
  attribute vec3 aSpot, aFace, aPart; // aPart: part, lift, distance along the trace
  varying vec3 vNormal, vView, vSpot, vPart;
  varying float vNear;
  void main() {
    vec3 c = uSpin * chipAt(aSpot, aPart.y);
    vec4 mv = uViewWorld * vec4(c, 1.);
    vNormal = mat3(uViewWorld) * (uSpin * aFace);
    vView = -mv.xyz; vSpot = aSpot; vPart = aPart;
    vNear = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.1) * uPointer.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const chipFragment = /* glsl */ `
  uniform float uMorph, uStraight, uTime;
  varying vec3 vNormal, vView, vSpot, vPart;
  varying float vNear;
  void main() {
    // Built piece by piece, once the particles have found their places
    float crumb = fract(sin(dot(floor(vSpot * 9.), vec3(12.99, 78.23, 37.7))) * 43758.5);
    float made = uMorph * smoothstep(.45, .97, uStraight) * 1.25 - crumb;
    if (made < 0.) discard;
    float fresh = exp(-made * 14.) * (1. - smoothstep(.97, 1., uStraight));

    vec3 n = normalize(vNormal), v = normalize(vView);
    if (dot(n, v) < 0.) n = -n;
    vec3 light = normalize(vec3(-.35, .85, .45));
    float key = max(dot(n, light), 0.);
    float shine = pow(max(dot(n, normalize(light + v)), 0.), 60.);
    float rim = pow(1. - max(dot(n, v), 0.), 3.);
    vec3 color; float a;
    if (vPart.x < .5) { // glass
      vec2 edge = ${num(BODY)} - abs(vSpot.xy);
      float near = min(edge.x, edge.y);
      float line = smoothstep(.05, 0., near);
      float sheen = pow(.5 + .5 * sin((vSpot.x + vSpot.y) * 1.1 - uTime * .5), 14.);
      color = vec3(.085, .05, .03) * (.5 + key) + vec3(1., .6, .25) * (line * .32 + rim * .16 + sheen * .07 + vNear * .16) + shine * .25;
      a = .8;
    } else if (vPart.x < 1.5) { // legs
      color = vec3(.86, .47, .19) * (.14 + .62 * key) + shine * .5 + rim * vec3(1., .5, .2) * .3;
      a = 1.;
    } else { // copper
      float run = pow(max(0., 1. - fract(vPart.z * .16 - uTime * .16) * 7.), 2.);
      color = vec3(.62, .25, .1) * (.22 + .5 * key) + shine * .4 + vec3(1., .66, .28) * (run * .9 + vNear * .5);
      a = .9 * smoothstep(8.6, 5., length(vSpot.xy));
    }
    color += vec3(1., .7, .35) * fresh * 1.4;
    gl_FragColor = vec4(color * a, a);
  }
`;

const solidVertex = /* glsl */ `
  ${shared}
  attribute vec3 aAt, aDir, aRide, aRideNormal;
  attribute vec4 aCoil; // angle, distance from the core, thickness, turns
  attribute vec4 aWay; // path, along, part, born
  attribute vec2 aRound; // angle around the tube, thickness on the ride
  uniform float uPixel; // size of one pixel at distance 1
  varying vec3 vNormal, vView, vBase;
  varying float vGlow, vBorn, vThin, vFog, vCore, vFray, vLoose;
  varying vec2 vCell, vGrain;

  void main() {
    float path = aWay.x, s = aWay.y, part = aWay.z;
    bool isLine = path < .5, isCore = part < .5;
    float hover = isLine ? 0. : uHover[int(path - .5)];
    float lit = isLine ? 0. : uLit[int(path - .5)];
    float r = smoothstep(s * .35, s * .35 + .65, uRide);

    // Timeline: a frame around the path, then the coil, then the skin of the wire
    vec3 t = aDir * vec3(uSpan, uAmp, uDepth);
    vec3 n = normalize(cross(vec3(0., 0., 1.), t));
    vec3 b = cross(normalize(t), n);
    float glow = part > 1.5 ? 0. : pulseAt(aAt.x);
    float wake = hover * (1. - hover) * 4. * exp(-pow((s - hover) * 5., 2.)); // runs to the tip when a branch wakes
    float coil = aCoil.y * uFine * mix(.72, 1., uDepth) * (1. + hover * (.5 + 2.2 * s) + (isLine ? .16 * sin(aAt.x * 5. - uTime * .7) : 0.) - glow * .3);
    float turn = aCoil.x + aAt.x * aCoil.w * windAt() - uTime * .7;
    vec3 outward = cos(turn) * n + sin(turn) * b;
    vec3 along = normalize(t + coil * aCoil.w * windAt() * aDir.x * (cos(turn) * b - sin(turn) * n));
    vec3 across = cross(along, outward);
    vec3 skin = cos(aRound.x) * outward + sin(aRound.x) * across;
    float thick = aCoil.z * (isCore ? .85 : 1.) * mix(.8, 1., uDepth) * (1. + glow * .4 + hover * .25);

    vec3 h = settle(stage(aAt) + outward * coil, isLine ? .35 : s);
    vec3 mvHome = (uViewHome * vec4(h, 1.)).xyz;
    vec3 mvRide = (uViewTrack * vec4(aRide, 1.)).xyz;
    vec3 mv = mix(mvHome, mvRide, r);
    vNormal = normalize(mix(mat3(uViewHome) * (uTilt * skin), mat3(uViewTrack) * aRideNormal, r));

    // Never thinner than a pixel: go see-through instead, so far wires do not flicker
    float real = mix(thick, aRound.y, r);
    float least = max(.1, -mv.z) * uPixel * .6;
    float wide = real < 1e-5 ? 0. : max(real, least);
    vThin = real < 1e-5 ? 0. : real / wide * mix(endAt(aAt.x), 1., r);
    mv += vNormal * wide;
    vView = -mv;
    gl_Position = projectionMatrix * vec4(mv, 1.);

    float chase = chaseAt(aRide.z);
    vGlow = mix(glow + uSpark * 1.6 * exp(-pow((aAt.x - .9) * 14., 2.)) * float(isLine), chase * (part > 1.5 ? .5 : 1.), r);
    vGlow += (wake * 1.5 + hover * .22) * (1. - r);
    vec3 wire = isLine ? mix(AMBER, EMBER, .35) : AMBER;
    vec3 body = isLine ? BONE : mix(BONE, mix(EMBER, AMBER, hover * .6 + lit * .35), smoothstep(0., .16, s));
    vec3 ride = isLine ? BONE : path > ${TURN}. - .5 ? AMBER : EMBER;
    vBase = mix(isCore ? body : wire, part > 1.5 ? ride * .5 : ride, r);
    vBorn = uGrow - aWay.w;
    vFog = mix(1., exp(-max(-mv.z, 0.) * .032), r);
    bool isTwig = path > ${TURN}. + .5;
    if (isTwig) vBase = mix(mix(BONE, EMBER, smoothstep(0., .5, s)), EMBER * .8, r);
    vFray = isTwig ? smoothstep(.25, 1., s) * 1.05 : isLine ? 0. : smoothstep(.72, 1., s) * .55 * (1. - r);
    if (part > .5 && part < 1.5) vFray = max(vFray, 1.05 * (1. - r)); // the spirals are clouds of particles, and only harden into rails
    vCore = isCore ? 1. : 0.;
    vLoose = vCore * (1. - r * .75) * smoothstep(.3, 1., uFine); // how far the surface has come apart into grains
    vGrain = vec2(mix(aAt.x * uSpan, aRide.z, r) * 33., aRound.x / 6.28318 * 10.);
    vCell = vec2(mix(aAt.x * 160., aRide.z * 3., r), aRound.x);
  }
`;

const solidFragment = /* glsl */ `
  uniform float uMorph, uTime;
  varying vec3 vNormal, vView, vBase;
  varying float vGlow, vBorn, vThin, vFog, vCore, vFray, vLoose;
  varying vec2 vCell, vGrain;
  void main() {
    if (vBorn < 0. || vThin <= 0.) discard;
    // At the end of the ride the track breaks up, piece by piece
    float crumb = fract(sin(dot(floor(vCell * vec2(1., 1.6)), vec2(12.99, 78.23))) * 43758.5);
    float gone = uMorph * 2.6 - crumb;
    if (gone > 0. || crumb < vFray) discard;

    vec3 n = normalize(vNormal), v = normalize(vView);
    if (dot(n, v) < 0.) n = -n;
    float key = max(dot(n, normalize(vec3(-.35, .85, .45))), 0.);
    float fill = max(dot(n, normalize(vec3(.6, -.5, .4))), 0.);
    float shine = pow(max(dot(n, normalize(normalize(vec3(-.35, .85, .45)) + v)), 0.), 48.);
    float rim = pow(1. - max(dot(n, v), 0.), 3.);
    // The surface is packed light, not metal: grains that twinkle, darker between them
    vec2 at = vec2(vGrain.x + floor(mod(vGrain.y, 10.)) * .618, vGrain.y); // rows slide past each other, so no grid shows
    vec2 id = floor(at);
    float h = fract(sin(dot(vec2(id.x, mod(id.y, 10.)), vec2(41.3, 289.1))) * 43758.5);
    float fine = max(fwidth(vGrain.x), fwidth(vGrain.y));
    float grain = smoothstep(.52, .12, length(fract(at) - .5 - (vec2(h, fract(h * 7.3)) - .5) * .35)) * (.3 + 1.5 * h * (.65 + .35 * sin(uTime * (1. + 3. * h) + h * 40.)));
    // The core opens between its grains, more in some places than others, and the openings wander
    float patchy = .5 + .5 * sin(vGrain.x * .11 - uTime * .5 + sin(vGrain.y * .628 + vGrain.x * .037) * 1.6);
    if (grain < vLoose * (.3 + .6 * patchy) * (1. - smoothstep(.5, .9, fine)) * (1. - min(vGlow, 1.) * .5)) discard;
    grain = mix(grain, .42, smoothstep(.35, .9, fine));

    // Energy under the surface: slow currents, and a fine ring cut into the core now and then
    float cur = vGrain.x * .07;
    float swirl = sin(vGrain.y * .628 + cur * 1.3);
    float flow = pow(.5 + .5 * sin(cur * 2.1 - uTime * 2.2 + swirl * 1.4), 5.) + .6 * pow(.5 + .5 * sin(cur * 5.3 - uTime * 3.4 - swirl * 2.), 9.);
    float cut = smoothstep(.93, .96, fract(vGrain.x / 22.)) * vCore;

    vec3 color = vBase * mix(vec3(1.), vec3(1., .72, .5), vLoose * (1. - key)) * (.22 - .1 * vLoose + .72 * key) + vBase * vec3(1., .5, .25) * fill * .28;
    color += vec3(1., .93, .84) * shine * .3 + vec3(1., .55, .22) * rim * .35;
    float hot = vGlow + 1.6 * exp(-vBorn * 26.) + smoothstep(-.12, 0., gone) * step(.001, uMorph) * 1.5;
    color *= mix(1., .16 + 1.75 * grain, mix(.55, .88, vCore)) * (1. - cut * .7);
    color += mix(vBase, vec3(1., .62, .25), .65) * (flow * (.25 + .75 * grain) * mix(.25, .8, vCore) + cut * .35);
    color += mix(vBase, vec3(1., .96, .9), .55) * hot * (.35 + 1.1 * grain);
    color *= 1. - vLoose * .3;
    float a = vThin * vFog;
    gl_FragColor = vec4(min(color, 2.5) * a, a); // premultiplied. Above 1 feeds the glow
  }
`;

const vertexShader = /* glsl */ `
  ${shared}
  attribute vec4 aRope; // angle, radius, then tint and brightness on the track. Packed: a graphics card takes 16 attributes at most
  attribute vec3 aTrack;
  attribute vec3 aSilicon;
  attribute vec4 aInfo; // kind, along, random, born
  attribute vec3 aChip; // distance, brightness, lift
  attribute vec3 aChair;
  attribute vec2 aBit; // part or EXTRA, then stuff or link
  ${chairShared}
  attribute vec3 aApp;
  attribute vec2 aOf; // thing or APP, then brightness
  ${lexisShared}
  attribute vec4 aSwarm;
  attribute vec2 aRole;
  attribute vec4 aNet;
  attribute vec4 aCampus; // place, then what it is plus its brightness
  ${campusShared}
  ${swarmShared}
  uniform float uOver; // 1 when a lesson looks straight down on the swarm
  uniform float uAct, uSweep; // 0 the swarm, 1 the scan; how far down the light has come
  uniform float uLearn, uTalk, uAsk, uRound, uWrong, uGap; // in the ring; 0 models or 1 answers; the last scene; how far through a round; how wrong the teacher is; between bars
  uniform vec4 uBelief[${DRONES}], uTeacher;
  const vec3 CORE = vec3(0., 1.55, 0.);
  /** How far something of this drone's has come to the meeting point: out, a pause while it is averaged, and back. */
  float tripAt(float late) { return smoothstep(.1, .4, uRound - late) - smoothstep(.62, .92, uRound - late); }
  vec3 underAt(int i) { return uDrone[i].xyz - vec3(0., .78 * uBank[i].w / .6, 0.); }
  uniform int uView; // the place the drone is scanning from
  uniform float uSeen[${SCAN.views}];
  const ivec2 HEARS[${HEARS.length}] = ivec2[${HEARS.length}](${HEARS.map(([a, b]) => `ivec2(${a}, ${b})`).join(', ')});
  float hill(vec2 p) {
    float ridge = 1. - abs(sin(p.x * .42 + 1.) * cos(p.y * .37 + .6) + .45 * sin(p.x * .9 - p.y * .7));
    return (ridge * 2.1 + .16 * sin(p.x * 2.9 + p.y * 2.3)) * smoothstep(2.6, 10., length(p)) - .02;
  }
  uniform float uFlash, uReach;
  uniform float uFrom; // the branch that leads to this world
  uniform float uWorld, uRoll, uSignal, uOpen;
  uniform vec2 uBlock; // the thing in the way: how far ahead, how visible
  const ivec2 LINK[${LINKS.length}] = ivec2[${LINKS.length}](${LINKS.map(([a, b]) => `ivec2(${part(a)}, ${part(b)})`).join(', ')});
  ${chipShared}
  uniform float uDpr, uGain, uScroll, uFocus, uFocusWorld;
  varying vec3 vColor;
  varying float vAlpha, vSoft;

  float lineY(float x) { return .07 * sin(x * 3.1 + .6) + .035 * sin(x * 7.3); }
  /** The same path as branchPoint() and branchDepth() in geometry.ts. b is u, reach, height, depth. */
  vec3 branchAt(vec4 b, float s) {
    float y = lineY(b.x);
    return vec3(b.x + b.y * s, y + (lineY(b.x + b.y * s) - y) * (1. - min(1., s * 3.)) + (b.z - y) * pow(s, 1.75), b.w * pow(s, 1.5));
  }
  vec4 branch(float k) {
    ${BRANCHES.map((b, i) => `${i < TURN - 1 ? `if (k < ${i + 1}.5) ` : ''}return vec4(${[b.u, b.reach, b.height, b.depth].map(num).join(', ')});`).join('\n    ')}
  }

  float roll(float seed) { return fract(sin(aInfo.z * seed + seed) * 43758.5453); } // an independent random number per particle

  void main() {
    float kind = aInfo.x, s = aInfo.y, rnd = aInfo.z;
    bool isLine = kind < .5, isField = kind > ${KIND.field}. - .5, isDust = kind > ${KIND.dust}. - .5 && !isField, isTwig = kind > ${TURN}. + .5 && kind < ${KIND.dust}. - .5;
    bool isBranch = kind > .5 && kind < ${TURN}. + .5;
    float lit = isBranch ? uLit[int(kind - .5)] : 0.;
    float hover = isBranch ? uHover[int(kind - .5)] : 0.;
    float crest = 0., pulse = 0., grit = 0., dice = fract(rnd * 13.1), puff = 0.;

    bool isPath = isLine || isBranch;
    bool isSkin = isPath && (isLine ? dice > .3 && dice < .82 : dice > .35 && dice < .7);
    bool isCloud = isPath && !isSkin && dice > (isLine ? .13 : .7);

    // Home. Everything is placed around the middle of the stage, then turned as one object.
    vec3 h = vec3(position.x * uSpan, position.y * uAmp, position.z * uDepth);
    if (isDust) {
      h.y = position.y * 2.6 + uScroll * (.15 + rnd * .3) - uHomeAt.y;
      h.z = position.z;
      h.xy += vec2(sin(uTime * .07 + rnd * 40.), cos(uTime * .05 + rnd * 70.)) * .25;
      float back = uUp * 1.5708; h.xy = mat2(cos(back), sin(back), -sin(back), cos(back)) * h.xy; // only the line turns
    } else if (isField) {
      h.x = position.x * (uSpan * 1.25 - position.z * .75);
      h.z = position.z;
      crest = sin(h.x * .55 + uTime * .35) * cos(h.z * .5 - uTime * .45) + .45 * sin(h.x * 1.3 - h.z * .8 + uTime * .6);
      h.y = -uAmp * .98 + crest * .4 * smoothstep(0., -5., h.z);
    } else if (isTwig) {
      float a = aRope.x + s * 9. + uTime * .8;
      h = stage(position) + vec3(cos(a) * .4, cos(a), sin(a)) * aRope.y;
      h += vec3(1., sign(position.y), 0.) * .05 * max(0., s - .8) * (1. + sin(uTime * .9 + rnd * 40.));
    } else if (isCloud) {
      // Spirals: three streams of cloud around the core, drifting along their own coil
      float flow = fract(rnd * 57.3 + uTime * .035) - .5;
      float x = position.x + (isLine ? flow * .12 : 0.);
      vec4 b = isLine ? vec4(0.) : branch(kind);
      vec3 path = isLine ? vec3(x, lineY(x), 0.) : position;
      vec3 t = isLine ? vec3(uSpan, 0., 0.) : (branchAt(b, s + .01) - branchAt(b, s - .01 * step(.01, s))) * vec3(uSpan, uAmp, uDepth);
      vec3 n = normalize(cross(vec3(0., 0., 1.), t)), e = cross(normalize(t), n);
      float turn = floor(roll(31.7) * 3.) * 2.0944 + x * (isLine ? 26. : 34.) * windAt() - uTime * .7;
      float glow = pulseAt(x);
      float coil = .215 * uFine * mix(.72, 1., uDepth) * (isLine ? 1. + .16 * sin(x * 5. - uTime * .7) - glow * .3 : .95 * min(1., s * 4.) * (1. - s * .5) * (1. + hover * (.5 + 2.2 * s)));
      // Billows: the stream swells and thins as it goes, thick in the middle and wispy outside
      float billow = .5 + .5 * sin(x * 41. - uTime * .9 + turn * .5) * sin(x * 17. + uTime * .4);
      float far = pow(roll(71.3), 2.2);
      float a = rnd * 211. + uTime * (.3 + rnd * .5);
      float spread = uFine * far * (.05 + .11 * billow + .05 * hover) * (isLine ? 1. : .8);
      h = stage(path) + (cos(turn) * n + sin(turn) * e) * coil + vec3(sin(a * 1.7) * .9, cos(a), sin(a)) * spread;
      puff = step(.8, roll(7.7)) * (4. + 8. * billow); // a few big soft ones make it read as cloud
      pulse = (.3 + .4 * billow + glow * .9 + hover * .35) * (1. - far * .6) * (.6 + .4 * sin(turn)) * (1. + step(.1, puff) * 1.2) * (isLine ? 2.4 : .75);
    } else if (isSkin) {
      // Skin: a shell of grains that holds the shape of the core, loose at the edge, and now and then lifting off
      float drift = fract(rnd * 57.3 + uTime * (.05 + .07 * fract(rnd * 91.7)));
      float off = pow(drift, 3.5) * (.12 + .3 * roll(43.3)) * (isLine ? 1. : .6) + hover * fract(rnd * 7.7 + uTime * .8) * (.1 + .5 * s);
      float a = aRope.x + rnd * 40. + drift * 1.5;
      float taper = isLine ? 1. : .8 * (1. - .75 * s * s);
      h = stage(position + vec3(drift * .09 - .03, 0., 0.)) + vec3(0., cos(a), sin(a)) * ((isLine ? .1 : .058) * taper * pow(roll(39.1), .7) + uFine * .11 * taper * pow(roll(77.7), 3.) + off * uFine);
      grit = .5 + .5 * cos(a - .5); // lit from above, so the shell still reads as round
      pulse = (isLine ? 2.3 : 1.3) * (.13 + .5 * grit * grit + pulseAt(position.x) * .5) * (.55 + .45 * sin(uTime * (1. + 2. * dice) + rnd * 90.)) * (1. - pow(drift, 3.)) * (1. - off) + hover * .25;
    } else {
      // Pulses: comets that run along the line and off into the branches. Tight at the head, loose behind.
      float d = pow(fract(rnd * 71.3), 1.5) * .42;
      float x = mod(headAt() + floor(fract(rnd * 31.7) * 4.) * GAP, GAP * 4.) - GAP * 2. - d;
      vec4 b = isLine ? vec4(0.) : branch(kind);
      float at = isLine ? 0. : (x - b.x) / b.y;
      vec3 path = isLine ? vec3(x, lineY(x), 0.) : branchAt(b, clamp(at, 0., 1.));
      float angle = aRope.x + x * (isLine ? 26. : 34.) * windAt() + uTime * 1.6;
      float radius = .05 + (aRope.y * .9 + .1 * fract(rnd * 53.7)) * smoothstep(0., .22, d) * (isLine ? 1. : 1. - at * .5);
      h = stage(path) + vec3(0., cos(angle), sin(angle)) * radius;
      pulse = exp(-d * 6.) * smoothstep(0., .06, d) * step(0., at) * step(at, 1.) * step(dice, isLine ? .13 : .35);
      s = clamp(at, 0., 1.);
    }
    if (isDust || isField) { h = uTilt * h; h.xy += uHomeAt; }
    else h = settle(h, isLine ? .35 : s);

    // Silicon
    vec3 c; float run = 0., mindLight = 0.; vec3 mindColor = EMBER;
    if (uWorld > 3.5) {
      float what = floor(aCampus.w), bright = fract(aCampus.w);
      c = campusAt(aCampus.xyz, 1. - uStraight);
      float blink = .6 + .4 * sin(uTime * (1. + 2. * dice) + rnd * 90.);
      if (what < ${GRAIN.window}. + .5) { // the skin of the buildings, with a few grains always rising off it
        float up = fract(rnd * 57.3 + uTime * .1) * step(dice, .07);
        c += vec3(sin(rnd * 90. + uTime * .6) * .25, .9, cos(rnd * 70. + uTime * .5) * .25) * up * up;
        mindColor = what < .5 ? BONE : AMBER;
        mindLight = bright * blink * (1. - up) * (what < .5 ? .62 : .8);
      } else if (what < ${GRAIN.leaf}. + .5) {
        c += vec3(sin(uTime * .9 + c.x * 3.), 0., cos(uTime * .8 + c.z * 3.)) * .018 * (1. + c.y);
        mindColor = mix(EMBER, AMBER, dice);
        mindLight = bright * 1.1;
      } else if (what < ${GRAIN.ground}. + .5) {
        float away = distance(c.xz, vec2(${num(GLOBE_AT[0])}, ${num(GLOBE_AT[2])}));
        float wave = pow(max(0., 1. - fract(away * .16 - uTime * .12) * 3.), 3.); // rings running out from the globe
        mindColor = mix(EMBER, BONE, clamp(bright * .6 + wave * .5, 0., 1.));
        mindLight = (bright + wave * .5) * exp(-dot(c.xz, c.xz) * .02);
      } else {
        c += vec3(sin(uTime * .1 + rnd * 40.), cos(uTime * .08 + rnd * 70.), 0.) * .4;
        mindLight = .15;
      }
    } else if (uWorld > 2.5) {
      if (aRole.x > ${ROLE.drone}. - .5 && aRole.x < ${ROLE.drone}. + .5) { // the skin of the drones, with a few grains blown off
        int i = int(aRole.y + .5);
        float off = fract(rnd * 57.3 + uTime * .5) * step(dice, .1);
        c = droneAt(whirl(aSwarm.xyz, aSwarm.w, aRole.y), i) + vec3(sin(rnd * 90.) * .25, -.7, cos(rnd * 70.) * .25) * off * off * uBank[i].w;
        mindColor = mix(BONE, AMBER, rnd * .7);
        mindLight = (.42 + .3 * sin(uTime * (1. + 2. * dice) + rnd * 90.)) * (1. - off) + uBank[i].z * .15;
        mindColor = mix(mindColor, EMBER, uSick[i] * .8);
      } else if (aRole.x < ${ROLE.land}. + .5) { // the land, as rings of returns. A point leaves it when the light finds it on the chair
        float wide = mix(.25, 1., smoothstep(0., .8, uStraight));
        vec2 g = aSwarm.x * vec2(cos(aSwarm.y), sin(aSwarm.y)) * wide;
        float up = hill(g);
        c = vec3(g.x, up * smoothstep(.1, 1., uStraight), g.y);
        float wave = pow(max(0., 1. - fract(aSwarm.x * .055 - uTime * .13) * 3.2), 3.); // a sweep running outwards
        float high = smoothstep(.1, 2.2, up);
        mindColor = mix(mix(EMBER, AMBER, high), BONE, clamp(high * .35 + wave * .5, 0., .8));
        mindLight = (.3 + .75 * high + 1.5 * wave) * exp(-aSwarm.x * .03) * mix(1., .6, max(uAct, uLearn)) * (.7 + .3 * dice);
        if (aRole.x < .5) {
          int mask = int(aSwarm.z + .5);
          float best = 0.;
          for (int k = 0; k < ${SCAN.views}; k++) if (((mask >> k) & 1) == 1) best = max(best, uSeen[k]);
          float due = clamp(1. - aChair.y / 2.9, 0., 1.) * .85 + rnd * .05;
          float back = best * 1.1 - due;
          float e = smoothstep(0., .12, back) * step(.001, best) * smoothstep(rnd * .5, rnd * .5 + .5, uAct);
          vec3 hit = vec3(aChair.x, mix(aChair.y, (floor(aChair.y / .055) + .5) * .055, .85), aChair.z); // returns come in lines
          c = mix(c, hit, e) + vec3(0., 1.2, 0.) * sin(e * 3.14159) * (1. - hit.y * .3);
          float fresh = exp(-max(back, 0.) * 7.) + .5 * exp(-abs(due - uSweep) * 30.) * uAct;
          mindColor = mix(mindColor, mix(mix(EMBER, AMBER, smoothstep(.1, 1.6, hit.y)), BONE, clamp(fresh, 0., .8)), e);
          mindLight = mix(mindLight, .72 + 1. * fresh, e);
          // Later the same points become the drones' models, and the answer they agree on
          int who = int(aNet.w);
          float learn = smoothstep(rnd * .5, rnd * .5 + .5, uLearn) * (1. - uAsk);
          if (who == ${CORE}) {
            float tall = uTeacher[int(aNet.x + .5)];
            vec3 bar = CORE + vec3((aNet.x - 1.5) * uGap + aNet.z * uGap * .3, -.75 + aNet.y * tall * 1.9, (rnd - .5) * .16);
            learn *= uTalk;
            c = mix(c, bar, learn);
            mindColor = mix(mindColor, mix(mix(AMBER, BONE, smoothstep(.3, .7, tall)), EMBER, uWrong), learn);
            mindLight = mix(mindLight, (.3 + .9 * tall) * (1. + .5 * smoothstep(.85, 1., aNet.y) + .6 * exp(-abs(uRound - .5) * 14.)), learn);
          } else {
            float kind = who % 3 == 0 ? ${num(KINDS[0])} : who % 3 == 1 ? ${num(KINDS[1])} : ${num(KINDS[2])}, layer = floor(fract(aNet.w) * 10. + .5);
            float trip = tripAt(dice * .02) * (1. - uTalk);
            vec3 home = underAt(who);
            vec3 body = spun(aNet.xyz, uTime * .35 + float(who) * .7) * mix(1., kind, uTalk) * uBank[who].w / .6;
            body = mix(body, spun(aNet.xyz, uTime * .35) * 1.7, trip); // they line up exactly as they merge
            vec3 place = mix(home, CORE, trip) + vec3(0., .5, 0.) * sin(trip * 3.14159);
            float train = 1. - smoothstep(.0, .14, uRound);
            float fire = pow(max(0., 1. - abs(fract(uTime * .5 + rnd * .1) * 5. - .5 - layer) * 1.4), 2.); // a thought running through the layers
            float merged = exp(-abs(uRound - .5) * 12.) * (1. - uTalk);
            vec3 mine = mix(mix(EMBER, AMBER, .35 + layer * .2), BONE, clamp(fire * .5 + merged * .6, 0., .9));
            mine = mix(mine, EMBER, max(uSick[who], uWrong * .8 * smoothstep(.6, 1., uRound)));
            float there = kind < .9 && layer > 2.5 ? 1. - uTalk : 1.; // the small model has fewer layers
            c = mix(c, place + body, learn);
            mindColor = mix(mindColor, mine, learn);
            mindLight = mix(mindLight, (.34 + .5 * fire + .5 * train) * mix(1., .4, trip) * there, learn);
          }
        }
      } else if (aRole.x < ${ROLE.beam}. + .5) {
        ivec2 pair = HEARS[int(aRole.y + .5)];
        float t = fract(rnd * 91.7), way = roll(5.3) < .5 ? 1. : -1.;
        vec3 from = uDrone[pair.x].xyz, to = uDrone[pair.y].xyz;
        c = mix(from, to, t) - vec3(0., .18, 0.) * sin(t * 3.14159) + (vec3(roll(3.1), roll(4.7), roll(6.1)) - .5) * .05;
        float glow = exp(-fract(way * t - uTime * .35 * way + aRole.y * .37) * 7.); // messages run both ways
        float said = (.16 + 1.1 * glow) * smoothstep(.6, 1., uStraight) * (1. - uOver);
        // The LiDAR: light goes out to the points it can see from here
        vec3 eye = uDrone[0].xyz - vec3(0., .1, 0.);
        float due = clamp(1. - aSwarm.y / 2.9, 0., 1.) * .85;
        float lit = (.12 + exp(-abs(due - uSweep) * 14.)) * float((int(aSwarm.w + .5) >> uView) & 1);
        float gone = fract(t + uTime * 1.7);
        c = mix(c, mix(eye, aSwarm.xyz, gone), uAct);
        mindColor = mix(mix(AMBER, BONE, glow), mix(AMBER, BONE, gone), uAct);
        mindLight = mix(said, lit * (1.1 + .6 * gone), uAct);
        // The ring: a thin beam from each drone to the middle, and its answer riding along it as four small bars
        int who = int(roll(8.3) * ${num(DRONES)});
        vec3 home = underAt(who);
        float trip = tripAt(0.), back = step(.5, uRound);
        int sort = int(roll(12.7) * 4.);
        float tall = mix(uBelief[who][sort], uTeacher[sort], back);
        vec3 ring; vec3 rc; float rl;
        if (roll(17.9) < .35) {
          ring = mix(home, CORE, t) + (vec3(roll(3.1), roll(4.7), roll(6.1)) - .5) * .03;
          rc = mix(AMBER, EMBER, max(uSick[who], uWrong * back));
          rl = mix(.1, .3, uTalk) + .5 * uTalk * exp(-abs(t - trip) * 9.);
        } else {
          ring = mix(home, CORE, trip) + vec3((float(sort) - 1.5) * .13 + (roll(3.1) - .5) * .09, .12 + roll(4.7) * tall * .62, (roll(6.1) - .5) * .06);
          rc = mix(mix(AMBER, BONE, tall), EMBER, mix(uSick[who], uWrong, back));
          rl = (.3 + 1.1 * tall) * uTalk * mix(.55, 1., smoothstep(0., .1, trip));
        }
        // The last scene: everyone still reaches for the one in the middle, but the line keeps breaking
        vec3 last = mix(uDrone[who].xyz, uDrone[0].xyz, t);
        float broken = step(.55, fract(sin(floor(uTime * 1.3 + float(who) * 3.7) + float(who) * 7.1) * 437.5)) * smoothstep(.0, .1, t) * smoothstep(.95, .6, t);
        ring = mix(ring, last, uAsk); rc = mix(rc, BONE, uAsk * .4); rl = mix(rl, .3 * broken, uAsk);
        c = mix(c, ring, uLearn); mindColor = mix(mindColor, rc, uLearn); mindLight = mix(mindLight, rl, uLearn);
      } else {
        c = aSwarm.xyz + vec3(sin(uTime * .1 + rnd * 40.), cos(uTime * .08 + rnd * 70.), 0.) * .5;
        mindLight = .15;
      }
    } else if (uWorld > 1.5) {
      if (aOf.x < ${THINGS}. - .5) { // edges of the phone and the cards, and the letters. A forgotten word leaves as dust
        int i = int(aOf.x + .5);
        float kept = uState[i].x, lost = smoothstep(kept - .05, kept + .3, fract(rnd * 57.3));
        if (i == 0) lost = 0.;
        c = thingAt(aApp, i);
        float up = lost * (.3 + .7 * fract(rnd * 31.7 + uTime * .12));
        c += vec3(sin(rnd * 90. + uTime * .5) * .35, .55, cos(rnd * 70. + uTime * .4) * .35) * up * up;
        float rise = fract(rnd * 57.3 + uTime * .13) * step(dice, .08);
        c += vec3(sin(rnd * 90. + uTime * .6) * .3, .8, .2) * rise * rise;
        mindColor = i == 0 ? mix(EMBER, BONE, rnd) : mix(BONE, EMBER, lost);
        mindLight = aOf.y * (.4 + .35 * sin(uTime * (1. + 2. * dice) + rnd * 90.)) * (1. - rise) * (i == 0 ? 1. : mix(.45, .5, lost)) + (i == 0 ? uFlash * .8 : 0.);
      } else if (aOf.x < ${APP.ring}. + .5) { // the orbits: the further out, the longer until the word comes back
        float orbit[${ORBITS.length}] = float[${ORBITS.length}](${ORBITS.map(num).join(', ')});
        float a = aApp.y + uTime * .05;
        float R = (orbit[int(aApp.x + .5)] + aApp.z) * uReach;
        c = vec3(cos(a) * R, -sin(a) * R * .52, sin(a) * R * .8);
        mindColor = mix(AMBER, EMBER, aApp.x * .25);
        mindLight = .5 * (.55 + .45 * sin(a * 3. + uTime * .4 + aApp.x * 2.));
      } else if (aOf.x < ${APP.spark}. + .5) { // sparks off the phone when a word comes back
        float t = 1. - uFlash;
        c = uThing[0].xyz + vec3(cos(aApp.x), sin(aApp.x) * 1.7, aApp.z * .8) * (.6 + t * (.5 + aApp.y * 1.6));
        mindColor = mix(AMBER, BONE, aApp.y);
        mindLight = uFlash * uFlash * 1.1;
      } else {
        c = aApp + vec3(sin(uTime * .1 + rnd * 40.), cos(uTime * .08 + rnd * 70.), 0.) * .4;
        mindLight = .16;
      }
    } else if (uWorld < .5) {
      c = chipAt(aSilicon, aChip.z);
      run = runAt(aChip.x, aSilicon.xy);
      c.z += run * .07;
    } else if (aBit.x < ${EXTRA.block}. - .5) { // the skin of the chair, with a few grains always rising off it
      int i = int(aBit.x + .5);
      c = chairAt(aChair, i);
      float up = fract(rnd * 57.3 + uTime * .13) * step(dice, .12);
      c += vec3(sin(rnd * 90. + uTime * .6) * .3, .8, cos(rnd * 70. + uTime * .5) * .3) * up * up;
      mindColor = aBit.y < .5 ? BONE : aBit.y < 1.5 ? mix(EMBER, AMBER, rnd * .6) : AMBER;
      mindLight = (aBit.y < .5 ? .34 : .5) * (.6 + .4 * sin(uTime * (1. + 2. * dice) + rnd * 90.)) * (1. - up);
      mindLight += uHeat[i] * .5;
      mindColor = mix(mindColor, BONE, min(uHeat[i] * .5, .6));
    } else if (aBit.x < ${EXTRA.link}. - .5) {
      c = aChair + vec3(0., 0., uBlock.x) + vec3(sin(rnd * 90. + uTime), cos(rnd * 70. + uTime), 0.) * (.012 + .5 * pow(1. - uBlock.y, 2.));
      mindColor = mix(EMBER, BONE, uHeat[${part('camera')}] * .5);
      mindLight = uBlock.y * (.9 + uHeat[${part('camera')}]);
    } else if (aBit.x < ${EXTRA.ground}. - .5) { // the signal: camera, phone, ESP32, motors
      int k = int(aBit.y + .5);
      vec3 from = chairAt(PIVOT[LINK[k].x], LINK[k].x), to = chairAt(PIVOT[LINK[k].y], LINK[k].y);
      float t = aChair.x, arc = sin(t * 3.14159);
      c = mix(from, to, t) + vec3(sign(to.x - from.x + .01) * .15, .3, .25) * arc * distance(from, to) * .8;
      float back = uSignal - min(float(k), 2.) - t;
      float glow = back < 0. ? 0. : exp(-back * 5.);
      c += vec3(cos(aChair.y + uTime), sin(aChair.y + uTime), cos(aChair.y * 2.)) * aChair.z * (.03 + .1 * glow);
      mindColor = mix(AMBER, BONE, glow);
      mindLight = (.3 * uOpen + 1.8 * glow) * mix(.6, 1., uOpen);
    } else if (aBit.x < ${EXTRA.air}. - .5) {
      c = vec3(aChair.x, -.02, mod(aChair.z - uRoll * .95, ${num(ROW * ROWS)}) - ${num((ROW * ROWS) / 2)});
      mindLight = .5 * exp(-dot(c.xz, c.xz) * .045);
      mindColor = mix(EMBER, BONE, exp(-dot(c.xz, c.xz) * .3) * .4);
    } else {
      c = aChair + vec3(sin(uTime * .1 + rnd * 40.), cos(uTime * .08 + rnd * 70.), 0.) * .4;
      mindLight = .14;
    }
    c = uSpin * c;

    // The timeline, the ride and the chip each have their own camera. Dots cross between the views, so
    // the next place always assembles straight ahead of the viewer.
    float lead = abs(kind - uFrom) < .5 ? 0. : rnd * .35;
    float m = smoothstep(lead, lead + .65, uMorph);
    float burst = sin(m * 3.14159);
    float r = smoothstep(rnd * .4, rnd * .4 + .6, uRide);
    vec4 mv = mix(mix(uViewHome * vec4(h, 1.), uViewTrack * vec4(aTrack, 1.), r), uViewWorld * vec4(c, 1.), m);
    mv.xyz += vec3(sin(rnd * 91.), cos(rnd * 57.), sin(rnd * 33.)) * burst * .55;
    gl_Position = projectionMatrix * mv;

    // Home light
    float born = smoothstep(aInfo.w, aInfo.w + .03, uGrow);
    float front = born * (1. - smoothstep(aInfo.w + .03, aInfo.w + .16, uGrow));
    vec3 hc; float ha;
    if (isLine || isBranch) { hc = isCloud ? mix(mix(EMBER, AMBER, .35 + .65 * fract(rnd * 19.3)), BONE, clamp(pulse * .3 - .55, 0., .5)) : mix(isLine ? (isSkin ? mix(vec3(.8, .42, .2), BONE, smoothstep(.1, .75, grit)) : BONE) : AMBER, vec3(1.), min(pulse, 1.) * .3); ha = pulse * .95; }
    else if (isTwig) { hc = mix(EMBER, BONE, dice * .6); ha = (.3 + .7 * pulseAt(position.x)) * smoothstep(1.35, .7, s) * smoothstep(.05, .4, s); }
    else if (isField) {
      float light = smoothstep(.1, 1.3, crest);
      hc = mix(EMBER, BONE, light * .5); ha = (.12 + .42 * light) * smoothstep(-16., -9., position.z);
      float spill = pulseAt(h.x / uSpan) * exp(position.z * .28); // the pulses light the ground as they pass
      hc = mix(hc, AMBER, spill); ha += spill * .9;
    }
    else { hc = mix(EMBER, BONE, rnd); ha = (.1 + .22 * rnd * rnd) * step(dice, .5); }
    ha = (ha + front * .5 * step(dice, .15)) * born;
    if (isField) ha *= 1. - uUp;
    else if (!isDust) ha *= endAt((h.y - uHomeAt.y) / uSpan);

    // Ride light: fades into the distance, with pulses racing ahead of you
    float far = -mv.z;
    vec3 rc = aRope.z < .5 ? BONE : aRope.z < 1.5 ? EMBER : AMBER;
    float chase = chaseAt(aTrack.z); // the track itself is solid, so its particles only show inside a pulse
    float ra = aRope.w * (isField || isDust ? .7 * step(dice, .5) : chase * 1.6) * exp(-max(far, 0.) * .022);
    hc = mix(hc, rc, r); ha = mix(ha, ra, r);

    // Silicon light
    float near = exp(-dot(uPointer.xy - c.xy, uPointer.xy - c.xy) * 1.1) * uPointer.z;
    float real = smoothstep(.2, .4, aChip.y);
    vec3 cc = mix(EMBER, AMBER, clamp(aChip.z * .8 + run + near, 0., 1.));
    cc = mix(cc, BONE, clamp(near * .7 + run * .5, 0., .85));
    float ca = aChip.y * (.42 + (run * .9 + near * .9) * mix(.25, 1., real));

    if (uWorld > .5) { cc = mindColor; ca = mindLight * (1. + near * .7); }
    vColor = mix(hc, cc, m);
    vAlpha = mix(ha, ca, m) * uGain * (1. + burst * .9);

    // Lens blur: out of focus dots grow and fade
    float depth = -mv.z;
    float blur = abs(depth - mix(uFocus, uFocusWorld, m)) * mix(.34 * (1. - r), (uWorld < .5 ? .75 : .22), m);
    float size = (isDust ? 1.6 : 1.4) * (10. / max(depth, 1.)) * .85 * mix(1., .8, r * (1. - m)) + rnd * .4 + r * (1. - m) * .5;
    float wide = size + min(blur, 9.) + puff * (1. - r) * (1. - m);
    vAlpha *= pow(size / wide, 1.35) * smoothstep(.3, mix(1.6, .9, r), depth);
    vSoft = clamp(blur * .25, 0., 1.);
    gl_PointSize = min(wide, 26.) * uDpr * 1.5;
    if (vAlpha < .004) gl_Position = vec4(2., 2., 2., 1.);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha, vSoft;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float a = mix(exp(-d * d * 4.5), .55, vSoft) * smoothstep(1., .75, d) * vAlpha;
    gl_FragColor = vec4(vColor * a, a); // premultiplied, so the CSS background shows through
  }
`;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Builds the scene without holding up the page: the numbers come from a worker, and the shaders compile in parallel. */
export async function createScene(canvas: HTMLCanvasElement, small: boolean, level: number) {
  const words = drawWords();
  const scene = assemble(canvas, small, level, words, await buildAway({ count: levels(small)[level].dots, fine: !small && level > 1, ink: words.ink }));
  await scene.warm();
  return scene;
}

function assemble(canvas: HTMLCanvasElement, small: boolean, level: number, words: ReturnType<typeof drawWords>, built: Built) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  let spec = levels(small)[level];
  let dpr = sharp(spec, devicePixelRatio);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const data = built.data;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.home, 3));
  geometry.setAttribute('aSilicon', new BufferAttribute(data.silicon, 3));
  geometry.setAttribute('aInfo', new BufferAttribute(data.info, 4));
  geometry.setAttribute('aChip', new BufferAttribute(data.chip, 3));
  geometry.setAttribute('aTrack', new BufferAttribute(data.track, 3));
  geometry.setAttribute('aRope', new BufferAttribute(data.rope, 4));
  const mind = built.mind;
  geometry.setAttribute('aChair', new BufferAttribute(mind.chair, 3));
  geometry.setAttribute('aBit', new BufferAttribute(mind.bit, 2));

  const swarm = built.swarm;
  geometry.setAttribute('aSwarm', new BufferAttribute(swarm.spot, 4));
  geometry.setAttribute('aRole', new BufferAttribute(swarm.role, 2));
  geometry.setAttribute('aNet', new BufferAttribute(swarm.net, 4));

  geometry.setAttribute('aCampus', new BufferAttribute(built.grains.campus, 4));

  const lexis = built.app;
  geometry.setAttribute('aApp', new BufferAttribute(lexis.app, 3));
  geometry.setAttribute('aOf', new BufferAttribute(lexis.of, 2));
  const dark: Texture = new DataTexture(new Uint8Array([17, 24, 20, 255]), 1, 1);
  dark.needsUpdate = true;

  let gain = gainOf(spec.dots, small);
  const u = {
    uTime: { value: 0 }, uMorph: { value: 0 }, uGrow: { value: 0 }, uStraight: { value: 0 },
    uSpan: { value: 6 }, uAmp: { value: 1.4 }, uDpr: { value: dpr }, uGain: { value: gain },
    uSpark: { value: 0 }, uScroll: { value: 0 }, uFocus: { value: 10 }, uFocusWorld: { value: 8 }, uRide: { value: 0 },
    uViewHome: { value: new Matrix4() }, uViewTrack: { value: new Matrix4() }, uViewWorld: { value: new Matrix4() }, uDepth: { value: 1 }, uUp: { value: 0 }, uFine: { value: 1 },
    uTilt: { value: new Matrix3() }, uSpin: { value: new Matrix3() },
    uHomeAt: { value: new Vector2() }, uPointer: { value: new Vector3() },
    uHover: { value: BRANCHES.map(() => 0) }, uLit: { value: BRANCHES.map(() => 0) }, uFrom: { value: TURN }, uPixel: { value: 0.001 },
    uWorld: { value: 0 }, uFlash: { value: 0 }, uReach: { value: 1 }, uSwap: { value: 1 },
    uThing: { value: Array.from({ length: THINGS }, () => new Vector4()) }, uState: { value: Array.from({ length: THINGS }, () => new Vector2(1, 1)) },
    uWords: { value: null as Texture | null }, uScreenA: { value: dark }, uScreenB: { value: dark }, uRoll: { value: 0 }, uSignal: { value: -1 }, uOpen: { value: 0 }, uBlock: { value: new Vector2() },
    uPart: { value: PARTS.map(() => new Vector4()) }, uHeat: { value: PARTS.map(() => 0) },
    uOver: { value: 0 }, uAct: { value: 0 }, uSweep: { value: 0 }, uView: { value: 0 }, uSeen: { value: Array.from({ length: SCAN.views }, () => 0) },
    uLearn: { value: 0 }, uTalk: { value: 0 }, uAsk: { value: 0 }, uRound: { value: 1 }, uWrong: { value: 0 }, uGap: { value: 0.42 },
    uBelief: { value: FORMATION.map((_, i) => new Vector4(...belief(i, false))) }, uTeacher: { value: new Vector4(0.6, 0.2, 0.11, 0.09) }, uSick: { value: FORMATION.map(() => 0) },
    uDrone: { value: FORMATION.map((p) => new Vector4(p[0], p[1] - 4, p[2], 0)) }, uBank: { value: FORMATION.map(() => new Vector4(0, 0, 0, 0.5)) },
  };

  const solidData = built.solid;
  const solidShape = new BufferGeometry();
  for (const [name, size] of [['At', 3], ['Dir', 3], ['Coil', 4], ['Way', 4], ['Ride', 3], ['RideNormal', 3], ['Round', 2]] as const) {
    const key = (name[0].toLowerCase() + name.slice(1)) as keyof typeof solidData;
    solidShape.setAttribute(`a${name}`, new BufferAttribute(solidData[key], size));
  }
  solidShape.setIndex(new BufferAttribute(solidData.index, 1));
  const solid = new Mesh(solidShape, new ShaderMaterial({
    uniforms: u, vertexShader: solidVertex, fragmentShader: solidFragment, side: DoubleSide, transparent: true, depthWrite: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  }));
  solid.frustumCulled = false;
  const chipData = built.chip;
  const chipShape = new BufferGeometry();
  chipShape.setAttribute('aSpot', new BufferAttribute(chipData.spot, 3));
  chipShape.setAttribute('aFace', new BufferAttribute(chipData.face, 3));
  chipShape.setAttribute('aPart', new BufferAttribute(chipData.info, 3));
  chipShape.setIndex(new BufferAttribute(chipData.index, 1));
  const chip = new Mesh(chipShape, new ShaderMaterial({
    uniforms: u, vertexShader: chipVertex, fragmentShader: chipFragment, side: DoubleSide, transparent: true, depthWrite: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  }));
  chip.frustumCulled = false;
  chip.renderOrder = -1;
  const chairData = built.chair;
  const chairShape = new BufferGeometry();
  chairShape.setAttribute('aSpot', new BufferAttribute(chairData.spot, 3));
  chairShape.setAttribute('aFace', new BufferAttribute(chairData.face, 3));
  chairShape.setAttribute('aBit', new BufferAttribute(chairData.bit, 4));
  chairShape.setIndex(new BufferAttribute(chairData.index, 1));
  const chair = new Mesh(chairShape, new ShaderMaterial({
    uniforms: u, vertexShader: chairVertex, fragmentShader: chairFragment, side: DoubleSide,
  }));
  chair.frustumCulled = false;
  chair.renderOrder = -1;
  u.uWords.value = new CanvasTexture(words.sheet);
  u.uWords.value.anisotropy = 4;
  const lexisData = built.lexis;
  const lexisShape = new BufferGeometry();
  lexisShape.setAttribute('aSpot', new BufferAttribute(lexisData.spot, 3));
  lexisShape.setAttribute('aFace', new BufferAttribute(lexisData.face, 3));
  lexisShape.setAttribute('aBit', new BufferAttribute(lexisData.bit, 4));
  lexisShape.setIndex(new BufferAttribute(lexisData.index, 1));
  const phone = new Mesh(lexisShape, new ShaderMaterial({
    uniforms: u, vertexShader: lexisVertex, fragmentShader: lexisFragment, side: DoubleSide,
  }));
  phone.frustumCulled = false;
  phone.renderOrder = -1;
  const droneData = built.drone;
  const droneShape = new InstancedBufferGeometry();
  droneShape.instanceCount = DRONES;
  droneShape.setAttribute('aSpot', new BufferAttribute(droneData.spot, 3));
  droneShape.setAttribute('aFace', new BufferAttribute(droneData.face, 3));
  droneShape.setAttribute('aBit', new BufferAttribute(droneData.bit, 4));
  droneShape.setAttribute('aWho', new InstancedBufferAttribute(new Float32Array(FORMATION.map((_, i) => i)), 1));
  droneShape.setIndex(new BufferAttribute(droneData.index, 1));
  const drones = new Mesh(droneShape, new ShaderMaterial({
    uniforms: u, vertexShader: droneVertex, fragmentShader: chairFragment, side: DoubleSide,
  }));
  drones.frustumCulled = false;
  drones.renderOrder = -1;
  const campusShape = new BufferGeometry();
  campusShape.setAttribute('aSpot', new BufferAttribute(built.campus.spot, 3));
  campusShape.setAttribute('aFace', new BufferAttribute(built.campus.face, 3));
  campusShape.setAttribute('aBit', new BufferAttribute(built.campus.bit, 4));
  campusShape.setIndex(new BufferAttribute(built.campus.index, 1));
  const campus = new Mesh(campusShape, new ShaderMaterial({
    uniforms: u, vertexShader: campusVertex, fragmentShader: campusFragment, side: DoubleSide,
  }));
  campus.frustumCulled = false;
  campus.renderOrder = -1;
  const glow = createGlow(renderer);
  solid.renderOrder = -1; // first, so it hides the particles behind it
  const points = new Points(geometry, new ShaderMaterial({
    uniforms: u, vertexShader, fragmentShader, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
  }));
  points.frustumCulled = false;
  const scene = new Scene();
  scene.add(solid, chip, chair, phone, drones, campus, points);
  const camera = new PerspectiveCamera(45, 1, 0.1, 60);
  const rideCamera = new PerspectiveCamera(45, 1, 0.1, 60);
  const worldCamera = new PerspectiveCamera(45, 1, 0.1, 60);

  let world: World = 'home';
  let progress = 0; // 0 home, 1 inside a world
  let crossTime = 1.8;
  let riding = false; // on the way out you ride the line; on the way back the dots just flow home
  let rush = 1;
  let onArrive = () => {};
  let growTime = 2.6;
  let started = false;
  let resting = false;
  let hovered = -1;
  let stage: HTMLElement | null = null;
  let box = { left: 0, top: 0, height: 0 };
  let labels: (HTMLElement | null)[] = [];
  const pointer = { x: 0, y: 0, on: 0 };
  const a = new Vector3(), middle = new Vector3();
  const home = () => middle.set(0, u.uHomeAt.value.y, 0);
  const unit = () => (2 * 10 * Math.tan((45 * Math.PI) / 360)) / innerHeight; // world units per CSS pixel at z = 0

  let glide = 0; // from one page with the line to another: it slides to its new place
  const was = { x: 0, y: 0, amp: 1, span: 1, up: 0 };
  let held = false; // the line stands where another page had drawn it, and waits for the timeline page
  let tall = false; // on an upright phone the timeline runs down the screen, with branches to both sides
  /** The part of a phone's screen that the page leaves for the 3D: above the words, or beside them. In CSS pixels. */
  const sky = { x: 0, y: 0, w: 1, h: 1 };
  function measureSky() {
    if (!onPhone()) return;
    const words = (document.querySelector('.scene > div') ?? document.querySelector('.world'))?.getBoundingClientRect(), top = document.querySelector<HTMLElement>('.bar')?.offsetHeight ?? 0;
    if (!words) Object.assign(sky, { x: 0, y: top, w: innerWidth, h: innerHeight - top });
    else if (flat()) Object.assign(sky, { x: 0, y: top, w: words.left, h: innerHeight - top });
    else Object.assign(sky, { x: 0, y: top, w: innerWidth, h: words.top + scrollY - top });
  }
  function measure() {
    if (!stage?.isConnected) return;
    const r = stage.getBoundingClientRect();
    const k = unit(), across = (innerWidth / 2) * k, down = (r.height / 2) * k;
    tall = upright() && !!labels[0];
    const g = ease(glide);
    u.uSpan.value = (tall ? down : across) * (1 - g) + was.span * g;
    u.uAmp.value = (tall ? across : down) * (1 - g) + was.amp * g;
    u.uUp.value = +tall * (1 - g) + was.up * g;
    u.uHomeAt.value.set(was.x * g, (innerHeight / 2 - (r.top + r.height / 2)) * k * (1 - g) + was.y * g);
    u.uScroll.value = scrollY * k;
    u.uDepth.value = onPhone() ? 0.45 : 1; // less swing on phones, so labels stay on screen
    u.uFine.value = onPhone() ? 0.55 : 1;
    box = r;
  }

  function resize() {
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    const over = Math.max(1, dpr / devicePixelRatio);
    glow.resize(canvas.width, canvas.height, over > 1 ? 0 : spec.samples, over);
    u.uDpr.value = dpr;
    camera.aspect = worldCamera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    worldCamera.updateProjectionMatrix();
    measure();
    measureSky();
    invalidate();
  }

  /** Turn the whole timeline, and the chip, with the pointer and a slow drift of their own. */
  let facing = 0; // how far the phone's world is turned
  const mirror = new Matrix4().makeScale(-1, 1, 1);
  const euler = new Euler(), matrix = new Matrix4(), quarter = new Matrix4(), lean = new Vector2();
  /** The visitor's own view of the campus: turned, tilted and zoomed from where the page puts it. `free` is 1 while they look around without the words. */
  const pose0 = () => ({ yaw: 0, pitch: 0, zoom: 1, at: new Vector3() });
  const view = { on: false, touched: false, free: 0, held: 0, pace: 3, now: pose0(), goal: pose0() };
  const tidy = () => {
    const { goal } = view;
    goal.pitch = clamp(goal.pitch, -0.34, 1.05); goal.zoom = clamp(goal.zoom, 0.14, 1.7);
    goal.at.set(clamp(goal.at.x, -7, 5), clamp(goal.at.y, 0, 2), clamp(goal.at.z, -6, 7));
    invalidate();
  };
  function turn(dt: number) {
    const t = u.uTime.value;
    const k = clamp(dt * 3);
    lean.x += (pointer.x * pointer.on - lean.x) * k;
    lean.y += (pointer.y * pointer.on - lean.y) * k;
    const open = (1 - clamp(u.uGrow.value)) ** 2; // the opening starts looking down the line, then swings round
    euler.set(0.1 - (tall ? lean.x : lean.y) * 0.13 + Math.sin(t * 0.23) * 0.03 + open * 0.25, (tall ? lean.y : lean.x) * 0.2 + Math.sin(t * 0.17) * 0.07 - open * 1.25, 0);
    matrix.makeRotationFromEuler(euler);
    if (u.uUp.value) matrix.premultiply(quarter.makeRotationZ((-Math.PI / 2) * u.uUp.value));
    u.uTilt.value.setFromMatrix4(matrix);
    const arriving = 1 - u.uStraight.value;
    if (u.uWorld.value === PLACE.app) {
      facing = -0.24 + lean.x * 0.4 + Math.sin(t * 0.21) * 0.1 - arriving * 1.5;
      euler.set(0.05 - lean.y * 0.14, facing, 0);
      u.uSpin.value.setFromMatrix4(matrix.makeRotationFromEuler(euler));
      return;
    }
    if (u.uWorld.value === PLACE.signal) {
      const act = u.uAct.value;
      const held = 1 - u.uOver.value; // a lesson's maps must stay under their drones
      euler.set((0.02 - lean.y * 0.06) * held, (lean.x * (0.14 + act * 0.3) + Math.sin(t * 0.13) * 0.06 + act * 0.5) * held - arriving * 0.8, 0);
      u.uSpin.value.setFromMatrix4(matrix.makeRotationFromEuler(euler));
      return;
    }
    if (u.uWorld.value === PLACE.aiub) {
      const { now, goal } = view, ease = clamp(dt * view.pace);
      now.at.lerp(goal.at, ease);
      now.yaw += (goal.yaw - now.yaw) * ease; now.pitch += (goal.pitch - now.pitch) * ease; now.zoom += (goal.zoom - now.zoom) * ease;
      view.free += (+view.on - view.free) * clamp(dt * 3);
      view.held += (+(view.on || view.touched) - view.held) * clamp(dt * 5);
      const own = 1 - view.held; // it stops swaying once someone else holds it
      euler.set(lean.y * -0.08 * own, (lean.x * 0.16 + Math.sin(t * 0.16) * 0.06) * own, 0);
      u.uSpin.value.setFromMatrix4(matrix.makeRotationFromEuler(euler));
      return;
    }
    if (u.uWorld.value === PLACE.mind) {
      euler.set(lean.y * -0.12, 0.62 + lean.x * 0.75 + Math.sin(t * 0.2) * 0.12 - arriving * 1.4, 0);
      u.uSpin.value.setFromMatrix4(matrix.makeRotationFromEuler(euler));
      return;
    }
    euler.set(-lean.y * 0.12, lean.x * 0.16, Math.sin(t * 0.13) * 0.16 + lean.x * 0.14 - arriving * 0.9);
    u.uSpin.value.setFromMatrix4(matrix.makeRotationFromEuler(euler));
  }

  /** Where a point of a branch is on the screen right now. */
  const spot = new Vector3();
  function onScreen(i: number, s: number) {
    const [x, y] = branchPoint(BRANCHES[i], s);
    return project(x, y, branchDepth(BRANCHES[i], s));
  }
  function project(x: number, y: number, z: number) {
    spot.set(x * u.uSpan.value, (y + Math.sin(x * 3 + u.uTime.value * 0.5) * 0.035) * u.uAmp.value, z * u.uDepth.value);
    spot.applyMatrix3(u.uTilt.value);
    spot.x += u.uHomeAt.value.x; spot.y += u.uHomeAt.value.y;
    spot.project(camera);
    return { x: ((spot.x + 1) / 2) * innerWidth, y: ((1 - spot.y) / 2) * innerHeight };
  }

  function placeLabels() {
    if (!stage?.isConnected || progress > 0.02) return;
    labels.forEach((el, i) => {
      if (!el) return;
      const at = onScreen(i, 1), top = Math.max(at.y - box.top, onPhone() ? 62 : 34); // the name stays inside the stage
      const left = tall ? clamp(at.x, 58, innerWidth - 58) : at.x; // under its tip, but never cut off at the edge
      el.style.transform = `translate(${(left - box.left).toFixed(1)}px, ${top.toFixed(1)}px)`;
    });
    stage.classList.toggle('grown', u.uGrow.value > 0.8);
  }

  // The chair drives until the camera sees something. The phone decides, the ESP32 passes it on, the motors stop.
  let apart = 1, open = false, focused = -1, clock = 0, speed = 0, told = '';
  let tell = (_: string) => {};
  let tags: { i: number; el: HTMLElement }[] = [];
  let pins: { at: [number, number, number]; el: HTMLElement }[] = [];
  const thinkers = [[part('camera')], [part('phone')], [part('esp32')], [part('motorL'), part('motorR')]];
  const SEEN = 5, STOPPED = 6.6, AGAIN = 9.6;
  function runChair(dt: number, calm: boolean) {
    if (u.uWorld.value !== PLACE.mind) return;
    const t = u.uTime.value;
    if (progress < 0.95) apart = 1; // it arrives in pieces
    else if (u.uStraight.value > 0.35) apart = clamp(apart + (open ? dt : -dt) / 2.6);
    const whole = apart === 0;
    if (!calm) clock += dt;
    if (!whole && apart < 1) clock = 0;
    const cycle = whole ? AGAIN : 4.6;
    if (clock > cycle) clock -= cycle;
    const goes = whole && clock < STOPPED && !calm;
    speed += (+goes - speed) * clamp(dt * (goes ? 1.6 : 10));
    u.uRoll.value += speed * dt * 1.9;
    const head = whole ? (clock - SEEN) * 1.9 : apart === 1 && open ? clock * 1.15 : -1;
    u.uSignal.value = head;
    u.uOpen.value = apart;
    u.uBlock.value.set(2.45 + Math.max(0, STOPPED - clock) * 1.8, whole ? smooth(2.6, 4.4, clock) * (1 - smooth(9, AGAIN, clock)) : 0);

    PARTS.forEach((p, i) => {
      const e = ease(clamp(apart * 1.8 - p.order * 0.8));
      const float = e * 0.035;
      const wheel = p.id.startsWith('wheel') ? 1 : p.id.startsWith('caster') ? 3.3 : 0;
      u.uPart.value[i].set(p.move[0] * e, p.move[1] * e + Math.sin(t * 0.9 + i * 1.7) * float, p.move[2] * e + Math.cos(t * 0.7 + i * 2.3) * float, p.turn * e + wheel * u.uRoll.value);
      const k = thinkers.findIndex((ids) => ids.includes(i));
      let heat = k >= 0 && head > k ? Math.exp((k - head) * (whole ? 0.55 : 1.6)) * (whole ? 1 - smooth(8.8, AGAIN, clock) : 1) : 0;
      if (k >= 0 && k === focused) heat = 0.9;
      u.uHeat.value[i] += (heat - u.uHeat.value[i]) * clamp(dt * 12);
    });
    const now = progress < 1 || (!whole && !open) ? 'Building' : !whole ? 'In pieces' : calm ? '' : clock < SEEN ? 'Driving' : clock < STOPPED ? 'Something ahead' : 'Stopped by the phone';
    if (now !== told) tell((told = now));
  }

  // Word cards. Each fades on its own orbit; before it is gone the phone brings it back. One waits in front for you.
  const cards = WORDS.map((_, i) => ({ rung: i % ORBITS.length, kept: 0.45 + ((i * 0.37) % 0.55), angle: i * 2.4, trip: -1, at: new Vector3(), size: 1 }));
  let asked = 0;
  const target = new Vector3();
  function runWords(dt: number, calm: boolean) {
    if (u.uWorld.value !== PLACE.app) return;
    const t = u.uTime.value, stacked = onPhone();
    const reach = (u.uReach.value = stacked ? 0.66 : 1);
    u.uFlash.value = Math.max(0, u.uFlash.value - dt * 1.1);
    u.uSwap.value = Math.min(1, u.uSwap.value + dt * 1.1);
    u.uThing.value[0].set(0, Math.sin(t * 0.7) * 0.05, 0, 0);
    const arrived = progress > 0.95 && u.uStraight.value > 0.5;
    cards.forEach((card, i) => {
      const mine = i === asked;
      card.angle += (dt * 0.42) / (1 + card.rung * 0.45);
      if (card.trip >= 0) {
        const before = card.trip;
        card.trip += dt / 1.7;
        if (before < 0.5 && card.trip >= 0.5) { card.kept = 1; u.uFlash.value = calm ? 0 : 1; } // through the phone
        if (card.trip >= 1) card.trip = -1;
      } else if (mine) card.kept = Math.min(1, card.kept + dt);
      else if (!calm && arrived) {
        card.kept -= dt / (16 + card.rung * 7);
        if (card.kept < 0.16) card.trip = 0;
      }
      const R = ORBITS[card.rung] * reach, a = card.angle;
      let size = stacked ? 0.6 : 0.72;
      if (!arrived || (card.trip >= 0 && card.trip < 0.5)) { target.set(0, 0, arrived ? 0.12 : -0.2); size = 0.12; }
      else if (mine) { if (stacked) target.set(0, -1.86, 0.5); else target.set(-1.55, 1.2, 1); size = 1; }
      else target.set(Math.cos(a) * R, -Math.sin(a) * R * 0.52 + Math.sin(t * 0.8 + i * 2) * 0.05, Math.sin(a) * R * 0.8);
      const k = calm ? 1 : 1 - Math.exp(-dt * (card.trip >= 0 ? 5.5 : 3));
      card.at.lerp(target, k);
      card.size += (size - card.size) * k;
      u.uThing.value[i + 1].set(card.at.x, card.at.y, card.at.z, -facing * 0.85);
      u.uState.value[i + 1].set(card.kept, card.size);
    });
  }

  // The swarm holds its places and makes way for the pointer. In the second scene the first drone flies round the chair,
  // and every place it passes adds what can be seen from there.
  const RING = 3, RING_Y = 1; // where the drones hang in a lesson
  const fly = FORMATION.map((p) => ({ at: new Vector3(p[0], p[1] - 4, p[2]), v: new Vector3() }));
  let pose = 0.3, chapter = 0, tale = 0, talk = 0, broken = 0, rule: Rule = 'everyone', verdict = '';
  let judge = (_: string) => {};
  let bars: HTMLElement[] = [];
  let bearing = 0.35, goal = 0.35, front = 0, counted = 0, reported = -1;
  let report = (_: number) => {};
  let lesson: { x: number; y: number; r: number } | null = null; // the middle and radius of the ring of drones, in CSS pixels
  let ring = { x: 0, y: 0, r: 1 };
  const push = new Vector3(), due = Array.from(swarm.seen, (_, i) => sweepAt(swarm.surface[i * 3 + 1]) * 0.85);
  function runSwarm(dt: number, calm: boolean) {
    if (u.uWorld.value !== PLACE.signal) return;
    const t = u.uTime.value, k = calm ? 1 : clamp(dt * 3.5);
    tale += (chapter - tale) * k;
    const over = (u.uOver.value += ((lesson ? 1 : 0) - u.uOver.value) * k);
    if (lesson) ring = lesson;
    const act = (u.uAct.value = tale < 1 ? tale : clamp(2 - tale));
    const learn = (u.uLearn.value = clamp(tale - 1)), ask = (u.uAsk.value = clamp(tale - 4));
    // Scene 3 sends models and scene 4 answers, unless the visitor picks. From scene 5 on it is always answers.
    const wanted = tale > 3.5 ? 1 : tale > 2.5 ? talk : 0;
    u.uTalk.value += (wanted - u.uTalk.value) * (calm ? 1 : clamp(dt * 2.5));
    const loops = tale > 2.5 && tale < 4.5;
    if (calm) u.uRound.value = pose; // one moment of a round
    else if (learn > 0.9) u.uRound.value = u.uRound.value >= 1 && loops ? 0 : Math.min(1, u.uRound.value + dt / 5.5);
    u.uGap.value = onPhone() ? 0.85 : Math.min(0.85, Math.max(0.5, (0.75 * innerHeight) / innerWidth));
    const ill = tale > 3.5 ? broken : 0;
    const answers = FORMATION.map((_, i) => belief(i, BREAKS.slice(0, ill).some((b) => b === i)));
    const taught = teach(answers, rule), says = CLASSES[taught.indexOf(Math.max(...taught))];
    answers.forEach((p, i) => {
      p.forEach((v, c) => u.uBelief.value[i].setComponent(c, u.uBelief.value[i].getComponent(c) + (v - u.uBelief.value[i].getComponent(c)) * k));
      const sick = p[0] < 0.5 ? 1 : i === 0 ? ask * 0.7 : 0;
      u.uSick.value[i] += (sick - u.uSick.value[i]) * k;
    });
    taught.forEach((v, c) => u.uTeacher.value.setComponent(c, u.uTeacher.value.getComponent(c) + (v - u.uTeacher.value.getComponent(c)) * k));
    u.uWrong.value += ((says === 'chair' ? 0 : 1) - u.uWrong.value) * k;
    if (says !== verdict) judge((verdict = says));
    const arrived = progress > 0.95 && u.uStraight.value > 0.4;
    bearing += clamp(goal - bearing, -dt * 1.5, dt * 1.5);
    const step = Math.min(dt, 0.05), narrow = onPhone();

    fly.forEach((d, i) => {
      const p = FORMATION[i], wander = calm ? 0 : 1;
      target.set(p[0] * (narrow ? 0.62 : 1), p[1] + (narrow ? 0.2 : 0), p[2]);
      target.x += Math.sin(t * 0.31 + i * 1.9) * 0.28 * wander;
      target.y += Math.sin(t * 0.47 + i * 2.7) * 0.2 * wander;
      target.z += Math.cos(t * 0.27 + i * 1.3) * 0.3 * wander;
      if (i === 0) { a.set(Math.cos(bearing) * SCAN.reach, SCAN.height + Math.sin(t * 1.1) * 0.04 * wander, Math.sin(bearing) * SCAN.reach); target.lerp(a, act); }
      else { target.x += act * (1.6 + target.x * 0.4); target.y += act * 1.1; target.z -= act * 5; } // the others wait further off
      if (learn) { // a ring around the meeting point, or around the one nobody is sure about
        const [x, z] = ringAt(i), bob = Math.sin(t * 0.6 + i * 2.1) * 0.06 * wander;
        a.set(x * (narrow ? 2.15 : 2.8), 3.15 + bob, z * 2.3);
        if (i === 0) a.lerp(spot.set(0, 2.35 + bob, 0.4), ask); else a.y += ask * 0.35;
        target.lerp(a, learn);
      }
      if (over > 0.001) {
        const angle = (i / DRONES) * Math.PI * 2 - Math.PI / 2;
        a.set(Math.cos(angle) * RING, RING_Y + Math.sin(t * 0.6 + i * 2.1) * 0.05 * wander, Math.sin(angle) * RING);
        target.lerp(a, over);
      }
      if (u.uSick.value[i] > 0.3 && !calm) { target.x += Math.sin(t * 7 + i) * 0.05; target.y += Math.sin(t * 9.1 + i * 3) * 0.04; }
      if (!arrived) target.y -= 5;
      if (calm) { d.at.copy(target); d.v.set(0, 0, 0); }
      else {
        a.copy(d.at).applyMatrix3(u.uSpin.value);
        push.set(a.x - u.uPointer.value.x, a.y - u.uPointer.value.y, 0);
        const near = Math.exp(-push.lengthSq() * 0.9) * u.uPointer.value.z * (i === 0 ? 1 - act : 1) * (1 - over);
        a.copy(target).sub(d.at).multiplyScalar(i === 0 && act > 0.9 ? 30 : 6).addScaledVector(push.normalize(), near * 16);
        a.addScaledVector(d.v, i === 0 && act > 0.9 ? -10 : -3.4);
        d.v.addScaledVector(a, step);
        d.at.addScaledVector(d.v, step);
      }
      const b = u.uBank.value[i], at = u.uDrone.value[i];
      let facing = i === 0 ? act * (-bearing - Math.PI / 2) + Math.sin(t * 0.2) * 0.3 * (1 - act) : Math.sin(t * 0.16 + i) * 0.5;
      if (learn) { const [x, z] = ringAt(i); facing += (Math.atan2(-x, -z) * (i === 0 ? 1 - ask : 1) - facing) * learn; }
      const [c, s] = [Math.cos(facing), Math.sin(facing)];
      const tilt = clamp(dt * 6), lift = 0.13;
      b.x += (clamp((d.v.z * c + d.v.x * s) * lift, -0.5, 0.5) - b.x) * tilt;
      b.y += (clamp(-(d.v.x * c - d.v.z * s) * lift, -0.5, 0.5) - b.y) * tilt;
      b.z = i === 0 ? 0.4 + act * 0.9 : 0.45;
      b.y += u.uSick.value[i] * Math.sin(t * 2.3 + i) * 0.03;
      const size = i === 0 ? 0.95 - act * 0.22 : 0.74;
      b.w = (size + ((i === 0 ? 0.6 + ask * 0.5 : 0.6) - size) * learn) * (narrow ? 0.8 : 1);
      b.w += (0.62 - b.w) * over;
      at.set(d.at.x, d.at.y, d.at.z, facing);
    });

    const seen = u.uSeen.value, round = (Math.PI * 2) / SCAN.views;
    const view = ((Math.round(bearing / round) % SCAN.views) + SCAN.views) % SCAN.views;
    u.uView.value = view;
    if (act > 0.85 && arrived) {
      for (let i = 0; i < SCAN.views; i++) if (i === view || seen[i] > 0) seen[i] = Math.min(1, seen[i] + dt / 1.5);
      front = seen[view] < 1 ? seen[view] : (front + dt / 2.4) % 1;
    }
    u.uSweep.value = front;
    counted += dt;
    if (counted > 0.25) {
      counted = 0;
      let hit = 0;
      swarm.seen.forEach((mask, i) => { for (let j = 0; j < SCAN.views; j++) if ((mask >> j) & 1 && seen[j] * 1.1 > due[i]) { hit++; break; } });
      const share = act > 0.5 ? Math.round((hit / swarm.seen.length) * 100) : 0;
      if (share !== reported) report((reported = share));
    }
  }

  let screens: Texture[] = [];
  function loadScreens() {
    if (screens.length) return;
    screens = ['plan', 'learn', 'practice', 'listen'].map((name, i) => new TextureLoader().load(`/lexis/${name}.jpg`, () => {
      if (i === 0) u.uScreenA.value = u.uScreenB.value = screens[0];
      invalidate();
    }));
  }

  function placeBars() {
    if (!bars.length) return;
    const show = u.uLearn.value > 0.9 && u.uTalk.value > 0.8 && u.uAsk.value < 0.2;
    bars.forEach((el, i) => {
      el.classList.toggle('on', show);
      if (!show) return;
      spot.set((i - 1.5) * u.uGap.value, 0.72, 0).applyMatrix3(u.uSpin.value).project(worldCamera);
      el.style.transform = `translate(${(((spot.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - spot.y) / 2) * innerHeight).toFixed(1)}px) translateX(-50%)`;
    });
  }

  function placeTags() {
    const show = u.uWorld.value === PLACE.mind && apart > 0.8 && open;
    for (const { i, el } of tags) {
      el.classList.toggle('on', show);
      if (!show) continue;
      const { x, y, z } = u.uPart.value[i], p = PARTS[i].pivot;
      spot.set(p[0] + x, p[1] + y, p[2] + z).applyMatrix3(u.uSpin.value).project(worldCamera);
      el.style.transform = `translate(${(((spot.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - spot.y) / 2) * innerHeight).toFixed(1)}px)`;
    }
  }

  /** The names on the buildings. They show while the whole campus is in view. */
  function placePins() {
    const show = u.uWorld.value === PLACE.aiub && progress === 1 && view.now.zoom > 0.8;
    const under = onPhone() ? sky.y + 56 - (flat() ? 0 : scrollY) : 0; // on phones a name never covers the links at the top
    for (const { el, at } of pins) {
      spot.set(...at).applyMatrix3(u.uSpin.value).project(worldCamera);
      const on = show && !(onPhone() && Math.abs(spot.x) > 0.78); // a name that would be cut off at the edge
      el.classList.toggle('on', on);
      if (!on) continue;
      el.style.transform = `translate(${(((spot.x + 1) / 2) * innerWidth).toFixed(1)}px, ${Math.max(under, ((1 - spot.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  /** The camera's numbers for this moment of the Signal story, between one scene's and the next. */
  const shot = (list: number[][]) => {
    const i = Math.min(list.length - 2, Math.max(0, Math.floor(tale))), t = clamp(tale - i);
    return list[i].map((v, j) => v + (list[i + 1][j] - v) * t);
  };
  const look = new Vector3(), up = new Vector3();
  const worldAt = new Vector3(), worldLook = new Vector3();
  function aim() {
    // Dive from the front view onto the life line, just before the branch that was clicked, looking along it
    const dive = riding ? smooth(0, 0.24, progress) : 0;
    const from = BRANCHES[u.uFrom.value - 1].u, [x1, x2] = [from - 0.3, from + 0.32];
    a.set(x1 * u.uSpan.value, lineY(x1) * u.uAmp.value + 0.3, 0.1).applyMatrix3(u.uTilt.value).add(home());
    camera.position.set(0, 0, 10).lerp(a, dive);
    a.set(x2 * u.uSpan.value, lineY(x2) * u.uAmp.value + 0.1, 0).applyMatrix3(u.uTilt.value).add(home());
    look.set(0, 0, 0).lerp(a, riding ? smooth(0, 0.17, progress) : 0);
    camera.up.set(0, 1, 0);
    if (tall && dive) camera.up.lerp(a.set(0, 1, 0).applyMatrix3(u.uTilt.value), dive); // roll with it, so down the screen becomes straight ahead
    camera.lookAt(look);
    const fov = riding ? 45 + 30 * smooth(0.05, 0.3, progress) * (1 - smooth(0.8, 1, progress)) : 45; // a wider lens feels faster
    if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    u.uFocus.value = 10 - 7.5 * dive;

    // Ride only the last stretch: past one branch, then turn off
    const q = 0.5 + 0.52 * clamp((progress - 0.1) / 0.8) ** 1.3;
    const seat = trackAt(q), ahead = trackAt(q + 0.06);
    up.set(...seat.up);
    rideCamera.position.set(...seat.at).addScaledVector(up, 0.95);
    look.set(...ahead.at).addScaledVector(up, 0.75);
    rideCamera.up.copy(up);
    rideCamera.lookAt(look);
    rideCamera.updateMatrixWorld();

    // On wide screens the chip sits right of the text; on phones it sits above it.
    const flying = u.uWorld.value === PLACE.signal;
    const fit = (wide: number, high = wide * 0.8) => innerHeight * Math.max(wide / sky.w, high / sky.h); // how far back this much of a world fills the sky
    const drop = Math.tan(Math.PI / 8) * (1 - (2 * sky.y + sky.h) / innerHeight); // look this much lower, and it is in the middle of the sky
    if (flying) {
      const wide = innerWidth / innerHeight;
      if (onPhone()) {
        const d = fit(7.8, 4.6);
        const [y, look] = shot([[2.6, 3], [3.8, 1.9], [6.4, 2.1], [6.4, 2.1], [6.4, 2.1], [3.2, 2.5]]);
        worldAt.set(0, y, d); worldLook.set(0, look - drop * d, 0);
      } else {
        const k = Math.max(1, 1.5 / wide), x = -3.52 * k * wide * clamp(0.3 + (1.6 - wide) * 0.27, 0.3, 0.52);
        const [y, z, look] = shot([[1.1, 9.2, 2.2], [3.7, 8.7, 1.75], [4.7, 9.4, 1.95], [4.4, 9.2, 1.95], [4.1, 9, 1.95], [2.1, 8, 2.35]]);
        const side = x * (1 + u.uLearn.value * 0.14) * smooth(0, 1, tale); // the opening is in the middle
        worldAt.set(side, y, z * k); worldLook.set(side, look, 0);
      }
      const over = smooth(0, 1, u.uOver.value);
      if (over > 0) { // straight up over the ring, so far that it is exactly as big as the page asks
        const size = RING / ring.r, high = RING_Y + (size * innerHeight) / (2 * Math.tan((worldCamera.fov * Math.PI) / 360));
        const x = (innerWidth / 2 - ring.x) * size, z = (innerHeight / 2 - ring.y) * size;
        worldAt.lerp(a.set(x, high, z), over); worldLook.lerp(a.set(x, 0, z), over);
      }
    } else if (u.uWorld.value === PLACE.app) {
      const wide = innerWidth / innerHeight;
      if (onPhone()) { const d = fit(6.2); worldAt.set(0, 1 - drop * d, d); worldLook.set(0, -0.3 - drop * d, 0); }
      else {
        const k = Math.max(1, 1.5 / wide), x = 3.52 * k * wide * clamp(0.36 + (1.6 - wide) * 0.27, 0.36, 0.44); // left of the flashcard
        worldAt.set(x, 1.4 * k, 7.9 * k); worldLook.set(x, -0.05, 0);
      }
    } else if (u.uWorld.value === PLACE.aiub) {
      const wide = innerWidth / innerHeight;
      if (onPhone()) { const d = fit(9.4, 5.4); worldAt.set(-0.1, 0.36 * d, d); worldLook.set(-0.1, 0.5 - drop * d, 0); }
      else {
        const k = Math.max(1, 1.6 / wide);
        worldAt.set(-0.35, 5.4 * k, 10.1 * k); worldLook.set(-0.35, -0.15, 0);
      }
      const { now, free } = view, far = a.copy(worldAt).sub(worldLook).length(), pitch = clamp(Math.asin(a.y / far) + now.pitch, 0.05, 1.5);
      const [s, c] = [Math.sin(now.yaw), Math.cos(now.yaw)];
      worldLook.set(now.at.x, worldLook.y * (1 - free) + now.at.y, now.at.z);
      worldAt.set(s * Math.cos(pitch), Math.sin(pitch), c * Math.cos(pitch)).multiplyScalar(far * now.zoom).add(worldLook);
    } else if (u.uWorld.value === PLACE.mind) {
      const wide = innerWidth / innerHeight;
      if (onPhone()) { const d = fit(5.4 + 2.6 * ease(apart)); worldAt.set(0, 2.4, d); worldLook.set(0, 0.9 - drop * d, 0); } // step back when it opens
      else { // in the middle, between the title and the button
        const k = Math.max(1, 1.3 / wide) * (1.12 + 0.28 * ease(apart)) * clamp(860 / innerHeight, 1, 1.4); // smaller in a short window, where the words take more of it
        worldAt.set(0, 3 * k, 8.5 * k); worldLook.set(0, 0.62, 0);
      }
    } else if (onPhone()) { const d = fit(8.2, 4.6); worldAt.set(0.03 * d, -0.68 * d, 0.73 * d); worldLook.set(0.012 * d, -drop * d, 0); }
    else { worldAt.set(-1.6, -7.6, 5.4); worldLook.set(-0.7, -0.75, 0.1); }
    if (onPhone()) { // slide the picture: beside the words on a phone on its side, and otherwise away with the page, so the words never run over it
      const free = (1 - view.free) * (flying ? 1 - smooth(0, 1, u.uOver.value) : 1), high = 2 * Math.tan(Math.PI / 8) * worldAt.distanceTo(worldLook); // how much of the world is as high as the screen
      const right = a.copy(worldLook).sub(worldAt).cross(up.set(0, 1, 0)).normalize();
      if (flat()) right.multiplyScalar(((innerWidth - sky.w) / 2 / innerHeight) * high * free);
      else if (!flying) right.cross(look.copy(worldLook).sub(worldAt).normalize()).multiplyScalar(((-scrollY / innerHeight) * free - 0.1 * view.free) * high); // and up from the buttons of the campus tour
      else right.set(0, 0, 0);
      worldAt.add(right); worldLook.add(right);
    }
    u.uFocusWorld.value = (u.uWorld.value === PLACE.aiub ? worldAt.distanceTo(worldLook) : worldAt.length()) * (u.uWorld.value ? 0.96 : 0.86); // focus just in front of the chip
    a.copy(worldAt).sub(worldLook);
    worldCamera.position.copy(worldAt).addScaledVector(a, (1 - progress) * (riding ? 2.4 : 0.35)); // keep rolling forward into place
    worldCamera.up.set(0, 1, 0).lerp(a.set(0, 0, -1), flying ? smooth(0, 1, u.uOver.value) : 0);
    worldCamera.lookAt(worldLook);
    worldCamera.updateMatrixWorld();
    u.uViewHome.value.copy(camera.matrixWorldInverse);
    u.uViewTrack.value.copy(rideCamera.matrixWorldInverse);
    if (u.uWorld.value === PLACE.mind) u.uViewTrack.value.premultiply(mirror); // the bends go the other way, so it is not the same ride twice
    u.uViewWorld.value.copy(worldCamera.matrixWorldInverse);
  }

  function trackPointer(dt: number) {
    const v = u.uPointer.value;
    const eye = progress > 0.5 ? worldCamera : camera;
    const steady = progress === 0 || progress === 1; // the pointer lets go of the line during a ride
    v.z += (pointer.on * +steady * (1 - view.held) - v.z) * clamp(dt * 5);
    if (!pointer.on) return;
    a.set(pointer.x, pointer.y, 0.5).unproject(eye).sub(eye.position);
    if (Math.abs(a.z) < 1e-4) return;
    const t = -eye.position.z / a.z;
    if (t < 0) return;
    const k = clamp(dt * 8);
    v.x += (eye.position.x + a.x * t - v.x) * k;
    v.y += (eye.position.y + a.y * t - v.y) * k;
  }

  /** Go to another level. Only downwards from the one it was built for: there are no more dots than that. */
  function setLevel(next: number) {
    level = next; spec = levels(small)[level];
    dpr = sharp(spec, devicePixelRatio); gain = gainOf(spec.dots, small);
    geometry.setDrawRange(0, spec.dots);
    resize();
  }
  // The ride glitches three times: leaving the line, halfway, and hardest where the track breaks up. The way back only once.
  const SLIPS = [[0.05, 0.1, 0.6], [0.4, 0.08, 0.7], [0.72, 0.14, 1]], BACK = [[0.42, 0.16, 0.6]]; // from, how long, how hard
  function glitch() {
    if (still.matches || progress === 0 || progress === 1) return 0;
    for (const [from, long, hard] of riding ? SLIPS : BACK) {
      const t = (progress - from) / long;
      if (t >= 0 && t < 1) return hard * (1 - t * t);
    }
    return 0;
  }
  function draw() {
    const broken = glitch(); // on the lowest level too, which has no glow
    if (spec.glow || broken) glow.render(scene, camera, spec.glow, broken, Math.floor(u.uTime.value * 18));
    else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
  }

  let slowSum = 0, slowN = 0, fps = 0, watch: ((ms: number) => void) | undefined, tellLevel: ((level: number) => void) | undefined;
  let govern = governor(level, SLOW);
  function watchSpeed(ms: number) {
    watch?.(ms);
    if (ms > 250) { slowSum = slowN = 0; return; } // one hitch says nothing about the dots
    slowSum += ms;
    if (++slowN < 60) return;
    const mean = slowSum / slowN, next = govern(mean);
    fps = 1000 / mean;
    slowSum = slowN = 0;
    if (next !== level) { setLevel(next); tellLevel?.(next); }
  }
  // Hidden pages are slowed down by the browser, so what they do does not count
  document.addEventListener('visibilitychange', () => { last = slowSum = slowN = 0; });

  let last = 0, queued = 0, away = false;
  function frame(stamp: number) {
    queued = 0;
    const fresh = !last, ms = fresh ? 16 : stamp - last;
    last = stamp;
    const calm = still.matches;
    const dt = calm ? 1e3 : Math.min(ms, 50) / 1000;
    if (!calm) { u.uTime.value += dt; if (!fresh && !document.hidden) watchSpeed(ms); }

    if (started) u.uGrow.value = clamp(u.uGrow.value + dt / growTime, 0, 1.2);
    const goal = world === 'home' ? 0 : 1;
    progress += Math.sign(goal - progress) * Math.min(Math.abs(goal - progress), (dt / crossTime) * rush);
    if (progress === goal) rush = 1;
    if (goal === 1 && progress > 0.9) { onArrive(); onArrive = () => {}; }
    const p = riding ? clamp((progress - 0.7) / 0.3) : ease(progress);
    u.uRide.value = riding ? clamp((progress - 0.1) / 0.16) : 0;
    u.uMorph.value = p;
    solid.visible = p < 0.99;
    chip.visible = p > 0.5 && u.uWorld.value === PLACE.silicon;
    chair.visible = p > 0.5 && u.uWorld.value === PLACE.mind;
    phone.visible = p > 0.5 && u.uWorld.value === PLACE.app;
    campus.visible = p > 0.5 && u.uWorld.value === PLACE.aiub;
    drones.visible = p > 0.5 && u.uWorld.value === PLACE.signal;
    u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (innerHeight * dpr);
    u.uGain.value = gain * (small ? 1 + p * 0.7 : 1); // the chip has more parts, so each dot has to work harder on a phone
    const straight = p > 0.5 ? 1 : 0;
    u.uStraight.value += (straight - u.uStraight.value) * clamp(dt * 1.7);
    u.uSpark.value = Math.max(0, u.uSpark.value - dt * 0.35);
    const h = u.uHover.value;
    for (let i = 0; i < h.length; i++) h[i] += (+(i === hovered) - h[i]) * clamp(dt * 9);

    runChair(dt, calm);
    runWords(dt, calm);
    runSwarm(dt, calm);
    if (glide > 0) { glide = Math.max(0, glide - dt / 0.9); measure(); }
    turn(dt);
    aim();
    placeLabels();
    placeTags();
    placePins();
    placeBars();
    trackPointer(dt);
    // Scrolled past the timeline there is nothing to see, so wipe it once and stop drawing
    const past = progress === 0 && glide === 0 && !!stage?.isConnected && (box.top + box.height < 0 || box.top > innerHeight);
    if (!past) draw();
    else if (!away) { renderer.setRenderTarget(null); renderer.clear(); }
    away = past;
    if (!calm) invalidate();
  }
  function invalidate() { if (!queued && !resting) queued = requestAnimationFrame(frame); }

  // Any key, click or scroll during a ride skips to the end of it.
  const skip = () => { if (riding && progress > 0.05 && progress < 1) rush = 7; };
  for (const type of ['pointerdown', 'keydown', 'wheel']) addEventListener(type, skip, { passive: true });
  addEventListener('resize', resize);
  // The section can also grow or move without the window changing: a late font, or something new above it
  const settle = new ResizeObserver(() => { measure(); invalidate(); });
  addEventListener('scroll', () => { measure(); invalidate(); }, { passive: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = 1 - (e.clientY / innerHeight) * 2;
    pointer.on = 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.on = 0; });
  addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') pointer.on = 0; });
  addEventListener('pointercancel', () => { pointer.on = 0; });
  still.addEventListener('change', () => { last = 0; invalidate(); });

  return {
    /** Get every shader ready before the first frame needs it. */
    warm: () => glow.warm(scene, camera),
    /** Begin the opening. Returning visitors get a short one, inner pages none. From 0.42 the line is already there and only the branches grow. */
    start(seconds: number, from = 0) {
      growTime = seconds; u.uGrow.value = from;
      if (seconds === 0) u.uGrow.value = 1.2;
      started = true;
      invalidate();
    },
    /** Stand the bare line up at x, as tall as the screen, with branches this long. The timeline page takes it from there. */
    enter(x: number, reach: number) {
      const k = unit();
      u.uSpan.value = (innerHeight / 2) * k; u.uAmp.value = reach * k; u.uUp.value = 1; u.uScroll.value = 0;
      u.uHomeAt.value.set((x - innerWidth / 2) * k, 0);
      held = true;
      this.start(2.8, 0.42);
    },
    /** Point the scene at the page that is now in the document. */
    attach(next: World, instant: boolean) {
      if ((stage || held) && !instant && next === 'home' && progress === 0 && !still.matches) { glide = 1; was.x = u.uHomeAt.value.x; was.y = u.uHomeAt.value.y; was.amp = u.uAmp.value; was.span = u.uSpan.value; was.up = u.uUp.value; }
      held = false;
      stage = document.querySelector('[data-stage]');
      settle.disconnect(); settle.observe(document.body); if (stage) settle.observe(stage);
      labels = BRANCHES.map((branch) => document.querySelector<HTMLElement>(`[data-branch="${branch.id}"]`));
      hovered = -1;
      tags = [...document.querySelectorAll<HTMLElement>('[data-tag]')].map((el) => ({ el, i: PARTS.findIndex((p) => p.id === el.dataset.tag) }));
      pins = [...document.querySelectorAll<HTMLElement>('[data-pin]')].map((el) => ({ el, at: PLACES[+el.dataset.pin!].pin }));
      open = false; focused = -1; told = ''; clock = 0;
      Object.assign(view, { on: false, touched: false, free: 0, held: 0, now: pose0(), goal: pose0() });
      if (next === 'signal') { bearing = goal = 0.35; front = 0; reported = -1; u.uSeen.value.fill(0); talk = 1; broken = 0; rule = 'everyone'; verdict = ''; u.uRound.value = 0; if (instant) tale = 0; }
      bars = [...document.querySelectorAll<HTMLElement>('[data-bar]')];
      asked = 0;
      cards.forEach((card, i) => { if (i === 0) card.rung = 0; });
      if (screens.length) u.uScreenA.value = u.uScreenB.value = screens[0];
      this.go(next);
      if (instant) progress = next === 'home' ? 0 : 1;
      resize();
    },
    go(next: World, seconds = crossTime, arrived?: () => void) {
      if (next === 'app') loadScreens();
      if (next !== 'home' && PLACE[next] !== u.uWorld.value) {
        if (progress > 0) progress = 0.5; // straight from one world to another, by browser history
        u.uWorld.value = PLACE[next]; u.uFrom.value = BRANCHES.findIndex((b) => b.id === next) + 1; u.uStraight.value = 0; apart = 1;
      }
      if (progress === 0) riding = next !== 'home';
      if (progress === 1) riding = false;
      if (arrived) onArrive = arrived;
      world = next; crossTime = seconds; hovered = -1; invalidate();
    },
    /** Stop drawing while the canvas is hidden. */
    rest(on: boolean) { resting = on; last = 0; invalidate(); },
    /** Take the chair apart, or put it back together. */
    unfold(on: boolean) { open = on; invalidate(); },
    /** Look around the campus. Turning is in radians, sliding in screen heights. */
    tour: {
      open(on: boolean) { view.on = on; view.touched = false; view.pace = 3; if (!on) { view.now.yaw = Math.atan2(Math.sin(view.now.yaw), Math.cos(view.now.yaw)); view.goal = pose0(); } invalidate(); },
      visit(i: number) {
        const { at, yaw, pitch, zoom } = PLACES[i], from = view.now.yaw;
        view.pace = 2.4;
        view.goal = { yaw: from + Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from)), pitch, zoom: zoom, at: new Vector3(...at) }; // the short way round
        tidy();
      },
      turn(x: number, y: number) { view.touched = true; view.pace = 14; view.goal.yaw -= x; view.goal.pitch += y; tidy(); },
      zoom(by: number) { view.pace = 10; view.goal.zoom *= by; tidy(); },
      slide(x: number, y: number) {
        const { goal } = view, size = 8 * goal.zoom, [s, c] = [Math.sin(goal.yaw), Math.cos(goal.yaw)];
        view.pace = 14;
        goal.at.x -= (x * c + y * s * 1.6) * size; goal.at.z -= (y * c * 1.6 - x * s) * size;
        tidy();
      },
    },
    /** Light up one of camera, phone, ESP32, motors, or -1 for none. */
    point(i: number) { focused = i; invalidate(); },
    /** The visitor knew the word in front, or missed it. Returns the orbit it goes to, and brings up the next word. */
    grade(knew: boolean) {
      const card = cards[asked];
      card.rung = knew ? Math.min(card.rung + 1, ORBITS.length - 1) : 0;
      card.trip = 0;
      asked = (asked + 1) % cards.length;
      invalidate();
      return card.rung;
    },
    /** Show one of the app's screens on the phone. */
    screen(i: number) {
      if (u.uScreenB.value === screens[i]) return;
      u.uScreenA.value = u.uScreenB.value;
      u.uScreenB.value = screens[i];
      u.uSwap.value = 0;
      invalidate();
    },
    /** Look straight down on the swarm, with its ring here on the screen. Null goes back to the story. */
    above(at: { x: number; y: number; r: number } | null) { lesson = at; if (at) { chapter = 0; } invalidate(); },
    /** How far through the Signal story the page has scrolled, in scenes. */
    chapter(at: number) { chapter = at; invalidate(); },
    /** Send the first drone round the chair, in degrees from where it starts. */
    fly(degrees: number) { goal = 0.35 + (degrees * Math.PI) / 180; invalidate(); },
    /** Start one round of learning. */
    round() { u.uRound.value = 0; pose = pose === 0.3 ? 0.5 : 0.3; invalidate(); },
    /** What the drones share: whole models, or only their answers. */
    share(answers: boolean) { talk = +answers; u.uRound.value = 0; pose = 0.3; invalidate(); },
    /** Break one more sensor, or mend them all. Returns how many are broken. */
    harm(more: boolean) { broken = more ? Math.min(BREAKS.length, broken + 1) : 0; invalidate(); return broken; },
    trust(next: Rule) { rule = next; invalidate(); },
    /** Called with what the swarm is being taught to call the chair. */
    onVerdict(f: (says: string) => void) { judge = f; },
    /** Called with how much of the chair has been seen, in percent. */
    onScan(f: (share: number) => void) { report = f; },
    onTell(f: (state: string) => void) { tell = f; },
    hover(i: number) { hovered = i; invalidate(); },
    light(i: number) { u.uLit.value[i] = 1; invalidate(); },
    /** Where the life line is on the screen right now, from -1 at the left to 1. */
    line: (x: number) => project(x, lineY(x), 0),
    spark() { u.uSpark.value = still.matches ? 0 : 1; invalidate(); },
    /** Which branch is under this point of the screen, or -1. */
    branchAt(x: number, y: number) {
      if (!stage?.isConnected) return -1;
      let best = -1, reach = 30;
      BRANCHES.forEach((_, i) => {
        for (let s = 0.15; s <= 1; s += 0.085) {
          const at = onScreen(i, s);
          const d = Math.hypot(at.x - x, at.y - y);
          if (d < reach) { reach = d; best = i; }
        }
      });
      return best;
    },
    /** Time the real thing where nobody sees it, and go down until it fits. Gives the ms of one frame, or nothing if it was cut short. */
    async fit(go: () => boolean) {
      const pixel = new Uint8Array(4), gl = renderer.getContext();
      for (;;) {
        const times: number[] = [];
        for (let i = 0; i < 5; i++) {
          await new Promise(requestAnimationFrame);
          if (!go()) return;
          const grown = u.uGrow.value, began = performance.now();
          u.uGrow.value = 1.2; // the whole line, not the empty start
          draw();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits until it is really drawn
          u.uGrow.value = grown;
          if (i) times.push(performance.now() - began); // the first one sets things up
        }
        const ms = times.sort((x, y) => x - y)[1];
        if (ms <= BUDGET || level === 0) { govern = governor(level, SLOW); return ms; }
        setLevel(level - 1);
      }
    },
    /** Called with every frame's ms, and with the new level when it has to change. */
    onFrame(f: (ms: number) => void, onLevel: (level: number) => void) { watch = f; tellLevel = onLevel; },
    /** The name of the graphics card, where the browser tells it. */
    gpu() {
      const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    },
    stats: () => ({ fps: Math.round(fps), dpr: +dpr.toFixed(2), dots: spec.dots, level }),
  };
}
