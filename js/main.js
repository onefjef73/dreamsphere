import * as THREE from 'three';
import { Music, STYLES, SCALE_NAMES } from './music.js?v=35';
import * as SH from './shaders.js?v=35';
import { createWorlds } from './worlds.js?v=35';
import { createCreatures } from './creatures.js?v=35';

const TAU = Math.PI * 2;
const rand = (a = 0, b = 1) => a + (b - a) * Math.random();
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// World families (index = uW in the shader) with a natural cruising speed
const FAMILIES = [
  { w: 0, speed: 6 },   // orb lattice
  { w: 1, speed: 7 },   // coral gyroid
  { w: 2, speed: 10 },  // hyperspace tunnel
  { w: 3, speed: 9 },   // mandelbox
  { w: 4, speed: 6 }, // watchers' forest
  { w: 5, speed: 7 },   // fractal cathedral
  { w: 6, speed: 8 }, // apollonian foam
  { w: 7, speed: 16 },  // canyon landscape
  { w: 8, speed: 3 },   // living tunnel
  { w: 9, speed: 9 },   // escher staircases
];
// How each world is laid out and flown through.
// scale: world size, corridor: cleared space, far/fog: how far you see,
// amp: side-to-side sweep, bob: up-and-down swoops, lift: cruising height
const SPACE = {
  0:  { scale: 3.5, corridor: 4,   far: 170, fog: 0.011, amp: 1.6, bob: 2.5, lift: 0, chamber: 2 },   // giant orbs drifting in a void
  1:  { scale: 3,   corridor: 5,   far: 42,  fog: 0.03,  amp: 1.3, bob: 2,   lift: 0, chamber: 2.5 },   // vast coral caverns
  2:  { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 1,   lift: 0, chamber: 0 },   // hyperspace tunnel (a tunnel on purpose)
  3:  { scale: 2.6, corridor: 4.5, far: 82,  fog: 0.016, amp: 1.4, bob: 2,   lift: 0, chamber: 1.2 },   // cathedral-sized mandelbox halls
  4:  { scale: 2.3, corridor: 3.5, far: 100, fog: 0.017, amp: 1.2, bob: 2.5, lift: 0, chamber: 1.5 },   // swooping up and down through giant stalks
  5:  { scale: 1,   corridor: 4,   far: 40,  fog: 0.036, amp: 1,   bob: 1.5, lift: 0, chamber: 2.5 },   // the long nave
  6:  { scale: 3,   corridor: 5,   far: 48,  fog: 0.027, amp: 1.5, bob: 2,   lift: 0, chamber: 3 },   // giant foam chambers
  7:  { scale: 1,   corridor: 2,   far: 260, fog: 0.005, amp: 2,   bob: 2,   lift: 24, chamber: 1 },  // soaring high over the canyon lands
  8:  { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 1,   lift: 0, chamber: 0 },   // living tunnel (a tunnel on purpose)
  9:  { scale: 3,   corridor: 6,   far: 150, fog: 0.012, amp: 1.6, bob: 2.5, lift: 0, chamber: 1.5 },   // huge staircases floating in open sky
  10: { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 0.4, lift: -2.2, chamber: 0 },   // the ocean
};
// The flight path runs dead straight ahead (no side-to-side sweep: you always face exactly the way you're going,
// and every tunnel and portal is centred in front of you); each world has its own gentle up-and-down swoops and
// height, joined onto the path you're on where you enter it.
const AMP = 0;
const PATH = { amp: AMP, bob: 1, lift: 0, ox: 0, oy: 0 }, PPATH = { ...PATH };   // the world you're in, and the next one (through the portal)
const SKIES = 6;
const FOLDS = [0, 3, 5, 6, 8];
// energy arc of the journey: arrive, climb, peak, come back down
const ARC = [0.3, 0.45, 0.6, 0.76, 0.9, 1.0, 0.8, 0.5, 0.2];
function styleFor(e) {
  if (e < 0.3) return pick(['ambient', 'drone', 'gamelan']);
  if (e < 0.6) return pick(['dub', 'gamelan', 'tribal', 'ambient']);
  return pick(['psy', 'acid', 'tribal', 'psy']);   // (no 'glitch': its bit-crushed sound came across as broken audio)
}
function makeChapter(fam, energy) {
  return {
    world: fam.w, sky: Math.floor(Math.random() * SKIES), energy,
    speed: fam.speed * (0.55 + energy * 0.75), dur: Math.round(rand(55, 80)),
    fold: 0, melt: 0,
    // eyes belong to the watchers' forest and the living tunnel; elsewhere only with "Lots"
    eyes: fam.w === 4 ? 0.7 : fam.w === 8 ? 0.5 : (Math.random() < 0.25 ? rand(0.3, 0.6) : rand(0, 0.15)),   // "Lots"
    eyesSome: fam.w === 4 ? 0.23 : fam.w === 8 ? 0.2 : 0,                                                  // "Some" (default): a few, in two worlds
    style: styleFor(energy), root: 44 + Math.floor(Math.random() * 12), scale: pick(SCALE_NAMES),
    dna: [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)],
  };
}
const JOURNEY_FAMILIES = FAMILIES.filter(f => f.w !== 2);   // one tunnel ride per journey is plenty (the hyperspace tunnel stays in Pilot)
// A journey: the ocean (only at the very start), then every other world once, in a shuffled order. When the last
// one ends you dive into an eye and come out in the first world of a fresh journey, and so on.
function makeJourney(withOcean = true, avoid = -1) {
  let fams = shuffle(JOURNEY_FAMILIES);
  if (fams[0].w === avoid) fams.push(fams.shift());
  while (fams.length < ARC.length) fams = fams.concat(shuffle(JOURNEY_FAMILIES));
  const chs = ARC.map((e, i) => makeChapter(fams[i], e));
  for (let i = 1; i < chs.length; i++) while (chs[i].sky === chs[i - 1].sky) chs[i].sky = Math.floor(Math.random() * SKIES);   // every world its own sky
  chs[chs.length - 1].loopEnd = true;
  if (!withOcean) return chs;
  const reality = { world: 10, reality: true, sky: 0, energy: 0.1, speed: 5, dur: 66, fold: 0, melt: 0, eyes: 0, style: 'reality', root: 50, scale: 'dorian', dna: [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)] };
  if (chs[0].sky === 0) chs[0].sky = 1 + Math.floor(Math.random() * (SKIES - 1));
  return [reality, ...chs];
}
let CHAPTERS = makeJourney();

// Flight path (must match pathXY in shaders.js)
const pathFor = P => z => [(Math.sin(z * 0.031) * 9 + Math.sin(z * 0.011) * 14) * P.amp + P.ox, Math.sin(z * 0.023) * 3.5 * P.bob + 1.6 + P.lift + P.oy];
const pathXY = pathFor(PATH), pathXYNext = pathFor(PPATH);
const pathDX = z => (0.031 * 9 * Math.cos(z * 0.031) + 0.011 * 14 * Math.cos(z * 0.011)) * PATH.amp;
const pathDYFor = P => z => 0.023 * 3.5 * P.bob * Math.cos(z * 0.023);
// the next world's path, joined onto `from` at z (same place, same sweep; only the swoops and height change)
function joinPath(ch, z, from = PATH) {
  const sp = SPACE[ch.world], P = { amp: AMP, bob: sp.bob, lift: sp.lift, ox: from.ox, oy: 0 };
  P.oy = pathFor(from)(z)[1] - pathFor(P)(z)[1];
  return P;
}

// =====================================================================
// Renderer, scene, rig
// =====================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const rig = new THREE.Group();
scene.add(rig);
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 900);
camera.position.set(0, 1.6, 0);
rig.add(camera);

const music = new Music();
const state = {
  mode: 'journey', speedSetting: 1, comfort: true, quality: 'smooth',
  chapter: 0, chTime: 0, s: 0, heading: 0, yawOffset: 0, userSpeed: 1, curSpeed: 0,
  boost: 0, boostHeld: false, hue: 0, hueVel: 0, flow: 0, energy: 0.3, intensity: 1, timeScale: 1, timeTarget: 1, yc: 0, ycv: 0, pilotNext: null,
  fold: 0, melt: 0, meltTarget: 0, meltBase: 0, invert: 0, invertTarget: 0, flash: 0, waveAge: 99, eyes: 0.1, eyesBase: 0.1,
  vel: new THREE.Vector3(), started: false, sinceAutoPortal: 0, passthrough: false,
  nextEvent: 15, dive: null, eyeMode: 'some', eyesHidden: false, skyMix: 0, skyFading: false, timers: [], bend: 0, bendBoost: 0, boostSmooth: 0, swellRide: 0, beatsDone: new Set(),
  tr: { phase: 'none', c: 0, kind: 0, next: 0 },
};
const dna = new THREE.Vector4(), dnaTarget = new THREE.Vector4();
function later(sec, fn) { state.timers.push({ at: state.clockNow + sec, fn }); }

// =====================================================================
// World shader on a sky sphere that follows your head
// =====================================================================
const U = {
  uTime: { value: 0 }, uIntensity: { value: 1 }, uHue: { value: 0 }, uKickAge: { value: 99 }, uPulse: { value: 0.8 },
  uBubble: { value: 1.2 }, uFlash: { value: 0 }, uMelt: { value: 0 }, uCorridor: { value: 3.2 }, uPathOn: { value: 1 },
  uWaveAge: { value: 99 }, uWaveOrigin: { value: new THREE.Vector3(0, -999, 0) }, uDna: { value: dna },
  uW: { value: 0 }, uSky: { value: 1 }, uSky2: { value: 1 }, uSkyMix: { value: 0 }, uInvert: { value: 0 },
  uFold: { value: 0 }, uScale: { value: 1 }, uFar: { value: 55 }, uFog: { value: 0.04 }, uPathAmp: { value: 1 }, uPathBob: { value: 1 }, uPathLift: { value: 0 }, uChamber: { value: 0 }, uKAxis: { value: new THREE.Vector3(0, 0, -1) }, uSwell: { value: new THREE.Vector2(0, 0) }, uSteps: { value: 64 }, uBend: { value: 0 }, uCollapse: { value: 0 }, uCollapseKind: { value: 0 }, uShadows: { value: 0 },
  uPix: { value: 0 }, uSkipRect: { value: new THREE.Vector4(-1, -1, -1, -1) },
  uMtn: { value: 1 }, uAppear: { value: 1 }, uLite: { value: 0 }, uBgOnly: { value: 1 }, uHead: { value: new THREE.Vector3(0, 1.6, 0) }, uPathOff: { value: new THREE.Vector2() },
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32),
  new THREE.ShaderMaterial({ uniforms: U, vertexShader: SH.worldVert, fragmentShader: SH.worldFrag, side: THREE.BackSide, depthWrite: false }));
sky.frustumCulled = false; sky.renderOrder = -1;
scene.add(sky);

// =====================================================================
// Portal: a window into the next world. That world's sky and landscape are drawn inside the ring at full
// resolution (a second copy of the world builder, masked by the stencil buffer), so flying through it simply
// makes it the world you're in: nothing changes at the crossing.
// =====================================================================
const PU = { ...U, uScale: { value: 1 }, uFar: { value: 55 }, uFog: { value: 0.04 }, uCollapse: { value: 0 }, uBend: { value: 0 }, uW: { value: 1 }, uSky: { value: 2 }, uSky2: { value: 2 }, uSkyMix: { value: 0 },
  uDna: { value: new THREE.Vector4() }, uFold: { value: 0 }, uMelt: { value: 0 }, uInvert: { value: 0 }, uCorridor: { value: 3.2 }, uChamber: { value: 0 }, uAppear: { value: 1 },
  uPathAmp: { value: AMP }, uPathBob: { value: 1 }, uPathLift: { value: 0 }, uPathOff: { value: new THREE.Vector2() }, uSwell: { value: new THREE.Vector2() } };
const portal = new THREE.Group();
const PORTAL_R = 2.7;
// the ring's inside marks the stencil, first of all (its depth also spares the GPU drawing this world behind it);
// there the depth is then reset and the next world is drawn (worldsB, skyNext)
const portalMask = new THREE.Mesh(new THREE.CircleGeometry(PORTAL_R, 128), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }));
portalMask.renderOrder = -5; portalMask.frustumCulled = false; portal.add(portalMask);
const depthReset = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' }));
depthReset.renderOrder = 11; depthReset.frustumCulled = false; depthReset.visible = false; scene.add(depthReset);
const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const rim1 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.05, 0.09, 16, 160), rimMat);
const rim2 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.35, 0.03, 8, 6), rimMat);
const rim3 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.6, 0.02, 8, 3), rimMat);
portal.add(rim1, rim2, rim3);
portal.visible = false;
portal.userData = { active: false, normal: new THREE.Vector3(), next: 1, born: 0, big: 1 };
scene.add(portal);

// =====================================================================
// The Watchers
// =====================================================================
const EYES = 36;
const eyeMat = new THREE.ShaderMaterial({ vertexShader: SH.eyeVert, fragmentShader: SH.eyeFrag,
  uniforms: { uTime: { value: 0 }, uHue: { value: 0 }, uKick: { value: 0 }, uIntensity: { value: 1 }, uFog: { value: 0.02 }, tSkyA: { value: null }, tSkyB: { value: null }, uSkyF: { value: 0 } } });
const eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 56, 36), eyeMat, EYES);   // (only the eyes that are out get drawn: see updateEyes)
eyes.frustumCulled = false;
const eyeData = Array.from({ length: EYES }, (_, i) => {
  const seed = Math.random();
  eyes.setColorAt(i, new THREE.Color(seed, 0, 0));
  return { pos: new THREE.Vector3(0, -999, 0), size: 1, blink: 0, alive: false, vis: 0, ph: Math.random() * 10, seed,
    q: new THREE.Quaternion(), look: new THREE.Vector3(), nextGlance: 0 };
});
eyes.instanceColor.needsUpdate = true;
scene.add(eyes);

