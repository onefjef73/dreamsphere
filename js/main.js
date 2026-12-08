import * as THREE from 'three';
import { Music, STYLES, SCALE_NAMES } from './music.js?v=33';
import * as SH from './shaders.js?v=33';
import { createWorlds } from './worlds.js?v=33';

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
  0:  { scale: 3.5, corridor: 4,   far: 170, fog: 0.011, amp: 1.6, bob: 3,   lift: 0, chamber: 2 },   // giant orbs drifting in a void
  1:  { scale: 3,   corridor: 5,   far: 130, fog: 0.015, amp: 1.3, bob: 2.5, lift: 0, chamber: 2.5 },   // vast coral caverns
  2:  { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 1,   lift: 0, chamber: 0 },   // hyperspace tunnel (a tunnel on purpose)
  3:  { scale: 2.6, corridor: 7,   far: 140, fog: 0.013, amp: 1.4, bob: 2.5, lift: 0, chamber: 4.5 },   // cathedral-sized mandelbox halls
  4:  { scale: 2.3, corridor: 3.5, far: 120, fog: 0.015, amp: 1.2, bob: 4,   lift: 0, chamber: 1.5 },   // swooping up and down through giant stalks
  5:  { scale: 1,   corridor: 4, far: 80,  fog: 0.025, amp: 1,   bob: 1.5, lift: 0, chamber: 2.5 },   // the long nave
  6:  { scale: 3,   corridor: 5,   far: 150, fog: 0.012, amp: 1.5, bob: 2.5, lift: 0, chamber: 3 },   // giant foam chambers
  7:  { scale: 1,   corridor: 2,   far: 260, fog: 0.005, amp: 2,   bob: 2,   lift: 24, chamber: 1 },  // soaring high over the canyon lands
  8:  { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 1,   lift: 0, chamber: 0 },   // living tunnel (a tunnel on purpose)
  9:  { scale: 3,   corridor: 6,   far: 180, fog: 0.01,  amp: 1.6, bob: 3,   lift: 0, chamber: 1.5 },   // huge staircases floating in open sky
  10: { scale: 1,   corridor: 3.2, far: 55,  fog: 0.04,  amp: 1,   bob: 0.4, lift: -2.2, chamber: 0 },   // the ocean
};
const PATH = { amp: 1, bob: 1, lift: 0 };
const SKIES = 6;
const FOLDS = [0, 3, 5, 6, 8];
// energy arc of the journey: arrive, climb, peak, come back down
const ARC = [0.3, 0.45, 0.6, 0.76, 0.9, 1.0, 0.8, 0.5, 0.2];
function styleFor(e) {
  if (e < 0.3) return pick(['ambient', 'drone', 'gamelan']);
  if (e < 0.6) return pick(['dub', 'gamelan', 'tribal', 'glitch', 'ambient']);
  return pick(['psy', 'acid', 'glitch', 'tribal', 'psy']);
}
function makeChapter(fam, energy) {
  return {
    world: fam.w, sky: Math.floor(Math.random() * SKIES), energy,
    speed: fam.speed * (0.55 + energy * 0.75), dur: Math.round(rand(55, 80)),
    fold: 0, melt: 0,
    eyes: fam.w === 4 ? 1 : (Math.random() < 0.25 ? rand(0.4, 0.8) : rand(0, 0.2)),            // "Lots"
    eyesSome: fam.w === 4 ? 0.5 : (Math.random() < 0.15 ? rand(0.08, 0.2) : 0),                 // "Some" (default)
    style: styleFor(energy), root: 44 + Math.floor(Math.random() * 12), scale: pick(SCALE_NAMES),
    dna: [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)],
  };
}
function makeJourney() {
  let fams = shuffle(FAMILIES);
  while (fams.length < ARC.length) fams = fams.concat(shuffle(FAMILIES));
  const reality = { world: 10, reality: true, sky: 0, energy: 0.1, speed: 6, dur: 40, fold: 0, melt: 0, eyes: 0, style: 'reality', root: 50, scale: 'dorian', dna: [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)] };
  return [reality, ...ARC.map((e, i) => makeChapter(fams[i], e))];
}
let CHAPTERS = makeJourney();

// Flight path (must match pathXY in shaders.js)
const pathXY = z => [(Math.sin(z * 0.031) * 9 + Math.sin(z * 0.011) * 14) * PATH.amp, Math.sin(z * 0.023) * 3.5 * PATH.bob + 1.6 + PATH.lift];
const pathDX = z => (0.031 * 9 * Math.cos(z * 0.031) + 0.011 * 14 * Math.cos(z * 0.011)) * PATH.amp;

// =====================================================================
// Renderer, scene, rig
// =====================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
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
  boost: 0, boostHeld: false, hue: 0, hueVel: 0, flow: 0, energy: 0.3, intensity: 1, timeScale: 1, timeTarget: 1,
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
  uMtn: { value: 1 }, uAppear: { value: 1 }, uLite: { value: 0 }, uBgOnly: { value: 1 }, uHead: { value: new THREE.Vector3(0, 1.6, 0) }, tBg0: { value: null }, tBg1: { value: null }, uBgInfo: { value: new THREE.Vector3(1, 1, 1) },
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32),
  new THREE.ShaderMaterial({ uniforms: U, vertexShader: SH.worldVert, fragmentShader: SH.worldFrag, side: THREE.BackSide, depthWrite: false }));
sky.frustumCulled = false; sky.renderOrder = -1;
scene.add(sky);

