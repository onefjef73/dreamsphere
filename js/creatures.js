// =====================================================================
// The worlds' other inhabitants (so it isn't all eyes): sea birds over the ocean, manta rays gliding through the
// open worlds, glowing jellyfish drifting in the caverns. Like the eyes, each one appears far ahead out of the
// haze, keeps to the open space round your flight line (nothing passes through it), stays where it is as you go by,
// and is only taken away once it's behind you and out of sight.
// =====================================================================
import * as THREE from 'three';

const TAU = Math.PI * 2;
const rand = (a = 0, b = 1) => a + (b - a) * Math.random();

// which creatures live in which world, and how many are out at once
const LIVES = {
  0: { kind: 'manta', n: 6 },   // orbs
  1: { kind: 'jelly', n: 12 },  // coral
  3: { kind: 'jelly', n: 9 },   // mandelbox halls
  5: { kind: 'jelly', n: 9 },   // the nave
  6: { kind: 'jelly', n: 11 },  // foam
  7: { kind: 'manta', n: 9, open: 40 },   // canyon lands (all open sky)
  9: { kind: 'manta', n: 7 },   // staircases
  10: { kind: 'gull', n: 24 },  // the ocean (until reality starts to crack)
};

const HEAD = /* glsl */`
  precision highp float;
  uniform float uTime, uHue, uFog, uSkyF, uIntensity;
  uniform samplerCube tSkyA, tSkyB;
  varying vec3 vW; varying vec3 vN; varying vec2 vP; varying vec3 vI;
  vec3 pal(float t){ return 0.5 + 0.5*cos(6.2831853*(t + vec3(0.0, 0.33, 0.67))); }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
`;
const VERT = HEAD + /* glsl */`
  uniform float uKind;
  attribute vec2 aP;      // shape parameters
  attribute float aPart;  // jelly: 0 bell, 1 tentacle, 2 oral arm
  // returns the local position for parameters (u, v); kind 0 gull, 1 manta, 2 jelly
  vec3 shape(vec2 p, float part, float seed, float t){
    if(uKind < 0.5){            // gull: two bent wings, beating then gliding
      float u = p.x, v = p.y, au = abs(u);
      float beat = sin(t*7.0 + seed*40.0), flap = beat*smoothstep(0.35, 0.65, sin(t*0.9 + seed*13.0));   // bursts of beats between glides
      float lead = 0.18 - 0.35*au*au, trail = -0.12 - 0.1*au;            // swept-back wing outline
      vec3 q = vec3(u*1.0, 0.0, -mix(lead, trail, v));                      // (nose towards -z)
      q.y = au*0.18 + flap*au*0.55 - pow(max(au - 0.45, 0.0), 1.5)*0.6*(1.0 - flap*0.5);   // gull bend at the elbow
      if(part > 0.5){ q = vec3(u*0.07, 0.02 - v*0.02, -(0.32 - v*0.75)); }   // body
      return q;
    } else if(uKind < 1.5){     // manta ray: a broad diamond wing, rippling as it flies
      float u = p.x, v = p.y, au = abs(u);
      if(part > 0.5){           // the long thin tail
        return vec3(u*0.012, 0.0, 0.62 + v*1.25) + vec3(0.0, 0.05*sin(t*1.6 - v*4.0 + seed*9.0)*v, 0.0);
      }
      // nose forward (-z), wings swept back to pointed tips, two little horn-fins at the front
      float front = -0.5 + 0.6*pow(au, 1.3) - 0.1*exp(-pow((au - 0.13)/0.05, 2.0)), back = 0.45 - 0.33*pow(au, 0.8);
      vec3 q = vec3(u, 0.0, mix(front, back, v));
      q.y = 0.14*(1.0 - au)*(1.0 - au)*sin(3.14159*v) + 0.16*au;         // the body's bulge, wings raised in a shallow V
      q.y += sin(t*1.25 - au*1.6 - v*0.8 + seed*20.0)*0.28*pow(au, 1.6);  // the slow wave along each wing
      q.x *= 1.0 - 0.06*sin(t*1.25 - 0.8 + seed*20.0)*au;
      return q;
    }
    // jellyfish: a pulsing bell, trailing tentacles and frilled arms
    float pulse = sin(t*1.7 + seed*30.0), a = p.x, v = p.y;
    if(part < 0.5){
      float r = sin(min(v, 1.0)*1.45)*(1.0 - 0.14*pulse*smoothstep(0.3, 1.0, v));
      float h = 0.85*(1.0 - pow(v, 1.7)) - 0.12*smoothstep(0.85, 1.0, v);
      return vec3(cos(a)*r, h + 0.04*pulse, sin(a)*r);
    }
    float pk = floor(part + 0.01), side = fract(part) > 0.25 ? 1.0 : -1.0;   // tentacle (1) or arm (2); which edge of its ribbon
    float L = pk < 1.5 ? 3.2 : 1.6, w = pk < 1.5 ? 0.03 : 0.1;
    float rr = (pk < 1.5 ? 0.92 : 0.18)*(1.0 - 0.14*pulse);
    float s = v, sway = sin(t*1.1 - s*4.0 + a*3.0 + seed*7.0)*0.25*s;
    vec3 q = vec3(cos(a)*rr, -0.08, sin(a)*rr) + vec3(sway, -s*L, sway*0.6*cos(a*2.0));
    float wid = w*(1.0 - s*0.6); if(pk > 1.5) wid *= 1.0 + 0.8*s*(0.5 + 0.5*sin(s*18.0 + t*2.0));   // the arms' frills
    q.xz += vec2(-sin(a), cos(a))*wid*side;
    return q;
  }
  void main(){
    float seed = instanceColor.r, t = uTime*(0.6 + 0.4*fract(seed*7.3)) + seed*50.0;
    vec3 q = shape(aP, aPart, seed, t);
    // a normal from the shape itself
    vec3 qu = shape(aP + vec2(0.01, 0.0), aPart, seed, t), qv = shape(aP + vec2(0.0, 0.01), aPart, seed, t);
    vec3 n = normalize(cross(qu - q, qv - q));
    if(uKind > 1.5 && aPart > 0.5) n = normalize(vec3(q.x, 0.0, q.z) + 1e-4);
    mat4 m = modelMatrix * instanceMatrix;
    vec4 wp = m * vec4(q, 1.0);
    vW = wp.xyz; vN = normalize(mat3(m) * n); vP = vec2(aP.y, aPart); vI = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const FRAG = HEAD + /* glsl */`
  uniform float uKind;
  void main(){
    vec3 rd = normalize(vW - cameraPosition); float d = length(vW - cameraPosition);
    vec3 n = normalize(vN); if(dot(n, rd) > 0.0) n = -n;
    float ndv = max(dot(n, -rd), 0.0), seed = vI.r;
    vec3 col;
    vec3 L = normalize(vec3(0.3, 0.85, 0.4));
    if(uKind < 0.5){            // gull: a soft dark silhouette against the sunset, a little light on top
      col = vec3(0.09, 0.08, 0.1) + vec3(1.0, 0.75, 0.55)*0.18*max(dot(n, normalize(vec3(0.25, 0.4, -1.0))), 0.0);
    } else if(uKind < 1.5){     // manta: dark back with pale spots, glowing rim in the world's colour
      vec3 acc = pal(uHue + seed*0.3 + 0.55);
      float top = smoothstep(-0.2, 0.2, n.y);
      vec3 belly = mix(vec3(0.26, 0.27, 0.33), acc, 0.25);
      col = mix(belly, vec3(0.05, 0.06, 0.1), top);
      col *= 0.45 + 0.6*max(dot(n, L), 0.0);
      col += acc*pow(1.0 - ndv, 3.0)*1.2 + acc*0.08;
    } else {                    // jellyfish: glowing, see-through looking (bright edges, dim middle)
      vec3 acc = pal(uHue + seed*0.5), acc2 = pal(uHue + seed*0.5 + 0.3);
      float rim = pow(1.0 - ndv, 2.2);
      col = vI.b < 0.0 ? vec3(0.0) : acc*(0.12 + 1.6*rim);
      if(vP.y > 0.5) col = mix(acc2, acc, vP.x)*(0.9 - 0.6*vP.x);   // tentacles and arms
      col += acc2*0.25*smoothstep(0.55, 1.0, vP.x)*step(vP.y, 0.5);    // the glowing rim of the bell
    }
    col = aces(col*1.2*uIntensity); col = pow(col, vec3(1.0/2.2));
    vec3 bg = mix(textureCube(tSkyA, rd).rgb, textureCube(tSkyB, rd).rgb, uSkyF);
    col = mix(bg, col, exp(-d*uFog*(uKind < 0.5 ? 0.06 : 0.8))*vI.g);   // (the sea air is clear: gulls far off still show)
    gl_FragColor = vec4(col, 1.0);
  }`;

function geoGull() {
  const ap = [], part = [], idx = [];
  const NU = 16, NV = 2;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { ap.push(-1 + 2 * i / NU, j / NV); part.push(0); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const base = ap.length / 2;
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 2; i++) { ap.push(-1 + i, j / 4); part.push(1); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const a = base + j * 3 + i, b = a + 1, c = a + 3, d = c + 1; idx.push(a, c, b, b, c, d); }
  return finish(ap, part, idx);
}
function geoManta() {
  const ap = [], part = [], idx = [];
  const NU = 28, NV = 10;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { ap.push(-1 + 2 * i / NU, j / NV); part.push(0); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const base = ap.length / 2, NT = 14;
  for (let j = 0; j <= NT; j++) for (let i = 0; i <= 1; i++) { ap.push(i ? 1 : -1, j / NT); part.push(1); }
  for (let j = 0; j < NT; j++) { const a = base + j * 2, b = a + 1, c = a + 2, d = c + 1; idx.push(a, c, b, b, c, d); }
  return finish(ap, part, idx);
}
function geoJelly() {
  const ap = [], part = [], idx = [];
  const NA = 36, NV = 12;
  for (let j = 0; j <= NV; j++) for (let i = 0; i < NA; i++) { ap.push(i / NA * TAU, j / NV); part.push(0); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA, c = a + NA, d = b + NA; idx.push(a, b, c, b, d, c); }
  // tentacles (thin ribbons round the rim) and four frilled arms in the middle: each a strip of two edges
  const strip = (ang, kind, segs) => {
    const base = ap.length / 2;
    for (let j = 0; j <= segs; j++) for (const side of [0, 0.5]) { ap.push(ang, j / segs); part.push(kind + side); }
    for (let j = 0; j < segs; j++) { const a = base + j * 2, b = a + 1, c = a + 2, d = c + 1; idx.push(a, c, b, b, c, d); }
  };
  for (let k = 0; k < 12; k++) strip(k / 12 * TAU + 0.13, 1, 18);
  for (let k = 0; k < 4; k++) strip(k / 4 * TAU + 0.4, 2, 12);
  return finish(ap, part, idx);
}
function finish(ap, part, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('aP', new THREE.Float32BufferAttribute(ap, 2)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(part.length * 3), 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

export function createCreatures({ scene, U, sky, pathXY, corridorAt }) {
  const shared = { uTime: { value: 0 }, uHue: U.uHue, uFog: U.uFog, uIntensity: U.uIntensity, tSkyA: sky.tSkyA, tSkyB: sky.tSkyB, uSkyF: sky.uSkyF };
  const KINDS = { gull: [0, geoGull(), 40], manta: [1, geoManta(), 16], jelly: [2, geoJelly(), 16] };
  const meshes = {}, pools = {};
  for (const [name, [k, geo, max]] of Object.entries(KINDS)) {
    const mat = new THREE.ShaderMaterial({ uniforms: { ...shared, uKind: { value: k } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    const m = new THREE.InstancedMesh(geo, mat, max); m.frustumCulled = false; m.count = 0; m.visible = false;
    m.setColorAt(0, new THREE.Color()); scene.add(m); meshes[name] = m;
    pools[name] = Array.from({ length: max }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), size: 1, seed: Math.random(), vis: 0, flock: null, off: new THREE.Vector3() }));
  }
  const m4 = new THREE.Matrix4(), s3 = new THREE.Vector3(), col = new THREE.Color(), to = new THREE.Vector3(), fwdV = new THREE.Vector3(), tmp = new THREE.Vector3();
  const lookM = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  let flocks = [];

  const inView = (c, head, fwd) => { to.copy(c.p).sub(head); const d = to.length(); return d < c.size * 2 || to.dot(fwd) > d * 0.3 - c.size; };
  function spawn(kind, c, head, curSpeed, opts = {}) {
    c.alive = true; c.vis = 0; c.seed = Math.random();
    const z = head.z - rand(60, 130), [px, py] = pathXY(z), room = corridorAt(z);
    if (kind === 'jelly') {
      c.size = rand(0.7, 1.5); const a = rand(0, TAU), r = rand(0.3, 1) * Math.max(0.5, room - c.size * 1.6);
      c.p.set(px + Math.cos(a) * r, py + Math.sin(a) * r / 1.25 + c.size * 0.8, z);
      c.v.set(rand(-0.1, 0.1), rand(0.08, 0.25), rand(-0.1, 0.1));
      c.q.setFromEuler(new THREE.Euler(rand(-0.25, 0.25), rand(0, TAU), rand(-0.25, 0.25)));
    } else if (kind === 'manta') {
      // above you (so you see them from below, wings spread, never edge-on as a line), off to either side
      c.size = rand(1.6, 2.6); const open = Math.max(room, opts.open || 0), up = open > 20 ? rand(5, 16) : rand(3.5, 6);
      c.up = Math.max(2.5, up);   // (kept above the flight line wherever it goes, so always seen from below)
      c.p.set(px + (Math.random() < 0.5 ? -1 : 1) * rand(0.15, 0.8) * Math.max(2, open - c.size * 1.4), py + c.up, z);
      c.v.set(0, 0, -curSpeed * rand(0.25, 0.55) - 1);   // gliding the same way you fly, slower: you overtake them
      c.phase = rand(0, TAU);
    }
  }
  function spawnFlock(head, speed) {   // a flock of gulls crossing the sky ahead of you, keeping their distance as you go
    const side = Math.random() < 0.5 ? -1 : 1, n = 4 + Math.floor(Math.random() * 6);
    const f = { p: new THREE.Vector3(head.x - side * rand(28, 48), head.y + rand(6, 18), head.z - rand(30, 60)), v: new THREE.Vector3(side * rand(2.5, 4), rand(-0.15, 0.3), -speed * rand(0.85, 1.0)), n };
    const free = pools.gull.filter(c => !c.alive).slice(0, n);
    free.forEach((c, i) => {
      c.alive = true; c.vis = 0; c.seed = Math.random(); c.size = rand(0.75, 1.0); c.flock = f;
      const row = Math.ceil(i / 2), sgn = i % 2 ? 1 : -1;
      c.off.set(-side * row * rand(1.8, 2.6), rand(-0.8, 0.8), sgn * row * rand(1.6, 2.4));   // a loose V
    });
    flocks.push(f);
  }
  // clear: a new world (all: out of the eye's darkness; otherwise only what lay hidden beyond the portal)
  function clear(head, all) {
    for (const name in pools) for (const c of pools[name]) if (c.alive && (all || c.p.z < head.z - 0.5)) { c.alive = false; c.vis = 0; }
    flocks = flocks.filter(f => !all && f.p.z > head.z);
  }
  function update(dt, t, head, fwd, world, opts) {
    shared.uTime.value = t;
    const life = !opts.journey ? null : opts.reality ? (opts.bend < 0.3 ? LIVES[10] : null) : LIVES[world];
    for (const name in meshes) {
      const pool = pools[name], mesh = meshes[name], want = life && life.kind === name ? life.n : 0;
      let alive = 0, n = 0;
      for (const c of pool) {
        if (!c.alive) continue;
        if (name === 'gull') { c.flock.p.addScaledVector(c.flock.v, dt); c.p.copy(c.flock.p).add(c.off); }
        else if (name === 'manta') {
          c.p.addScaledVector(c.v, dt); c.phase += dt * 0.25;
          c.p.x += Math.sin(c.phase) * dt * 0.8; c.p.y = pathXY(c.p.z)[1] + c.up + Math.sin(c.phase * 0.7) * 0.6;
        } else c.p.addScaledVector(c.v, dt);
        const behind = c.p.z > head.z + 12, far = c.p.distanceTo(head) > 260 || c.p.z > head.z + 90;
        if ((behind && !inView(c, head, fwd)) || far) { c.alive = false; continue; }
        alive++;
      }
      if (name === 'gull') {
        flocks = flocks.filter(f => pool.some(c => c.alive && c.flock === f));
        if (want && alive < want - 4 && (flocks.length < 2 || Math.random() < dt * 0.12)) spawnFlock(head, opts.speed);
      } else if (want) for (const c of pool) { if (alive >= want) break; if (!c.alive) { spawn(name, c, head, opts.speed, life); alive++; } }
      for (const c of pool) {
        if (!c.alive) continue;
        c.vis = Math.min(1, c.vis + dt / 3);
        if (name === 'gull') { lookM.lookAt(tmp.set(0, 0, 0), tmp2.copy(c.flock.v).normalize(), UP); c.q.setFromRotationMatrix(lookM); }   // (nose along -z: faces where it flies)
        else if (name === 'manta') { tmp2.set(Math.cos(c.phase) * 0.8, 0, c.v.z).normalize(); lookM.lookAt(tmp.set(0, 0, 0), tmp2, UP); c.q.setFromRotationMatrix(lookM); c.q.multiply(qBank.setFromAxisAngle(FWD, -Math.cos(c.phase) * 0.25)); }
        const vis = c.vis * c.vis * (3 - 2 * c.vis), sz = c.size * (0.15 + 0.85 * vis) * (name === 'manta' ? 2.2 : name === 'gull' ? 2.8 : 1);
        mesh.setMatrixAt(n, m4.compose(c.p, c.q, s3.set(sz, sz, sz)));
        mesh.setColorAt(n, col.setRGB(c.seed, vis, 0)); n++;
      }
      mesh.count = n; mesh.visible = n > 0 && opts.show;
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  const tmp2 = new THREE.Vector3(), qBank = new THREE.Quaternion(), FWD = new THREE.Vector3(0, 0, 1);
  const count = () => Object.values(meshes).reduce((a, m) => a + (m.visible ? m.count : 0), 0);
  return { update, clear, meshes, pools, count };
}