// The eye dive: a giant eye rises on the path, you fly into its pupil, and come out of another one.
const diveEye = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 96, 64), eyeMat, 1);
diveEye.frustumCulled = false; diveEye.visible = false;
diveEye.setColorAt(0, new THREE.Color(10.37, 0, 1));
scene.add(diveEye);
const pupilMat = new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false,
  uniforms: { uDisk: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uHole: { value: 9 }, uHue: { value: 0 }, uTime: { value: 0 }, uSeed: { value: 0.37 }, uFade: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    precision highp float;
    uniform float uDisk, uHole, uHue, uTime, uSeed, uFade; uniform vec2 uCenter; varying vec2 vUv;
    vec3 pal(float t){ return 0.5 + 0.5*cos(6.2831853*(t + vec3(0.0, 0.33, 0.67))); }
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    vec3 iris(float r, float a, float edge){
      float fib = 0.5 + 0.5*sin(a*90.0 + n(vec2(a*6.0, r*8.0))*9.0);
      vec3 inner = pal(uHue + uSeed + 0.08)*1.3;
      vec3 c = mix(inner, inner*0.25, clamp((r - edge)*1.6, 0.0, 1.0));   // same hue as the 3D iris, deepening outward
      return c*(0.35 + 0.65*fib*n(vec2(cos(a)*12.0, sin(a)*12.0 + r*20.0 + uTime*0.4)));
    }
    void main(){
      vec2 p = (vUv - 0.5)*8.0 - uCenter; float r = length(p), a = atan(p.y, p.x) + uTime*0.15;   // r = 1 at the edge of the view
      vec4 o = vec4(0.0);
      if(uDisk > 0.0){                              // the pupil swallows you
        float ring = 1.4 + uDisk*0.4;
        if(r < uDisk) o = vec4(0.0, 0.0, 0.0, 1.0);
        else if(r < uDisk + ring){ float k = (r - uDisk)/ring; o = vec4(iris(k, a, 0.0), smoothstep(1.0, 0.25, k)); }
      }
      if(uHole < 8.0){                              // ...and another pupil opens onto the next world
        float ring = 0.5 + uHole*0.35;
        if(r > uHole + ring) o = vec4(0.0, 0.0, 0.0, 1.0);
        else if(r > uHole){ float k = (r - uHole)/ring; o = vec4(iris(k, a, 0.0)*(1.0 - k*0.8), smoothstep(0.0, 0.6, k)); }
      }
      gl_FragColor = vec4(o.rgb, o.a*uFade);
    }`,
});
const pupil = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), pupilMat);
pupil.position.z = -0.24; pupil.renderOrder = 30; pupil.visible = false;

// =====================================================================
// Light-bird flock
// =====================================================================
const BIRDS = 220;
const birdGeo = new THREE.ConeGeometry(0.035, 0.18, 4); birdGeo.rotateX(Math.PI / 2);
const flockMat = new THREE.ShaderMaterial({ vertexShader: SH.flockVert, fragmentShader: SH.flockFrag,
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  uniforms: { uHue: { value: 0 }, uIntensity: { value: 1 }, uTime: { value: 0 } } });
const flock = new THREE.InstancedMesh(birdGeo, flockMat, BIRDS);
flock.frustumCulled = false;
const birds = Array.from({ length: BIRDS }, (_, i) => {
  flock.setColorAt(i, new THREE.Color(Math.random(), 0, 0));
  const a = Math.random() * TAU;
  return { p: new THREE.Vector3(Math.cos(a) * 4, 1 + Math.random() * 2, Math.sin(a) * 4), v: new THREE.Vector3(), prev: new THREE.Vector3(),
    ph: Math.random(), r: 2.5 + Math.random() * 3.5, w: (0.25 + Math.random() * 0.4) * (Math.random() < 0.5 ? -1 : 1), h: Math.random(), alive: false, age: 0 };
});
flock.instanceColor.needsUpdate = true;
rig.add(flock);

// =====================================================================
// Star motes
// =====================================================================
const MOTES = 3000;
const motePos = new Float32Array(MOTES * 3), moteSeed = new Float32Array(MOTES);
for (let i = 0; i < MOTES; i++) { motePos.set([(Math.random() * 2 - 1) * 20, (Math.random() * 2 - 1) * 20, (Math.random() * 2 - 1) * 20], i * 3); moteSeed[i] = Math.random(); }
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
moteGeo.setAttribute('seed', new THREE.BufferAttribute(moteSeed, 1));
const moteMat = new THREE.ShaderMaterial({ vertexShader: SH.moteVert, fragmentShader: SH.moteFrag,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uHue: { value: 0 }, uIntensity: { value: 1 }, uScale: { value: innerHeight }, uKick: { value: 0 }, uCenter: { value: new THREE.Vector3() } } });
const motes = new THREE.Points(moteGeo, moteMat); motes.frustumCulled = false;
scene.add(motes);

// =====================================================================
// Stars for the night sky: real points, drawn sharp (painted into the soft background they'd jitter)
// =====================================================================
const tmpStar = new THREE.Vector3(), STARS = 1800;
const starGeo = new THREE.BufferGeometry(); {
  const p = new Float32Array(STARS * 3), b = new Float32Array(STARS);
  for (let i = 0; i < STARS; i++) { tmpStar.randomDirection().multiplyScalar(600); p.set([tmpStar.x, tmpStar.y, tmpStar.z], i * 3); b[i] = Math.pow(Math.random(), 3); }
  starGeo.setAttribute('position', new THREE.BufferAttribute(p, 3)); starGeo.setAttribute('bright', new THREE.BufferAttribute(b, 1));
}
const notInPortal = m => { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilZPass = m.stencilZFail = m.stencilFail = THREE.KeepStencilOp; return m; };
const starMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uVis: { value: 0 }, uTime: U.uTime, uPx: { value: 1 } },
  vertexShader: 'attribute float bright; uniform float uTime, uPx; varying float vB; void main(){ vB = bright*(0.75 + 0.25*sin(uTime*2.0 + position.x)); gl_PointSize = (1.6 + 2.2*bright)*uPx; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
  fragmentShader: 'uniform float uVis; varying float vB; void main(){ float r = length(gl_PointCoord - 0.5)*2.0; float a = smoothstep(1.0, 0.3, r); gl_FragColor = vec4(vec3(0.9, 0.93, 1.0)*a*(0.35 + 1.6*vB)*uVis, 1.0); }' });
const stars = new THREE.Points(starGeo, notInPortal(starMat)); stars.frustumCulled = false; stars.renderOrder = -1; scene.add(stars);

// Planets for the night sky: a ringed giant, a small moon and a far blue world, hanging at a fixed spot in the
// sky (they move with your head, like the stars), placed afresh for each world
const planetGroup = new THREE.Group(); scene.add(planetGroup);
const SUN = new THREE.Vector3(0.55, 0.35, -0.75).normalize(), tmpP = new THREE.Vector3();
const PLANET_D = 560;
const planets = [{ kind: 0, ang: 0.2, ring: true }, { kind: 1, ang: 0.045 }, { kind: 2, ang: 0.075 }].map((p, i) => {
  const mat = notInPortal(new THREE.ShaderMaterial({ transparent: true, depthWrite: true, vertexShader: SH.planetVert, fragmentShader: SH.planetFrag,
    uniforms: { uKind: { value: p.kind }, uSeed: { value: Math.random() }, uHue: U.uHue, uTime: U.uTime, uVis: { value: 0 }, uSun: { value: SUN.clone() } } }));
  const r = PLANET_D * Math.tan(p.ang), mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 48), mat);
  mesh.renderOrder = 60 + i * 2; mesh.frustumCulled = false; planetGroup.add(mesh);
  let ring = null;
  if (p.ring) {
    ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2.3, 160, 1), notInPortal(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: SH.planetRingVert, fragmentShader: SH.planetRingFrag, uniforms: { uR: { value: [r * 1.35, r * 2.3] }, uSeed: mat.uniforms.uSeed, uHue: U.uHue, uVis: mat.uniforms.uVis, uSun: mat.uniforms.uSun, uPR: { value: r } } })));
    ring.renderOrder = 61 + i * 2; ring.frustumCulled = false; mesh.add(ring);
  }
  return { ...p, mesh, ring, mat };
});
function placePlanets(ch) {   // directions for this world's sky: up from the horizon, spread around you
  const a0 = rand(0, TAU);
  planets.forEach((p, i) => {
    const az = a0 + i * rand(1.6, 2.4), el = i === 0 ? rand(0.25, 0.6) : rand(0.12, 0.8);
    p.mesh.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(PLANET_D);
    p.mat.uniforms.uSeed.value = Math.random();
    // lit from roughly behind you, from one side: you see mostly its day side, with a crescent of night
    p.mat.uniforms.uSun.value.copy(p.mesh.position).normalize().negate().add(tmpP.set(rand(-0.9, 0.9), rand(0.1, 0.6), rand(-0.9, 0.9))).normalize();
    if (p.ring) {   // the rings tilted toward you, so they show as a wide ellipse
      tmpP.copy(p.mesh.position).normalize().multiplyScalar(-0.55).add(tmp.set(rand(-0.3, 0.3), 1, rand(-0.3, 0.3))).normalize();
      p.ring.quaternion.setFromUnitVectors(tmp.set(0, 0, 1), tmpP);
    }
  });
}

// The burst you send from your left hand: a bloom of sparks flies out all around you (it travels with you, so
// you see it whichever way you look), drifting and twinkling as it fades; the world ripples and every eye blinks.
const SPARKS = 900, SPARK_LIFE = 3.4;
const sparkGeo = new THREE.BufferGeometry(); {
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));   // where it started (rig space)
  sparkGeo.setAttribute('aVel', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  sparkGeo.setAttribute('aBorn', new THREE.BufferAttribute(new Float32Array(SPARKS).fill(-99), 1));
  sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: SPARKS }, () => Math.random()), 1));
}
const sparkMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uNow: { value: 0 }, uHue: U.uHue, uPx: { value: 1 } },
  vertexShader: `attribute vec3 aVel; attribute float aBorn, aSeed; uniform float uNow, uPx; varying float vA, vS;
    void main(){
      float t = uNow - aBorn; vS = aSeed;
      vA = t < 0.0 || t > ${SPARK_LIFE.toFixed(1)} ? 0.0 : smoothstep(0.0, 0.06, t)*(1.0 - smoothstep(0.45, 1.0, t/${SPARK_LIFE.toFixed(1)}))*(0.7 + 0.3*sin(t*18.0 + aSeed*40.0));
      vec3 p = position + aVel*(1.0 - exp(-1.1*t))/1.1 + vec3(0.0, 0.12*t*t, 0.0);   // flung out, slowed by the air, drifting up
      vec4 mv = modelViewMatrix*vec4(p, 1.0);
      gl_PointSize = vA > 0.0 ? clamp((0.07 + 0.07*aSeed)*uPx/max(-mv.z, 0.2), 2.0, 48.0) : 0.0;
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader: `uniform float uHue; varying float vA, vS;
    void main(){
      float r = length(gl_PointCoord - 0.5)*2.0; if(vA <= 0.0 || r > 1.0) discard;
      vec3 c = 0.55 + 0.45*cos(6.2831853*(uHue + vS*0.35 + vec3(0.0, 0.33, 0.67)));
      gl_FragColor = vec4((c*1.4 + vec3(0.6))*vA*(exp(-r*r*5.0) + 0.8*exp(-r*r*40.0)), 1.0);   // (bright enough to sparkle over the brightest world)
    }` });
const sparks = new THREE.Points(sparkGeo, sparkMat); sparks.frustumCulled = false; sparks.renderOrder = 22; rig.add(sparks);
let sparkHead = 0;
function burstSparks(local, fwd) {   // local: the hand, in rig space; fwd: where it points (rig space)
  const P = sparkGeo.attributes.position, Vl = sparkGeo.attributes.aVel, B = sparkGeo.attributes.aBorn;
  for (let k = 0; k < 340; k++) {
    const i = sparkHead; sparkHead = (sparkHead + 1) % SPARKS;
    tmp.randomDirection(); if (k % 3 === 0) tmp.lerp(fwd, 0.6).normalize();   // all round you, a little more where you point
    const sp = 1.5 + Math.pow(Math.random(), 0.8) * 5.5;   // they settle 1.5 to 6 m out, all round you
    P.setXYZ(i, local.x, local.y, local.z); Vl.setXYZ(i, tmp.x * sp, tmp.y * sp, tmp.z * sp); B.setX(i, state.clockNow + Math.random() * 0.05);
  }
  P.needsUpdate = Vl.needsUpdate = B.needsUpdate = true;
}

// =====================================================================
// Mirrored light painting
// =====================================================================
const TRAIL_N = 1400;
const trailMat = new THREE.ShaderMaterial({ vertexShader: SH.trailVert, fragmentShader: SH.trailFrag,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uNow: { value: 0 }, uHue: { value: 0 }, uScale: { value: innerHeight }, uIntensity: { value: 1 } } });
const trailPos = new Float32Array(TRAIL_N * 3), trailBirth = new Float32Array(TRAIL_N).fill(-1e4), trailHand = new Float32Array(TRAIL_N);
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
trailGeo.setAttribute('birth', new THREE.BufferAttribute(trailBirth, 1));
trailGeo.setAttribute('hand', new THREE.BufferAttribute(trailHand, 1));
{ const pts = new THREE.Points(trailGeo, trailMat); pts.frustumCulled = false; rig.add(pts); }   // the birds' light trails
let trailHead = 0;
const lastPaint = { left: null, right: null }, fireDir = new THREE.Vector3();
function trailAdd(from, to, now, tag) {   // a short streak of light between two points (rig space)
  const n = Math.min(6, Math.max(1, Math.ceil(from.distanceTo(to) / 0.12)));
  for (let s = 1; s <= n; s++) {
    tmp.copy(from).lerp(to, s / n);
    trailPos[trailHead * 3] = tmp.x; trailPos[trailHead * 3 + 1] = tmp.y; trailPos[trailHead * 3 + 2] = tmp.z;
    trailBirth[trailHead] = now; trailHand[trailHead] = tag;
    trailHead = (trailHead + 1) % TRAIL_N;
  }
  trailGeo.attributes.position.needsUpdate = trailGeo.attributes.birth.needsUpdate = trailGeo.attributes.hand.needsUpdate = true;
}
function paintAt(hand, local, now) {
  const prev = lastPaint[hand];
  const steps = prev ? Math.min(10, Math.max(1, Math.ceil(prev.distanceTo(local) / 0.015))) : 1;
  for (let s = 1; s <= steps; s++) {
    const pt = prev ? prev.clone().lerp(local, s / steps) : local;
    trailPos.set([pt.x, pt.y, pt.z], trailHead * 3);
    trailBirth[trailHead] = now; trailHand[trailHead] = hand === 'left' ? 1 : 0;
    trailHead = (trailHead + 1) % TRAIL_N;
  }
  lastPaint[hand] = local.clone();
  trailGeo.attributes.position.needsUpdate = trailGeo.attributes.birth.needsUpdate = trailGeo.attributes.hand.needsUpdate = true;
}