// =====================================================================
// Portal
// =====================================================================
const PU = { ...U, uBgOnly: { value: 1 }, uScale: { value: 1 }, uFar: { value: 55 }, uFog: { value: 0.04 }, uCollapse: { value: 0 }, uBend: { value: 0 }, uW: { value: 1 }, uSky: { value: 2 }, uSkyMix: { value: 0 }, uDna: { value: new THREE.Vector4() }, uFold: { value: 0 }, uMelt: { value: 0 }, uInvert: { value: 0 } };
const portal = new THREE.Group();
const PORTAL_R = 2.7;
// inside the ring: the next world's sky, rendered small per eye (renderBackground) and laid in like the sky behind you
const portalSkyScene = new THREE.Scene();
const portalSky = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), new THREE.ShaderMaterial({ uniforms: PU, vertexShader: SH.worldVert, fragmentShader: SH.worldFrag, side: THREE.BackSide, depthWrite: false }));
portalSky.frustumCulled = false; portalSkyScene.add(portalSky);
const portalRT = [0, 1].map(() => new THREE.WebGLRenderTarget(64, 64, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
const portalDiscs = [0, 1].map(i => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(PORTAL_R, 96), new THREE.ShaderMaterial({
    uniforms: { tWorld: { value: portalRT[i].texture }, uSize: { value: new THREE.Vector2(64, 64) }, tInset: { value: portalRT[i].texture }, uInSize: { value: new THREE.Vector2(64, 64) },
                uInRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uInOn: { value: 0 }, tFold: { value: null }, uVP: { value: new THREE.Matrix4() }, uFoldOn: { value: 0 }, uTime: U.uTime, uFold: { value: 0 }, uKAxis: U.uKAxis },
    vertexShader: SH.compositeVert, fragmentShader: SH.compositeFrag, side: THREE.DoubleSide }));
  m.layers.set(i + 1); m.frustumCulled = false; portal.add(m); return m;
});
const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const rim1 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.05, 0.09, 16, 160), rimMat);
const rim2 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.35, 0.03, 8, 6), rimMat);
const rim3 = new THREE.Mesh(new THREE.TorusGeometry(PORTAL_R + 0.6, 0.02, 8, 3), rimMat);
portal.add(rim1, rim2, rim3);
portal.visible = false;
portal.userData = { active: false, normal: new THREE.Vector3(), side: 1, next: 1, born: 0 };
scene.add(portal);

// =====================================================================
// The Watchers
// =====================================================================
const EYES = 36;
const eyeMat = new THREE.ShaderMaterial({ vertexShader: SH.eyeVert, fragmentShader: SH.eyeFrag,
  uniforms: { uTime: { value: 0 }, uHue: { value: 0 }, uKick: { value: 0 }, uIntensity: { value: 1 } } });
const eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 72, 48), eyeMat, EYES);
eyes.frustumCulled = false;
const eyeData = Array.from({ length: EYES }, (_, i) => {
  const seed = Math.random();
  eyes.setColorAt(i, new THREE.Color(seed, 0, 0));
  return { pos: new THREE.Vector3(0, -999, 0), size: 1, blink: 0, alive: false, ph: Math.random() * 10, seed,
    q: new THREE.Quaternion(), look: new THREE.Vector3(), nextGlance: 0 };
});
eyes.instanceColor.needsUpdate = true;
scene.add(eyes);

// The eye dive: a giant eye rises on the path, you fly into its pupil, and come out of another one.
const diveEye = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 96, 64), eyeMat, 1);
diveEye.frustumCulled = false; diveEye.visible = false;
diveEye.setColorAt(0, new THREE.Color(0.37, 0, 0));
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
const starMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uVis: { value: 0 }, uTime: U.uTime, uPx: { value: 1 } },
  vertexShader: 'attribute float bright; uniform float uTime, uPx; varying float vB; void main(){ vB = bright*(0.75 + 0.25*sin(uTime*2.0 + position.x)); gl_PointSize = (1.6 + 2.2*bright)*uPx; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
  fragmentShader: 'uniform float uVis; varying float vB; void main(){ float r = length(gl_PointCoord - 0.5)*2.0; float a = smoothstep(1.0, 0.3, r); gl_FragColor = vec4(vec3(0.9, 0.93, 1.0)*a*(0.35 + 1.6*vB)*uVis, 1.0); }' });
const stars = new THREE.Points(starGeo, starMat); stars.frustumCulled = false; stars.renderOrder = -1; scene.add(stars);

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
  U.uW.value = ch.world; U.uSky.value = ch.sky; state.skyMix = 0; state.skyFading = false;
  const sp = SPACE[ch.world]; U.uScale.value = sp.scale; U.uFar.value = sp.far; U.uFog.value = sp.fog; state.corridorTarget = sp.corridor; U.uChamber.value = sp.chamber;
  dna.set(...(ch.dna || [rand(-0.4, 0.4), rand(-1, 1), rand(-1, 1), rand(-1, 1)])); dnaTarget.copy(dna);
  worlds.setWorld(ch);
  state.fold = ch.fold; state.meltBase = state.meltTarget = ch.melt; state.eyesBase = state.eyes = eyeLevel(ch);
  state.invertTarget = 0; state.timeTarget = 1; music.slow(false); state.bend = 0; state.bendBoost = 0; state.boostSmooth = 0; state.swellRide = 0; state.rideSpeed = 0; state.beatsDone = new Set(); U.uSwell.value.set(0, 0);
  for (const e of eyeData) e.alive = false;
  music.setChapter(ch); music.setMelt(state.meltTarget);
}
function headWorld(out) { rig.updateMatrixWorld(); return out.copy(camera.position).applyMatrix4(rig.matrixWorld); }
function headForward(out) { camera.getWorldDirection(out); return out; }
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3(), head = new THREE.Vector3();

