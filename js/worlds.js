// =====================================================================
// The worlds as real 3D geometry.
// The Quest can't raymarch these landscapes at a sharp resolution, so each one is rebuilt from actual
// triangles, drawn at full headset resolution, using the same shapes, materials, colours and effects
// as the original shader (shaders.js COMMON). The sky stays a shader, rendered behind everything.
// =====================================================================
import * as THREE from 'three';

const TAU = Math.PI * 2;
const fract = x => x - Math.floor(x);
// GLSL hash ports (only used on the CPU to decide which cells hold something)
const hash3 = (x, y, z) => { x = fract(x * 0.3183099 + 0.1) * 17; y = fract(y * 0.3183099 + 0.1) * 17; z = fract(z * 0.3183099 + 0.1) * 17; return fract(x * y * z * (x + y + z)); };
const hash2 = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

// Shared by every instance (the world you're in, and the next one seen through a portal): the mesher, the
// meshes it built, and the queue that uploads them to the GPU a few at a time.
let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const worker = new Worker(new URL('./meshgen-worker.js?v=35', import.meta.url));
  const pending = new Map();
  worker.onmessage = e => { const cb = pending.get(e.data.id); pending.delete(e.data.id); if (cb) cb(e.data); };
  const warmRT = new THREE.WebGLRenderTarget(4, 4), warmScene = new THREE.Scene(), warmCam = new THREE.OrthographicCamera();
  const warmMat = new THREE.ShaderMaterial({ vertexShader: 'attribute float aAOv; void main(){ gl_Position = vec4(position*0.0 + normal*0.0 + aAOv*0.0, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' });
  const warmMesh = new THREE.Mesh(new THREE.BufferGeometry(), warmMat); warmMesh.frustumCulled = false; warmScene.add(warmMesh);
  SHARED = { worker, pending, jobId: 0, tileSets: {}, warmQueue: [], warmRT, warmScene, warmCam, warmMesh };
  return SHARED;
}