// =====================================================================
// Head-locked: message card (used only at the very end) + comfort vignette
// =====================================================================
const hudCanvas = document.createElement('canvas'); hudCanvas.width = 1024; hudCanvas.height = 256;
const hudCtx = hudCanvas.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudCanvas);
const hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false, opacity: 0 }));
hudMesh.position.set(0, -0.22, -1.6); hudMesh.renderOrder = 30;
camera.add(hudMesh);
let hudFade = 0;
function showMessage(text, sub = '') {
  hudCtx.clearRect(0, 0, 1024, 256);
  hudCtx.textAlign = 'center'; hudCtx.textBaseline = 'middle';
  hudCtx.shadowColor = 'rgba(0,0,0,.85)'; hudCtx.shadowBlur = 18; hudCtx.fillStyle = '#f3ecff';
  hudCtx.font = '300 60px system-ui, sans-serif';
  hudCtx.fillText(text.toUpperCase().split('').join(' '), 512, sub ? 100 : 128);
  if (sub) { hudCtx.font = '300 34px system-ui, sans-serif'; hudCtx.fillStyle = '#c9b8f0'; hudCtx.fillText(sub, 512, 178); }
  hudTex.needsUpdate = true; hudFade = 4;
}
const vignetteMat = new THREE.ShaderMaterial({ vertexShader: SH.vignetteVert, fragmentShader: SH.vignetteFrag,
  transparent: true, depthTest: false, depthWrite: false, uniforms: { uAmt: { value: 0 } } });
const vignette = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), vignetteMat);
vignette.position.z = -0.3; vignette.renderOrder = 25;
camera.add(vignette);
camera.add(pupil);

// =====================================================================
// Chapters + portals
// =====================================================================
function applyChapter(idx) {
  const ch = CHAPTERS[idx];
  perf.ceil = 1;
  state.chapter = idx; state.chTime = 0; state.sinceAutoPortal = 0; state.nextEvent = rand(10, 18);
  U.uW.value = ch.world; U.uSky.value = U.uSky2.value = ch.sky; state.skyMix = 0; state.skyFading = false;
  const sp = SPACE[ch.world]; U.uScale.value = sp.scale; U.uFar.value = sp.far; U.uFog.value = sp.fog; state.corridorTarget = U.uCorridor.value = sp.corridor; U.uChamber.value = sp.chamber;
  dna.set(...(ch.dna || [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)])); dnaTarget.copy(dna);
  U.uPathAmp.value = PATH.amp; U.uPathBob.value = PATH.bob; U.uPathLift.value = PATH.lift; U.uPathOff.value.set(PATH.ox, PATH.oy);
  worlds.setWorld(ch);
  state.fold = ch.fold; state.meltBase = state.meltTarget = ch.melt; state.eyesBase = state.eyes = eyeLevel(ch);
  state.invertTarget = 0; state.timeTarget = 1; music.slow(false); state.bend = 0; state.bendBoost = 0; state.boostSmooth = 0; state.swellRide = 0; state.rideSpeed = 0; state.beatsDone = new Set(); U.uSwell.value.set(0, 0);
  placePlanets(ch);
  // the journey never runs out: as its last world begins, the next one is planned and built
  if (state.mode === 'journey' && idx >= CHAPTERS.length - 1) { const more = makeJourney(false, ch.world); CHAPTERS.push(...more); worlds.prepare(more); }
  music.setChapter(ch); music.setMelt(state.meltTarget);
}
function headWorld(out) { rig.updateMatrixWorld(); return out.copy(camera.position).applyMatrix4(rig.matrixWorld); }
function headForward(out) { camera.getWorldDirection(out); return out; }
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3(), head = new THREE.Vector3();

function nextChapterIndex() {
  if (state.mode === 'journey') return state.chapter + 1;
  // pilot: endless, freshly generated worlds (one is picked and built ahead, then kept until you go there)
  if (state.pilotNext == null || state.pilotNext <= state.chapter) {
    CHAPTERS.push(makeChapter(pick(FAMILIES.filter(f => f.w !== CHAPTERS[state.chapter].world)), rand(0.35, 1)));
    state.pilotNext = CHAPTERS.length - 1; worlds.prepare([CHAPTERS[state.pilotNext]]);
  }
  return state.pilotNext;
}
function openPortal() {   // X / double pinch: a portal opens ahead of you
  if (state.tr.phase === 'in' || state.dive) return;
  openPortalAhead();
}
// Opens the portal ahead (returns false if the next world isn't fully built yet: then it's tried again shortly)
function openPortalAhead(big = false) {
  if (portal.userData.active || state.tr.phase !== 'none') return false;
  const next = nextChapterIndex(), ch = CHAPTERS[next];
  if (!worlds.ready(ch)) { worlds.prepare([ch]); return false; }
  headWorld(head);
  let zJoin;
  if (state.mode === 'journey') {
    // on the path, close enough that you reach it in a few seconds at any speed
    const zp = head.z - THREE.MathUtils.clamp(state.curSpeed * (big ? 8 : 6), 30, 90);   // (the ocean's great portal rises further off)
    const [x, y] = pathXY(zp);
    portal.position.set(x, y + (big ? 1.2 : 0), zp);
    portal.userData.normal.set(-pathDX(zp), 0, -1).normalize();
    zJoin = zp;
  } else {
    headForward(tmp); tmp.y *= 0.3; tmp.normalize();
    portal.position.copy(head).addScaledVector(tmp, 14);
    portal.userData.normal.copy(tmp);
    zJoin = portal.position.z;
  }
  portal.lookAt(tmp2.copy(portal.position).add(portal.userData.normal));
  // the next world, as it will be when you arrive
  const sp = SPACE[ch.world];
  PU.uW.value = ch.world; PU.uSky.value = PU.uSky2.value = ch.sky; PU.uSkyMix.value = 0;
  PU.uScale.value = sp.scale; PU.uFar.value = sp.far; PU.uFog.value = sp.fog; PU.uChamber.value = sp.chamber; PU.uCorridor.value = sp.corridor;
  PU.uDna.value.set(...ch.dna); PU.uFold.value = 0; PU.uMelt.value = 0; PU.uInvert.value = 0; PU.uBend.value = 0; PU.uCollapse.value = 0;
  Object.assign(PPATH, joinPath(ch, zJoin));
  PU.uPathAmp.value = PPATH.amp; PU.uPathBob.value = PPATH.bob; PU.uPathLift.value = PPATH.lift; PU.uPathOff.value.set(PPATH.ox, PPATH.oy);
  worldsB.setWorld(ch);
  cubeRestart(portalCube, false);
  portal.userData.next = next; portal.userData.active = true; portal.userData.born = state.clockNow; portal.userData.big = big ? 1.9 : 1; portal.userData.whoosh = false;
  portal.scale.setScalar(0.01); portal.visible = true;
  return true;
}
function closePortal() { portal.userData.active = false; portal.visible = false; worldsB.setWorld(null); skyNext.visible = false; depthReset.visible = false; }
function enterPortal() {
  const next = portal.userData.next;
  closePortal();
  enterWorld(next, PPATH, true);
}
// Make chapter `next` the world you're in. Its flight path continues the one you're on from where you are (any
// difference in climb rate is eased out over a second). Through a portal, everything is already exactly as you saw
// it inside the ring, so nothing changes; otherwise (out of the eye's darkness) the sky is built at once.
function enterWorld(next, P, viaPortal) {
  headWorld(head);
  const z = rig.position.z, ch = CHAPTERS[next];
  if (!P) P = joinPath(ch, z);
  if (state.mode === 'journey') {
    state.ycv += state.curSpeed * (pathDYFor(P)(z) - pathDYFor(PATH)(z));   // (moving toward -z)
    state.yc += pathXY(z)[1] - pathFor(P)(z)[1];
  }
  Object.assign(PATH, P);
  clearEyesAhead(!viaPortal); creatures.clear(head, !viaPortal);   // (through a portal: only what lay hidden behind it; out of the eye's darkness: all)
  applyChapter(next);
  if (viaPortal) cubeAdopt(mainCube, portalCube); else cubeRestart(mainCube, true);
  U.uAppear.value = 1;
  state.melt = state.meltTarget = state.meltBase = 0; state.invert = state.invertTarget = 0; state.fold = 0;
  if (state.mode === 'pilot') state.pilotNext = null;
  if (viaPortal) music.portalCross(); else music.collapseSound(0.6);
}
// The world caves in on itself (1.6 s), the new one is born out of the wreckage (2.2 s)
const COLLAPSE_IN = 2.0, COLLAPSE_OUT = 2.6;
function collapseInto(next, onSwitch) {
  if (state.tr.phase === 'in') return;
  if (state.dive && state.dive.phase !== 'approach') return;   // already inside the eye
  cancelDive();
  state.tr = { phase: 'in', c: state.tr.phase === 'out' ? state.tr.c : 0, kind: Math.floor(Math.random() * 4), next, onSwitch };
  closePortal();
  music.collapseSound(COLLAPSE_IN);
  for (const b of birds) b.v.multiplyScalar(0.3);
}
function updateCollapse(dt) {
  const tr = state.tr;
  if (tr.phase === 'in') {
    tr.c += dt / COLLAPSE_IN;
    if (tr.c >= 1) {
      tr.c = 1; tr.phase = 'out';
      if (tr.onSwitch) tr.onSwitch(); else enterWorld(tr.next, null, false);
      if (state.tr !== tr) return;   // the switch went back to the start screen
      state.flash = 0.15; state.waveAge = 0; headWorld(head); U.uWaveOrigin.value.copy(head);
      for (const b of birds) b.v.add(tmp.randomDirection().multiplyScalar(5));
      for (const e of eyeData) e.blink = 1;
    }
  } else if (tr.phase === 'out') {
    tr.c -= dt / COLLAPSE_OUT;
    if (tr.c <= 0) { tr.c = 0; tr.phase = 'none'; }
  }
  const c = tr.c;
  U.uCollapse.value = c * c * (3 - 2 * c);   // ease in and out both ways, no snap
  U.uCollapseKind.value = tr.kind;
}
const pn = new THREE.Vector3(), pu = new THREE.Vector3(), pv = new THREE.Vector3(), pAxis = new THREE.Vector3(), pCorner = [0, 1, 2, 3].map(() => new THREE.Vector3());
const coneView = new THREE.Frustum();
function updatePortal(dt) {
  if (!portal.userData.active) return;
  const ud = portal.userData, age = state.clockNow - ud.born;
  const rel = tmp.copy(head).sub(portal.position), along = rel.dot(ud.normal);
  const lateral = rel.addScaledVector(ud.normal, -along).length(), dist = -along;   // dist: how far in front of the ring you are
  // it opens over a second and a half; in the last few metres it widens, so it fills your whole view as you reach it
  const grow = Math.min(1, age / 1.5), engulf = THREE.MathUtils.clamp((7 - dist) / 7, 0, 1);
  const s = ud.big * (0.01 + grow * (1 + 0.04 * Math.sin(age * 4))) * (1 + 1.8 * engulf * engulf);
  portal.scale.setScalar(s);
  portalMask.material.depthTest = !(ud.big > 1 || dist < 7);   // (drawn first: nothing of this world gets in front of it)
  rim2.rotation.z += dt * 0.7; rim3.rotation.z -= dt * 0.4;
  rimMat.color.setHSL((state.hue + age * 0.2) % 1, 1, 0.6); rimMat.opacity = 1 - engulf;
  // go through while it still covers everything ahead (right at the ring the camera's near plane would clip it)
  const reach = 0.6 + Math.max(0, state.curSpeed) * dt * 1.5;
  if (!ud.whoosh && dist > 0 && dist / Math.max(0.5, state.curSpeed) < 1.6) { ud.whoosh = true; music.portalApproach(Math.max(0.4, dist / Math.max(0.5, state.curSpeed))); }
  const inside = state.mode === 'journey' || lateral < PORTAL_R * s * 1.05;
  if (dist < reach && dist > -0.3 && inside) { enterPortal(); return; }
  if (state.mode === 'pilot' && portal.position.distanceTo(head) > 120) closePortal();
}
// the next world is only built where it can show through the ring: a view cone from your head through it
function updatePortalWorld() {
  const on = portal.visible && portal.userData.active;
  depthReset.visible = on;
  if (!on) { worldsB.update(camera, head, false); return; }
  const ud = portal.userData, r = PORTAL_R * portal.scale.x * 1.2;
  pn.copy(ud.normal); const dist = -tmp.copy(head).sub(portal.position).dot(pn);
  if (dist < r * 1.2) { worldsB.update(camera, head, true); return; }   // nearly there: it fills the view anyway
  pu.set(0, 1, 0).cross(pn).normalize(); pv.crossVectors(pn, pu);
  pCorner[0].copy(portal.position).addScaledVector(pu, r).addScaledVector(pv, r);
  pCorner[1].copy(portal.position).addScaledVector(pu, -r).addScaledVector(pv, r);
  pCorner[2].copy(portal.position).addScaledVector(pu, -r).addScaledVector(pv, -r);
  pCorner[3].copy(portal.position).addScaledVector(pu, r).addScaledVector(pv, -r);
  pAxis.copy(portal.position).addScaledVector(pn, 10);
  const P = coneView.planes;
  for (let k = 0; k < 4; k++) {
    P[k].setFromCoplanarPoints(head, pCorner[k], pCorner[(k + 1) % 4]);
    if (P[k].distanceToPoint(pAxis) < 0) P[k].negate();
    P[k].constant += 3;   // a little margin
  }
  P[4].setFromNormalAndCoplanarPoint(pn, portal.position); P[4].constant += 3;   // only what's beyond the ring
  P[5].setFromNormalAndCoplanarPoint(tmp2.copy(pn).negate(), tmp3.copy(portal.position).addScaledVector(pn, 1500));
  worldsB.update(camera, head, true, coneView);
}