function nextChapterIndex() {
  if (state.mode === 'journey') return state.chapter + 1;
  // pilot: endless, freshly generated worlds
  CHAPTERS.push(makeChapter(pick(FAMILIES.filter(f => f.w !== CHAPTERS[state.chapter].world)), rand(0.35, 1)));
  return CHAPTERS.length - 1;
}
function openPortal() {
  if (state.tr.phase === 'in') return;           // already collapsing into a new world
  if (state.mode === 'journey' && state.chapter >= CHAPTERS.length - 1) { finishJourney(); return; }
  openPortalAhead();   // X / double pinch: a portal opens ahead of you
}
function openPortalAhead() {
  if (portal.userData.active || state.tr.phase !== 'none') return;
  if (state.mode === 'journey' && state.chapter >= CHAPTERS.length - 1) { finishJourney(); return; }
  const next = nextChapterIndex(), ch = CHAPTERS[next];
  { const sp = SPACE[ch.world]; PU.uScale.value = sp.scale; PU.uFar.value = Math.min(sp.far, 90); PU.uFog.value = sp.fog; }
  PU.uW.value = ch.world; PU.uSky.value = ch.sky; PU.uFold.value = 0; PU.uMelt.value = 0; PU.uDna.value.set(...ch.dna);
  headWorld(head);
  if (state.mode === 'journey') {
    // close enough that you reach it in a few seconds, at any speed
    const zp = head.z - THREE.MathUtils.clamp(state.curSpeed * 5, 24, 70);
    const [x, y] = pathXY(zp);
    portal.position.set(x, y, zp);
    portal.userData.normal.set(-pathDX(zp), 0, -1).normalize();
  } else {
    headForward(tmp); tmp.y *= 0.3; tmp.normalize();
    portal.position.copy(head).addScaledVector(tmp, 14);
    portal.userData.normal.copy(tmp);
  }
  portal.lookAt(tmp2.copy(portal.position).add(portal.userData.normal));
  portal.userData.side = Math.sign(tmp3.copy(head).sub(portal.position).dot(portal.userData.normal)) || -1;
  portal.userData.next = next; portal.userData.active = true; portal.userData.born = state.clockNow;
  portal.visible = true;
}
function enterPortal() {
  portal.userData.active = false; portal.visible = false;
  switchWorld(portal.userData.next);
}
// Arrive in the next world: you're already inside its sky (that's what the portal showed); its landscape forms
// out of the haze around you over a second and a half.
function switchWorld(next) {
  if (state.tr.phase !== 'none') return;
  applyChapter(next); U.uAppear.value = 0;
  state.flash = Math.max(state.flash, 0.2); state.waveAge = 0; headWorld(head); U.uWaveOrigin.value.copy(head);
  music.collapseSound(0.6);
}
// The world caves in on itself (1.6 s), the new one is born out of the wreckage (2.2 s)
const COLLAPSE_IN = 2.0, COLLAPSE_OUT = 2.6;
function collapseInto(next, onSwitch) {
  if (state.tr.phase === 'in') return;
  if (state.dive && state.dive.phase !== 'approach') return;   // already inside the eye
  cancelDive();
  state.tr = { phase: 'in', c: state.tr.phase === 'out' ? state.tr.c : 0, kind: Math.floor(Math.random() * 4), next, onSwitch };
  portal.userData.active = false; portal.visible = false;
  music.collapseSound(COLLAPSE_IN);
  for (const b of birds) b.v.multiplyScalar(0.3);
}
function updateCollapse(dt) {
  const tr = state.tr;
  if (tr.phase === 'in') {
    tr.c += dt / COLLAPSE_IN;
    if (tr.c >= 1) {
      tr.c = 1; tr.phase = 'out';
      if (tr.onSwitch) tr.onSwitch(); else applyChapter(tr.next);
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
function finishJourney() {
  if (state.dive || state.tr.phase !== 'none') return;
  if (state.eyeMode !== 'off' && !state.eyesHidden) startDive('loop');
  else { loopJourney(); U.uAppear.value = 0; }
}
// A fresh journey, starting at the ocean again, picked up wherever you are (the dive's darkness hides the jump)
function loopJourney() {
  CHAPTERS = makeJourney(); PATH.amp = PATH.bob = 1; PATH.lift = 0;
  state.s = 0; state.heading = 0; rig.position.set(0, 0, 0); state.vel.set(0, 0, 0);
  portal.userData.active = false; portal.visible = false;
  worlds.prepare(CHAPTERS);
  applyChapter(0);
}
function updatePortal(dt) {
  if (!portal.userData.active) return;
  const age = state.clockNow - portal.userData.born;
  const grow = Math.min(1, age / 1.5);
  portal.scale.setScalar(0.01 + grow * (1 + 0.04 * Math.sin(age * 4)));
  rim2.rotation.z += dt * 0.7; rim3.rotation.z -= dt * 0.4;
  rimMat.color.setHSL((state.hue + age * 0.2) % 1, 1, 0.6);
  const rel = tmp.copy(head).sub(portal.position);
  const along = rel.dot(portal.userData.normal);
  const side = Math.sign(along) || portal.userData.side;
  if (side !== portal.userData.side) {
    const lateral = rel.addScaledVector(portal.userData.normal, -along).length();
    // on the journey you always go through; in pilot you have to aim
    if (state.mode === 'journey' || lateral < PORTAL_R * 1.15) { enterPortal(); return; }
    portal.userData.side = side;
  }
  if (state.mode === 'pilot' && portal.position.distanceTo(head) > 120) { portal.userData.active = false; portal.visible = false; }
}

// =====================================================================
// Powers (yours) and happenings (the world's)
// =====================================================================
function shockwave(originWorld) {
  state.waveAge = 0; U.uWaveOrigin.value.copy(originWorld);
  music.shockSound();
  const local = rig.worldToLocal(tmp.copy(originWorld));
  for (const b of birds) b.v.add(tmp2.copy(b.p).sub(local).normalize().multiplyScalar(9));
  for (const e of eyeData) e.blink = 1;
}
function mutate(quiet) {
  if (CHAPTERS[state.chapter].reality) { state.bendBoost += 0.1; state.flash = Math.max(state.flash, 0.35); }
  dnaTarget.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1));
  state.hueVel += rand(0.15, 0.45); if (!quiet) state.flash = Math.max(state.flash, 0.3);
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
    if (state.eyeMode === 'off' || (state.eyeMode === 'some' && (state.eyesBase === 0 || Math.random() < 0.6))) { HAPPENINGS.hueSpin(); return; }
    state.eyes = state.eyeMode === 'lots' ? 1 : 0.6; for (const e of eyeData) e.alive = false; later(rand(12, 18), () => { state.eyes = state.eyesBase; });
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
  const name = pick(HAPPENING_NAMES.filter(n => n !== lastHappening && !['swarm', 'fold', 'mutate', 'melt'].includes(n)));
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
      else shockwave(c.getWorldPosition(new THREE.Vector3()));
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
    if (src.handedness === 'left') { if (pressed(4)) openPortal(); if (pressed(5)) toggleMelt(); }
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
  if (e.code === 'Digit4') toggleMelt();
  if (e.code === 'Digit5') happen();
  if (e.code === 'KeyN' || e.code === 'Space' || e.code === 'KeyX') { e.preventDefault(); openPortal(); }
  // same letters as the Quest buttons (A strafes in Pilot, so it mutates only in Journey)
  if (e.code === 'KeyB') cycleFold();
  if (e.code === 'KeyY') toggleMelt();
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
  perf.level = 0; perf.grace = 1.5; applyPerf();
}

// Frame-rate guard. One quality dial (perf.res, 0..1) that drops fast when frames run late and creeps back up
// while they're on time. The lower half trades away geometry detail (how far out the fine meshes reach),
// the upper half the sky's resolution. The landscape itself is always drawn at full headset resolution.
const perf = { level: 0, avg: 1 / 72, slow: 0, good: 0, t: 0, grace: 0, rate: 72, res: 0.6, safe: 0.3, ceil: 1, failAt: -99 };
const PERF_STEPS = { smooth: [64, 52, 42, 34], sharp: [90, 72, 56, 42] };
const RES = { min: 0, max: 1 };
// From the top of the dial down: sky resolution, then how far fine geometry reaches, then the Quest's own
// edge blur (soft, not blocky, on clean geometry), then simpler surface patterns as the very last step.
const clamp01 = x => Math.min(1, Math.max(0, x));
perf.bgRes = () => 0.55 + 0.25 * clamp01((perf.res - 0.5) / 0.5);
perf.detail = () => 0.75 + 0.25 * clamp01((perf.res - 0.15) / 0.35);
perf.fov = () => clamp01(1 - perf.res / 0.25) * 0.35;
perf.lite = () => (perf.res < 0.06 ? 1 : 0);
perf.skyInset = () => 0.75 + 0.25 * clamp01((perf.res - 0.4) / 0.4);   // the sky's sharp middle: 0.75 .. full resolution
function applyPerf() {
  const q = state.quality === 'sharp' ? 'sharp' : 'smooth';
  U.uSteps.value = PERF_STEPS[q][perf.level];
  U.uShadows.value = state.quality === 'sharp' && perf.level === 0 ? 1 : 0;
  U.uLite.value = perf.lite();
  if (renderer.xr.isPresenting) renderer.xr.setFoveation(perf.fov());
}
function perfWatch(rawDt) {
  if (!renderer.xr.isPresenting || state.paused || !state.started || rawDt <= 0 || rawDt > 0.2) return;
  perf.t += rawDt;
  const budget = 1 / perf.rate;
  if (perf.grace > 0) { perf.grace -= rawDt; perf.avg = budget; return; }   // let a change settle before judging it
  perf.avg += (rawDt - perf.avg) * 0.15;
  if (perf.avg > budget * 1.1) { perf.slow += rawDt; perf.good = 0; } else { perf.good += rawDt; perf.slow = 0; }
  if (perf.slow > 0.25) {
    if (perf.res > RES.min + 0.001) {
      perf.ceil = Math.min(perf.ceil, perf.res - 0.02); perf.failAt = perf.t;
      perf.res = perf.res > perf.safe + 0.001 ? perf.safe : Math.max(RES.min, perf.res - 0.12);   // a step up that failed goes straight back to the last level that held
      perf.safe = Math.min(perf.safe, perf.res);
      applyPerf();
    }
    perf.slow = perf.good = 0; perf.grace = 0.4;
  } else if (perf.good > 2.5) {
    perf.safe = perf.res;   // held for 2.5 s
    if (perf.res < Math.min(RES.max, perf.ceil) - 0.001) { perf.res = Math.min(RES.max, perf.ceil, perf.res + 0.04); applyPerf(); }
    perf.good = 0; perf.grace = 0.3;
  }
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
  CHAPTERS = makeJourney(); PATH.amp = PATH.bob = 1; PATH.lift = 0; cancelDive();
  state.s = 0; state.yawOffset = 0; state.heading = 0; rig.position.set(0, 0, 0); state.vel.set(0, 0, 0); state.timers = [];
  portal.userData.active = false; portal.visible = false; state.tr = { phase: 'none', c: 0, kind: 0, next: 0 }; U.uCollapse.value = 0;
  worlds.prepare(CHAPTERS);   // start building the fractal worlds' geometry now
  applyChapter(0); music.start();
}
// =====================================================================
// Rendering. The landscapes are real 3D geometry (worlds.js), drawn at full headset resolution.
// Behind them, the sky is rendered per eye into a small texture by the original world shader in sky-only
// mode, laid in with a smooth upscale; the landscape's distance haze samples that same texture.
// =====================================================================
const worldScene = new THREE.Scene();
const worldMeshXR = new THREE.Mesh(sky.geometry, sky.material); worldMeshXR.frustumCulled = false; worldScene.add(worldMeshXR);
const mkRT = () => new THREE.WebGLRenderTarget(64, 64, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const worldRT = [mkRT(), mkRT()], skyInsetRT = [mkRT(), mkRT()];
const SKY_INSET = 0.42;   // the middle of each eye's view (about ±27°): the sky is drawn at full resolution there
const mkCam = () => { const c = new THREE.PerspectiveCamera(); c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; return c; };
const eyeCam = [mkCam(), mkCam()], portalCam = mkCam(), insetCam = mkCam(), insetM = new THREE.Matrix4();
const compMats = [0, 1].map(i => new THREE.ShaderMaterial({
  uniforms: { tWorld: { value: worldRT[i].texture }, uSize: { value: new THREE.Vector2(64, 64) },
              tInset: { value: skyInsetRT[i].texture }, uInSize: { value: new THREE.Vector2(64, 64) }, uInRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uInOn: { value: 0 },
              tFold: { value: null }, uVP: { value: new THREE.Matrix4() }, uFoldOn: { value: 0 }, uTime: U.uTime, uFold: U.uFold, uKAxis: U.uKAxis },
  vertexShader: SH.compositeVert, fragmentShader: SH.compositeFrag, side: THREE.BackSide, depthWrite: false, depthTest: false }));
const comps = compMats.map((m, i) => { const o = new THREE.Mesh(new THREE.SphereGeometry(35, 48, 24), m); o.layers.set(i + 1); o.frustumCulled = false; o.renderOrder = -1; o.visible = false; scene.add(o); return o; });
const SKY_LAYER_HIDDEN = 5;
sky.layers.set(SKY_LAYER_HIDDEN);   // the sky is always drawn through the background pass now
U.tBg0.value = worldRT[0].texture; U.tBg1.value = worldRT[1].texture;
const fit = (rt, w, h) => { if (rt.width !== w || rt.height !== h) rt.setSize(w, h); };
const px4 = v => Math.max(64, Math.round(v / 4) * 4);
const worlds = createWorlds({ SH, U, scene, camera, pathXY, detail: () => perf.detail() });
// Kaleidoscope with real geometry: draw sky + landscape per eye into a texture (with a wider view, so folded
// directions still land inside it), then the background composite folds every view direction into it.
const foldRT = [0, 1].map(() => new THREE.WebGLRenderTarget(64, 64, { samples: 4, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
const foldScene = new THREE.Scene();
const foldBgMat = compMats[0].clone(); foldBgMat.uniforms.uFoldOn = { value: 0 };
const foldBg = new THREE.Mesh(comps[0].geometry, foldBgMat); foldBg.frustumCulled = false; foldBg.renderOrder = -1; foldScene.add(foldBg);
const WIDEN = new THREE.Matrix4().makeScale(0.78, 0.78, 1);   // ~28% wider view for the folded pass
const folding = () => meshWorlds && U.uFold.value > 0 && sky.visible && !state.passthrough;
let meshWorlds = true;   // false = the old raymarched landscapes (kept for side-by-side checks)
// The sky (and, with meshWorlds off, the old raymarched world) for each eye, into its texture.
function renderBackground() {
  const xr = renderer.xr, inXR = xr.isPresenting;
  let cams;
  if (inXR) { xr.updateCamera(camera); cams = xr.getCamera().cameras; }
  else { rig.updateMatrixWorld(true); camera.updateMatrixWorld(); cams = [camera]; }
  headWorld(head); U.uHead.value.copy(head);
  const want = sky.visible;   // hidden in the start-panel lobby and in passthrough
  comps.forEach((o, i) => { o.visible = want && !!cams[i]; o.position.copy(head); o.layers.set(inXR ? i + 1 : (i === 0 ? 0 : 7)); });
  const canvas = renderer.domElement;
  const vpW = inXR ? cams[0].viewport.z : canvas.width, vpH = inXR ? cams[0].viewport.w : canvas.height;
  U.uBgInfo.value.set(vpW, vpH, inXR ? 2 : 1);
  if (!want) return false;
  worldMeshXR.position.copy(head);
  U.uBgOnly.value = meshWorlds ? 1 : 0; U.uPix.value = 0; U.uSkipRect.value.set(-1, -1, -1, -1);
  U.uMtn.value = meshWorlds ? 0 : 1;   // the mountains are geometry: keep them out of the soft background
  const fold = folding(), foldN = U.uFold.value;
  if (fold) U.uFold.value = 0;   // the composite does the folding
  const res = meshWorlds ? (inXR ? perf.bgRes() : 0.6) : (inXR ? 0.45 : 1);
  const prevRT = renderer.getRenderTarget();
  xr.enabled = false;
  for (let i = 0; i < Math.min(2, cams.length); i++) {
    const w = px4(vpW * res), h = px4(vpH * res);
    fit(worldRT[i], w, h); compMats[i].uniforms.uSize.value.set(w, h);
    const ec = eyeCam[i], src = cams[i];
    ec.matrixWorld.copy(src.matrixWorld); ec.matrixWorldInverse.copy(src.matrixWorldInverse);
    ec.projectionMatrix.copy(src.projectionMatrix);
    if (fold) ec.projectionMatrix.premultiply(WIDEN);
    ec.projectionMatrixInverse.copy(ec.projectionMatrix).invert();
    renderer.setRenderTarget(worldRT[i]); renderer.render(worldScene, ec);
    // the sharp middle: same view, projection narrowed to the centre rectangle, at full eye resolution
    const cm = compMats[i].uniforms; cm.uInOn.value = 0;
    if (!fold && meshWorlds) {
      const P = ec.projectionMatrix.elements, cx = -P[8], cy = -P[9];
      insetM.set(1 / SKY_INSET, 0, 0, -cx / SKY_INSET, 0, 1 / SKY_INSET, 0, -cy / SKY_INSET, 0, 0, 1, 0, 0, 0, 0, 1);
      insetCam.matrixWorld.copy(ec.matrixWorld); insetCam.matrixWorldInverse.copy(ec.matrixWorldInverse);
      insetCam.projectionMatrix.multiplyMatrices(insetM, ec.projectionMatrix); insetCam.projectionMatrixInverse.copy(insetCam.projectionMatrix).invert();
      const iw = px4(vpW * SKY_INSET * perf.skyInset()), ih = px4(vpH * SKY_INSET * perf.skyInset());
      fit(skyInsetRT[i], iw, ih); cm.uInSize.value.set(iw, ih); cm.uInRect.value.set(cx, cy, SKY_INSET, SKY_INSET); cm.uInOn.value = 1;
      renderer.setRenderTarget(skyInsetRT[i]); renderer.render(worldScene, insetCam);
    }
    if (portal.visible) {   // the next world's sky, for the inside of the portal
      const pw = px4(vpW * 0.45), ph = px4(vpH * 0.45);
      fit(portalRT[i], pw, ph); portalDiscs[i].material.uniforms.uSize.value.set(pw, ph);
      portalCam.matrixWorld.copy(src.matrixWorld); portalCam.matrixWorldInverse.copy(src.matrixWorldInverse);
      portalCam.projectionMatrix.copy(src.projectionMatrix); portalCam.projectionMatrixInverse.copy(src.projectionMatrixInverse);
      portalSky.position.copy(head);
      renderer.setRenderTarget(portalRT[i]); renderer.render(portalSkyScene, portalCam);
    }
  }
  portalDiscs.forEach((m, i) => m.layers.set(inXR ? i + 1 : (i === 0 ? 0 : 7)));
  U.uFold.value = foldN;
  // kaleidoscope: sky + landscape into foldRT per eye, folded later by the composite
  for (let i = 0; i < 2; i++) compMats[i].uniforms.uFoldOn.value = 0;
  if (fold) {
    const tb0 = U.tBg0.value, info = U.uBgInfo.value.clone();
    foldScene.add(worlds.group);   // (taken back below)
    foldBg.position.copy(head);
    for (let i = 0; i < Math.min(2, cams.length); i++) {
      const w = px4(vpW), h = px4(vpH);
      fit(foldRT[i], w, h);
      foldBgMat.uniforms.tWorld.value = worldRT[i].texture; foldBgMat.uniforms.uSize.value.set(worldRT[i].width, worldRT[i].height);
      U.tBg0.value = worldRT[i].texture; U.uBgInfo.value.set(w, h, 1);
      worlds.update(eyeCam[i], head, true);
      renderer.setRenderTarget(foldRT[i]); renderer.clear(); renderer.render(foldScene, eyeCam[i]);
      const m = compMats[i].uniforms; m.uFoldOn.value = 1; m.tFold.value = foldRT[i].texture;
      m.uVP.value.multiplyMatrices(eyeCam[i].projectionMatrix, eyeCam[i].matrixWorldInverse);
    }
    scene.add(worlds.group);
    U.tBg0.value = tb0; U.uBgInfo.value.copy(info);
  }
  xr.enabled = true;
  renderer.setRenderTarget(prevRT);
  U.uMtn.value = 1;
  return fold;
}

// ---- Temporary headset diagnostics (installed store app only): performance numbers, sent to the developer's Mac ----
const DIAG_URL = 'https://candles-boulevard-restaurant-binary.trycloudflare.com/log';
const diag = { frames: 0, slow: 0, dtSum: 0, gpuWorld: [], gpuMain: [], pending: [], last: 0, ext: undefined, gpu: '' };
const diagOn = () => window.getDigitalGoodsService !== undefined || /[?&]diag\b/.test(location.search);
function diagSend(kind) {
  if (!diagOn()) return;
  const s = renderer.xr.getSession(), bl = renderer.xr.getBaseLayer && renderer.xr.getBaseLayer(), cams = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras : [];
  const med = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return +b[b.length >> 1].toFixed(2); };
  const body = { kind, v: 33, t: +perf.t.toFixed(1), ua: navigator.userAgent, gpu: diag.gpu,
    fb: bl ? [bl.framebufferWidth || bl.textureWidth, bl.framebufferHeight || bl.textureHeight] : null, eye: cams[0] ? [cams[0].viewport.z, cams[0].viewport.w] : null,
    rates: s && s.supportedFrameRates ? [...s.supportedFrameRates] : null, rate: s ? s.frameRate : null,
    q: +perf.res.toFixed(3), detail: +perf.detail().toFixed(2), bgRes: +perf.bgRes().toFixed(2), fov: +perf.fov().toFixed(2), lite: perf.lite(), safe: +perf.safe.toFixed(3), ceil: +perf.ceil.toFixed(3),
    sky: [worldRT[0].width, worldRT[0].height], tris: worlds.stats.tris, draws: worlds.stats.draws, meshWorlds,
    frames: diag.frames, avgMs: diag.frames ? +(diag.dtSum / diag.frames * 1000).toFixed(2) : null, slowPct: diag.frames ? +(100 * diag.slow / diag.frames).toFixed(1) : null,
    gpuWorldMs: med(diag.gpuWorld), gpuMainMs: med(diag.gpuMain), world: CHAPTERS[state.chapter] && CHAPTERS[state.chapter].world, started: state.started, menu: menuMesh.visible };
  diag.frames = diag.slow = diag.dtSum = 0; diag.gpuWorld = []; diag.gpuMain = [];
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
function diagFrame(rawDt) {
  if (!diagOn() || !renderer.xr.isPresenting) return;
  diag.frames++; diag.dtSum += rawDt; if (rawDt > 1.5 / (perf.rate || 72)) diag.slow++;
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
  const keep = new Set([menuMesh, lobbyBg, rig, camera, ...controllers, ...comps, ...cursors, worlds.group]);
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
  cancelDive(); portal.userData.active = false; portal.visible = false;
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
  perf.rate = 72; perf.res = 0.6; perf.safe = 0.4; perf.ceil = 1; perf.level = 0; perf.grace = 1.5; applyPerf();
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
function realityTick(dt) {
  const ch = CHAPTERS[state.chapter];
  state.boostSmooth += (state.bendBoost - state.boostSmooth) * Math.min(1, dt * 2);   // A skips ahead smoothly, never in a jump
  const x = THREE.MathUtils.clamp((state.chTime - 2) / (ch.dur - 6) + state.boostSmooth, 0, 1);
  state.bend = x;
  const xs = THREE.MathUtils.clamp((state.chTime - 2) / (ch.dur - 6), 0, 1);   // the swell keeps its own clock so A never jerks you up or down
  const [off, H] = swellAt(xs), crestZ = rig.position.z + off, dz = rig.position.z - crestZ, w = dz > 0 ? 45 : 70;
  U.uSwell.value.set(crestZ, H);
  const ride = H * (1 + 0.25 * Math.sin(rig.position.x * 0.02 + 1.3)) * Math.exp(-dz * dz / (w * w));
  state.rideSpeed = dt > 0 ? Math.abs(ride - state.swellRide) / dt : 0;
  state.swellRide = ride;
  for (const [at, kind] of BEATS) { const v = kind === 'swell' || kind === 'lift' ? xs : x; if (v >= at && !state.beatsDone.has(kind)) {
    state.beatsDone.add(kind);
    if (v - at < 0.05) { music.realityBeat(kind); if (kind !== 'swell') rumble(kind === 'lift' ? 0.8 : 0.5, kind === 'lift' ? 400 : 250); }
  } }
  if (state.bend >= 1 && state.tr.phase === 'none') collapseInto(state.chapter + 1);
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
  rig.position.set(x, y - 1.6, z);
  const heading = Math.atan2(pathDX(z), 1);
  state.heading += (heading - state.heading) * Math.min(1, dt * 1.5);
  rig.rotation.y = state.heading + state.yawOffset;
  state.hue = (state.hue + input.ry * dt * 0.1 + 1) % 1;
  state.chTime += dt;
  if (ch.reality) { realityTick(dt); rig.position.y += state.swellRide; return; }
  if (state.chTime > ch.dur - 10 && !portal.userData.active && !state.dive && diveEligible(ch)) startDive(state.chapter + 1);
  if (state.chTime > ch.dur - 8 && !portal.userData.active && !state.dive) openPortalAhead();
  // safety net: never get stuck in a chapter
  if (state.chTime > ch.dur + 10 && state.tr.phase === 'none' && !state.dive) { if (state.chapter >= CHAPTERS.length - 1) finishJourney(); else { portal.userData.active = false; portal.visible = false; switchWorld(state.chapter + 1); } }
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
  if (!renderer.xr.isPresenting) return;
  if (Math.abs(input.rx) > 0.7 && input.snapReady) { state.yawOffset -= Math.sign(input.rx) * Math.PI / 6; input.snapReady = false; }
  if (Math.abs(input.rx) < 0.3) input.snapReady = true;
}

// =====================================================================
// Creatures
// =====================================================================
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
function spawnEye(e) {
  if (state.mode === 'journey') {
    const z = head.z - (12 + Math.random() * 110);
    const [x, y] = pathXY(z), a = Math.random() * TAU, r = 6 + Math.random() * 10;
    e.pos.set(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, z);
  } else {
    tmp2.randomDirection().multiplyScalar(10 + Math.random() * 20);
    e.pos.copy(head).add(tmp2);
  }
  e.size = 0.6 + Math.pow(Math.random(), 2) * 3.0; e.alive = true; e.blink = 0;
  e.q.random(); e.look.randomDirection().multiplyScalar(6); e.nextGlance = state.clockNow + rand(0.5, 2);
}
const eyeCol = new THREE.Color(), lookAtM = new THREE.Matrix4(), qT = new THREE.Quaternion(), gaze = new THREE.Vector3();
function diveEligible(ch) {
  return state.mode === 'journey' && ch.world === 4 && state.eyeMode !== 'off' && !state.eyesHidden && state.chapter < CHAPTERS.length - 1;
}
function startDive(next) {
  if (state.dive || state.tr.phase !== 'none') return;
  state.dive = { phase: 'approach', t: 0, next, size: 0, ahead: THREE.MathUtils.clamp(state.curSpeed * 6, 28, 60) };   // ~6 s away
  const seed = Math.random();
  diveEye.setColorAt(0, eyeCol.setRGB(seed, 0, 1)); diveEye.instanceColor.needsUpdate = true;   // blue = steady pupil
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
      if (d.next === 'loop') loopJourney(); else applyChapter(d.next);
      state.timeTarget = 1; pupilMat.uniforms.uFade.value = 1;
      pupilMat.uniforms.uDisk.value = 0; pupilMat.uniforms.uHole.value = 0; pupilMat.uniforms.uSeed.value = Math.random(); pupilMat.uniforms.uCenter.value.set(0, 0);
    }
  } else if (d.phase === 'dark') {
    if (d.t > 0.6) { d.phase = 'open'; d.t = 0; for (const e of eyeData) e.blink = 1; }
  } else if (d.phase === 'open') {
    const k = Math.min(1, d.t / 2.2), e = 1 - Math.pow(1 - k, 3);   // opens fast, then slows like a real pupil
    pupilMat.uniforms.uHole.value = e * 2.8;
    pupilMat.uniforms.uFade.value = 1 - Math.max(0, (k - 0.75) / 0.25);
    if (k >= 1) cancelDive();
  }
}
function updateEyes(dt, kick) {
  const beachEyes = state.eyeMode === 'off' ? 0 : state.eyeMode === 'lots' ? 0.6 : 0.2;
  const count = state.eyesHidden ? 0 : Math.round((CHAPTERS[state.chapter].reality ? THREE.MathUtils.smoothstep(state.bend, 0.6, 0.95) * beachEyes : state.eyes) * EYES);
  eyeData.forEach((e, i) => {
    if (i >= count) { m4.makeScale(0.0001, 0.0001, 0.0001); eyes.setMatrixAt(i, m4); return; }
    const gone = state.mode === 'journey' ? e.pos.z > head.z + 6 : e.pos.distanceTo(head) > 36;
    if (!e.alive || gone) spawnEye(e);
    // blink: a third eyelid sweeps across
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
    const melt = 1 - THREE.MathUtils.smoothstep(U.uCollapse.value, 0.6, 0.93);   // eyes dissolve into the light at the swap, so they never pop
    const sz = e.size * (1 + 0.04 * kick) * (1 + 0.5 * U.uCollapse.value) * melt + 0.0001;
    eyes.setMatrixAt(i, m4.compose(e.pos, e.q, s3.set(sz, sz, sz)));
    eyes.setColorAt(i, eyeCol.setRGB(e.seed, Math.sin(Math.min(1, e.blink) * Math.PI), 0));
  });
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
function frame() {
  const rawDt = Math.min(clock.getDelta(), 0.1);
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
    for (let i = state.timers.length - 1; i >= 0; i--) if (state.timers[i].at <= now) { const t = state.timers[i]; state.timers.splice(i, 1); t.fn(); }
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
  { const sp = SPACE[CHAPTERS[state.chapter].world], k = Math.min(1, dt * 0.35);
    PATH.amp += (sp.amp - PATH.amp) * k; PATH.bob += (sp.bob - PATH.bob) * k; PATH.lift += (sp.lift - PATH.lift) * k;
    U.uPathAmp.value = PATH.amp; U.uPathBob.value = PATH.bob; U.uPathLift.value = PATH.lift;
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
  if (state.started) { updateEyes(dt, kick); updateFlock(dt * state.timeScale, now, kick, fire); updatePortal(dt); }

  sky.position.copy(head); lobbyBg.position.copy(head); stars.position.copy(head);
  { const isVoid = s => (s === 0 ? 1 : 0); starMat.uniforms.uVis.value = meshWorlds && CHAPTERS[state.chapter] && !CHAPTERS[state.chapter].reality ? isVoid(U.uSky.value) * (1 - U.uSkyMix.value) + isVoid(U.uSky2.value) * U.uSkyMix.value : 0;
    starMat.uniforms.uPx.value = renderer.xr.isPresenting ? 1.3 : 1; stars.visible = starMat.uniforms.uVis.value > 0.01 && sky.visible; }
  vignetteMat.uniforms.uAmt.value = renderer.xr.isPresenting && state.comfort ? THREE.MathUtils.clamp((state.curSpeed + (CHAPTERS[state.chapter].reality ? state.rideSpeed * 1.5 : 0) - 2.5) / 9, 0, 0.75) : 0;
  vignette.visible = vignetteMat.uniforms.uAmt.value > 0.002;   // a full-screen layer: only draw it when it shows
  if (hudFade > 0) { hudFade -= dt; hudMesh.material.opacity = Math.min(1, hudFade, 4 - hudFade); } else hudMesh.material.opacity = 0;

  if (!renderer.xr.isPresenting) camera.rotation.set(-pitch, -yaw, 0, 'YXZ');
  worlds.warm(renderer);   // upload freshly built meshes a couple at a time, never all at once
  let folded;
  { const h = diagBegin('world'); folded = renderBackground(); diagEnd(h); }
  worlds.update(camera, head, !folded && meshWorlds && sky.visible && !state.passthrough);   // (when folded, it was drawn into the fold texture)
  { const h = diagBegin('main'); renderer.render(scene, camera); diagEnd(h); }
  diagFrame(rawDt);
}
renderer.setAnimationLoop(frame);

// lets the preview harness peek at what's going on (no effect on the experience)
window.__dream = { frame, backToMenu, finishJourney, birds, switchWorld, openPortalAhead, portal, loopJourney, worlds, renderBackground, setMeshWorlds: v => (meshWorlds = v), get perfInfo() { return { q: perf.res, detail: perf.detail(), bgRes: perf.bgRes() }; }, diagSend, diag, showVRMenu, hideVRMenu, drawVRMenu, worldRT, comps, compMats, eyeCam, worldScene, worldMeshXR, sky, cursors, lasers, refreshMenu, get MENU_H() { return MENU_H; }, placeVRMenu, menuMesh, menuHits: () => menuHits, menuPoint, menuSelect, startFromVRMenu, startDive, cancelDive, diveEye, pupil, toggleEyes, perfWatch, applyPerf, readOptions, begin, cycleFold, mutate, toggleMelt, renderer, scene, camera, state, music, perf, setPaused, collapseInto, applyChapter, PATH, SPACE, U, processInputSources, controllers, input, get chapter() { return CHAPTERS[state.chapter]; }, chapters: () => CHAPTERS, happen, HAPPENINGS };