// sky: { tSkyA, tSkyB, uSkyF } (the sky this world's haze fades into); stencil: draw only inside the portal
// (stencil 1); order: render order base
export function createWorlds({ SH, U, scene, camera, pathXY, detail, sky, stencil = false, order: ORDER = 0 }) {
  const SHR = shared();
  // ---------------------------------------------------------------- GLSL
  const COMMON_M = SH.COMMON.split('cameraPosition').join('uHead');   // shapes deform around the head, the same for both eyes
  const HEAD = 'precision highp float;\n' + SH.UNI + /* glsl */`
  uniform samplerCube tSkyA, tSkyB; uniform float uSkyF;   // the sky (two cube maps, cross-faded), for the haze
  uniform float uCarve, uCap, uZ0, uY0, uYH, uGlow, uUpper, uRange, uAppear;
  uniform float uRound;   // 1 = spheres: the exact round outline is traced per pixel inside a slightly larger polyhedron
  varying vec3 vPos; varying vec3 vQ; varying vec3 vN; varying float vAO; varying vec3 vAux; varying float vRad;
  // lighting computed per vertex (the Quest can't afford it per pixel at full resolution)
  varying vec3 vDiff;    // everything that doesn't depend on the exact per-pixel normal: diffuse, ambient, translucency, glow, emission
  varying vec3 vRefl;    // reflected environment (multiplied by the per-pixel fresnel)
  varying vec3 vF0;      // base reflectance
  varying vec3 vAcc;     // the world's accent colour here
  varying vec2 vMat;     // roughness, shadow
` + COMMON_M + /* glsl */`
  // how the world's colours drift through space: in soft, winding swirls (straight bands read as hard lines across
  // big flat walls)
  float hueField(vec3 q){ return 0.33*(sin(q.x*0.045 + sin(q.z*0.03)) + sin(q.y*0.06 + 1.3*sin(q.x*0.035)) + sin(q.z*0.04 + 1.2*sin(q.y*0.05))); }
`;
  const VHEAD = 'invariant gl_Position;\n' + HEAD + /* glsl */`
  // the portal collapse, applied to geometry (approximate inverse of collapseP)
  vec3 collapseInv(vec3 p){
    float c = uCollapse;
    if(c < 0.001) return p;
    vec3 r = p - uHead; float d = length(r);
    if(uCollapseKind == 0){
      // a mirror tilting up and over you: what's behind you appears ahead, folded over; what's past the mirror is gone
      float a = c*2.3; vec3 n = normalize(vec3(0.0, cos(a), -sin(a)));
      float s = dot(r, n) - mix(25.0, 2.0, c);
      if(s > 0.0 || dot(r, uKAxis) < 0.0) r -= 2.0*s*n;
      r.xy = rot(-c*d*0.12) * r.xy;
    } else if(uCollapseKind == 1){
      r = mix(r, r*60.0/max(dot(r, r), 0.5), smoothstep(0.2, 0.9, c));
      r /= 1.0 + c*c*5.0;
    } else if(uCollapseKind == 2){
      // shatter: the sky splits into facets; solid shapes zoom in and twist (folding them would smear)
      r.xy = rot(c*2.0) * r.xy / (1.0 + c*2.0);
      r.z /= 1.0 + c*3.0;
    } else {
      r.xy = rot(-c*d*0.05) * r.xy;
      r.y -= c*c*d*0.4;
      r.xz = rot(-c*c*9.0/(1.0 + d*0.06)) * r.xz;
    }
    return uHead + r;
  }
  // shockwave ripple, melt and collapse: the same space distortions the raymarcher applied
  vec3 deform(vec3 s, vec3 n){
    vec3 p = s;
    if(uWaveAge < 8.0) p -= n*wave(s);
    if(uMelt > 0.001) p -= uMelt*1.1*sin(s.yzx*0.45 + uTime*vec3(0.7, 0.5, 0.6));
    return collapseInv(p);
  }
  // the original surface lighting, split: the heavy parts here, the view-sharp parts in the pixel shader
  void shadeV(vec3 p, vec3 q, vec3 n, float ao){
    vec3 dv = p - uHead; float t = length(dv); vec3 rd = dv/max(t, 1e-4);
    if(dot(n, rd) > 0.0 && uCap < 0.5) n = -n;
    float f = hueField(q) + uTime*0.02 + uHue + float(uW)*0.17;
    vec3 acc = lin(dpal(f + 0.4));
    float ndv = max(dot(n, -rd), 0.0);
    Mat m = material(q/uScale, n, f, ndv);
    if(uW == 9 || uW == 2 || uW == 0 || uW == 4 || uW == 6 || uW == 1 || uW == 3 || uW == 5) m.emit = vec3(0.0);   // patterned glows: drawn per pixel instead (per vertex they'd show the mesh's polygons)
    float sh = mix(0.55, 1.0, ao);
    float ndl = dot(n, KEY);
    float diff = max((ndl + m.sss)/(1.0 + m.sss), 0.0);
    vec3 keyC = vec3(1.0, 0.93, 0.85)*2.6;
    vec3 c = m.alb*(1.0 - m.metal)*diff*keyC*sh;
    c += m.alb*(1.0 - m.metal)*envL(n)*0.45*ao;
    c += m.alb*m.sss*acc*pow(1.0 - ndv, 2.0)*0.5*ao;
    c += m.emit;
    c += acc*pow(1.0 - ndv, 3.0)*0.12;                       // the soft glow the raymarcher gathered near surfaces
    c += acc*(1.0 - exp(-t*0.035))*0.55*uGlow;                // ...which builds into a coloured haze in the dense worlds
    vDiff = c;
    vRefl = envL(reflect(rd, n))*mix(1.0, 0.15, m.rough)*mix(0.4, 1.0, ao);
    vF0 = mix(vec3(0.04), m.alb, m.metal);
    vAcc = acc; vMat = vec2(m.rough, sh);
  }
  uniform float uCullIn;   // (cut pieces) how deep inside the flight corridor a vertex must be for its triangles to be dropped
  void outV(vec3 s, vec3 n, float ao, vec3 aux){
    vPos = deform(s, n); vQ = s; vN = n; vAO = ao; vAux = aux;
    if(uCarve > 0.5 && uPathOn > 0.5 && uCullIn > 0.0){
      // well inside the corridor every triangle round this vertex is cut away anyway: collapse it out of view, so the
      // GPU never draws (and then throws away) the layers of fractal that fill the corridor
      float room = uCorridor*(1.0 + uChamber*(0.5 + 0.5*sin(vPos.z*0.021 + 1.3*sin(vPos.z*0.007))));
      if(room - length((vPos.xy - pathXY(vPos.z))*vec2(1.0, 1.25)) > uCullIn){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    }
#ifndef DEPTH_PASS
    shadeV(vPos, s, n, ao);   // (the depth pass needs only the position)
#endif
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }
`;
  const BGAT = /* glsl */`
  vec3 bgAt(vec3 rd){ return mix(textureCube(tSkyA, rd).rgb, textureCube(tSkyB, rd).rgb, uSkyF); }   // the (graded) sky in this direction
  float dither(){ return (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + fract(uTime)*7.0)*43758.5453) - 0.5)/255.0; }
`;
  // per pixel: only what needs the exact normal and view (fresnel, highlight) plus fog and the grade
  const FRAG = HEAD + BGAT + /* glsl */`
  uniform float uDepthOnly;
  bool cutAway(){
    if(uBubble - length(vPos - uHead) > 0.0) return true;
    if(uPathOn < 0.5) return false;
    float room = uCorridor*(1.0 + uChamber*(0.5 + 0.5*sin(vPos.z*0.021 + 1.3*sin(vPos.z*0.007))));
    return room - length((vPos.xy - pathXY(vPos.z))*vec2(1.0, 1.25)) > 0.0;
  }
  void main(){
#ifdef DEPTH_PASS
    // depth pass of the dense worlds: only the corridor cut, no shading; the colour pass then shades each pixel once
    if(uCarve > 0.5 && cutAway()) discard;
    gl_FragColor = vec4(0.0); return;
#endif
    if(uCarve > 1.5 && cutAway()) discard;   // (cut pieces without a depth pass)
    vec3 dv = vPos - cameraPosition; float t = length(dv); vec3 rd = dv/t;
    vec3 n = normalize(vN);
    if(uRound > 0.5){   // spheres: hit the true sphere (centre vAux, radius vRad) for a perfectly round outline and normal
      vec3 oc = cameraPosition - vAux; float b = dot(oc, rd), h = b*b - dot(oc, oc) + vRad*vRad;
      if(h > 0.0){ float th = -b - sqrt(h); if(th > 0.0){ t = th; n = normalize(oc + rd*th); } }
      else if(uWaveAge > 8.0 && uMelt < 0.01 && uCollapse < 0.01) discard;   // (while a ripple bends it, keep the mesh outline)
    }
    vec3 diffC = vDiff;
    if(uCarve > 0.5 && !gl_FrontFacing){
      // inside of a solid seen through the corridor cut: shade it as the corridor wall
      vec2 off = vPos.xy - pathXY(vPos.z);
      n = uPathOn > 0.5 ? normalize(vec3(-off*vec2(1.0, 1.5625), 0.0)) : normalize(uHead - vPos);
      diffC = vDiff*(0.55 + 0.6*max(dot(n, KEY), 0.0)) + vAcc*0.08;   // the solid's own colour, relit by the cut face
    } else if(dot(n, rd) > 0.0) n = -n;
    if(uW == 8){   // villi on the living tunnel's walls
      float a = vAux.x, z = vAux.y, w = max(vAux.z, 1.0);
      float da = 0.14*36.0*cos(a*36.0)*sin(z*7.0 + uTime*1.5), dz = 0.14*7.0*sin(a*36.0)*cos(z*7.0 + uTime*1.5);
      n = normalize(n - vec3(-sin(a), cos(a), 0.0)*da/w - vec3(0.0, 0.0, 1.0)*dz);
    }
    vec3 V = -rd;
    float ndv = max(dot(n, V), 0.0), ndl = dot(n, KEY);
    vec3 F = vF0 + (1.0 - vF0)*pow(1.0 - ndv, 5.0);
    vec3 H = normalize(KEY + V);
    float ndh = max(dot(n, H), 0.0), a = max(vMat.x*vMat.x, 0.004), a2 = a*a, dd = ndh*ndh*(a2 - 1.0) + 1.0;
    float D = min(a2/(3.14159*dd*dd), 150.0);
    vec3 surf = diffC + vRefl*F + D*F*vec3(2.6, 2.42, 2.21)*vMat.y*max(ndl, 0.0)*0.25;
    if(uW == 9) surf += vAcc*pow(0.5 + 0.5*sin(vQ.y/uScale*6.0 - uTime*2.0), 40.0)*2.2;   // the staircases' light lines
    if(uW == 0 || uW == 6 || uW == 4){
      float f = hueField(vQ) + uTime*0.02 + uHue + float(uW)*0.17, k = kick();
      if(uW == 0) surf += lin(rainbow(ndv*2.0 + f*3.0))*pow(1.0 - ndv, 3.0)*(0.4 + 1.5*k);       // pearl orbs' rainbow rims
      else if(uW == 6) surf += lin(rainbow(ndv*1.5 + f*2.0))*pow(1.0 - ndv, 4.0)*1.4;           // black glass foam's rims
      else surf += vAcc*smoothstep(0.62, 0.72, noise(vQ/uScale*2.5))*(1.5 + 3.0*k);             // the forest's glowing spots
    }
    if(uW == 2) surf += vAcc*pow(0.5 + 0.5*sin(vQ.z*1.4 - uTime*3.0), 30.0)*3.5;           // the tunnel's light bands
    if(uW == 1 || uW == 3 || uW == 5){   // glowing spots and veins, sharp at any mesh density
      vec3 q = vQ/uScale; float k = kick(), v;
      if(uW == 1){ v = 0.62*noise(q*1.5) + 0.38*noise(q*3.03 + vec3(1.7, 9.2, 3.1)); surf += vAcc*smoothstep(0.58, 0.8, v)*(0.6 + 2.5*k); }
      else if(uW == 3){ v = 0.62*noise(q*0.8) + 0.38*noise(q*1.62 + vec3(1.7, 9.2, 3.1)); surf += vAcc*smoothstep(0.62, 0.9, v)*(0.5 + 3.0*k); }
      else { v = 0.8*noise(q*0.45 + vec3(0.0, uTime*0.02, 0.0)) + 0.2*noise(q*0.95 + vec3(1.7, 9.2 + uTime*0.04, 3.1)); surf += vAcc*smoothstep(0.03, 0.0, abs(v - 0.5))*(1.1 + 2.5*k); }   // a few long sweeping veins
    }
    surf += vAcc*exp(-abs(t - uKickAge*18.0))*exp(-uKickAge*2.2)*uPulse*0.9;              // the beat rolling outward
    if(uWaveAge < 8.0){
      float wr = length(vPos - uWaveOrigin) - uWaveAge*13.0;
      surf += lin(rainbow(uWaveAge*0.3 + t*0.05))*exp(-wr*wr*0.3)*exp(-uWaveAge*0.4)*2.5;
    }
    vec3 col = finishCol(surf, rd, 1.3);
    float edge = smoothstep(min(uFar, uRange)*0.72, min(uFar, uRange), t);   // things fade in out of the haze at the edge of view, never pop
    float fogK = exp(-t*uFog) * (1.0 - edge) * uAppear;
    col = mix(bgAt(rd)*mix(0.78, 1.0, edge), col, fogK);
    gl_FragColor = vec4(col + dither(), 1.0);
  }`;

  // ---------------------------------------------------------------- the ocean (its own shading)

  // ---- fixed-in-the-world grids (geometry clipmap): nested squares, each twice as coarse as the one inside it.
  // Vertices sit on fixed world positions, so the surface's shading never shimmers as you move.
  const CLIP = /* glsl */`
  attribute vec3 aCm;   // vertex lattice position (relative to its level's centre) and level
  attribute vec2 aQd;   // the quad it belongs to
  uniform vec2 uClipC[8]; uniform float uClipS0;
#ifndef CN
  #define CN 48.0
#endif
  vec2 cmXZ(vec2 v, float L){ return uClipC[int(L)] + v*uClipS0*exp2(L); }
  bool inFiner(vec2 q, float L){   // is this quad covered by the finer level inside it?
    if(L < 0.5) return false;
    float s = uClipS0*exp2(L); vec2 lo = uClipC[int(L)] + q*s, hi = lo + s, cf = uClipC[int(L) - 1], e = vec2(CN*s*0.25 + 0.01);
    return all(greaterThanEqual(lo, cf - e)) && all(lessThanEqual(hi, cf + e));
  }
  // vertices half-way along a level's outer edge take the average of their neighbours, so they meet the
  // coarser level's straight edge exactly (no cracks)
  vec2 stitchDir(vec2 v){
    float hn = CN*0.5;
    if(abs(v.x) > hn - 0.5 && mod(v.y, 2.0) > 0.5) return vec2(0.0, 1.0);
    if(abs(v.y) > hn - 0.5 && mod(v.x, 2.0) > 0.5) return vec2(1.0, 0.0);
    return vec2(0.0);
  }
`;
  function clipGeo(levels, n = 48) {
    const half = n / 2, cm = [], qd = [], idx = [];
    let base = 0;
    for (let L = 0; L < levels; L++) for (let qj = -half; qj < half; qj++) for (let qi = -half; qi < half; qi++) {
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { cm.push(qi + di, qj + dj, L); qd.push(qi, qj); }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);   // counter-clockwise seen from above
      base += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('aCm', new THREE.Float32BufferAttribute(cm, 3)); g.setAttribute('aQd', new THREE.Float32BufferAttribute(qd, 2));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cm.length), 3));
    g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return g;
  }
  const clipCentres = (mat, s0, levels) => {   // each level snaps to twice its own spacing
    const u = mat.uniforms; u.uClipS0.value = s0;
    for (let L = 0; L < levels; L++) { const step = s0 * Math.pow(2, L + 1); u.uClipC.value[L].set(Math.round(head.x / step) * step, Math.round(head.z / step) * step); }
  };
  const clipUniforms = () => ({ uClipC: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) }, uClipS0: { value: 1 } });
  const OCEAN_V = VHEAD + CLIP + /* glsl */`
  varying vec3 vSea;   // crest, swell share, spacing
  // the sea's height with wave octaves faded out where the mesh is too coarse to carry them
  float seaHL(vec2 p, float sp){
    float b = uBend;
    p = foldXZ(p, smoothstep(0.5, 0.66, b));
    if(uMelt > 0.001) p += uMelt*6.0*sin(p.yx*0.07 + uTime*vec2(0.5, 0.37));
    float spd = mix(1.0, 0.15, smoothstep(0.45, 0.65, b));
    float h = 0.0, a = 0.55, f = 0.14;
    vec2 d = vec2(0.8, 0.6);
    for(int i=0;i<6;i++){
      float wgt = smoothstep(2.0*sp, 4.0*sp, TAU/f);
      float ph = dot(p, d)*f + uTime*spd*sqrt(9.8*f);
      float w = 1.0 - abs(sin(ph));
      h += a*((w*w - 0.4)*wgt - 0.173*(1.0 - wgt));
      d = rot(1.7)*d; f *= 1.85; a *= 0.47;
    }
    float rr = length(p - uHead.xz);
    h += smoothstep(0.2, 0.45, b) * 0.5*sin(rr*0.5 - uTime*1.2) * exp(-rr*0.012) * smoothstep(2.0*sp, 4.0*sp, 12.57);
    h += wave(vec3(p.x, WATER, p.y)) * 1.6;
    h += swellH(p);
    return WATER + h + smoothstep(0.3, 0.7, b)*rr*rr*0.0035;
  }
  float spAt(vec2 xz){ return max(length(xz - uHead.xz)*0.045, 0.03); }   // detail fades with distance (same at shared points)
  void main(){
    float L = aCm.z;
    if(inFiner(aQd, L)){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // covered by the finer grid: collapse
    vec2 xz = cmXZ(aCm.xy, L);
    float sp = spAt(xz), e = max(sp*0.7, 0.02);
    vec3 s, n;
    if(uUpper > 0.5){
      // the second ocean folding down: a flat sheet, its waves carried by the shading normal
      float y = mix(400.0, 9.0, smoothstep(0.5, 0.88, uBend));
      float h = seaHL(xz, sp);
      n = normalize(vec3(h - seaHL(xz + vec2(e, 0.0), sp), e, h - seaHL(xz + vec2(0.0, e), sp))); n.y = -n.y;
      s = vec3(xz.x, y, xz.y); vSea = vec3(clamp((h - WATER)*0.8, 0.0, 1.0), 0.0, sp);
    } else {
      float h = seaHL(xz, sp);
      n = normalize(vec3(h - seaHL(xz + vec2(e, 0.0), sp), e, h - seaHL(xz + vec2(0.0, e), sp)));
      vec2 sd = stitchDir(aCm.xy);
      if(sd.x + sd.y > 0.5){ vec2 a = cmXZ(aCm.xy + sd, L), b = cmXZ(aCm.xy - sd, L); h = 0.5*(seaHL(a, spAt(a)) + seaHL(b, spAt(b))); }
      s = vec3(xz.x, h, xz.y);
      vSea = vec3(clamp((h - WATER)*0.8, 0.0, 1.0), uSwell.y > 0.001 ? swellH(xz)/uSwell.y : 0.0, sp);
    }
    vPos = collapseInv(s); vQ = s; vN = n; vAO = sp; vAux = vec3(0.0);
    vec3 rd = normalize(vPos - uHead);
    vRefl = skyReal(reflect(rd, n));          // the sky the water reflects, per vertex
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`;
  const OCEAN_F = HEAD + BGAT + /* glsl */`
  varying vec3 vSea;
  void main(){
    vec3 dv = vPos - cameraPosition; float t = length(dv); vec3 rd = dv/t;
    vec3 n = normalize(vN);
    float alpha = 1.0;
    if(uUpper > 0.5){ alpha = smoothstep(600.0, 200.0, t)*smoothstep(0.5, 0.88, uBend); if(alpha < 0.003) discard; }
    float fr = 0.03 + 0.97*pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
    float crest = vSea.x;
    vec3 deep = mix(vec3(0.02, 0.07, 0.11), vec3(0.05, 0.25, 0.28), crest*0.6);
    vec3 col = mix(deep, vRefl, fr);
    vec3 rf = reflect(rd, n);
    col += vec3(1.0, 0.8, 0.6)*pow(max(dot(rf, sunDir()), 0.0), 300.0)*3.0;
    col += vec3(0.9)*smoothstep(0.55, 0.9, crest)*0.12;
    float sw = vSea.y;
    if(sw > 0.01 && uUpper < 0.5){
      // the sun shines through the wall of water
      float back = pow(max(dot(rd, sunDir()), 0.0), 2.0)*0.7 + 0.3;
      col += vec3(0.05, 0.75, 0.55)*sw*(1.0 - sw*0.5)*back*0.9;
      float foam = smoothstep(0.9, 0.99, sw)*smoothstep(0.45, 0.75, noise(vec3(vQ.xz*0.35, uTime*1.5)));
      col = mix(col, vec3(1.0, 0.96, 0.9), foam*0.6);
    }
    if(uUpper < 0.5){
      float sdh = max(dot(normalize(vec3(rd.x, 0.0, rd.z)), sunDir()), 0.0);
      col = mix(col, mix(vec3(0.95, 0.6, 0.42), vec3(1.0, 0.7, 0.45), pow(sdh, 6.0)), 1.0 - exp(-t*0.006));
    }
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, dpal(lum*1.6 + uTime*0.03 + uHue)*(lum*1.5 + 0.1), smoothstep(0.6, 0.95, uBend));
    if(uWaveAge < 8.0){
      float wr = length(vPos - uWaveOrigin) - uWaveAge*13.0;
      col += rainbow(uWaveAge*0.3) * exp(-wr*wr*0.3) * exp(-uWaveAge*0.4) * 0.8;
    }
    col = finishCol(lin(col), rd, 1.45);
    if(uUpper < 0.5) col = mix(col, bgAt(rd), max(smoothstep(420.0, 500.0, t), 1.0 - uAppear));   // the far edge melts into the sky
    gl_FragColor = vec4(col + dither(), alpha);
  }`;
  // the ocean's distant mountains: a ring of real geometry far out, so their outline is crisp
  const MTN_V = VHEAD + /* glsl */`
  attribute vec2 aRing;   // azimuth, 0 = foot / 1 = ridge
  void main(){
    float az = aRing.x;
    float m = 0.012 + 0.03*smoothstep(0.35, 0.7, fbm(vec3(az*2.2, 3.0, 1.0)));
    float e = aRing.y < 0.5 ? -0.04 : asin(m);
    vPos = uHead + 850.0*vec3(sin(az)*cos(e), sin(e), -cos(az)*cos(e)); vQ = vPos;
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`;
  const MTN_F = HEAD + /* glsl */`
  void main(){
    vec3 rd = normalize(vPos - cameraPosition);
    rd.y = max(rd.y, 0.0005);
    vec3 col = mix(skyReal(rd), vec3(0.32, 0.26, 0.36), 0.9);
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, dpal(lum*1.6 + uTime*0.03 + uHue)*(lum*1.5 + 0.1), smoothstep(0.6, 0.95, uBend));
    gl_FragColor = vec4(finishCol(lin(col), rd, 1.45), 1.0);
  }`;
  const PILLAR_V = VHEAD + /* glsl */`
  attribute vec3 aP;      // angle, height 0..1 (or cap latitude), cap flag
  attribute vec2 aInst;   // row id along the path, side
  float radAt(float y, float top, float hs){ return (2.2 + 1.6*hs)*(1.0 + 0.12*sin(y*0.35 - uTime*5.0 + hs*20.0))*(1.0 + 0.9*smoothstep(top - 14.0, top, y)); }
  void main(){
    float id = aInst.x, side = aInst.y, hs = hash2(vec2(id, side*3.1));
    float rise = uBend < 0.26 ? 0.0 : pillarRise(id*2.0 + side);
    float zc = (id + 0.5)*34.0;
    vec2 c = vec2(pathXY(zc).x + side*(13.0 + 9.0*hs), zc + (hs - 0.5)*14.0);
    float top = WATER - 6.0 + rise*(70.0 + 150.0*hash2(vec2(id, side + 9.0)));
    vec2 dir = vec2(cos(aP.x), sin(aP.x));
    vec3 s, n;
    if(aP.z < 0.5){ float y = mix(WATER - 6.0, top, aP.y); float r = radAt(y, top, hs); s = vec3(c.x + dir.x*r, y, c.y + dir.y*r); n = vec3(dir.x, 0.0, dir.y); }
    else { float r = radAt(top, top, hs), ph = aP.y; s = vec3(c.x + dir.x*r*cos(ph), top + r*sin(ph), c.y + dir.y*r*cos(ph)); n = vec3(dir.x*cos(ph), sin(ph), dir.y*cos(ph)); }
    if(rise < 0.001) s = vec3(0.0, -2000.0, 0.0);
    vPos = collapseInv(s); vQ = s; vN = n; vAO = 1.0; vAux = vec3(id, side, top);
    vRefl = skyReal(reflect(normalize(vPos - uHead), n));
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`;
  const PILLAR_F = HEAD + BGAT + /* glsl */`
  void main(){
    vec3 dv = vPos - cameraPosition; float t = length(dv); vec3 rd = dv/t;
    vec3 n = normalize(vN), p = vQ;
    float fr = 0.04 + 0.96*pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    vec3 col = mix(vec3(0.02, 0.16, 0.2), vRefl, fr);
    float back = pow(max(dot(rd, sunDir()), 0.0), 3.0);
    col += vec3(0.05, 0.6, 0.5)*(0.25 + 0.9*back)*(1.0 - fr);                  // sunlight through the water
    float foam = smoothstep(0.62, 0.85, noise(vec3(atan(n.x, n.z)*2.5, p.y*0.12 - uTime*2.5, vAux.x*3.1)));
    col = mix(col, vec3(0.95, 0.97, 1.0), foam*0.55);                          // foam racing upwards
    col = mix(col, vec3(1.0), smoothstep(-0.2, 0.9, n.y)*0.6);                 // white spray on the tops
    col += vec3(1.0, 0.75, 0.5)*pow(max(dot(reflect(rd, n), sunDir()), 0.0), 60.0)*1.5;
    float sdh = max(dot(normalize(vec3(rd.x, 0.0, rd.z)), sunDir()), 0.0);
    col = mix(col, mix(vec3(0.95, 0.6, 0.42), vec3(1.0, 0.7, 0.45), pow(sdh, 6.0)), 1.0 - exp(-t*0.006));
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, dpal(lum*1.6 + uTime*0.03 + uHue)*(lum*1.5 + 0.1), smoothstep(0.6, 0.95, uBend));
    col = finishCol(lin(col), rd, 1.45);
    gl_FragColor = vec4(col + dither(), 1.0);
  }`;

  // ---------------------------------------------------------------- per-world vertex shaders
  const V = {
    orbs: /* glsl */`
  attribute vec3 aCell;
  void main(){
    float c = 4.0 + uDna.x; vec3 id = aCell;
    float h = hash(id*1.7 + 3.1), keep = hash(id*3.7 + 11.0);
    vec3 ctr = id*c - 0.4*sin(uTime*0.5 + h*TAU + vec3(0.0, 2.0, 4.0));
    float rr = c*(0.12 + 0.07*sin(h*TAU + uTime*0.7)) + 0.3*kick();
    rr = min(rr*(0.6 + 1.8*keep/0.32), c*0.5 - 0.8);
    vec3 n = normalize(position);
    outV((ctr + n*rr*1.05)*uScale, n, 1.0, ctr*uScale); vRad = rr*uScale;
  }`,
    blocks: /* glsl */`
  attribute vec3 aCell; attribute vec4 aBox;
  void main(){
    vec3 id = aCell; float h = hash(id + 7.3);
    vec3 v = position, n = normal;
    if(aBox.w < 0.5) v.y = aBox.y + (v.y - aBox.y)*(0.1 + 0.06*kick())/0.1;   // the steps pulse with the beat
    float al = h*6.2831 + uTime*0.12*(h - 0.5), be = floor(h*4.0)*1.5708 + uDna.w;
    v.xy = rot(-be)*v.xy; n.xy = rot(-be)*n.xy;
    v.xz = rot(-al)*v.xz; n.xz = rot(-al)*n.xz;
    // a little contact shadow where steps meet
    float ao = aBox.w < 0.5 ? 0.75 + 0.25*smoothstep(-0.1, 0.1, position.y - aBox.y) : 0.9;
    outV(((id + 0.5)*8.0 + v)*uScale, n, ao, vec3(0.0));
  }`,
    stalks: /* glsl */`
  attribute vec2 aCell;
  // stalks near the flight path bow sideways around it (instead of being cut through)
  float bendAround(vec2 cellXZ, float y){
    vec2 p = pathXY(cellXZ.y);
    float room = uCorridor*(1.0 + uChamber) + 1.2*uScale;
    float dx = cellXZ.x - p.x, k = exp(-pow((y - p.y)/(room*1.3), 2.0));
    return sign(dx + 1e-3)*max(0.0, room - abs(dx))*k;
  }
  void main(){
    vec2 id = aCell; float h = hash2(id);
    float y = uY0 + position.y*uYH, a = position.x;   // (one fixed length for the whole world: never grows as you climb)
    float tw = y*0.3*(h - 0.5)*2.0*(1.0 + uDna.y) + uTime*0.2*(h - 0.5);
    float wig = sin(y*0.8 + h*6.0 + uTime*0.5)*0.5;
    float r = 0.45 + 0.25*sin(y*2.0 + h*10.0 + uTime);
    vec2 d = vec2(cos(a), sin(a));
    vec2 q0 = rot(-tw)*(d*r - vec2(wig, 0.0)), n2 = rot(-tw)*d;
    float ao = 0.7 + 0.3*smoothstep(0.2, 0.7, r);
    vec3 s = vec3((id.x + 0.5)*6.0 + q0.x, y, (id.y + 0.5)*6.0 + q0.y)*uScale;
    s.x += bendAround((id + 0.5)*6.0*uScale, s.y);
    outV(s, normalize(vec3(n2.x, 0.0, n2.y)), ao, vec3(0.0));
  }`,
    bulbs: /* glsl */`
  attribute vec3 aBulb;
  float bendAround(vec2 cellXZ, float y){
    vec2 p = pathXY(cellXZ.y);
    float room = uCorridor*(1.0 + uChamber) + 1.2*uScale;
    float dx = cellXZ.x - p.x, k = exp(-pow((y - p.y)/(room*1.3), 2.0));
    return sign(dx + 1e-3)*max(0.0, room - abs(dx))*k;
  }
  void main(){
    vec2 id = aBulb.xy; float h = hash2(id);
    float yb = aBulb.z*4.0 + 2.0 - h*4.0 + 0.35*sin(uTime*0.6 + h*20.0 + aBulb.z*1.7);   // each bulb stays on its stalk, bobbing gently
    float tw = yb*0.3*(h - 0.5)*2.0*(1.0 + uDna.y) + uTime*0.2*(h - 0.5);
    float wig = sin(yb*0.8 + h*6.0 + uTime*0.5)*0.5;
    vec2 q0 = rot(-tw)*vec2(-wig, 0.0);
    vec3 n = normalize(position);
    vec3 ctr = vec3((id.x + 0.5)*6.0 + q0.x, yb, (id.y + 0.5)*6.0 + q0.y);
    float br = (0.8 + 0.25*kick())*uScale;
    vec3 c = ctr*uScale; c.x += bendAround((id + 0.5)*6.0*uScale, ctr.y*uScale);
    outV(c + n*br*1.05, n, 1.0, c); vRad = br;
  }`,
    ground: CLIP + /* glsl */`
  // one fixed landscape: the same shape at every distance (nothing grows in as you approach)
  float dunesH(vec2 xz){
    vec2 c = xz*0.06; float h = 0.0, a = 1.0;
    for(int i=0;i<3;i++){ h += a*sin(c.x + sin(c.y*0.7))*cos(c.y*1.1 + sin(c.x*0.6)); c = rot(0.7)*c*2.1; a *= 0.45; }
    return h*12.0*(1.0 + 0.3*uDna.x) - 1.5 + uPathOff.y;
  }
  void main(){
    float L = aCm.z;
    if(inFiner(aQd, L)){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 xz = cmXZ(aCm.xy, L);
    float y = dunesH(xz);
    vec2 sd = stitchDir(aCm.xy);
    if(sd.x + sd.y > 0.5) y = 0.5*(dunesH(cmXZ(aCm.xy + sd, L)) + dunesH(cmXZ(aCm.xy - sd, L)));
    float e = 0.8;
    vec3 n = normalize(vec3(dunesH(xz - vec2(e, 0.0)) - dunesH(xz + vec2(e, 0.0)), 2.0*e, dunesH(xz - vec2(0.0, e)) - dunesH(xz + vec2(0.0, e))));
    outV(vec3(xz.x, y, xz.y), n, 0.65 + 0.35*n.y, vec3(0.0));
  }`,
    islands: /* glsl */`
  attribute vec2 aCell;
  void main(){
    vec2 cc = (aCell + 0.5)*40.0;
    vec3 u = normalize(position);
    vec3 e = u*7.0/vec3(1.0, 2.2, 1.0);
    e *= (7.0 - 2.0*sin(e.x*0.5)*sin(e.z*0.5))/7.0;
    float cy = 11.0 + uPathOff.y + 4.0*sin((cc.x + e.x)*0.05 + (cc.y + e.z)*0.03);
    vec3 n = normalize(e*vec3(1.0, 4.84, 1.0)/7.0 + vec3(cos(e.x*0.5)*sin(e.z*0.5), 0.0, sin(e.x*0.5)*cos(e.z*0.5)));
    outV(vec3(cc.x + e.x, cy + e.y, cc.y + e.z), n, 0.75 + 0.25*n.y, vec3(0.0));
  }`,
    tube: /* glsl */`
  float tubeWall(float a, float z){
    if(uW == 2){
      float lobes = 5.0 + floor((uDna.x + 1.0)*2.0);
      return 3.8 + 0.5*sin(a*lobes + z*0.35 + uTime*0.8) + 0.3*sin(z*1.3 - uTime*1.5) + 0.15*sin(a*lobes*3.0 - z*2.0);
    }
    float peri = sin(z*0.5 - uTime*1.8)*0.7;
    float folds = 0.45*sin(a*7.0 + sin(z*0.4)*2.5) * (0.6 + 0.4*sin(z*1.3 + uDna.y*3.0));
    return 4.0 + peri + folds - 0.35*kick();
  }
  vec3 tubeAt(float a, float z){
    float room = uCorridor*(1.0 + uChamber*(0.5 + 0.5*sin(z*0.021 + 1.3*sin(z*0.007))));
    return vec3(pathXY(z) + vec2(cos(a), sin(a))*max(tubeWall(a, z), room), z);
  }
  void main(){
    float a = position.x, z = uZ0 + position.y;
    vec3 s = tubeAt(a, z);
    vec3 n = normalize(cross(tubeAt(a, z + 0.05) - s, tubeAt(a + 0.01, z) - s));
    if(dot(n, vec3(pathXY(z) - s.xy, 0.0)) < 0.0) n = -n;
    float w = length(s.xy - pathXY(z));
    float ao = 0.55 + 0.45*smoothstep(3.4, 4.6, w);
    outV(s, n, ao, vec3(a, z, w));
  }`,
    rings: /* glsl */`
  attribute float aRing;
  void main(){
    float u = position.x, v = position.y, z = aRing*9.0 + 4.5;
    float rr = 0.06 + 0.1*kick();
    vec2 c = pathXY(z), d = vec2(cos(u), sin(u));
    vec3 n = vec3(d*cos(v), sin(v));
    outV(vec3(c + d*(3.0 + rr*cos(v)), z + rr*sin(v)), n, 1.0, vec3(0.0));
  }`,
    tiles: /* glsl */`
  attribute vec4 aOff; attribute float aAO;   // (w: detail cross-fade code)
  void main(){
    vec3 f = position + aOff.xyz, s;
    vec3 n = normal;
    if(uW == 1){
      float sc = 1.2*(1.0 + 0.3*uDna.x);
      vec3 r = f - (0.35 + 0.25*uDna.y)*sin(f.zxy*0.4 + uTime*0.12);
      r -= n*(0.06 - 0.1*kick());
      s = r*uScale/sc;
    } else if(uW == 3) s = f/0.2*uScale;
    else if(uW == 6) s = (f - vec3(0.3, 0.7, 0.1))/0.28*uScale;
    else { s = f; s.xy += pathXY(s.z); }
    outV(s, n, aAO, vec3(aOff.w, 0.0, 0.0));
  }`,
  };

  // ---------------------------------------------------------------- materials
  const GLOW = { value: 0.3 };   // per world, set on entry
  const RANGE = { value: 100 };   // per world: how far its geometry reaches
  const CULL_IN = { value: 0 };    // per fractal world: corridor depth past which its triangles are dropped (> its longest edge)
  const extra = (o = {}) => Object.assign({}, U, sky, { uCarve: { value: 2 }, uCap: { value: 1 }, uZ0: { value: 0 }, uY0: { value: 0 }, uYH: { value: 26 }, uUpper: { value: 0 }, uGlow: GLOW, uDepthOnly: { value: 0 }, uRange: RANGE, uRound: { value: 0 }, uCullIn: CULL_IN }, o);
  const allMats = [];
  // the portal's world draws only where the portal is (stencil 1)
  // (and this world's see-through pieces, drawn after everything solid, must not cover the portal)
  const stencilize = m => {
    if (stencil || m.transparent) { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = stencil ? THREE.EqualStencilFunc : THREE.NotEqualStencilFunc; m.stencilZPass = m.stencilZFail = m.stencilFail = THREE.KeepStencilOp; }
    allMats.push(m); return m;
  };
  const surfMat = (vmain, o = {}, side = THREE.FrontSide) => stencilize(new THREE.ShaderMaterial({ uniforms: extra(o), vertexShader: VHEAD + vmain, fragmentShader: FRAG, side }));

  // ---------------------------------------------------------------- geometry helpers
  function instGeo(base, attrs) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    for (const [name, size, max] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return g;
  }
  function polarGeo(r0, r1, rings, segs) {   // rings spaced exponentially: dense under you, sparse at the horizon
    const pol = new Float32Array((rings + 1) * segs * 2), idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const k = (i * segs + j) * 2; pol[k] = r0 * Math.pow(r1 / r0, i / rings); pol[k + 1] = j / segs * TAU;
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + (j + 1) % segs, c = a + segs, d = b + segs;
      idx.push(a, b, c, b, d, c);   // counter-clockwise seen from above
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('aPolar', new THREE.BufferAttribute(pol, 2));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((rings + 1) * segs * 3), 3));
    g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return g;
  }
  function gridGeo(nx, ny, x0, x1, y0, y1, wrapX) {   // a (u, v) parameter grid in 'position' (for tubes and stalks)
    const cols = wrapX ? nx : nx + 1, pos = new Float32Array(cols * (ny + 1) * 3), idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i < cols; i++) { const k = (j * cols + i) * 3; pos[k] = x0 + (x1 - x0) * i / nx; pos[k + 1] = y0 + (y1 - y0) * j / ny; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * cols + i, b = j * cols + (wrapX ? (i + 1) % cols : i + 1), c = a + cols, d = b + cols;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return g;
  }
  function stairsGeo() {   // six steps and a square frame, in one cell's local space (before its rotation)
    const parts = [];
    const box = (cx, cy, cz, hx, hy, hz, kind) => {
      const b = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2).toNonIndexed(); b.translate(cx, cy, cz);
      const n = b.attributes.position.count, ab = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) ab.set([cx, cy, cz, kind], i * 4);
      b.setAttribute('aBox', new THREE.BufferAttribute(ab, 4)); b.deleteAttribute('uv'); parts.push(b);
    };
    for (let i = 0; i < 6; i++) box(i * 0.6 - 1.5, i * 0.45 - 1.1, 0, 0.32, 0.1, 1.1, 0);
    box(0, 2.25, 0, 2.4, 0.15, 0.08, 1); box(0, -2.25, 0, 2.4, 0.15, 0.08, 1); box(2.25, 0, 0, 0.15, 2.1, 0.08, 1); box(-2.25, 0, 0, 0.15, 2.1, 0.08, 1);
    const pos = [], nor = [], abx = [];
    for (const p of parts) { pos.push(...p.attributes.position.array); nor.push(...p.attributes.normal.array); abx.push(...p.attributes.aBox.array); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aBox', new THREE.Float32BufferAttribute(abx, 4));
    return g;
  }
  function capsuleGeo(segs, rows, capRows) {
    const ap = [], idx = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i < segs; i++) ap.push(i / segs * TAU, j / rows, 0);
    for (let j = 1; j <= capRows; j++) for (let i = 0; i < segs; i++) ap.push(i / segs * TAU, j / capRows * Math.PI / 2, 1);
    const total = rows + capRows;
    for (let j = 0; j < total; j++) for (let i = 0; i < segs; i++) { const a = j * segs + i, b = j * segs + (i + 1) % segs; idx.push(a, a + segs, b, b, a + segs, b + segs); }   // outward-facing
    const g = new THREE.BufferGeometry();
    g.setAttribute('aP', new THREE.Float32BufferAttribute(ap, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ap.length), 3)); g.setIndex(idx);
    return g;
  }
  const sphere = d => { const g = new THREE.IcosahedronGeometry(1, d); g.deleteAttribute('uv'); return g; };

  // ---------------------------------------------------------------- shared state
  const head = new THREE.Vector3(), frustum = new THREE.Frustum(), projView = new THREE.Matrix4(), tmpS = new THREE.Sphere();
  let cullOn = true;   // off during a world transition: the collapse folds things from behind and above you into view
  const visible = (x, y, z, r) => { if (!cullOn) return true; tmpS.center.set(x, y, z); tmpS.radius = r; return frustum.intersectsSphere(tmpS); };
  const stats = { tris: 0, draws: 0 };
  const count = (mesh, perInstanceTris) => { if (mesh.visible && mesh.geometry.instanceCount > 0) { stats.draws++; stats.tris += mesh.geometry.instanceCount * perInstanceTris; } };
  const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  // (geometry never depends on how the headset is coping: a world looks exactly the same all the way through)

  // A generic "cells around you" filler for instanced worlds
  function fillCells(mesh, attr, list, max) {
    const a = mesh.geometry.attributes[attr], arr = a.array, sz = a.itemSize; let n = 0;
    for (const it of list) { if (n >= max) break; for (let k = 0; k < sz; k++) arr[n * sz + k] = it[k]; n++; }
    mesh.geometry.instanceCount = n; a.needsUpdate = true; a.addUpdateRange ? (a.clearUpdateRanges(), a.addUpdateRange(0, n * sz)) : (a.updateRange.offset = 0, a.updateRange.count = n * sz);
  }

  const worlds = {};
  // Does a piece (world-space bounding sphere) touch the flight corridor or the bubble round your head?
  const touchesCut = (x, y, z, r) => {
    if (Math.hypot(x - head.x, y - head.y, z - head.z) < U.uBubble.value + r) return true;
    if (U.uPathOn.value < 0.5) return false;
    const [px, py] = pathXY(z), room = U.uCorridor.value * (1 + U.uChamber.value) + 0.5;
    return Math.hypot(x - px, (y - py) * 1.25) < room + r * 1.25;
  };
  const group = new THREE.Group(); group.name = 'meshWorlds'; scene.add(group);
  const mk = (geo, mat, order = 0) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ORDER + order; m.visible = false; group.add(m); if (!allMats.includes(mat)) stencilize(mat); return m; };
  // solid pieces keep the GPU's early depth rejection; the few that touch the corridor get the cutting material
  const pair = (base, attrs, vmain, o = {}) => {
    const solid = mk(instGeo(base, attrs), surfMat(vmain, { ...o, uCarve: { value: 0 } }));
    const cut = mk(instGeo(base, attrs), surfMat(vmain, { ...o, uCarve: { value: 2 } }, THREE.DoubleSide));
    return { solid, cut, meshes: [solid, cut], tris: triCount(base) };
  };
  const fillPair = (pr, attr, solidList, cutList, max) => { fillCells(pr.solid, attr, solidList, max); fillCells(pr.cut, attr, cutList, max); count(pr.solid, pr.tris); count(pr.cut, pr.tris); };

  // ---- 10: the ocean ----
  {
    const seaMat = new THREE.ShaderMaterial({ uniforms: extra(clipUniforms()), vertexShader: OCEAN_V, fragmentShader: OCEAN_F });
    const upMat = new THREE.ShaderMaterial({ uniforms: extra({ uUpper: { value: 1 }, ...clipUniforms() }), vertexShader: OCEAN_V, fragmentShader: OCEAN_F, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const sea = mk(clipGeo(7), seaMat), upper = mk(clipGeo(7), upMat, 5);
    const mtnGeo = new THREE.BufferGeometry(); {
      const ar = [], idx = [], N = 720;
      for (let i = 0; i <= N; i++) ar.push(i / N * TAU, 0, i / N * TAU, 1);
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      mtnGeo.setAttribute('aRing', new THREE.Float32BufferAttribute(ar, 2)); mtnGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ar.length / 2 * 3), 3));
      mtnGeo.setIndex(idx); mtnGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    }
    const mountains = mk(mtnGeo, new THREE.ShaderMaterial({ uniforms: extra(), vertexShader: MTN_V, fragmentShader: MTN_F, side: THREE.DoubleSide }));
    const pillars = mk(instGeo(capsuleGeo(18, 46, 5), [['aInst', 2, 64]]), new THREE.ShaderMaterial({ uniforms: extra(), vertexShader: PILLAR_V, fragmentShader: PILLAR_F }));
    const pTris = triCount(pillars.geometry);
    worlds[10] = {
      meshes: [sea, upper, pillars, mountains],
      update() {
        clipCentres(seaMat, 0.4, 7); clipCentres(upMat, 2.4, 7);
        upper.visible = U.uBend.value > 0.5;
        // columns: two rows either side of the path, every 34 m ahead of you
        const list = [], cz = Math.floor(head.z / 34);
        if (U.uBend.value >= 0.26) for (let id = cz - 16; id <= cz + 2; id++) for (const side of [-1, 1]) list.push([id, side]);
        fillCells(pillars, 'aInst', list, 64); pillars.visible = list.length > 0;
        stats.tris += triCount(sea.geometry) + (upper.visible ? triCount(upper.geometry) : 0); stats.draws += 1 + (upper.visible ? 1 : 0);
        count(pillars, pTris);
      },
    };
  }
  // ---- 0: giant orbs ----
  {
    const near = pair(sphere(3), [['aCell', 3, 900]], V.orbs, { uRound: { value: 1 } }), far = mk(instGeo(sphere(2), [['aCell', 3, 5000]]), surfMat(V.orbs, { uCarve: { value: 0 }, uRound: { value: 1 } }));
    const tF = triCount(far.geometry);
    worlds[0] = {
      meshes: [...near.meshes, far],
      update() {
        const c = 4 + U.uDna.value.x, S = U.uScale.value, cw = c * S, R = Math.min(U.uFar.value, 115), Rn = 45;
        const hi = [Math.round(head.x / cw), Math.round(head.y / cw), Math.round(head.z / cw)], n = Math.ceil(R / cw);
        RANGE.value = R; const L1 = [], LC = [], L2 = [];
        for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
          const x = hi[0] + i, y = hi[1] + j, z = hi[2] + k;
          if (hash3(x * 3.7 + 11, y * 3.7 + 11, z * 3.7 + 11) > 0.32) continue;
          const wx = x * cw, wy = y * cw, wz = z * cw, d = Math.hypot(wx - head.x, wy - head.y, wz - head.z);
          if (d > R + cw || !visible(wx, wy, wz, cw * 0.6)) continue;
          if (touchesCut(wx, wy, wz, cw * 0.55)) continue;   // never cut a blob in half: leave it out
          (d < Rn ? L1 : L2).push([x, y, z]);
        }
        fillPair(near, 'aCell', L1, LC, 900); fillCells(far, 'aCell', L2, 5000); count(far, tF);
      },
    };
  }
  // ---- 9: floating staircases ----
  {
    const m = pair(stairsGeo(), [['aCell', 3, 3000]], V.blocks);
    worlds[9] = {
      meshes: m.meshes,
      update() {
        const cw = 8 * U.uScale.value, R = U.uFar.value, n = Math.ceil(R / cw);
        RANGE.value = R; const hi = [Math.floor(head.x / cw), Math.floor(head.y / cw), Math.floor(head.z / cw)], L = [], LC = [];
        for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
          const x = hi[0] + i, y = hi[1] + j, z = hi[2] + k;
          if (hash3(x * 2.3 + 1.7, y * 2.3 + 1.7, z * 2.3 + 1.7) > 0.4) continue;
          const wx = (x + 0.5) * cw, wy = (y + 0.5) * cw, wz = (z + 0.5) * cw;
          if (Math.hypot(wx - head.x, wy - head.y, wz - head.z) > R + cw || !visible(wx, wy, wz, cw * 0.5)) continue;
          if (touchesCut(wx, wy, wz, cw * 0.45)) continue;
          L.push([x, y, z]);
        }
        fillPair(m, 'aCell', L, LC, 3000);
      },
    };
  }
  // ---- 4: the watchers' forest (stalks and bulbs) ----
  // Everything here is fixed for the whole world: each stalk is one length, top to bottom of everything you can
  // see, and its bulbs hang at fixed places along it (bobbing gently), so nothing grows or appears as you swoop.
  {
    const stalks = pair(gridGeo(12, 56, 0, TAU, -1, 1, true), [['aCell', 2, 400]], V.stalks);
    stalks.solid.material.side = THREE.DoubleSide;
    const bulbs = pair(sphere(2), [['aBulb', 3, 4000]], V.bulbs, { uRound: { value: 1 } });
    const mats = [stalks.solid, stalks.cut, bulbs.solid, bulbs.cut].map(m => m.material.uniforms);
    worlds[4] = {
      meshes: [...stalks.meshes, ...bulbs.meshes],
      update() {
        const S = U.uScale.value, cw = 6 * S, R = U.uFar.value, n = Math.ceil(R / cw);
        // the band of heights the flight path sweeps through in this world
        const mid = U.uPathOn.value > 0.5 ? 1.6 + U.uPathLift.value + U.uPathOff.value.y : Math.round(head.y / 30) * 30, sweep = U.uPathOn.value > 0.5 ? 3.5 * U.uPathBob.value : 30;
        const y0 = Math.round(mid / S), yh = Math.ceil((sweep + 36) / S);
        const k0 = Math.floor(((mid - sweep - 10) / S - 2) / 4), k1 = Math.ceil(((mid + sweep + 10) / S - 2) / 4) + 1;
        for (const u of mats) { u.uY0.value = y0; u.uYH.value = yh; }
        RANGE.value = R; const hi = [Math.floor(head.x / cw), Math.floor(head.z / cw)], LS = [], LSC = [], LB = [], LBC = [];
        for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) {
          const x = hi[0] + i, z = hi[1] + k;
          if (hash2(x * 1.9 + 4.2, z * 1.9 + 4.2) > 0.38) continue;
          const wx = (x + 0.5) * cw, wz = (z + 0.5) * cw, d = Math.hypot(wx - head.x, wz - head.z);
          if (d > R + cw || !visible(wx, mid, wz, (yh + 2) * S)) continue;
          if (d < 2.5 * S && U.uPathOn.value < 0.5) continue;   // (pilot: not right on top of you)
          LS.push([x, z]);
          for (let b = k0; b <= k1; b++) LB.push([x, z, b]);
        }
        fillPair(stalks, 'aCell', LS, LSC, 400); fillPair(bulbs, 'aBulb', LB, LBC, 4000);
      },
    };
  }
  // ---- 7: canyon lands (ground and floating islands) ----
  {
    const groundMat = surfMat(V.ground, { uCap: { value: 0 }, uCarve: { value: 0 }, ...clipUniforms() }, THREE.DoubleSide); groundMat.defines = { CN: '96.0' };
    const ground = mk(clipGeo(4, 96), groundMat);
    const isl = pair(sphere(3), [['aCell', 2, 300]], V.islands);
    worlds[7] = {
      meshes: [ground, ...isl.meshes],
      update() {
        const R = Math.min(U.uFar.value, 280), n = Math.ceil(R / 40), hi = [Math.floor(head.x / 40), Math.floor(head.z / 40)], L = [], LC = [];
        RANGE.value = R; clipCentres(ground.material, 0.8, 4);
        const iy = 11 + U.uPathOff.value.y;
        for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) {
          const x = hi[0] + i, z = hi[1] + k, wx = (x + 0.5) * 40, wz = (z + 0.5) * 40;
          if (Math.hypot(wx - head.x, wz - head.z) > R + 30 || !visible(wx, iy, wz, 12)) continue;
          if (touchesCut(wx, iy, wz, 9)) continue;
          L.push([x, z]);
        }
        fillPair(isl, 'aCell', L, LC, 300);
        stats.tris += triCount(ground.geometry); stats.draws++;
      },
    };
  }
  // ---- 2 and 8: the two tunnels ----
  for (const w of [2, 8]) {
    const m = mk(gridGeo(w === 2 ? 220 : 180, w === 2 ? 300 : 360, 0, TAU, 14, -66, true), surfMat(V.tube, { uCap: { value: 0 }, uCarve: { value: 0 } }, THREE.DoubleSide));
    const rings = w === 2 ? mk(instGeo(gridGeo(72, 8, 0, TAU, 0, TAU, true), [['aRing', 1, 16]]), surfMat(V.rings, {}, THREE.DoubleSide)) : null;
    const tR = rings ? triCount(rings.geometry) : 0;
    worlds[w] = {
      meshes: rings ? [m, rings] : [m],
      update() {
        RANGE.value = U.uFar.value; m.material.uniforms.uZ0.value = Math.round(head.z * 4) / 4; stats.tris += triCount(m.geometry); stats.draws++;
        if (rings) { const k0 = Math.floor(head.z / 9), L = []; for (let k = k0 - 8; k <= k0 + 1; k++) L.push([k]); fillCells(rings, 'aRing', L, 16); count(rings, tR); }
      },
    };
  }

  // ---- 1, 3, 5, 6: fractal worlds, meshed in a worker and tiled around you ----
  // Each is meshed once, at a single level of detail, before you get there; the same pieces are drawn at every
  // distance, so nothing reshapes, sharpens or pops as you fly towards it. (Far pieces fade out of the haze.)
  const FRACTAL = {
    // cell: size xyz + origin xyz in the field's own space; toField maps a world point into it (roughly)
    // lod: mesh spacing (field units); far: how far you see it (m); wob: how far the vertex shader moves points (m)
    // (each cell is split into 2x2x2 blocks, so only what's in view and within reach is drawn; tube: only what's
    // this close to the flight line, the rest being deep in the haze)
    1: { cell: [TAU, TAU, TAU, 0, 0, 0], blocks: 2, lods: [0.48], iso: [0.26], ao: 0.5, wob: 0.9,
         scale: () => U.uScale.value / (1.2 * (1 + 0.3 * U.uDna.value.x)), toField: (p, s) => [p.x / s, p.y / s, p.z / s], far: 42, tube: 26 },
    3: { cell: [7, 7, 7, -3.5, -3.5, -3.5], blocks: 2, lods: [0.11], iso: [0.05], ao: 0.15, wob: 0,
         scale: () => U.uScale.value / 0.2, toField: (p, s) => [p.x / s, p.y / s, p.z / s], far: 82, tube: 44 },
    6: { cell: [2, 2, 2, -1, -1, -1], blocks: 2, lods: [0.07], iso: [0.05], ao: 0.08, wob: 0,
         scale: () => U.uScale.value / 0.28, toField: (p, s) => [p.x / s + 0.3, p.y / s + 0.7, p.z / s + 0.1], far: 48, tube: 25 },
    5: { cell: [18, 18, 9, -9, -9, -4.5], blocks: 2, lods: [1.0], iso: [0.35], ao: 0.5, wob: 0,
         scale: () => 1, toField: p => { const [px, py] = pathXY(p.z); return [p.x - px, p.y - py, p.z]; }, far: 40, tube: 19, kifs: true },
  };
  // New meshes are uploaded to the GPU a couple at a time in the background (drawing a big one for the first time
  // mid-flight would stall a frame): each is drawn once, tiny and off-screen, by warm().
  function warm(renderer, budget = 2) {
    const S = SHR; if (!S.warmQueue.length) return;
    const prev = renderer.getRenderTarget(), xrOn = renderer.xr.enabled;
    renderer.xr.enabled = false; renderer.setRenderTarget(S.warmRT);
    for (let i = 0; i < budget && S.warmQueue.length; i++) { S.warmMesh.geometry = S.warmQueue.shift(); renderer.render(S.warmScene, S.warmCam); }
    renderer.xr.enabled = xrOn; renderer.setRenderTarget(prev);
  }
  const fractalKey = (w, dnaArr) => w + ':' + dnaArr.map(v => v.toFixed(3)).join(',');
  function requestFractal(w, dnaArr) {
    const key = fractalKey(w, dnaArr);
    if (SHR.tileSets[key]) return SHR.tileSets[key];
    const F = FRACTAL[w], set = { ready: false, warm: false, lods: null, key, asked: performance.now(), w, dna: dnaArr };
    SHR.tileSets[key] = set;
    const id = ++SHR.jobId;
    SHR.pending.set(id, data => {
      if (!data.lods) { set.lods = [[new THREE.BufferGeometry()]]; set.ready = true; set.lastGeo = null; return; }   // (meshing failed: an empty world rather than a stuck journey)
      set.lods = data.lods.map(blocks => blocks.map(m => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
        g.setAttribute('aAOv', new THREE.BufferAttribute(m.ao, 1)); g.setIndex(new THREE.BufferAttribute(m.idx, 1));
        return g;
      }));
      set.ready = true;
      for (const blocks of set.lods) for (const g of blocks) SHR.warmQueue.push(g);
      const last = set.lods[set.lods.length - 1]; set.lastGeo = last[last.length - 1];
    });
    SHR.worker.postMessage({ id, world: w, dna: dnaArr, lods: F.lods, blocks: F.blocks, cell: F.cell, iso: F.iso, aoScale: F.ao });
    return set;
  }
  const tileV = V.tiles.replace('attribute float aAO;', 'attribute float aAOv;').replace('outV(s, n, aAO,', 'outV(s, n, aAOv,');
  // The dense worlds draw every piece twice: depth first (with the corridor cut), then colour only where that
  // depth matched, so each pixel is shaded exactly once however many layers of fractal are behind it.
  // (The depth pass is nudged slightly back so the colour pass needn't match it bit-for-bit; the colour pass
  // writes no depth, which lets the GPU reject hidden pixels early even where the corridor cut discards some.)
  // [solid, cut]: colour and depth materials (the depth pass computes positions only)
  const TM = [false, true].map(cut => {
    const o = { uCarve: { value: cut ? 2 : 0 } }, side = cut ? THREE.DoubleSide : THREE.FrontSide;
    const c = surfMat(tileV, o, side), d = surfMat(tileV, { ...o, uDepthOnly: { value: 1 } }, side);
    d.defines = { DEPTH_PASS: '' };
    d.colorWrite = false; d.polygonOffset = true; d.polygonOffsetFactor = 0.2; d.polygonOffsetUnits = 1;
    c.depthFunc = THREE.LessEqualDepth; c.depthWrite = false;
    return { c, d };
  });
  const tileMeshes = [];   // pool: { d: depth-pass mesh, c: colour-pass mesh } sharing one geometry
  const instOf = [0, 1].map(() => new Map());   // per group (solid, cut): one instanced wrapper per block
  function tileMesh(i) {
    while (tileMeshes.length <= i) {
      const g = new THREE.InstancedBufferGeometry();
      tileMeshes.push({ d: mk(g, TM[0].d, 1), c: mk(g, TM[0].c, 2), src: null });
    }
    return tileMeshes[i];
  }
  tileMesh(1); tileMeshes[1].d.material = TM[1].d; tileMeshes[1].c.material = TM[1].c;   // (every material on a mesh from the start, so it's compiled up front)
  for (const w of [1, 3, 5, 6]) {
    let set = null;
    worlds[w] = {
      meshes: [],
      enter(ch) { set = requestFractal(w, ch.dna); },
      leave() { for (const m of tileMeshes) m.d.visible = m.c.visible = false; },
      update() {
        for (const m of tileMeshes) m.d.visible = m.c.visible = false;
        if (!set || !set.ready) return;
        const F = FRACTAL[w], s = F.scale(), B = F.blocks, bs = [F.cell[0] / B, F.cell[1] / B, F.cell[2] / B];
        if (set.lods[0].length < B * B * B) return;   // (its meshing failed: only the sky)
        const hf = F.toField(head, s), R = Math.min(U.uFar.value, F.far) / s;
        RANGE.value = R * s;
        CULL_IN.value = 2.6 * F.lods[0] * s + F.wob + 0.4;   // longer than any triangle edge here (and how far its points move)
        const blocks = set.lods[0], groups = [blocks.map(() => []), blocks.map(() => [])];   // [solid, cut][block]
        const n = [Math.ceil(R / bs[0]), Math.ceil(R / bs[1]), Math.ceil(R / bs[2])];
        const base = [Math.floor((hf[0] - F.cell[3]) / bs[0]), Math.floor((hf[1] - F.cell[4]) / bs[1]), Math.floor((hf[2] - F.cell[5]) / bs[2])];
        const rad = Math.hypot(bs[0], bs[1], bs[2]) * 0.5;
        for (let i = -n[0]; i <= n[0]; i++) for (let j = -n[1]; j <= n[1]; j++) for (let k = -n[2]; k <= n[2]; k++) {
          const bi = base[0] + i, bj = base[1] + j, bk = base[2] + k;
          const cx = F.cell[3] + (bi + 0.5) * bs[0], cy = F.cell[4] + (bj + 0.5) * bs[1], cz = F.cell[5] + (bk + 0.5) * bs[2];
          const d = Math.hypot(cx - hf[0], cy - hf[1], cz - hf[2]);
          if (d > R + rad) continue;
          // world-space centre for the view test
          let wx = cx * s, wy = cy * s, wz = cz * s;
          if (w === 6) { wx = (cx - 0.3) * s; wy = (cy - 0.7) * s; wz = (cz - 0.1) * s; }
          if (F.kifs) { const [px, py] = pathXY(cz); wx = cx + px; wy = cy + py; }
          if (!visible(wx, wy, wz, rad * s + (F.wob || 0))) continue;
          if (F.tube) { const [px, py] = pathXY(wz); if (Math.hypot(wx - px, wy - py) > F.tube + rad * s) continue; }   // (beyond this, deep in the haze)
          const mi = ((bi % B) + B) % B + B * ((((bj % B) + B) % B) + B * (((bk % B) + B) % B));
          // offset that moves block mi (meshed at its home position) onto block (bi,bj,bk)
          const cut = touchesCut(wx, wy, wz, rad * s) ? 1 : 0;
          const ox = (bi - (((bi % B) + B) % B)) * bs[0], oy = (bj - (((bj % B) + B) % B)) * bs[1], oz = (bk - (((bk % B) + B) % B)) * bs[2];
          const it = [ox, oy, oz, 2]; it.d = d; groups[cut][mi].push(it);
        }
        let used = 0;
        for (let gi = 0; gi < 2; gi++) for (let b = 0; b < blocks.length; b++) {
          const items = groups[gi][b]; if (!items.length) continue;
          items.sort((p, q) => p.d - q.d);   // nearest first: the GPU then skips what's hidden behind them
          const m = tileMesh(used++), src = blocks[b];
          m.d.material = TM[gi].d; m.c.material = TM[gi].c;
          if (m.src !== src || m.gi !== gi) {   // point this pooled pair at the block's geometry (one instanced wrapper per block and group, kept)
            let g = instOf[gi].get(src);
            if (!g) {
              g = new THREE.InstancedBufferGeometry();
              g.index = src.index; for (const a of ['position', 'normal', 'aAOv']) g.setAttribute(a, src.attributes[a]);
              const off = new THREE.InstancedBufferAttribute(new Float32Array(4 * 2000), 4); off.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aOff', off);
              g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
              instOf[gi].set(src, g);
            }
            m.d.geometry = m.c.geometry = g; m.src = src; m.gi = gi;
          }
          fillCells(m.c, 'aOff', items, 2000); m.d.visible = m.c.visible = true; count(m.c, triCount(src)); stats.draws++;
        }
      },
    };
  }

  // ---------------------------------------------------------------- manager
  let cur = null, curW = -1, curCh = null;
  function setWorld(ch) {
    curCh = ch;
    if (cur) { cur.meshes.forEach(m => (m.visible = false)); if (cur.leave) cur.leave(); }
    if (!ch) { cur = null; curW = -1; group.visible = false; return; }
    curW = ch.world; cur = worlds[curW] || null;
    GLOW.value = { 0: 0.25, 1: 0.45, 2: 0.3, 3: 0.22, 4: 0.45, 5: 0.45, 6: 0.55, 7: 0.15, 8: 0.35, 9: 0.2 }[curW] ?? 0.3;   // (the haze that builds with distance: too much washes shapes out)
    if (cur) { if (cur.enter) cur.enter(ch); cur.meshes.forEach(m => (m.visible = true)); }
  }
  function prepare(chapters) { for (const ch of chapters) if (FRACTAL[ch.world]) requestFractal(ch.world, ch.dna); }
  // view: an optional frustum to cull by instead of the camera's (the portal's view cone)
  function update(cam, headPos, show, view) {
    group.visible = !!show && !!cur;
    if (!group.visible) return;   // (stats keep the last real pass, e.g. the kaleidoscope's)
    stats.tris = 0; stats.draws = 0;
    head.copy(headPos);
    const inTransition = U.uCollapse.value > 0.02;
    if (view) frustum.copy(view);
    else {
      cam.updateMatrixWorld();
      projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
      // widen the view test a little (both eyes, head turning between updates)
      for (const p of frustum.planes) p.constant += inTransition ? 25 : 4;
    }
    cullOn = !inTransition || U.uCollapseKind.value !== 0;   // only the mirror fold brings things from behind you into view
    if (cur.meshes.length) cur.meshes.forEach(m => (m.visible = true));
    cur.update();
  }
  // built, and uploaded to the GPU (nothing left to pop in)
  const ready = ch => {
    if (!FRACTAL[ch.world]) return true;
    const s = SHR.tileSets[fractalKey(ch.world, ch.dna)];
    if (s && !s.ready && performance.now() - s.asked > 30000) { delete SHR.tileSets[s.key]; requestFractal(s.w, s.dna); return false; }   // (a lost job: ask again)
    return !!(s && s.ready && !SHR.warmQueue.includes(s.lastGeo));
  };
  // (test harness: try other settings for a fractal world; its mesh is rebuilt)
  const retune = (w, cfg) => { Object.assign(FRACTAL[w], cfg); for (const k of Object.keys(SHR.tileSets)) if (k.startsWith(w + ':')) delete SHR.tileSets[k]; if (curW === w && cur.enter) cur.enter(curCh); };
  return { group, setWorld, update, prepare, stats, ready, warm, retune, FRACTAL, materials: allMats, get current() { return curW; },
    get debug() { return { sets: Object.keys(SHR.tileSets).map(k => [k, SHR.tileSets[k].ready]), warm: SHR.warmQueue.length, pending: SHR.pending.size }; } };
}