// =====================================================================
// Powers (yours) and happenings (the world's)
// =====================================================================
function shockwave(originWorld, dirWorld) {
  state.waveAge = 0; U.uWaveOrigin.value.copy(originWorld);
  rig.updateMatrixWorld();
  const local = rig.worldToLocal(tmp3.copy(originWorld)).clone();
  const fwd = (dirWorld ? dirWorld.clone() : headForward(new THREE.Vector3())).applyQuaternion(rig.quaternion.clone().invert()).normalize();
  burstSparks(local, fwd);
  music.shockSound();
  for (const b of birds) b.v.add(tmp2.copy(b.p).sub(local).normalize().multiplyScalar(9));
  for (const e of eyeData) e.blink = 1;
}
function mutate(quiet) {
  if (CHAPTERS[state.chapter].reality) { state.bendBoost += 0.1; state.flash = Math.max(state.flash, 0.35); }
  dnaTarget.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1));
  state.hueVel += rand(0.5, 0.9); if (!quiet) state.flash = Math.max(state.flash, 0.3);
  if (!quiet) music.mutateSound();
}
function cycleFold() {
  state.fold = FOLDS[(FOLDS.indexOf(state.fold) + 1) % FOLDS.length];
  state.flash = Math.max(state.flash, 0.3); music.kaleidoSound(state.fold);
}
function toggleMelt() {
  state.meltTarget = state.meltTarget > 0.5 ? 0 : 1; state.meltBase = state.meltTarget;
  music.meltSound(state.meltTarget > 0.5); state.flash = Math.max(state.flash, 0.3);
}
// Y: slow time right down (the world, the music, everything), and back again (on its own after a while)
let slowTimer = null;
function toggleSlow() {
  const on = state.timeTarget > 0.5;
  state.timeTarget = on ? 0.22 : 1; music.slow(on); music.slowSound(on); state.flash = Math.max(state.flash, 0.2);
  if (slowTimer) slowTimer.at = -1;
  if (on) { const t = { at: state.clockNow + 20, fn: () => { if (state.timeTarget < 0.5) { state.timeTarget = 1; music.slow(false); music.slowSound(false); } } }; state.timers.push(t); slowTimer = t; }
}
function changeSky() {
  if (state.skyFading) return;
  let s; do { s = Math.floor(Math.random() * SKIES); } while (s === U.uSky.value);
  U.uSky2.value = s; state.skyFading = true; state.skyMix = 0;
}
const HAPPENINGS = {
  mutate: () => mutate(true),
  sky: changeSky,
  fold: () => { state.fold = pick(FOLDS.filter(f => f !== state.fold)); state.flash = Math.max(state.flash, 0.25); },
  melt: () => { state.meltTarget = 1; music.setMelt(1); later(rand(8, 14), () => { state.meltTarget = state.meltBase; music.setMelt(state.meltBase); }); },
  invert: () => { state.invertTarget = 1; music.invertSound(); later(rand(6, 10), () => { state.invertTarget = 0; }); },
  eyeStorm: () => {
    if (state.eyeMode !== 'lots') { HAPPENINGS.hueSpin(); return; }   // swarms of eyes only with "Lots"
    state.eyes = 1; later(rand(12, 18), () => { state.eyes = state.eyesBase; });
  },
  hueSpin: () => { state.hueVel += rand(0.8, 1.6); },
  ripple: () => { headWorld(head); headForward(tmp); shockwave(tmp2.copy(head).addScaledVector(tmp, rand(25, 40))); },
  slowmo: () => { state.timeTarget = 0.25; music.slow(true); later(rand(6, 9), () => { state.timeTarget = 1; music.slow(false); }); },
  swarm: () => { headForward(tmp); for (const b of birds) b.v.addScaledVector(tmp, rand(6, 14)).add(tmp2.randomDirection().multiplyScalar(3)); },
};
const HAPPENING_NAMES = Object.keys(HAPPENINGS);
let lastHappening = '';
// Eyes: Off / Some / Lots on the start screen, plus a quick hide/show toggle while flying
function eyeLevel(ch) { return state.eyeMode === 'off' ? 0 : state.eyeMode === 'lots' ? ch.eyes : (ch.eyesSome ?? ch.eyes * 0.3); }
function toggleEyes() { state.eyesHidden = !state.eyesHidden; state.flash = Math.max(state.flash, 0.15); }
function happen() {
  // only events that change light and colour happen by themselves; shape changes are yours (A, B, Y)
  const name = pick(HAPPENING_NAMES.filter(n => n !== lastHappening && !['swarm', 'fold', 'mutate', 'melt', 'invert', 'slowmo'].includes(n)));
  lastHappening = name; HAPPENINGS[name]();
}

// =====================================================================
// XR input
// =====================================================================
const controllers = [];
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  c.userData = { hand: null, trigger: false, isHand: false, lastSelect: -9 };
  c.addEventListener('connected', e => { c.userData.hand = e.data.handedness; c.userData.isHand = !!e.data.hand; });
  c.addEventListener('disconnected', () => { c.userData.hand = null; c.userData.trigger = false; });
  c.addEventListener('selectstart', () => {
    if (menuMesh.visible) { menuSelect(c); return; }
    const now = state.clockNow, dbl = now - c.userData.lastSelect < 0.4;
    c.userData.lastSelect = now;
    if (c.userData.hand === 'left') {
      if (c.userData.isHand && dbl) openPortal();
      else { c.updateMatrixWorld(); shockwave(c.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()))); }
    } else {
      c.userData.trigger = true; music.summonSound();
      if (c.userData.isHand && dbl) mutate();
    }
  });
  c.addEventListener('selectend', () => { c.userData.trigger = false; });
  rig.add(c); controllers.push(c);
}
const prevButtons = new Map();
const input = { lx: 0, ly: 0, rx: 0, ry: 0, snapReady: true };
function readXRInput() {
  const session = renderer.xr.getSession(); if (session) processInputSources(session.inputSources);
}
function processInputSources(sources) {
  let boost = false; input.lx = input.ly = input.rx = input.ry = 0;
  for (const src of sources) {
    const gp = src.gamepad; if (!gp) continue;
    const dz = v => (Math.abs(v) < 0.15 ? 0 : v);
    const x = dz(gp.axes[2] || 0), y = dz(gp.axes[3] || 0);
    if (src.handedness === 'left') { input.lx = x; input.ly = y; } else if (src.handedness === 'right') { input.rx = x; input.ry = y; }
    if (!src.hand && gp.buttons[1] && gp.buttons[1].pressed) boost = true;
    const key = src.handedness + (src.hand ? '-hand' : ''), prev = prevButtons.get(key) || [];
    if (src.handedness === 'left' && !src.hand) {   // hold the left stick down for a second: back to the start screen
      const down = !!(gp.buttons[3] && gp.buttons[3].pressed), now = performance.now();
      if (down && state.started) { if (!stickHold.at) stickHold.at = now; else if (!stickHold.fired && now - stickHold.at > 900) { stickHold.fired = true; backToMenu(); } }
      if (!down) { stickHold.at = 0; stickHold.fired = false; }
    }
    const pressed = i => gp.buttons[i] && gp.buttons[i].pressed && !prev[i];
    const buzz = () => { try { const h = gp.hapticActuators && gp.hapticActuators[0]; if (h && h.pulse) { const p = h.pulse(0.7, 70); if (p && p.catch) p.catch(() => {}); } } catch (e) {} };
    if (!state.started) { prevButtons.set(key, Array.from(gp.buttons, b => b.pressed)); continue; }
    if ([4, 5].some(pressed) || (src.handedness === 'right' && !src.hand && pressed(3))) buzz();
    if (src.handedness === 'right') { if (pressed(4)) mutate(); if (pressed(5)) cycleFold(); if (!src.hand && pressed(3)) toggleEyes(); }
    if (src.handedness === 'left') { if (pressed(4)) openPortal(); if (pressed(5)) toggleSlow(); }
    prevButtons.set(key, Array.from(gp.buttons, b => b.pressed));
  }
  state.boostHeld = boost;
}

// =====================================================================
// Desktop preview input
// =====================================================================
let yaw = 0, pitch = 0, drag = null;
const mouse = new THREE.Vector2(), keys = new Set(), raycaster = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!drag) return;
  yaw += (e.clientX - drag.x) * 0.004; pitch += (e.clientY - drag.y) * 0.004;
  pitch = THREE.MathUtils.clamp(pitch, -1.5, 1.5); drag = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', () => (drag = null));
function mouseWorld(dist) { raycaster.setFromCamera(mouse, camera); return raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, dist); }
addEventListener('keydown', e => {
  if (e.code === 'Escape' && state.started && !renderer.xr.isPresenting) { backToMenu(); return; }
  if (e.repeat || !state.started) return;
  keys.add(e.code);
  if (e.code === 'Digit1') shockwave(mouseWorld(3));
  if (e.code === 'Digit2') mutate();
  if (e.code === 'Digit3') cycleFold();
  if (e.code === 'Digit4') toggleSlow();
  if (e.code === 'Digit5') happen();
  if (e.code === 'KeyN' || e.code === 'Space' || e.code === 'KeyX') { e.preventDefault(); openPortal(); }
  // same letters as the Quest buttons (A strafes in Pilot, so it mutates only in Journey)
  if (e.code === 'KeyB') cycleFold();
  if (e.code === 'KeyY') toggleSlow();
  if (e.code === 'KeyA' && state.mode === 'journey') mutate();
  if (e.code === 'KeyF') music.summonSound();
  if (e.code === 'KeyM') music.toggle();
  if (e.code === 'KeyI') toggleEyes();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  if (!renderer.xr.isPresenting) moteMat.uniforms.uScale.value = trailMat.uniforms.uScale.value = innerHeight;
});
function readDesktopInput() {
  const k = c => (keys.has(c) ? 1 : 0);
  input.lx = k('KeyD') - k('KeyA'); input.ly = k('KeyS') - k('KeyW');
  input.ry = k('KeyQ') - k('KeyE'); input.rx = 0;
  state.boostHeld = keys.has('ShiftLeft') || keys.has('ShiftRight');
}

// =====================================================================
// Start / sessions
// =====================================================================
const overlay = document.getElementById('overlay');
const btnVR = document.getElementById('btnVR'), btnMR = document.getElementById('btnMR'), btnFlat = document.getElementById('btnFlat');
const radio = name => document.querySelector(`input[name="${name}"]:checked`).value;
function readOptions() {
  state.mode = radio('mode'); state.speedSetting = parseFloat(radio('speed'));
  state.comfort = radio('comfort') === 'on'; state.quality = radio('quality');
  state.eyeMode = radio('eyes'); state.eyesHidden = false;
  perf.grace = 1.5; applyPerf();
}

// Frame-rate guard. One quality dial (perf.res, 0..1). It judges by missed frames (a frame that took more than
// one and a half refreshes), not by the average frame time, which jitters around the budget even when nothing is
// being drawn. More than about one frame in eight missed over a second and a half: a step down. Almost none for a
// few seconds: a small step back up (never above a level that failed in this world).
// The dial never touches the worlds themselves (their shapes, how far you see, their detail): only the Quest's own
// softening of the outer edges of your view, and, at the very bottom, how often the sky's snapshots are refreshed.
const perf = { res: 1, ceil: 1, t: 0, win: 0, drops: 0, frames: 0, good: 0, grace: 0, rate: 72, failAt: -99, level: 0 };
const clamp01 = x => Math.min(1, Math.max(0, x));
perf.detail = () => 1;
perf.fov = () => clamp01((0.85 - perf.res) / 0.85) * 0.5;
perf.lite = () => 0;
perf.skyEvery = () => (perf.res < 0.25 ? 2 : 1);   // sky cube: a face every frame, or every other frame
function applyPerf() {
  U.uSteps.value = 64; U.uShadows.value = 0;
  U.uLite.value = perf.lite();
  if (renderer.xr.isPresenting) renderer.xr.setFoveation(perf.fov());
}
function perfWatch(rawDt) {
  if (!renderer.xr.isPresenting || state.paused || !state.started || rawDt <= 0 || rawDt > 0.25) return;
  perf.t += rawDt;
  if (perf.grace > 0) { perf.grace -= rawDt; return; }   // let a change settle before judging it
  perf.frames++; if (rawDt > 1.5 / perf.rate) perf.drops++;
  perf.win += rawDt;
  if (perf.win < 1.5) return;
  const missed = perf.drops / perf.frames;
  perf.win = perf.frames = perf.drops = 0;
  if (missed > 0.12) {
    if (perf.res > 0.001) { perf.ceil = Math.max(0, perf.res - 0.05); perf.failAt = perf.t; perf.res = Math.max(0, perf.res - 0.15); applyPerf(); }
    perf.good = 0; perf.grace = 0.5;
  } else if (missed < 0.03) {
    perf.good += 1.5;
    if (perf.good >= 4.5) { if (perf.res < perf.ceil - 0.001) { perf.res = Math.min(perf.ceil, perf.res + 0.05); applyPerf(); perf.grace = 0.3; } perf.good = 0; }
  } else perf.good = 0;
}

// Pause while the Quest menu is open or the app is hidden.
function setPaused(p) {
  if (state.paused === p) return;
  state.paused = p;
  if (music.ctx) (p ? music.ctx.suspend() : music.ctx.resume()).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!renderer.xr.isPresenting) setPaused(document.hidden); });
function begin() {
  overlay.classList.add('hidden'); state.started = true; if (document.activeElement) document.activeElement.blur();
  CHAPTERS = makeJourney(); Object.assign(PATH, { amp: AMP, bob: SPACE[10].bob, lift: SPACE[10].lift, ox: 0, oy: 0 }); cancelDive();
  state.s = 0; state.yawOffset = 0; state.heading = 0; rig.position.set(0, 0, 0); state.vel.set(0, 0, 0); state.timers = []; state.yc = state.ycv = 0; state.pilotNext = null;
  closePortal(); state.tr = { phase: 'none', c: 0, kind: 0, next: 0 }; U.uCollapse.value = 0;
  worlds.prepare(CHAPTERS);   // start building the fractal worlds' geometry now
  for (const e of eyeData) { e.alive = false; e.vis = 0; }
  headWorld(head); creatures.clear(head, true);
  applyChapter(0); cubeRestart(mainCube, true); music.start();
}
// =====================================================================
// Rendering. The landscapes are real 3D geometry (worlds.js), drawn at full headset resolution.
// The sky depends only on direction, so it's rendered into cube maps, a face per frame, as complete snapshots
// that are cross-faded: seamless in every direction, the same for both eyes, and far cheaper than drawing it per
// eye every frame. The landscape's distance haze samples the same cube maps.
// =====================================================================
const SKY_FACE = 1280, PORTAL_FACE = 768;
const cubeRig = new THREE.CubeCamera(0.1, 100, new THREE.WebGLCubeRenderTarget(4));   // (only for its six face cameras)
cubeRig.coordinateSystem = renderer.coordinateSystem; cubeRig.updateCoordinateSystem(); cubeRig.updateMatrixWorld(true);
const cubeCams = cubeRig.children;
const isVec = v => !!v && (v.isVector2 || v.isVector3 || v.isVector4 || v.isMatrix4 || v.isColor);
function makeSkyCube(size, src) {
  const rts = [0, 1, 2].map(() => new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false }));
  const uni = {}; for (const k in src) uni[k] = { value: isVec(src[k].value) ? src[k].value.clone() : src[k].value };
  const sc = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({ uniforms: uni, vertexShader: SH.worldVert, fragmentShader: SH.worldFrag, side: THREE.BackSide, depthTest: false, depthWrite: false }));
  m.frustumCulled = false; sc.add(m);
  return { rts, uni, src, sc, disp: { tSkyA: { value: null }, tSkyB: { value: null }, uSkyF: { value: 0 } }, A: null, B: null, build: null, face: 0 };
}
const mainCube = makeSkyCube(SKY_FACE, U), portalCube = makeSkyCube(PORTAL_FACE, PU);
Object.assign(eyeMat.uniforms, { tSkyA: mainCube.disp.tSkyA, tSkyB: mainCube.disp.tSkyB, uSkyF: mainCube.disp.uSkyF, uFog: U.uFog });   // eyes sit in this world's haze
// the open space round the flight line at z (where the worlds are cut away): creatures keep inside it
const corridorAt = z => U.uCorridor.value * (1 + U.uChamber.value * (0.5 + 0.5 * Math.sin(z * 0.021 + 1.3 * Math.sin(z * 0.007))));
const creatures = createCreatures({ scene, U, sky: mainCube.disp, pathXY, corridorAt });
// one or more faces of the snapshot being built; shows A -> B cross-faded by how far the next one has got
function cubeStep(C, faces) {
  if (!C.build) {   // a new snapshot: every face of it sees the sky at the same moment
    const shown = new Set([mainCube.A, mainCube.B, portalCube.A, portalCube.B]);
    C.build = C.rts.find(r => !shown.has(r.texture)); C.face = 0;
    for (const k in C.src) { const v = C.src[k].value; if (isVec(v)) C.uni[k].value.copy(v); else C.uni[k].value = v; }
    C.uni.uBgOnly.value = 1; C.uni.uFold.value = 0; C.uni.uMtn.value = 0; C.uni.uPix.value = 0; C.uni.uSkipRect.value.set(-1, -1, -1, -1);
  }
  for (let n = 0; n < faces && C.face < 6; n++, C.face++) { renderer.setRenderTarget(C.build, C.face); renderer.render(C.sc, cubeCams[C.face]); }
  if (C.face >= 6) { const t = C.build.texture; C.build = null; C.A = C.B || t; C.B = t; }
  C.disp.tSkyA.value = C.A; C.disp.tSkyB.value = C.B; C.disp.uSkyF.value = C.build && C.A ? C.face / 6 : 0;
}
// start over (a new world without a portal): with `now`, the first snapshot is built straight away
function cubeRestart(C, now) {
  C.A = C.B = null; C.build = null; C.disp.tSkyA.value = C.disp.tSkyB.value = null;
  if (now) { const xrOn = renderer.xr.enabled, prev = renderer.getRenderTarget(); renderer.xr.enabled = false; cubeStep(C, 6); renderer.xr.enabled = xrOn; renderer.setRenderTarget(prev); }
}
// through the portal: its sky becomes the main sky, exactly as it was
function cubeAdopt(main, from) {
  main.A = main.B = from.B || from.A; main.build = null; from.A = from.B = null; from.build = null;
  main.disp.tSkyA.value = main.disp.tSkyB.value = main.A; main.disp.uSkyF.value = 0;
}
// the sky as you see it: a big sphere round your head, drawn behind everything else (and, for the main sky, not
// inside the portal; the portal's own sky only inside it)
const skyGeo = new THREE.SphereGeometry(800, 64, 32);
const skyDisp = (disp, func) => { const m = new THREE.ShaderMaterial({ uniforms: disp, vertexShader: SH.skyCubeVert, fragmentShader: SH.skyCubeFrag, side: THREE.BackSide, depthWrite: false });
  if (func !== undefined) { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = func; m.stencilZPass = m.stencilZFail = m.stencilFail = THREE.KeepStencilOp; } return m; };
const skyMain = new THREE.Mesh(skyGeo, skyDisp(mainCube.disp, THREE.NotEqualStencilFunc)); skyMain.renderOrder = 50; skyMain.frustumCulled = false; scene.add(skyMain);
const skyNext = new THREE.Mesh(skyGeo, skyDisp(portalCube.disp, THREE.EqualStencilFunc)); skyNext.renderOrder = 45; skyNext.frustumCulled = false; skyNext.visible = false; scene.add(skyNext);
const SKY_LAYER_HIDDEN = 5;
sky.layers.set(SKY_LAYER_HIDDEN);   // (the old sky sphere only flags whether a world is showing: hidden in the start-panel lobby and in passthrough)
const mkCam = () => { const c = new THREE.PerspectiveCamera(); c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; return c; };
const eyeCam = [mkCam(), mkCam()];
const fit = (rt, w, h) => { if (rt.width !== w || rt.height !== h) rt.setSize(w, h); };
const px4 = v => Math.max(64, Math.round(v / 4) * 4);
const worlds = createWorlds({ SH, U, scene, camera, pathXY, detail: () => perf.detail(), sky: mainCube.disp });
// the next world, seen through the portal: the same builder, drawn only inside the ring
const worldsB = createWorlds({ SH, U: PU, scene, camera, pathXY: pathXYNext, detail: () => perf.detail(), sky: portalCube.disp, stencil: true, order: 20 });
// Kaleidoscope with real geometry: draw sky + landscape per eye into a texture (with a wider view, so folded
// directions still land inside it), then a composite per eye folds every view direction into it.
const compMats = [0, 1].map(i => new THREE.ShaderMaterial({
  uniforms: { tWorld: { value: null }, uSize: { value: new THREE.Vector2(64, 64) }, tInset: { value: null }, uInSize: { value: new THREE.Vector2(64, 64) }, uInRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uInOn: { value: 0 },
              tFold: { value: null }, uVP: { value: new THREE.Matrix4() }, uFoldOn: { value: 1 }, uTime: U.uTime, uFold: U.uFold, uKAxis: U.uKAxis },
  vertexShader: SH.compositeVert, fragmentShader: SH.compositeFrag, side: THREE.BackSide, depthWrite: false, depthTest: false }));
const comps = compMats.map((m, i) => { const o = new THREE.Mesh(new THREE.SphereGeometry(35, 48, 24), m); o.layers.set(i + 1); o.frustumCulled = false; o.renderOrder = -1; o.visible = false; scene.add(o); return o; });
const foldRT = [0, 1].map(() => new THREE.WebGLRenderTarget(64, 64, { samples: 4, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
const foldScene = new THREE.Scene();
const foldBg = new THREE.Mesh(skyGeo, skyDisp(mainCube.disp)); foldBg.frustumCulled = false; foldBg.renderOrder = -1; foldScene.add(foldBg);
const WIDEN = new THREE.Matrix4().makeScale(0.78, 0.78, 1);   // ~28% wider view for the folded pass
const folding = () => U.uFold.value > 0 && sky.visible && !state.passthrough;
let meshWorlds = true;   // (kept for the test harness)
let skyTick = 0;
// Before the main pass: the sky's next cube faces, and (kaleidoscope) the folded view per eye.
function renderBackground() {
  const xr = renderer.xr, inXR = xr.isPresenting;
  let cams;
  if (inXR) { xr.updateCamera(camera); cams = xr.getCamera().cameras; }
  else { rig.updateMatrixWorld(true); camera.updateMatrixWorld(); cams = [camera]; }
  headWorld(head); U.uHead.value.copy(head);
  const want = sky.visible, fold = want && folding();
  skyMain.position.copy(head); skyNext.position.copy(head); foldBg.position.copy(head);
  skyMain.visible = want && !fold;
  comps.forEach((o, i) => { o.visible = fold && !!cams[i]; o.position.copy(head); o.layers.set(inXR ? i + 1 : (i === 0 ? 0 : 7)); });
  const prevRT = renderer.getRenderTarget();
  xr.enabled = false;
  if (want && (++skyTick % perf.skyEvery() === 0 || !mainCube.B)) cubeStep(mainCube, 1);
  if (portal.visible) cubeStep(portalCube, 1);   // (a face a frame: the ring is still tiny while its first snapshot is built)
  skyNext.visible = portal.visible && !!portalCube.B;
  if (fold) {
    foldScene.add(worlds.group);   // (taken back below)
    const canvas = renderer.domElement, vpW = inXR ? cams[0].viewport.z : canvas.width, vpH = inXR ? cams[0].viewport.w : canvas.height;
    for (let i = 0; i < Math.min(2, cams.length); i++) {
      const ec = eyeCam[i], src = cams[i];
      ec.matrixWorld.copy(src.matrixWorld); ec.matrixWorldInverse.copy(src.matrixWorldInverse);
      ec.projectionMatrix.copy(src.projectionMatrix).premultiply(WIDEN); ec.projectionMatrixInverse.copy(ec.projectionMatrix).invert();
      fit(foldRT[i], px4(vpW), px4(vpH));
      worlds.update(ec, head, true);
      renderer.setRenderTarget(foldRT[i]); renderer.clear(); renderer.render(foldScene, ec);
      const m = compMats[i].uniforms; m.uFoldOn.value = 1; m.tFold.value = foldRT[i].texture;
      m.uVP.value.multiplyMatrices(ec.projectionMatrix, ec.matrixWorldInverse);
    }
    scene.add(worlds.group);
  }
  xr.enabled = true;
  renderer.setRenderTarget(prevRT);
  return fold;
}

// ---- Temporary headset diagnostics (installed store app only): performance numbers, sent to the developer's Mac ----
const DIAG_URL = 'https://amp-markers-mix-wake.trycloudflare.com/log';
const diag = { frames: 0, slow: 0, dtSum: 0, cpuSum: 0, cpuMax: 0, stalls: 0, gpuWorld: [], gpuMain: [], pending: [], last: 0, ext: undefined, gpu: '' };
const diagOn = () => window.getDigitalGoodsService !== undefined || /[?&]diag\b/.test(location.search);
function diagSend(kind) {
  if (!diagOn()) return;
  const s = renderer.xr.getSession(), bl = renderer.xr.getBaseLayer && renderer.xr.getBaseLayer(), cams = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras : [];
  const med = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return +b[b.length >> 1].toFixed(2); };
  const body = { kind, v: 35, t: +perf.t.toFixed(1), cpuMs: diag.frames ? +(diag.cpuSum / diag.frames).toFixed(2) : null, cpuMax: +diag.cpuMax.toFixed(1), stalls: diag.stalls, eyesOut: eyes.count, ua: navigator.userAgent, gpu: diag.gpu,
    fb: bl ? [bl.framebufferWidth || bl.textureWidth, bl.framebufferHeight || bl.textureHeight] : null, eye: cams[0] ? [cams[0].viewport.z, cams[0].viewport.w] : null,
    rates: s && s.supportedFrameRates ? [...s.supportedFrameRates] : null, rate: s ? s.frameRate : null,
    q: +perf.res.toFixed(3), detail: +perf.detail().toFixed(2), fov: +perf.fov().toFixed(2), lite: perf.lite(), ceil: +perf.ceil.toFixed(3),
    sky: SKY_FACE, tris: worlds.stats.tris, draws: worlds.stats.draws, trisB: portal.visible ? worldsB.stats.tris : 0, portal: portal.visible,
    frames: diag.frames, avgMs: diag.frames ? +(diag.dtSum / diag.frames * 1000).toFixed(2) : null, slowPct: diag.frames ? +(100 * diag.slow / diag.frames).toFixed(1) : null,
    gpuWorldMs: med(diag.gpuWorld), gpuMainMs: med(diag.gpuMain), world: CHAPTERS[state.chapter] && CHAPTERS[state.chapter].world, started: state.started, menu: menuMesh.visible };
  diag.frames = diag.slow = diag.dtSum = diag.cpuSum = diag.cpuMax = diag.stalls = 0; diag.gpuWorld = []; diag.gpuMain = [];
  fetch(DIAG_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify(body) }).catch(() => {});
}
function diagBegin(kind) {   // GPU timer around a pass, every 15th frame
  if (!diagOn() || !renderer.xr.isPresenting) return null;
  const gl = renderer.getContext();
  if (diag.ext === undefined) {
    diag.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const ri = gl.getExtension('WEBGL_debug_renderer_info'); diag.gpu = ri ? gl.getParameter(ri.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }
  if (!diag.ext || diag.frames % 15 !== 0 || diag.pending.length > 6) return null;
  const q = gl.createQuery(); gl.beginQuery(diag.ext.TIME_ELAPSED_EXT, q); return { q, kind };
}
function diagEnd(h) { if (!h) return; const gl = renderer.getContext(); gl.endQuery(diag.ext.TIME_ELAPSED_EXT); diag.pending.push(h); }
function diagFrame(rawDt, cpuMs) {
  if (!diagOn() || !renderer.xr.isPresenting) return;
  diag.frames++; diag.dtSum += rawDt; if (rawDt > 1.5 / (perf.rate || 72)) diag.slow++;
  diag.cpuSum += cpuMs; diag.cpuMax = Math.max(diag.cpuMax, cpuMs); if (rawDt >= 0.1) diag.stalls++;
  if (diag.ext) {
    const gl = renderer.getContext(), disjoint = gl.getParameter(diag.ext.GPU_DISJOINT_EXT);
    diag.pending = diag.pending.filter(h => {
      if (!gl.getQueryParameter(h.q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!disjoint) (h.kind === 'world' ? diag.gpuWorld : diag.gpuMain).push(gl.getQueryParameter(h.q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(h.q); return false;
    });
  }
  const now = performance.now(); if (now - diag.last > 5000) { diag.last = now; diagSend(state.started ? 'play' : 'menu'); }
}

// =====================================================================
// In-VR start panel (store app): same choices as the web start screen, picked with the controller ray or a pinch.
// Drawn while nothing else is rendering, at full headset resolution, with large type.
// =====================================================================
const MENU_W = 1600, PANEL_W = 1.4, PANEL_DIST = 1.6;
let MENU_H = 1400;
const menuCanvas = document.createElement('canvas'); menuCanvas.width = MENU_W; menuCanvas.height = MENU_H;
const mctx = menuCanvas.getContext('2d');
const MENU_OPTS = [
  { name: 'mode', label: 'Mode', small: 'Journey flies you on a 12-minute ride; in Pilot you steer, forever.', choices: [['journey', 'Journey'], ['pilot', 'Pilot']] },
  { name: 'speed', label: 'Speed', choices: [['0.55', 'Gentle'], ['1', 'Normal'], ['1.7', 'Wild']] },
  { name: 'comfort', label: 'Comfort vignette', small: "Darkens the edges when you're moving fast.", choices: [['on', 'On'], ['off', 'Off']] },
  { name: 'eyes', label: 'Eyes', small: 'The floating eyes that watch you in some worlds.', choices: [['off', 'Off'], ['some', 'Some'], ['lots', 'Lots']] },
  { name: 'quality', label: 'Quality', choices: [['smooth', 'Smooth'], ['sharp', 'Sharp']] },
];
const MENU_POWERS = [...document.querySelectorAll('details li')].filter(li => !li.textContent.startsWith('On screen'))
  .map(li => [...li.childNodes].map(n => ({ t: n.textContent, b: n.nodeName === 'B' })));
let menuHits = [], menuHover = [null, null], menuPlaceIn = 0;
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (mctx.measureText(t).width > maxW && line) { mctx.fillText(line, x, y); y += lh; line = w; } else line = t; }
  if (line) { mctx.fillText(line, x, y); y += lh; }
  return y;
}
function wrapRich(parts, x, y, maxW, lh, font, boldFont, col, boldCol) {   // word wrap with bold runs (the button names)
  const words = []; for (const p of parts) for (const w of p.t.split(/(\s+)/)) if (w) words.push({ w, b: p.b });
  let cx = x;
  for (const { w, b } of words) {
    mctx.font = b ? boldFont : font;
    if (/^\s+$/.test(w)) { if (cx > x) cx += mctx.measureText(' ').width; continue; }
    const ww = mctx.measureText(w).width;
    if (cx + ww > x + maxW && cx > x) { y += lh; cx = x; }
    mctx.fillStyle = b ? boldCol : col; mctx.fillText(w, cx, y); cx += ww;
  }
  return y + lh;
}
function roundRect(x, y, w, h, r) { mctx.beginPath(); mctx.roundRect(x, y, w, h, r); }
const F = (px, wgt = 400) => `${wgt} ${px}px system-ui, -apple-system, Roboto, "Segoe UI", sans-serif`;
function drawVRMenu() {
  const c = mctx, hov = new Set(menuHover.filter(Boolean)); menuHits = [];
  c.clearRect(0, 0, MENU_W, MENU_H);
  roundRect(4, 4, MENU_W - 8, MENU_H - 8, 56);
  const bg = c.createLinearGradient(0, 0, 0, MENU_H); bg.addColorStop(0, '#1f0b36'); bg.addColorStop(1, '#0b0618');
  c.fillStyle = bg; c.fill(); c.strokeStyle = 'rgba(196,139,255,0.55)'; c.lineWidth = 4; c.stroke();
  c.textBaseline = 'alphabetic';
  // title
  c.textAlign = 'center'; c.font = F(92, 300);
  const g = c.createLinearGradient(MENU_W / 2 - 420, 0, MENU_W / 2 + 420, 0);
  ['#c48bff', '#5ee6d0', '#ffd36e', '#ff6fb5'].forEach((col, i) => g.addColorStop(i / 3, col));
  c.fillStyle = g; c.fillText('D R E A M S P H E R E', MENU_W / 2, 118);
  c.font = F(36); c.fillStyle = '#d6c9f2';
  let y = wrapText(document.querySelector('.card > p').textContent, MENU_W / 2, 186, MENU_W - 160, 48);
  // warning
  c.font = F(30); const warnLines = []; { const words = document.querySelector('.warn').textContent.split(' '); let l = ''; for (const w of words) { const t = l ? l + ' ' + w : w; if (c.measureText(t).width > MENU_W - 260 && l) { warnLines.push(l); l = w; } else l = t; } if (l) warnLines.push(l); }
  const wh = 30 + warnLines.length * 40;
  roundRect(100, y, MENU_W - 200, wh, 22); c.fillStyle = 'rgba(255,111,181,0.08)'; c.fill(); c.strokeStyle = 'rgba(255,170,210,0.5)'; c.lineWidth = 2; c.stroke();
  c.fillStyle = '#f0dce8'; warnLines.forEach((l, i) => c.fillText(l, MENU_W / 2, y + 47 + i * 40));
  y += wh + 44;
  const top = y;
  // left column: options, then Start
  const L = 90, LR = 860;
  for (const o of MENU_OPTS) {
    const cur = document.querySelector(`input[name="${o.name}"]:checked`).value;
    c.textAlign = 'left'; c.font = F(40, 500); c.fillStyle = '#ffffff'; c.fillText(o.label, L, y + 44);
    let below = y + 64;
    if (o.small) { c.font = F(31); c.fillStyle = '#c9bce6'; below = wrapText(o.small, L, y + 90, 420, 38) - 24; }
    c.font = F(34, 500);
    const ws = o.choices.map(([, t]) => c.measureText(t).width + 56), total = ws.reduce((a, b) => a + b, 0);
    let x = LR - total; const sy = y + 4, sh = 68;
    roundRect(x, sy, total, sh, 34); c.fillStyle = 'rgba(255,255,255,0.05)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2; c.stroke();
    o.choices.forEach(([v, t], i) => {
      const id = o.name + '=' + v, on = v === cur;
      if (on || hov.has(id)) {
        c.save(); roundRect(x, sy, total, sh, 34); c.clip();
        if (on) { const sg = c.createLinearGradient(x, 0, x + ws[i], 0); sg.addColorStop(0, '#8a55c9'); sg.addColorStop(1, '#3f9f93'); c.fillStyle = sg; }
        else c.fillStyle = 'rgba(196,139,255,0.3)';
        c.fillRect(x, sy, ws[i], sh); c.restore();
      }
      c.textAlign = 'center'; c.fillStyle = on ? '#ffffff' : '#d6c9f2'; c.fillText(t, x + ws[i] / 2, sy + 46);
      menuHits.push({ id, x, y: sy - 6, w: ws[i], h: sh + 12, act: () => { document.querySelector(`input[name="${o.name}"][value="${v}"]`).checked = true; } });
      x += ws[i];
    });
    y = Math.max(below, sy + sh) + 34;
  }
  y += 10;
  const bw = LR - L, bh = 110, hot = hov.has('start');
  roundRect(L, y, bw, bh, 55);
  const bgB = c.createLinearGradient(L, 0, L + bw, 0);
  bgB.addColorStop(0, hot ? '#b07ef0' : '#8a55c9'); bgB.addColorStop(1, hot ? '#5fd6c6' : '#3f9f93');
  c.fillStyle = bgB; c.fill(); if (hot) { c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.stroke(); }
  c.textAlign = 'center'; c.font = F(50, 500); c.fillStyle = '#ffffff'; c.fillText('Start', L + bw / 2, y + 72);
  menuHits.push({ id: 'start', x: L, y, w: bw, h: bh, act: startFromVRMenu });
  const leftBottom = y + bh;
  // right column: your powers
  const R = 930, RW = MENU_W - R - 80;
  c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.beginPath(); c.moveTo(R - 40, top); c.lineTo(R - 40, leftBottom); c.stroke();
  c.textAlign = 'left'; c.font = F(40, 500); c.fillStyle = '#ffffff'; c.fillText(document.querySelector('summary').textContent, R, top + 44);
  let ry = top + 100;
  for (const parts of MENU_POWERS) ry = wrapRich(parts, R, ry, RW, 40, F(31), F(31, 600), '#d2c6ec', '#ffffff') + 12;
  return Math.max(leftBottom, ry - 40) + 60;
}
// size the panel to its content once
MENU_H = Math.ceil(drawVRMenu()); menuCanvas.height = MENU_H; drawVRMenu();
const menuTex = new THREE.CanvasTexture(menuCanvas);
menuTex.colorSpace = THREE.SRGBColorSpace; menuTex.anisotropy = 16; menuTex.minFilter = THREE.LinearMipmapLinearFilter; menuTex.generateMipmaps = true;
const menuMesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_W * MENU_H / MENU_W),
  new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
menuMesh.renderOrder = 40; menuMesh.visible = false; scene.add(menuMesh);
const lobbyBg = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'varying vec3 vD; void main(){ float h = vD.y*0.5+0.5; vec3 c = mix(vec3(0.02,0.01,0.05), vec3(0.16,0.05,0.26), smoothstep(0.15,0.75,h)); c += vec3(0.05,0.12,0.12)*pow(max(0.0,1.0-abs(vD.y)),6.0); gl_FragColor = vec4(c,1.0); }' }));
lobbyBg.visible = false; lobbyBg.renderOrder = -2; lobbyBg.frustumCulled = false; scene.add(lobbyBg);
const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
const lasers = controllers.map(c => {
  const l = new THREE.Line(laserGeo, new THREE.LineBasicMaterial({ color: 0xd9c2ff, transparent: true, opacity: 0.7, depthTest: false }));
  l.renderOrder = 41; l.visible = false; c.add(l); return l;
});
const cursors = controllers.map(() => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.009, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, toneMapped: false }));
  m.renderOrder = 42; m.visible = false; scene.add(m); return m;
});
let lobbyHidden = [];
function enterLobby() {   // everything except the panel, the backdrop, the camera and the hands goes dark
  const keep = new Set([menuMesh, lobbyBg, rig, camera, ...controllers, ...comps, ...cursors, worlds.group, worldsB.group]);
  lobbyHidden = [...scene.children, ...rig.children].filter(o => !keep.has(o) && o.visible);
  lobbyHidden.forEach(o => (o.visible = false)); lobbyBg.visible = true;
}
function leaveLobby() { lobbyHidden.forEach(o => (o.visible = true)); lobbyHidden = []; lobbyBg.visible = false; }
function refreshMenu() { drawVRMenu(); menuTex.needsUpdate = true; }
function showVRMenu() { menuHover = [null, null]; refreshMenu(); enterLobby(); menuMesh.visible = true; menuPlaceIn = 8; }
function hideVRMenu() { if (menuMesh.visible) leaveLobby(); menuMesh.visible = false; lasers.forEach(l => (l.visible = false)); cursors.forEach(m => (m.visible = false)); }
function startFromVRMenu() { hideVRMenu(); readOptions(); begin(); }
// Back to the start screen: at the end of the journey, by holding the left stick down, or Esc on a flat screen.
function backToMenu() {
  state.started = false; state.tr = { phase: 'none', c: 0, kind: 0, next: 0 }; U.uCollapse.value = 0;
  cancelDive(); closePortal();
  music.stop();
  if (renderer.xr.isPresenting) showVRMenu(); else overlay.classList.remove('hidden');
}
const stickHold = { at: 0, fired: false };
function placeVRMenu() {   // in front of wherever you're looking, upright, a touch below eye level
  headWorld(head); const f = headForward(tmp3); f.y = 0;
  if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize();
  menuMesh.position.copy(head).addScaledVector(f, PANEL_DIST); menuMesh.position.y = head.y - 0.1;
  menuMesh.lookAt(head.x, menuMesh.position.y, head.z);
}
const menuRay = new THREE.Raycaster(), rayQ = new THREE.Quaternion();
function menuPoint(c) {   // the panel pixel a controller points at, or null
  c.updateMatrixWorld();
  menuRay.ray.origin.setFromMatrixPosition(c.matrixWorld);
  menuRay.ray.direction.set(0, 0, -1).applyQuaternion(c.getWorldQuaternion(rayQ));
  const hit = menuRay.intersectObject(menuMesh)[0];
  return hit ? { x: hit.uv.x * MENU_W, y: (1 - hit.uv.y) * MENU_H, d: hit.distance, p: hit.point } : null;
}
const menuTarget = p => p && menuHits.find(h => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
function updateVRMenu() {
  if (!menuMesh.visible) return;
  if (menuPlaceIn > 0 && renderer.xr.isPresenting && --menuPlaceIn === 0) placeVRMenu();   // wait a few frames for a real head pose
  let changed = false;
  controllers.forEach((c, i) => {
    const on = !!c.userData.hand && renderer.xr.isPresenting;
    const p = on ? menuPoint(c) : null, t = menuTarget(p), id = t ? t.id : null;
    lasers[i].visible = on; lasers[i].scale.z = p ? p.d : 3;
    cursors[i].visible = !!p;
    if (p) { cursors[i].position.copy(p.p); cursors[i].quaternion.copy(menuMesh.quaternion); cursors[i].translateZ(0.002); }
    if (id !== menuHover[i]) { menuHover[i] = id; changed = true; }
  });
  if (changed) refreshMenu();
}
function menuSelect(c) {   // trigger or pinch while the panel is up
  const t = menuTarget(menuPoint(c)); if (!t) return;
  t.act(); if (menuMesh.visible) refreshMenu();
  try { const src = renderer.xr.getSession()?.inputSources; for (const s of src || []) if (s.handedness === c.userData.hand) s.gamepad?.hapticActuators?.[0]?.pulse?.(0.5, 40)?.catch?.(() => {}); } catch (e) {}
}
async function startXR(mode, withMenu = false) {
  readOptions();
  renderer.xr.setFramebufferScaleFactor(1);   // full eye resolution: the heavy fractal world gets its own adaptive resolution instead
  const session = await navigator.xr.requestSession(mode, { optionalFeatures: ['local-floor', 'hand-tracking'] });
  state.passthrough = mode === 'immersive-ar';
  sky.visible = !state.passthrough;
  renderer.setClearColor(0x000000, state.passthrough ? 0 : 1);
  moteMat.uniforms.uScale.value = trailMat.uniforms.uScale.value = 1400;
  await renderer.xr.setSession(session);
  renderer.xr.setFoveation(0);   // no blocky edges
  perf.rate = 72; perf.res = 1; perf.ceil = 1; perf.grace = 1.5; perf.win = perf.frames = perf.drops = perf.good = 0; applyPerf();
  if (session.updateTargetFrameRate && session.supportedFrameRates && [...session.supportedFrameRates].includes(72)) session.updateTargetFrameRate(72).catch(() => {});
  session.addEventListener('visibilitychange', () => setPaused(session.visibilityState !== 'visible'));
  setTimeout(() => diagSend('start'), 1500);
  if (withMenu) { overlay.classList.add('hidden'); showVRMenu(); }
  else begin();
  if (state.passthrough) { state.mode = 'pilot'; setTimeout(openPortalAhead, 1500); }
  session.addEventListener('end', () => {
    overlay.classList.remove('hidden'); state.started = false; sky.visible = true; state.passthrough = false;
    renderer.setClearColor(0x000000, 1); moteMat.uniforms.uScale.value = trailMat.uniforms.uScale.value = innerHeight;
    music.stop(); setPaused(false); hideVRMenu();
    if (inStoreApp) window.close();   // the store app has no flat screen to fall back to
  });
}
// Inside the installed store app (Meta's web-app wrapper, which has getDigitalGoodsService), Meta requires immersive
// web apps to go straight into VR at launch, so the start screen is shown as a floating panel inside VR instead.
const inStoreApp = window.getDigitalGoodsService !== undefined;
if (inStoreApp && navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) startXR('immersive-vr', true).catch(() => {}); });
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then(ok => {
    btnVR.disabled = !ok; btnVR.textContent = ok ? 'Enter VR' : (isSecureContext ? 'VR not available here' : 'VR needs HTTPS');
  });
  navigator.xr.isSessionSupported('immersive-ar').then(ok => { btnMR.disabled = !ok; });
} else btnVR.textContent = isSecureContext ? 'VR not available here' : 'VR needs HTTPS';
btnVR.onclick = () => startXR('immersive-vr').catch(err => alert('Could not start VR: ' + err.message));
btnMR.onclick = () => startXR('immersive-ar').catch(err => alert('Could not start mixed reality: ' + err.message));
btnFlat.onclick = () => { readOptions(); begin(); };

// =====================================================================
// Movement
// =====================================================================
// The beach is a timeline (bend 0..1): skim the waves, a giant swell lifts you,
// water columns erupt, the sky cracks open, then reality folds and collapses.
function swellAt(b) {   // crest position relative to you and its height (must match seaH in shaders.js)
  const k = THREE.MathUtils.clamp((b - 0.05) / 0.3, 0, 1);
  const H = 11 * THREE.MathUtils.smoothstep(b, 0.02, 0.1) * (1 - THREE.MathUtils.smoothstep(b, 0.33, 0.4));
  return [-220 + 330 * k, H];
}
const BEATS = [[0.04, 'swell'], [0.2, 'lift'], [0.27, 'columns'], [0.4, 'cracks']];
const OCEAN_CALM = 18;   // seconds of plain sea and sky before anything starts to change
function realityTick(dt) {
  const ch = CHAPTERS[state.chapter];
  state.boostSmooth += (state.bendBoost - state.boostSmooth) * Math.min(1, dt * 2);   // A skips ahead smoothly, never in a jump
  const span = ch.dur - OCEAN_CALM - 4;
  const x = THREE.MathUtils.clamp((state.chTime - OCEAN_CALM) / span + state.boostSmooth, 0, 1);
  state.bend = x;
  const xs = THREE.MathUtils.clamp((state.chTime - OCEAN_CALM) / span, 0, 1);   // the swell keeps its own clock so A never jerks you up or down
  const [off, H] = swellAt(xs), crestZ = rig.position.z + off, dz = rig.position.z - crestZ, w = dz > 0 ? 45 : 70;
  U.uSwell.value.set(crestZ, H);
  const ride = H * (1 + 0.25 * Math.sin(rig.position.x * 0.02 + 1.3)) * Math.exp(-dz * dz / (w * w));
  state.rideSpeed = dt > 0 ? Math.abs(ride - state.swellRide) / dt : 0;
  state.swellRide = ride;
  for (const [at, kind] of BEATS) { const v = kind === 'swell' || kind === 'lift' ? xs : x; if (v >= at && !state.beatsDone.has(kind)) {
    state.beatsDone.add(kind);
    if (v - at < 0.05) { music.realityBeat(kind); if (kind !== 'swell') rumble(kind === 'lift' ? 0.8 : 0.5, kind === 'lift' ? 400 : 250); }
  } }
  // reality has cracked open: a great portal rises out of the sea ahead, into the first world
  if (state.bend >= 0.8 && !portal.userData.active && state.tr.phase === 'none' && !state.dive) openPortalAhead(state.mode === 'journey');
}
function rumble(strength, ms) {
  if (!renderer.xr.isPresenting) return;
  const session = renderer.xr.getSession(); if (!session) return;
  for (const src of session.inputSources) {
    try { const h = src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0]; if (h && h.pulse) { const p = h.pulse(strength, ms); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
  }
}
function moveJourney(dt) {
  const ch = CHAPTERS[state.chapter];
  state.userSpeed = THREE.MathUtils.clamp(state.userSpeed - input.ly * dt * 0.8, 0.3, 2.5);
  const kind = music.sectionKind, prog = music.sectionProgress;
  const sectionMod = ch.reality ? 1 : kind === 'break' ? 0.6 : kind === 'build' ? 0.8 + 0.9 * prog : kind === 'strange' ? 0.8 : 1.05;
  const target = (ch.speed * state.speedSetting * state.userSpeed * sectionMod * (1 + 2.5 * state.boost) + state.boost * 3) * (0.3 + 0.7 * state.timeScale);
  state.curSpeed += (target - state.curSpeed) * Math.min(1, dt * 1.2);
  state.s += state.curSpeed * dt;
  const z = -state.s, [x, y] = pathXY(z);
  // where one world's path joins the next, a difference in climb rate is eased out (never a jolt)
  const kk = 2.2; state.ycv += (-kk * kk * state.yc - 2 * kk * state.ycv) * dt; state.yc += state.ycv * dt;
  rig.position.set(x, y - 1.6 + state.yc, z);
  state.heading = Math.atan2(pathDX(z), 1);   // always facing exactly the way you're flying
  rig.rotation.y = state.heading + state.yawOffset;
  state.hue = (state.hue + input.ry * dt * 0.1 + 1) % 1;
  state.chTime += dt;
  if (ch.reality) { realityTick(dt); rig.position.y += state.swellRide; return; }
  // the end of a world: a portal (and the eye dive at the end of each whole journey)
  // (which waits, if need be, until the next world is completely built)
  if (state.chTime > ch.dur - 10 && !portal.userData.active && !state.dive && diveEligible(ch)) startDive(state.chapter + 1);
  if (state.chTime > ch.dur - 8 && !portal.userData.active && !state.dive) openPortalAhead();
}
function movePilot(dt) {
  const maxSpeed = 5 * state.speedSetting * (1 + 3 * state.boost);
  const dir = tmp.set(0, 0, 0);
  const left = controllers.find(c => c.userData.hand === 'left' && !c.userData.isHand);
  if (renderer.xr.isPresenting && left) { left.getWorldDirection(tmp2); tmp2.negate(); } else headForward(tmp2);
  const right = tmp3.crossVectors(tmp2, THREE.Object3D.DEFAULT_UP).normalize();
  dir.addScaledVector(tmp2, -input.ly).addScaledVector(right, input.lx);
  dir.y += -input.ry;
  const target = dir.multiplyScalar(maxSpeed);
  if (state.boost > 0.05 && dir.lengthSq() < 0.01) target.copy(tmp2).multiplyScalar(maxSpeed * state.boost);
  state.vel.lerp(target, Math.min(1, dt * 2.5));
  rig.position.addScaledVector(state.vel, dt);
  if (CHAPTERS[state.chapter].reality) { const before = state.swellRide; realityTick(dt); rig.position.y += state.swellRide - before; }
  state.curSpeed = state.vel.length();
  rig.rotation.y = state.yawOffset;
  state.chTime += dt; state.sinceAutoPortal += dt;
  if (state.sinceAutoPortal > 75 && !portal.userData.active) { openPortalAhead(); state.sinceAutoPortal = 0; }
}
function snapTurn() {
  if (!renderer.xr.isPresenting || state.mode !== 'pilot') return;   // (Journey: you always face the way you fly)
  if (Math.abs(input.rx) > 0.7 && input.snapReady) { state.yawOffset -= Math.sign(input.rx) * Math.PI / 6; input.snapReady = false; }
  if (Math.abs(input.rx) < 0.3) input.snapReady = true;
}

// =====================================================================
// Creatures
// =====================================================================
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
// Eyes open up far ahead, out of the haze, hang in the open space round the flight line (nothing passes in front
// of them), stay exactly where they are as you go by, and are only taken away once they're behind you and out of
// sight. Nothing ever blinks out in front of you.
function spawnEye(e) {
  const tube = [2, 8].includes(CHAPTERS[state.chapter].world);   // in a tunnel they hang inside it, near the walls
  if (state.mode === 'journey') {
    const z = head.z - (55 + Math.random() * 75);
    const [x, y] = pathXY(z), a = Math.random() * TAU, r = tube ? 2.1 + Math.random() * 0.7 : 4 + Math.random() * 3;
    e.pos.set(x + Math.cos(a) * r, y + Math.sin(a) * r * (tube ? 1 : 0.75), z);
  } else {
    tmp2.randomDirection().multiplyScalar(14 + Math.random() * 20);
    e.pos.copy(head).add(tmp2);
  }
  e.size = tube ? 0.3 + Math.random() * 0.45 : 0.6 + Math.pow(Math.random(), 2) * 1.4; e.alive = true; e.blink = 0; e.vis = 0;
  e.q.random(); e.look.randomDirection().multiplyScalar(6); e.nextGlance = state.clockNow + rand(0.5, 2);
}
const eyeFwd = new THREE.Vector3(), eyeTo = new THREE.Vector3();
function eyeInView(e) {   // roughly inside the headset's view (with a wide margin)
  eyeTo.copy(e.pos).sub(head); const d = eyeTo.length();
  return d < e.size * 1.5 || eyeTo.dot(eyeFwd) > d * 0.3 - e.size;
}
// a new world: the old world's eyes that lay beyond the portal (hidden behind it until now) go with it
function clearEyesAhead(all) { for (const e of eyeData) if (e.alive && (all || e.pos.z < head.z - 0.5)) { e.alive = false; e.vis = 0; } }
const eyeCol = new THREE.Color(), lookAtM = new THREE.Matrix4(), qT = new THREE.Quaternion(), gaze = new THREE.Vector3();
function diveEligible(ch) {
  return state.mode === 'journey' && ch.loopEnd && state.eyeMode !== 'off' && !state.eyesHidden && state.chapter < CHAPTERS.length - 1;
}
function startDive(next) {
  if (state.dive || state.tr.phase !== 'none') return;
  state.dive = { phase: 'approach', t: 0, next, size: 0, ahead: THREE.MathUtils.clamp(state.curSpeed * 6, 28, 60) };   // ~6 s away
  const seed = Math.random();
  diveEye.setColorAt(0, eyeCol.setRGB(10 + seed, 0, 1)); diveEye.instanceColor.needsUpdate = true;   // (+10: a steady pupil)
  pupilMat.uniforms.uSeed.value = seed;
  diveEye.visible = true; music.realityBeat('swell');
}
function cancelDive() { if (!state.dive) return; state.dive = null; diveEye.visible = false; pupil.visible = false; pupilMat.uniforms.uDisk.value = 0; pupilMat.uniforms.uHole.value = 9; pupilMat.uniforms.uFade.value = 1; pupilMat.uniforms.uCenter.value.set(0, 0); state.timeTarget = 1; }
const diveQ = new THREE.Quaternion(), divePos = new THREE.Vector3(), diveFwd = new THREE.Vector3(), diveAim = new THREE.Vector3(), diveLocal = new THREE.Vector3();
// where the eye's pupil sits on screen, in the overlay's units (1 = half the view's height)
function pupilScreen(out) { diveLocal.copy(divePos); camera.worldToLocal(diveLocal); const z = Math.max(0.3, -diveLocal.z); return out.set(1.2 * diveLocal.x / z, 1.2 * diveLocal.y / z); }
function updateDive(dt) {
  const d = state.dive; if (!d) return;
  d.t += dt;
  pupilMat.uniforms.uHue.value = state.hue; pupilMat.uniforms.uTime.value = state.flow;
  if (d.phase === 'approach') {
    // the eye sits on the flight line ahead and stays centered on your head, so you fly straight into it
    if (d.z === undefined) d.z = head.z - d.ahead;
    const [px, py] = pathXY(d.z), [hx, hy] = pathXY(head.z);
    divePos.set(px + (head.x - hx), py + (head.y - hy), d.z);
    d.grow = Math.min(1, (d.grow || 0) + dt / 2.4); d.size = 8 * d.grow * d.grow * (3 - 2 * d.grow);   // rises smoothly
    // ...and as it rises it glides into the middle of your view and locks on, so you always fly straight into its pupil
    camera.getWorldDirection(diveFwd);
    if (!d.aim) d.aim = diveFwd.clone(); else d.aim.lerp(diveFwd, Math.min(1, dt * 2)).normalize();
    const lock = THREE.MathUtils.smoothstep(d.grow, 0.15, 1);
    divePos.lerp(diveAim.copy(head).addScaledVector(d.aim, head.distanceTo(divePos)), lock);
    lookAtM.lookAt(head, divePos, UP); diveQ.setFromRotationMatrix(lookAtM);
    diveEye.setMatrixAt(0, m4.compose(divePos, diveQ, s3.set(d.size, d.size, d.size)));
    diveEye.instanceMatrix.needsUpdate = true;
    if (head.distanceTo(divePos) - state.curSpeed * dt * 1.5 < d.size * 1.25) {   // looks one step ahead, so even at warp speed you never overshoot the hand-off
      // how big the pupil looks through the cornea right now, in the overlay's units (measured from renders of the eye)
      d.start = THREE.MathUtils.clamp(0.29 / Math.max(0.05, head.distanceTo(divePos) / d.size - 0.787), 0.15, 1.3);
      d.off = divePos.clone().sub(head);   // from here the eye travels with you, so you can't fly through it before the pupil takes over
      d.phase = 'enter'; d.t = 0; pupil.visible = true; pupilMat.uniforms.uFade.value = 0; music.collapseSound(1.1);
    }
  } else if (d.phase === 'enter') {
    divePos.copy(head).add(d.off); diveEye.setMatrixAt(0, m4.compose(divePos, diveQ, s3.set(d.size, d.size, d.size))); diveEye.instanceMatrix.needsUpdate = true;
    const k = Math.min(1, d.t / 1.1), e = k * k * (3 - 2 * k);           // ease in and out
    pupilMat.uniforms.uFade.value = Math.min(1, d.t / 0.15);               // blend over the real eye, quickly so the two pupils never show doubled
    pupilMat.uniforms.uDisk.value = d.start + e * (2.7 - d.start);
    pupilScreen(pupilMat.uniforms.uCenter.value).multiplyScalar(1 - e);   // the overlay starts exactly on the real pupil and slides to the middle as it swallows the view
    state.timeTarget = 1 - 0.6 * e;
    if (k >= 1) {
      diveEye.visible = false; d.phase = 'dark'; d.t = 0;
      enterWorld(d.next, null, false);   // (in the dark: you come out in the next world)
      state.timeTarget = 1; pupilMat.uniforms.uFade.value = 1;
      pupilMat.uniforms.uDisk.value = 0; pupilMat.uniforms.uHole.value = 0; pupilMat.uniforms.uSeed.value = Math.random(); pupilMat.uniforms.uCenter.value.set(0, 0);
    }
  } else if (d.phase === 'dark') {
    if (d.t > 0.6 && (worlds.ready(CHAPTERS[state.chapter]) || d.t > 8)) { d.phase = 'open'; d.t = 0; for (const e of eyeData) e.blink = 1; }   // (opens once the new world is all there)
  } else if (d.phase === 'open') {
    const k = Math.min(1, d.t / 2.2), e = 1 - Math.pow(1 - k, 3);   // opens fast, then slows like a real pupil
    pupilMat.uniforms.uHole.value = e * 2.8;
    pupilMat.uniforms.uFade.value = 1 - Math.max(0, (k - 0.75) / 0.25);
    if (k >= 1) cancelDive();
  }
}
function updateEyes(dt, kick) {
  const ch = CHAPTERS[state.chapter];
  const level = state.eyesHidden || state.eyeMode === 'off' ? 0 : ch.reality ? 0 : state.eyes;
  const want = Math.round(level * EYES);
  headForward(eyeFwd);
  let n = 0;
  eyeData.forEach((e, i) => {
    if (e.alive) {
      const behind = state.mode === 'journey' ? e.pos.z > head.z + 12 : e.pos.distanceTo(head) > 45;
      if ((behind && !eyeInView(e)) || e.pos.z > head.z + 90 || e.pos.distanceTo(head) > 200) e.alive = false;   // gone, unseen
    }
    if (!e.alive && i < want && !state.dive) spawnEye(e);
    if (!e.alive) return;
    // opening slowly out of the haze; closing away only if you switch the eyes off
    e.vis = THREE.MathUtils.clamp(e.vis + (level > 0 ? dt / 3 : -dt / 0.8), 0, 1);
    if (e.vis <= 0 && level <= 0) { e.alive = false; return; }
    e.blink = Math.max(0, e.blink - dt * 2.2);
    if (Math.random() < dt * 0.08) e.blink = 1;
    // glances: dart somewhere, then snap back to staring at you
    if (state.clockNow > e.nextGlance) {
      e.look.copy(Math.random() < 0.55 ? gaze.set(0, 0, 0) : gaze.randomDirection().multiplyScalar(rand(1.5, 6)));
      e.nextGlance = state.clockNow + rand(0.4, 2.6);
    }
    e.pos.y += Math.sin(state.flow * 0.6 + e.ph) * dt * 0.3;
    lookAtM.lookAt(gaze.copy(head).add(e.look), e.pos, UP);
    qT.setFromRotationMatrix(lookAtM);
    e.q.slerp(qT, Math.min(1, dt * 16));
    const vis = e.vis * e.vis * (3 - 2 * e.vis);
    const sz = e.size * (0.15 + 0.85 * vis) * (1 + 0.04 * kick) + 0.0001;
    eyes.setMatrixAt(n, m4.compose(e.pos, e.q, s3.set(sz, sz, sz)));
    eyes.setColorAt(n, eyeCol.setRGB(e.seed, Math.sin(Math.min(1, e.blink) * Math.PI), vis));   // (blue: how far out of the haze)
    n++;
  });
  eyes.count = n; eyes.visible = n > 0;
  eyes.instanceMatrix.needsUpdate = true;
  eyes.instanceColor.needsUpdate = true;
}
let flockVis = 1;
// Right trigger: a stream of light-birds launches from your hand in the direction you point, swoops off
// into the world leaving trails of light, and fades out a few seconds later.
let lastLaunch = -9, launchIdx = 0;
const BIRD_LIFE = 3.2;
function updateFlock(dt, now, kick, fire) {
  if (fire && now - lastLaunch > 0.055) {
    lastLaunch = now;
    const b = birds[launchIdx = (launchIdx + 1) % BIRDS];
    b.alive = true; b.age = 0; b.p.copy(fire.pos).addScaledVector(fire.dir, 0.35); b.prev.copy(b.p);   // born just past your hand, not in your face
    b.v.copy(fire.dir).multiplyScalar(13 + Math.random() * 5).add(tmp.randomDirection().multiplyScalar(2.2));
    b.w = (Math.random() - 0.5) * 2.4;   // how it curls as it flies
  }
  birds.forEach((b, i) => {
    if (!b.alive) { flock.setMatrixAt(i, m4.makeScale(0.0001, 0.0001, 0.0001)); return; }
    b.age += dt;
    if (b.age > BIRD_LIFE) { b.alive = false; flock.setMatrixAt(i, m4.makeScale(0.0001, 0.0001, 0.0001)); return; }
    // a gentle swooping curl around the flight direction, and a little lift
    tmp.crossVectors(b.v, UP).normalize().multiplyScalar(b.w * 6 * Math.sin(b.age * 2.2 + b.ph * 6));
    b.v.addScaledVector(tmp, dt); b.v.y += dt * 1.2;
    b.v.multiplyScalar(1 - dt * 0.12);
    b.prev.copy(b.p); b.p.addScaledVector(b.v, dt);
    if (b.age > 0.08) trailAdd(b.prev, b.p, now, i % 2);
    const life = Math.min(1, b.age / 0.15) * Math.min(1, (BIRD_LIFE - b.age) / 0.8);
    const sp = b.v.length(); q4.setFromUnitVectors(FWD, tmp2.copy(b.v).normalize());
    const sc = Math.max(0.0001, (0.45 + 1.25 * Math.min(1, b.age / 0.6)) * life * (1 + 0.5 * kick) * flockVis);   // small at your hand, full size as it flies off
    flock.setMatrixAt(i, m4.compose(b.p, q4, s3.set(sc, sc, sc * (1 + sp * 0.04))));
  });
  flock.instanceMatrix.needsUpdate = true;
}

// =====================================================================
// Main loop
// =====================================================================
const clock = new THREE.Clock();
state.clockNow = 0;
let lastXRTime = 0;
// Every shader in the scene (all the worlds, the portal's copy, eyes, planets...) is compiled up front, in the
// background, the moment VR starts: compiling one the first time it's needed froze the headset for up to a second,
// right as a portal opened. (Called inside a VR frame, so they're built for exactly the headset's own target.)
let precompiled = false;
function precompile() {
  if (precompiled) return; precompiled = true;
  try { const p = renderer.compileAsync(scene, camera); if (p && p.catch) p.catch(() => {}); } catch (e) { try { renderer.compile(scene, camera); } catch (e2) {} }
}
function frame(time) {
  const cpu0 = performance.now();
  if (renderer.xr.isPresenting) precompile();
  // in VR, frame times come from the headset's own frame clock (steady), not from when this code happened to run
  let rawDt = Math.min(clock.getDelta(), 0.1);
  if (renderer.xr.isPresenting && time) { if (lastXRTime && time > lastXRTime) rawDt = Math.min((time - lastXRTime) / 1000, 0.1); lastXRTime = time; } else lastXRTime = 0;
  perfWatch(rawDt);
  const dt = state.paused ? 0 : rawDt, now = (state.clockNow += dt);
  if (!state.paused) { if (renderer.xr.isPresenting) readXRInput(); else readDesktopInput(); }
  updateVRMenu();

  if (state.started && !state.paused) {
    snapTurn();
    if (state.mode === 'journey') moveJourney(dt); else movePilot(dt);
    // the world's own happenings
    if (!CHAPTERS[state.chapter].reality) {
      state.nextEvent -= dt;
      if (state.nextEvent <= 0 && state.tr.phase === 'none') { happen(); state.nextEvent = rand(14, 24); }
    }
    updateCollapse(dt); updateDive(dt);
    for (let i = state.timers.length - 1; i >= 0; i--) if (state.timers[i].at <= now) { const t = state.timers[i]; state.timers.splice(i, 1); if (t.at >= 0) t.fn(); }
  }
  headWorld(head);
  const ch = CHAPTERS[state.chapter];
  state.energy += (ch.energy - state.energy) * Math.min(1, dt * 0.3);
  music.tick(state.energy);

  state.boost += ((state.boostHeld ? 1 : 0) - state.boost) * Math.min(1, dt * 2.5);
  state.timeScale += (state.timeTarget - state.timeScale) * Math.min(1, dt * 1.5);
  state.flow += dt * (0.7 + state.energy * 0.8 + state.boost * 1.5) * state.timeScale;
  state.melt += (state.meltTarget - state.melt) * Math.min(1, dt * 1.6);
  state.invert += (state.invertTarget - state.invert) * Math.min(1, dt * 0.8);
  state.flash = Math.max(0, state.flash - dt * 1.6);
  U.uAppear.value = Math.min(1, U.uAppear.value + dt / 1.6);
  state.waveAge += dt;
  dna.lerp(dnaTarget, Math.min(1, dt * 0.6));
  state.hue = (state.hue + dt * (0.004 + state.hueVel * 0.25)) % 1;
  state.hueVel *= Math.max(0, 1 - dt * 0.25);
  if (state.skyFading) {
    state.skyMix += dt / 5;
    if (state.skyMix >= 1) { U.uSky.value = U.uSky2.value; state.skyMix = 0; state.skyFading = false; }
  }
  const kickAge = music.kickAge(), kick = Math.exp(-kickAge * 6) * 0.8;

  U.uTime.value = state.flow; U.uHue.value = state.hue; U.uKickAge.value = kickAge; U.uFlash.value = state.flash;
  U.uMelt.value = state.melt; U.uWaveAge.value = state.waveAge; U.uFold.value = state.fold; U.uIntensity.value = state.intensity;
  U.uSkyMix.value = state.skyMix * state.skyMix * (3 - 2 * state.skyMix); U.uInvert.value = state.invert;
  U.uBend.value = state.bend; music.bend = state.bend;
  { U.uPathAmp.value = PATH.amp; U.uPathBob.value = PATH.bob; U.uPathLift.value = PATH.lift; U.uPathOff.value.set(PATH.ox, PATH.oy);
    U.uCorridor.value += ((state.corridorTarget || 3.2) - U.uCorridor.value) * Math.min(1, dt * 1.5); }
  { const f = headForward(tmp3); f.y = 0; if (f.lengthSq() > 1e-4) U.uKAxis.value.lerp(f.normalize(), Math.min(1, dt * 2)).normalize(); }
  U.uPathOn.value = state.mode === 'journey' ? 1 : 0; U.uBubble.value = state.mode === 'journey' ? 1.2 : 1.8;

  const realCh = CHAPTERS[state.chapter].reality;
  const magic = realCh ? THREE.MathUtils.smoothstep(state.bend, 0.35, 0.7) : 1;
  for (const m of [eyeMat, flockMat, moteMat, trailMat]) { m.uniforms.uHue.value = state.hue; m.uniforms.uIntensity.value = state.intensity * (state.passthrough ? 1.3 : 1); }
  flockMat.uniforms.uIntensity.value *= magic; moteMat.uniforms.uIntensity.value *= magic;
  eyeMat.uniforms.uTime.value = flockMat.uniforms.uTime.value = moteMat.uniforms.uTime.value = state.flow;
  eyeMat.uniforms.uKick.value = kick; moteMat.uniforms.uKick.value = kick * 0.6;
  moteMat.uniforms.uCenter.value.copy(head);
  trailMat.uniforms.uNow.value = now;

  let fire = null;
  if (renderer.xr.isPresenting) {
    for (const c of controllers) {
      const hand = c.userData.hand; if (!hand || hand === 'none') continue;
      if (c.userData.trigger && hand === 'right') {
        fire = { pos: c.position, dir: fireDir.set(0, 0, -1).applyQuaternion(c.quaternion).normalize() };
        music.paint[hand] = { x: c.position.x, y: c.position.y };
      } else music.paint[hand] = null;
    }
  } else if (state.started && keys.has('KeyF')) {
    const a = rig.worldToLocal(mouseWorld(1.2)), b = rig.worldToLocal(mouseWorld(10));
    fire = { pos: a, dir: fireDir.copy(b).sub(a).normalize() }; music.paint.right = { x: a.x, y: a.y };
  } else music.paint.right = null;

  flockVis = Math.max(0.0001, magic);
  if (state.started) {
    updateEyes(dt, kick); updateFlock(dt * state.timeScale, now, kick, fire); updatePortal(dt);
    creatures.update(dt * state.timeScale, state.flow, head, eyeFwd, CHAPTERS[state.chapter].world,
      { reality: !!CHAPTERS[state.chapter].reality, bend: state.bend, journey: state.mode === 'journey', speed: Math.max(state.curSpeed, CHAPTERS[state.chapter].speed * state.speedSetting * 0.8), show: sky.visible && !state.passthrough });
  }

  sky.position.copy(head); lobbyBg.position.copy(head); stars.position.copy(head);
  { const isVoid = s => (s === 0 ? 1 : 0); starMat.uniforms.uVis.value = CHAPTERS[state.chapter] && !CHAPTERS[state.chapter].reality ? isVoid(U.uSky.value) * (1 - U.uSkyMix.value) + isVoid(U.uSky2.value) * U.uSkyMix.value : 0;
    // planets share the night sky with the stars
    const pv = THREE.MathUtils.clamp(starMat.uniforms.uVis.value * (1 - U.uInvert.value), 0, 1);
    planetGroup.position.copy(head); planetGroup.visible = pv > 0.01 && sky.visible && !state.passthrough && !folding();
    for (const p of planets) p.mat.uniforms.uVis.value = pv;
    starMat.uniforms.uPx.value = renderer.xr.isPresenting ? 1.3 : 1; stars.visible = starMat.uniforms.uVis.value > 0.01 && sky.visible; }
  vignetteMat.uniforms.uAmt.value = renderer.xr.isPresenting && state.comfort ? THREE.MathUtils.clamp((state.curSpeed + (CHAPTERS[state.chapter].reality ? state.rideSpeed * 1.5 : 0) - 2.5) / 9, 0, 0.75) : 0;
  vignette.visible = vignetteMat.uniforms.uAmt.value > 0.002;   // a full-screen layer: only draw it when it shows
  if (hudFade > 0) { hudFade -= dt; hudMesh.material.opacity = Math.min(1, hudFade, 4 - hudFade); } else hudMesh.material.opacity = 0;

  if (!renderer.xr.isPresenting) camera.rotation.set(-pitch, -yaw, 0, 'YXZ');
  sparkMat.uniforms.uNow.value = state.clockNow; sparkMat.uniforms.uPx.value = renderer.xr.isPresenting ? 800 : innerHeight * 0.9;
  worlds.warm(renderer);   // upload freshly built meshes a couple at a time, never all at once
  let folded;
  { const h = diagBegin('world'); folded = renderBackground(); diagEnd(h); }
  worlds.update(camera, head, !folded && sky.visible && !state.passthrough);   // (when folded, it was drawn into the fold texture)
  updatePortalWorld();
  { const h = diagBegin('main'); renderer.render(scene, camera); diagEnd(h); }
  diagFrame(rawDt, performance.now() - cpu0);
}
renderer.setAnimationLoop(frame);

// lets the preview harness peek at what's going on (no effect on the experience)
window.__dream = { look: (y, p) => { yaw = y; pitch = p; }, frame, backToMenu, birds, enterWorld, enterPortal, openPortalAhead, closePortal, portal, portalMask, worlds, worldsB, renderBackground, updatePortalWorld, setMeshWorlds: v => (meshWorlds = v), get perfInfo() { return { q: perf.res, detail: perf.detail() }; }, diagSend, diag, showVRMenu, hideVRMenu, drawVRMenu, comps, compMats, eyeCam, mainCube, portalCube, cubeStep, cubeRestart, skyMain, skyNext, planets, planetGroup, sparks, burstSparks, creatures, shockwave, eyeData, PU, PPATH, pathXY, joinPath, sky, cursors, lasers, refreshMenu, get MENU_H() { return MENU_H; }, placeVRMenu, menuMesh, menuHits: () => menuHits, menuPoint, menuSelect, startFromVRMenu, startDive, cancelDive, diveEye, pupil, toggleEyes, toggleSlow, perfWatch, applyPerf, readOptions, begin, cycleFold, mutate, toggleMelt, renderer, scene, camera, state, music, perf, setPaused, collapseInto, applyChapter, PATH, SPACE, U, processInputSources, controllers, input, get chapter() { return CHAPTERS[state.chapter]; }, chapters: () => CHAPTERS, happen, HAPPENINGS };
